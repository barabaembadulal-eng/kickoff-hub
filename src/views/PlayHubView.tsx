import { useState } from "react";
import {
  Award,
  BarChart3,
  Check,
  Clock,
  Crosshair,
  Flame,
  Play,
  Radio,
  Sliders,
  Swords,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { ARENA_PRESETS, RANDOM_ALL_ARENA_KEY } from "../lib/catalog";
import {
  BOT_PLAYSTYLES,
  CALIBRATION_PRESETS,
  formatRankDisplay,
  getRankFromMmr,
  type PlaylistId,
} from "../lib/mmrEngine";
import type { BotPlaystyle, MatchLengthFormat } from "../types/hub";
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
  targetMmr: number,
  searchStage: "players" | "bots",
  onlineInQueue: number
): string {
  if (searchStage === "players") {
    const qNote = onlineInQueue > 1 ? `${onlineInQueue} in queue` : "live players";
    if (elapsedSec < 5) return `PLAYERS · ~${targetMmr} MMR (${qNote})`;
    return `EXPANDING ±300 MMR...`;
  }
  return `MATCHING BOTS · ~${targetMmr} MMR`;
}

export function PlayHubView() {
  const {
    career,
    squad,
    profile,
    queueState,
    launching,
    launchPercent,
    launchMessage,
    inOfflineMatch,
    globalBotPlaystyle,
    setGlobalBotPlaystyle,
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
    calibrateSkillMmr,
    setFriendsDrawerOpen,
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
  };
  const [calibrateOpen, setCalibrateOpen] = useState(false);

  if (subMode === "custom") {
    return (
      <div className="h-full w-full flex flex-col overflow-hidden bg-[#090A0D]">
        <div className="px-6 py-2.5 border-b border-[#1E222E] bg-[#0B0C10] flex items-center justify-between shrink-0">
          <div className="inline-flex p-0.5 rounded bg-[#12151D] border border-[#222736]">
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
                className={`h-8 px-4 rounded font-fc text-xs tracking-wider transition-colors ${
                  subMode === id ? "bg-[#D9FF3F] text-[#090A0D]" : "text-[#8B94A7] hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono-num text-[#7D8599]">
            CUSTOM PITCH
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
              onClick={() => setSubMode(id)}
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

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={selectedArena}
            disabled={!isLeader}
            onChange={(e) => setMatchConfig({ arena: e.target.value })}
            aria-label="Arena"
            className="h-8 max-w-[180px] px-2.5 rounded-md bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-[#D7DCE7] focus:outline-none focus:border-[#D9FF3F]"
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

          <select
            value={globalBotPlaystyle}
            onChange={(e) => setGlobalBotPlaystyle(e.target.value as BotPlaystyle)}
            aria-label="Bot Style"
            className="h-8 px-2.5 rounded-md bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-[#D7DCE7] focus:outline-none focus:border-[#D9FF3F]"
          >
            {BOT_PLAYSTYLES.map((style) => (
              <option key={style} value={style} className="bg-[#0E1015]">
                Style: {style}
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

          <button
            type="button"
            onClick={() => setCalibrateOpen((v) => !v)}
            className="h-8 px-3 rounded-md bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-[#D7DCE7] flex items-center gap-1.5 press-scale"
          >
            <Sliders className="w-3.5 h-3.5 text-[#D9FF3F]" />
            <span>Skill ({selectedRank.shortName})</span>
          </button>

          <button
            type="button"
            onClick={() => setFriendsDrawerOpen(true)}
            className="h-8 px-3 rounded-md bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-white flex items-center gap-1.5 press-scale"
          >
            <Users className="w-3.5 h-3.5 text-[#8B94A7]" />
            <span>{squad ? `Party ${squad.members.length}/3` : "Party"}</span>
          </button>
        </div>
      </div>

      {/* Starting Skill Calibration Strip */}
      {calibrateOpen && (
        <div className="px-8 py-2.5 border-b border-[#222736] bg-[#0F131C] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <span className="font-fc text-xs text-white tracking-wider">STARTING RANK</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {CALIBRATION_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  calibrateSkillMmr(p.mmr);
                  setCalibrateOpen(false);
                }}
                className="h-7 px-2.5 rounded bg-[#171C28] hover:bg-[#D9FF3F] hover:text-[#090A0D] border border-[#283044] text-[11px] font-semibold text-white transition-colors press-scale"
              >
                {p.label} · {p.mmr}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MAIN CENTER STAGE: Visual Playlist Cards + Long/Short Toggle + Queue Bar */}
      <div className="flex-1 min-h-0 flex flex-col justify-between px-8 py-6 overflow-y-auto">
        <div className="max-w-5xl w-full mx-auto space-y-6 my-auto">
          {/* Header + Long vs Short Match Selector */}
          <div className="flex items-end justify-between gap-4 flex-wrap">
            <div className="flex items-baseline gap-3">
              <h1 className="font-fc text-4xl md:text-5xl text-white tracking-[-0.03em] leading-none">
                {isCasual ? "CASUAL" : "RANKED"}
              </h1>
              <span className="font-mono-num text-xs font-semibold px-2.5 py-1 rounded-md bg-white/[0.06] border border-white/10 text-[#C4CBD9]">
                {formatRankDisplay(selectedRank)} · {selectedRank.mmr} MMR
              </span>
            </div>

            {/* FACEIT-style Match Length Toggle: Long (5:00 · 100% MMR) vs Short (First to 5 · 50% MMR) */}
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
                    onClick={() => setMatchFormat(id)}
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

          {/* 3 Clean Visual Playlist Cards (Zero filler descriptions!) */}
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
                  {/* Top visual accent bar */}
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
                          style={{ color: rank.accentHex }}
                        >
                          {isCasual ? `CASUAL · ${rank.shortName}` : formatRankDisplay(rank).toUpperCase()}
                        </span>
                        <span className="font-mono-num text-base font-bold text-white tabular-nums">
                          {rec.mmr}
                        </span>
                      </div>

                      <div className="h-2 w-full rounded-full bg-black/50 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(8, rank.divisionProgressPct)}%`,
                            backgroundColor: rank.colorHex,
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-mono-num text-[#9AA3B5]">
                        <span>
                          {rec.wins}W – {rec.losses}L
                        </span>
                        <span>
                          {rank.nextDivisionLabel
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

          {/* MATCHMAKING QUEUE & PRIMARY ACTION BAR */}
          <div className="rounded-xl border border-[#23293A] bg-[#0E1119]/95 p-4 sm:p-5 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 flex-wrap min-w-0">
              <Swords className="w-4 h-4 text-[#D9FF3F] shrink-0" />
              <span className="font-fc text-base text-white tracking-wide">
                {isCasual ? "CASUAL" : "RANKED"} {selectedCardMode.toUpperCase()}
              </span>
              <span
                className={`px-2 py-0.5 rounded font-fc text-[11px] tracking-wider border ${
                  isShort
                    ? "bg-[#D9FF3F]/15 border-[#D9FF3F]/45 text-[#D9FF3F]"
                    : "bg-white/[0.06] border-white/15 text-[#D7DCE7]"
                }`}
              >
                {isShort ? "SHORT · FIRST TO 5 · 50% MMR" : "LONG · 5:00 · 100% MMR"}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#151A26] border border-[#252D40] font-mono-num text-[10px] text-[#9AA3B5]">
                IN-GAME FF {isShort ? "@ 1:15 · F9" : "@ 2:30 · F9"}
              </span>
            </div>

            <div className="w-full md:w-[400px] shrink-0">
              {queueState.active && queueState.phase !== "launching" ? (
                <div className="space-y-2">
                  <div className="h-12 px-4 rounded bg-[#141925] border border-[#D9FF3F]/60 flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Radio className="w-4 h-4 text-[#D9FF3F] animate-pulse shrink-0" />
                      <div className="min-w-0">
                        <div className="font-fc text-xs text-white tracking-wider truncate">
                          {queueState.matchedHumanOpponent
                            ? `LIVE PLAYER: ${queueState.matchedHumanOpponent.displayName} (${queueState.matchedHumanOpponent.mmr} MMR)`
                            : queueState.phase === "found"
                              ? `MATCH FOUND · JOINING IN ${queueState.countdownSec}...`
                              : `${queueState.quickMode ? "QUICK QUEUE" : "SEARCHING"} ${queueState.mode.toUpperCase()} · ${formatQueueClock(queueState.elapsedSec)}`}
                        </div>
                        <div className="font-mono-num text-[10px] text-[#8B94A7] truncate">
                          {queueState.matchedHumanOpponent
                            ? "CONNECTING TO LIVE ENCRYPTED PRIVATE ARENA..."
                            : queueState.phase === "found"
                              ? "CUSTOM RANKED BOT ARENA READY"
                              : describeQueueStage(
                                  queueState.elapsedSec,
                                  queueState.targetMmr,
                                  queueState.searchStage,
                                  queueState.onlineInQueue
                                )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={cancelMatchQueue}
                      className="h-7 px-2.5 rounded bg-[#23293A] hover:bg-rose-600 text-[10px] font-fc text-white transition-colors"
                    >
                      CANCEL
                    </button>
                  </div>
                </div>
              ) : launching ? (
                <div className="relative w-full h-12 rounded bg-[#151821] border border-[#2A3042] overflow-hidden select-none">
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
                  className="w-full h-12 rounded bg-rose-600 hover:bg-rose-500 text-white font-fc text-sm tracking-wide flex items-center justify-center gap-2 press-scale"
                >
                  <X className="w-4 h-4" />
                  <span>END MATCH &amp; RETURN</span>
                </button>
              ) : !isLeader && squad?.queueState?.active ? (
                <div className="h-12 px-4 rounded bg-[#141925] border border-[#D9FF3F]/60 flex items-center justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Radio className="w-4 h-4 text-[#D9FF3F] animate-pulse shrink-0" />
                    <div className="min-w-0">
                      <div className="font-fc text-xs text-white tracking-wider truncate">
                        {squad.queueState.phase === "found"
                          ? "MATCH FOUND · LEADER LAUNCHING..."
                          : `PARTY QUEUING ${squad.queueState.mode.toUpperCase()}...`}
                      </div>
                      <div className="font-mono-num text-[10px] text-[#8B94A7] truncate">
                        PRIVATE SQUAD QUEUE · ~{squad.queueState.targetMmr} MMR
                      </div>
                    </div>
                  </div>
                </div>
              ) : !isLeader && squad?.status === "launching" ? (
                <div className="relative w-full h-12 rounded bg-[#151821] border border-[#D9FF3F]/50 overflow-hidden select-none">
                  <div
                    className="absolute inset-y-0 left-0 bg-[#D9FF3F] transition-[width] duration-300 ease-out"
                    style={{ width: `${Math.max(12, squad.matchLoad?.overallPercent ?? 18)}%` }}
                  />
                  <div className="relative z-10 h-full flex items-center justify-between px-4 font-fc text-xs tracking-wide">
                    <span
                      className={
                        (squad.matchLoad?.overallPercent ?? 18) > 48 ? "text-[#090A0D]" : "text-white"
                      }
                    >
                      LEADER STARTING PRIVATE SERVER...
                    </span>
                    <span
                      className={`font-mono-num font-bold ${
                        (squad.matchLoad?.overallPercent ?? 18) > 78 ? "text-[#090A0D]" : "text-[#D9FF3F]"
                      }`}
                    >
                      {squad.matchLoad?.overallPercent ?? 18}%
                    </span>
                  </div>
                </div>
              ) : !isLeader && squad?.status === "in_match" && squad?.activeMatch ? (
                <button
                  type="button"
                  onClick={() => joinLeaderActiveMatch(squad.activeMatch!)}
                  className="w-full h-12 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-sm tracking-wide flex items-center justify-center gap-2 press-scale"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>JOIN PARTY LEADER&apos;S MATCH</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!isLeader}
                    onClick={() => startMatchQueue(selectedPlaylist, selectedCardMode, true)}
                    title="Search live real players near your MMR first — switches to Custom Ranked Bots if none found"
                    className="h-12 px-4 rounded bg-[#161D2C] hover:bg-[#1F2940] disabled:opacity-40 border border-[#D9FF3F]/60 text-[#D9FF3F] font-fc text-xs tracking-wider flex items-center justify-center gap-1.5 shrink-0 press-scale"
                  >
                    {connectedController ? (
                      <ControllerGlyph family={connectedController.family} action="alt" size="xs" />
                    ) : (
                      <Zap className="w-4 h-4 fill-current" />
                    )}
                    <span>QUICK QUEUE</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isLeader}
                    onClick={() => startMatchQueue(selectedPlaylist, selectedCardMode, false)}
                    className="flex-1 h-12 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] disabled:opacity-40 text-[#090A0D] font-fc text-sm sm:text-base tracking-wide flex items-center justify-center gap-2 press-scale"
                  >
                    {connectedController ? (
                      <ControllerGlyph family={connectedController.family} action="confirm" size="xs" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                    <span>
                      {!isLeader
                        ? "WAITING FOR PARTY LEADER"
                        : `FIND ${isCasual ? "CASUAL" : "RANKED"} ${selectedCardMode.toUpperCase()}`}
                    </span>
                  </button>
                </div>
              )}
              {launching && launchMessage && (
                <div className="text-[11px] text-[#8B94A7] mt-1.5 truncate">{launchMessage}</div>
              )}
            </div>
          </div>
        </div>

        {/* SEASON REWARD PROGRESS BAR */}
        <div className="max-w-5xl w-full mx-auto pt-4 mt-4 border-t border-[#1A1F2B] flex items-center justify-between gap-6 flex-wrap">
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
