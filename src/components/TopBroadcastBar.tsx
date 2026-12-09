import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Activity, Download, Maximize2, Power, Settings, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { desktopApi } from "../lib/api";
import { getRankFromMmr, isPlacementPlaylist } from "../lib/mmrEngine";
import { RankEmblem } from "./RankEmblem";
import { ControllerGlyph } from "./ControllerGlyph";
import type { HubTab } from "../types/hub";

const NAV_TABS: Array<{ id: HubTab; label: string }> = [
  { id: "match", label: "PLAY" },
  { id: "workshop", label: "WORKSHOP" },
  { id: "tournaments", label: "TOURNAMENTS" },
  { id: "leaderboard", label: "LEADERBOARD" },
  { id: "coach", label: "COACH" },
  { id: "public", label: "PUBLIC" },
];

export function TopBroadcastBar() {
  const {
    activeTab,
    setActiveTab,
    safety,
    career,
    provisioning,
    latestVersions,
    squad,
    friends,
    incomingInvite,
    incomingFriendRequests,
    profile,
    connectedController,
    setFriendsDrawerOpen,
    setAccountModalOpen,
    setRankLadderOpen,
    setSetupModalOpen,
    setSettingsModalOpen,
    setEacModalOpen,
    exitApplication,
  } = useHubStore();

  const onlineFriends = friends.filter((f) => f.status !== "offline").length;
  const pendingSocialAlerts = (incomingInvite ? 1 : 0) + incomingFriendRequests.length;
  const needsSetup = !provisioning || !provisioning.fastJoinReady;
  const updateCount = (provisioning?.components ?? []).filter((c) => {
    const latest = latestVersions[c.id]?.latestVersion;
    if (!c.installed || !latest) return false;
    return !c.version || c.version === "installed" || c.version === "detected" || c.version !== latest;
  }).length;

  const r1 = career?.playlists?.ranked_1v1;
  const r2 = career?.playlists?.ranked_2v2;
  const r3 = career?.playlists?.ranked_3v3;
  const rankedPlaced = [r1, r2, r3].filter((p) => p && !isPlacementPlaylist(p.matchesPlayed, false));
  const peakMmr =
    rankedPlaced.length > 0
      ? Math.max(...rankedPlaced.map((p) => p!.mmr))
      : Math.max(r1?.mmr ?? 600, r2?.mmr ?? 600, r3?.mmr ?? 600);
  const allUnranked = rankedPlaced.length === 0;
  const topRank = getRankFromMmr(peakMmr);

  const toggleFullscreen = async () => {
    const nativeBridge = (
      window as unknown as { kickoffNative?: { toggleFullscreen?: () => Promise<boolean> } }
    ).kickoffNative;
    if (nativeBridge?.toggleFullscreen) {
      await nativeBridge.toggleFullscreen().catch(() => {});
      return;
    }
    try {
      await desktopApi.toggleWindowFullscreen();
      return;
    } catch {
      // browser fallback
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  const [appVersion, setAppVersion] = useState("3.1.0");
  const [preflightOk, setPreflightOk] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const applyReport = (rep: { appVersion?: string; healthy?: boolean; failCount?: number }) => {
      if (!active || !rep) return;
      if (rep.appVersion) setAppVersion(rep.appVersion);
      setPreflightOk(typeof rep.healthy === "boolean" ? rep.healthy : (rep.failCount ?? 0) === 0);
    };
    desktopApi
      .runPreflightDiagnostics()
      .then(applyReport)
      .catch(() => {});

    const onUpdated = (evt: Event) => {
      const detail = (evt as CustomEvent<{ appVersion?: string; healthy?: boolean; failCount?: number }>).detail;
      if (detail) applyReport(detail);
    };
    window.addEventListener("kickoff:preflight-updated", onUpdated);
    return () => {
      active = false;
      window.removeEventListener("kickoff:preflight-updated", onUpdated);
    };
  }, []);

  const openDiagnostics = (tab: "diagnostics" | "changelog" = "diagnostics") => {
    window.dispatchEvent(new CustomEvent("kickoff:open-diagnostics", { detail: { tab } }));
  };

  return (
    <header className="h-14 px-6 flex items-center justify-between border-b border-white/[0.08] bg-[#0B0C10]/90 backdrop-blur-md shrink-0 z-30 shadow-[0_4px_24px_rgba(0,0,0,0.45)]">
      {/* Left: Stark FC27 x RL Brand + Version/Diagnostics Pill + Clean Underline Tabs */}
      <div className="flex items-center gap-6 h-full min-w-0">
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("match")}
            className="flex items-center gap-2.5 focus:outline-none press-scale shrink-0"
            aria-label="Kickoff Hub"
          >
            <span className="w-2.5 h-6 bg-[#D9FF3F] block" />
            <span className="font-fc text-lg text-white tracking-[-0.03em]">KICKOFF</span>
          </button>
          <button
            type="button"
            onClick={() => openDiagnostics(preflightOk === false ? "diagnostics" : "changelog")}
            title="View Version, Update Log & System Diagnostics"
            className={`h-7 px-2.5 rounded-md border text-[11px] font-bold tracking-wide flex items-center gap-1.5 transition-colors tabular-nums ${
              preflightOk === false
                ? "bg-rose-500/15 border-rose-500/45 text-rose-300 hover:bg-rose-500/25"
                : "bg-[#11131A] border-white/10 text-[#9CA5B8] hover:text-white hover:border-[#D9FF3F]/50"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                preflightOk === false
                  ? "bg-rose-400 animate-pulse"
                  : preflightOk === true
                    ? "bg-emerald-400"
                    : "bg-[#6D7588]"
              }`}
            />
            <span>v{appVersion}</span>
            {preflightOk === false && <Activity className="w-3 h-3 text-rose-300" />}
          </button>
        </div>

        <nav className="flex items-center gap-5 h-full overflow-x-auto" aria-label="Main Navigation">
          {connectedController && (
            <ControllerGlyph family={connectedController.family} action="prev_tab" size="xs" />
          )}
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative h-full flex items-center font-fc text-xs sm:text-sm tracking-[0.05em] whitespace-nowrap transition-colors ${
                  active ? "text-white" : "text-[#6D7588] hover:text-[#C4CBD9]"
                }`}
              >
                <span>{tab.label}</span>
                {active && (
                  <motion.span
                    layoutId="topNavUnderline"
                    transition={{ type: "spring", stiffness: 520, damping: 40 }}
                    className="absolute left-0 right-0 bottom-0 h-[3px] bg-[#D9FF3F]"
                  />
                )}
              </button>
            );
          })}
          {connectedController && (
            <ControllerGlyph family={connectedController.family} action="next_tab" size="xs" />
          )}
        </nav>
      </div>

      {/* Right: Live MMR Pill + Utility Controls + Fullscreen + Native EXIT */}
      <div className="flex items-center gap-2 shrink-0">
        {!safety.safeToLaunchOffline ? (
          <button
            type="button"
            onClick={() => setEacModalOpen(true)}
            className="h-8 px-3 rounded bg-rose-600 text-white text-xs font-semibold flex items-center gap-1.5 press-scale"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Close EAC RL</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setRankLadderOpen(true)}
            className="hidden xl:flex items-center gap-2 px-2.5 h-8 rounded bg-[#121620] border border-[#222838] hover:border-[#D9FF3F]/60 transition-colors"
            title={`Peak Rank: ${topRank.tierName} Div ${topRank.divisionRoman} (${peakMmr} MMR) — Click to open full Rank Ladder`}
          >
            <RankEmblem rank={topRank} size="sm" />
            <span className="font-mono-num text-[11px] font-bold text-white">{peakMmr}</span>
            <span className="text-[10px] font-fc text-[#9AA3B5]">
              {allUnranked ? "UNRANKED" : `${topRank.shortName} · ${topRank.divisionRoman}`}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setAccountModalOpen(true)}
          className={`h-8 px-2.5 rounded text-xs font-medium flex items-center gap-1.5 border transition-colors press-scale ${
            profile?.verified && profile.platform
              ? profile.platform === "steam"
                ? "bg-sky-500/15 border-sky-400/45 text-sky-200 hover:bg-sky-500/25"
                : "bg-indigo-500/15 border-indigo-400/45 text-indigo-200 hover:bg-indigo-500/25"
              : "bg-[#151821] border-[#D9FF3F]/45 text-[#D9FF3F] hover:bg-[#1C202C]"
          }`}
          title="Verify Steam or Epic Games account for Leaderboard tag & Cross-Device Sign-In"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span className="hidden md:inline max-w-[130px] truncate">
            {profile?.verified && profile.platform
              ? `${profile.platform.toUpperCase()} · ${profile.platformHandle || profile.displayName}`
              : "Verify Steam/Epic"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSetupModalOpen(true)}
          className={`h-8 px-2.5 rounded text-xs font-medium flex items-center gap-1.5 border transition-colors press-scale ${
            needsSetup
              ? "bg-[#D9FF3F] border-[#D9FF3F] text-[#090A0D] font-semibold"
              : updateCount > 0
                ? "bg-[#151821] border-amber-400/50 text-amber-200 hover:bg-[#1C202C]"
                : "bg-[#151821] border-[#252A38] text-[#D7DCE7] hover:bg-[#1C202C]"
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{updateCount > 0 ? `Packages (${updateCount})` : "Packages"}</span>
        </button>

        <button
          type="button"
          onClick={() => setFriendsDrawerOpen(true)}
          className={`relative h-8 px-2.5 rounded text-xs font-medium flex items-center gap-1.5 border transition-colors press-scale ${
            pendingSocialAlerts > 0
              ? "bg-[#D9FF3F]/15 border-[#D9FF3F]/60 text-[#D9FF3F] hover:bg-[#D9FF3F]/25"
              : "bg-[#151821] hover:bg-[#1C202C] border-[#252A38] text-[#E6EBF5]"
          }`}
        >
          <Users className={`w-3.5 h-3.5 ${pendingSocialAlerts > 0 ? "text-[#D9FF3F]" : "text-[#8B94A7]"}`} />
          <span className="hidden sm:inline">{squad ? `Squad ${squad.members.length}/6` : "Squad"}</span>
          {connectedController && (
            <ControllerGlyph family={connectedController.family} action="squad" size="xs" />
          )}
          {pendingSocialAlerts > 0 ? (
            <span className="px-1.5 py-0.5 rounded-full bg-[#D9FF3F] text-[#090A0D] font-mono-num text-[10px] font-bold leading-none animate-pulse">
              {pendingSocialAlerts}
            </span>
          ) : (
            onlineFriends > 0 && (
              <span className="font-mono-num text-[10px] text-[#D9FF3F]">{onlineFriends}</span>
            )
          )}
        </button>

        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          className="h-8 w-8 rounded bg-[#151821] hover:bg-[#1C202C] border border-[#252A38] flex items-center justify-center text-[#8B94A7] hover:text-white transition-colors press-scale"
          aria-label="Settings"
          title="Settings (Steam/Epic, Profile, BakkesMod)"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleFullscreen}
          className="h-8 w-8 rounded bg-[#151821] hover:bg-[#1C202C] border border-[#252A38] flex items-center justify-center text-[#8B94A7] hover:text-white transition-colors press-scale"
          aria-label="Toggle Fullscreen"
          title="Toggle Fullscreen (F11)"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={exitApplication}
          className="h-8 px-2.5 rounded bg-[#1A1318] hover:bg-rose-600 border border-rose-500/35 text-rose-300 hover:text-white text-[11px] font-fc tracking-wide flex items-center gap-1.5 transition-colors press-scale"
          aria-label="Exit Kickoff Hub"
          title="Exit Kickoff Hub completely"
        >
          <Power className="w-3.5 h-3.5" />
          <span>EXIT</span>
        </button>
      </div>
    </header>
  );
}
