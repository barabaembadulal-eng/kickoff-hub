import { useState } from "react";
import {
  Award,
  BarChart3,
  Check,
  Crosshair,
  Play,
  Radio,
  Shield,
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
  getRankFromMmr,
  type PlaylistId,
} from "../lib/mmrEngine";
import type { BotPlaystyle } from "../types/hub";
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
  subtitle: string;
  rankedId: PlaylistId;
  casualId: PlaylistId;
  accentFrom: string;
  accentTo: string;
  desc: string;
}> = [
  {
    mode: "1v1",
    title: "DUEL",
    subtitle: "1v1 SOLO",
    rankedId: "ranked_1v1",
    casualId: "casual_1v1",
    accentFrom: "#0E2A3B",
    accentTo: "#0A141E",
    desc: "Pure 1v1 mechanics & kickoffs vs 1 MMR-matched player with realistic gamertag.",
  },
  {
    mode: "2v2",
    title: "DOUBLES",
    subtitle: "2v2 DUO",
    rankedId: "ranked_2v2",
    casualId: "casual_2v2",
    accentFrom: "#1E1638",
    accentTo: "#0D0E19",
    desc: "Solo queue gives you 1 MMR-matched teammate vs 2 opponents — or queue with your duo.",
  },
  {
    mode: "3v3",
    title: "STANDARD",
    subtitle: "3v3 TEAM",
    rankedId: "ranked_3v3",
    casualId: "casual_3v3",
    accentFrom: "#132920",
    accentTo: "#0A1311",
    desc: "Full 3v3 rotations. Solo queue fills 2 teammates + 3 opponents matched to your MMR.",
  },
];

function describeBracketOpponents(mmr: number): string {
  if (mmr < 295) return "Bronze Custom Bots (NoobBlack, TensorBot Lite · 38–44% Cons.)";
  if (mmr < 475) return "Silver Custom Bots (TensorBot, Beast, Kira Rookie · 46–54% Cons.)";
  if (mmr < 655) return "Gold Custom Bots (Element Gold, ReliefBot Gold · 56–64% Cons.)";
  if (mmr < 835) return "Platinum Custom Bots (TensorBot, Beast, Kira · 66–73% Cons.)";
  if (mmr < 1075) return "Diamond Custom Bots (Element, Phoenix CS, ReliefBot · 74–80% Cons.)";
  if (mmr < 1435) return "Champion Custom Bots (Kilobyte, Necto, Ducky, Willo · 82–88% Cons.)";
  if (mmr < 1860) return "GC Custom Bots (Wisp, Nexto, Megabyte, Rain · 89–94% Cons.)";
  return "SSL Custom Bots (Chronos, Galactus, Ripple, Seer, LeBot · 95–98% Cons.)";
}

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
    const qNote = onlineInQueue > 1 ? `${onlineInQueue} players searching` : "scanning live players";
    if (elapsedSec < 5) return `LIVE PLAYER SEARCH · ~${targetMmr} MMR (${qNote})`;
    return `EXPANDING LIVE PLAYER MMR (±300) · FALLBACK TO BOTS SOON...`;
  }
  return `NO LIVE PLAYER IN RANGE · MATCHING CUSTOM RANKED BOTS (~${targetMmr} MMR)...`;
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
                ["competitive", "COMPETITIVE RANKED"],
                ["casual", "CASUAL"],
                ["custom", "CUSTOM TACTICAL PITCH"],
              ] as Array<[PlaySubMode, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubMode(id)}
                className={`h-8 px-3.5 rounded font-fc text-xs tracking-wider transition-colors ${
                  subMode === id ? "bg-[#D9FF3F] text-[#090A0D]" : "text-[#8B94A7] hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-[#7D8599]">
            Drag players across kickoff pads, 1v1 PvP, or Press Box Spectators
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
  const squadCount = squad ? squad.members.length : 1;
  const teamSlots = selectedCardMode === "1v1" ? 1 : selectedCardMode === "2v2" ? 2 : 3;
  const aiTeammatesCount = Math.max(0, teamSlots - squadCount);

  return (
    <div
      className="h-full w-full flex flex-col overflow-hidden relative"
      style={{
        background:
          "radial-gradient(ellipse 80% 60% at 50% 15%, #121B29 0%, #090A0D 68%)",
      }}
    >
      {/* Top Sub-Mode Broadcast Strip */}
      <div className="px-8 py-4 border-b border-[#1E222E] bg-[#0B0C10]/90 flex items-center justify-between gap-4 flex-wrap shrink-0">
        <div className="flex items-center gap-4">
          <div className="inline-flex p-1 rounded bg-[#12151D] border border-[#222736]">
            {(
              [
                ["competitive", "COMPETITIVE RANKED"],
                ["casual", "CASUAL"],
                ["custom", "CUSTOM PITCH"],
              ] as Array<[PlaySubMode, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubMode(id)}
                className={`h-8 px-4 rounded font-fc text-xs tracking-wider transition-colors press-scale ${
                  subMode === id
                    ? "bg-[#D9FF3F] text-[#090A0D]"
                    : "text-[#8B94A7] hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300/90">
            <Shield className="w-3.5 h-3.5 text-emerald-400" />
            <span>100% Private Offline &amp; Friends · Fair MMR Bot Scaling</span>
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={selectedArena}
            disabled={!isLeader}
            onChange={(e) => setMatchConfig({ arena: e.target.value })}
            title="Arena Selection (Auto-Rotate cycles through all 42 Rocket League arenas)"
            className="h-8 max-w-[220px] px-2.5 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-[#D7DCE7] focus:outline-none focus:border-[#D9FF3F]"
          >
            <option value={RANDOM_ALL_ARENA_KEY} className="bg-[#0E1015]">
              Arena: All Maps (Auto-Rotate · {ARENA_PRESETS.length})
            </option>
            {ARENA_PRESETS.map((a) => (
              <option key={a.upk} value={a.upk} className="bg-[#0E1015]">
                Arena: {a.name}
              </option>
            ))}
          </select>

          <select
            value={globalBotPlaystyle}
            onChange={(e) => setGlobalBotPlaystyle(e.target.value as BotPlaystyle)}
            title="Custom Bot Playstyle"
            className="h-8 px-2.5 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-[#D7DCE7] focus:outline-none focus:border-[#D9FF3F]"
          >
            {BOT_PLAYSTYLES.map((style) => (
              <option key={style} value={style} className="bg-[#0E1015]">
                Bot Style: {style}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setRankLadderOpen(true)}
            className="h-8 px-3 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-[#D7DCE7] flex items-center gap-1.5 press-scale"
            title="View full Bronze–SSL Rank Ladder and exact MMR needed for every Rank & Division"
          >
            <Award className="w-3.5 h-3.5 text-[#D9FF3F]" />
            <span>Rank Ladder</span>
          </button>

          <button
            type="button"
            onClick={() => setMyStatsModalOpen(true)}
            className="h-8 px-3 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-white flex items-center gap-1.5 press-scale"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#D9FF3F]" />
            <span>My Stats Card</span>
          </button>

          <button
            type="button"
            onClick={() => setCalibrateOpen((v) => !v)}
            className="h-8 px-3 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-[#D7DCE7] flex items-center gap-1.5 press-scale"
          >
            <Sliders className="w-3.5 h-3.5 text-[#D9FF3F]" />
            <span>Set Starting Skill ({selectedRank.shortName})</span>
          </button>

          <button
            type="button"
            onClick={() => setFriendsDrawerOpen(true)}
            className="h-8 px-3 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-white flex items-center gap-1.5 press-scale"
          >
            <Users className="w-3.5 h-3.5 text-[#8B94A7]" />
            <span>{squad ? `Party ${squad.members.length}/3` : "Queue Solo / Invite"}</span>
          </button>
        </div>
      </div>

      {/* Optional Starting Rank Calibration Strip */}
      {calibrateOpen && (
        <div className="px-8 py-3 border-b border-[#222736] bg-[#0F131C] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="text-xs text-[#C4CBD9]">
            <span className="font-fc text-white mr-2">SKILL CALIBRATION:</span>
            Choose your real Rocket League rank so bots start at your exact level (no unfair stomps):
          </div>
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
                title={p.desc}
              >
                {p.label} ({p.mmr})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MAIN CENTER STAGE: Rocket League Slanted Playlist Cards + Queue Control */}
      <div className="flex-1 min-h-0 flex flex-col justify-between px-8 py-6 overflow-y-auto">
        <div className="max-w-6xl w-full mx-auto space-y-6 my-auto">
          {/* Broadcast Watermark Header */}
          <div className="flex items-end justify-between gap-4 flex-wrap">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#7D8599]">
                {isCasual ? "UNRANKED WARMUP PLAYLISTS" : "SEASON 1 · COMPETITIVE PLAYLISTS"}
              </div>
              <h1 className="font-fc text-4xl md:text-5xl text-white tracking-[-0.03em] mt-0.5">
                {isCasual ? "CASUAL ARENA" : "COMPETITIVE RANKED"}
              </h1>
            </div>
            <div className="text-right">
              <div className="font-mono-num text-xs text-[#9AA3B5]">
                {selectedRank.mmr} MMR · {selectedRank.tierName.toUpperCase()} DIV {selectedRank.divisionRoman}
              </div>
              <div className="text-[11px] text-[#6D7588] mt-0.5">
                {describeBracketOpponents(selectedRank.mmr)}
              </div>
            </div>
          </div>

          {/* 3 Authentic Rocket League Slanted Playlist Cards */}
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
                  onClick={() => setSelectedCardMode(card.mode)}
                  style={{
                    transform: "skewX(-3deg)",
                    background: `linear-gradient(155deg, ${card.accentFrom} 0%, ${card.accentTo} 100%)`,
                  }}
                  className={`group relative text-left rounded-lg p-6 border-2 transition-all press-scale overflow-hidden ${
                    selected
                      ? "border-white shadow-[0_0_0_1px_rgba(217,255,63,0.5),0_20px_45px_rgba(0,0,0,0.65)] scale-[1.015]"
                      : "border-[#222938] hover:border-[#3A445C] opacity-85 hover:opacity-100"
                  }`}
                >
                  {/* Counter-skewed crisp inner content */}
                  <div style={{ transform: "skewX(3deg)" }} className="space-y-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-fc text-3xl text-white leading-none">
                          {card.mode.toUpperCase()}
                        </div>
                        <div className="font-fc text-lg text-[#D9FF3F] tracking-wide mt-0.5">
                          {card.title}
                        </div>
                      </div>
                      <RankEmblem rank={rank} size="lg" />
                    </div>

                    <p className="text-xs text-[#A9B2C5] leading-relaxed min-h-[36px]">
                      {card.desc}
                    </p>

                    <div className="pt-3 border-t border-white/10 space-y-2">
                      <div className="flex items-baseline justify-between">
                        <span
                          className="font-fc text-sm tracking-wide"
                          style={{ color: rank.accentHex }}
                        >
                          {isCasual ? `CASUAL · ${rank.shortName}` : `${rank.tierName.toUpperCase()} · DIV ${rank.divisionRoman}`}
                        </span>
                        <span className="font-mono-num text-sm font-bold text-white">
                          {rec.mmr} MMR
                        </span>
                      </div>

                      {/* Division Progress Track */}
                      <div className="h-1.5 w-full rounded-full bg-black/50 overflow-hidden">
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${Math.max(8, rank.divisionProgressPct)}%`,
                            backgroundColor: rank.colorHex,
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-mono-num text-[#8B94A7]">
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
          <div className="rounded-lg border border-[#222736] bg-[#0E1118]/95 p-5 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2.5">
                <Swords className="w-4 h-4 text-[#D9FF3F]" />
                <span className="font-fc text-base text-white tracking-wide">
                  {isCasual ? "CASUAL" : "RANKED"} {selectedCardMode.toUpperCase()} ·{" "}
                  {selectedRank.tierName.toUpperCase()} ({selectedRank.mmr} MMR)
                </span>
              </div>
              <div className="text-xs text-[#8B94A7]">
                {squadCount > 1
                  ? `Party of ${squadCount} humans${aiTeammatesCount > 0 ? ` + ${aiTeammatesCount} MMR-matched teammate` : ""} vs ${teamSlots} MMR-matched opponents (realistic gamertags).`
                  : aiTeammatesCount > 0
                    ? `Solo Queue: You + ${aiTeammatesCount} MMR-matched AI teammate${aiTeammatesCount > 1 ? "s" : ""} vs ${teamSlots} randomized opponents.`
                    : `Solo Queue 1v1: You vs 1 MMR-matched opponent with randomized gamertag.`}
              </div>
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

        {/* BOTTOM AUTHENTIC ROCKET LEAGUE SEASON REWARD LEVEL BAR */}
        <div className="max-w-6xl w-full mx-auto pt-4 mt-4 border-t border-[#1A1F2B] flex items-center justify-between gap-6 flex-wrap">
          <div className="flex items-center gap-3">
            <Award className="w-5 h-5" style={{ color: rewardTier.color }} />
            <div>
              <div className="font-fc text-sm text-white tracking-wide flex items-center gap-2">
                <span style={{ color: rewardTier.color }}>{rewardTier.name}</span>
                <span className="text-[10px] font-sans font-semibold uppercase tracking-widest text-[#6D7588]">
                  SEASON REWARD LEVEL
                </span>
              </div>
              <div className="text-[11px] text-[#7D8599]">
                Win ranked matches at {nextRewardTier.name} or higher to advance
              </div>
            </div>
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
