import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bot, ShieldCheck, Sparkles, TrendingUp, Trophy, User, X } from "lucide-react";
import type { BotPlaystyle, LeaderboardEntry, TrackerMatchLog } from "../types/hub";
import {
  BOT_PLAYSTYLES,
  computeCompetitorRating,
  formatRankDisplay,
  getHumanConsistencyForMmr,
  getRankFromMmr,
} from "../lib/mmrEngine";
import { useHubStore } from "../store/hubStore";
import { RankEmblem } from "./RankEmblem";
import { RadarStatChart, type RadarAxisPoint } from "./RadarStatChart";

interface CompetitorTrackerModalProps {
  entry: LeaderboardEntry | null;
  isMe: boolean;
  onClose: () => void;
}

function MmrSparkline({ points, accent }: { points: number[]; accent: string }) {
  if (points.length < 2) {
    return (
      <div className="h-16 rounded bg-[#0A0D14] border border-[#1B2232] flex items-center justify-center text-[11px] text-[#6D7588]">
        Play more ranked matches to plot MMR progression curve
      </div>
    );
  }
  const w = 360;
  const h = 64;
  const pad = 6;
  const min = Math.min(...points) - 10;
  const max = Math.max(...points) + 10;
  const span = Math.max(1, max - min);

  const coords = points.map((val, idx) => {
    const x = pad + (idx / (points.length - 1)) * (w - pad * 2);
    const y = h - pad - ((val - min) / span) * (h - pad * 2);
    return { x, y, val };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${h} L${coords[0].x.toFixed(1)},${h} Z`;
  const delta = points[points.length - 1] - points[0];

  return (
    <div className="rounded bg-[#0A0D14] border border-[#1B2232] p-2.5 space-y-1">
      <div className="flex items-center justify-between text-[10px]">
        <span className="font-semibold uppercase tracking-[0.14em] text-[#7D8599] flex items-center gap-1.5">
          <TrendingUp className="w-3 h-3 text-[#D9FF3F]" />
          MMR PROGRESS TRACKER ({points.length} MATCHES)
        </span>
        <span className={`font-mono-num font-bold ${delta >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
          {delta >= 0 ? `+${delta}` : delta} MMR
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-14 overflow-visible">
        <defs>
          <linearGradient id="mmrCurveFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.35" />
            <stop offset="100%" stopColor={accent} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <motion.path
          d={areaPath}
          fill="url(#mmrCurveFill)"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.45 }}
        />
        <motion.path
          d={linePath}
          fill="none"
          stroke={accent}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.65, ease: "easeOut" }}
        />
        {coords.map((c, i) => (
          <circle key={i} cx={c.x} cy={c.y} r="2.6" fill="#FFFFFF" stroke={accent} strokeWidth="1.5" />
        ))}
      </svg>
    </div>
  );
}

export function CompetitorTrackerModal({ entry, isMe, onClose }: CompetitorTrackerModalProps) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 });
  const botPlaystyles = useHubStore((s) => s.botPlaystyles);
  const setBotPlaystyle = useHubStore((s) => s.setBotPlaystyle);

  const stats = useMemo(() => {
    if (!entry) return null;
    const totalGames = entry.wins + entry.losses;
    const isRealHuman = !entry.isBot;
    const winPct = totalGames > 0 ? Math.round((entry.wins / totalGames) * 100) : isRealHuman ? 0 : 50;
    const consistency = isRealHuman
      ? totalGames > 0 && typeof entry.consistency === "number" && entry.consistency > 0
        ? entry.consistency
        : 0
      : (entry.consistency ?? getHumanConsistencyForMmr(entry.peakMmr));
    const rank = getRankFromMmr(entry.peakMmr);
    const gpg =
      totalGames > 0 && typeof entry.goals === "number"
        ? Math.round((entry.goals / totalGames) * 10) / 10
        : isRealHuman
          ? 0
          : Math.round((0.8 + (entry.peakMmr / 2200) * 1.4) * 10) / 10;
    const apg =
      totalGames > 0 && typeof entry.assists === "number"
        ? Math.round((entry.assists / totalGames) * 10) / 10
        : isRealHuman
          ? 0
          : Math.round((0.4 + (entry.peakMmr / 2200) * 0.7) * 10) / 10;
    const svpg =
      totalGames > 0 && typeof entry.saves === "number"
        ? Math.round((entry.saves / totalGames) * 10) / 10
        : isRealHuman
          ? 0
          : Math.round((0.8 + (entry.peakMmr / 2200) * 1.5) * 10) / 10;
    const shpg =
      totalGames > 0 && typeof entry.shots === "number"
        ? Math.round((entry.shots / totalGames) * 10) / 10
        : isRealHuman
          ? 0
          : Math.round((2.2 + (entry.peakMmr / 2200) * 3.1) * 10) / 10;

    const rating =
      isRealHuman && totalGames === 0
        ? 0
        : computeCompetitorRating({
            wins: entry.wins,
            losses: entry.losses,
            goalsPerGame: gpg,
            assistsPerGame: apg,
            savesPerGame: svpg,
            shotsPerGame: shpg,
            consistency: consistency || undefined,
            mmr: entry.peakMmr,
          });

    const offenseScore = Math.min(99, Math.round(35 + gpg * 20 + apg * 10 + (entry.peakMmr / 2200) * 20));
    const defenseScore = Math.min(99, Math.round(36 + svpg * 18 + (consistency / 100) * 24));
    const boostIq = Math.min(99, Math.round(34 + (consistency / 100) * 44 + (entry.peakMmr / 2200) * 18));

    const axes: RadarAxisPoint[] = [
      { label: "Rating 2.0", displayValue: rating.toFixed(2), value: Math.min(100, (rating / 1.8) * 100) },
      { label: "Consistency", displayValue: `${consistency}%`, value: consistency },
      { label: "Offense", displayValue: `${offenseScore}`, value: offenseScore },
      { label: "Shots / G", displayValue: shpg.toFixed(1), value: Math.min(100, (shpg / 6.5) * 100) },
      { label: "Win Rate", displayValue: `${winPct}%`, value: winPct },
      { label: "Saves / G", displayValue: svpg.toFixed(1), value: Math.min(100, (svpg / 3.5) * 100) },
      { label: "Defense", displayValue: `${defenseScore}`, value: defenseScore },
      { label: "Boost IQ", displayValue: `${boostIq}`, value: boostIq },
    ];

    const history =
      entry.mmrHistory && entry.mmrHistory.length >= 2
        ? entry.mmrHistory
        : [Math.max(100, entry.peakMmr - 12), entry.peakMmr];

    const matches: TrackerMatchLog[] = Array.isArray(entry.recentMatches) ? entry.recentMatches : [];

    return {
      totalGames,
      winPct,
      consistency,
      rank,
      gpg,
      apg,
      svpg,
      shpg,
      rating,
      axes,
      history,
      matches,
    };
  }, [entry]);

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

            <div className="grid grid-cols-1 lg:grid-cols-[1.02fr_1fr] gap-5 items-stretch">
              {/* LEFT COLUMN: Animated Holographic Pro Card + Recent Match Log + MMR Sparkline */}
              <div className="flex flex-col gap-4">
                {/* Interactive 3D-Tilt Pro Identity Card (HLTV x FC 27 Style) */}
                <motion.div
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const px = (e.clientX - rect.left) / rect.width;
                    const py = (e.clientY - rect.top) / rect.height;
                    setTilt({
                      rx: (0.5 - py) * 7,
                      ry: (px - 0.5) * 9,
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
                  {/* Top Row: Role & Real Player / Bot Badge + Rank Emblem */}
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
                          #{entry.rank} Global · {formatRankDisplay(stats.rank)} ·{" "}
                          <span className="text-white font-semibold">{entry.peakMmr} Peak MMR</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <RankEmblem rank={stats.rank} size="lg" />
                      <div className="px-2 py-0.5 rounded bg-[#0A0E16]/90 border border-[#263147] font-mono-num text-xs font-bold text-[#D9FF3F]">
                        {stats.rating.toFixed(2)} RTG
                      </div>
                    </div>
                  </div>

                  {/* Playlist MMR Strip + Human Consistency Bar */}
                  <div className="grid grid-cols-4 gap-2 mt-5 pt-4 border-t border-white/10">
                    {[
                      ["1V1", entry.mmr1v1],
                      ["2V2", entry.mmr2v2],
                      ["3V3", entry.mmr3v3],
                      ["TROPHIES", entry.tournamentWins],
                    ].map(([lbl, val]) => (
                      <div key={String(lbl)} className="rounded bg-[#0A0D14]/80 border border-white/8 px-2.5 py-2 text-center">
                        <div className="text-[9px] font-semibold uppercase tracking-widest text-[#7F8BA3]">{lbl}</div>
                        <div className="font-fc text-base text-white tabular-nums mt-0.5 flex items-center justify-center gap-1">
                          {lbl === "TROPHIES" && <Trophy className="w-3 h-3 text-[#D9FF3F]" />}
                          <span>{val}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Human-Like Consistency Meter */}
                  <div className="mt-3.5 flex items-center justify-between gap-3 bg-[#0A0D14]/75 rounded px-3 py-2 border border-white/8">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9AA6BD]">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Human Consistency</span>
                    </div>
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
                  </div>

                  {/* Interactive Bot Playstyle Customizer */}
                  {entry.isBot && (
                    <div className="mt-2.5 flex items-center justify-between gap-3 bg-[#0A0D14]/75 rounded px-3 py-2 border border-white/8">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9AA6BD]">
                        Bot Playstyle
                      </span>
                      <select
                        value={botPlaystyles[entry.userId] || (entry.role as BotPlaystyle) || "Balanced"}
                        onChange={(e) => setBotPlaystyle(entry.userId, e.target.value as BotPlaystyle)}
                        className="h-7 px-2 rounded bg-[#141925] border border-[#2A3348] text-[11px] font-medium text-[#D9FF3F] focus:outline-none focus:border-[#D9FF3F]"
                      >
                        {BOT_PLAYSTYLES.map((style) => (
                          <option key={style} value={style} className="bg-[#0B0E16] text-white">
                            {style}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </motion.div>

                {/* MMR Progression Sparkline */}
                <MmrSparkline
                  points={stats.history}
                  accent={entry.isBot ? "#22C55E" : "#D9FF3F"}
                />

                {/* HLTV-Style Recent Match History Table */}
                <div className="rounded-xl border border-[#1E2536] bg-[#0D111A] overflow-hidden flex-1">
                  <div className="px-4 py-2.5 border-b border-[#1A2130] flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.15em] text-[#7D8599]">
                    <span>RECENT TRACKED MATCHES</span>
                    <span className="font-mono-num text-[#C4CBD9]">
                      {entry.wins}W – {entry.losses}L ({stats.winPct}%)
                    </span>
                  </div>
                  {stats.matches.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#7D8599]">
                      No matches logged yet since Season 1 reset. Play against or alongside{" "}
                      <span className="text-white font-medium">{entry.displayName}</span> to track live stats here.
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#181F2E] text-[10px] uppercase tracking-wider text-[#667185] bg-[#0A0D14]">
                          <th className="py-2 px-3">Score</th>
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
                                className={`inline-block min-w-[48px] text-center px-2 py-0.5 rounded font-fc text-xs ${
                                  m.won
                                    ? "bg-emerald-500/20 border border-emerald-400/40 text-emerald-300"
                                    : "bg-rose-500/20 border border-rose-400/40 text-rose-300"
                                }`}
                              >
                                {m.score}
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

              {/* RIGHT COLUMN: HLTV 8-Axis Radar Stat Card */}
              <RadarStatChart
                axes={stats.axes}
                accentColor={entry.isBot ? "#22C55E" : "#D9FF3F"}
                subtitle={`${entry.isBot ? `AI Role: ${entry.role || "All-Rounder"}` : "Verified Real Player"} · ${stats.consistency}% Consistency`}
                footerTitle={`KICKOFF HUB · ${stats.rank.tierName.toUpperCase()}`}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
