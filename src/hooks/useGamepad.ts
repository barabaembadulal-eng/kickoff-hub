import { useEffect, useRef } from "react";
import { useHubStore } from "../store/hubStore";
import { detectControllerProfile } from "../lib/controllerProfile";
import {
  activateCurrentControllerFocus,
  clearControllerFocus,
  cycleSelectElement,
  ensureInitialControllerFocus,
  getCurrentControllerFocus,
  moveControllerFocus,
  scrollWithRightStick,
  type NavDirection,
} from "../lib/spatialNav";
import { playNavTick, playUiBack, playUiConfirm } from "../lib/soundEffects";
import type { HubTab } from "../types/hub";

const TAB_ORDER: HubTab[] = ["match", "tournaments", "leaderboard", "coach", "public"];

const STICK_DEADZONE = 0.42;
const RIGHT_STICK_DEADZONE = 0.24;
const INITIAL_REPEAT_MS = 210;
const HOLD_REPEAT_MS = 80;

/**
 * Full Console-Grade Controller Navigation & Keyboard Shortcut Engine.
 * - Auto-detects PlayStation (DualSense/DualShock), Xbox, Nintendo Switch Pro, and Generic gamepads.
 * - Drives true 2D spatial focus across every tab, card, table row, `<select>`, and modal without mouse/keyboard.
 * - Automatically pauses during Low-Power Eco Mode while Rocket League is in-match so RL gets 100% CPU.
 * - Zero interference with mouse & keyboard usage.
 */
export function useGamepadAndShortcuts() {
  const lowPowerMode = useHubStore((s) => s.lowPowerMode);
  const inOfflineMatch = useHubStore((s) => s.inOfflineMatch);
  const prevButtons = useRef<boolean[]>([]);
  const heldDir = useRef<NavDirection | null>(null);
  const nextDirFireAt = useRef<number>(0);

  // Keyboard shortcuts + automatic mouse-mode handoff (clears focus ring when user moves mouse)
  useEffect(() => {
    let lastMouseX = -1;
    let lastMouseY = -1;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (lastMouseX < 0) {
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        return;
      }
      const dist = Math.hypot(e.clientX - lastMouseX, e.clientY - lastMouseY);
      if (dist > 14) {
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        const store = useHubStore.getState();
        if (store.inputMode !== "keyboard") {
          store.setInputMode("keyboard");
          clearControllerFocus();
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")
      ) {
        return;
      }

      const store = useHubStore.getState();
      if (store.inputMode !== "keyboard") {
        store.setInputMode("keyboard");
        clearControllerFocus();
      }

      if (e.key === "Tab") {
        e.preventDefault();
        store.setFriendsDrawerOpen(!store.friendsDrawerOpen);
      } else if (e.key === "Escape") {
        if (store.rankLadderOpen) store.setRankLadderOpen(false);
        else if (store.accountModalOpen) store.setAccountModalOpen(false);
        else if (store.postMatchModalOpen) store.setPostMatchModalOpen(false);
        else if (store.myStatsModalOpen) store.setMyStatsModalOpen(false);
        else if (store.friendsDrawerOpen) store.setFriendsDrawerOpen(false);
        else if (store.settingsModalOpen) store.setSettingsModalOpen(false);
        else if (store.setupModalOpen) store.setSetupModalOpen(false);
        else if (store.eacModalOpen) store.setEacModalOpen(false);
      } else if (e.key === "1") {
        store.setActiveTab("match");
      } else if (e.key === "2") {
        store.setActiveTab("tournaments");
      } else if (e.key === "3") {
        store.setActiveTab("leaderboard");
      } else if (e.key === "4") {
        store.setActiveTab("coach");
      } else if (e.key === "5") {
        store.setActiveTab("public");
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // 60fps Gamepad polling loop (only runs while a controller is connected and not suspended in-match)
  useEffect(() => {
    if (lowPowerMode && inOfflineMatch) return;

    let rafId: number | null = null;
    let running = false;

    const getActivePad = (): Gamepad | null => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) {
        if (p && p.connected) return p;
      }
      return null;
    };

    const syncConnectedState = () => {
      const pad = getActivePad();
      const store = useHubStore.getState();
      if (pad) {
        const prof = detectControllerProfile(pad.id);
        if (
          !store.connectedController ||
          store.connectedController.family !== prof.family ||
          store.connectedController.shortName !== prof.shortName
        ) {
          store.setConnectedController({ family: prof.family, shortName: prof.shortName });
        }
      } else if (store.connectedController !== null) {
        store.setConnectedController(null);
        if (store.inputMode !== "keyboard") {
          store.setInputMode("keyboard");
          clearControllerFocus();
        }
      }
      return pad;
    };

    const handleBackAction = () => {
      const store = useHubStore.getState();
      if (store.rankLadderOpen) {
        store.setRankLadderOpen(false);
      } else if (store.accountModalOpen) {
        store.setAccountModalOpen(false);
      } else if (store.postMatchModalOpen) {
        store.setPostMatchModalOpen(false);
      } else if (store.myStatsModalOpen) {
        store.setMyStatsModalOpen(false);
      } else if (store.settingsModalOpen) {
        store.setSettingsModalOpen(false);
      } else if (store.setupModalOpen) {
        store.setSetupModalOpen(false);
      } else if (store.eacModalOpen) {
        store.setEacModalOpen(false);
      } else if (store.friendsDrawerOpen) {
        store.setFriendsDrawerOpen(false);
      } else if (store.queueState.active) {
        store.cancelMatchQueue();
      } else if (store.incomingInvite) {
        store.declineSquadInvite();
      } else if (store.incomingFriendRequests.length > 0) {
        store.respondToFriendRequest(store.incomingFriendRequests[0].requestId, false);
      } else {
        // Close any component-local modal that has an aria-label Close button (e.g. CompetitorTrackerModal)
        const closeBtn = document.querySelector<HTMLButtonElement>(
          "div.fixed.inset-0 button[aria-label*='Close' i]"
        );
        closeBtn?.click();
      }
      setTimeout(() => ensureInitialControllerFocus(), 80);
    };

    const handleAltAction = () => {
      const store = useHubStore.getState();
      // Context-smart X / Square action: Accept invite -> Accept friend request -> Cycle focused select -> Quick Queue!
      if (store.incomingInvite) {
        store.acceptSquadInvite();
        return;
      }
      if (store.incomingFriendRequests.length > 0) {
        store.respondToFriendRequest(store.incomingFriendRequests[0].requestId, true);
        return;
      }
      const focused = getCurrentControllerFocus();
      if (focused && focused.tagName === "SELECT") {
        cycleSelectElement(focused as HTMLSelectElement, -1);
        playNavTick();
        return;
      }
      if (store.activeTab === "match") {
        if (store.queueState.active) {
          store.cancelMatchQueue();
        } else if (!store.launching && !store.inOfflineMatch) {
          const savedCard =
            (localStorage.getItem("kickoffhub:playCardMode") as "1v1" | "2v2" | "3v3" | null) || "2v2";
          const savedSub = localStorage.getItem("kickoffhub:playSubMode");
          const playlist =
            savedSub === "casual"
              ? (`casual_${savedCard}` as const)
              : (`ranked_${savedCard}` as const);
          store.startMatchQueue(playlist, savedCard, true);
        }
      }
    };

    const cycleLocalSubTabs = (delta: 1 | -1) => {
      const focused = getCurrentControllerFocus();
      if (focused && focused.tagName === "SELECT") {
        if (cycleSelectElement(focused as HTMLSelectElement, delta)) {
          playNavTick();
        }
        return;
      }
      // Look for segmented pill groups inside <main> (e.g. Competitive/Casual/Custom Pitch or All/Players/Bots)
      const groups = Array.from(document.querySelectorAll<HTMLElement>("main .inline-flex"));
      for (const grp of groups) {
        const btns = Array.from(grp.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
        if (btns.length < 2 || btns.length > 5) continue;
        const activeIdx = btns.findIndex(
          (b) =>
            b.className.includes("bg-[#D9FF3F]") ||
            b.className.includes("bg-emerald-400") ||
            b.className.includes("bg-white")
        );
        if (activeIdx >= 0) {
          const nextIdx = (activeIdx + delta + btns.length) % btns.length;
          btns[nextIdx].click();
          playNavTick();
          setTimeout(() => ensureInitialControllerFocus(), 90);
          return;
        }
      }
    };

    const tick = (now: number) => {
      if (!running) return;
      const pad = syncConnectedState();
      if (!pad) {
        running = false;
        rafId = null;
        return;
      }

      const store = useHubStore.getState();
      const prof = detectControllerProfile(pad.id);
      const buttons = pad.buttons || [];
      const axes = pad.axes || [];

      // CRITICAL: While a Rocket League match is active OR Kickoff Hub is in the background,
      // yield 100% of controller input to Rocket League so in-game buttons never click Hub UI!
      if (store.inOfflineMatch || !document.hasFocus()) {
        prevButtons.current = buttons.map((b) => Boolean(b.pressed));
        heldDir.current = null;
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const isPressed = (idx: number) => Boolean(buttons[idx]?.pressed);
      const justPressed = (idx: number) => isPressed(idx) && !prevButtons.current[idx];

      // Determine directional input from D-Pad (12..15) OR Left Stick (axes 0, 1)
      let dir: NavDirection | null = null;
      const lx = axes[0] ?? 0;
      const ly = axes[1] ?? 0;
      if (isPressed(12) || ly < -STICK_DEADZONE) dir = "up";
      else if (isPressed(13) || ly > STICK_DEADZONE) dir = "down";
      else if (isPressed(14) || lx < -STICK_DEADZONE) dir = "left";
      else if (isPressed(15) || lx > STICK_DEADZONE) dir = "right";

      const ry = axes[3] ?? 0;
      const anyActiveInput =
        dir !== null ||
        Math.abs(ry) > RIGHT_STICK_DEADZONE ||
        buttons.some((b) => b.pressed);

      if (anyActiveInput) {
        if (store.inputMode !== prof.family) {
          store.setInputMode(prof.family);
          ensureInitialControllerFocus();
        }
      }

      // 1. Directional navigation with console-grade initial delay + smooth hold repeat
      if (dir) {
        if (heldDir.current !== dir) {
          heldDir.current = dir;
          nextDirFireAt.current = now + INITIAL_REPEAT_MS;
          if (moveControllerFocus(dir)) {
            playNavTick();
          }
        } else if (now >= nextDirFireAt.current) {
          nextDirFireAt.current = now + HOLD_REPEAT_MS;
          if (moveControllerFocus(dir)) {
            playNavTick();
          }
        }
      } else {
        heldDir.current = null;
      }

      // 2. Right Stick smooth scrolling
      if (Math.abs(ry) > RIGHT_STICK_DEADZONE) {
        const mag = (Math.abs(ry) - RIGHT_STICK_DEADZONE) / (1 - RIGHT_STICK_DEADZONE);
        scrollWithRightStick(Math.sign(ry) * Math.pow(mag, 1.5) * 18);
      }

      // 3. Face & Shoulder buttons (authentic Rocket League audio + snappy focus)
      if (justPressed(prof.confirmButtonIndex)) {
        if (activateCurrentControllerFocus()) {
          playUiConfirm();
        }
      } else if (justPressed(prof.backButtonIndex)) {
        playUiBack();
        handleBackAction();
      } else if (justPressed(prof.altButtonIndex)) {
        playUiConfirm();
        handleAltAction();
      } else if (justPressed(prof.squadButtonIndex)) {
        playUiConfirm();
        store.setFriendsDrawerOpen(!store.friendsDrawerOpen);
        setTimeout(() => ensureInitialControllerFocus(), 90);
      } else if (justPressed(4)) {
        // LB / L1: Previous Top Tab
        const i = TAB_ORDER.indexOf(store.activeTab);
        store.setActiveTab(TAB_ORDER[(i - 1 + TAB_ORDER.length) % TAB_ORDER.length]);
        playNavTick();
        setTimeout(() => ensureInitialControllerFocus(), 90);
      } else if (justPressed(5)) {
        // RB / R1: Next Top Tab
        const i = TAB_ORDER.indexOf(store.activeTab);
        store.setActiveTab(TAB_ORDER[(i + 1) % TAB_ORDER.length]);
        playNavTick();
        setTimeout(() => ensureInitialControllerFocus(), 90);
      } else if (justPressed(6)) {
        // LT / L2: Previous Sub-Tab or Previous Select Option
        cycleLocalSubTabs(-1);
      } else if (justPressed(7)) {
        // RT / R2: Next Sub-Tab or Next Select Option
        cycleLocalSubTabs(1);
      } else if (justPressed(8)) {
        // View / Share / Minus: Toggle Rank Ladder & MMR Guide
        playUiConfirm();
        store.setRankLadderOpen(!store.rankLadderOpen);
        setTimeout(() => ensureInitialControllerFocus(), 90);
      } else if (justPressed(9)) {
        // Menu / Options / Plus: Toggle Settings Modal
        playUiConfirm();
        store.setSettingsModalOpen(!store.settingsModalOpen);
        setTimeout(() => ensureInitialControllerFocus(), 90);
      }

      prevButtons.current = buttons.map((b) => Boolean(b.pressed));
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      syncConnectedState();
      if (running) return;
      running = true;
      rafId = window.requestAnimationFrame(tick);
    };

    const onDisconnect = () => {
      syncConnectedState();
    };

    window.addEventListener("gamepadconnected", startLoop);
    window.addEventListener("gamepaddisconnected", onDisconnect);
    if (getActivePad()) {
      startLoop();
    }

    return () => {
      running = false;
      window.removeEventListener("gamepadconnected", startLoop);
      window.removeEventListener("gamepaddisconnected", onDisconnect);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [lowPowerMode, inOfflineMatch]);
}
