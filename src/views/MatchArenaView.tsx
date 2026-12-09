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
  const [showTacticalPitch, setShowTacticalPitch] = useState(false);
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
              {/* Premium 3-Column Custom Match Studio: Blue Team · Match Config & Arena · Orange Team */}
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.18fr)_minmax(0,1fr)] gap-5 items-start">
                {/* LEFT COLUMN: BLUE TEAM ROSTER */}
                <div className="rounded-2xl kh-surface overflow-hidden">
                  <div className="h-1 w-full bg-gradient-to-r from-sky-400 via-sky-500 to-cyan-400" />
                  <div className="p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-sky-400 shadow-[0_0_10px_#38BDF8]" />
                        <span className="font-fc text-sm tracking-[0.08em] text-white">
                          BLUE TEAM ({lineup.blueHumans.length + lineup.blueBots.length}/{blueSize})
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!isLeader || blueSize <= 1}
                          onClick={() => setMatchConfig({ mode: formatMode(blueSize - 1, orangeSize) })}
                          className="w-6 h-6 rounded bg-[#141D2E] hover:bg-sky-500/30 disabled:opacity-30 text-sky-200 flex items-center justify-center"
                          aria-label="Decrease Blue Team Size"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-fc text-sm text-sky-300 w-5 text-center">{blueSize}</span>
                        <button
                          type="button"
                          disabled={!isLeader || blueSize >= 4}
                          onClick={() => setMatchConfig({ mode: formatMode(blueSize + 1, orangeSize) })}
                          className="w-6 h-6 rounded bg-[#141D2E] hover:bg-sky-500/30 disabled:opacity-30 text-sky-200 flex items-center justify-center"
                          aria-label="Increase Blue Team Size"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {lineup.blueHumans.map((h) => (
                        <div
                          key={h.userId}
                          className="p-3 rounded-xl bg-sky-500/[0.08] border border-sky-400/30 flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold text-[#080A10] shrink-0"
                              style={{ backgroundColor: h.avatarColor || "#38BDF8" }}
                            >
                              {h.displayName.slice(0, 1).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{h.displayName}</div>
                              <div className="text-[10px] font-semibold text-sky-300">
                                Human{h.userId === (squad?.hostUserId || myUserId) ? " · Host" : ""}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] font-bold text-emerald-400 shrink-0">Ready</span>
                        </div>
                      ))}

                      {lineup.blueBots.map((botName, idx) => {
                        const isCustom = idx < effectiveBlueBots.length;
                        return (
                          <div
                            key={`blue-bot-${botName}-${idx}`}
                            className="p-3 rounded-xl bg-[#0D121D] border border-white/[0.08] flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src="/assets/v3/icons/bot-core.png"
                                alt=""
                                className="w-8 h-8 rounded-lg object-contain shrink-0 bg-[#090C14] p-0.5"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">{botName}</div>
                                <div className="text-[10px] text-[#8A94A8]">
                                  AI Bot · {isCustom ? "Custom Pick" : activeRank.label}
                                </div>
                              </div>
                            </div>
                            {isCustom && isLeader ? (
                              <button
                                type="button"
                                onClick={() => removeCustomBotAt("blue", idx)}
                                className="w-6 h-6 rounded-md bg-white/[0.05] hover:bg-rose-500/25 text-[#9AA3B5] hover:text-rose-200 flex items-center justify-center shrink-0"
                                title="Remove custom bot"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-[10px] font-mono text-[#6D7588] shrink-0">AUTO</span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleMoveHumanTeam(myUserId, "blue")}
                        className={`h-9 rounded-lg font-fc text-[11px] tracking-wider transition-colors ${
                          myTeam === "blue"
                            ? "bg-sky-500 text-white shadow-[0_0_16px_rgba(56,189,248,0.35)]"
                            : "bg-[#131926] hover:bg-[#1A2233] border border-white/10 text-[#C4CBD9]"
                        }`}
                      >
                        {myTeam === "blue" ? "ON BLUE" : "JOIN BLUE"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudioTab("bots")}
                        className="h-9 rounded-lg bg-[#131926] hover:bg-[#1B2335] border border-dashed border-sky-400/35 text-sky-300 text-[11px] font-bold flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Pick Bots</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* CENTER COLUMN: VISUAL ARENA & MATCH CONFIGURATION */}
                <div className="rounded-2xl kh-surface overflow-hidden">
                  <div className="relative h-32 bg-[#0B0E16] overflow-hidden">
                    <img
                      src="/assets/v3/banners/arena-twilight.jpg"
                      alt=""
                      className="w-full h-full object-cover opacity-75"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0E1119] via-[#0E1119]/40 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#D9FF3F]">
                          SELECTED ARENA
                        </div>
                        <div className="text-base font-extrabold text-white truncate">
                          {effectiveArena === RANDOM_ALL_ARENA_KEY
                            ? `Auto-Rotate (${ARENA_PRESETS.length} Maps)`
                            : getArenaDisplayName(effectiveArena)}
                        </div>
                      </div>
                      <span className="px-2 py-1 rounded-md bg-black/70 border border-white/15 font-fc text-xs text-white shrink-0">
                        {effectiveMode.toUpperCase()}
                      </span>
                    </div>
                  </div>

                  <div className="p-5 space-y-4">
                    {/* Quick Mode Presets */}
                    <div className="space-y-2">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8A94A8]">
                        Match Format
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
                                : "bg-[#151A26] text-[#9AA3B5] hover:text-white border border-white/[0.06]"
                            }`}
                          >
                            {m.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Arena Picker */}
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8A94A8]">
                        Arena Map
                      </div>
                      <select
                        value={effectiveArena}
                        disabled={!isLeader}
                        onChange={(e) => setMatchConfig({ arena: e.target.value })}
                        aria-label="Custom Arena"
                        className="w-full h-9 px-3 rounded-lg bg-[#0B0E15] border border-white/10 text-xs font-semibold text-white focus:outline-none focus:border-[#D9FF3F]"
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
                    </div>

                    {/* Bot Skill Tier */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em] text-[#8A94A8]">
                        <span>AI Bot Skill Tier</span>
                        <span className="text-white">{activeRank.label}</span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {RANKS.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            disabled={!isLeader}
                            onClick={() =>
                              setMatchConfig({ difficulty: r.difficulty, hardSubTier: r.hardSubTier })
                            }
                            className={`h-8 rounded-lg font-fc text-xs tracking-wider transition-colors press-scale ${
                              activeRank.id === r.id
                                ? "bg-[#D9FF3F] text-[#090A0D]"
                                : "bg-[#141824] text-[#9AA3B5] hover:text-white border border-white/[0.08]"
                            }`}
                          >
                            {r.short}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Auto-fill + Spectate + Tactical Pitch Toggle */}
                    <div className="space-y-2 pt-1">
                      <label className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-[#0C0F17] border border-white/[0.07] cursor-pointer">
                        <span className="text-xs text-[#D7DCE7]">Auto-fill empty Blue slots with bots</span>
                        <input
                          type="checkbox"
                          checked={effectiveFillBlue}
                          disabled={!isLeader}
                          onChange={(e) => setMatchConfig({ fillTeammateBots: e.target.checked })}
                          className="w-4 h-4 accent-[#D9FF3F]"
                        />
                      </label>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleMoveHumanTeam(myUserId, "spectator")}
                          className={`h-8 rounded-lg text-[11px] font-bold border transition-colors ${
                            myTeam === "spectator"
                              ? "bg-white text-[#090A0D] border-white"
                              : "bg-[#131824] hover:bg-[#1B2233] border-white/10 text-[#C4CBD9]"
                          }`}
                        >
                          {myTeam === "spectator" ? "Spectating" : "Spectate Match"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowTacticalPitch((v) => !v)}
                          className={`h-8 rounded-lg text-[11px] font-bold border transition-colors ${
                            showTacticalPitch
                              ? "bg-[#D9FF3F]/15 border-[#D9FF3F]/45 text-[#D9FF3F]"
                              : "bg-[#131824] hover:bg-[#1B2233] border-white/10 text-[#C4CBD9]"
                          }`}
                        >
                          {showTacticalPitch ? "Hide Kickoff Pitch" : "Kickoff Pitch Map"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: ORANGE TEAM ROSTER */}
                <div className="rounded-2xl kh-surface overflow-hidden">
                  <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500" />
                  <div className="p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-orange-400 shadow-[0_0_10px_#FB923C]" />
                        <span className="font-fc text-sm tracking-[0.08em] text-white">
                          ORANGE TEAM ({lineup.orangeHumans.length + lineup.orangeBots.length}/{orangeSize})
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!isLeader || orangeSize <= 1}
                          onClick={() => setMatchConfig({ mode: formatMode(blueSize, orangeSize - 1) })}
                          className="w-6 h-6 rounded bg-[#271810] hover:bg-orange-500/30 disabled:opacity-30 text-orange-200 flex items-center justify-center"
                          aria-label="Decrease Orange Team Size"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-fc text-sm text-orange-300 w-5 text-center">{orangeSize}</span>
                        <button
                          type="button"
                          disabled={!isLeader || orangeSize >= 4}
                          onClick={() => setMatchConfig({ mode: formatMode(blueSize, orangeSize + 1) })}
                          className="w-6 h-6 rounded bg-[#271810] hover:bg-orange-500/30 disabled:opacity-30 text-orange-200 flex items-center justify-center"
                          aria-label="Increase Orange Team Size"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {lineup.orangeHumans.map((h) => (
                        <div
                          key={h.userId}
                          className="p-3 rounded-xl bg-orange-500/[0.08] border border-orange-400/30 flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold text-[#080A10] shrink-0"
                              style={{ backgroundColor: h.avatarColor || "#FB923C" }}
                            >
                              {h.displayName.slice(0, 1).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{h.displayName}</div>
                              <div className="text-[10px] font-semibold text-orange-300">Human</div>
                            </div>
                          </div>
                          <span className="text-[10px] font-bold text-emerald-400 shrink-0">Ready</span>
                        </div>
                      ))}

                      {lineup.orangeBots.map((botName, idx) => {
                        const isCustom = idx < effectiveOrangeBots.length;
                        return (
                          <div
                            key={`orange-bot-${botName}-${idx}`}
                            className="p-3 rounded-xl bg-[#141010] border border-white/[0.08] flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src="/assets/v3/icons/bot-core.png"
                                alt=""
                                className="w-8 h-8 rounded-lg object-contain shrink-0 bg-[#1B1310] p-0.5"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">{botName}</div>
                                <div className="text-[10px] text-[#9A8A84]">
                                  AI Bot · {isCustom ? "Custom Pick" : activeRank.label}
                                </div>
                              </div>
                            </div>
                            {isCustom && isLeader ? (
                              <button
                                type="button"
                                onClick={() => removeCustomBotAt("orange", idx)}
                                className="w-6 h-6 rounded-md bg-white/[0.05] hover:bg-rose-500/25 text-[#9AA3B5] hover:text-rose-200 flex items-center justify-center shrink-0"
                                title="Remove custom bot"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-[10px] font-mono text-[#6D7588] shrink-0">AUTO</span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleMoveHumanTeam(myUserId, "orange")}
                        className={`h-9 rounded-lg font-fc text-[11px] tracking-wider transition-colors ${
                          myTeam === "orange"
                            ? "bg-orange-500 text-white shadow-[0_0_16px_rgba(251,146,60,0.35)]"
                            : "bg-[#1A1514] hover:bg-[#241C1A] border border-white/10 text-[#C4CBD9]"
                        }`}
                      >
                        {myTeam === "orange" ? "ON ORANGE" : "JOIN ORANGE"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudioTab("bots")}
                        className="h-9 rounded-lg bg-[#1A1514] hover:bg-[#261D1B] border border-dashed border-orange-400/35 text-orange-300 text-[11px] font-bold flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Pick Bots</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Optional Collapsible Tactical Kickoff Pitch (keeps Studio ultra-clean by default!) */}
              {showTacticalPitch && (
                <div className="rounded-2xl kh-surface overflow-hidden">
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
              )}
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
