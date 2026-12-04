import { useState } from "react";
import {
  AlertOctagon,
  Award,
  BarChart3,
  Check,
  Play,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
  TrendingDown,
  TrendingUp,
  Trophy,
  X,
} from "lucide-react";
import {
  computeCompetitorRating,
  describeRankDivisionDelta,
  formatRankDisplay,
  type PlaylistId,
} from "../lib/mmrEngine";
import { useHubStore } from "../store/hubStore";
import { RankEmblem } from "./RankEmblem";
import type { BotVoteVerdict, MatchTelemetrySummary } from "../types/hub";

interface PostMatchModalProps {
  summary: MatchTelemetrySummary;
  onClose: () => void;
  onQueueAgain: (playlist: PlaylistId, mode: "1v1" | "2v2" | "3v3") => void;
  onOpenMyStats: () => void;
  onOpenCoach: () => void;
}

export function PostMatchModal({
  summary,
  onClose,
  onQueueAgain,
  onOpenMyStats,
  onOpenCoach,
}: PostMatchModalProps) {
  const submitBotVote = useHubStore((s) => s.submitBotVote);
  const [votedBots, setVotedBots] = useState<Record<string, BotVoteVerdict>>({});

  const deltaRank = describeRankDivisionDelta(summary.mmrBefore, summary.mmrAfter);
  const rankAfter = deltaRank.after;
  const promoted = deltaRank.kind === "rank_up";
  const demoted = deltaRank.kind === "rank_down";
  const divUp = deltaRank.kind === "div_up";
  const divDown = deltaRank.kind === "div_down";
  const isForfeit = summary.endReason === "forfeit" && !summary.won;
  const isMercy = summary.endReason === "mercy_rule";

  const matchRating = computeCompetitorRating({
    wins: summary.won ? 1 : 0,
    losses: summary.won ? 0 : 1,
    goalsPerGame: summary.scoreboard.goals,
    assistsPerGame: summary.scoreboard.assists,
    savesPerGame: summary.scoreboard.saves,
    shotsPerGame: summary.scoreboard.shots,
    mmr: summary.mmrAfter,
  });

  const headline = summary.won ? "VICTORY" : isForfeit ? "MATCH FORFEITED" : "DEFEAT";
  const accentBorder = summary.won
    ? "border-[#D9FF3F]/50"
    : isForfeit
      ? "border-amber-500/50"
      : "border-rose-500/50";
  const accentText = summary.won
    ? "text-[#D9FF3F]"
    : isForfeit
      ? "text-amber-300"
      : "text-rose-400";

  const playlistId = (summary.playlist || "ranked_2v2") as PlaylistId;
  const mode = (["1v1", "2v2", "3v3"].includes(summary.mode) ? summary.mode : "2v2") as "1v1" | "2v2" | "3v3";
  const topWeakPoint = summary.weakPoints?.find((w) => w.severity !== "strength") || summary.weakPoints?.[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-[fadeIn_160ms_ease-out]"
      onClick={onClose}
    >
      <div
        className={`relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border ${accentBorder} bg-[#0B0E16] shadow-[0_28px_90px_rgba(0,0,0,0.85)]`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Strip */}
        <div
          className="h-1.5 w-full"
          style={{
            background: summary.won
              ? "linear-gradient(90deg, #D9FF3F, #10B981)"
              : isForfeit
                ? "linear-gradient(90deg, #F59E0B, #EF4444)"
                : "linear-gradient(90deg, #F43F5E, #9F1239)",
          }}
        />

        <button
          type="button"
          onClick={onClose}
          aria-label="Close post-match summary"
          className="absolute top-4 right-4 w-8 h-8 rounded-lg bg-[#151A26] hover:bg-[#1E2436] border border-[#262E42] text-[#8B94A7] hover:text-white flex items-center justify-center transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="p-6 space-y-5">
          {/* Header Banner */}
          <div className="flex items-start justify-between gap-4 pr-8">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`font-fc text-3xl tracking-wide leading-none ${accentText}`}>
                  {headline}
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-fc text-[11px] tracking-wider border ${
                    summary.matchFormat === "short"
                      ? "bg-[#D9FF3F]/15 border-[#D9FF3F]/45 text-[#D9FF3F]"
                      : "bg-white/[0.06] border-white/15 text-[#C4CBD9]"
                  }`}
                >
                  {summary.matchFormat === "short" ? "SHORT · FT5 (50% MMR)" : "LONG · 5:00"}
                </span>
                {summary.isOvertime && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-fc text-[11px] tracking-wider">
                    OVERTIME
                  </span>
                )}
                {isMercy && (
                  <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-300 font-fc text-[11px] tracking-wider">
                    21-GOAL MERCY
                  </span>
                )}
              </div>
              <div className="text-xs text-[#8B94A7] mt-1.5 flex items-center gap-2 flex-wrap">
                <span className="uppercase font-mono-num text-[#B6C0D4]">
                  {summary.playlist.replace("_", " ")} · {summary.mode.toUpperCase()}
                </span>
              </div>
            </div>

            {/* Score Pill */}
            <div className="px-4 py-2 rounded-lg bg-[#121622] border border-[#232A3C] text-center shrink-0">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-[#7D8599]">
                FINAL SCORE ·{" "}
                <span className={summary.humanTeam === 1 ? "text-orange-400" : "text-sky-400"}>
                  YOU: {summary.humanTeam === 1 ? "ORANGE" : "BLUE"}
                </span>
              </div>
              <div className="font-mono-num text-2xl font-bold text-white leading-tight">
                <span className={summary.humanTeam === 1 ? "text-orange-400" : "text-sky-400"}>
                  {summary.humanTeam === 1 ? summary.orangeScore : summary.blueScore}
                </span>
                <span className="text-[#566077] mx-1.5">–</span>
                <span className={summary.humanTeam === 1 ? "text-sky-400" : "text-orange-400"}>
                  {summary.humanTeam === 1 ? summary.blueScore : summary.orangeScore}
                </span>
              </div>
            </div>
          </div>

          {/* MMR & Rank Card */}
          <div className="rounded-lg border border-[#1E2434] bg-[#10141F] p-4 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3.5 min-w-0">
              <RankEmblem rank={rankAfter} size="lg" />
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-fc text-lg text-white tracking-wide">
                    {formatRankDisplay(rankAfter).toUpperCase()}
                  </span>
                  {promoted && (
                    <span className="px-2 py-0.5 rounded bg-[#D9FF3F]/20 text-[#D9FF3F] font-fc text-[10px] tracking-wider">
                      PROMOTED!
                    </span>
                  )}
                  {demoted && (
                    <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-fc text-[10px] tracking-wider">
                      DEMOTED
                    </span>
                  )}
                  {divUp && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-fc text-[10px] tracking-wider">
                      DIVISION UP!
                    </span>
                  )}
                  {divDown && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 font-fc text-[10px] tracking-wider">
                      DIVISION DOWN
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#8B94A7] mt-0.5">
                  {summary.mmrReason}
                  {rankAfter.nextDivisionLabel && (
                    <span className="text-[#C4CBD9] font-mono-num">
                      {" "}· +{rankAfter.mmrToNextDivision} MMR to {rankAfter.nextDivisionLabel}
                    </span>
                  )}
                </div>
                <div className="w-56 h-1.5 rounded-full bg-black/60 overflow-hidden mt-2">
                  <div
                    className="h-full transition-all duration-500"
                    style={{
                      width: `${Math.max(8, rankAfter.divisionProgressPct)}%`,
                      backgroundColor: rankAfter.colorHex,
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="text-right">
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-mono-num text-lg font-bold ${
                  summary.mmrDelta >= 0
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                }`}
              >
                {summary.mmrDelta >= 0 ? (
                  <TrendingUp className="w-4 h-4" />
                ) : (
                  <TrendingDown className="w-4 h-4" />
                )}
                <span>
                  {summary.mmrDelta >= 0 ? "+" : ""}
                  {summary.mmrDelta} MMR
                </span>
              </div>
              <div className="font-mono-num text-xs text-[#8B94A7] mt-1">
                {summary.mmrBefore} → <span className="text-white font-semibold">{summary.mmrAfter}</span>
              </div>
            </div>
          </div>

          {/* Match Stats Grid */}
          <div className="grid grid-cols-5 gap-2">
            {[
              { label: "GOALS", value: summary.scoreboard.goals, accent: "text-white" },
              { label: "ASSISTS", value: summary.scoreboard.assists, accent: "text-white" },
              { label: "SAVES", value: summary.scoreboard.saves, accent: "text-sky-300" },
              { label: "SHOTS", value: summary.scoreboard.shots, accent: "text-white" },
              { label: "RATING 2.0", value: matchRating.toFixed(2), accent: "text-[#D9FF3F]" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg border border-[#1E2434] bg-[#10141F] px-3 py-2.5 text-center"
              >
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7D8599]">
                  {stat.label}
                </div>
                <div className={`font-mono-num text-xl font-bold mt-0.5 ${stat.accent}`}>
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

          {/* Bot MMR Changes + Top Weak Point */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {summary.botMmrUpdates && summary.botMmrUpdates.length > 0 && (
              <div className="rounded-lg border border-[#1E2434] bg-[#10141F] p-3.5 space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[#7D8599] flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5 text-[#D9FF3F]" />
                  <span>LIVE BOT MMR UPDATES</span>
                </div>
                <div className="space-y-1.5">
                  {summary.botMmrUpdates.slice(0, 4).map((b) => (
                    <div key={b.botId} className="flex items-center justify-between text-xs">
                      <span className="text-[#D4DCEB] font-medium truncate">{b.gamertag}</span>
                      <span
                        className={`font-mono-num font-semibold ${
                          b.mmrDelta >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {b.mmrDelta >= 0 ? "+" : ""}
                        {b.mmrDelta} ({b.mmrAfter})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {topWeakPoint && (
              <div className="rounded-lg border border-[#1E2434] bg-[#10141F] p-3.5 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[#7D8599] flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  <span>COACH FOCUS POINT</span>
                </div>
                <div className="text-xs font-semibold text-white">{topWeakPoint.title}</div>
                <div className="text-[11px] text-[#9AA3B5] leading-relaxed">
                  {topWeakPoint.measuredStat} · {topWeakPoint.drill}
                </div>
              </div>
            )}
          </div>

          {/* Post-Match Bot Performance Voting (Helps auto-remove AFK/broken bots & tune fairness) */}
          {summary.botMmrUpdates && summary.botMmrUpdates.length > 0 && (
            <div className="rounded-lg border border-[#1E2434] bg-[#10141F] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[#D9FF3F] flex items-center gap-1.5">
                  <ThumbsUp className="w-3.5 h-3.5" />
                  <span>VOTE BOT PERFORMANCE ({mode.toUpperCase()})</span>
                </div>
                <span className="text-[10px] text-[#7D8599]">
                  Voting &ldquo;AFK / Still&rdquo; permanently blocks that bot from {mode.toUpperCase()}
                </span>
              </div>

              <div className="space-y-2">
                {summary.botMmrUpdates.map((b) => {
                  const chosen = votedBots[b.botId];
                  const handleVote = (verdict: BotVoteVerdict) => {
                    setVotedBots((prev) => ({ ...prev, [b.botId]: verdict }));
                    submitBotVote({
                      botId: b.botId,
                      botEngine: b.botEngine,
                      gamertag: b.gamertag,
                      mode,
                      verdict,
                    });
                  };
                  return (
                    <div
                      key={`${b.botId}-${b.team}`}
                      className="p-2.5 rounded-lg bg-[#0B0E16] border border-[#1E2536] flex items-center justify-between gap-2.5 flex-wrap"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className={`text-[9px] font-fc px-1.5 py-0.5 rounded ${
                            b.team === 0
                              ? "bg-sky-500/20 text-sky-300"
                              : "bg-orange-500/20 text-orange-300"
                          }`}
                        >
                          {b.team === 0 ? "BLUE" : "ORG"}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                            <span>{b.gamertag}</span>
                            <span className="text-[10px] font-normal text-[#7D8599]">({b.botEngine})</span>
                            {b.stoodStill && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 font-fc text-[9px]">
                                <AlertOctagon className="w-2.5 h-2.5" />
                                <span>AUTO-AFK BLOCKED</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 flex-wrap">
                        {(
                          [
                            ["fair", "FAIR", "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"],
                            ["too_easy", "TOO EASY", "bg-sky-500/20 border-sky-400/50 text-sky-300"],
                            ["too_hard", "TOO HARD", "bg-amber-500/20 border-amber-400/50 text-amber-300"],
                            ["afk_broken", "AFK / STILL", "bg-rose-500/20 border-rose-400/50 text-rose-300"],
                          ] as Array<[BotVoteVerdict, string, string]>
                        ).map(([verdict, label, activeCls]) => {
                          const isSelected = chosen === verdict;
                          return (
                            <button
                              key={verdict}
                              type="button"
                              onClick={() => handleVote(verdict)}
                              className={`h-7 px-2 rounded border font-fc text-[10px] tracking-wider flex items-center gap-1 transition-colors press-scale ${
                                isSelected
                                  ? activeCls
                                  : "bg-[#141926] border-[#252D40] text-[#9AA3B5] hover:text-white hover:border-[#3A4664]"
                              }`}
                            >
                              {isSelected ? (
                                <Check className="w-2.5 h-2.5" />
                              ) : verdict === "afk_broken" ? (
                                <ThumbsDown className="w-2.5 h-2.5" />
                              ) : null}
                              <span>{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Primary Actions */}
          <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onQueueAgain(playlistId, mode);
              }}
              className="w-full sm:flex-1 h-11 rounded-lg bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-sm tracking-wide flex items-center justify-center gap-2 press-scale"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>QUEUE NEXT {mode.toUpperCase()} MATCH</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMyStats();
              }}
              className="w-full sm:w-auto px-4 h-11 rounded-lg bg-[#161B28] hover:bg-[#1E2536] border border-[#29324A] text-white font-fc text-xs tracking-wide flex items-center justify-center gap-1.5 press-scale"
            >
              <BarChart3 className="w-4 h-4 text-[#D9FF3F]" />
              <span>MY STATS CARD</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCoach();
              }}
              className="w-full sm:w-auto px-4 h-11 rounded-lg bg-[#161B28] hover:bg-[#1E2536] border border-[#29324A] text-[#B6C0D4] hover:text-white font-fc text-xs tracking-wide flex items-center justify-center gap-1.5 press-scale"
            >
              <Award className="w-4 h-4 text-sky-400" />
              <span>FULL COACH</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
