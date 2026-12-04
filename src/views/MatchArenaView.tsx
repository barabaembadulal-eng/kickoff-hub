import { useMemo, useState } from "react";
import {
  Bot,
  Download,
  Lock,
  Minus,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Swords,
  Users,
  X,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import {
  ARENA_PRESETS,
  RANDOM_ALL_ARENA_KEY,
  computeMatchLineup,
  getArenaDisplayName,
} from "../lib/catalog";
import { CinematicPitchView } from "../components/CinematicPitchView";
import {
  formatMode,
  parseModeSizes,
  type DifficultyTier,
  type GameMode,
  type HardSubTier,
  type MatchMutators,
  type TeamSlot,
} from "../types/hub";

type CustomStudioTab = "pitch" | "mutators" | "bots";
type RankFilter = "all" | "ssl" | "gc" | "champ" | "diamond";

const QUICK_MODES: GameMode[] = ["1v1", "2v2", "3v3", "1v3", "1v4", "3v2", "4v4"];

const RANKS: Array<{
  id: "diamond" | "champ" | "gc" | "ssl";
  short: string;
  label: string;
  difficulty: DifficultyTier;
  hardSubTier: HardSubTier;
}> = [
  { id: "diamond", short: "DIA", label: "Diamond", difficulty: "easy", hardSubTier: "gc" },
  { id: "champ", short: "CHP", label: "Champion", difficulty: "medium", hardSubTier: "gc" },
  { id: "gc", short: "GC", label: "Grand Champ", difficulty: "hard", hardSubTier: "gc" },
  { id: "ssl", short: "SSL", label: "SSL", difficulty: "hard", hardSubTier: "ssl" },
];

const DEFAULT_MUTATORS: MatchMutators = {
  matchLength: "FiveMinutes",
  maxScore: "Unlimited",
  overtime: "Unlimited",
  boostAmount: "NormalBoost",
  boostStrength: "One",
  gameSpeed: "Default",
  ballMaxSpeed: "Default",
  ballType: "Default",
  ballWeight: "Default",
  ballSize: "Default",
  ballBounciness: "Default",
  gravity: "Default",
  demolish: "Default",
  respawnTime: "ThreeSeconds",
  rumble: "Off",
  multiBall: "One",
  jump: "Default",
  inputRestriction: "Default",
  skipReplays: false,
};

function countActiveMutators(m: MatchMutators): number {
  let c = 0;
  if (m.matchLength !== "FiveMinutes") c++;
  if (m.maxScore !== "Unlimited") c++;
  if (m.overtime && m.overtime !== "Unlimited") c++;
  if (m.boostAmount !== "NormalBoost") c++;
  if (m.boostStrength && m.boostStrength !== "One") c++;
  if (m.gameSpeed !== "Default") c++;
  if (m.ballMaxSpeed && m.ballMaxSpeed !== "Default") c++;
  if (m.ballType && m.ballType !== "Default") c++;
  if (m.ballWeight && m.ballWeight !== "Default") c++;
  if (m.ballSize && m.ballSize !== "Default") c++;
  if (m.ballBounciness && m.ballBounciness !== "Default") c++;
  if (m.gravity && m.gravity !== "Default") c++;
  if (m.demolish && m.demolish !== "Default") c++;
  if (m.respawnTime && m.respawnTime !== "ThreeSeconds") c++;
  if (m.rumble && m.rumble !== "Off") c++;
  if (m.multiBall && m.multiBall !== "One") c++;
  if (m.jump && m.jump !== "Default") c++;
  if (m.inputRestriction && m.inputRestriction !== "Default") c++;
  if (m.skipReplays) c++;
  return c;
}

function MutatorGroup<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<[T, string]>;
  disabled?: boolean;
  onChange: (val: T) => void;
}) {
  return (
    <div className="p-4 rounded-xl bg-[#0F131D] border border-[#1E2434] space-y-2.5">
      <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8B94A7]">
        {label}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([val, lbl]) => {
          const active = value === val;
          return (
            <button
              key={val}
              type="button"
              disabled={disabled}
              onClick={() => onChange(val)}
              className={`h-8 px-3 rounded-lg font-fc text-xs tracking-wide transition-colors press-scale disabled:opacity-45 ${
                active
                  ? "bg-[#D9FF3F] text-[#090A0D]"
                  : "bg-[#161B28] text-[#B8C0D0] hover:text-white hover:bg-[#1E2538] border border-[#242B3D]"
              }`}
            >
              {lbl}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function MatchArenaView() {
  const {
    squad,
    profile,
    displayName,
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
    setMemberTeam,
    setFriendsDrawerOpen,
    setSetupModalOpen,
  } = useHubStore();

  const [studioTab, setStudioTab] = useState<CustomStudioTab>("pitch");
  const [rankFilter, setRankFilter] = useState<RankFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [targetSlot, setTargetSlot] = useState<{ side: "blue" | "orange"; index: number } | "all_orange">("all_orange");

  const isLeader = !squad || squad.hostUserId === profile?.userId;
  const effectiveMode = selectedMode as GameMode;
  const { blueSize, orangeSize } = parseModeSizes(effectiveMode);
  const effectiveDiff = selectedDifficulty;
  const effectiveSubTier = selectedHardSubTier;
  const effectiveArena = selectedArena;
  const effectiveFillBlue = fillTeammateBots;
  const effectiveBlueBots = customBlueBots;
  const effectiveOrangeBots = customOrangeBots;

  const activeRank =
    RANKS.find((r) =>
      effectiveDiff === "easy"
        ? r.id === "diamond"
        : effectiveDiff === "medium"
          ? r.id === "champ"
          : effectiveSubTier === "ssl"
            ? r.id === "ssl"
            : r.id === "gc"
    ) || RANKS[3];

  const lineup = useMemo(() => {
    const humans = squad
      ? squad.members.map((m) => ({
          userId: m.userId,
          displayName: m.displayName,
          avatarColor: m.avatarColor,
          team: m.team,
        }))
      : [
          {
            userId: profile?.userId || "local",
            displayName: profile?.displayName || displayName || "You",
            avatarColor: profile?.avatarColor || "#D9FF3F",
            team: soloTeam,
          },
        ];
    return computeMatchLineup({
      mode: effectiveMode,
      difficulty: effectiveDiff,
      hardSubTier: effectiveSubTier,
      transport: "p2p",
      humans,
      fillTeammateBots: effectiveFillBlue,
      customBlueBots: effectiveBlueBots,
      customOrangeBots: effectiveOrangeBots,
      liveLocalBots: localBots,
    });
  }, [
    effectiveMode,
    effectiveDiff,
    effectiveSubTier,
    effectiveFillBlue,
    effectiveBlueBots,
    effectiveOrangeBots,
    squad,
    profile,
    displayName,
    soloTeam,
    localBots,
  ]);

  const filteredBots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const order = { ssl: 0, gc: 1, champ: 2, diamond: 3 };
    return localBots
      .filter((b) => !b.excludedFromDefaults)
      .filter((b) => {
        if (rankFilter !== "all" && b.subTier !== rankFilter) return false;
        if (!q) return true;
        return (
          b.name.toLowerCase().includes(q) ||
          b.developer.toLowerCase().includes(q) ||
          b.description.toLowerCase().includes(q) ||
          (b.mechanics || []).some((m) => m.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const rd = (order[a.subTier] ?? 9) - (order[b.subTier] ?? 9);
        return rd !== 0 ? rd : a.name.localeCompare(b.name);
      });
  }, [localBots, rankFilter, searchQuery]);

  const activeMutatorCount = countActiveMutators(matchMutators);

  const assignBotToSide = (botName: string, side: "blue" | "orange") => {
    if (!isLeader) return;
    if (side === "blue") {
      const slots = Math.max(1, blueSize - lineup.blueHumans.length);
      const next = [...effectiveBlueBots];
      if (next.length < slots) next.push(botName);
      else next[next.length - 1] = botName;
      setMatchConfig({ fillTeammateBots: true, customBlueBots: next.slice(0, slots) });
    } else {
      const slots = Math.max(1, orangeSize - lineup.orangeHumans.length);
      const next = [...effectiveOrangeBots];
      if (next.length < slots) next.push(botName);
      else next[next.length - 1] = botName;
      setMatchConfig({ customOrangeBots: next.slice(0, slots) });
    }
  };

  const removeCustomBotAt = (side: "blue" | "orange", idx: number) => {
    if (!isLeader) return;
    if (side === "blue") {
      setMatchConfig({ customBlueBots: effectiveBlueBots.filter((_, i) => i !== idx) });
    } else {
      setMatchConfig({ customOrangeBots: effectiveOrangeBots.filter((_, i) => i !== idx) });
    }
  };

  const handleMoveHumanTeam = (userId: string, team: TeamSlot) => {
    if (squad) {
      setMemberTeam(team, userId);
    } else {
      setSoloTeam(team);
    }
  };

  const myUserId = profile?.userId || "local";
  const myTeam: TeamSlot = squad
    ? squad.members.find((m) => m.userId === myUserId)?.team || "blue"
    : soloTeam;

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-[#090A0D]">
      {/* Studio Sub-Navigation + Quick Mode Summary */}
      <div className="px-8 py-4 border-b border-[#1E222E] bg-[#0C0E15] flex items-center justify-between gap-4 flex-wrap shrink-0">
        <div className="inline-flex p-1 rounded-xl bg-[#121621] border border-[#22283A] gap-1">
          {(
            [
              { id: "pitch" as CustomStudioTab, label: "1. PITCH & TEAMS", Icon: Swords },
              {
                id: "mutators" as CustomStudioTab,
                label: `2. MUTATORS${activeMutatorCount > 0 ? ` (${activeMutatorCount})` : ""}`,
                Icon: SlidersHorizontal,
              },
              { id: "bots" as CustomStudioTab, label: `3. BOT ROSTER (${filteredBots.length})`, Icon: Bot },
            ]
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setStudioTab(id)}
              className={`h-9 px-4 rounded-lg font-fc text-xs tracking-wider flex items-center gap-2 transition-colors press-scale ${
                studioTab === id
                  ? "bg-[#D9FF3F] text-[#090A0D]"
                  : "text-[#9AA3B5] hover:text-white hover:bg-white/[0.04]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-fc text-[11px] tracking-wider">
            <Lock className="w-3.5 h-3.5" />
            <span>100% PRIVATE</span>
          </span>
          <button
            type="button"
            onClick={() => setFriendsDrawerOpen(true)}
            className="h-9 px-3.5 rounded-lg bg-[#151A26] hover:bg-[#1E2538] border border-[#252D40] text-xs font-medium text-white flex items-center gap-2 press-scale"
          >
            <Users className="w-3.5 h-3.5 text-[#D9FF3F]" />
            <span>{squad ? `Squad (${squad.members.length})` : "Invite Friends"}</span>
          </button>
        </div>
      </div>

      {/* Main Studio Content */}
      <div className="flex-1 min-h-0 overflow-y-auto px-8 py-6">
        <div className="max-w-6xl mx-auto space-y-6">
          {studioTab === "pitch" && (
            <>
              {/* Spacious Match Setup Cards Row */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Team Size & Presets */}
                <div className="p-5 rounded-2xl bg-[#0F131D] border border-[#1E2434] space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B94A7]">
                      Team Format
                    </span>
                    <span className="font-fc text-sm text-[#D9FF3F]">{effectiveMode.toUpperCase()}</span>
                  </div>

                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-[#0B1220] border border-sky-500/35 flex items-center justify-between">
                      <button
                        type="button"
                        disabled={!isLeader || blueSize <= 1}
                        onClick={() => setMatchConfig({ mode: formatMode(blueSize - 1, orangeSize) })}
                        className="w-7 h-7 rounded-md bg-[#162136] hover:bg-sky-500/30 disabled:opacity-30 text-sky-200 flex items-center justify-center"
                        aria-label="Decrease Blue Team Size"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <div className="text-center">
                        <div className="text-[9px] font-fc text-sky-300">BLUE</div>
                        <div className="font-fc text-xl text-white leading-none">{blueSize}</div>
                      </div>
                      <button
                        type="button"
                        disabled={!isLeader || blueSize >= 4}
                        onClick={() => setMatchConfig({ mode: formatMode(blueSize + 1, orangeSize) })}
                        className="w-7 h-7 rounded-md bg-[#162136] hover:bg-sky-500/30 disabled:opacity-30 text-sky-200 flex items-center justify-center"
                        aria-label="Increase Blue Team Size"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <span className="font-fc text-xs text-[#6D7588]">VS</span>

                    <div className="p-2.5 rounded-xl bg-[#1C120C] border border-orange-500/35 flex items-center justify-between">
                      <button
                        type="button"
                        disabled={!isLeader || orangeSize <= 1}
                        onClick={() => setMatchConfig({ mode: formatMode(blueSize, orangeSize - 1) })}
                        className="w-7 h-7 rounded-md bg-[#2E1B11] hover:bg-orange-500/30 disabled:opacity-30 text-orange-200 flex items-center justify-center"
                        aria-label="Decrease Orange Team Size"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <div className="text-center">
                        <div className="text-[9px] font-fc text-orange-300">ORANGE</div>
                        <div className="font-fc text-xl text-white leading-none">{orangeSize}</div>
                      </div>
                      <button
                        type="button"
                        disabled={!isLeader || orangeSize >= 4}
                        onClick={() => setMatchConfig({ mode: formatMode(blueSize, orangeSize + 1) })}
                        className="w-7 h-7 rounded-md bg-[#2E1B11] hover:bg-orange-500/30 disabled:opacity-30 text-orange-200 flex items-center justify-center"
                        aria-label="Increase Orange Team Size"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_MODES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        disabled={!isLeader}
                        onClick={() => setMatchConfig({ mode: m })}
                        className={`h-7 px-2.5 rounded-md font-fc text-[11px] transition-colors ${
                          effectiveMode === m
                            ? "bg-[#D9FF3F] text-[#090A0D]"
                            : "bg-[#151A26] text-[#9AA3B5] hover:text-white"
                        }`}
                      >
                        {m.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Bot Rank + Fill Toggle */}
                <div className="p-5 rounded-2xl bg-[#0F131D] border border-[#1E2434] space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B94A7]">
                      Bot Skill &amp; Your Side
                    </span>
                    <span className="font-fc text-xs text-white">{activeRank.label.toUpperCase()}</span>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {RANKS.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        disabled={!isLeader}
                        onClick={() =>
                          setMatchConfig({ difficulty: r.difficulty, hardSubTier: r.hardSubTier })
                        }
                        className={`h-10 rounded-lg font-fc text-xs tracking-wider transition-colors press-scale ${
                          activeRank.id === r.id
                            ? "bg-[#D9FF3F] text-[#090A0D]"
                            : "bg-[#161B28] text-[#9AA3B5] hover:text-white border border-[#242B3D]"
                        }`}
                      >
                        {r.short}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ["blue", "PLAY BLUE"],
                        ["orange", "PLAY ORANGE"],
                        ["spectator", "SPECTATE"],
                      ] as Array<[TeamSlot, string]>
                    ).map(([team, label]) => (
                      <button
                        key={team}
                        type="button"
                        onClick={() => handleMoveHumanTeam(myUserId, team)}
                        className={`h-8 rounded-lg font-fc text-[10px] tracking-wider transition-colors ${
                          myTeam === team
                            ? team === "blue"
                              ? "bg-sky-500 text-white"
                              : team === "orange"
                                ? "bg-orange-500 text-white"
                                : "bg-white text-[#090A0D]"
                            : "bg-[#161B28] text-[#9AA3B5] hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Arena + Fill Bots */}
                <div className="p-5 rounded-2xl bg-[#0F131D] border border-[#1E2434] space-y-4">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B94A7]">
                    Arena &amp; Fill Options
                  </div>

                  <select
                    value={effectiveArena}
                    disabled={!isLeader}
                    onChange={(e) => setMatchConfig({ arena: e.target.value })}
                    aria-label="Custom Arena"
                    className="w-full h-10 px-3 rounded-lg bg-[#161B28] border border-[#252D40] text-xs font-medium text-white focus:outline-none focus:border-[#D9FF3F]"
                  >
                    <option value={RANDOM_ALL_ARENA_KEY} className="bg-[#0E1015]">
                      All Arenas (Auto-Rotate · {ARENA_PRESETS.length} Maps)
                    </option>
                    {ARENA_PRESETS.map((a) => (
                      <option key={a.upk} value={a.upk} className="bg-[#0E1015]">
                        {a.name}
                      </option>
                    ))}
                  </select>

                  <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#151A26] border border-[#22293B] cursor-pointer">
                    <span className="text-xs text-[#D7DCE7]">Auto-fill empty Blue slots with bots</span>
                    <input
                      type="checkbox"
                      checked={effectiveFillBlue}
                      disabled={!isLeader}
                      onChange={(e) => setMatchConfig({ fillTeammateBots: e.target.checked })}
                      className="w-4 h-4 accent-[#D9FF3F]"
                    />
                  </label>
                </div>
              </div>

              {/* Generous Tactical Pitch */}
              <div className="rounded-2xl border border-[#1E2434] bg-[#0C1018] overflow-hidden">
                <CinematicPitchView
                  arenaName={
                    effectiveArena === RANDOM_ALL_ARENA_KEY
                      ? `ALL ARENAS (${ARENA_PRESETS.length})`
                      : getArenaDisplayName(effectiveArena)
                  }
                  modeLabel={effectiveMode.toUpperCase()}
                  summaryLabel={lineup.summaryLabel}
                  lineup={lineup}
                  kickoffSlots={kickoffSlots}
                  myUserId={myUserId}
                  leaderUserId={squad?.hostUserId}
                  canManageAll={isLeader}
                  targetSlot={targetSlot}
                  onSelectTargetSlot={setTargetSlot}
                  onMoveHumanTeam={handleMoveHumanTeam}
                  onAssignKickoffPad={setKickoffSlot}
                />
              </div>

              {/* Assigned Custom Bots Quick Strip */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#0D131E] border border-sky-500/25 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-fc text-xs text-sky-300 tracking-wider">BLUE BOTS:</span>
                    {effectiveBlueBots.length === 0 ? (
                      <span className="text-xs text-[#7D8599]">Auto ({activeRank.label})</span>
                    ) : (
                      effectiveBlueBots.map((name, i) => (
                        <button
                          key={`${name}-${i}`}
                          type="button"
                          onClick={() => removeCustomBotAt("blue", i)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/15 border border-sky-400/35 text-xs text-sky-200 hover:bg-rose-500/25 hover:text-white"
                          title="Click to remove"
                        >
                          <span>{name}</span>
                          <X className="w-3 h-3" />
                        </button>
                      ))
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStudioTab("bots")}
                    className="text-xs font-fc text-[#D9FF3F] hover:underline"
                  >
                    + PICK BOTS
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-[#18110D] border border-orange-500/25 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-fc text-xs text-orange-300 tracking-wider">ORANGE BOTS:</span>
                    {effectiveOrangeBots.length === 0 ? (
                      <span className="text-xs text-[#7D8599]">Auto ({activeRank.label})</span>
                    ) : (
                      effectiveOrangeBots.map((name, i) => (
                        <button
                          key={`${name}-${i}`}
                          type="button"
                          onClick={() => removeCustomBotAt("orange", i)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-orange-500/15 border border-orange-400/35 text-xs text-orange-200 hover:bg-rose-500/25 hover:text-white"
                          title="Click to remove"
                        >
                          <span>{name}</span>
                          <X className="w-3 h-3" />
                        </button>
                      ))
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStudioTab("bots")}
                    className="text-xs font-fc text-[#D9FF3F] hover:underline"
                  >
                    + PICK BOTS
                  </button>
                </div>
              </div>
            </>
          )}

          {studioTab === "mutators" && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="font-fc text-2xl text-white tracking-wide">FULL MUTATORS &amp; RULES</h2>
                  <p className="text-xs text-[#8B94A7] mt-0.5">
                    100% real RLBot v5 match physics — saved automatically.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isLeader}
                  onClick={() => setMatchMutators(DEFAULT_MUTATORS)}
                  className="h-9 px-3.5 rounded-lg bg-[#161B28] hover:bg-[#20273A] border border-[#283044] text-xs font-fc text-[#D7DCE7] flex items-center gap-1.5 press-scale"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#D9FF3F]" />
                  <span>RESET ALL</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <MutatorGroup
                  label="Match Length"
                  value={matchMutators.matchLength}
                  disabled={!isLeader}
                  options={[
                    ["FiveMinutes", "5 Min"],
                    ["TenMinutes", "10 Min"],
                    ["TwentyMinutes", "20 Min"],
                    ["Unlimited", "Unlimited"],
                  ]}
                  onChange={(matchLength) => setMatchMutators({ matchLength })}
                />
                <MutatorGroup
                  label="Max Score"
                  value={matchMutators.maxScore}
                  disabled={!isLeader}
                  options={[
                    ["Unlimited", "Unlimited"],
                    ["OneGoal", "1 Goal"],
                    ["ThreeGoals", "3 Goals"],
                    ["FiveGoals", "5 Goals"],
                    ["SevenGoals", "7 Goals"],
                    ["TenGoals", "10 Goals"],
                    ["TwentyGoals", "20 Goals"],
                  ]}
                  onChange={(maxScore) => setMatchMutators({ maxScore })}
                />
                <MutatorGroup
                  label="Boost Amount"
                  value={matchMutators.boostAmount}
                  disabled={!isLeader}
                  options={[
                    ["NormalBoost", "Default"],
                    ["UnlimitedBoost", "Unlimited"],
                    ["SlowRecharge", "Recharge Slow"],
                    ["RapidRecharge", "Recharge Fast"],
                    ["NoBoost", "No Boost"],
                  ]}
                  onChange={(boostAmount) => setMatchMutators({ boostAmount })}
                />
                <MutatorGroup
                  label="Boost Strength"
                  value={matchMutators.boostStrength || "One"}
                  disabled={!isLeader}
                  options={[
                    ["One", "1x"],
                    ["OneAndAHalf", "1.5x"],
                    ["Two", "2x"],
                    ["Five", "5x"],
                    ["Ten", "10x"],
                  ]}
                  onChange={(boostStrength) => setMatchMutators({ boostStrength })}
                />
                <MutatorGroup
                  label="Game Speed"
                  value={matchMutators.gameSpeed}
                  disabled={!isLeader}
                  options={[
                    ["Default", "Default"],
                    ["SloMo", "Slo-Mo"],
                    ["TimeWarp", "Time Warp"],
                  ]}
                  onChange={(gameSpeed) => setMatchMutators({ gameSpeed })}
                />
                <MutatorGroup
                  label="Gravity"
                  value={matchMutators.gravity || "Default"}
                  disabled={!isLeader}
                  options={[
                    ["Default", "Default"],
                    ["Low", "Low"],
                    ["High", "High"],
                    ["SuperHigh", "Super High"],
                    ["Reverse", "Reverse"],
                  ]}
                  onChange={(gravity) => setMatchMutators({ gravity })}
                />
                <MutatorGroup
                  label="Ball Type"
                  value={matchMutators.ballType || "Default"}
                  disabled={!isLeader}
                  options={[
                    ["Default", "Default"],
                    ["Cube", "Cube"],
                    ["Puck", "Puck"],
                    ["Basketball", "Basketball"],
                    ["Beachball", "Beachball"],
                  ]}
                  onChange={(ballType) => setMatchMutators({ ballType })}
                />
                <MutatorGroup
                  label="Ball Size"
                  value={matchMutators.ballSize || "Default"}
                  disabled={!isLeader}
                  options={[
                    ["Default", "Default"],
                    ["Small", "Small"],
                    ["Medium", "Medium"],
                    ["Large", "Large"],
                    ["Gigantic", "Gigantic"],
                  ]}
                  onChange={(ballSize) => setMatchMutators({ ballSize })}
                />
                <MutatorGroup
                  label="Ball Bounciness"
                  value={matchMutators.ballBounciness || "Default"}
                  disabled={!isLeader}
                  options={[
                    ["Default", "Default"],
                    ["Low", "Low"],
                    ["High", "High"],
                    ["SuperHigh", "Super High"],
                  ]}
                  onChange={(ballBounciness) => setMatchMutators({ ballBounciness })}
                />
                <MutatorGroup
                  label="Ball Weight & Curve"
                  value={matchMutators.ballWeight || "Default"}
                  disabled={!isLeader}
                  options={[
                    ["Default", "Default"],
                    ["Light", "Light"],
                    ["Heavy", "Heavy"],
                    ["SuperLight", "Super Light"],
                    ["CurveBall", "CurveBall"],
                  ]}
                  onChange={(ballWeight) => setMatchMutators({ ballWeight })}
                />
                <MutatorGroup
                  label="Ball Max Speed"
                  value={matchMutators.ballMaxSpeed || "Default"}
                  disabled={!isLeader}
                  options={[
                    ["Default", "Default"],
                    ["Slow", "Slow"],
                    ["Fast", "Fast"],
                    ["SuperFast", "Super Fast"],
                  ]}
                  onChange={(ballMaxSpeed) => setMatchMutators({ ballMaxSpeed })}
                />
                <MutatorGroup
                  label="Multi-Ball"
                  value={matchMutators.multiBall || "One"}
                  disabled={!isLeader}
                  options={[
                    ["One", "1 Ball"],
                    ["Two", "2 Balls"],
                    ["Four", "4 Balls"],
                    ["Six", "6 Balls"],
                  ]}
                  onChange={(multiBall) => setMatchMutators({ multiBall })}
                />
                <MutatorGroup
                  label="Rumble Power-Ups"
                  value={matchMutators.rumble || "Off"}
                  disabled={!isLeader}
                  options={[
                    ["Off", "Off"],
                    ["DefaultRumble", "Rumble"],
                    ["Slow", "Slow"],
                    ["Civilized", "Civilized"],
                    ["DestructionDerby", "Destruction"],
                    ["SpringLoaded", "Spring"],
                    ["SpikesOnly", "Spikes"],
                    ["SpikeRush", "Spike Rush"],
                  ]}
                  onChange={(rumble) => setMatchMutators({ rumble })}
                />
                <MutatorGroup
                  label="Demolish Rules"
                  value={matchMutators.demolish || "Default"}
                  disabled={!isLeader}
                  options={[
                    ["Default", "Default"],
                    ["Disabled", "Disabled"],
                    ["FriendlyFire", "Friendly Fire"],
                    ["OnContact", "On Contact"],
                    ["OnContactFF", "On Contact FF"],
                  ]}
                  onChange={(demolish) => setMatchMutators({ demolish })}
                />
                <MutatorGroup
                  label="Respawn Time"
                  value={matchMutators.respawnTime || "ThreeSeconds"}
                  disabled={!isLeader}
                  options={[
                    ["ThreeSeconds", "3 Seconds"],
                    ["TwoSeconds", "2 Seconds"],
                    ["OneSecond", "1 Second"],
                    ["DisableGoalReset", "No Goal Reset"],
                  ]}
                  onChange={(respawnTime) => setMatchMutators({ respawnTime })}
                />
                <MutatorGroup
                  label="Overtime & Jumps"
                  value={matchMutators.jump || "Default"}
                  disabled={!isLeader}
                  options={[
                    ["Default", "Normal Jumps"],
                    ["Two", "2 Jumps"],
                    ["Three", "3 Jumps"],
                    ["Unlimited", "Unlimited Jumps"],
                    ["NoJumps", "No Jumps"],
                  ]}
                  onChange={(jump) => setMatchMutators({ jump })}
                />
                <MutatorGroup
                  label="Overtime Rule"
                  value={matchMutators.overtime || "Unlimited"}
                  disabled={!isLeader}
                  options={[
                    ["Unlimited", "Unlimited"],
                    ["FiveMaxFirstScore", "+5m First Score"],
                    ["FiveMaxRandomTeam", "+5m Random"],
                  ]}
                  onChange={(overtime) => setMatchMutators({ overtime })}
                />
                <div className="p-4 rounded-xl bg-[#0F131D] border border-[#1E2434] flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8B94A7]">
                      Goal Replays &amp; Steering
                    </div>
                    <div className="text-xs text-[#C4CBD9] mt-1">
                      Skip goal replays or flip controls backwards
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!isLeader}
                      onClick={() => setMatchMutators({ skipReplays: !matchMutators.skipReplays })}
                      className={`h-8 px-3 rounded-lg font-fc text-xs transition-colors ${
                        matchMutators.skipReplays
                          ? "bg-[#D9FF3F] text-[#090A0D]"
                          : "bg-[#161B28] text-[#B8C0D0] border border-[#242B3D]"
                      }`}
                    >
                      SKIP REPLAYS: {matchMutators.skipReplays ? "ON" : "OFF"}
                    </button>
                    <button
                      type="button"
                      disabled={!isLeader}
                      onClick={() =>
                        setMatchMutators({
                          inputRestriction:
                            matchMutators.inputRestriction === "Backwards" ? "Default" : "Backwards",
                        })
                      }
                      className={`h-8 px-3 rounded-lg font-fc text-xs transition-colors ${
                        matchMutators.inputRestriction === "Backwards"
                          ? "bg-amber-400 text-[#090A0D]"
                          : "bg-[#161B28] text-[#B8C0D0] border border-[#242B3D]"
                      }`}
                    >
                      BACKWARDS: {matchMutators.inputRestriction === "Backwards" ? "ON" : "OFF"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {studioTab === "bots" && (
            <div className="space-y-5">
              {/* Roster Filter Bar */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="inline-flex p-1 rounded-lg bg-[#121621] border border-[#22283A] gap-1">
                  {(["all", "ssl", "gc", "champ", "diamond"] as RankFilter[]).map((rf) => (
                    <button
                      key={rf}
                      type="button"
                      onClick={() => setRankFilter(rf)}
                      className={`h-8 px-3.5 rounded-md font-fc text-xs tracking-wider transition-colors ${
                        rankFilter === rf ? "bg-[#D9FF3F] text-[#090A0D]" : "text-[#8B94A7] hover:text-white"
                      }`}
                    >
                      {rf.toUpperCase()}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#6D7588] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search bots..."
                      className="h-9 pl-8 pr-3 w-56 rounded-lg bg-[#121621] border border-[#22283A] text-xs text-white placeholder:text-[#636C80] focus:outline-none focus:border-[#D9FF3F]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setSetupModalOpen(true)}
                    className="h-9 px-3.5 rounded-lg bg-[#151A26] hover:bg-[#1E2538] border border-[#252D40] text-xs font-medium text-white flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#D9FF3F]" />
                    <span>Botpack</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => refreshStatus()}
                    aria-label="Refresh bots"
                    className="h-9 w-9 rounded-lg bg-[#151A26] hover:bg-[#1E2538] border border-[#252D40] text-[#9AA3B5] hover:text-white flex items-center justify-center"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {filteredBots.length === 0 ? (
                <div className="p-12 rounded-2xl border border-[#1E2434] bg-[#0F131D] text-center space-y-3">
                  <div className="font-fc text-lg text-white">NO LOCAL BOTS FOUND</div>
                  <p className="text-xs text-[#8B94A7]">
                    Install the RLBot v5 Botpack in Packages to unlock 20+ private custom bots.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSetupModalOpen(true)}
                    className="h-9 px-4 rounded-lg bg-[#D9FF3F] text-[#090A0D] font-fc text-xs"
                  >
                    OPEN PACKAGES
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredBots.map((bot) => (
                    <div
                      key={bot.id}
                      className="p-5 rounded-xl bg-[#0F131D] border border-[#1E2434] hover:border-[#323C56] flex flex-col justify-between gap-4 transition-colors"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-fc text-lg text-white truncate">{bot.name}</div>
                            <div className="text-[11px] text-[#7D8599] truncate">by {bot.developer}</div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded font-fc text-[10px] shrink-0 ${
                              bot.subTier === "ssl"
                                ? "bg-[#D9FF3F]/15 text-[#D9FF3F]"
                                : bot.subTier === "gc"
                                  ? "bg-rose-500/15 text-rose-300"
                                  : bot.subTier === "champ"
                                    ? "bg-purple-500/15 text-purple-300"
                                    : "bg-sky-500/15 text-sky-300"
                            }`}
                          >
                            {bot.subTier.toUpperCase()}
                          </span>
                        </div>
                        <p className="text-xs text-[#9AA3B5] line-clamp-2 leading-relaxed">
                          {bot.description}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {(bot.supportedModes || ["1v1", "2v2", "3v3"]).map((m) => (
                            <span
                              key={m}
                              className="px-1.5 py-0.5 rounded bg-[#161C2A] text-[10px] font-mono-num text-[#B8C0D0]"
                            >
                              {m.toUpperCase()}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={!isLeader}
                          onClick={() => assignBotToSide(bot.name, "blue")}
                          className="h-9 rounded-lg bg-sky-500/15 hover:bg-sky-500 border border-sky-400/35 text-sky-200 hover:text-white font-fc text-xs tracking-wider transition-colors press-scale"
                        >
                          + BLUE
                        </button>
                        <button
                          type="button"
                          disabled={!isLeader}
                          onClick={() => assignBotToSide(bot.name, "orange")}
                          className="h-9 rounded-lg bg-orange-500/15 hover:bg-orange-500 border border-orange-400/35 text-orange-200 hover:text-white font-fc text-xs tracking-wider transition-colors press-scale"
                        >
                          + ORANGE
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sticky Bottom Launch Bar */}
      <div className="px-8 py-4 border-t border-[#1E222E] bg-[#0B0D14] flex items-center justify-between gap-4 flex-wrap shrink-0">
        <div className="flex items-center gap-3 flex-wrap text-xs">
          <span className="font-fc text-base text-white">{effectiveMode.toUpperCase()}</span>
          <span className="px-2.5 py-1 rounded-md bg-[#161B28] border border-[#242B3D] text-[#D7DCE7] font-mono-num">
            {activeRank.label}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-[#161B28] border border-[#242B3D] text-[#D7DCE7]">
            {effectiveArena === RANDOM_ALL_ARENA_KEY
              ? `Auto-Rotate (${ARENA_PRESETS.length})`
              : getArenaDisplayName(effectiveArena)}
          </span>
          {activeMutatorCount > 0 && (
            <span className="px-2.5 py-1 rounded-md bg-[#D9FF3F]/15 border border-[#D9FF3F]/40 text-[#D9FF3F] font-fc">
              {activeMutatorCount} MUTATOR{activeMutatorCount === 1 ? "" : "S"}
            </span>
          )}
        </div>

        <div className="w-full sm:w-[300px] shrink-0">
          {launching ? (
            <div className="relative w-full h-11 rounded-lg bg-[#151821] border border-[#2A3042] overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-[#D9FF3F] transition-[width] duration-300"
                style={{ width: `${Math.max(6, launchPercent)}%` }}
              />
              <div className="relative z-10 h-full flex items-center justify-between px-4 font-fc text-xs">
                <span className={launchPercent > 48 ? "text-[#090A0D]" : "text-white"}>
                  {launchMessage || "LAUNCHING..."}
                </span>
                <span className={launchPercent > 80 ? "text-[#090A0D]" : "text-[#D9FF3F]"}>
                  {launchPercent}%
                </span>
              </div>
            </div>
          ) : inOfflineMatch ? (
            <button
              type="button"
              onClick={stopOfflineMatch}
              className="w-full h-11 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-fc text-sm tracking-wide flex items-center justify-center gap-2 press-scale"
            >
              <X className="w-4 h-4" />
              <span>END MATCH</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!isLeader}
              onClick={() => launchOfflineMatch()}
              className="w-full h-11 rounded-lg bg-[#D9FF3F] hover:bg-[#e5ff70] disabled:opacity-40 text-[#090A0D] font-fc text-sm tracking-wider flex items-center justify-center gap-2 shadow-[0_8px_22px_rgba(217,255,63,0.2)] press-scale"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{isLeader ? `LAUNCH ${effectiveMode.toUpperCase()} MATCH` : "WAITING FOR LEADER"}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
