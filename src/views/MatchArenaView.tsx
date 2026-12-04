import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  Dices,
  Download,
  Lock,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Swords,
  Users,
  Vote,
  X,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import {
  ARENA_PRESETS,
  RANDOM_ALL_ARENA_KEY,
  computeMatchLineup,
  getArenaDisplayName,
  getArenaPreset,
} from "../lib/catalog";
import { CinematicPitchView } from "../components/CinematicPitchView";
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

type RankFilter = "all" | "ssl" | "gc" | "champ" | "diamond";

export function MatchArenaView() {
  const {
    squad,
    profile,
    displayName,
    carLoadout,
    daemonConnected,
    soloTeam,
    setSoloTeam,
    selectedMode,
    selectedDifficulty,
    selectedHardSubTier,
    selectedArena,
    fillTeammateBots,
    customBlueBots,
    customOrangeBots,
    kickoffSlots,
    setKickoffSlot,
    matchMutators,
    setMatchConfig,
    setMatchMutators,
    localBots,
    refreshStatus,
    launching,
    launchPercent,
    launchMessage,
    inOfflineMatch,
    launchOfflineMatch,
    stopOfflineMatch,
    castSquadVote,
    toggleReady,
    setMemberTeam,
    shuffleSquadLineup,
    setSquadPrivacy,
    setFriendsDrawerOpen,
    setSetupModalOpen,
    createSquad,
  } = useHubStore();

  const [mutatorsOpen, setMutatorsOpen] = useState(false);
  const [rankFilter, setRankFilter] = useState<RankFilter>("all");
  const [botQuery, setBotQuery] = useState("");
  const [targetSlot, setTargetSlot] = useState<{ side: "blue" | "orange"; index: number } | "all_orange">("all_orange");

  const { blueSize, orangeSize } = parseModeSizes(selectedMode);
  const isSquad = Boolean(squad);
  const isMultiSquad = Boolean(squad && squad.members.length > 1);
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
              team: soloTeam,
            },
          ],
    [squad, profile, displayName, soloTeam]
  );

  // PLAY tab is strictly 100% Private Host ("p2p") — zero public cloud servers!
  const lineup = useMemo(
    () =>
      computeMatchLineup({
        mode: selectedMode,
        difficulty: selectedDifficulty,
        hardSubTier: selectedHardSubTier,
        transport: "p2p",
        humans,
        fillTeammateBots,
        customBlueBots: customBlueBots.length ? customBlueBots : undefined,
        customOrangeBots: customOrangeBots.length ? customOrangeBots : undefined,
        liveLocalBots: localBots,
      }),
    [
      selectedMode,
      selectedDifficulty,
      selectedHardSubTier,
      humans,
      fillTeammateBots,
      customBlueBots,
      customOrangeBots,
      localBots,
    ]
  );

  const privateBotCards = useMemo(
    () =>
      localBots
        .filter((b) => !b.excludedFromDefaults)
        .map((b) => ({
          key: `local:${b.id}`,
          name: b.name,
          displayName: b.name,
          developer: b.developer || "RLBot Community",
          description: b.description || "Installed local RLBot v5 private bot.",
          subTier: b.subTier,
          mechanics: b.mechanics || [],
        })),
    [localBots]
  );

  const filteredBots = useMemo(() => {
    const order = { ssl: 0, gc: 1, champ: 2, diamond: 3 };
    const q = botQuery.trim().toLowerCase();
    return privateBotCards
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
  }, [privateBotCards, rankFilter, botQuery]);

  const updateTeamCounts = (nextBlue: number, nextOrange: number) => {
    setMatchConfig({ mode: formatMode(nextBlue, nextOrange) });
  };

  const assignPrivateBot = (botName: string) => {
    if (targetSlot === "all_orange") {
      setMatchConfig({
        preferredBot: botName,
        customOrangeBots: Array.from({ length: lineup.orangeBots.length || orangeSize }, () => botName),
      });
      return;
    }
    if (!isLeader) return;
    if (targetSlot.side === "blue") {
      const next = [...lineup.blueBots];
      if (targetSlot.index < next.length) {
        next[targetSlot.index] = botName;
        setMatchConfig({ customBlueBots: next });
      }
    } else {
      const next = [...lineup.orangeBots];
      if (targetSlot.index < next.length) {
        next[targetSlot.index] = botName;
        setMatchConfig({ customOrangeBots: next });
      }
    }
  };

  const setHumanTeam = (userId: string, nextTeam: TeamSlot) => {
    if (squad) {
      if (!isLeader && userId !== profile?.userId) return;
      setMemberTeam(nextTeam, userId);
    } else {
      setSoloTeam(nextTeam);
    }
  };

  // Synchronized 0% -> 100% progress state: ONLY flips to END MATCH when EVERYONE is loaded!
  const squadLoad = isMultiSquad ? squad?.matchLoad ?? null : null;
  const isWaitingForSquad = Boolean(
    isMultiSquad &&
      ((squad?.status === "launching" || squad?.status === "in_match") &&
        squadLoad &&
        !squadLoad.allLoaded)
  );
  const isLoadingPhase = launching || isWaitingForSquad;
  const displayPercent = isMultiSquad && squadLoad ? squadLoad.overallPercent : launchPercent;
  const everyoneInGame =
    inOfflineMatch && !isLoadingPhase && (!isMultiSquad || !squadLoad || squadLoad.allLoaded);

  const isPurePvp = lineup.blueBots.length === 0 && lineup.orangeBots.length === 0;
  const activeArenaPreset =
    selectedArena === RANDOM_ALL_ARENA_KEY
      ? {
          upk: RANDOM_ALL_ARENA_KEY,
          name: `All Arenas (Auto-Rotate · ${ARENA_PRESETS.length})`,
          atmosphere: "Rotates every match",
          accent: "#D9FF3F",
        }
      : getArenaPreset(selectedArena) || {
          upk: selectedArena,
          name: getArenaDisplayName(selectedArena),
          atmosphere: "Standard Soccar",
          accent: "#38BDF8",
        };

  return (
    <div className="h-full w-full grid grid-cols-1 lg:grid-cols-[344px_1fr] overflow-hidden bg-[#090A0D]">
      {/* LEFT CONTROL RAIL — 100% PRIVATE HOST CONTROLS */}
      <aside className="h-full border-r border-[#1E222E] bg-[#0E1015] flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto divide-y divide-[#1A1E29]">
          {/* 1. Custom 1-4 vs 1-4 Teams */}
          <div className="p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7D8599]">
                Private Match Format
              </span>
              <span className="font-mono-num text-[10px] text-emerald-400 flex items-center gap-1">
                <Check className="w-3 h-3" />
                <span>Auto-Saved · 1–4v1–4</span>
              </span>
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
                  Orange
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
                <span>Fill open Blue slots with Private Bots</span>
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
                Private Bot Rank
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

          {/* 3. Locked Private Lobby, Arena & Mutators */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7D8599]">
                Private Arena &amp; Security
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                <Lock className="w-3 h-3" />
                <span>100% Locked</span>
              </span>
            </div>

            <div className="rounded bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-[11px] text-emerald-200/90 leading-snug">
              Hosted privately on your PC via encrypted tunnel. Zero Cloud servers, hidden from BakkesMod &amp; RLLobby — only invited party members can join.
            </div>

            <select
              value={selectedArena}
              disabled={!isLeader}
              onChange={(e) => setMatchConfig({ arena: e.target.value })}
              className="w-full h-9 px-2.5 rounded bg-[#151821] border border-[#242937] text-xs text-white focus:outline-none focus:border-[#D9FF3F]"
            >
              <option value={RANDOM_ALL_ARENA_KEY} className="bg-[#0E1015]">
                All Arenas (Auto-Rotate · {ARENA_PRESETS.length} Maps)
              </option>
              {ARENA_PRESETS.map((a) => (
                <option key={a.upk} value={a.upk} className="bg-[#0E1015]">
                  {a.name} — {a.atmosphere}
                </option>
              ))}
            </select>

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

        {/* Sticky Primary Launch Footer with Real Left-to-Right 0% -> 100% Loader */}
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

          {isLoadingPhase ? (
            <div className="space-y-1.5">
              {/* Left-to-Right 0% -> 100% Progress Loader Button */}
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={displayPercent}
                className="relative w-full h-12 rounded bg-[#151821] border border-[#2A3042] overflow-hidden select-none"
              >
                <div
                  className="absolute inset-y-0 left-0 bg-[#D9FF3F] transition-[width] duration-300 ease-out"
                  style={{ width: `${Math.max(3, displayPercent)}%` }}
                />
                <div className="relative z-10 h-full flex items-center justify-between px-4 font-fc text-sm tracking-wide">
                  <span className={displayPercent > 48 ? "text-[#090A0D]" : "text-white"}>
                    {isMultiSquad && squadLoad
                      ? `LOADING ${squadLoad.loadedCount}/${squadLoad.totalCount} IN GAME`
                      : "LOADING MATCH..."}
                  </span>
                  <span
                    className={`font-mono-num text-sm font-bold ${
                      displayPercent > 80 ? "text-[#090A0D]" : "text-[#D9FF3F]"
                    }`}
                  >
                    {displayPercent}%
                  </span>
                </div>
              </div>

              {isMultiSquad && squadLoad && (
                <div className="flex items-center justify-between gap-2 text-[10px] text-[#8B94A7] flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    {squadLoad.perMember.map((m) => (
                      <span
                        key={m.userId}
                        className={`font-mono-num ${m.loaded ? "text-emerald-400" : "text-[#9AA3B5]"}`}
                      >
                        {m.displayName} {m.progress}%
                      </span>
                    ))}
                  </div>
                  {isLeader && (
                    <button
                      type="button"
                      onClick={stopOfflineMatch}
                      className="text-[#6D7588] hover:text-rose-400 underline"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : everyoneInGame ? (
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
              disabled={isSquad && !isLeader}
              onClick={launchOfflineMatch}
              className="w-full h-12 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] disabled:opacity-40 text-[#090A0D] font-fc text-base tracking-wide flex items-center justify-center gap-2 press-scale"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                {isSquad && !isLeader
                  ? "WAITING FOR LEADER"
                  : isPurePvp
                    ? `PLAY ${selectedMode.toUpperCase()} · PRIVATE PVP`
                    : `PLAY ${selectedMode.toUpperCase()} · ${activeRank.short}`}
              </span>
            </button>
          )}

          <div className="flex items-center justify-between text-[11px] text-[#6D7588]">
            <span className="truncate">
              {isLoadingPhase && launchMessage
                ? launchMessage
                : everyoneInGame
                  ? isMultiSquad
                    ? "All party members loaded in Private Match"
                    : "In 100% Private Match · No-EAC"
                  : "100% Private · Hidden from BakkesMod · No-EAC"}
            </span>
          </div>
        </div>
      </aside>

      {/* RIGHT MAIN STAGE — Cinematic Tactical Pitch + Private Bot Roster ONLY */}
      <section className="h-full flex flex-col overflow-hidden">
        {/* TOP STRIP: Header + Cinematic Interactive Field View */}
        <div className="px-6 py-3.5 border-b border-[#1E222E] bg-[#0B0C10] shrink-0 space-y-3">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-baseline gap-3.5">
              <h1 className="font-fc text-3xl text-white tracking-[-0.03em]">
                {selectedMode.toUpperCase()}
              </h1>
              <span className="text-xs font-medium text-[#8B94A7]">{lineup.summaryLabel}</span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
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
                  {isLeader && squad.members.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => shuffleSquadLineup("1v1", true)}
                      className="h-8 px-3 rounded bg-[#181C27] hover:bg-[#23293A] border border-[#2A3042] text-white text-xs font-fc tracking-wide flex items-center gap-1.5 press-scale"
                      title="Pick 1 Blue vs 1 Orange human and move all other players to Spectate"
                    >
                      <Swords className="w-3.5 h-3.5 text-[#D9FF3F]" />
                      <span>1V1 PVP</span>
                    </button>
                  )}
                  {isLeader && (
                    <button
                      type="button"
                      onClick={() => shuffleSquadLineup(selectedMode, false)}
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

          <CinematicPitchView
            arenaName={activeArenaPreset.name}
            modeLabel={selectedMode.toUpperCase()}
            summaryLabel={lineup.summaryLabel}
            lineup={lineup}
            kickoffSlots={kickoffSlots}
            myUserId={profile?.userId || "local"}
            leaderUserId={squad?.hostUserId}
            myTitleText={carLoadout.titleText}
            myTitleColor={carLoadout.titleColor}
            canManageAll={isLeader}
            targetSlot={targetSlot}
            onSelectTargetSlot={setTargetSlot}
            onMoveHumanTeam={setHumanTeam}
            onAssignKickoffPad={setKickoffSlot}
          />
        </div>

        {/* BOTTOM MAIN AREA: PRIVATE BOTS ONLY (Zero Cloud Bots!) */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3 shrink-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-fc text-white">
                <Lock className="w-3.5 h-3.5 text-emerald-400" />
                <span>PRIVATE BOTS ({privateBotCards.length})</span>
              </div>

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
                  placeholder="Search Chronos, Nexto, Ripple..."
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
                <span className="hidden xl:inline">Packages</span>
              </button>

              <button
                type="button"
                onClick={() => refreshStatus()}
                className="h-8 w-8 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#242937] flex items-center justify-center text-[#9AA3B5] hover:text-white press-scale"
                title="Refresh local private bots"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Scrollable Private Bot Card Grid */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-1">
            {!daemonConnected ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 rounded bg-[#0E1015] border border-[#1E222E]">
                <div className="font-fc text-base text-white">LOCAL CONTROLLER NOT CONNECTED</div>
                <p className="text-xs text-[#8B94A7] max-w-md mt-1.5">
                  Launch Kickoff Hub via Kickoff Hub.lnk (signed node.exe — not as Administrator).
                </p>
                <button
                  type="button"
                  onClick={() => refreshStatus()}
                  className="mt-4 h-9 px-4 rounded bg-[#D9FF3F] text-[#090A0D] font-fc text-xs tracking-wide press-scale"
                >
                  RETRY CONNECTION
                </button>
              </div>
            ) : filteredBots.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 rounded bg-[#0E1015] border border-[#1E222E]">
                <div className="font-fc text-base text-white">
                  {privateBotCards.length === 0 ? "PRIVATE BOTPACK NOT INSTALLED" : "NO PRIVATE BOTS MATCH THIS FILTER"}
                </div>
                <div className="mt-3 flex items-center gap-2">
                  {privateBotCards.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setRankFilter("all");
                        setBotQuery("");
                      }}
                      className="h-8 px-3.5 rounded bg-[#151821] border border-[#252A38] text-xs font-semibold text-white"
                    >
                      Reset Filters
                    </button>
                  )}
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
                    lineup.orangeBots.includes(bot.name) || lineup.blueBots.includes(bot.name);
                  const actionLabel =
                    targetSlot === "all_orange"
                      ? `USE ${bot.displayName.toUpperCase()} ON ORANGE`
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

                        <div className="flex items-center gap-1.5 text-[10px] text-emerald-300/90 min-w-0">
                          <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span className="whitespace-nowrap shrink-0">Private Bot</span>
                          {bot.mechanics.length > 0 && (
                            <>
                              <span className="text-[#2B3040] shrink-0">•</span>
                              <span className="truncate text-[#7D8599]">
                                {bot.mechanics.slice(0, 2).join(", ")}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => assignPrivateBot(bot.name)}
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
