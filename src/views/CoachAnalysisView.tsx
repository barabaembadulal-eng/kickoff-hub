import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Dumbbell,
  MapPin,
  Play,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { formatRankDisplay, getRankFromMmr } from "../lib/mmrEngine";
import { getArenaDisplayName } from "../lib/catalog";
import { RankEmblem } from "../components/RankEmblem";

function getTierTargets(mmr: number) {
  if (mmr >= 1435) {
    return { tier: "GC/SSL", boost: "44+", zeroBoost: "< 10%", speed: "1480+ uu/s", supersonic: "24%+", shotAcc: "34%+", saveRate: "55%+" };
  }
  if (mmr >= 1075) {
    return { tier: "Champ", boost: "40+", zeroBoost: "< 12%", speed: "1380+ uu/s", supersonic: "19%+", shotAcc: "30%+", saveRate: "50%+" };
  }
  if (mmr >= 715) {
    return { tier: "Plat/Dia", boost: "36+", zeroBoost: "< 14%", speed: "1260+ uu/s", supersonic: "15%+", shotAcc: "27%+", saveRate: "45%+" };
  }
  return { tier: "Gold+", boost: "32+", zeroBoost: "< 16%", speed: "1160+ uu/s", supersonic: "11%+", shotAcc: "24%+", saveRate: "40%+" };
}

export function CoachAnalysisView() {
  const { career, latestMatchReport, setActiveTab } = useHubStore();
  const history = career?.matchHistory || [];
  const [selectedMatchId, setSelectedMatchId] = useState<string>("");

  const careerCoachStats = useMemo(() => {
    const life = career?.lifetimeStats;
    const totalMatches = Math.max(life?.totalMatches ?? 0, history.length);
    const totalWins = Math.max(life?.totalWins ?? 0, history.filter((m) => m.won).length);
    const totalLosses = Math.max(life?.totalLosses ?? 0, history.filter((m) => !m.won).length);
    const winRatePct = totalMatches > 0 ? Math.round((totalWins / totalMatches) * 100) : 0;
    const totalGoals = life?.totalGoals ?? history.reduce((a, m) => a + (m.scoreboard?.goals || 0), 0);
    const totalAssists = life?.totalAssists ?? history.reduce((a, m) => a + (m.scoreboard?.assists || 0), 0);
    const totalSaves = life?.totalSaves ?? history.reduce((a, m) => a + (m.scoreboard?.saves || 0), 0);
    const totalShots = life?.totalShots ?? history.reduce((a, m) => a + (m.scoreboard?.shots || 0), 0);
    const uniqueArenas =
      Object.keys(life?.arenasPlayed || {}).length ||
      new Set(history.map((m) => m.arena).filter(Boolean)).size;

    const n = history.length || 1;
    const avgBoost = Math.round(history.reduce((a, m) => a + (m.metrics?.avgBoost || 0), 0) / n);
    const avgZeroBoost = Math.round(history.reduce((a, m) => a + (m.metrics?.zeroBoostPct || 0), 0) / n);
    const avgSpeed = Math.round(history.reduce((a, m) => a + (m.metrics?.avgSpeedUu || 0), 0) / n);
    const avgShotAcc = Math.round(history.reduce((a, m) => a + (m.metrics?.shotAccuracyPct || 0), 0) / n);
    const avgSaveRate = Math.round(history.reduce((a, m) => a + (m.metrics?.saveRatePct ?? 100), 0) / n);

    const wpCounts = new Map<
      string,
      { id: string; title: string; severity: "critical" | "moderate"; count: number; drill: string; lastMeasured: string }
    >();
    for (const m of history) {
      for (const wp of m.weakPoints || []) {
        if (wp.severity === "strength") continue;
        const prev = wpCounts.get(wp.id);
        if (prev) {
          prev.count += 1;
          if (wp.severity === "critical") prev.severity = "critical";
        } else {
          wpCounts.set(wp.id, {
            id: wp.id,
            title: wp.title,
            severity: wp.severity,
            count: 1,
            drill: wp.drill,
            lastMeasured: wp.measuredStat,
          });
        }
      }
    }
    const recurringWeakPoints = Array.from(wpCounts.values())
      .sort((a, b) => b.count - a.count || (a.severity === "critical" ? -1 : 1))
      .slice(0, 3);

    return {
      totalMatches,
      totalWins,
      totalLosses,
      winRatePct,
      totalGoals,
      totalAssists,
      totalSaves,
      totalShots,
      uniqueArenas,
      avgBoost,
      avgZeroBoost,
      avgSpeed,
      avgShotAcc,
      avgSaveRate,
      recurringWeakPoints,
    };
  }, [career, history]);

  const active =
    history.find((m) => m.matchId === selectedMatchId) ||
    latestMatchReport ||
    history[0] ||
    null;

  if (!active) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center p-10 text-center bg-[#090A0D]">
        <Activity className="w-11 h-11 text-[#D9FF3F] mb-3" />
        <h1 className="font-fc text-3xl text-white">COACH</h1>
        <p className="text-sm text-[#8B94A7] max-w-md mt-2">
          Play a match to unlock real boost, speed, defense &amp; positioning coaching advice.
        </p>
        <button
          type="button"
          onClick={() => setActiveTab("match")}
          className="mt-6 h-11 px-6 rounded-lg bg-[#D9FF3F] text-[#090A0D] font-fc text-sm tracking-wide flex items-center gap-2 press-scale"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>PLAY MATCH</span>
        </button>
      </div>
    );
  }

  const rankAfter = getRankFromMmr(active.mmrAfter);
  const targets = getTierTargets(active.mmrAfter);
  const fixItems = active.weakPoints.filter((w) => w.severity !== "strength");
  const strengthItems = active.weakPoints.filter((w) => w.severity === "strength");

  return (
    <div className="h-full w-full grid grid-cols-1 lg:grid-cols-[320px_1fr] overflow-hidden bg-[#090A0D]">
      {/* LEFT RAIL: Spacious Match History */}
      <aside className="h-full border-r border-[#1E222E] bg-[#0D1017] flex flex-col overflow-hidden">
        <div className="px-6 py-5 border-b border-[#1A1E29] shrink-0">
          <div className="font-fc text-base text-white tracking-wide">MATCH LOG</div>
          <div className="text-xs text-[#8B94A7] mt-1 font-mono-num">
            {careerCoachStats.totalMatches} matches · {careerCoachStats.winRatePct}% WR
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {history.map((m) => {
            const selected = m.matchId === active.matchId;
            return (
              <button
                key={m.matchId}
                type="button"
                onClick={() => setSelectedMatchId(m.matchId)}
                className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                  selected
                    ? "bg-[#161C29] border-[#D9FF3F]/75 shadow-[0_6px_20px_rgba(0,0,0,0.4)]"
                    : "bg-[#11141E] border-[#1F2432] hover:border-[#323B52]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-fc text-sm tracking-wide ${
                      m.won ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {m.won ? "WIN" : "LOSS"}{" "}
                    {m.humanTeam === 1 ? m.orangeScore : m.blueScore}–
                    {m.humanTeam === 1 ? m.blueScore : m.orangeScore}
                    {m.isOvertime ? " OT" : ""}
                    {m.matchFormat === "short" ? " · FT5" : ""}
                  </span>
                  <span
                    className={`font-mono-num text-xs font-bold px-2 py-0.5 rounded ${
                      m.mmrDelta >= 0
                        ? "bg-emerald-500/12 text-emerald-300"
                        : "bg-rose-500/12 text-rose-300"
                    }`}
                  >
                    {m.mmrDelta >= 0 ? `+${m.mmrDelta}` : m.mmrDelta}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#7D8599] mt-2 font-mono-num">
                  <span className="truncate">
                    {m.playlist.replace("_", " ").toUpperCase()} · {getArenaDisplayName(m.arena)}
                  </span>
                  <span className="shrink-0 ml-2">
                    {new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* RIGHT MAIN STAGE: Spacious, Actionable Coaching Breakdown */}
      <section className="h-full overflow-y-auto px-8 py-7">
        <div className="max-w-5xl mx-auto space-y-7">
          {/* 1. MATCH HERO SUMMARY */}
          <div className="p-6 rounded-2xl border border-[#232A3C] bg-[linear-gradient(135deg,#111623_0%,#0C0F17_100%)] flex items-center justify-between gap-6 flex-wrap">
            <div className="space-y-2">
              <div className="flex items-center gap-3 flex-wrap">
                <span
                  className={`font-fc text-4xl leading-none ${
                    active.won ? "text-[#D9FF3F]" : "text-rose-400"
                  }`}
                >
                  {active.won ? "VICTORY" : "DEFEAT"}
                </span>
                <span className="font-fc text-4xl text-white leading-none tabular-nums">
                  {active.humanTeam === 1 ? active.orangeScore : active.blueScore} –{" "}
                  {active.humanTeam === 1 ? active.blueScore : active.orangeScore}
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-fc text-[11px] tracking-wider border ${
                    active.humanTeam === 1
                      ? "bg-orange-500/15 border-orange-400/40 text-orange-300"
                      : "bg-sky-500/15 border-sky-400/40 text-sky-300"
                  }`}
                >
                  {active.humanTeam === 1 ? "ORANGE" : "BLUE"}
                </span>
                {active.matchFormat === "short" && (
                  <span className="px-2.5 py-1 rounded-md bg-[#D9FF3F]/15 border border-[#D9FF3F]/40 text-[#D9FF3F] font-fc text-xs">
                    SHORT · FT5
                  </span>
                )}
                {active.isOvertime && (
                  <span className="px-2.5 py-1 rounded-md bg-amber-500/20 text-amber-300 font-fc text-xs">
                    OVERTIME
                  </span>
                )}
              </div>
              <div className="text-xs text-[#9AA3B5] flex items-center gap-2 flex-wrap">
                <span className="font-medium text-white">
                  {active.playlist.replace("_", " ").toUpperCase()}
                </span>
                <span>vs</span>
                <span className="text-white">{active.opponents.join(", ") || "Opponents"}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-sky-300">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{getArenaDisplayName(active.arena)}</span>
                </span>
                <span>·</span>
                <span className="font-mono-num">{active.metrics.samplesCollected} samples</span>
              </div>
            </div>

            <div className="flex items-center gap-4 px-5 py-3.5 rounded-xl bg-[#0A0D14] border border-[#22283A]">
              <RankEmblem rank={rankAfter} size="md" />
              <div>
                <div className="font-fc text-lg text-white leading-tight">
                  {formatRankDisplay(rankAfter)}
                </div>
                <div className="font-mono-num text-xs flex items-center gap-2 mt-0.5">
                  <span className="text-[#C4CBD9]">{active.mmrAfter} MMR</span>
                  <span
                    className={`font-bold ${
                      active.mmrDelta >= 0 ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    ({active.mmrDelta >= 0 ? `+${active.mmrDelta}` : active.mmrDelta})
                  </span>
                </div>
                <div className="text-[11px] text-[#7D8599] mt-0.5">{active.mmrReason}</div>
              </div>
            </div>
          </div>

          {/* 2. PRIORITY COACHING ADVICE & DRILLS (FRONT AND CENTER!) */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 font-fc text-base text-white tracking-wide">
                <Dumbbell className="w-4 h-4 text-[#D9FF3F]" />
                <span>COACHING PLAN · RANKED AGAINST {targets.tier.toUpperCase()} BENCHMARKS</span>
              </div>
              <span className="text-xs text-[#8B94A7]">
                {fixItems.length} focus area{fixItems.length === 1 ? "" : "s"} · {strengthItems.length} strength{strengthItems.length === 1 ? "" : "s"}
              </span>
            </div>

            {fixItems.length > 0 && (
              <div className="grid grid-cols-1 gap-4">
                {fixItems.map((wp) => (
                  <div
                    key={wp.id}
                    className={`p-5 rounded-xl border space-y-3 ${
                      wp.severity === "critical"
                        ? "bg-rose-500/[0.07] border-rose-500/40"
                        : "bg-amber-500/[0.07] border-amber-500/35"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div className="flex items-center gap-2.5">
                        <AlertTriangle
                          className={`w-5 h-5 shrink-0 ${
                            wp.severity === "critical" ? "text-rose-400" : "text-amber-400"
                          }`}
                        />
                        <h3 className="font-fc text-lg text-white tracking-wide">{wp.title}</h3>
                      </div>
                      <div className="flex items-center gap-2 font-mono-num text-xs">
                        <span className="px-2.5 py-1 rounded-md bg-black/40 border border-white/10 text-white">
                          You: <strong>{wp.measuredStat}</strong>
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-[#D9FF3F]/12 border border-[#D9FF3F]/30 text-[#D9FF3F]">
                          Target: {wp.targetStat}
                        </span>
                      </div>
                    </div>

                    <p className="text-sm text-[#CBD2E1] leading-relaxed">{wp.explanation}</p>

                    <div className="p-3.5 rounded-lg bg-[#0A0D14]/85 border border-white/10 text-xs leading-relaxed">
                      <span className="font-fc text-[#D9FF3F] tracking-wider mr-2">
                        NEXT-MATCH DRILL:
                      </span>
                      <span className="text-white">{wp.drill}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {strengthItems.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {strengthItems.map((wp) => (
                  <div
                    key={wp.id}
                    className="p-5 rounded-xl border bg-emerald-500/[0.06] border-emerald-500/35 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="font-fc text-base text-white">{wp.title}</span>
                      </div>
                      <span className="font-mono-num text-[11px] text-emerald-300">
                        {wp.measuredStat}
                      </span>
                    </div>
                    <p className="text-xs text-[#CBD2E1] leading-relaxed">{wp.explanation}</p>
                    <div className="text-xs text-emerald-200">
                      <span className="font-fc text-emerald-400 mr-1.5">NEXT STEP:</span>
                      {wp.drill}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. SCOREBOARD STAT STRIP */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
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
                className="p-4 rounded-xl bg-[#0E1119] border border-[#1E222E] text-center"
              >
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[#7D8599]">
                  {label}
                </div>
                <div className="font-fc text-2xl text-white tabular-nums mt-1">{val}</div>
              </div>
            ))}
          </div>

          {/* 4. 6-PILLAR RATINGS + MEASURED TELEMETRY VS TARGETS */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl bg-[#0E1119] border border-[#1E222E] space-y-4">
              <div className="flex items-center gap-2 font-fc text-base text-white">
                <TrendingUp className="w-4 h-4 text-[#D9FF3F]" />
                <span>6-PILLAR RATINGS</span>
              </div>
              <div className="space-y-3.5">
                {(Object.entries(active.pillars) as Array<[string, number]>).map(([k, val]) => (
                  <div key={k} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="uppercase font-semibold tracking-wider text-[#A9B2C5]">
                        {k}
                      </span>
                      <span className="font-mono-num font-bold text-white">{val} / 99</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#181D2B] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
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

            <div className="p-6 rounded-2xl bg-[#0E1119] border border-[#1E222E] space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-fc text-base text-white">
                  <Target className="w-4 h-4 text-sky-400" />
                  <span>TELEMETRY VS {targets.tier.toUpperCase()}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                {[
                  ["Avg Boost", `${active.metrics.avgBoost}`, `Target ${targets.boost}`],
                  ["Empty Boost", `${active.metrics.zeroBoostPct}%`, `Target ${targets.zeroBoost}`],
                  ["Avg Speed", `${active.metrics.avgSpeedUu} uu/s`, `Target ${targets.speed}`],
                  ["Supersonic", `${active.metrics.supersonicPct}%`, `Target ${targets.supersonic}`],
                  ["Shot Accuracy", `${active.metrics.shotAccuracyPct}% (${active.scoreboard.goals}/${active.scoreboard.shots})`, `Target ${targets.shotAcc}`],
                  ["Save Rate", `${active.metrics.saveRatePct ?? 100}% (${active.scoreboard.saves} sv)`, `Target ${targets.saveRate}`],
                  ["Field Split", `${Math.round(active.metrics.defensiveThirdPct)}%D · ${Math.round(active.metrics.offensiveThirdPct)}%O`, "Balanced <45%D"],
                  ["Overcommit Goals", `${active.metrics.overcommitsLeadingToGoals}`, "Target 0"],
                ].map(([label, val, target]) => (
                  <div key={label} className="p-3.5 rounded-xl bg-[#131722] border border-[#202636] space-y-1">
                    <div className="text-[11px] text-[#8B94A7]">{label}</div>
                    <div className="font-mono-num text-sm font-bold text-white">{val}</div>
                    <div className="font-mono-num text-[10px] text-[#6D7588]">{target}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 5. MULTI-MATCH CAREER HABITS & TRENDS */}
          <div className="p-6 rounded-2xl border border-[#202636] bg-[#0E1119] space-y-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 font-fc text-base text-[#D9FF3F] tracking-wide">
                <Sparkles className="w-4 h-4" />
                <span>CAREER TRENDS · {careerCoachStats.totalMatches} MATCHES</span>
              </div>
              <div className="flex items-center gap-2.5 font-mono-num text-xs">
                <span className="px-3 py-1 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 font-semibold">
                  {careerCoachStats.totalWins}W – {careerCoachStats.totalLosses}L ({careerCoachStats.winRatePct}%)
                </span>
                <span className="px-3 py-1 rounded-md bg-[#141824] border border-[#242A3B] text-[#D7DCE7]">
                  {careerCoachStats.totalGoals}G · {careerCoachStats.totalSaves}SV · {careerCoachStats.totalAssists}A
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                ["Avg Boost", `${careerCoachStats.avgBoost}`],
                ["Empty Boost", `${careerCoachStats.avgZeroBoost}%`],
                ["Avg Speed", `${careerCoachStats.avgSpeed} uu/s`],
                ["Shot Acc", `${careerCoachStats.avgShotAcc}%`],
                ["Save Rate", `${careerCoachStats.avgSaveRate}%`],
              ].map(([label, val]) => (
                <div key={label} className="p-3.5 rounded-xl bg-[#131722] border border-[#202636]">
                  <div className="text-[11px] text-[#7D8599]">{label}</div>
                  <div className="font-mono-num text-base font-bold text-white mt-0.5">{val}</div>
                </div>
              ))}
            </div>

            {careerCoachStats.recurringWeakPoints.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-[#1D2230]">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9AA3B5]">
                  Recurring Habits Across Matches
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {careerCoachStats.recurringWeakPoints.map((rw) => (
                    <div
                      key={rw.id}
                      className={`p-4 rounded-xl border space-y-2 ${
                        rw.severity === "critical"
                          ? "bg-rose-500/8 border-rose-500/35"
                          : "bg-amber-500/8 border-amber-500/30"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-fc text-sm text-white leading-snug">{rw.title}</span>
                        <span className="font-mono-num text-[11px] text-[#D9FF3F] shrink-0">
                          {rw.count}/{history.length}
                        </span>
                      </div>
                      <p className="text-xs text-[#C4CBD9] leading-relaxed">{rw.drill}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
