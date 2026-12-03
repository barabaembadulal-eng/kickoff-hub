import { ArrowRight, Check, Crown, Shield, Shuffle, Swords, Users } from "lucide-react";
import { DIFFICULTY_PROFILES, getPresetBotsForMatch } from "../lib/catalog";
import { useHubStore } from "../store/hubStore";
import type { DifficultyTier, GameMode } from "../types/hub";

const MODE_CARDS: Array<{
  mode: GameMode;
  title: string;
  subtitle: string;
  slotText: string;
  carCount: number;
}> = [
  {
    mode: "1v1",
    title: "1v1 Duel",
    subtitle: "Solo mechanical sharpen",
    slotText: "1 Human vs 1 Bot",
    carCount: 1,
  },
  {
    mode: "2v2",
    title: "2v2 Doubles",
    subtitle: "Duo passing & rotations",
    slotText: "2 Humans vs 2 Bots",
    carCount: 2,
  },
  {
    mode: "3v3",
    title: "3v3 Standard",
    subtitle: "Full squad vs 3 Bots",
    slotText: "3 Humans vs 3 Bots",
    carCount: 3,
  },
];

function ModeWatermark({ count, active }: { count: number; active: boolean }) {
  const stroke = active ? "#D9FF3F" : "#94A3B8";
  const positions =
    count === 1
      ? [[60, 56]]
      : count === 2
        ? [
            [42, 46],
            [78, 68],
          ]
        : [
            [60, 32],
            [36, 72],
            [84, 72],
          ];
  return (
    <svg
      width="120"
      height="110"
      viewBox="0 0 120 110"
      fill="none"
      className="opacity-22 pointer-events-none"
      aria-hidden="true"
    >
      <circle cx="60" cy="56" r="44" stroke={stroke} strokeWidth="1.5" strokeDasharray="4 5" />
      {positions.map(([cx, cy], idx) => (
        <g key={idx}>
          <polygon
            points={`${cx},${cy - 14} ${cx + 12},${cy + 10} ${cx},${cy + 4} ${cx - 12},${cy + 10}`}
            fill={stroke}
            fillOpacity="0.35"
            stroke={stroke}
            strokeWidth="1.8"
          />
        </g>
      ))}
    </svg>
  );
}

function RankCrest({ tier, accent }: { tier: DifficultyTier; accent: string }) {
  return (
    <svg width="42" height="42" viewBox="0 0 42 42" fill="none" aria-hidden="true">
      <polygon
        points="21,3 38,14 33,36 21,40 9,36 4,14"
        fill={`${accent}22`}
        stroke={accent}
        strokeWidth="1.8"
      />
      {tier === "easy" && (
        <polygon points="21,11 30,21 21,31 12,21" fill={accent} fillOpacity="0.85" />
      )}
      {tier === "medium" && (
        <>
          <path d="M12 24L21 12L30 24" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M15 30L21 22L27 30" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
      {tier === "hard" && (
        <>
          <circle cx="21" cy="21" r="7" stroke={accent} strokeWidth="2.4" />
          <circle cx="21" cy="21" r="2.6" fill="#D9FF3F" />
          <path d="M21 8V12M21 30V34M8 21H12M30 21H34" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function PlayVoteView() {
  const {
    profile,
    squad,
    selectedMode,
    selectedDifficulty,
    selectedHardSubTier,
    selectedTransport,
    selectedPreferredBot,
    rocketHostBots,
    localBots,
    setMatchConfig,
    castSquadVote,
    shuffleSquadLineup,
    setActiveTab,
  } = useHubStore();

  const members = squad?.members ?? [];
  const isLeader = Boolean(squad && profile?.userId && squad.hostUserId === profile.userId);
  const selectableBots =
    selectedTransport === "rockethost"
      ? rocketHostBots.map((b) => ({ name: b.name, label: `${b.displayName || b.name} [${b.subTier.toUpperCase()}]` }))
      : localBots
          .filter((b) => !b.excludedFromDefaults)
          .map((b) => ({ name: b.name, label: `${b.name} [${b.subTier.toUpperCase()}]` }));

  const handleConfirmVote = () => {
    castSquadVote();
    setActiveTab("pitch");
  };

  return (
    <div className="h-full overflow-y-auto px-8 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-300">
              {squad ? `Live Squad Vote • ${squad.inviteCode}` : "Quick Match & Bot Selector"}
            </div>
            <h1 className="font-display text-4xl font-extrabold uppercase text-white">
              Choose Gamemode & Bot Difficulty
            </h1>
          </div>
          {squad && (
            <div className="flex items-center gap-2 text-xs text-slate-300 bg-white/5 border border-white/10 px-3.5 py-2 rounded-full">
              <Users className="w-3.5 h-3.5 text-sky-400" />
              <span className="tabular-nums">
                {members.filter((m) => m.vote).length}/{members.length} Friends Voted
              </span>
              {squad.tally.wasTieBreak && (
                <span className="text-[#D9FF3F] font-semibold">• Tie-break active</span>
              )}
            </div>
          )}
        </div>

        {/* SECTION 1: Vertical Matte-Glass Gamemode Deck (Inspired by Ref 5) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Swords className="w-3.5 h-3.5 text-sky-400" />
              Step 1 — Gamemode
            </span>
            <span className="text-xs text-slate-400">
              Select <strong className="text-white">3v3 Standard</strong> to play 3 friends vs 3 bots
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {MODE_CARDS.map((card) => {
              const isSelected = selectedMode === card.mode;
              const voters = members.filter((m) => m.vote?.mode === card.mode);
              const isLeading =
                squad &&
                squad.tally.mode === card.mode &&
                squad.tally.modeCounts[card.mode] > 0;

              return (
                <button
                  key={card.mode}
                  type="button"
                  onClick={() => setMatchConfig({ mode: card.mode })}
                  className={`relative rounded-2xl p-5 text-left min-h-[172px] flex flex-col justify-between overflow-hidden glass-panel press-scale transition-all ${
                    isSelected
                      ? "border-[#D9FF3F]/70 bg-[#142033]/92 shadow-[0_0_26px_rgba(217,255,63,0.14)]"
                      : "hover:border-white/25"
                  }`}
                >
                  {/* Sculpted Watermark Icon */}
                  <div className="absolute right-2 top-5">
                    <ModeWatermark count={card.carCount} active={isSelected} />
                  </div>

                  {/* Top Row */}
                  <div className="relative z-10 flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display text-3xl font-extrabold uppercase text-white leading-none">
                        {card.title}
                      </div>
                      <div className="text-xs text-slate-400 mt-1">{card.subtitle}</div>
                    </div>
                    {(isSelected || isLeading) && (
                      <span className="px-2 py-0.5 rounded bg-[#D9FF3F] text-[#070A11] text-[10px] font-extrabold uppercase tracking-wider shrink-0">
                        {isLeading ? "Leading" : "Selected"}
                      </span>
                    )}
                  </div>

                  {/* Bottom Metrics & Friend Vote Avatars */}
                  <div className="relative z-10 flex items-end justify-between gap-2 pt-6">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-slate-400">
                        Lineup
                      </div>
                      <div className="text-sm font-semibold text-white">{card.slotText}</div>
                    </div>

                    {voters.length > 0 && (
                      <div className="flex items-center -space-x-1.5">
                        {voters.map((v) => (
                          <span
                            key={v.userId}
                            title={`${v.displayName} voted ${card.mode}`}
                            className="w-6 h-6 rounded-full border-2 border-[#0E1624] flex items-center justify-center text-[10px] font-bold text-[#070A11]"
                            style={{ backgroundColor: v.avatarColor }}
                          >
                            {v.displayName.slice(0, 1).toUpperCase()}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* SECTION 2: 3-Card Elevated Bot Difficulty Spotlight (Inspired by Ref 4) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              Step 2 — Bot Rank / Difficulty
            </span>
            <span className="text-xs text-slate-400">
              Verified late-2026 {selectedTransport === "rockethost" ? "RocketHost Cloud" : "RLBot v5 Botpack"} roster
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            {(["easy", "medium", "hard"] as DifficultyTier[]).map((tierKey) => {
              const p = DIFFICULTY_PROFILES[tierKey];
              const isSelected = selectedDifficulty === tierKey;
              const voters = members.filter((m) => m.vote?.difficulty === tierKey);
              const botPreview = getPresetBotsForMatch(
                tierKey,
                selectedHardSubTier,
                selectedTransport,
                3,
                rocketHostBots
              );

              return (
                <div
                  key={tierKey}
                  role="button"
                  tabIndex={0}
                  onClick={() => setMatchConfig({ difficulty: tierKey })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setMatchConfig({ difficulty: tierKey });
                    }
                  }}
                  style={{
                    borderColor: isSelected ? p.accentHex : undefined,
                    boxShadow: isSelected ? `0 0 32px -6px ${p.glowRgba}` : undefined,
                  }}
                  className={`relative rounded-2xl p-5 text-left flex flex-col justify-between gap-4 glass-panel cursor-pointer transition-all press-scale ${
                    isSelected ? "-translate-y-1 bg-[#131C2E]/95" : "opacity-85 hover:opacity-100"
                  }`}
                >
                  {/* Ambient top glow wash */}
                  <div
                    className="absolute inset-x-0 top-0 h-20 pointer-events-none rounded-t-2xl"
                    style={{
                      background: `linear-gradient(180deg, ${p.accentHex}22 0%, transparent 100%)`,
                    }}
                  />

                  <div className="relative z-10 space-y-3">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <RankCrest tier={tierKey} accent={p.accentHex} />
                        <div>
                          <div className="flex items-baseline gap-2">
                            <span
                              className="font-display text-3xl font-extrabold tabular-nums"
                              style={{ color: p.accentHex }}
                            >
                              {p.rating}
                            </span>
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                              {p.label}
                            </span>
                          </div>
                          <div className="font-display text-xl font-bold uppercase text-white leading-none">
                            {p.rankLabel}
                          </div>
                        </div>
                      </div>

                      {isSelected && (
                        <span className="w-6 h-6 rounded-full bg-[#D9FF3F] text-[#070A11] flex items-center justify-center">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">{p.tagline}</p>

                    {/* Hard Tier Sub-Toggle: GC vs SSL */}
                    {tierKey === "hard" && (
                      <div
                        className="inline-flex rounded-lg p-0.5 bg-black/40 border border-white/10"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {(["gc", "ssl"] as const).map((sub) => (
                          <button
                            key={sub}
                            type="button"
                            onClick={() =>
                              setMatchConfig({ difficulty: "hard", hardSubTier: sub })
                            }
                            className={`px-3 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider transition-colors ${
                              selectedDifficulty === "hard" && selectedHardSubTier === sub
                                ? "bg-rose-500 text-white"
                                : "text-slate-400 hover:text-white"
                            }`}
                          >
                            {sub === "gc" ? "GC (Nexto)" : "SSL (Ripple / Opti)"}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Bot Pills */}
                    <div className="flex flex-wrap gap-1.5">
                      {Array.from(new Set(botPreview)).map((b) => (
                        <span
                          key={b}
                          className="px-2 py-0.5 rounded bg-white/6 border border-white/10 text-[11px] font-medium text-slate-200"
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* 6-Stat Tabular Rating Row (Ref 4 signature detail) */}
                  <div className="relative z-10 pt-3 border-t border-white/10 flex items-center justify-between">
                    <div className="grid grid-cols-6 gap-2 flex-1 text-center">
                      {(Object.entries(p.stats) as Array<[string, number]>).map(([k, val]) => (
                        <div key={k}>
                          <div className="text-[10px] font-semibold text-slate-400">{k}</div>
                          <div
                            className="font-mono-num text-sm font-bold"
                            style={{ color: val >= 90 ? "#D9FF3F" : val >= 80 ? "#38BDF8" : "#E2E8F0" }}
                          >
                            {val}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {voters.length > 0 && (
                    <div className="relative z-10 flex items-center gap-1.5 text-[11px] text-slate-300">
                      <Shield className="w-3 h-3 text-sky-400" />
                      <span>{voters.map((v) => v.displayName).join(", ")} voted</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* SECTION 3: Optional Specific Bot Picker & Party Shuffle Shortcut */}
        <div className="rounded-2xl p-4 glass-panel flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Step 3 — Specific Bot (Optional)
            </span>
            <select
              value={selectedPreferredBot}
              onChange={(e) => setMatchConfig({ preferredBot: e.target.value })}
              className="h-9 px-3 rounded-lg bg-[#090E19] border border-white/14 text-xs text-white focus:outline-none focus:border-[#D9FF3F]"
            >
              <option value="">Auto (Best Bots for Selected Rank)</option>
              {selectableBots.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>

          {isLeader && members.length > 1 && (
            <button
              type="button"
              onClick={() => shuffleSquadLineup(selectedMode)}
              className="h-9 px-4 rounded-lg bg-white/8 hover:bg-[#D9FF3F] text-white hover:text-[#070A11] text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-colors press-scale"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>
                {selectedMode === "1v1"
                  ? "Random Shuffle 1 Player"
                  : selectedMode === "2v2"
                    ? "Random Shuffle 2 Players"
                    : "All 3 Playing"}
              </span>
            </button>
          )}
        </div>

        {/* Single Centered Luminous CTA (Ref 4) */}
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={handleConfirmVote}
            className="h-12 px-9 rounded-full bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#070A11] font-extrabold text-sm uppercase tracking-wider flex items-center gap-2.5 shadow-[0_0_32px_rgba(217,255,63,0.3)] press-scale"
          >
            <span>
              {squad
                ? `Cast Vote (${selectedMode.toUpperCase()} · ${DIFFICULTY_PROFILES[selectedDifficulty].label}${
                    selectedPreferredBot ? ` · ${selectedPreferredBot}` : ""
                  }) & View Pitch`
                : `Lock ${selectedMode.toUpperCase()} · ${DIFFICULTY_PROFILES[selectedDifficulty].label}${
                    selectedPreferredBot ? ` · ${selectedPreferredBot}` : ""
                  } & Open Pitch`}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
