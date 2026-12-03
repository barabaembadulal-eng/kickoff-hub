import { useEffect } from "react";
import { Toaster } from "sonner";
import { TopBroadcastBar } from "./components/TopBroadcastBar";
import { BottomControlBar } from "./components/BottomControlBar";
import { FriendsDrawer } from "./components/FriendsDrawer";
import { SetupModal } from "./components/SetupModal";
import { EacBlockModal } from "./components/EacBlockModal";
import { HomeHubView } from "./views/HomeHubView";
import { PlayVoteView } from "./views/PlayVoteView";
import { TacticalPitchView } from "./views/TacticalPitchView";
import { BotVaultView } from "./views/BotVaultView";
import { SettingsView } from "./views/SettingsView";
import { useHubStore } from "./store/hubStore";
import { useGamepadAndShortcuts } from "./hooks/useGamepad";

export function App() {
  const activeTab = useHubStore((s) => s.activeTab);
  const bootstrap = useHubStore((s) => s.bootstrap);

  useGamepadAndShortcuts();

  useEffect(() => {
    bootstrap();

    // Auto Low-Power Eco Mode when window loses focus during gameplay
    const onVisibility = () => {
      const st = useHubStore.getState();
      if (!st.autoLowPowerInMatch) return;
      if (document.hidden && st.inOfflineMatch) {
        st.setLowPowerMode(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [bootstrap]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden relative stadium-backdrop">
      {/* Subtle static floor reflection lines */}
      <div className="pointer-events-none fixed inset-0 stadium-floor-lines" aria-hidden="true" />

      <TopBroadcastBar />

      <main className="flex-1 min-h-0 relative z-10 overflow-hidden">
        {activeTab === "home" && <HomeHubView />}
        {activeTab === "play" && <PlayVoteView />}
        {activeTab === "pitch" && <TacticalPitchView />}
        {activeTab === "vault" && <BotVaultView />}
        {activeTab === "settings" && <SettingsView />}
      </main>

      <BottomControlBar />

      <FriendsDrawer />
      <SetupModal />
      <EacBlockModal />

      <Toaster
        position="bottom-right"
        theme="dark"
        toastOptions={{
          style: {
            background: "#0F172A",
            border: "1px solid rgba(255,255,255,0.14)",
            color: "#F8FAFC",
          },
        }}
      />
    </div>
  );
}

export default App;
