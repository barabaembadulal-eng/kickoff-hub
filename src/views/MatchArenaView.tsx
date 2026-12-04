import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Bot,
  Check,
  Crown,
  Dices,
  Eye,
  Lock,
  Minus,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  Users,
  Vote,
  X,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { ARENA_PRESETS, computeMatchLineup, DIFFICULTY_PROFILES } from "../lib/catalog";
import {
  formatMode,
  parseModeSizes,
  type DifficultyTier,
  type GameMode,
  type HardSubTier,
  type TeamSlot,
} from "../types/hub";

const QUICK_MODES: GameMode[] = ["1v1", "2v2", "3v3", "1v3", "1v4", "3v2"];

const RANK_PILLS: Array<{
  id: string;
  label: string;
  difficulty: DifficultyTier;
  hardSubTier: HardSubTier;
  dot: string;
}> = [
  { id: "diamond", label: "DIAMOND", difficulty: "easy", hardSubTier: "gc", dot: "#38BDF8" },
  { id: "champ", label: "CHAMP", difficulty: "medium", hardSubTier: "gc", dot: "#A855F7" },
  { id: "gc", label: "GC", difficulty: "hard", hardSubTier: "gc", dot: "#FB923C" },
  { id: "ssl", label: "SSL", difficulty: "hard", hardSubTier: "ssl", dot: "#F43F5E" },
];

export function MatchArenaView() {
  const {
    squad,
    profile,
    displayName,
    carLoadout,
    selectedMode,
    selectedDifficulty,
    selectedHardSubTier,
    selectedArena,
    selectedTransport,
    selectedPreferredBot,
    fillTeammateBots,
    customBlueBots,
    customOrangeBots,
    matchMutators,
    setMatchConfig,
    setMatchMutators,
    rocketHostServers,
    selectedRocketHostServer,
    setSelectedRocketHostServer,
    rocketHostBots,
    localBots,
    launching,
    launchMessage,
    inOfflineMatch,
    launchOfflineMatch,
    stopOfflineMatch,
    castSquadVote,
    toggleReady,
    shuffleSquadLineup,
    setSquadPlayingPlayers,
    setSquadPrivacy,
    setFriendsDrawerOpen,
    createSquad,
  } = useHubStore();

  const [mutatorsOpen, setMutatorsOpen] = useState(false);
  const [slotPicker, setSlotPicker] = useState<{ side: "blue" | "orange"; index: number } | null>(null);
  const [botQuery, setBotQuery] = useState("");

  const { blueSize, orangeSize } = parseModeSizes(selectedMode);
  const isSquad = Boolean(squad);
  const isLeader = !squad || squad.hostUserId === profile?.userId;
  const myMember = squad?.members.find((m) => m.userId === profile?.userId);

  const activeRankId =
    selectedDifficulty === "easy"
      ? "diamond"
      : selectedDifficulty === "medium"
        ? "champ"
        : selectedHardSubTier === "ssl"
          ? "ssl"
          : "gc";

  const humans = useMemo(
    () =>
      squad
        ? squad.members.map((m) => ({
            userId: m.userId,
            displayName: m.displayName,
            avatarColor: m.avatarColor,
            team: m.team,
          }))
        : [
            {
              userId: profile?.userId || "local",
              displayName,
              avatarColor: "#38BDF8",
              team: "blue" as TeamSlot,
            },
          ],
    [squad, profile, displayName]
  );

  const lineup = useMemo(
    () =>
      computeMatchLineup({
        mode: selectedMode,
        difficulty: selectedDifficulty,
        hardSubTier: selectedHardSubTier,
        transport: selectedTransport,
        humans,
        fillTeammateBots,
        customBlueBots: customBlueBots.length ? customBlueBots : undefined,
        customOrangeBots: customOrangeBots.length ? customOrangeBots : undefined,
        liveCloudBots: rocketHostBots,
        liveLocalBots: localBots,
      }),
    [
      selectedMode,
      selectedDifficulty,
      selectedHardSubTier,
      selectedTransport,
      humans,
      fillTeammateBots,
      customBlueBots,
      customOrangeBots,
      rocketHostBots,
      localBots,
    ]
  );

  const availableBots = useMemo(() => {
    const raw =
      selectedTransport === "rockethost"
        ? rocketHostBots.map((b) => ({
            name: b.name,
            displayName: b.displayName || b.name,
            subTier: b.subTier,
            mechanics: b.mechanics || [],
          }))
        : localBots
            .filter((b) => !b.excludedFromDefaults)
            .map((b) => ({
              name: b.name,
              displayName: b.name,
              subTier: b.subTier,
              mechanics: b.mechanics || [],
            }));
    const order = { ssl: 0, gc: 1, champ: 2, diamond: 3 };
    return raw.sort((a, b) => (order[a.subTier] ?? 9) - (order[b.subTier] ?? 9));
  }, [selectedTransport, rocketHostBots, localBots]);

  const filteredPickerBots = useMemo(() => {
    const q = botQuery.trim().toLowerCase();
    if (!q) return availableBots;
    return availableBots.filter(
      (b) =>
        b.displayName.toLowerCase().includes(q) ||
        b.subTier.toLowerCase().includes(q) ||
        b.mechanics.some((m) => m.toLowerCase().includes(q))
    );
  }, [availableBots, botQuery]);

  const updateTeamCounts = (nextBlue: number, nextOrange: number) => {
    setMatchConfig({ mode: formatMode(nextBlue, nextOrange) });
  };

  const assignBotToSlot = (side: "blue" | "orange", index: number, botName: string) => {
    if (side === "blue") {
      const next = [...lineup.blueBots];
      next[index] = botName;
      setMatchConfig({ customBlueBots: next });
    } else {
      const next = [...lineup.orangeBots];
      next[index] = botName;
      setMatchConfig({ customOrangeBots: next });
    }
    setSlotPicker(null);
    setBotQuery("");
  };

  const toggleMemberPlaying = (memberId: string) => {
    if (!squad || !isLeader) return;
    const currentPlaying = squad.members
      .filter((m) => m.team !== "spectator")
      .map((m) => m.userId);
    const isPlaying = currentPlaying.includes(memberId);
    const next = isPlaying
      ? currentPlaying.filter((id) => id !== memberId)
      : [...currentPlaying, memberId];
    if (next.length === 0) return;
    setSquadPlayingPlayers(next);
  };

  const activeServerObj = rocketHostServers.find((s) => s.address === selectedRocketHostServer);
  const rankBadgeLabel =
    selectedDifficulty === "easy"
      ? "DIAMOND"
      : selectedDifficulty === "medium"
        ? "CHAMP"
        : selectedHardSubTier.toUpperCase();

  return (
    <div className="h-full w-full grid grid-cols-1 lg:grid-cols-[380px_1fr] overflow-hidden">
      {/* LEFT COMMAND RAIL — Clean, Minimalist Match Builder */}
      <aside className="h-full border-r border-white/[0.07] bg-[#080B13]/80 backdrop-blur-md flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {/* 1. Custom Asymmetric Matchup Builder */}
          <section>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[10px] font-semibold tracking-[0.2em] uppercase text-slate-400">
                MATCHUP FORMAT
              </span>
              <span className="text-[11px] font-mono-num text-slate-500">
                ANY 1–4 VS 1–4
              </span>
            </div>

            {/* Huge FC27 Steppers */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                {/* Blue Stepper */}
                <div className="flex flex-col items-center">
                  <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-sky-400 mb-1.5">
                    BLUE
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!isLeader || blueSize <= 1}
                      onClick={() => updateTeamCounts(blueSize - 1, orangeSize)}
                      className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 flex items-center justify-center text-white press-scale"
                      aria-label="Decrease Blue team size"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-fc text-3xl text-white w-7 text-center tabular-nums">
                      {blueSize}
                    </span>
                    <button
                      type="button"
                      disabled={!isLeader || blueSize >= 4}
                      onClick={() => updateTeamCounts(blueSize + 1, orangeSize)}
                      className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 flex items-center justify-center text-white press-scale"
                      aria-label="Increase Blue team size"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="font-fc text-sm text-slate-500 px-1 pt-4">VS</div>

                {/* Orange Stepper */}
                <div className="flex flex-col items-center">
                  <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-orange-400 mb-1.5">
                    ORANGE BOTS
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!isLeader || orangeSize <= 1}
                      onClick={() => updateTeamCounts(blueSize, orangeSize - 1)}
                      className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 flex items-center justify-center text-white press-scale"
                      aria-label="Decrease Orange bots"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-fc text-3xl text-white w-7 text-center tabular-nums">
                      {orangeSize}
                    </span>
                    <button
                      type="button"
                      disabled={!isLeader || orangeSize >= 4}
                      onClick={() => updateTeamCounts(blueSize, orangeSize + 1)}
                      className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 flex items-center justify-center text-white press-scale"
                      aria-label="Increase Orange bots"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Quick Asymmetric & Standard Presets */}
              <div className="grid grid-cols-6 gap-1.5 mt-3.5 pt-3 border-t border-white/[0.07]">
                {QUICK_MODES.map((m) => {
                  const active = selectedMode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={!isLeader}
                      onClick={() => setMatchConfig({ mode: m })}
                      className={`py-1.5 rounded-lg text-[11px] font-fc tracking-wide transition-colors press-scale ${
                        active
                          ? "bg-[#D9FF3F] text-[#06080E]"
                          : "bg-white/[0.04] text-slate-300 hover:bg-white/[0.09] hover:text-white"
                      }`}
                    >
                      {m.toUpperCase()}
                    </button>
                  );
                })}
              </div>

              {/* Fill Empty Blue Slots toggle (only relevant when blueSize > playing humans) */}
              {blueSize > lineup.blueHumans.length && (
                <label className="mt-3 pt-2.5 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>Fill empty Blue slots with AI</span>
                  <input
                    type="checkbox"
                    checked={fillTeammateBots}
                    disabled={!isLeader}
                    onChange={(e) => setMatchConfig({ fillTeammateBots: e.target.checked })}
                    className="accent-[#D9FF3F] w-4 h-4 rounded"
                  />
                </label>
              )}
            </div>
          </section>

          {/* 2. Bot Difficulty Rank */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold tracking-[0.2em] uppercase text-slate-400">
                BOT DIFFICULTY
              </span>
              <span className="text-[11px] text-slate-500">
                {DIFFICULTY_PROFILES[selectedDifficulty].rating} OVR
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {RANK_PILLS.map((r) => {
                const active = activeRankId === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() =>
                      setMatchConfig({
                        difficulty: r.difficulty,
                        hardSubTier: r.hardSubTier,
                      })
                    }
                    className={`py-2.5 px-1.5 rounded-xl border text-[11px] font-fc tracking-wide flex flex-col items-center gap-1.5 transition-colors press-scale ${
                      active
                        ? "bg-white/[0.11] border-white/30 text-white"
                        : "bg-white/[0.025] border-white/[0.07] text-slate-400 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{
                        backgroundColor: r.dot,
                        boxShadow: active ? `0 0 10px ${r.dot}` : "none",
                      }}
                    />
                    <span>{r.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Specific Opponent Bot Selector */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold tracking-[0.2em] uppercase text-slate-400">
                OPPONENT BOT
              </span>
              <span className="text-[11px] text-slate-500">Or click any slot →</span>
            </div>
            <select
              value={selectedPreferredBot}
              onChange={(e) => setMatchConfig({ preferredBot: e.target.value })}
              className="w-full h-10 px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-medium text-white focus:outline-none focus:border-[#D9FF3F]/60"
            >
              <option value="" className="bg-[#0B0F19]">
                Auto — Best {rankBadgeLabel} Mechanical Bots
              </option>
              {availableBots.map((b) => (
                <option key={b.name} value={b.name} className="bg-[#0B0F19]">
                  {b.displayName} [{b.subTier.toUpperCase()}]
                  {b.mechanics.length ? ` — ${b.mechanics.slice(0, 2).join(", ")}` : ""}
                </option>
              ))}
            </select>
          </section>

          {/* 4. Arena, Server & Collapsible Mutators */}
          <section className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-500 mb-1.5">
                  ARENA
                </label>
                <select
                  value={selectedArena}
                  disabled={!isLeader}
                  onChange={(e) => setMatchConfig({ arena: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg bg-white/[0.04] border border-white/[0.09] text-xs text-slate-100 focus:outline-none focus:border-[#D9FF3F]/50"
                >
                  {ARENA_PRESETS.map((a) => (
                    <option key={a.upk} value={a.upk} className="bg-[#0B0F19]">
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-500 mb-1.5">
                  {selectedTransport === "rockethost" ? "CLOUD REGION" : "HOST ENGINE"}
                </label>
                {selectedTransport === "rockethost" ? (
                  <select
                    value={selectedRocketHostServer}
                    disabled={!isLeader}
                    onChange={(e) => setSelectedRocketHostServer(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-white/[0.04] border border-white/[0.09] text-xs text-slate-100 focus:outline-none focus:border-[#D9FF3F]/50"
                  >
                    {rocketHostServers.length === 0 && (
                      <option value="" className="bg-[#0B0F19]">
                        Auto Lowest Ping
                      </option>
                    )}
                    {rocketHostServers.map((srv) => (
                      <option key={srv.address} value={srv.address} className="bg-[#0B0F19]">
                        {srv.location} {srv.latencyMs ? `(${srv.latencyMs}ms)` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="h-9 px-2.5 rounded-lg bg-amber-500/10 border border-amber-400/25 flex items-center text-[11px] font-semibold text-amber-200">
                    Encrypted LAN P2P
                  </div>
                )}
              </div>
            </div>

            {/* Minimal Collapsible Mutators */}
            <button
              type="button"
              onClick={() => setMutatorsOpen((v) => !v)}
              className="w-full h-9 px-3 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.07] flex items-center justify-between text-xs text-slate-300 transition-colors press-scale"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                <span>Match Rules & Mutators</span>
              </span>
              <span className="text-[10px] font-mono-num text-slate-500">
                {matchMutators.boostAmount === "UnlimitedBoost" ? "UNL BOOST" : "STANDARD"}
              </span>
            </button>

            <AnimatePresence initial={false}>
              {mutatorsOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  className="overflow-hidden"
                >
                  <div className="p-3 rounded-xl bg-white/[0.025] border border-white/[0.07] grid grid-cols-2 gap-2 text-xs">
                    <select
                      value={matchMutators.matchLength}
                      disabled={!isLeader}
                      onChange={(e) =>
                        setMatchMutators({ matchLength: e.target.value as typeof matchMutators.matchLength })
                      }
                      className="h-8 px-2 rounded-lg bg-[#0B0F19] border border-white/10 text-slate-200"
                    >
                      <option value="FiveMinutes">5 Min Timer</option>
                      <option value="TenMinutes">10 Min Timer</option>
                      <option value="TwentyMinutes">20 Min Timer</option>
                      <option value="Unlimited">Unlimited Time</option>
                    </select>
                    <select
                      value={matchMutators.boostAmount}
                      disabled={!isLeader}
                      onChange={(e) =>
                        setMatchMutators({ boostAmount: e.target.value as typeof matchMutators.boostAmount })
                      }
                      className="h-8 px-2 rounded-lg bg-[#0B0F19] border border-white/10 text-slate-200"
                    >
                      <option value="NormalBoost">Standard Boost</option>
                      <option value="UnlimitedBoost">Unlimited Boost</option>
                      <option value="RapidRecharge">Rapid Recharge</option>
                      <option value="SlowRecharge">Slow Recharge</option>
                    </select>
                    <select
                      value={matchMutators.gameSpeed}
                      disabled={!isLeader}
                      onChange={(e) =>
                        setMatchMutators({ gameSpeed: e.target.value as typeof matchMutators.gameSpeed })
                      }
                      className="h-8 px-2 rounded-lg bg-[#0B0F19] border border-white/10 text-slate-200"
                    >
                      <option value="Default">Default Speed</option>
                      <option value="SloMo">Slo-Mo Drill</option>
                      <option value="TimeWarp">Time Warp</option>
                    </select>
                    <select
                      value={matchMutators.maxScore}
                      disabled={!isLeader}
                      onChange={(e) =>
                        setMatchMutators({ maxScore: e.target.value as typeof matchMutators.maxScore })
                      }
                      className="h-8 px-2 rounded-lg bg-[#0B0F19] border border-white/10 text-slate-200"
                    >
                      <option value="Unlimited">No Goal Cap</option>
                      <option value="ThreeGoals">First to 3</option>
                      <option value="FiveGoals">First to 5</option>
                      <option value="TenGoals">First to 10</option>
                    </select>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>

        {/* Sticky Primary Action Footer */}
        <div className="p-5 border-t border-white/[0.08] bg-[#060911]/95 space-y-2.5 shrink-0">
          {isSquad && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={castSquadVote}
                className="h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-xs font-semibold text-white flex items-center justify-center gap-1.5 press-scale"
              >
                <Vote className="w-3.5 h-3.5 text-[#D9FF3F]" />
                <span>Vote {selectedMode.toUpperCase()}</span>
              </button>
              <button
                type="button"
                onClick={toggleReady}
                className={`h-9 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 press-scale ${
                  myMember?.ready
                    ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
                    : "bg-white/[0.06] hover:bg-white/[0.11] border-white/[0.1] text-slate-200"
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>{myMember?.ready ? "Ready" : "Mark Ready"}</span>
              </button>
            </div>
          )}

          {inOfflineMatch ? (
            <button
              type="button"
              onClick={stopOfflineMatch}
              className="w-full h-13 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-fc text-base tracking-wide flex items-center justify-center gap-2 shadow-lg press-scale"
            >
              <X className="w-5 h-5" />
              <span>END PRIVATE MATCH</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={launching || (isSquad && !isLeader)}
              onClick={launchOfflineMatch}
              className="w-full h-13 rounded-xl bg-[#D9FF3F] hover:bg-[#e5ff70] disabled:opacity-45 text-[#06080E] font-fc text-base tracking-wide flex items-center justify-center gap-2.5 shadow-[0_12px_32px_-8px_rgba(217,255,63,0.55)] press-scale"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                {launching
                  ? "LAUNCHING..."
                  : isSquad && !isLeader
                    ? "WAITING FOR LEADER"
                    : `PLAY ${selectedMode.toUpperCase()} · ${rankBadgeLabel}`}
              </span>
            </button>
          )}

          <div className="flex items-center justify-between text-[10px] text-slate-500 font-medium px-0.5">
            <span className="flex items-center gap-1 text-emerald-400/90">
              <Lock className="w-3 h-3" />
              <span>
                {launching && launchMessage
                  ? launchMessage
                  : "12-char Password Locked · Zero EAC"}
              </span>
            </span>
            {activeServerObj?.latencyMs && selectedTransport === "rockethost" && (
              <span className="font-mono-num text-slate-400">{activeServerObj.latencyMs}ms</span>
            )}
          </div>
        </div>
      </aside>

      {/* RIGHT MAIN STAGE — Minimalist FC 27 Tactical Pitch & Party Lineup */}
      <section className="h-full flex flex-col overflow-hidden relative">
        {/* Top Stage Header */}
        <div className="px-7 pt-5 pb-3 flex items-center justify-between gap-4 shrink-0">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="font-fc text-3xl sm:text-4xl text-white tracking-[-0.03em]">
                {selectedMode.toUpperCase()} ARENA
              </h1>
              <span className="px-2.5 py-1 rounded-md text-[11px] font-fc tracking-wider bg-white/[0.06] border border-white/[0.1] text-[#D9FF3F]">
                {rankBadgeLabel}
              </span>
              {selectedPreferredBot && (
                <span className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-orange-500/15 border border-orange-400/30 text-orange-200">
                  vs {selectedPreferredBot}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">{lineup.summaryLabel}</p>
          </div>

          {/* Squad Privacy & Invite Controls */}
          <div className="flex items-center gap-2">
            {squad ? (
              <>
                <button
                  type="button"
                  disabled={!isLeader}
                  onClick={() =>
                    setSquadPrivacy(
                      squad.privacy === "invite_only" ? "friends_only" : "invite_only"
                    )
                  }
                  className="h-9 px-3 rounded-lg bg-emerald-500/10 border border-emerald-400/30 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 press-scale"
                  title="Only invited players can join this private squad"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{squad.privacy === "friends_only" ? "Friends-Only" : "Invite-Only"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFriendsDrawerOpen(true)}
                  className="h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-white flex items-center gap-1.5 press-scale"
                >
                  <UserPlus className="w-3.5 h-3.5 text-[#D9FF3F]" />
                  <span>Invite ({squad.members.length}/6)</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  createSquad();
                  setFriendsDrawerOpen(true);
                }}
                className="h-9 px-3.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.1] text-xs font-semibold text-white flex items-center gap-2 press-scale"
              >
                <Users className="w-3.5 h-3.5 text-[#D9FF3F]" />
                <span>Create Private Squad</span>
              </button>
            )}
          </div>
        </div>

        {/* Centerpiece: Clean Tactical Pitch */}
        <div className="flex-1 min-h-0 px-7 py-2 flex flex-col justify-center">
          <div className="relative w-full h-full max-h-[500px] rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#0A1320]/90 via-[#080E18]/95 to-[#150E10]/90 overflow-hidden shadow-2xl flex items-center">
            {/* Minimal geometric pitch markings */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none opacity-20"
              viewBox="0 0 1000 500"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <rect x="28" y="28" width="944" height="444" rx="18" fill="none" stroke="white" strokeWidth="1.5" />
              <line x1="500" y1="28" x2="500" y2="472" stroke="white" strokeWidth="1.5" />
              <circle cx="500" cy="250" r="76" fill="none" stroke="white" strokeWidth="1.5" />
              <circle cx="500" cy="250" r="6" fill="#D9FF3F" />
              <rect x="28" y="145" width="90" height="210" fill="none" stroke="#38BDF8" strokeWidth="1.5" />
              <rect x="882" y="145" width="90" height="210" fill="none" stroke="#FB923C" strokeWidth="1.5" />
            </svg>

            <div className="relative z-10 w-full h-full grid grid-cols-[1fr_auto_1fr] items-center px-6 sm:px-10 py-6 gap-4">
              {/* BLUE TEAM COLUMN (1 to 4 dynamic slots) */}
              <div className="flex flex-col justify-center gap-2.5 max-w-[300px] w-full mx-auto">
                <div className="flex items-center justify-between px-1 mb-0.5">
                  <span className="font-fc text-xs tracking-wider text-sky-400">
                    BLUE · {lineup.blueHumans.length + lineup.blueBots.length}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {lineup.blueHumans.length} Human{lineup.blueHumans.length !== 1 ? "s" : ""}
                  </span>
                </div>

                <AnimatePresence mode="popLayout">
                  {lineup.blueHumans.map((h) => {
                    const isMe = h.userId === (profile?.userId || "local");
                    const isSquadLeader = squad?.hostUserId === h.userId;
                    return (
                      <motion.div
                        key={`bh-${h.userId}`}
                        layout
                        initial={{ opacity: 0, x: -12, scale: 0.96 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, x: -12, scale: 0.96 }}
                        transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                        className="px-4 py-3 rounded-2xl bg-[#0D1A2B]/90 border border-sky-400/30 flex items-center justify-between gap-3 shadow-lg"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-9 h-9 rounded-xl flex items-center justify-center font-fc text-sm text-[#06080E] shrink-0"
                            style={{ backgroundColor: h.avatarColor || "#38BDF8" }}
                          >
                            {h.displayName.slice(0, 2).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold text-white truncate">
                                {h.displayName}
                              </span>
                              {isSquadLeader && <Crown className="w-3.5 h-3.5 text-[#D9FF3F] shrink-0" />}
                            </div>
                            {isMe && carLoadout.titleText ? (
                              <div
                                className="text-[9px] font-bold tracking-[0.14em] uppercase truncate mt-0.5"
                                style={{
                                  color: carLoadout.titleColor,
                                  textShadow: `0 0 8px ${carLoadout.titleGlow}`,
                                }}
                              >
                                {carLoadout.titleText}
                              </div>
                            ) : (
                              <div className="text-[10px] text-sky-300/80 uppercase tracking-wider">
                                PLAYER
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="text-[10px] font-mono-num px-2 py-0.5 rounded bg-sky-500/15 text-sky-300">
                          YOU
                        </span>
                      </motion.div>
                    );
                  })}

                  {lineup.blueBots.map((botName, idx) => (
                    <motion.button
                      key={`bb-${idx}`}
                      layout
                      type="button"
                      disabled={!isLeader}
                      onClick={() => setSlotPicker({ side: "blue", index: idx })}
                      initial={{ opacity: 0, x: -12, scale: 0.96 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -12, scale: 0.96 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="px-4 py-3 rounded-2xl bg-[#0C1422]/80 hover:bg-[#101C30] border border-sky-400/20 hover:border-sky-300/45 flex items-center justify-between gap-3 text-left press-scale"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
                          <Bot className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{botName}</div>
                          <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                            BLUE AI · CLICK TO SWAP
                          </div>
                        </div>
                      </div>
                    </motion.button>
                  ))}
                </AnimatePresence>
              </div>

              {/* CENTER VS BADGE */}
              <div className="flex flex-col items-center justify-center">
                <div className="w-14 h-14 rounded-2xl bg-[#070A12]/95 border border-white/15 flex items-center justify-center shadow-2xl">
                  <span className="font-fc text-lg text-[#D9FF3F]">VS</span>
                </div>
              </div>

              {/* ORANGE BOTS COLUMN (1 to 4 dynamic slots) */}
              <div className="flex flex-col justify-center gap-2.5 max-w-[300px] w-full mx-auto">
                <div className="flex items-center justify-between px-1 mb-0.5">
                  <span className="font-fc text-xs tracking-wider text-orange-400">
                    ORANGE · {lineup.orangeBots.length + lineup.orangeHumans.length}
                  </span>
                  <span className="text-[10px] text-slate-500">Click slot to pick bot</span>
                </div>

                <AnimatePresence mode="popLayout">
                  {lineup.orangeBots.map((botName, idx) => {
                    const meta = availableBots.find((b) => b.name === botName);
                    return (
                      <motion.button
                        key={`ob-${idx}`}
                        layout
                        type="button"
                        disabled={!isLeader}
                        onClick={() => setSlotPicker({ side: "orange", index: idx })}
                        initial={{ opacity: 0, x: 12, scale: 0.96 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, x: 12, scale: 0.96 }}
                        transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                        className="px-4 py-3 rounded-2xl bg-[#1E1310]/85 hover:bg-[#281813] border border-orange-400/25 hover:border-orange-300/55 flex items-center justify-between gap-3 text-left shadow-lg press-scale"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-9 h-9 rounded-xl bg-orange-500/15 border border-orange-400/30 flex items-center justify-center text-orange-300 shrink-0">
                            <Bot className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">{botName}</div>
                            <div className="text-[10px] text-orange-300/80 truncate">
                              {meta?.mechanics.slice(0, 2).join(" · ") || `${rankBadgeLabel} Mechanical Bot`}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-fc px-2 py-0.5 rounded bg-orange-500/15 text-orange-200 shrink-0">
                          {(meta?.subTier || rankBadgeLabel).toUpperCase()}
                        </span>
                      </motion.button>
                    );
                  })}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Party Lineup & Random Shuffle Strip */}
        <div className="px-7 pb-5 pt-2 shrink-0">
          {squad ? (
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-[10px] font-fc tracking-wider text-slate-400 mr-1">
                  PARTY LINEUP ({lineup.blueHumans.length}/{squad.members.length} PLAYING)
                </span>
                {squad.members.map((m) => {
                  const playing = m.team !== "spectator";
                  return (
                    <button
                      key={m.userId}
                      type="button"
                      disabled={!isLeader}
                      onClick={() => toggleMemberPlaying(m.userId)}
                      className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors press-scale ${
                        playing
                          ? "bg-sky-500/15 border-sky-400/35 text-white"
                          : "bg-white/[0.03] border-white/[0.08] text-slate-400"
                      }`}
                      title={
                        isLeader
                          ? `Click to toggle ${m.displayName} between Playing and Spectating`
                          : undefined
                      }
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: playing ? "#38BDF8" : "#64748B" }}
                      />
                      <span>{m.displayName}</span>
                      <span className="text-[9px] font-fc uppercase opacity-75">
                        {playing ? "PLAY" : "SPEC"}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                {lineup.spectators.length > 0 && (
                  <span className="text-[11px] text-slate-400 flex items-center gap-1 mr-1">
                    <Eye className="w-3.5 h-3.5" />
                    <span>{lineup.spectators.length} Auto-Spec</span>
                  </span>
                )}
                {isLeader && (
                  <button
                    type="button"
                    onClick={() => shuffleSquadLineup(selectedMode)}
                    className="h-8 px-3.5 rounded-lg bg-[#D9FF3F]/15 hover:bg-[#D9FF3F]/25 border border-[#D9FF3F]/40 text-[#D9FF3F] text-xs font-fc tracking-wide flex items-center gap-1.5 press-scale"
                  >
                    <Dices className="w-3.5 h-3.5" />
                    <span>
                      SHUFFLE {Math.min(blueSize, squad.members.length)} OF {squad.members.length}
                    </span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-white/[0.02] border border-white/[0.06] px-4 py-2.5 flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-[#D9FF3F]" />
                <span>
                  Solo ready — or create a <strong className="text-slate-200">Private Invite-Only Squad</strong> to shuffle 1–4 friends into any matchup.
                </span>
              </span>
              <span className="font-mono-num text-[11px] text-slate-500 hidden sm:inline">
                Click any bot card to customize
              </span>
            </div>
          )}
        </div>

        {/* Inline Slide-Over Bot Picker Popover (when clicking any pitch slot) */}
        <AnimatePresence>
          {slotPicker && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="absolute inset-0 z-30 bg-black/60 backdrop-blur-xs flex items-center justify-end p-4"
              onClick={() => setSlotPicker(null)}
            >
              <motion.div
                initial={{ x: 24, opacity: 0, scale: 0.98 }}
                animate={{ x: 0, opacity: 1, scale: 1 }}
                exit={{ x: 24, opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm h-full max-h-[540px] rounded-2xl bg-[#0B101B] border border-white/15 shadow-2xl flex flex-col overflow-hidden"
              >
                <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
                  <div>
                    <div className="font-fc text-sm text-white">
                      PICK {slotPicker.side.toUpperCase()} BOT #{slotPicker.index + 1}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Live verified {selectedTransport === "rockethost" ? "Cloud" : "Local"} roster
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSlotPicker(null)}
                    className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-300"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-3 border-b border-white/[0.07]">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={botQuery}
                      onChange={(e) => setBotQuery(e.target.value)}
                      placeholder="Search Chronos, Vortex, SSL, Flip Reset..."
                      className="w-full h-9 pl-8 pr-3 rounded-lg bg-white/[0.05] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D9FF3F]/50"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                  {filteredPickerBots.map((b) => (
                    <button
                      key={b.name}
                      type="button"
                      onClick={() => assignBotToSlot(slotPicker.side, slotPicker.index, b.name)}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center justify-between gap-2 text-left transition-colors press-scale"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {b.displayName}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {b.mechanics.join(" · ") || "Soccar Verified"}
                        </div>
                      </div>
                      <span className="text-[10px] font-fc px-2 py-0.5 rounded bg-white/[0.07] text-[#D9FF3F] shrink-0">
                        {b.subTier.toUpperCase()}
                      </span>
                    </button>
                  ))}
                  {filteredPickerBots.length === 0 && (
                    <div className="py-10 text-center text-xs text-slate-500">
                      No matching bots found.
                    </div>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </div>
  );
}
