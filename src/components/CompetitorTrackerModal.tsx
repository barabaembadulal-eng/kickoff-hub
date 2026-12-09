import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Cpu, ShieldCheck, Sparkles, TrendingUp, Trophy, User, X } from "lucide-react";
import type { LeaderboardEntry, TrackerMatchLog } from "../types/hub";
import {
  computeCompetitorRating,
  formatRankDisplay,
  getBotSupportedModes,
  getHumanConsistencyForMmr,
  getRankFromMmr,
  isPlacementPlaylist,
  PLACEMENT_MATCHES_REQUIRED,
} from "../lib/mmrEngine";
import { RankEmblem } from "./RankEmblem";
import { RadarStatChart, type RadarAxisPoint } from "./RadarStatChart";

export type CardModeFilter = "all" | "1v1" | "2v2" | "3v3";

interface CompetitorTrackerModalProps {
  entry: LeaderboardEntry | null;
  isMe: boolean;
  onClose: () => void;
}

interface GraphPoint {
  mmr: number;
  label: string;
  delta?: number;
}

function buildModeMmrSeries(
  entry: LeaderboardEntry,
  modeFilter: CardModeFilter,
  filteredMatches: TrackerMatchLog[]
): GraphPoint[] {
  const chronological = [...filteredMatches].reverse();
  if (chronological.length > 0) {
    const first = chronological[0];
    const startMmr = Math.max(100, Math.round(first.mmrAfter - first.mmrDelta));
    const pts: GraphPoint[] = [{ mmr: startMmr, label: "Start" }];
    for (const m of chronological) {
      pts.push({
        mmr: m.mmrAfter,
        label: `vs ${m.opponent} (${m.score})`,
        delta: m.mmrDelta,
      });
    }
    return pts;
  }

  // Fallback for "all" view ONLY when real history exists (NEVER fabricate fake +12 MMR lines!)
  if (modeFilter === "all" && entry.wins + entry.losses > 0 && Array.isArray(entry.mmrHistory) && entry.mmrHistory.length >= 2) {
    return entry.mmrHistory.map((val, i) => ({
      mmr: val,
      label: `Match ${i + 1}`,
      delta: i > 0 ? val - entry.mmrHistory![i - 1] : undefined,
    }));
  }

  return [];
}

function MmrSparkline({
  points,
  accent,
  modeLabel,
  matchCount,
}: {
  points: GraphPoint[];
  accent: string;
  modeLabel: string;
  matchCount: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <div className="h-[88px] rounded-lg bg-[#0A0D14] border border-[#1B2232] px-4 flex flex-col items-center justify-center text-center gap-1">
        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7D8599] flex items-center gap-1.5">
          <TrendingUp className="w-3 h-3 text-[#64748B]" />
          <span>{modeLabel} MMR PROGRESS TRACKER</span>
        </div>
        <div className="text-[11px] text-[#6D7588]">
          No {modeLabel.toLowerCase()} matches recorded yet — play {modeLabel.toLowerCase()} to chart live MMR progression.
        </div>
      </div>
    );
  }

  const w = 380;
  const h = 72;
  const padX = 10;
  const padY = 10;
  const vals = points.map((p) => p.mmr);
  const min = Math.min(...vals) - 8;
  const max = Math.max(...vals) + 8;
  const span = Math.max(1, max - min);

  const coords = points.map((pt, idx) => {
    const x = padX + (idx / (points.length - 1)) * (w - padX * 2);
    const y = h - padY - ((pt.mmr - min) / span) * (h - padY * 2);
    return { x, y, ...pt };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${h} L${coords[0].x.toFixed(1)},${h} Z`;
  const totalDelta = points[points.length - 1].mmr - points[0].mmr;
  const activePt = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;

  return (
    <div className="rounded-xl bg-[#0A0D14] border border-white/[0.08] p-3 space-y-1.5 min-w-0 overflow-hidden">
      <div className="flex items-center justify-between text-[10px] gap-2 min-w-0">
        <span className="font-semibold uppercase tracking-[0.12em] text-[#7D8599] flex items-center gap-1.5 shrink-0">
          <TrendingUp className="w-3 h-3 text-[#D9FF3F] shrink-0" />
          <span>
            {modeLabel} MMR TRACKER ({matchCount} {matchCount === 1 ? "MATCH" : "MATCHES"})
          </span>
        </span>
        <span className={`font-mono-num font-bold shrink-0 ${totalDelta >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
          {totalDelta >= 0 ? `+${totalDelta}` : totalDelta} MMR
        </span>
      </div>
      {/* Fixed-height hover inspection strip — ZERO layout or modal width jitter! */}
      <div className="h-4 flex items-center text-[10px] font-mono-num truncate text-[#94A3B8]">
        {activePt ? (
          <span className="truncate">
            <strong className="text-white">{activePt.mmr} MMR</strong>
            {typeof activePt.delta === "number" && (
              <span className={`ml-1 font-bold ${activePt.delta >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                ({activePt.delta >= 0 ? `+${activePt.delta}` : activePt.delta})
              </span>
            )}
            <span className="ml-1.5 text-[#8B94A7]">{activePt.label}</span>
          </span>
        ) : (
          <span className="text-[#5C6578]">Hover any match point to inspect MMR change</span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-16 overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="mmrCurveFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.35" />
            <stop offset="100%" stopColor={accent} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <motion.path
          key={`${modeLabel}-area-${points.length}`}
          d={areaPath}
          fill="url(#mmrCurveFill)"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.35 }}
        />
        <motion.path
          key={`${modeLabel}-line-${points.length}`}
          d={linePath}
          fill="none"
          stroke={accent}
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        />
        {coords.map((c, i) => {
          const isHovered = hoverIdx === i;
          return (
            <g
              key={i}
              onMouseEnter={() => setHoverIdx(i)}
              className="cursor-pointer"
            >
              <circle cx={c.x} cy={c.y} r="9" fill="transparent" />
              <circle
                cx={c.x}
                cy={c.y}
                r={isHovered ? "4.2" : "2.8"}
                fill={isHovered ? accent : "#FFFFFF"}
                stroke={accent}
                strokeWidth="1.6"
              />
            </g>
          );
        })}
      </svg>

      <div className="flex items-center justify-between text-[9px] font-mono-num text-[#64748B]">
        <span>START: {points[0].mmr} MMR</span>
        <span>CURRENT: {points[points.length - 1].mmr} MMR</span>
      </div>
    </div>
  );
}

export function CompetitorTrackerModal({ entry, isMe, onClose }: CompetitorTrackerModalProps) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 });
  const [modeFilter, setModeFilter] = useState<CardModeFilter>("all");

  // Reset mode filter smartly whenever switching to a different player/bot card
  useEffect(() => {
    if (!entry) return;
    const allM = Array.isArray(entry.recentMatches) ? entry.recentMatches : [];
    const c1 = allM.filter((m) => m.mode?.toLowerCase() === "1v1").length;
    const c2 = allM.filter((m) => m.mode?.toLowerCase() === "2v2").length;
    const c3 = allM.filter((m) => m.mode?.toLowerCase() === "3v3").length;
    if (c1 > 0 && c1 >= c2 && c1 >= c3) setModeFilter("1v1");
    else if (c2 > 0 && c2 >= c3) setModeFilter("2v2");
    else if (c3 > 0) setModeFilter("3v3");
    else setModeFilter("all");
  }, [entry?.userId]);

  const stats = useMemo(() => {
    if (!entry) return null;
    const allMatches: TrackerMatchLog[] = Array.isArray(entry.recentMatches) ? entry.recentMatches : [];
    const matches =
      modeFilter === "all"
        ? allMatches
        : allMatches.filter((m) => String(m.mode || "").toLowerCase() === modeFilter);

    const activeMmr =
      modeFilter === "1v1"
        ? entry.mmr1v1
        : modeFilter === "2v2"
          ? entry.mmr2v2
          : modeFilter === "3v3"
            ? entry.mmr3v3
            : entry.peakMmr;

    const modeMatchesPlayed =
      modeFilter === "1v1"
        ? entry.matches1v1
        : modeFilter === "2v2"
          ? entry.matches2v2
          : modeFilter === "3v3"
            ? entry.matches3v3
            : undefined;

    const isRealHuman = !entry.isBot;
    const isUnrankedMode =
      isRealHuman &&
      typeof modeMatchesPlayed === "number" &&
      isPlacementPlaylist(modeMatchesPlayed, false);

    const wins =
      modeFilter === "all"
        ? entry.wins
        : matches.filter((m) => m.won).length;
    const losses =
      modeFilter === "all"
        ? entry.losses
        : matches.filter((m) => !m.won).length;
    const totalGames = wins + losses;
    const winPct = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0;

    const consistency: number | null = isRealHuman
      ? entry.wins + entry.losses > 0 && typeof entry.consistency === "number" && entry.consistency > 0
        ? entry.consistency
        : null
      : (entry.consistency ?? getHumanConsistencyForMmr(activeMmr));

    const rank = getRankFromMmr(activeMmr);

    const modeGoals = matches.reduce((a, m) => a + (m.goals || 0), 0);
    const modeAssists = matches.reduce((a, m) => a + (m.assists || 0), 0);
    const modeSaves = matches.reduce((a, m) => a + (m.saves || 0), 0);
    const modeShots = matches.reduce((a, m) => a + (m.shots || 0), 0);

    const gpg =
      modeFilter !== "all"
        ? matches.length > 0
          ? Math.round((modeGoals / matches.length) * 10) / 10
          : 0
        : totalGames > 0 && typeof entry.goals === "number"
          ? Math.round((entry.goals / totalGames) * 10) / 10
          : isRealHuman
            ? 0
            : Math.round((0.8 + (activeMmr / 2200) * 1.4) * 10) / 10;
    const apg =
      modeFilter !== "all"
        ? matches.length > 0
          ? Math.round((modeAssists / matches.length) * 10) / 10
          : 0
        : totalGames > 0 && typeof entry.assists === "number"
          ? Math.round((entry.assists / totalGames) * 10) / 10
          : isRealHuman
            ? 0
            : Math.round((0.4 + (activeMmr / 2200) * 0.7) * 10) / 10;
    const svpg =
      modeFilter !== "all"
        ? matches.length > 0
          ? Math.round((modeSaves / matches.length) * 10) / 10
          : 0
        : totalGames > 0 && typeof entry.saves === "number"
          ? Math.round((entry.saves / totalGames) * 10) / 10
          : isRealHuman
            ? 0
            : Math.round((0.8 + (activeMmr / 2200) * 1.5) * 10) / 10;
    const shpg =
      modeFilter !== "all"
        ? matches.length > 0
          ? Math.round((modeShots / matches.length) * 10) / 10
          : 0
        : totalGames > 0 && typeof entry.shots === "number"
          ? Math.round((entry.shots / totalGames) * 10) / 10
          : isRealHuman
            ? 0
            : Math.round((2.2 + (activeMmr / 2200) * 3.1) * 10) / 10;

    const rating =
      isRealHuman && totalGames === 0
        ? 0
        : computeCompetitorRating({
            wins,
            losses,
            goalsPerGame: gpg,
            assistsPerGame: apg,
            savesPerGame: svpg,
            shotsPerGame: shpg,
            consistency: consistency ?? undefined,
            mmr: activeMmr,
          });

    const consNum = consistency ?? 0;
    const offenseScore =
      isRealHuman && totalGames === 0
        ? 0
        : Math.min(99, Math.round(35 + gpg * 20 + apg * 10 + (activeMmr / 2200) * 20));
    const defenseScore =
      isRealHuman && totalGames === 0
        ? 0
        : Math.min(99, Math.round(36 + svpg * 18 + (consNum / 100) * 24));
    const boostIq =
      isRealHuman && totalGames === 0
        ? 0
        : Math.min(99, Math.round(34 + (consNum / 100) * 44 + (activeMmr / 2200) * 18));

    const axes: RadarAxisPoint[] = [
      { label: "Rating 2.0", displayValue: totalGames > 0 || !isRealHuman ? rating.toFixed(2) : "—", value: Math.min(100, (rating / 1.8) * 100) },
      { label: "Consistency", displayValue: consistency !== null ? `${consistency}%` : "—", value: consNum },
      { label: "Offense", displayValue: offenseScore > 0 ? `${offenseScore}` : "—", value: offenseScore },
      { label: "Shots / G", displayValue: totalGames > 0 || !isRealHuman ? shpg.toFixed(1) : "—", value: Math.min(100, (shpg / 6.5) * 100) },
      { label: "Win Rate", displayValue: totalGames > 0 ? `${winPct}%` : "—", value: winPct },
      { label: "Saves / G", displayValue: totalGames > 0 || !isRealHuman ? svpg.toFixed(1) : "—", value: Math.min(100, (svpg / 3.5) * 100) },
      { label: "Defense", displayValue: defenseScore > 0 ? `${defenseScore}` : "—", value: defenseScore },
      { label: "Boost IQ", displayValue: boostIq > 0 ? `${boostIq}` : "—", value: boostIq },
    ];

    const historyPoints = buildModeMmrSeries(entry, modeFilter, matches);
    const botModes = entry.isBot ? getBotSupportedModes(entry.userId, entry.botEngine) : (["1v1", "2v2", "3v3"] as const);

    return {
      activeMmr,
      wins,
      losses,
      totalGames,
      winPct,
      consistency,
      rank,
      isUnrankedMode,
      modeMatchesPlayed,
      rating,
      axes,
      historyPoints,
      matches,
      botModes,
    };
  }, [entry, modeFilter]);

  const modeLabel = modeFilter === "all" ? "OVERALL" : modeFilter.toUpperCase();

  return (
    <AnimatePresence>
      {entry && stats && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/78 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.93, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            className="relative w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#242D40] bg-[#0B0E16] p-5 sm:p-6 shadow-[0_28px_80px_rgba(0,0,0,0.85)]"
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Tracker Card"
              className="absolute top-4 right-4 z-20 w-8 h-8 rounded-lg bg-[#151A26] hover:bg-[#232B3E] border border-[#293248] flex items-center justify-center text-[#9AA3B5] hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-5 items-stretch">
              {/* LEFT COLUMN: Interactive Mode-Switchable Identity Card + Per-Mode MMR Graph + Recent Matches */}
              <div className="flex flex-col gap-4 min-w-0">
                <motion.div
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const px = (e.clientX - rect.left) / rect.width;
                    const py = (e.clientY - rect.top) / rect.height;
                    setTilt({
                      rx: (0.5 - py) * 6,
                      ry: (px - 0.5) * 8,
                      gx: Math.round(px * 100),
                      gy: Math.round(py * 100),
                    });
                  }}
                  onMouseLeave={() => setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 })}
                  animate={{ rotateX: tilt.rx, rotateY: tilt.ry }}
                  transition={{ type: "spring", stiffness: 240, damping: 22 }}
                  style={{
                    transformPerspective: 900,
                    background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, ${stats.rank.colorHex}33 0%, rgba(16,20,31,0.96) 58%, #0C0F18 100%)`,
                  }}
                  className="relative rounded-xl border border-[#293349] p-5 overflow-hidden shadow-xl"
                >
                  {/* Top Row: Identity Badge + Rank Emblem */}
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {entry.isBot ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#182032] border border-[#2C3752] text-[10px] font-fc tracking-wider text-[#B6C0D4]">
                            <Bot className="w-3 h-3 text-sky-400" />
                            <span>BOT · {entry.botEngine || "AI"}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-fc tracking-wider text-emerald-300">
                            <User className="w-3 h-3" />
                            <span>{isMe ? "YOU · REAL PLAYER" : "REAL PLAYER"}</span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 border border-white/15 text-[10px] font-fc tracking-wider text-white">
                          <Sparkles className="w-2.5 h-2.5 text-[#D9FF3F]" />
                          <span>{(entry.role || "All-Rounder").toUpperCase()}</span>
                        </span>
                      </div>

                      <div>
                        <h2 className="font-fc italic text-3xl sm:text-4xl text-white tracking-[-0.02em] leading-none truncate">
                          {entry.displayName}
                        </h2>
                        <div className="text-xs text-[#9AA6BD] mt-1 font-mono-num">
                          #{entry.rank} Global ·{" "}
                          {stats.isUnrankedMode
                            ? `Unranked (${stats.modeMatchesPlayed}/${PLACEMENT_MATCHES_REQUIRED})`
                            : formatRankDisplay(stats.rank)}{" "}
                          · <span className="text-white font-semibold">{stats.activeMmr} {modeLabel} MMR</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <RankEmblem rank={stats.rank} size="lg" />
                      <div className="px-2 py-0.5 rounded bg-[#0A0E16]/90 border border-[#263147] font-mono-num text-xs font-bold text-[#D9FF3F]">
                        {stats.totalGames > 0 || entry.isBot ? `${stats.rating.toFixed(2)} RTG` : "— RTG"}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Mode Selector Tiles — Click 1V1, 2V2, 3V3, or ALL to inspect each mode's live MMR graph! */}
                  <div className="grid grid-cols-4 gap-2 mt-5 pt-4 border-t border-white/10">
                    {(
                      [
                        { id: "1v1" as const, lbl: "1V1", val: entry.mmr1v1, supported: stats.botModes.includes("1v1") },
                        { id: "2v2" as const, lbl: "2V2", val: entry.mmr2v2, supported: stats.botModes.includes("2v2") },
                        { id: "3v3" as const, lbl: "3V3", val: entry.mmr3v3, supported: stats.botModes.includes("3v3") },
                      ]
                    ).map((tile) => {
                      const active = modeFilter === tile.id;
                      return (
                        <button
                          key={tile.id}
                          type="button"
                          disabled={!tile.supported}
                          onClick={() => setModeFilter(active ? "all" : tile.id)}
                          title={tile.supported ? `View ${tile.lbl} MMR graph & match log` : `Not eligible for ${tile.lbl}`}
                          className={`rounded px-2.5 py-2 text-center border transition-all press-scale ${
                            active
                              ? "bg-[#D9FF3F]/15 border-[#D9FF3F] shadow-[0_0_16px_rgba(217,255,63,0.18)]"
                              : tile.supported
                                ? "bg-[#0A0D14]/80 border-white/10 hover:border-white/30"
                                : "bg-[#0A0D14]/40 border-white/5 opacity-35 cursor-not-allowed"
                          }`}
                        >
                          <div className={`text-[9px] font-semibold uppercase tracking-widest ${active ? "text-[#D9FF3F]" : "text-[#7F8BA3]"}`}>
                            {tile.lbl}
                          </div>
                          <div className="font-fc text-base text-white tabular-nums mt-0.5">
                            {tile.supported ? tile.val : "—"}
                          </div>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setModeFilter("all")}
                      title="Show combined overview across all modes"
                      className={`rounded px-2.5 py-2 text-center border transition-all press-scale ${
                        modeFilter === "all"
                          ? "bg-[#D9FF3F]/15 border-[#D9FF3F]"
                          : "bg-[#0A0D14]/80 border-white/10 hover:border-white/30"
                      }`}
                    >
                      <div className={`text-[9px] font-semibold uppercase tracking-widest ${modeFilter === "all" ? "text-[#D9FF3F]" : "text-[#7F8BA3]"}`}>
                        ALL · CUPS
                      </div>
                      <div className="font-fc text-base text-white tabular-nums mt-0.5 flex items-center justify-center gap-1">
                        <Trophy className="w-3 h-3 text-[#D9FF3F]" />
                        <span>{entry.tournamentWins}</span>
                      </div>
                    </button>
                  </div>

                  {/* Real Consistency Meter */}
                  <div className="mt-3.5 flex items-center justify-between gap-3 bg-[#0A0D14]/75 rounded px-3 py-2 border border-white/8">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9AA6BD]">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{entry.isBot ? "AI Consistency" : "Real Consistency"}</span>
                    </div>
                    {stats.consistency === null ? (
                      <span className="font-mono-num text-xs text-[#64748B]">Play matches to measure</span>
                    ) : (
                      <div className="flex items-center gap-2.5 flex-1 max-w-[200px]">
                        <div className="h-1.5 flex-1 rounded-full bg-[#1C2333] overflow-hidden">
                          <motion.div
                            className="h-full rounded-full"
                            initial={{ width: 0 }}
                            animate={{ width: `${stats.consistency}%` }}
                            transition={{ duration: 0.6, ease: "easeOut" }}
                            style={{
                              backgroundColor:
                                stats.consistency >= 95
                                  ? "#D9FF3F"
                                  : stats.consistency >= 80
                                    ? "#22C55E"
                                    : "#38BDF8",
                            }}
                          />
                        </div>
                        <span className="font-mono-num text-xs font-bold text-white w-9 text-right">
                          {stats.consistency}%
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Read-only Adaptive AI Playstyle Info (Manual Playstyle Editing Removed) */}
                  {entry.isBot && (
                    <div className="mt-2.5 flex items-center justify-between gap-3 bg-[#0A0D14]/75 rounded px-3 py-2 border border-white/8">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9AA6BD] flex items-center gap-1.5">
                        <Cpu className="w-3.5 h-3.5 text-[#D9FF3F]" />
                        <span>Adaptive Playstyle</span>
                      </span>
                      <span className="text-[11px] font-medium text-[#D9FF3F]">
                        Auto-adapts to your Coach weak points
                      </span>
                    </div>
                  )}
                </motion.div>

                {/* Per-Mode Interactive MMR Progression Graph */}
                <MmrSparkline
                  points={stats.historyPoints}
                  accent={entry.isBot ? "#22C55E" : "#D9FF3F"}
                  modeLabel={modeLabel}
                  matchCount={stats.matches.length}
                />

                {/* Per-Mode Recent Tracked Matches */}
                <div className="rounded-xl border border-[#1E2536] bg-[#0D111A] overflow-hidden flex-1">
                  <div className="px-4 py-2.5 border-b border-[#1A2130] flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.15em] text-[#7D8599]">
                    <span>RECENT {modeLabel} MATCHES</span>
                    <span className="font-mono-num text-[#C4CBD9]">
                      {stats.wins}W – {stats.losses}L{stats.totalGames > 0 ? ` (${stats.winPct}%)` : ""}
                    </span>
                  </div>
                  {stats.matches.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#7D8599]">
                      No {modeFilter === "all" ? "" : `${modeLabel} `}matches logged yet this season. Play{" "}
                      {modeFilter === "all" ? "matches" : modeLabel} to track live stats for{" "}
                      <span className="text-white font-medium">{entry.displayName}</span> here.
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#181F2E] text-[10px] uppercase tracking-wider text-[#667185] bg-[#0A0D14]">
                          <th className="py-2 px-3">Result</th>
                          <th className="py-2 px-3">Opponent</th>
                          <th className="py-2 px-3">Mode</th>
                          <th className="py-2 px-3 text-right">G-A-S</th>
                          <th className="py-2 px-3 text-right">MMR / RTG</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#161C2A]">
                        {stats.matches.slice(0, 6).map((m, i) => (
                          <tr key={`${m.ts}-${i}`} className="hover:bg-[#131926]">
                            <td className="py-2 px-3">
                              <span
                                className={`inline-flex items-center justify-center gap-1 min-w-[58px] px-2 py-0.5 rounded font-fc text-xs ${
                                  m.won
                                    ? "bg-emerald-500/20 border border-emerald-400/40 text-emerald-300"
                                    : "bg-rose-500/20 border border-rose-400/40 text-rose-300"
                                }`}
                              >
                                <span className="text-[9px] opacity-80">{m.won ? "W" : "L"}</span>
                                <span>{m.score}</span>
                              </span>
                            </td>
                            <td className="py-2 px-3 text-white font-medium truncate max-w-[130px]">
                              {m.opponent}
                            </td>
                            <td className="py-2 px-3 text-[#8E9BB0] font-mono-num uppercase">
                              {m.mode}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-[#C4CBD9]">
                              {m.goals}-{m.assists}-{m.saves}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num">
                              <span className="px-1.5 py-0.5 rounded bg-[#161D2C] text-white font-bold mr-1.5">
                                {m.rating.toFixed(2)}
                              </span>
                              <span className={m.mmrDelta >= 0 ? "text-emerald-400" : "text-rose-400"}>
                                {m.mmrDelta >= 0 ? `+${m.mmrDelta}` : m.mmrDelta}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* RIGHT COLUMN: 8-Axis Animated Radar Performance Profile */}
              <div className="flex">
                <RadarStatChart
                  axes={stats.axes}
                  accentColor={entry.isBot ? "#22C55E" : "#D9FF3F"}
                  subtitle={
                    entry.isBot
                      ? `${modeLabel} · Adaptive AI · ${stats.consistency ?? 0}% Consistency`
                      : `${modeLabel} · Verified Real Player · ${stats.consistency !== null ? `${stats.consistency}% Consistency` : "Unmeasured Consistency"}`
                  }
                  footerTitle={`KICKOFF HUB · ${modeLabel} · ${stats.isUnrankedMode ? "UNRANKED" : stats.rank.tierName.toUpperCase()}`}
                />
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
