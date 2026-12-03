import { useEffect, useRef } from "react";
import { useHubStore } from "../store/hubStore";
import type { HubTab } from "../types/hub";

const TAB_ORDER: HubTab[] = ["home", "play", "pitch", "vault", "settings"];

/**
 * Lightweight Web Gamepad API & Keyboard shortcut manager.
 * Zero background polling unless a controller is physically connected,
 * and completely suspends in Low-Power Game Mode so Rocket League owns 100% of CPU.
 */
export function useGamepadAndShortcuts() {
  const lowPowerMode = useHubStore((s) => s.lowPowerMode);
  const prevButtons = useRef<boolean[]>([]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
        return;
      }

      const store = useHubStore.getState();
      if (store.inputMode !== "keyboard") store.setInputMode("keyboard");

      if (e.key === "Tab") {
        e.preventDefault();
        store.setFriendsDrawerOpen(!store.friendsDrawerOpen);
      } else if (e.key === "Escape") {
        if (store.friendsDrawerOpen) store.setFriendsDrawerOpen(false);
        else if (store.setupModalOpen) store.setSetupModalOpen(false);
        else if (store.activeTab !== "home") store.setActiveTab("home");
      } else if (e.key === "1") {
        store.setActiveTab("home");
      } else if (e.key === "2") {
        store.setActiveTab("play");
      } else if (e.key === "3") {
        store.setActiveTab("pitch");
      } else if (e.key === "4") {
        store.setActiveTab("vault");
      } else if (e.key.toLowerCase() === "v") {
        store.setActiveTab("play");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (lowPowerMode) return;
    let rafId: number | null = null;
    let active = false;

    const poll = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((p): p is Gamepad => Boolean(p && p.connected));
      if (!pad) {
        active = false;
        return;
      }

      const store = useHubStore.getState();
      const isSony = /dualsense|dualshock|054c|wireless controller/i.test(pad.id);
      const detected = isSony ? "dualsense" : "xbox";

      const justPressed = (idx: number) =>
        Boolean(pad.buttons[idx]?.pressed) && !prevButtons.current[idx];

      if (pad.buttons.some((b) => b.pressed) && store.inputMode !== detected) {
        store.setInputMode(detected);
      }

      // LB (4) / RB (5) switch top broadcast tabs
      if (justPressed(4)) {
        const i = TAB_ORDER.indexOf(store.activeTab);
        store.setActiveTab(TAB_ORDER[(i - 1 + TAB_ORDER.length) % TAB_ORDER.length]);
      } else if (justPressed(5)) {
        const i = TAB_ORDER.indexOf(store.activeTab);
        store.setActiveTab(TAB_ORDER[(i + 1) % TAB_ORDER.length]);
      } else if (justPressed(3)) {
        // Y / Triangle toggles Friends Drawer
        store.setFriendsDrawerOpen(!store.friendsDrawerOpen);
      } else if (justPressed(1)) {
        // B / Circle closes drawer or goes Home
        if (store.friendsDrawerOpen) store.setFriendsDrawerOpen(false);
        else if (store.setupModalOpen) store.setSetupModalOpen(false);
        else if (store.activeTab !== "home") store.setActiveTab("home");
      }

      prevButtons.current = pad.buttons.map((b) => b.pressed);
      rafId = window.setTimeout(poll, 75) as unknown as number;
    };

    const startLoop = () => {
      if (active) return;
      active = true;
      poll();
    };

    window.addEventListener("gamepadconnected", startLoop);
    if (navigator.getGamepads?.().some(Boolean)) startLoop();

    return () => {
      window.removeEventListener("gamepadconnected", startLoop);
      if (rafId !== null) clearTimeout(rafId);
    };
  }, [lowPowerMode]);
}
