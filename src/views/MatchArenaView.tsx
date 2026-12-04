import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  Cloud,
  Crown,
  Dices,
  Download,
  Lock,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Users,
  Vote,
  X,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { ARENA_PRESETS, computeMatchLineup } from "../lib/catalog";
import {
  formatMode,
  parseModeSizes,
  type DifficultyTier,
  type GameMode,
  type HardSubTier,
  type TeamSlot,
} from "../types/hub";

const QUICK_MODES: GameMode[] = ["1v1", "2v2", "3v3", "1v3", "1v4", "3v2"];

const RANKS: Array<{
  id: "diamond" | "champ" | "gc" | "ssl";
  ovr: number;
  short: string;
  label: string;
  difficulty: DifficultyTier;
  hardSubTier: HardSubTier;
  summary: string;
  stats: { MEC: number; FLK: number; AER: number; DEF: number; SPD: number; TMW: number };
}> = [
  {
    id: "diamond",
    ovr: 78,
    short: "DIA",
    label: "Diamond",
    difficulty: "easy",
    hardSubTier: "gc",
    summary: "Human-like misreads & steady ground pressure for Diamond drills.",
    stats: { MEC: 74, FLK: 76, AER: 69, DEF: 78, SPD: 79, TMW: 75 },
  },
  {
    id: "champ",
    ovr: 86,
    short: "CHP",
    label: "Champion",
    difficulty: "medium",
    hardSubTier: "gc",
    summary: "Crisp flicks, disciplined saves, and quick challenges.",
    stats: { MEC: 84, FLK: 89, AER: 81, DEF: 86, SPD: 87, TMW: 85 },
  },
  {
    id: "gc",
    ovr: 94,
    short: "GC",
    label: "Grand Champ",
    difficulty: "hard",
    hardSubTier: "gc",
    summary: "Fast aerials, strong 50/50s, and consistent teamplay.",
    stats: { MEC: 92, FLK: 94, AER: 91, DEF: 92, SPD: 94, TMW: 91 },
  },
  {
    id: "ssl",
    ovr: 96,
    short: "SSL",
    label: "SSL",
    difficulty: "hard",
    hardSubTier: "ssl",
    summary: "Flip resets, air dribbles, and relentless pro-pace recoveries.",
    stats: { MEC: 96, FLK: 97, AER: 96, DEF: 95, SPD: 98, TMW: 94 },
  },
];

type SourceFilter = "all" | "rockethost" | "p2p";
type RankFilter = "all" | "ssl" | "gc" | "champ" | "diamond";

interface UnifiedBotCard {
  key: string;
  name: string;
  displayName: string;
  developer: string;
  description: string;
  subTier: "diamond" | "champ" | "gc" | "ssl";
  mechanics: string[];
  source: "rockethost" | "p2p";
}

export function MatchArenaView() {
  const {
    squad,
    profile,
    displayName,
    carLoadout,
    daemonConnected,
    selectedMode,
    selectedDifficulty,
    selectedHardSubTier,
    selectedArena,
    selectedTransport,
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
    loadingCloud,
    refreshCloudServers,
    refreshStatus,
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
    setSetupModalOpen,
    createSquad,
  } = useHubStore();

  const [mutatorsOpen, setMutatorsOpen] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("p2p");
  const [rankFilter, setRankFilter] = useState<RankFilter>("all");
  const [botQuery, setBotQuery] = useState("");
  const [targetSlot, setTargetSlot] = useState<{ side: "blue" | "orange"; index: number } | "all_orange">("all_orange");

  const { blueSize, orangeSize } = parseModeSizes(selectedMode);
  const isSquad = Boolean(squad);
  const isLeader = !squad || squad.hostUserId === profile?.userId;
  const myMember = squad?.members.find((m) => m.userId === profile?.userId);

  const activeRank =
    RANKS.find((r) =>
      selectedDifficulty === "easy"
        ? r.id === "diamond"
        : selectedDifficulty === "medium"
          ? r.id === "champ"
          : selectedHardSubTier === "ssl"
            ? r.id === "ssl"
            : r.id === "gc"
    ) || RANKS[3];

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
              avatarColor: "#3B82F6",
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

  const cloudCards = useMemo<UnifiedBotCard[]>(
    () =>
      rocketHostBots.map((b) => ({
        key: `cloud:${b.name}`,
        name: b.name,
        displayName: b.displayName || b.name,
        developer: b.developer || "RLBot Community",
        description: b.description || "Verified cloud-hosted RLBot agent (0% local CPU).",
        subTier: b.subTier,
        mechanics: b.mechanics || [],
        source: "rockethost",
      })),
    [rocketHostBots]
  );

  const localCards = useMemo<UnifiedBotCard[]>(
    () =>
      localBots
        .filter((b) => !b.excludedFromDefaults)
        .map((b) => ({
          key: `local:${b.id}`,
          name: b.name,
          displayName: b.name,
          developer: b.developer || "RLBot Community",
          description: b.description || "Installed local RLBot v5 botpack agent.",
          subTier: b.subTier,
          mechanics: b.mechanics || [],
          source: "p2p",
        })),
    [localBots]
  );

  const totalBotCount = cloudCards.length + localCards.length;

  const filteredBots = useMemo(() => {
    const pool =
      sourceFilter === "rockethost"
        ? cloudCards
        : sourceFilter === "p2p"
          ? localCards
          : [...cloudCards, ...localCards];
    const order = { ssl: 0, gc: 1, champ: 2, diamond: 3 };
    const q = botQuery.trim().toLowerCase();
    return pool
      .filter((b) => {
        if (rankFilter !== "all" && b.subTier !== rankFilter) return false;
        if (!q) return true;
        return (
          b.displayName.toLowerCase().includes(q) ||
          b.name.toLowerCase().includes(q) ||
          b.developer.toLowerCase().includes(q) ||
          b.description.toLowerCase().includes(q) ||
          b.subTier.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rd = (order[a.subTier] ?? 9) - (order[b.subTier] ?? 9);
        return rd !== 0 ? rd : a.displayName.localeCompare(b.displayName);
      });
  }, [cloudCards, localCards, sourceFilter, rankFilter, botQuery]);

  const updateTeamCounts = (nextBlue: number, nextOrange: number) => {
    setTargetSlot("all_orange");
    setMatchConfig({ mode: formatMode(nextBlue, nextOrange) });
  };

  const assignBot = (bot: UnifiedBotCard) => {
    // Automatically align transport with the chosen bot's source so there's never a mismatch
    const transportPatch = bot.source !== selectedTransport ? { transport: bot.source } : {};

    if (targetSlot === "all_orange") {
      setMatchConfig({
        ...transportPatch,
        preferredBot: bot.name,
        customOrangeBots: Array.from({ length: orangeSize }, () => bot.name),
      });
      return;
    }
    if (!isLeader) return;
    if (targetSlot.side === "blue") {
      const next = [...lineup.blueBots];
      if (targetSlot.index < next.length) {
        next[targetSlot.index] = bot.name;
        setMatchConfig({ ...transportPatch, customBlueBots: next });
      }
    } else {
      const next = [...lineup.orangeBots];
      if (targetSlot.index < next.length) {
        next[targetSlot.index] = bot.name;
        setMatchConfig({ ...transportPatch, customOrangeBots: next });
      }
    }
  };

  const toggleMemberPlaying = (memberId: string) => {
    if (!squad || !isLeader) return;
    const currentPlaying = squad.members.filter((m) => m.team !== "spectator").map((m) => m.userId);
    const isPlaying = currentPlaying.includes(memberId);
    const next = isPlaying
      ? currentPlaying.filter((id) => id !== memberId)
      : [...currentPlaying, memberId];
    if (next.length === 0) return;
    setSquadPlayingPlayers(next);
  };

  const activeServer = rocketHostServers.find((s) => s.address === selectedRocketHostServer);

  return (
    <div className="h-full w-full grid grid-cols-1 lg:grid-cols-[344px_1fr] overflow-hidden bg-[#090A0D]">
      {/* LEFT CONTROL RAIL */}
      <aside className="h-full border-r border-[#1E222E] bg-[#0E1015] flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto divide-y divide-[#1A1E29]">
          {/* 1. Custom 1-4 vs 1-4 Teams */}
          <div className="p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7D8599]">
                Match Format
              </span>
              <span className="font-mono-num text-[11px] text-[#586073]">1–4 vs 1–4</span>
            </div>

            <div className="grid grid-cols-[1fr_24px_1fr] items-center gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-400 mb-1.5">
                  Blue
                </div>
                <div className="flex items-center justify-between bg-[#151821] border border-[#242937] rounded px-1.5 py-1">
                  <button
                    type="button"
                    disabled={!isLeader || blueSize <= 1}
                    onClick={() => updateTeamCounts(blueSize - 1, orangeSize)}
                    className="w-7 h-7 rounded hover:bg-[#222736] disabled:opacity-30 flex items-center justify-center text-white press-scale"
                    aria-label="Decrease Blue"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-fc text-2xl text-white tabular-nums">{blueSize}</span>
                  <button
                    type="button"
                    disabled={!isLeader || blueSize >= 4}
                    onClick={() => updateTeamCounts(blueSize + 1, orangeSize)}
                    className="w-7 h-7 rounded hover:bg-[#222736] disabled:opacity-30 flex items-center justify-center text-white press-scale"
                    aria-label="Increase Blue"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="text-center font-fc text-xs text-[#586073] pt-5">VS</div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-orange-400 mb-1.5">
                  Orange Bots
                </div>
                <div className="flex items-center justify-between bg-[#151821] border border-[#242937] rounded px-1.5 py-1">
                  <button
                    type="button"
                    disabled={!isLeader || orangeSize <= 1}
                    onClick={() => updateTeamCounts(blueSize, orangeSize - 1)}
                    className="w-7 h-7 rounded hover:bg-[#222736] disabled:opacity-30 flex items-center justify-center text-white press-scale"
                    aria-label="Decrease Orange"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-fc text-2xl text-white tabular-nums">{orangeSize}</span>
                  <button
                    type="button"
                    disabled={!isLeader || orangeSize >= 4}
                    onClick={() => updateTeamCounts(blueSize, orangeSize + 1)}
                    className="w-7 h-7 rounded hover:bg-[#222736] disabled:opacity-30 flex items-center justify-center text-white press-scale"
                    aria-label="Increase Orange"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-6 gap-1">
              {QUICK_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={!isLeader}
                  onClick={() => {
                    setTargetSlot("all_orange");
                    setMatchConfig({ mode: m });
                  }}
                  className={`h-8 rounded text-[11px] font-fc tracking-wide transition-colors press-scale ${
                    selectedMode === m
                      ? "bg-[#D9FF3F] text-[#090A0D]"
                      : "bg-[#151821] text-[#9AA3B5] hover:bg-[#1E222E] hover:text-white"
                  }`}
                >
                  {m.toUpperCase()}
                </button>
              ))}
            </div>

            {blueSize > lineup.blueHumans.length && (
              <label className="flex items-center justify-between text-xs text-[#9AA3B5] cursor-pointer pt-0.5">
                <span>Fill open Blue slots with AI</span>
                <input
                  type="checkbox"
                  checked={fillTeammateBots}
                  disabled={!isLeader}
                  onChange={(e) => setMatchConfig({ fillTeammateBots: e.target.checked })}
                  className="accent-[#D9FF3F] w-4 h-4"
                />
              </label>
            )}
          </div>

          {/* 2. Bot Rank + Clean OVR & 6-Stat FC Telemetry */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7D8599]">
                Bot Rank & Rating
              </span>
              <span className="font-fc text-sm text-[#D9FF3F] tabular-nums">
                {activeRank.ovr} OVR
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {RANKS.map((r) => {
                const active = activeRank.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setMatchConfig({ difficulty: r.difficulty, hardSubTier: r.hardSubTier });
                      setRankFilter(r.id);
                    }}
                    className={`py-2 rounded border transition-colors press-scale flex flex-col items-center ${
                      active
                        ? "bg-white text-[#090A0D] border-white"
                        : "bg-[#151821] border-[#242937] text-[#9AA3B5] hover:text-white hover:bg-[#1C202C]"
                    }`}
                  >
                    <span className="font-fc text-xs">{r.short}</span>
                    <span className={`font-mono-num text-[10px] ${active ? "text-[#090A0D]/70" : "text-[#6D7588]"}`}>
                      {r.ovr}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Clean Monochrome 6-Stat FC Attribute Bar */}
            <div className="rounded bg-[#13161F] border border-[#212533] p-3 space-y-2.5">
              <div className="grid grid-cols-6 gap-1 text-center">
                {(Object.entries(activeRank.stats) as Array<[string, number]>).map(([k, val]) => (
                  <div key={k}>
                    <div className="text-[9px] font-semibold uppercase tracking-wider text-[#6D7588]">
                      {k}
                    </div>
                    <div className="font-mono-num text-xs font-semibold text-white mt-0.5">
                      {val}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[#8B94A7] leading-snug border-t border-[#1E222E] pt-2">
                {activeRank.summary}
              </p>
            </div>
          </div>

          {/* 3. Server, Arena & Mutators */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7D8599]">
                Host Engine & Arena
              </span>
              <span
                className={`text-[10px] font-semibold uppercase tracking-wider ${
                  selectedTransport === "p2p" ? "text-emerald-400" : "text-amber-400"
                }`}
              >
                {selectedTransport === "p2p" ? "100% Locked" : "Public List"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded bg-[#151821] border border-[#222633]">
              <button
                type="button"
                disabled={!isLeader}
                onClick={() => {
                  setMatchConfig({ transport: "p2p" });
                  setSourceFilter("p2p");
                }}
                className={`h-8 rounded text-xs font-semibold transition-colors press-scale flex items-center justify-center gap-1.5 ${
                  selectedTransport === "p2p"
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                    : "text-[#7D8599] hover:text-white"
                }`}
              >
                <Lock className="w-3 h-3" />
                <span>Private ({localCards.length})</span>
              </button>
              <button
                type="button"
                disabled={!isLeader}
                onClick={() => {
                  setMatchConfig({ transport: "rockethost" });
                  setSourceFilter("rockethost");
                }}
                className={`h-8 rounded text-xs font-semibold transition-colors press-scale flex items-center justify-center gap-1.5 ${
                  selectedTransport === "rockethost"
                    ? "bg-amber-500/15 text-amber-200 border border-amber-500/40"
                    : "text-[#7D8599] hover:text-white"
                }`}
              >
                <Cloud className="w-3 h-3" />
                <span>Cloud ({cloudCards.length})</span>
              </button>
            </div>

            {selectedTransport === "rockethost" ? (
              <div className="rounded bg-amber-500/10 border border-amber-500/30 px-2.5 py-2 text-[11px] text-amber-200/90 leading-snug">
                <span className="font-semibold text-amber-300">Public BakkesMod Server:</span> RocketHost lists every match on RLLobby so strangers can join. Switch to{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMatchConfig({ transport: "p2p" });
                    setSourceFilter("p2p");
                  }}
                  className="underline font-semibold text-white hover:text-[#D9FF3F]"
                >
                  Private
                </button>{" "}
                for 100% locked matches.
              </div>
            ) : (
              <div className="rounded bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-2 text-[11px] text-emerald-200/90 leading-snug">
                Hosted on your PC via encrypted tunnel. Hidden from BakkesMod &amp; RLLobby — only invited squad friends can join.
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <select
                value={selectedArena}
                disabled={!isLeader}
                onChange={(e) => setMatchConfig({ arena: e.target.value })}
                className="h-9 px-2.5 rounded bg-[#151821] border border-[#242937] text-xs text-white focus:outline-none focus:border-[#D9FF3F]"
              >
                {ARENA_PRESETS.map((a) => (
                  <option key={a.upk} value={a.upk} className="bg-[#0E1015]">
                    {a.name}
                  </option>
                ))}
              </select>

              {selectedTransport === "rockethost" ? (
                <select
                  value={selectedRocketHostServer}
                  disabled={!isLeader}
                  onChange={(e) => setSelectedRocketHostServer(e.target.value)}
                  className="h-9 px-2.5 rounded bg-[#151821] border border-[#242937] text-xs text-white focus:outline-none focus:border-[#D9FF3F]"
                >
                  {rocketHostServers.length === 0 && (
                    <option value="" className="bg-[#0E1015]">
                      Auto Region
                    </option>
                  )}
                  {rocketHostServers.map((srv) => (
                    <option key={srv.address} value={srv.address} className="bg-[#0E1015]">
                      {srv.location} {srv.latencyMs ? `${srv.latencyMs}ms` : ""}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="h-9 px-2.5 rounded bg-[#151821] border border-[#242937] flex items-center text-xs text-emerald-300 font-medium">
                  Encrypted P2P
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMutatorsOpen((v) => !v)}
              className="w-full h-8 px-2.5 rounded bg-[#151821] hover:bg-[#1C202C] border border-[#242937] flex items-center justify-between text-xs text-[#9AA3B5] hover:text-white transition-colors"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Mutators</span>
              </span>
              <span className="font-mono-num text-[10px]">
                {matchMutators.boostAmount === "UnlimitedBoost" ? "UNL BOOST" : "DEFAULT"}
              </span>
            </button>

            <AnimatePresence initial={false}>
              {mutatorsOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                  className="overflow-hidden"
                >
                  <div className="grid grid-cols-2 gap-1.5 pt-1 text-xs">
                    <select
                      value={matchMutators.matchLength}
                      disabled={!isLeader}
                      onChange={(e) =>
                        setMatchMutators({ matchLength: e.target.value as typeof matchMutators.matchLength })
                      }
                      className="h-8 px-2 rounded bg-[#151821] border border-[#242937] text-white"
                    >
                      <option value="FiveMinutes">5 Min</option>
                      <option value="TenMinutes">10 Min</option>
                      <option value="TwentyMinutes">20 Min</option>
                      <option value="Unlimited">Unlimited</option>
                    </select>
                    <select
                      value={matchMutators.boostAmount}
                      disabled={!isLeader}
                      onChange={(e) =>
                        setMatchMutators({ boostAmount: e.target.value as typeof matchMutators.boostAmount })
                      }
                      className="h-8 px-2 rounded bg-[#151821] border border-[#242937] text-white"
                    >
                      <option value="NormalBoost">Normal Boost</option>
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
                      className="h-8 px-2 rounded bg-[#151821] border border-[#242937] text-white"
                    >
                      <option value="Default">Default Speed</option>
                      <option value="SloMo">Slo-Mo</option>
                      <option value="TimeWarp">Time Warp</option>
                    </select>
                    <select
                      value={matchMutators.maxScore}
                      disabled={!isLeader}
                      onChange={(e) =>
                        setMatchMutators({ maxScore: e.target.value as typeof matchMutators.maxScore })
                      }
                      className="h-8 px-2 rounded bg-[#151821] border border-[#242937] text-white"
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
          </div>
        </div>

        {/* Sticky Primary Launch Footer (Never Cut Off) */}
        <div className="p-5 border-t border-[#1E222E] bg-[#0B0C10] space-y-2.5 shrink-0">
          {isSquad && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={castSquadVote}
                className="h-9 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-white flex items-center justify-center gap-1.5 press-scale"
              >
                <Vote className="w-3.5 h-3.5 text-[#D9FF3F]" />
                <span>Vote {selectedMode.toUpperCase()}</span>
              </button>
              <button
                type="button"
                onClick={toggleReady}
                className={`h-9 rounded border text-xs font-medium flex items-center justify-center gap-1.5 press-scale ${
                  myMember?.ready
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                    : "bg-[#151821] hover:bg-[#1E222E] border-[#252A38] text-[#C4CBD9]"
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
              className="w-full h-12 rounded bg-rose-600 hover:bg-rose-500 text-white font-fc text-sm tracking-wide flex items-center justify-center gap-2 press-scale"
            >
              <X className="w-4 h-4" />
              <span>END MATCH</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={launching || (isSquad && !isLeader)}
              onClick={launchOfflineMatch}
              className="w-full h-12 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] disabled:opacity-40 text-[#090A0D] font-fc text-base tracking-wide flex items-center justify-center gap-2 press-scale"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                {launching
                  ? "LAUNCHING..."
                  : isSquad && !isLeader
                    ? "WAITING FOR LEADER"
                    : `PLAY ${selectedMode.toUpperCase()} · ${activeRank.short}`}
              </span>
            </button>
          )}

          <div className="flex items-center justify-between text-[11px] text-[#6D7588]">
            <span className="truncate">
              {launching && launchMessage
                ? launchMessage
                : selectedTransport === "p2p"
                  ? "100% Private · Hidden from BakkesMod · No-EAC"
                  : "Public RocketHost · Visible in BakkesMod · No-EAC"}
            </span>
            {activeServer?.latencyMs && selectedTransport === "rockethost" && (
              <span className="font-mono-num shrink-0 ml-2">{activeServer.latencyMs}ms</span>
            )}
          </div>
        </div>
      </aside>

      {/* RIGHT MAIN STAGE — Top Active Lineup + Full 59-Bot Roster Cards */}
      <section className="h-full flex flex-col overflow-hidden">
        {/* TOP STRIP: Active Blue vs Orange Lineup & Party Shuffle */}
        <div className="px-6 py-4 border-b border-[#1E222E] bg-[#0B0C10] shrink-0 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-baseline gap-3.5">
              <h1 className="font-fc text-3xl text-white tracking-[-0.03em]">
                {selectedMode.toUpperCase()}
              </h1>
              <span className="text-xs font-medium text-[#8B94A7]">{lineup.summaryLabel}</span>
            </div>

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
                    className="h-8 px-3 rounded bg-[#151821] border border-[#252A38] text-xs font-medium text-[#D7DCE7] flex items-center gap-1.5 press-scale"
                  >
                    <Lock className="w-3 h-3 text-emerald-400" />
                    <span>{squad.privacy === "friends_only" ? "Friends-Only" : "Invite-Only"}</span>
                  </button>
                  {isLeader && (
                    <button
                      type="button"
                      onClick={() => shuffleSquadLineup(selectedMode)}
                      className="h-8 px-3 rounded bg-[#D9FF3F] text-[#090A0D] text-xs font-fc tracking-wide flex items-center gap-1.5 press-scale"
                    >
                      <Dices className="w-3.5 h-3.5" />
                      <span>SHUFFLE {Math.min(blueSize, squad.members.length)}/{squad.members.length}</span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    createSquad();
                    setFriendsDrawerOpen(true);
                  }}
                  className="h-8 px-3 rounded bg-[#151821] hover:bg-[#1C202C] border border-[#252A38] text-xs font-medium text-white flex items-center gap-1.5 press-scale"
                >
                  <Users className="w-3.5 h-3.5 text-[#8B94A7]" />
                  <span>Invite Friends</span>
                </button>
              )}
            </div>
          </div>

          {squad && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6D7588] mr-1">
                Party:
              </span>
              {squad.members.map((m) => {
                const playing = m.team !== "spectator";
                return (
                  <button
                    key={m.userId}
                    type="button"
                    disabled={!isLeader}
                    onClick={() => toggleMemberPlaying(m.userId)}
                    className={`h-7 px-2.5 rounded border text-xs flex items-center gap-1.5 press-scale ${
                      playing
                        ? "bg-[#172133] border-sky-500/40 text-white"
                        : "bg-[#12151D] border-[#232734] text-[#7D8599]"
                    }`}
                  >
                    <span>{m.displayName}</span>
                    <span className="font-fc text-[9px] text-[#D9FF3F]">
                      {playing ? "PLAY" : "SPEC"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Compact 2-column Lineup */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-400">
                Blue ({lineup.blueHumans.length + lineup.blueBots.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {lineup.blueHumans.map((h) => {
                  const isMe = h.userId === (profile?.userId || "local");
                  const isSquadLeader = squad?.hostUserId === h.userId;
                  return (
                    <div
                      key={`bh-${h.userId}`}
                      className="h-10 px-3 rounded bg-[#12151D] border border-[#222736] border-l-2 border-l-sky-400 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-white truncate">{h.displayName}</span>
                        {isSquadLeader && <Crown className="w-3 h-3 text-[#D9FF3F] shrink-0" />}
                      </div>
                      <span
                        className="text-[9px] font-semibold uppercase tracking-wider truncate max-w-[110px]"
                        style={{ color: isMe && carLoadout.titleText ? carLoadout.titleColor : "#38BDF8" }}
                      >
                        {isMe && carLoadout.titleText ? carLoadout.titleText : "Player"}
                      </span>
                    </div>
                  );
                })}
                {lineup.blueBots.map((botName, idx) => {
                  const selected =
                    typeof targetSlot === "object" &&
                    targetSlot.side === "blue" &&
                    targetSlot.index === idx;
                  return (
                    <button
                      key={`bb-${idx}`}
                      type="button"
                      onClick={() => setTargetSlot({ side: "blue", index: idx })}
                      className={`h-10 px-3 rounded bg-[#12151D] border border-l-2 border-l-sky-500/60 flex items-center justify-between text-left press-scale ${
                        selected ? "border-[#D9FF3F]" : "border-[#222736] hover:bg-[#171B25]"
                      }`}
                    >
                      <span className="text-xs font-medium text-white truncate">{botName}</span>
                      <span className="text-[9px] font-mono-num text-[#7D8599]">
                        {selected ? "PICK" : "AI"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-orange-400">
                  Orange Bots ({lineup.orangeBots.length})
                </span>
                <button
                  type="button"
                  onClick={() => setTargetSlot("all_orange")}
                  className={`text-[10px] font-semibold uppercase tracking-wider ${
                    targetSlot === "all_orange" ? "text-[#D9FF3F]" : "text-[#6D7588] hover:text-white"
                  }`}
                >
                  {targetSlot === "all_orange" ? "Target: All Orange" : "Target All"}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {lineup.orangeBots.map((botName, idx) => {
                  const selected =
                    typeof targetSlot === "object" &&
                    targetSlot.side === "orange" &&
                    targetSlot.index === idx;
                  return (
                    <button
                      key={`ob-${idx}`}
                      type="button"
                      onClick={() => setTargetSlot({ side: "orange", index: idx })}
                      className={`h-10 px-3 rounded bg-[#12151D] border border-l-2 border-l-orange-500 flex items-center justify-between text-left press-scale ${
                        selected ? "border-[#D9FF3F]" : "border-[#222736] hover:bg-[#171B25]"
                      }`}
                    >
                      <span className="text-xs font-semibold text-white truncate">{botName}</span>
                      <span className="text-[9px] font-mono-num text-[#8B94A7]">
                        {selected ? "PICK" : `#${idx + 1}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM MAIN AREA: FULL 59-BOT ROSTER CARDS (All / Cloud / Local + Author + Real Description) */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3 shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              {/* Source Tabs */}
              <div className="inline-flex p-0.5 rounded bg-[#12151D] border border-[#222736]">
                {(
                  [
                    ["p2p", `Private (${localCards.length})`],
                    ["rockethost", `Public Cloud (${cloudCards.length})`],
                    ["all", `All (${totalBotCount})`],
                  ] as Array<[SourceFilter, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSourceFilter(id)}
                    className={`h-7 px-2.5 rounded text-[11px] font-semibold transition-colors ${
                      sourceFilter === id ? "bg-white text-[#090A0D]" : "text-[#8B94A7] hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Rank Filter */}
              <div className="inline-flex items-center gap-1">
                {(["all", "ssl", "gc", "champ", "diamond"] as RankFilter[]).map((rf) => (
                  <button
                    key={rf}
                    type="button"
                    onClick={() => setRankFilter(rf)}
                    className={`h-7 px-2.5 rounded text-[10px] font-fc tracking-wider transition-colors ${
                      rankFilter === rf
                        ? "bg-[#D9FF3F] text-[#090A0D]"
                        : "bg-[#151821] text-[#8B94A7] hover:text-white"
                    }`}
                  >
                    {rf.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6D7588] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={botQuery}
                  onChange={(e) => setBotQuery(e.target.value)}
                  placeholder="Search Chronos, Nexto, Vortex..."
                  className="h-8 w-44 sm:w-52 pl-8 pr-2.5 rounded bg-[#12151D] border border-[#242937] text-xs text-white placeholder:text-[#586073] focus:outline-none focus:border-[#D9FF3F]"
                />
              </div>

              <button
                type="button"
                onClick={() => setSetupModalOpen(true)}
                className="h-8 px-2.5 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#242937] text-[11px] font-medium text-[#D7DCE7] flex items-center gap-1.5 press-scale"
                title="Check for latest RLBot & Botpack updates"
              >
                <Download className="w-3.5 h-3.5 text-[#8B94A7]" />
                <span className="hidden xl:inline">Check Updates</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  refreshStatus();
                  refreshCloudServers();
                }}
                className="h-8 w-8 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#242937] flex items-center justify-center text-[#9AA3B5] hover:text-white press-scale"
                title="Refresh bots"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingCloud ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          {/* Scrollable Bot Card Grid */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-1">
            {!daemonConnected ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 rounded bg-[#0E1015] border border-[#1E222E]">
                <div className="font-fc text-base text-white">LOCAL CONTROLLER NOT CONNECTED</div>
                <p className="text-xs text-[#8B94A7] max-w-md mt-1.5">
                  Launch Kickoff Hub via Kickoff Hub.lnk (signed node.exe — not as Administrator).
                </p>
                <button
                  type="button"
                  onClick={() => {
                    refreshStatus();
                    refreshCloudServers();
                  }}
                  className="mt-4 h-9 px-4 rounded bg-[#D9FF3F] text-[#090A0D] font-fc text-xs tracking-wide press-scale"
                >
                  RETRY CONNECTION
                </button>
              </div>
            ) : filteredBots.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 rounded bg-[#0E1015] border border-[#1E222E]">
                <div className="font-fc text-base text-white">NO BOTS MATCH THIS FILTER</div>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSourceFilter("all");
                      setRankFilter("all");
                      setBotQuery("");
                    }}
                    className="h-8 px-3.5 rounded bg-[#151821] border border-[#252A38] text-xs font-semibold text-white"
                  >
                    Reset Filters
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetupModalOpen(true)}
                    className="h-8 px-3.5 rounded bg-[#D9FF3F] text-[#090A0D] font-fc text-xs"
                  >
                    Open Packages
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 pb-2">
                {filteredBots.map((bot) => {
                  const inLineup =
                    bot.source === selectedTransport &&
                    (lineup.orangeBots.includes(bot.name) || lineup.blueBots.includes(bot.name));
                  const actionLabel =
                    targetSlot === "all_orange"
                      ? `PLAY ${selectedMode.toUpperCase()} VS ${bot.displayName.toUpperCase()}`
                      : `SET ${targetSlot.side.toUpperCase()} #${targetSlot.index + 1}`;

                  return (
                    <div
                      key={bot.key}
                      className={`p-3.5 rounded border flex flex-col justify-between gap-3 transition-colors ${
                        inLineup
                          ? "bg-[#161A25] border-[#D9FF3F]/65"
                          : "bg-[#101218] border-[#1E222E] hover:border-[#2E3446]"
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-fc text-sm text-white truncate">
                              {bot.displayName}
                            </div>
                            <div className="text-[11px] text-[#6D7588] truncate">
                              by {bot.developer}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-fc px-1.5 py-0.5 rounded bg-[#181C27] shrink-0 ${
                              bot.subTier === "ssl"
                                ? "text-[#D9FF3F]"
                                : bot.subTier === "gc"
                                  ? "text-orange-400"
                                  : bot.subTier === "champ"
                                    ? "text-purple-400"
                                    : "text-sky-400"
                            }`}
                          >
                            {bot.subTier.toUpperCase()}
                          </span>
                        </div>

                        <p className="text-[11px] text-[#9AA3B5] leading-relaxed line-clamp-2 min-h-[34px]">
                          {bot.description}
                        </p>

                        <div className="flex items-center gap-1.5 text-[10px] text-[#7D8599]">
                          {bot.source === "rockethost" ? (
                            <>
                              <Cloud className="w-3 h-3 text-amber-400" />
                              <span className="text-amber-300/90">Public Cloud · Open</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3 text-emerald-400" />
                              <span className="text-emerald-300/90">Private Host · Locked</span>
                            </>
                          )}
                          {bot.mechanics.length > 0 && (
                            <>
                              <span className="text-[#2B3040]">•</span>
                              <span className="truncate">{bot.mechanics.slice(0, 2).join(", ")}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => assignBot(bot)}
                        className={`w-full h-8 px-2.5 rounded text-[11px] font-fc tracking-wide truncate transition-colors press-scale ${
                          inLineup
                            ? "bg-[#D9FF3F] text-[#090A0D]"
                            : "bg-[#181C27] hover:bg-[#23293A] text-white border border-[#262B3A]"
                        }`}
                      >
                        {actionLabel}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
