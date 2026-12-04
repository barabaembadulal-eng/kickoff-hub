import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Toaster } from "sonner";
import { TopBroadcastBar } from "./components/TopBroadcastBar";
import { BottomControlBar } from "./components/BottomControlBar";
import { FriendsDrawer } from "./components/FriendsDrawer";
import { SetupModal } from "./components/SetupModal";
import { SettingsModal } from "./components/SettingsModal";
import { EacBlockModal } from "./components/EacBlockModal";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PlayHubView } from "./views/PlayHubView";
import { TournamentsView } from "./views/TournamentsView";
import { LeaderboardView } from "./views/LeaderboardView";
import { CoachAnalysisView } from "./views/CoachAnalysisView";
import { PublicServersView } from "./views/PublicServersView";
import { GarageView } from "./views/GarageView";
import { useHubStore } from "./store/hubStore";
import { useGamepadAndShortcuts } from "./hooks/useGamepad";

export function App() {
  const activeTab = useHubStore((s) => s.activeTab);
  const bootstrap = useHubStore((s) => s.bootstrap);

  useGamepadAndShortcuts();

  useEffect(() => {
    bootstrap();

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
    <div className="h-screen w-screen flex flex-col overflow-hidden relative bg-[#090A0D]">
      <TopBroadcastBar />

      <main className="flex-1 min-h-0 relative z-10 overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            className="h-full w-full"
          >
            {activeTab === "match" ? (
              <ErrorBoundary fallbackTitle="PLAY HUB RECOVERED">
                <PlayHubView />
              </ErrorBoundary>
            ) : activeTab === "tournaments" ? (
              <ErrorBoundary fallbackTitle="TOURNAMENTS RECOVERED">
                <TournamentsView />
              </ErrorBoundary>
            ) : activeTab === "leaderboard" ? (
              <ErrorBoundary fallbackTitle="LEADERBOARD RECOVERED">
                <LeaderboardView />
              </ErrorBoundary>
            ) : activeTab === "coach" ? (
              <ErrorBoundary fallbackTitle="COACH ANALYSIS RECOVERED">
                <CoachAnalysisView />
              </ErrorBoundary>
            ) : activeTab === "public" ? (
              <ErrorBoundary fallbackTitle="PUBLIC SERVERS RECOVERED">
                <PublicServersView />
              </ErrorBoundary>
            ) : (
              <ErrorBoundary fallbackTitle="GARAGE STUDIO RECOVERED">
                <GarageView />
              </ErrorBoundary>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <BottomControlBar />

      <FriendsDrawer />
      <SetupModal />
      <SettingsModal />
      <EacBlockModal />

      <Toaster
        position="bottom-right"
        theme="dark"
        toastOptions={{
          style: {
            background: "#0D121D",
            border: "1px solid rgba(255,255,255,0.12)",
            color: "#F8FAFC",
          },
        }}
      />
    </div>
  );
}

export default App;
