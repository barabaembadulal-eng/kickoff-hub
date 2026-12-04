import { useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Play, Target, TrendingUp } from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { getRankFromMmr } from "../lib/mmrEngine";
import { RankEmblem } from "../components/RankEmblem";

export function CoachAnalysisView() {
  const { career, latestMatchReport, setActiveTab } = useHubStore();
  const history = career?.matchHistory || [];
  const [selectedMatchId, setSelectedMatchId] = useState<string>("");

  const active =
    history.find((m) => m.matchId === selectedMatchId) ||
    latestMatchReport ||
    history[0] ||
    null;

  if (!active) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center p-10 text-center bg-[#090A0D]">
        <Activity className="w-10 h-10 text-[#D9FF3F] mb-3" />
        <h1 className="font-fc text-3xl text-white">LIVE GAMEPLAY COACH</h1>
        <p className="text-xs text-[#8B94A7] max-w-md mt-2 leading-relaxed">
          Every Ranked, Casual, or Tournament match is recorded directly from RLBot&apos;s 120Hz{" "}
          <span className="text-white font-medium">GamePacket</span> physics stream — measuring real
          boost starvation, supersonic speed, overcommits leading to conceded goals, teammate
          double-commits, and kickoff leaks. Complete your first match to see your 100% real report.
        </p>
        <button
          type="button"
          onClick={() => setActiveTab("match")}
          className="mt-5 h-10 px-5 rounded bg-[#D9FF3F] text-[#090A0D] font-fc text-xs tracking-wide flex items-center gap-2 press-scale"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>QUEUE YOUR FIRST MATCH</span>
        </button>
      </div>
    );
  }

  const rankAfter = getRankFromMmr(active.mmrAfter);

  return (
    <div className="h-full w-full grid grid-cols-1 lg:grid-cols-[310px_1fr] overflow-hidden bg-[#090A0D]">
      {/* LEFT RAIL: Recorded Match History */}
      <aside className="h-full border-r border-[#1E222E] bg-[#0E1015] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1A1E29] shrink-0">
          <div className="font-fc text-sm text-white tracking-wide">MATCH TELEMETRY LOG</div>
          <div className="text-[11px] text-[#7D8599] mt-0.5">
            {history.length} recorded match{history.length === 1 ? "" : "es"} (100% live RLBot data)
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {history.map((m) => {
            const selected = m.matchId === active.matchId;
            return (
              <button
                key={m.matchId}
                type="button"
                onClick={() => setSelectedMatchId(m.matchId)}
                className={`w-full text-left p-3 rounded border transition-colors ${
                  selected
                    ? "bg-[#171C28] border-[#D9FF3F]/70"
                    : "bg-[#12151D] border-[#1F2432] hover:border-[#2E3548]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`font-fc text-xs ${m.won ? "text-emerald-400" : "text-rose-400"}`}
                  >
                    {m.won ? "WIN" : "LOSS"} {m.blueScore}–{m.orangeScore}
                    {m.isOvertime ? " OT" : ""}
                  </span>
                  <span
                    className={`font-mono-num text-xs font-bold ${
                      m.mmrDelta >= 0 ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {m.mmrDelta >= 0 ? `+${m.mmrDelta}` : m.mmrDelta} MMR
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] text-[#7D8599] mt-1 font-mono-num">
                  <span>{m.playlist.replace("_", " ").toUpperCase()}</span>
                  <span>{new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* RIGHT MAIN STAGE: Post-Match MMR, Real Metrics & Weak-Point Diagnostics */}
      <section className="h-full overflow-y-auto p-6 space-y-6">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Post-Match Result & MMR Card */}
          <div className="p-5 rounded-lg border border-[#222736] bg-[#10131C] flex items-center justify-between gap-4 flex-wrap">
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                <span
                  className={`font-fc text-3xl ${
                    active.won ? "text-[#D9FF3F]" : "text-rose-400"
                  }`}
                >
                  {active.won ? "VICTORY" : "DEFEAT"}
                </span>
                <span className="font-fc text-3xl text-white tabular-nums">
                  {active.blueScore} – {active.orangeScore}
                </span>
                {active.isOvertime && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-fc text-xs">
                    OVERTIME
                  </span>
                )}
                {active.endReason === "mercy_rule" && (
                  <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-300 font-fc text-xs">
                    21-GOAL MERCY RULE
                  </span>
                )}
              </div>
              <div className="text-xs text-[#8B94A7]">
                {active.playlist.replace("_", " ").toUpperCase()} vs{" "}
                <span className="text-white">{active.opponents.join(", ") || "Opponents"}</span> ·{" "}
                {active.metrics.samplesCollected} real physics samples recorded
              </div>
            </div>

            <div className="flex items-center gap-3.5 px-4 py-2.5 rounded bg-[#0B0D14] border border-[#222736]">
              <RankEmblem rank={rankAfter} size="md" />
              <div>
                <div className="font-fc text-base text-white">
                  {rankAfter.tierName} {rankAfter.divisionRoman}
                </div>
                <div className="font-mono-num text-xs flex items-center gap-2">
                  <span className="text-[#C4CBD9]">{active.mmrAfter} MMR</span>
                  <span
                    className={`font-bold ${
                      active.mmrDelta >= 0 ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    ({active.mmrDelta >= 0 ? `+${active.mmrDelta}` : active.mmrDelta})
                  </span>
                </div>
                <div className="text-[10px] text-[#7D8599]">{active.mmrReason}</div>
              </div>
            </div>
          </div>

          {/* Scoreboard Row */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {(
              [
                ["SCORE", active.scoreboard.score],
                ["GOALS", active.scoreboard.goals],
                ["ASSISTS", active.scoreboard.assists],
                ["SAVES", active.scoreboard.saves],
                ["SHOTS", active.scoreboard.shots],
                ["DEMOS", active.scoreboard.demos],
              ] as Array<[string, number]>
            ).map(([label, val]) => (
              <div
                key={label}
                className="p-3 rounded bg-[#0E1118] border border-[#1E222E] text-center"
              >
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6D7588]">
                  {label}
                </div>
                <div className="font-fc text-2xl text-white tabular-nums mt-0.5">{val}</div>
              </div>
            ))}
          </div>

          {/* 6-Pillar Rating Breakdown + Exact Physics Telemetry */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-lg bg-[#0E1118] border border-[#1E222E] space-y-3">
              <div className="flex items-center gap-2 font-fc text-sm text-white">
                <TrendingUp className="w-4 h-4 text-[#D9FF3F]" />
                <span>6-PILLAR PERFORMANCE RATINGS</span>
              </div>
              <div className="space-y-2.5">
                {(Object.entries(active.pillars) as Array<[string, number]>).map(([k, val]) => (
                  <div key={k} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="uppercase font-semibold tracking-wider text-[#9AA3B5]">
                        {k}
                      </span>
                      <span className="font-mono-num font-bold text-white">{val} / 99</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#181D2B] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${val}%`,
                          backgroundColor: val >= 80 ? "#D9FF3F" : val >= 65 ? "#38BDF8" : "#F43F5E",
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-lg bg-[#0E1118] border border-[#1E222E] space-y-3">
              <div className="flex items-center gap-2 font-fc text-sm text-white">
                <Target className="w-4 h-4 text-sky-400" />
                <span>EXACT MEASURED TELEMETRY</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {[
                  ["Shot Accuracy", `${active.metrics.shotAccuracyPct}% (${active.scoreboard.goals}/${active.scoreboard.shots})`],
                  ["Save Rate", `${active.metrics.saveRatePct ?? 100}% (${active.scoreboard.saves} saves)`],
                  ["Avg Boost", `${active.metrics.avgBoost}`],
                  ["Time at 0 Boost", `${active.metrics.zeroBoostPct}%`],
                  ["Avg Speed", `${active.metrics.avgSpeedUu} uu/s`],
                  ["Supersonic Time", `${active.metrics.supersonicPct}%`],
                  ["Double-Commit Overlap", `${active.metrics.doubleCommitPct}%`],
                  ["Overcommit Goals Conceded", `${active.metrics.overcommitsLeadingToGoals}`],
                ].map(([label, val]) => (
                  <div key={label} className="p-2.5 rounded bg-[#131722] border border-[#202636]">
                    <div className="text-[10px] text-[#7D8599]">{label}</div>
                    <div className="font-mono-num font-semibold text-white mt-0.5">{val}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Bot MMR Changes in This Match */}
          {active.botMmrUpdates && active.botMmrUpdates.length > 0 && (
            <div className="p-5 rounded-lg bg-[#0E1118] border border-[#1E222E] space-y-3">
              <div className="font-fc text-sm text-white tracking-wide">
                LIVE BOT MMR UPDATES (SYNCED TO LEADERBOARD)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {active.botMmrUpdates.map((b) => (
                  <div
                    key={`${b.botId}-${b.team}`}
                    className="p-3 rounded bg-[#131722] border border-[#202636] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-xs text-white truncate">{b.gamertag}</div>
                      <div className="text-[10px] text-[#7D8599]">
                        {b.team === 0 ? "BLUE" : "ORANGE"} · {b.botEngine}
                      </div>
                    </div>
                    <div className="text-right font-mono-num shrink-0">
                      <div className="text-xs font-bold text-white">{b.mmrAfter}</div>
                      <div
                        className={`text-[10px] font-bold ${
                          b.mmrDelta >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {b.mmrDelta >= 0 ? `+${b.mmrDelta}` : b.mmrDelta} MMR
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Weak-Point Diagnostics & Drills */}
          <div className="space-y-3">
            <div className="font-fc text-sm text-white tracking-wide">
              WHAT WENT WRONG &amp; HOW TO IMPROVE
            </div>
            <div className="grid grid-cols-1 gap-3">
              {active.weakPoints.map((wp) => (
                <div
                  key={wp.id}
                  className={`p-4 rounded-lg border space-y-2 ${
                    wp.severity === "critical"
                      ? "bg-rose-500/8 border-rose-500/40"
                      : wp.severity === "moderate"
                        ? "bg-amber-500/8 border-amber-500/35"
                        : "bg-emerald-500/8 border-emerald-500/35"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      {wp.severity === "strength" ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertTriangle
                          className={`w-4 h-4 shrink-0 ${
                            wp.severity === "critical" ? "text-rose-400" : "text-amber-400"
                          }`}
                        />
                      )}
                      <span className="font-fc text-base text-white">{wp.title}</span>
                    </div>
                    <span className="font-mono-num text-xs text-[#D7DCE7]">
                      Measured: <strong>{wp.measuredStat}</strong> · Target: {wp.targetStat}
                    </span>
                  </div>
                  <p className="text-xs text-[#C4CBD9] leading-relaxed">{wp.explanation}</p>
                  <div className="text-xs text-[#D9FF3F] font-medium">
                    Fix / Drill: <span className="text-white font-normal">{wp.drill}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
