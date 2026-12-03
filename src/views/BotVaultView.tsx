import { useState } from "react";
import { Cloud, Cpu, Download, Search, Sparkles } from "lucide-react";
import { DIFFICULTY_PROFILES } from "../lib/catalog";
import { useHubStore } from "../store/hubStore";
import type { DifficultyTier } from "../types/hub";

export function BotVaultView() {
  const {
    rocketHostBots,
    localBots,
    provisioning,
    setSetupModalOpen,
    setMatchConfig,
    setActiveTab,
  } = useHubStore();

  const [sourceFilter, setSourceFilter] = useState<"all" | "cloud" | "local">("all");
  const [tierFilter, setTierFilter] = useState<"all" | DifficultyTier>("all");
  const [mechanicalOnly, setMechanicalOnly] = useState(false);
  const [query, setQuery] = useState("");

  const cleanLocalBots = localBots.filter((b) => !b.excludedFromDefaults);
  const excludedCount = localBots.length - cleanLocalBots.length;

  const combined = [
    ...rocketHostBots.map((b) => ({
      id: `cloud:${b.name}`,
      name: b.displayName || b.name,
      rawName: b.name,
      developer: b.developer,
      description: b.description,
      tier: b.tier,
      subTier: b.subTier,
      mechanics: b.mechanics || [],
      source: "cloud" as const,
      hivemind: false,
      requiresFiveMin: b.name.toLowerCase().includes("seer"),
    })),
    ...cleanLocalBots.map((b) => ({
      id: b.id,
      name: b.name,
      rawName: b.name,
      developer: b.developer,
      description: b.description,
      tier: b.tier,
      subTier: b.subTier,
      mechanics: b.mechanics || [],
      source: "local" as const,
      hivemind: b.hivemind,
      requiresFiveMin: b.requiresFiveMinMatch,
    })),
  ].filter((bot) => {
    if (sourceFilter !== "all" && bot.source !== sourceFilter) return false;
    if (tierFilter !== "all" && bot.tier !== tierFilter) return false;
    if (
      mechanicalOnly &&
      !bot.mechanics.some((m) =>
        /flip reset|aerial|air dribble|double tap|mechanics|pro imitation|rlcs/i.test(m)
      )
    ) {
      return false;
    }
    if (
      query.trim() &&
      !`${bot.name} ${bot.rawName} ${bot.description} ${bot.mechanics.join(" ")}`
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="h-full overflow-y-auto px-8 py-6">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Bot Gallery (9 cols — Inspired by Ref 2) */}
        <section className="lg:col-span-9 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-300">
                Verified Competitive Roster · Zero Stand-Still / Meme Bots
              </div>
              <h1 className="font-display text-4xl font-extrabold uppercase text-white">
                Bot Vault
              </h1>
            </div>

            <div className="relative w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Chronos, Vortex, Flip Resets..."
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0A101D] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D9FF3F]"
              />
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["all", "All Sources"],
                ["cloud", "RocketHost Cloud (0% CPU)"],
                ["local", "Installed Local Botpack"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSourceFilter(k)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  sourceFilter === k
                    ? "bg-white text-[#070A11] border-white"
                    : "bg-white/5 text-slate-300 border-white/10 hover:bg-white/10"
                }`}
              >
                {label}
              </button>
            ))}

            <span className="w-px h-5 bg-white/10 mx-1" />

            {(
              [
                ["all", "All Ranks"],
                ["easy", "Diamond"],
                ["medium", "Champion"],
                ["hard", "GC / SSL"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTierFilter(k)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  tierFilter === k
                    ? "bg-[#D9FF3F] text-[#070A11] border-[#D9FF3F]"
                    : "bg-white/5 text-slate-300 border-white/10 hover:bg-white/10"
                }`}
              >
                {label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setMechanicalOnly((v) => !v)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                mechanicalOnly
                  ? "bg-rose-500 text-white border-rose-400"
                  : "bg-white/5 text-slate-300 border-white/10 hover:bg-white/10"
              }`}
            >
              Flip Resets & Aerials
            </button>
          </div>

          {/* Bot Cards Grid */}
          {combined.length === 0 ? (
            <div className="rounded-2xl p-10 text-center glass-panel space-y-3">
              <p className="text-sm font-semibold text-white">No bots match this filter yet.</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Switch to RocketHost Cloud for instant 0%-CPU access to 28+ bots, or open Setup to
                install the local RLBot v5 Botpack.
              </p>
              <button
                type="button"
                onClick={() => setSetupModalOpen(true)}
                className="px-4 py-2 rounded-lg bg-[#D9FF3F] text-[#070A11] text-xs font-bold uppercase tracking-wider"
              >
                Open Setup Provisioner
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {combined.map((bot) => {
                const profile = DIFFICULTY_PROFILES[bot.tier];
                return (
                  <div
                    key={bot.id}
                    className="rounded-xl p-4 glass-panel glass-panel-hover flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display text-xl font-bold uppercase text-white truncate">
                            {bot.name}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            by {bot.developer}
                          </div>
                        </div>
                        <span
                          className="px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0"
                          style={{
                            color: profile.accentHex,
                            backgroundColor: `${profile.accentHex}1F`,
                          }}
                        >
                          {bot.subTier}
                        </span>
                      </div>

                      <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                        {bot.description}
                      </p>

                      <div className="flex flex-wrap gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-white/6 text-[10px] font-medium text-slate-200 flex items-center gap-1">
                          {bot.source === "cloud" ? (
                            <>
                              <Cloud className="w-3 h-3 text-sky-400" />
                              Cloud 0% CPU
                            </>
                          ) : (
                            <>
                              <Cpu className="w-3 h-3 text-violet-400" />
                              Local Binary
                            </>
                          )}
                        </span>
                        {bot.mechanics.slice(0, 2).map((mech) => (
                          <span
                            key={mech}
                            className="px-2 py-0.5 rounded bg-rose-500/15 text-[10px] font-semibold text-rose-200 border border-rose-400/20"
                          >
                            {mech}
                          </span>
                        ))}
                        {bot.hivemind && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-[10px] font-semibold text-emerald-300">
                            Hivemind
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(["1v1", "2v2", "3v3"] as const).map((m) => {
                        const cnt = m === "1v1" ? 1 : m === "2v2" ? 2 : 3;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              setMatchConfig({
                                transport: bot.source === "cloud" ? "rockethost" : "p2p",
                                difficulty: bot.tier,
                                hardSubTier: bot.subTier === "ssl" ? "ssl" : "gc",
                                customOrangeBots: Array.from({ length: cnt }, () => bot.rawName),
                                mode: m,
                              });
                              setActiveTab("pitch");
                            }}
                            className="h-8 rounded-lg bg-white/8 hover:bg-[#D9FF3F] hover:text-[#070A11] text-[11px] font-bold uppercase tracking-wider text-white transition-colors press-scale"
                          >
                            Play {m}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Vault Tier Emblem Panel (Ref 2 inspired!) */}
        <aside className="lg:col-span-3 rounded-2xl p-5 glass-panel space-y-5 text-center">
          <div className="mx-auto w-24 h-24 rounded-2xl rotate-45 bg-gradient-to-br from-[#D9FF3F]/25 via-sky-500/15 to-transparent border border-[#D9FF3F]/50 flex items-center justify-center shadow-[0_0_32px_rgba(217,255,63,0.18)] mt-2">
            <span className="-rotate-45 font-display text-4xl font-extrabold text-[#D9FF3F]">
              V5
            </span>
          </div>

          <div className="space-y-1 pt-2">
            <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
              Verified Active Bots
            </div>
            <div className="font-mono-num text-4xl font-bold text-white">
              {rocketHostBots.length + cleanLocalBots.length}
            </div>
          </div>

          <div className="text-xs text-slate-300 space-y-2 text-left pt-3 border-t border-white/10">
            <div className="flex justify-between">
              <span>Cloud Bots (0% CPU)</span>
              <span className="font-mono-num text-sky-300 font-semibold">
                {rocketHostBots.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Local Botpack Bots</span>
              <span className="font-mono-num text-violet-300 font-semibold">
                {cleanLocalBots.length}
              </span>
            </div>
            {excludedCount > 0 && (
              <div className="flex justify-between">
                <span>Filtered Meme/Broken</span>
                <span className="font-mono-num text-amber-300 font-semibold">
                  {excludedCount} hidden
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Fast-Join Ready</span>
              <span
                className={`font-semibold ${
                  provisioning?.fastJoinReady ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                {provisioning?.fastJoinReady ? "Yes" : "Setup Needed"}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSetupModalOpen(true)}
            className="w-full h-10 rounded-xl bg-white hover:bg-[#D9FF3F] text-[#070A11] font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors press-scale"
          >
            {provisioning?.localHostReady ? (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Check Botpack Updates</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Manage Local Botpack</span>
              </>
            )}
          </button>
        </aside>
      </div>
    </div>
  );
}
