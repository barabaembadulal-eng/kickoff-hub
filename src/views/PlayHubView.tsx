import { useState } from "react";
import {
  Award,
  BarChart3,
  Check,
  Clock,
  Crosshair,
  Crown,
  Flame,
  Globe,
  Lock,
  Play,
  Plus,
  Radio,
  Swords,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { ARENA_PRESETS, RANDOM_ALL_ARENA_KEY } from "../lib/catalog";
import {
  formatRankDisplay,
  getRankFromMmr,
  isPlacementPlaylist,
  PLACEMENT_MATCHES_REQUIRED,
  type PlaylistId,
} from "../lib/mmrEngine";
import type { MatchLengthFormat, SquadPrivacy } from "../types/hub";
import { RankEmblem } from "../components/RankEmblem";
import { ControllerGlyph } from "../components/ControllerGlyph";
import { MatchArenaView } from "./MatchArenaView";

type PlaySubMode = "competitive" | "casual" | "custom";

const REWARD_TIERS = [
  { name: "UNRANKED", color: "#64748B" },
  { name: "BRONZE", color: "#B45309" },
  { name: "SILVER", color: "#94A3B8" },
  { name: "GOLD", color: "#EAB308" },
  { name: "PLATINUM", color: "#06B6D4" },
  { name: "DIAMOND", color: "#3B82F6" },
  { name: "CHAMPION", color: "#A855F7" },
  { name: "GRAND CHAMP", color: "#EF4444" },
  { name: "SSL", color: "#D9FF3F" },
];

const PLAYLIST_CARDS: Array<{
  mode: "1v1" | "2v2" | "3v3";
  title: string;
  rankedId: PlaylistId;
  casualId: PlaylistId;
  accentFrom: string;
  accentTo: string;
  glowHex: string;
}> = [
  {
    mode: "1v1",
    title: "DUEL",
    rankedId: "ranked_1v1",
    casualId: "casual_1v1",
    accentFrom: "#0E2A3B",
    accentTo: "#0A131C",
    glowHex: "#38BDF8",
  },
  {
    mode: "2v2",
    title: "DOUBLES",
    rankedId: "ranked_2v2",
    casualId: "casual_2v2",
    accentFrom: "#1E1638",
    accentTo: "#0D0E19",
    glowHex: "#A855F7",
  },
  {
    mode: "3v3",
    title: "STANDARD",
    rankedId: "ranked_3v3",
    casualId: "casual_3v3",
    accentFrom: "#112920",
    accentTo: "#0A1311",
    glowHex: "#10B981",
  },
];

function formatQueueClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function describeQueueStage(
  elapsedSec: number,
  searchStage: "players" | "bots",
  onlineInQueue: number,
  otherFormatInQueue?: number,
  otherFormatLabel?: string
): string {
  if (searchStage === "players") {
    if ((otherFormatInQueue || 0) > 0 && otherFormatLabel) {
      return `${otherFormatInQueue} PLAYER${otherFormatInQueue === 1 ? "" : "S"} IN ${otherFormatLabel} QUEUE`;
    }
    const qNote = onlineInQueue > 1 ? `${onlineInQueue} in queue` : "live players";
    if (elapsedSec < 3) return `SEARCHING LIVE PLAYERS (${qNote})`;
    if (elapsedSec < 6) return `EXPANDING SEARCH (${qNote})`;
    return `BROADENING SEARCH (${qNote})`;
  }
  return "MATCHING OPPONENTS...";
}

export function PlayHubView() {
  const {
    career,
    squad,
    profile,
    setSquadPrivacy,
    queueState,
    launching,
    launchPercent,
    launchMessage,
    inOfflineMatch,
    matchFormat,
    setMatchFormat,
    selectedArena,
    setMatchConfig,
    setMyStatsModalOpen,
    setRankLadderOpen,
    connectedController,
    startMatchQueue,
    cancelMatchQueue,
    joinLeaderActiveMatch,
    stopOfflineMatch,
    setFriendsDrawerOpen,
    signalingConnected,
    serverPool,
  } = useHubStore();

  const [subMode, setSubModeState] = useState<PlaySubMode>(() => {
    try {
      const saved = localStorage.getItem("kickoffhub:playSubMode");
      if (saved === "competitive" || saved === "casual" || saved === "custom") return saved;
    } catch {}
    return "competitive";
  });
  const setSubMode = (next: PlaySubMode) => {
    setSubModeState(next);
    try {
      localStorage.setItem("kickoffhub:playSubMode", next);
    } catch {}
  };
  const [selectedCardMode, setSelectedCardModeState] = useState<"1v1" | "2v2" | "3v3">(() => {
    try {
      const saved = localStorage.getItem("kickoffhub:playCardMode");
      if (saved === "1v1" || saved === "2v2" || saved === "3v3") return saved;
    } catch {}
    return "2v2";
  });
  const setSelectedCardMode = (next: "1v1" | "2v2" | "3v3") => {
    setSelectedCardModeState(next);
    try {
      localStorage.setItem("kickoffhub:playCardMode", next);
    } catch {}
    // Seamless live queue mode switching: if currently searching in e.g. 2v2, clicking 1v1 or 3v3 immediately switches the active queue!
    if (
      queueState.active &&
      queueState.phase === "searching" &&
      !queueState.matchedHumanOpponent &&
      !launching
    ) {
      const nextPlaylist: PlaylistId =
        subMode === "casual" ? (`casual_${next}` as PlaylistId) : (`ranked_${next}` as PlaylistId);
      if (nextPlaylist !== queueState.playlist || next !== queueState.mode) {
        const modeMaxParty = next === "1v1" ? 1 : next === "2v2" ? 2 : 3;
        const playingPartyCount = squad
          ? squad.members.filter((m) => m.team !== "spectator").length
          : 1;
        if (playingPartyCount <= modeMaxParty) {
          const prevQuick = queueState.quickMode;
          cancelMatchQueue();
          startMatchQueue(nextPlaylist, next, prevQuick);
        }
      }
    }
  };

  const handleSubModeChange = (nextSub: PlaySubMode) => {
    setSubMode(nextSub);
    if (
      nextSub !== "custom" &&
      queueState.active &&
      queueState.phase === "searching" &&
      !queueState.matchedHumanOpponent &&
      !launching
    ) {
      const nextPlaylist: PlaylistId =
        nextSub === "casual"
          ? (`casual_${selectedCardMode}` as PlaylistId)
          : (`ranked_${selectedCardMode}` as PlaylistId);
      if (nextPlaylist !== queueState.playlist) {
        const prevQuick = queueState.quickMode;
        cancelMatchQueue();
        startMatchQueue(nextPlaylist, selectedCardMode, prevQuick);
      }
    }
  };

  const handleMatchFormatChange = (nextFmt: MatchLengthFormat) => {
    setMatchFormat(nextFmt);
    if (
      queueState.active &&
      queueState.phase === "searching" &&
      !queueState.matchedHumanOpponent &&
      !launching &&
      nextFmt !== matchFormat
    ) {
      const prevPlaylist = queueState.playlist;
      const prevMode = queueState.mode;
      const prevQuick = queueState.quickMode;
      cancelMatchQueue();
      startMatchQueue(prevPlaylist, prevMode, prevQuick);
    }
  };

  if (subMode === "custom") {
    return (
      <div className="h-full w-full flex flex-col overflow-hidden bg-[#090A0D]">
        <div className="px-8 py-3 border-b border-[#1E222E] bg-[#0B0C10] flex items-center justify-between shrink-0">
          <div className="inline-flex p-1 rounded-lg bg-[#12151D] border border-[#222736]">
            {(
              [
                ["competitive", "RANKED"],
                ["casual", "CASUAL"],
                ["custom", "CUSTOM"],
              ] as Array<[PlaySubMode, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubMode(id)}
                className={`h-8 px-4 rounded-md font-fc text-xs tracking-wider transition-colors ${
                  subMode === id ? "bg-[#D9FF3F] text-[#090A0D]" : "text-[#8B94A7] hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-xs font-fc tracking-wider text-[#7D8599]">
            CUSTOM MATCH STUDIO
          </span>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          <MatchArenaView />
        </div>
      </div>
    );
  }

  const isCasual = subMode === "casual";
  const selectedPlaylist: PlaylistId = isCasual
    ? (`casual_${selectedCardMode}` as PlaylistId)
    : (`ranked_${selectedCardMode}` as PlaylistId);
  const plRecord = career?.playlists?.[selectedPlaylist] || {
    mmr: 600,
    peakMmr: 600,
    wins: 0,
    losses: 0,
    matchesPlayed: 0,
    winStreak: 0,
  };
  const selectedRank = getRankFromMmr(plRecord.mmr);
  const rewardTierIdx = Math.min(8, career?.seasonRewardTierIndex ?? 0);
  const rewardWins = career?.seasonRewardWins ?? 0;
  const rewardTier = REWARD_TIERS[rewardTierIdx];
  const nextRewardTier = REWARD_TIERS[Math.min(8, rewardTierIdx + 1)];

  const isLeader = !squad || squad.hostUserId === profile?.userId;
  const isShort = matchFormat === "short";

  return (
    <div
      className="h-full w-full flex flex-col overflow-hidden relative"
      style={{
        background:
          "radial-gradient(ellipse 85% 58% at 50% 8%, #152133 0%, #090A0D 66%)",
      }}
    >
      {/* Clean Top Mode & Controls Strip */}
      <div className="px-8 py-3.5 border-b border-[#1E222E] bg-[#0B0C10]/90 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="inline-flex p-1 rounded-lg bg-[#12151D] border border-[#222736]">
          {(
            [
              ["competitive", "RANKED"],
              ["casual", "CASUAL"],
              ["custom", "CUSTOM"],
            ] as Array<[PlaySubMode, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => handleSubModeChange(id)}
              className={`h-8 px-4 rounded-md font-fc text-xs tracking-wider transition-colors press-scale ${
                subMode === id
                  ? "bg-[#D9FF3F] text-[#090A0D]"
                  : "text-[#8B94A7] hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {signalingConnected && serverPool.totalPrivateServers > 0 && (
            <div
              title="Dedicated Encrypted Private Server Pool — 100% hidden outside Kickoff Hub, merges players queuing the same mode and isolates different modes"
              className="h-8 px-3 rounded-md bg-[#111722] border border-[#223047] flex items-center gap-2 text-[11px] font-semibold text-[#C8D4E8]"
            >
              <span className="w-2 h-2 rounded-full bg-[#22C55E] shrink-0" />
              <span>
                PRIVATE SERVERS: {serverPool.totalPrivateServers} READY · HIDDEN
              </span>
            </div>
          )}
          <select
            value={selectedArena}
            disabled={!isLeader}
            onChange={(e) => setMatchConfig({ arena: e.target.value })}
            aria-label="Arena"
            className="h-8 max-w-[190px] px-3 rounded-md bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-[#D7DCE7] focus:outline-none focus:border-[#D9FF3F]"
          >
            <option value={RANDOM_ALL_ARENA_KEY} className="bg-[#0E1015]">
              All Maps ({ARENA_PRESETS.length})
            </option>
            {ARENA_PRESETS.map((a) => (
              <option key={a.upk} value={a.upk} className="bg-[#0E1015]">
                {a.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setRankLadderOpen(true)}
            className="h-8 px-3 rounded-md bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-[#D7DCE7] flex items-center gap-1.5 press-scale"
          >
            <Award className="w-3.5 h-3.5 text-[#D9FF3F]" />
            <span>Ranks</span>
          </button>

          <button
            type="button"
            onClick={() => setMyStatsModalOpen(true)}
            className="h-8 px-3 rounded-md bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-white flex items-center gap-1.5 press-scale"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#D9FF3F]" />
            <span>Stats</span>
          </button>

          {/* Party Privacy Quick Switch (Invite Only / Open · Friends) */}
          {(!squad || squad.hostUserId === profile?.userId) && (
            <div
              role="group"
              aria-label="Party Privacy"
              className="inline-flex items-center p-0.5 rounded-md bg-[#11131A]/90 border border-white/[0.08] gap-0.5"
            >
              {(
                [
                  { id: "invite_only" as SquadPrivacy, label: "Invite Only", Icon: Lock },
                  { id: "open" as SquadPrivacy, label: "Open (Friends)", Icon: Users },
                  { id: "code_join" as SquadPrivacy, label: "Code", Icon: Globe },
                ] as const
              ).map(({ id, label, Icon }) => {
                const curPrivacy = squad?.privacy || "invite_only";
                const active = curPrivacy === id || (id === "open" && curPrivacy === "friends_only");
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSquadPrivacy(id)}
                    title={
                      id === "open"
                        ? "Open to Friends: all your friends can join your lobby without an invite (strangers blocked)"
                        : `Set Party Privacy: ${label}`
                    }
                    className={`h-7 px-2 rounded text-[10px] font-bold flex items-center gap-1 transition-colors ${
                      active
                        ? "bg-[#D9FF3F]/15 text-[#D9FF3F] border border-[#D9FF3F]/45"
                        : "text-[#8A94A8] hover:text-white border border-transparent"
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span className="hidden xl:inline">{label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => setFriendsDrawerOpen(true)}
            className="h-8 px-3 rounded-md bg-[#11131A]/90 hover:bg-[#191D29] border border-white/[0.08] text-xs font-medium text-white flex items-center gap-1.5 press-scale"
          >
            <Users className="w-3.5 h-3.5 text-[#8A94A8]" />
            <span>{squad ? `Party ${squad.members.length}/3` : "Party"}</span>
          </button>
        </div>
      </div>

      {/* MAIN CENTER STAGE: 2-Column Premium Obsidian Layout (Queue Stage + Integrated Party Card) */}
      <div className="flex-1 min-h-0 flex flex-col justify-between px-6 sm:px-8 py-6 overflow-y-auto">
        <div className="max-w-7xl w-full mx-auto my-auto grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
        <div className="space-y-6 min-w-0">
          {/* Header + Long vs Short Match Selector */}
          <div className="flex items-end justify-between gap-4 flex-wrap">
            <div className="flex items-baseline gap-3">
              <h1 className="font-fc text-4xl md:text-5xl text-white tracking-[-0.03em] leading-none">
                {isCasual ? "CASUAL" : "RANKED"}
              </h1>
              <span className="font-mono-num text-xs font-semibold px-2.5 py-1 rounded-md bg-white/[0.06] border border-white/10 text-[#C4CBD9]">
                {!isCasual && isPlacementPlaylist(plRecord.matchesPlayed, false)
                  ? `UNRANKED · ${plRecord.matchesPlayed}/${PLACEMENT_MATCHES_REQUIRED} PLACEMENTS · ${selectedRank.mmr} MMR`
                  : `${formatRankDisplay(selectedRank)} · ${selectedRank.mmr} MMR`}
              </span>
            </div>

            {/* Match Length Toggle: Long (5:00 · 100% MMR) vs Short (First to 5 · 50% MMR) */}
            <div
              role="group"
              aria-label="Match Length"
              className="inline-flex p-1 rounded-lg bg-[#10141E] border border-[#252C3F] gap-1"
            >
              {(
                [
                  { id: "long" as MatchLengthFormat, title: "LONG · 5:00", tag: "100% MMR", Icon: Clock },
                  { id: "short" as MatchLengthFormat, title: "SHORT · FT5", tag: "50% MMR", Icon: Flame },
                ]
              ).map(({ id, title, tag, Icon }) => {
                const active = matchFormat === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleMatchFormatChange(id)}
                    className={`h-9 px-3.5 rounded-md font-fc text-xs tracking-wider flex items-center gap-2 transition-all press-scale ${
                      active
                        ? "bg-[#D9FF3F] text-[#090A0D] shadow-[0_0_18px_rgba(217,255,63,0.22)]"
                        : "text-[#9AA3B5] hover:text-white hover:bg-white/[0.04]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{title}</span>
                    <span
                      className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded ${
                        active ? "bg-[#090A0D]/15 text-[#090A0D]" : "bg-white/[0.07] text-[#C4CBD9]"
                      }`}
                    >
                      {tag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3 Clean Visual Playlist Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {PLAYLIST_CARDS.map((card) => {
              const pid = isCasual ? card.casualId : card.rankedId;
              const rec = career?.playlists?.[pid] || {
                mmr: 600,
                peakMmr: 600,
                wins: 0,
                losses: 0,
                matchesPlayed: 0,
                winStreak: 0,
              };
              const rank = getRankFromMmr(rec.mmr);
              const inPlacements = !isCasual && isPlacementPlaylist(rec.matchesPlayed, false);
              const selected = selectedCardMode === card.mode;

              return (
                <button
                  key={card.mode}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedCardMode(card.mode)}
                  style={{
                    background: `linear-gradient(155deg, ${card.accentFrom} 0%, ${card.accentTo} 100%)`,
                  }}
                  className={`group relative text-left rounded-xl p-6 border-2 transition-all press-scale overflow-hidden ${
                    selected
                      ? "border-[#D9FF3F] shadow-[0_18px_42px_rgba(0,0,0,0.6),0_0_24px_rgba(217,255,63,0.14)] scale-[1.015]"
                      : "border-[#222938] hover:border-[#3A445C] opacity-85 hover:opacity-100"
                  }`}
                >
                  <div
                    className="absolute inset-x-0 top-0 h-1 transition-opacity"
                    style={{
                      backgroundColor: selected ? "#D9FF3F" : card.glowHex,
                      opacity: selected ? 1 : 0.45,
                    }}
                  />

                  <div className="space-y-6">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-fc text-4xl text-white leading-none tracking-tight">
                          {card.mode.toUpperCase()}
                        </div>
                        <div className="font-fc text-sm text-[#D9FF3F] tracking-[0.14em] mt-1">
                          {card.title}
                        </div>
                      </div>
                      <RankEmblem rank={rank} size="lg" />
                    </div>

                    <div className="pt-4 border-t border-white/10 space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className="font-fc text-sm tracking-wide whitespace-nowrap"
                          style={{ color: inPlacements ? "#94A3B8" : rank.accentHex }}
                        >
                          {isCasual
                            ? `CASUAL · ${rank.shortName}`
                            : inPlacements
                              ? `UNRANKED · ${rec.matchesPlayed}/${PLACEMENT_MATCHES_REQUIRED}`
                              : formatRankDisplay(rank).toUpperCase()}
                        </span>
                        <span className="font-mono-num text-base font-bold text-white tabular-nums">
                          {rec.mmr}
                        </span>
                      </div>

                      {inPlacements ? (
                        <div className="flex items-center gap-1">
                          {Array.from({ length: PLACEMENT_MATCHES_REQUIRED }).map((_, i) => (
                            <div
                              key={i}
                              className="h-2 flex-1 rounded-sm transition-colors"
                              style={{
                                backgroundColor: i < rec.matchesPlayed ? "#D9FF3F" : "rgba(0,0,0,0.5)",
                              }}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="h-2 w-full rounded-full bg-black/50 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.max(8, rank.divisionProgressPct)}%`,
                              backgroundColor: rank.colorHex,
                            }}
                          />
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] font-mono-num text-[#9AA3B5]">
                        <span>
                          {rec.wins}W – {rec.losses}L
                        </span>
                        <span>
                          {inPlacements
                            ? `${PLACEMENT_MATCHES_REQUIRED - rec.matchesPlayed} LEFT TO RANK`
                            : rank.nextDivisionLabel
                              ? `+${rank.mmrToNextDivision} → ${rank.nextDivisionLabel}`
                              : `PEAK ${rec.peakMmr}`}
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* SINGLE PRIMARY QUICK QUEUE ACTION BAR */}
          <div className="rounded-xl kh-surface p-4 sm:p-5 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 flex-wrap min-w-0">
              <Swords className="w-4 h-4 text-[#D9FF3F] shrink-0" />
              <span className="font-fc text-base text-white tracking-wide">
                {isCasual ? "CASUAL" : "RANKED"} {selectedCardMode.toUpperCase()}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded font-fc text-[11px] tracking-wider border ${
                  isShort
                    ? "bg-[#D9FF3F]/15 border-[#D9FF3F]/45 text-[#D9FF3F]"
                    : "bg-white/[0.06] border-white/15 text-[#D7DCE7]"
                }`}
              >
                {isShort ? "SHORT · FT5 · 50% MMR" : "LONG · 5:00 · 100% MMR"}
              </span>
              <span className="px-2.5 py-0.5 rounded bg-[#151A26] border border-[#252D40] font-mono-num text-[10px] text-[#9AA3B5]">
                PAUSE MENU FF {isShort ? "@ 1:15" : "@ 2:30"}
              </span>
            </div>

            <div className="w-full md:w-[320px] shrink-0">
              {queueState.active && queueState.phase !== "launching" ? (
                <div className="h-12 px-4 rounded-lg bg-[#141925] border border-[#D9FF3F]/60 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Radio className="w-4 h-4 text-[#D9FF3F] animate-pulse shrink-0" />
                    <div className="min-w-0">
                      <div className="font-fc text-xs text-white tracking-wider truncate">
                        {queueState.matchedHumanOpponent
                          ? `LIVE: ${queueState.matchedHumanOpponent.displayName}`
                          : queueState.phase === "found"
                            ? `MATCH FOUND · ${queueState.countdownSec}...`
                            : `${queueState.playlist.startsWith("casual") ? "CASUAL" : "RANKED"} ${queueState.mode.toUpperCase()} · ${isShort ? "FT5" : "5:00"} · ${formatQueueClock(queueState.elapsedSec)}`}
                      </div>
                      <div className="font-mono-num text-[10px] text-[#8B94A7] truncate">
                        {queueState.matchedHumanOpponent
                          ? "CONNECTING TO PRIVATE ARENA..."
                          : queueState.phase === "found"
                            ? "LAUNCHING ARENA..."
                            : describeQueueStage(
                                queueState.elapsedSec,
                                queueState.searchStage,
                                queueState.onlineInQueue,
                                queueState.otherFormatInQueue,
                                queueState.otherFormatLabel
                              )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={cancelMatchQueue}
                    className="h-7 px-2.5 rounded bg-[#23293A] hover:bg-rose-600 text-[10px] font-fc text-white transition-colors shrink-0"
                  >
                    CANCEL
                  </button>
                </div>
              ) : launching ? (
                <div className="relative w-full h-12 rounded-lg bg-[#151821] border border-[#2A3042] overflow-hidden select-none">
                  <div
                    className="absolute inset-y-0 left-0 bg-[#D9FF3F] transition-[width] duration-300 ease-out"
                    style={{ width: `${Math.max(4, launchPercent)}%` }}
                  />
                  <div className="relative z-10 h-full flex items-center justify-between px-4 font-fc text-sm tracking-wide">
                    <span className={launchPercent > 48 ? "text-[#090A0D]" : "text-white"}>
                      LOADING ARENA...
                    </span>
                    <span
                      className={`font-mono-num font-bold ${
                        launchPercent > 80 ? "text-[#090A0D]" : "text-[#D9FF3F]"
                      }`}
                    >
                      {launchPercent}%
                    </span>
                  </div>
                </div>
              ) : inOfflineMatch ? (
                <button
                  type="button"
                  onClick={stopOfflineMatch}
                  className="w-full h-12 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-fc text-sm tracking-wide flex items-center justify-center gap-2 press-scale"
                >
                  <X className="w-4 h-4" />
                  <span>END MATCH &amp; RETURN</span>
                </button>
              ) : !isLeader && squad?.queueState?.active ? (
                <div className="h-12 px-4 rounded-lg bg-[#141925] border border-[#D9FF3F]/60 flex items-center gap-2.5">
                  <Radio className="w-4 h-4 text-[#D9FF3F] animate-pulse shrink-0" />
                  <span className="font-fc text-xs text-white tracking-wider truncate">
                    {squad.queueState.phase === "found"
                      ? "MATCH FOUND · LAUNCHING..."
                      : `PARTY QUEUING ${squad.queueState.mode.toUpperCase()}...`}
                  </span>
                </div>
              ) : !isLeader && squad?.status === "launching" ? (
                <div className="relative w-full h-12 rounded-lg bg-[#151821] border border-[#D9FF3F]/50 overflow-hidden select-none">
                  <div
                    className="absolute inset-y-0 left-0 bg-[#D9FF3F] transition-[width] duration-300 ease-out"
                    style={{ width: `${Math.max(12, squad.matchLoad?.overallPercent ?? 18)}%` }}
                  />
                  <div className="relative z-10 h-full flex items-center justify-between px-4 font-fc text-xs tracking-wide">
                    <span className={(squad.matchLoad?.overallPercent ?? 18) > 48 ? "text-[#090A0D]" : "text-white"}>
                      STARTING SERVER...
                    </span>
                    <span className="font-mono-num font-bold text-[#D9FF3F]">
                      {squad.matchLoad?.overallPercent ?? 18}%
                    </span>
                  </div>
                </div>
              ) : !isLeader && squad?.status === "in_match" && squad?.activeMatch ? (
                <button
                  type="button"
                  onClick={() => joinLeaderActiveMatch(squad.activeMatch!, true)}
                  className="w-full h-12 rounded-lg bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-sm tracking-wide flex items-center justify-center gap-2 press-scale"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>JOIN PARTY MATCH</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!isLeader}
                  onClick={() => startMatchQueue(selectedPlaylist, selectedCardMode, true)}
                  className="w-full h-12 px-5 rounded-lg bg-[#D9FF3F] hover:bg-[#e5ff70] disabled:opacity-40 text-[#090A0D] font-fc text-base tracking-wide flex items-center justify-center gap-2.5 shadow-[0_8px_24px_rgba(217,255,63,0.22)] press-scale"
                >
                  {connectedController ? (
                    <ControllerGlyph family={connectedController.family} action="alt" size="xs" />
                  ) : (
                    <Zap className="w-4 h-4 fill-current" />
                  )}
                  <span>
                    {!isLeader
                      ? "WAITING FOR PARTY LEADER"
                      : `QUICK QUEUE · ${selectedCardMode.toUpperCase()}`}
                  </span>
                </button>
              )}
              {launching && launchMessage && (
                <div className="text-[11px] text-[#8B94A7] mt-1.5 truncate">{launchMessage}</div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT SIDEBAR: INTEGRATED PARTY PANEL (Matching v3.0 Obsidian Design) */}
        <aside className="rounded-2xl kh-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-fc text-sm tracking-[0.06em] text-white">
                PARTY · {squad ? squad.members.length : 1}/3
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFriendsDrawerOpen(true)}
              className="h-7 px-2.5 rounded-md bg-[#151A26] hover:bg-[#1E2538] border border-white/10 text-[11px] font-bold text-[#D7DCE7] flex items-center gap-1"
            >
              <Plus className="w-3 h-3 text-[#D9FF3F]" />
              <span>Invite</span>
            </button>
          </div>

          {/* Party Privacy Control (Invite Only vs Open · Friends) */}
          {(!squad || squad.hostUserId === profile?.userId) && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#090B10] border border-white/[0.07]">
              {(
                [
                  { id: "invite_only" as SquadPrivacy, label: "Invite Only", Icon: Lock },
                  { id: "open" as SquadPrivacy, label: "Open (Friends)", Icon: Users },
                ] as const
              ).map(({ id, label, Icon }) => {
                const curPrivacy = squad?.privacy || "invite_only";
                const active = curPrivacy === id || (id === "open" && curPrivacy === "friends_only");
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSquadPrivacy(id)}
                    className={`h-8 px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      active
                        ? "bg-[#D9FF3F]/15 border border-[#D9FF3F]/45 text-[#D9FF3F]"
                        : "border border-transparent text-[#8A94A8] hover:text-white"
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Live Party Roster */}
          <div className="space-y-2">
            {(squad?.members ?? [
              {
                userId: profile?.userId || "me",
                displayName: profile?.displayName || "You",
                avatarColor: "#D9FF3F",
                ready: true,
              },
            ]).map((member) => {
              const isHostMember = member.userId === (squad?.hostUserId || profile?.userId || "me");
              return (
                <div
                  key={member.userId}
                  className="p-2.5 rounded-xl bg-[#0B0E16]/90 border border-white/[0.06] flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold text-[#080A10] shrink-0"
                      style={{ backgroundColor: member.avatarColor || "#38BDF8" }}
                    >
                      {member.displayName.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{member.displayName}</span>
                        {isHostMember && <Crown className="w-3 h-3 text-[#D9FF3F] shrink-0" />}
                      </div>
                      <div className="text-[10px] text-[#7D879C]">
                        {isHostMember ? "Party Leader" : "Party Member"}
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>Ready</span>
                  </span>
                </div>
              );
            })}

            {(!squad || squad.members.length < 3) && (
              <button
                type="button"
                onClick={() => setFriendsDrawerOpen(true)}
                className="w-full h-11 rounded-xl border border-dashed border-white/15 hover:border-[#D9FF3F]/45 bg-white/[0.02] hover:bg-white/[0.04] text-xs font-semibold text-[#8A94A8] hover:text-white flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Invite Party Member</span>
              </button>
            )}
          </div>
        </aside>
        </div>

        {/* SEASON REWARD PROGRESS BAR */}
        <div className="max-w-7xl w-full mx-auto pt-4 mt-4 border-t border-white/[0.08] flex items-center justify-between gap-6 flex-wrap">
          <div className="flex items-center gap-2.5">
            <Award className="w-4 h-4" style={{ color: rewardTier.color }} />
            <span className="font-fc text-sm tracking-wide" style={{ color: rewardTier.color }}>
              {rewardTier.name}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-[#6D7588]">
              REWARD
            </span>
          </div>

          <div className="flex-1 max-w-md flex items-center gap-1.5">
            {Array.from({ length: 10 }).map((_, idx) => {
              const filled = idx < rewardWins;
              return (
                <div
                  key={idx}
                  className="h-2.5 flex-1 rounded-sm transition-colors"
                  style={{
                    transform: "skewX(-12deg)",
                    backgroundColor: filled ? nextRewardTier.color : "#1B202E",
                  }}
                />
              );
            })}
          </div>

          <div className="font-mono-num text-xs text-white flex items-center gap-2">
            <Crosshair className="w-3.5 h-3.5 text-[#D9FF3F]" />
            <span>
              {rewardWins} / 10 WINS → {nextRewardTier.name}
            </span>
            {career?.matchHistory?.[0] && (
              <span className="text-emerald-400 flex items-center gap-1 ml-2">
                <Check className="w-3.5 h-3.5" />
                <span>Synced</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
