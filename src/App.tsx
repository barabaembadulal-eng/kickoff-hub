import { useEffect, useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Toaster } from "sonner";
import { TopBroadcastBar } from "./components/TopBroadcastBar";
import { BottomControlBar } from "./components/BottomControlBar";
import { FriendsDrawer } from "./components/FriendsDrawer";
import { SetupModal } from "./components/SetupModal";
import { SettingsModal } from "./components/SettingsModal";
import { EacBlockModal } from "./components/EacBlockModal";
import { DiagnosticsModal } from "./components/DiagnosticsModal";
import { UpdateOverlay } from "./components/UpdateOverlay";
import { AccountVerifyModal } from "./components/AccountVerifyModal";
import { RankLadderModal } from "./components/RankLadderModal";
import { NotificationOverlay } from "./components/NotificationOverlay";
import { PostMatchModal } from "./components/PostMatchModal";
import { CompetitorTrackerModal } from "./components/CompetitorTrackerModal";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PlayHubView } from "./views/PlayHubView";
import { WorkshopView } from "./views/WorkshopView";
import { TournamentsView } from "./views/TournamentsView";
import { LeaderboardView } from "./views/LeaderboardView";
import { CoachAnalysisView } from "./views/CoachAnalysisView";
import { PublicServersView } from "./views/PublicServersView";
import { useHubStore } from "./store/hubStore";
import { useGamepadAndShortcuts } from "./hooks/useGamepad";
import type { LeaderboardEntry } from "./types/hub";
import { computeCompetitorRating, computeRealPlayerConsistency } from "./lib/mmrEngine";

export function App() {
  const activeTab = useHubStore((s) => s.activeTab);
  const bootstrap = useHubStore((s) => s.bootstrap);
  const postMatchModalOpen = useHubStore((s) => s.postMatchModalOpen);
  const setPostMatchModalOpen = useHubStore((s) => s.setPostMatchModalOpen);
  const latestMatchReport = useHubStore((s) => s.latestMatchReport);
  const myStatsModalOpen = useHubStore((s) => s.myStatsModalOpen);
  const setMyStatsModalOpen = useHubStore((s) => s.setMyStatsModalOpen);
  const setActiveTab = useHubStore((s) => s.setActiveTab);
  const startMatchQueue = useHubStore((s) => s.startMatchQueue);
  const leaderboard = useHubStore((s) => s.leaderboard);
  const profile = useHubStore((s) => s.profile);
  const displayName = useHubStore((s) => s.displayName);
  const career = useHubStore((s) => s.career);

  const myTrackerEntry = useMemo<LeaderboardEntry | null>(() => {
    if (!myStatsModalOpen) return null;
    if (profile?.userId) {
      const fromBoard = leaderboard.find((e) => e.userId === profile.userId);
      if (fromBoard) return fromBoard;
    }
    const pls = career?.playlists || {};
    const m1 = pls.ranked_1v1?.mmr ?? 600;
    const m2 = pls.ranked_2v2?.mmr ?? 600;
    const m3 = pls.ranked_3v3?.mmr ?? 600;
    const peakMmr = Math.max(m1, m2, m3);
    const history = career?.matchHistory || [];
    const wins = Object.values(pls).reduce((a, p) => a + (p?.wins || 0), 0);
    const losses = Object.values(pls).reduce((a, p) => a + (p?.losses || 0), 0);
    const goals = history.reduce((a, m) => a + (m.scoreboard?.goals || 0), 0);
    const assists = history.reduce((a, m) => a + (m.scoreboard?.assists || 0), 0);
    const saves = history.reduce((a, m) => a + (m.scoreboard?.saves || 0), 0);
    const shots = history.reduce((a, m) => a + (m.scoreboard?.shots || 0), 0);
    const recentMatches = history.slice(0, 30).map((m) => {
      const mySc = m.humanTeam === 1 ? m.orangeScore : m.blueScore;
      const oppSc = m.humanTeam === 1 ? m.blueScore : m.orangeScore;
      return {
        score: `${mySc}-${oppSc}`,
        won: m.won,
        opponent: m.opponents?.[0] || "Custom Bot",
        arena: m.arena || "Stadium_P",
        mode: m.mode || "2v2",
        goals: m.scoreboard?.goals || 0,
        assists: m.scoreboard?.assists || 0,
        saves: m.scoreboard?.saves || 0,
        shots: m.scoreboard?.shots || 0,
        rating: computeCompetitorRating({
          wins: m.won ? 1 : 0,
          losses: m.won ? 0 : 1,
          goalsPerGame: m.scoreboard?.goals || 0,
          assistsPerGame: m.scoreboard?.assists || 0,
          savesPerGame: m.scoreboard?.saves || 0,
          shotsPerGame: m.scoreboard?.shots || 0,
          mmr: m.mmrAfter,
        }),
        mmrDelta: m.mmrDelta,
        mmrAfter: m.mmrAfter,
        ts: m.timestamp,
      };
    });
    const mmrHistory = [...history].reverse().slice(-30).map((m) => m.mmrAfter);
    const realConsistency = computeRealPlayerConsistency(history);
    return {
      rank: leaderboard.filter((e) => e.peakMmr > peakMmr).length + 1,
      userId: profile?.userId || "local-player",
      displayName: profile?.displayName || displayName || "Player",
      friendCode: profile?.friendCode || "LOCAL#0001",
      avatarColor: profile?.avatarColor || "#D9FF3F",
      mmr1v1: m1,
      mmr2v2: m2,
      mmr3v3: m3,
      matches1v1: pls.ranked_1v1?.matchesPlayed ?? 0,
      matches2v2: pls.ranked_2v2?.matchesPlayed ?? 0,
      matches3v3: pls.ranked_3v3?.matchesPlayed ?? 0,
      peakMmr,
      wins,
      losses,
      tournamentWins: career?.tournamentWins ?? 0,
      online: true,
      isBot: false,
      role: "Competitor",
      consistency: realConsistency,
      goals,
      assists,
      saves,
      shots,
      recentMatches,
      mmrHistory,
      platform: profile?.platform,
      platformId: profile?.platformId,
      platformHandle: profile?.platformHandle,
      verified: profile?.verified,
      updatedAt: Date.now(),
    };
  }, [myStatsModalOpen, profile, leaderboard, career, displayName]);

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
    <div className="h-screen w-screen flex flex-col overflow-hidden relative bg-[#08090D]">
      {/* Atmospheric Arena Depth Layer (tasteful stadium photography + obsidian vignette + Blue/Orange floodlights) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      >
        <img
          src="/assets/v3/banners/arena-midnight.jpg"
          alt=""
          className="w-full h-full object-cover opacity-[0.20] scale-105"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 60% 45% at 12% 0%, rgba(56,189,248,0.12), transparent 65%), radial-gradient(ellipse 60% 45% at 88% 0%, rgba(251,146,60,0.10), transparent 65%), linear-gradient(180deg, rgba(8,9,13,0.72) 0%, rgba(8,9,13,0.88) 45%, rgba(8,9,13,0.97) 100%)",
          }}
        />
      </div>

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
            ) : activeTab === "workshop" ? (
              <ErrorBoundary fallbackTitle="WORKSHOP MAPS RECOVERED">
                <WorkshopView />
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
            ) : (
              <ErrorBoundary fallbackTitle="PUBLIC SERVERS RECOVERED">
                <PublicServersView />
              </ErrorBoundary>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <BottomControlBar />

      <FriendsDrawer />
      <SetupModal />
      <SettingsModal />
      <AccountVerifyModal />
      <RankLadderModal />
      <NotificationOverlay />
      <EacBlockModal />
      <DiagnosticsModal />
      <UpdateOverlay />

      {postMatchModalOpen && latestMatchReport && (
        <PostMatchModal
          summary={latestMatchReport}
          onClose={() => setPostMatchModalOpen(false)}
          onQueueAgain={(playlist, mode) => {
            setActiveTab("match");
            startMatchQueue(playlist, mode);
          }}
          onOpenMyStats={() => setMyStatsModalOpen(true)}
          onOpenCoach={() => setActiveTab("coach")}
        />
      )}

      <CompetitorTrackerModal
        entry={myTrackerEntry}
        isMe={true}
        onClose={() => setMyStatsModalOpen(false)}
      />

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
