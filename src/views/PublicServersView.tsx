import { useEffect, useMemo, useState } from "react";
import {
  Cloud,
  Globe,
  Lock,
  Minus,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { ARENA_PRESETS, RANDOM_ALL_ARENA_KEY, getArenaDisplayName, getPresetBotsForMatch } from "../lib/catalog";
import {
  type DifficultyTier,
  type GameMode,
  type HardSubTier,
  type MatchMutators,
  type RLLobbyListing,
  type TeamSlot,
} from "../types/hub";

const CLOUD_PRESET_MODES: Array<{ mode: GameMode; label: string; blueBots: number; orangeBots: number }> = [
  { mode: "1v1", label: "1V1", blueBots: 0, orangeBots: 1 },
  { mode: "1v2", label: "1V2", blueBots: 0, orangeBots: 2 },
  { mode: "1v3", label: "1V3", blueBots: 0, orangeBots: 3 },
  { mode: "1v4", label: "1V4", blueBots: 0, orangeBots: 4 },
  { mode: "2v2", label: "2V2", blueBots: 1, orangeBots: 2 },
  { mode: "2v4", label: "2V4", blueBots: 1, orangeBots: 4 },
  { mode: "3v3", label: "3V3", blueBots: 2, orangeBots: 3 },
];

const CLOUD_RANKS: Array<{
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

const DEFAULT_CLOUD_MUTATORS: MatchMutators = {
  matchLength: "FiveMinutes",
  maxScore: "Unlimited",
  boostAmount: "NormalBoost",
  boostStrength: "One",
  gameSpeed: "Default",
  gravity: "Default",
  ballSize: "Default",
  ballType: "Default",
  ballBounciness: "Default",
  ballWeight: "Default",
  demolish: "Default",
  respawnTime: "ThreeSeconds",
  rumble: "Off",
  skipReplays: false,
};

function readCloudPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`kickoffhub:public:${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeCloudPref(key: string, value: unknown) {
  try {
    localStorage.setItem(`kickoffhub:public:${key}`, JSON.stringify(value));
  } catch {}
}

type PublicSubTab = "setup" | "cloud_bots" | "lobbies";

function CloudPillGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<[T, string]>;
  onChange: (val: T) => void;
}) {
  return (
    <div className="p-4 rounded-xl bg-[#0F131D] border border-[#1E2434] space-y-2.5">
      <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8B94A7]">
        {label}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([val, lbl]) => (
          <button
            key={val}
            type="button"
            onClick={() => onChange(val)}
            className={`h-8 px-3 rounded-lg font-fc text-xs tracking-wide transition-colors press-scale ${
              value === val
                ? "bg-[#D9FF3F] text-[#090A0D]"
                : "bg-[#161B28] text-[#B8C0D0] hover:text-white border border-[#242B3D]"
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PublicServersView() {
  const {
    rlLobbies,
    loadingLobbies,
    refreshRlLobbies,
    rocketHostServers,
    selectedRocketHostServer,
    setSelectedRocketHostServer,
    rocketHostBots,
    loadingCloud,
    refreshCloudServers,
    launching,
    launchPercent,
    launchMessage,
    inOfflineMatch,
    launchPublicCloudMatch,
    joinPublicLobby,
    stopOfflineMatch,
  } = useHubStore();

  const [subTab, setSubTab] = useState<PublicSubTab>(() => readCloudPref<PublicSubTab>("subTabV2", "setup"));
  const [query, setQuery] = useState("");
  const [rankFilter, setRankFilter] = useState<"all" | "ssl" | "gc" | "champ" | "diamond">("all");
  const [cloudBlueBotCount, setCloudBlueBotCount] = useState<number>(() =>
    readCloudPref<number>("cloudBlueBotCount", 1)
  );
  const [cloudOrangeBotCount, setCloudOrangeBotCount] = useState<number>(() =>
    readCloudPref<number>("cloudOrangeBotCount", 2)
  );
  const [cloudHostTeam, setCloudHostTeam] = useState<TeamSlot>(() =>
    readCloudPref<TeamSlot>("cloudHostTeam", "blue")
  );
  const [cloudDifficulty, setCloudDifficulty] = useState<DifficultyTier>(() =>
    readCloudPref<DifficultyTier>("cloudDifficulty", "hard")
  );
  const [cloudSubTier, setCloudSubTier] = useState<HardSubTier>(() =>
    readCloudPref<HardSubTier>("cloudSubTier", "ssl")
  );
  const [cloudArena, setCloudArena] = useState<string>(() =>
    readCloudPref<string>("cloudArena", RANDOM_ALL_ARENA_KEY)
  );
  const [cloudBlueCustom, setCloudBlueCustom] = useState<string[]>(() =>
    readCloudPref<string[]>("cloudBlueCustom", [])
  );
  const [cloudOrangeCustom, setCloudOrangeCustom] = useState<string[]>(() =>
    readCloudPref<string[]>("cloudOrangeCustom", [])
  );
  const [cloudMutators, setCloudMutators] = useState<MatchMutators>(() => ({
    ...DEFAULT_CLOUD_MUTATORS,
    ...readCloudPref<Partial<MatchMutators>>("cloudMutators", {}),
  }));
  const [passwords, setPasswords] = useState<Record<string, string>>({});

  useEffect(() => writeCloudPref("subTabV2", subTab), [subTab]);
  useEffect(() => writeCloudPref("cloudBlueBotCount", cloudBlueBotCount), [cloudBlueBotCount]);
  useEffect(() => writeCloudPref("cloudOrangeBotCount", cloudOrangeBotCount), [cloudOrangeBotCount]);
  useEffect(() => writeCloudPref("cloudHostTeam", cloudHostTeam), [cloudHostTeam]);
  useEffect(() => writeCloudPref("cloudDifficulty", cloudDifficulty), [cloudDifficulty]);
  useEffect(() => writeCloudPref("cloudSubTier", cloudSubTier), [cloudSubTier]);
  useEffect(() => writeCloudPref("cloudArena", cloudArena), [cloudArena]);
  useEffect(() => writeCloudPref("cloudBlueCustom", cloudBlueCustom), [cloudBlueCustom]);
  useEffect(() => writeCloudPref("cloudOrangeCustom", cloudOrangeCustom), [cloudOrangeCustom]);
  useEffect(() => writeCloudPref("cloudMutators", cloudMutators), [cloudMutators]);

  useEffect(() => {
    refreshRlLobbies();
    if (rocketHostServers.length === 0) {
      refreshCloudServers();
    }
  }, [refreshRlLobbies, refreshCloudServers, rocketHostServers.length]);

  const filteredLobbies = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rlLobbies.filter((l) => {
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.map.toLowerCase().includes(q) ||
        l.ipAddress.includes(q) ||
        String(l.port).includes(q) ||
        (l.description || "").toLowerCase().includes(q)
      );
    });
  }, [rlLobbies, query]);

  const filteredCloudBots = useMemo(() => {
    const q = query.trim().toLowerCase();
    const order = { ssl: 0, gc: 1, champ: 2, diamond: 3 };
    return rocketHostBots
      .filter((b) => {
        if (rankFilter !== "all" && b.subTier !== rankFilter) return false;
        if (!q) return true;
        return (
          b.displayName.toLowerCase().includes(q) ||
          b.name.toLowerCase().includes(q) ||
          b.developer.toLowerCase().includes(q) ||
          b.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rd = (order[a.subTier] ?? 9) - (order[b.subTier] ?? 9);
        return rd !== 0 ? rd : a.displayName.localeCompare(b.displayName);
      });
  }, [rocketHostBots, rankFilter, query]);

  const activeServer = rocketHostServers.find((s) => s.address === selectedRocketHostServer);
  const humanBlue = cloudHostTeam === "blue" ? 1 : 0;
  const humanOrange = cloudHostTeam === "orange" ? 1 : 0;
  const effectiveBlueSize = Math.max(1, Math.min(4, humanBlue + cloudBlueBotCount));
  const effectiveOrangeSize = Math.max(1, Math.min(4, Math.max(1, humanOrange + cloudOrangeBotCount)));
  const effectiveMode = `${effectiveBlueSize}v${effectiveOrangeSize}` as GameMode;

  const activeRank =
    CLOUD_RANKS.find((r) =>
      cloudDifficulty === "easy"
        ? r.id === "diamond"
        : cloudDifficulty === "medium"
          ? r.id === "champ"
          : cloudSubTier === "ssl"
            ? r.id === "ssl"
            : r.id === "gc"
    ) || CLOUD_RANKS[3];

  const activeCloudMutatorCount = useMemo(() => {
    let c = 0;
    if (cloudMutators.matchLength !== "FiveMinutes") c++;
    if (cloudMutators.maxScore !== "Unlimited") c++;
    if (cloudMutators.boostAmount !== "NormalBoost") c++;
    if (cloudMutators.boostStrength && cloudMutators.boostStrength !== "One") c++;
    if (cloudMutators.gameSpeed !== "Default") c++;
    if (cloudMutators.gravity && cloudMutators.gravity !== "Default") c++;
    if (cloudMutators.ballSize && cloudMutators.ballSize !== "Default") c++;
    if (cloudMutators.ballType && cloudMutators.ballType !== "Default") c++;
    if (cloudMutators.ballBounciness && cloudMutators.ballBounciness !== "Default") c++;
    if (cloudMutators.ballWeight && cloudMutators.ballWeight !== "Default") c++;
    if (cloudMutators.demolish && cloudMutators.demolish !== "Default") c++;
    if (cloudMutators.respawnTime && cloudMutators.respawnTime !== "ThreeSeconds") c++;
    if (cloudMutators.rumble && cloudMutators.rumble !== "Off") c++;
    return c;
  }, [cloudMutators]);

  const addCloudBotToSide = (botName: string, side: "blue" | "orange") => {
    if (side === "blue") {
      const targetCount = Math.max(1, cloudBlueBotCount);
      if (cloudBlueBotCount === 0) setCloudBlueBotCount(1);
      setCloudBlueCustom((prev) => [...prev, botName].slice(-targetCount));
    } else {
      const targetCount = Math.max(1, cloudOrangeBotCount);
      if (cloudOrangeBotCount === 0) setCloudOrangeBotCount(1);
      setCloudOrangeCustom((prev) => [...prev, botName].slice(-targetCount));
    }
  };

  const handleLaunchCloud = (orangeOverride?: string) => {
    const autoBlue =
      cloudBlueBotCount > 0
        ? getPresetBotsForMatch(
            cloudDifficulty,
            cloudSubTier,
            "rockethost",
            cloudBlueBotCount,
            rocketHostBots,
            effectiveMode
          )
        : [];
    const autoOrange =
      cloudOrangeBotCount > 0
        ? getPresetBotsForMatch(
            cloudDifficulty,
            cloudSubTier,
            "rockethost",
            cloudOrangeBotCount,
            rocketHostBots,
            effectiveMode
          )
        : [];

    const blueBots =
      cloudBlueBotCount <= 0
        ? []
        : Array.from({ length: cloudBlueBotCount }, (_, i) => cloudBlueCustom[i] || autoBlue[i] || "Wisp");
    const orangeBots =
      cloudOrangeBotCount <= 0
        ? []
        : orangeOverride
          ? Array.from({ length: cloudOrangeBotCount }, () => orangeOverride)
          : Array.from({ length: cloudOrangeBotCount }, (_, i) => cloudOrangeCustom[i] || autoOrange[i] || "Wisp");

    launchPublicCloudMatch({
      mode: effectiveMode,
      difficulty: cloudDifficulty,
      hardSubTier: cloudSubTier,
      arena: cloudArena,
      blueBots,
      orangeBots,
      serverAddress: selectedRocketHostServer,
      mutators: cloudMutators,
      hostTeam: cloudHostTeam,
    });
  };

  const handleJoinLobby = (lobby: RLLobbyListing) => {
    const pw = passwords[lobby.id] || "";
    joinPublicLobby(lobby, pw);
  };

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-[#090A0D]">
      {/* Top Studio Navigation */}
      <div className="px-8 py-4 border-b border-[#1E222E] bg-[#0B0C10] flex items-center justify-between gap-4 flex-wrap shrink-0">
        <div className="flex items-center gap-4 flex-wrap">
          <h1 className="font-fc text-3xl text-white tracking-[-0.03em]">PUBLIC CLOUD</h1>

          <div className="inline-flex p-1 rounded-xl bg-[#121621] border border-[#22283A] gap-1">
            {(
              [
                { id: "setup" as PublicSubTab, label: `MATCH & MUTATORS${activeCloudMutatorCount > 0 ? ` (${activeCloudMutatorCount})` : ""}`, Icon: SlidersHorizontal },
                { id: "cloud_bots" as PublicSubTab, label: `CLOUD BOTS (${rocketHostBots.length})`, Icon: Cloud },
                { id: "lobbies" as PublicSubTab, label: `LIVE SERVERS (${rlLobbies.length})`, Icon: Globe },
              ]
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`h-9 px-4 rounded-lg font-fc text-xs tracking-wider flex items-center gap-2 transition-colors press-scale ${
                  subTab === id
                    ? "bg-[#D9FF3F] text-[#090A0D]"
                    : "text-[#9AA3B5] hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            refreshRlLobbies();
            refreshCloudServers();
          }}
          className="h-9 px-3.5 rounded-lg bg-[#151A26] hover:bg-[#1E2538] border border-[#252D40] text-xs font-medium text-white flex items-center gap-2 press-scale"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#D9FF3F] ${loadingCloud || loadingLobbies ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto px-8 py-6">
        <div className="max-w-6xl mx-auto space-y-6">
          {subTab === "setup" && (
            <>
              {/* Top 3 Core Match Settings Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Teams & Bots */}
                <div className="p-5 rounded-2xl bg-[#0F131D] border border-[#1E2434] space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8B94A7]">
                      Team &amp; Bot Counts
                    </span>
                    <span className="font-fc text-sm text-[#D9FF3F]">{effectiveMode.toUpperCase()}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-[#0B1220] border border-sky-500/35 flex items-center justify-between">
                      <button
                        type="button"
                        disabled={cloudBlueBotCount <= 0}
                        onClick={() => setCloudBlueBotCount((v) => Math.max(0, v - 1))}
                        className="w-7 h-7 rounded-md bg-[#162136] text-sky-200 disabled:opacity-30 flex items-center justify-center"
                        aria-label="Fewer Blue bots"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <div className="text-center">
                        <div className="text-[9px] font-fc text-sky-300">BLUE BOTS</div>
                        <div className="font-fc text-xl text-white leading-none">{cloudBlueBotCount}</div>
                      </div>
                      <button
                        type="button"
                        disabled={cloudBlueBotCount >= 4}
                        onClick={() => setCloudBlueBotCount((v) => Math.min(4, v + 1))}
                        className="w-7 h-7 rounded-md bg-[#162136] text-sky-200 disabled:opacity-30 flex items-center justify-center"
                        aria-label="More Blue bots"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="p-3 rounded-xl bg-[#1C120C] border border-orange-500/35 flex items-center justify-between">
                      <button
                        type="button"
                        disabled={cloudOrangeBotCount <= 0}
                        onClick={() => setCloudOrangeBotCount((v) => Math.max(0, v - 1))}
                        className="w-7 h-7 rounded-md bg-[#2E1B11] text-orange-200 disabled:opacity-30 flex items-center justify-center"
                        aria-label="Fewer Orange bots"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <div className="text-center">
                        <div className="text-[9px] font-fc text-orange-300">ORANGE BOTS</div>
                        <div className="font-fc text-xl text-white leading-none">{cloudOrangeBotCount}</div>
                      </div>
                      <button
                        type="button"
                        disabled={cloudOrangeBotCount >= 4}
                        onClick={() => setCloudOrangeBotCount((v) => Math.min(4, v + 1))}
                        className="w-7 h-7 rounded-md bg-[#2E1B11] text-orange-200 disabled:opacity-30 flex items-center justify-center"
                        aria-label="More Orange bots"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {CLOUD_PRESET_MODES.map((p) => {
                      const active = cloudBlueBotCount === p.blueBots && cloudOrangeBotCount === p.orangeBots;
                      return (
                        <button
                          key={p.mode}
                          type="button"
                          onClick={() => {
                            setCloudBlueBotCount(p.blueBots);
                            setCloudOrangeBotCount(p.orangeBots);
                          }}
                          className={`h-7 px-2.5 rounded-md font-fc text-[11px] transition-colors ${
                            active
                              ? "bg-[#D9FF3F] text-[#090A0D]"
                              : "bg-[#151A26] text-[#9AA3B5] hover:text-white"
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Rank & Your Team */}
                <div className="p-5 rounded-2xl bg-[#0F131D] border border-[#1E2434] space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8B94A7]">
                      Cloud Bot Skill &amp; Side
                    </span>
                    <span className="font-fc text-xs text-white">{activeRank.label.toUpperCase()}</span>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {CLOUD_RANKS.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setCloudDifficulty(r.difficulty);
                          setCloudSubTier(r.hardSubTier);
                        }}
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
                    ).map(([t, lbl]) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setCloudHostTeam(t)}
                        className={`h-8 rounded-lg font-fc text-[10px] tracking-wider transition-colors ${
                          cloudHostTeam === t
                            ? t === "blue"
                              ? "bg-sky-500 text-white"
                              : t === "orange"
                                ? "bg-orange-500 text-white"
                                : "bg-white text-[#090A0D]"
                            : "bg-[#161B28] text-[#9AA3B5] hover:text-white"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Region & Arena */}
                <div className="p-5 rounded-2xl bg-[#0F131D] border border-[#1E2434] space-y-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8B94A7]">
                    Cloud Region &amp; Arena
                  </div>

                  <select
                    value={selectedRocketHostServer}
                    onChange={(e) => setSelectedRocketHostServer(e.target.value)}
                    aria-label="Cloud Server Region"
                    className="w-full h-10 px-3 rounded-lg bg-[#161B28] border border-[#252D40] text-xs font-medium text-white focus:outline-none focus:border-[#D9FF3F]"
                  >
                    {rocketHostServers.length === 0 ? (
                      <option value="">Loading regions...</option>
                    ) : (
                      rocketHostServers.map((s) => (
                        <option key={s.address} value={s.address} className="bg-[#0E1015]">
                          {s.location} {s.latencyMs !== null ? `(${s.latencyMs}ms)` : ""}
                        </option>
                      ))
                    )}
                  </select>

                  <select
                    value={cloudArena}
                    onChange={(e) => setCloudArena(e.target.value)}
                    aria-label="Cloud Arena"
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
                </div>
              </div>

              {/* Selected Custom Cloud Bots Strip */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#0D131E] border border-sky-500/25 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-fc text-xs text-sky-300">BLUE BOTS:</span>
                    {cloudBlueCustom.length === 0 ? (
                      <span className="text-xs text-[#7D8599]">Auto ({activeRank.label})</span>
                    ) : (
                      cloudBlueCustom.map((b, i) => (
                        <button
                          key={`${b}-${i}`}
                          type="button"
                          onClick={() => setCloudBlueCustom((p) => p.filter((_, idx) => idx !== i))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/15 border border-sky-400/35 text-xs text-sky-200 hover:bg-rose-500/25"
                        >
                          <span>{b}</span>
                          <X className="w-3 h-3" />
                        </button>
                      ))
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubTab("cloud_bots")}
                    className="text-xs font-fc text-[#D9FF3F] hover:underline"
                  >
                    + PICK BOTS
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-[#18110D] border border-orange-500/25 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-fc text-xs text-orange-300">ORANGE BOTS:</span>
                    {cloudOrangeCustom.length === 0 ? (
                      <span className="text-xs text-[#7D8599]">Auto ({activeRank.label})</span>
                    ) : (
                      cloudOrangeCustom.map((b, i) => (
                        <button
                          key={`${b}-${i}`}
                          type="button"
                          onClick={() => setCloudOrangeCustom((p) => p.filter((_, idx) => idx !== i))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-orange-500/15 border border-orange-400/35 text-xs text-orange-200 hover:bg-rose-500/25"
                        >
                          <span>{b}</span>
                          <X className="w-3 h-3" />
                        </button>
                      ))
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubTab("cloud_bots")}
                    className="text-xs font-fc text-[#D9FF3F] hover:underline"
                  >
                    + PICK BOTS
                  </button>
                </div>
              </div>

              {/* Full Real RocketHost Cloud Mutators */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-fc text-xl text-white tracking-wide">CLOUD MATCH MUTATORS</h2>
                  <button
                    type="button"
                    onClick={() => setCloudMutators(DEFAULT_CLOUD_MUTATORS)}
                    className="h-8 px-3 rounded-lg bg-[#161B28] hover:bg-[#20273A] border border-[#283044] text-xs font-fc text-[#D7DCE7] flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#D9FF3F]" />
                    <span>RESET</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <CloudPillGroup
                    label="Match Length"
                    value={cloudMutators.matchLength}
                    options={[
                      ["FiveMinutes", "5 Min"],
                      ["TenMinutes", "10 Min"],
                      ["TwentyMinutes", "20 Min"],
                      ["Unlimited", "Unlimited"],
                    ]}
                    onChange={(matchLength) => setCloudMutators((m) => ({ ...m, matchLength }))}
                  />
                  <CloudPillGroup
                    label="Max Score"
                    value={cloudMutators.maxScore}
                    options={[
                      ["Unlimited", "Unlimited"],
                      ["OneGoal", "1 Goal"],
                      ["ThreeGoals", "3 Goals"],
                      ["FiveGoals", "5 Goals"],
                      ["TenGoals", "10 Goals"],
                    ]}
                    onChange={(maxScore) => setCloudMutators((m) => ({ ...m, maxScore }))}
                  />
                  <CloudPillGroup
                    label="Boost Amount"
                    value={cloudMutators.boostAmount}
                    options={[
                      ["NormalBoost", "Default"],
                      ["UnlimitedBoost", "Unlimited"],
                      ["SlowRecharge", "Slow Recharge"],
                      ["RapidRecharge", "Fast Recharge"],
                      ["NoBoost", "No Boost"],
                    ]}
                    onChange={(boostAmount) => setCloudMutators((m) => ({ ...m, boostAmount }))}
                  />
                  <CloudPillGroup
                    label="Boost Strength"
                    value={cloudMutators.boostStrength || "One"}
                    options={[
                      ["One", "1x"],
                      ["OneAndAHalf", "1.5x"],
                      ["Two", "2x"],
                      ["Ten", "10x"],
                    ]}
                    onChange={(boostStrength) => setCloudMutators((m) => ({ ...m, boostStrength }))}
                  />
                  <CloudPillGroup
                    label="Game Speed"
                    value={cloudMutators.gameSpeed}
                    options={[
                      ["Default", "Default"],
                      ["SloMo", "Slo-Mo"],
                      ["TimeWarp", "Time Warp"],
                    ]}
                    onChange={(gameSpeed) => setCloudMutators((m) => ({ ...m, gameSpeed }))}
                  />
                  <CloudPillGroup
                    label="Gravity"
                    value={cloudMutators.gravity || "Default"}
                    options={[
                      ["Default", "Default"],
                      ["Low", "Low"],
                      ["High", "High"],
                      ["SuperHigh", "Super High"],
                    ]}
                    onChange={(gravity) => setCloudMutators((m) => ({ ...m, gravity }))}
                  />
                  <CloudPillGroup
                    label="Ball Size & Type"
                    value={cloudMutators.ballSize || "Default"}
                    options={[
                      ["Default", "Default Size"],
                      ["Small", "Small"],
                      ["Large", "Large"],
                      ["Gigantic", "Gigantic"],
                    ]}
                    onChange={(ballSize) => setCloudMutators((m) => ({ ...m, ballSize }))}
                  />
                  <CloudPillGroup
                    label="Ball Shape"
                    value={cloudMutators.ballType || "Default"}
                    options={[
                      ["Default", "Soccar"],
                      ["Cube", "Cube"],
                      ["Puck", "Puck"],
                      ["Basketball", "Hoops Ball"],
                    ]}
                    onChange={(ballType) => setCloudMutators((m) => ({ ...m, ballType }))}
                  />
                  <CloudPillGroup
                    label="Ball Bounciness"
                    value={cloudMutators.ballBounciness || "Default"}
                    options={[
                      ["Default", "Default"],
                      ["Low", "Low"],
                      ["High", "High"],
                      ["SuperHigh", "Super High"],
                    ]}
                    onChange={(ballBounciness) => setCloudMutators((m) => ({ ...m, ballBounciness }))}
                  />
                  <CloudPillGroup
                    label="Demolish & Rumble"
                    value={cloudMutators.demolish || "Default"}
                    options={[
                      ["Default", "Default Demos"],
                      ["Disabled", "No Demos"],
                      ["FriendlyFire", "Friendly Fire"],
                      ["OnContact", "On Contact"],
                    ]}
                    onChange={(demolish) => setCloudMutators((m) => ({ ...m, demolish }))}
                  />
                  <CloudPillGroup
                    label="Rumble Items"
                    value={cloudMutators.rumble || "Off"}
                    options={[
                      ["Off", "Off"],
                      ["DefaultRumble", "Rumble"],
                      ["Slow", "Slow"],
                      ["SpringLoaded", "Spring"],
                      ["SpikesOnly", "Spikes Only"],
                    ]}
                    onChange={(rumble) => setCloudMutators((m) => ({ ...m, rumble }))}
                  />
                  <CloudPillGroup
                    label="Respawn Time"
                    value={cloudMutators.respawnTime || "ThreeSeconds"}
                    options={[
                      ["ThreeSeconds", "3s"],
                      ["TwoSeconds", "2s"],
                      ["OneSecond", "1s"],
                      ["DisableGoalReset", "No Goal Reset"],
                    ]}
                    onChange={(respawnTime) => setCloudMutators((m) => ({ ...m, respawnTime }))}
                  />
                </div>
              </div>
            </>
          )}

          {subTab === "cloud_bots" && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="inline-flex p-1 rounded-lg bg-[#121621] border border-[#22283A] gap-1">
                  {(["all", "ssl", "gc", "champ", "diamond"] as const).map((rf) => (
                    <button
                      key={rf}
                      type="button"
                      onClick={() => setRankFilter(rf)}
                      className={`h-8 px-3.5 rounded-md font-fc text-xs tracking-wider ${
                        rankFilter === rf ? "bg-[#D9FF3F] text-[#090A0D]" : "text-[#8B94A7] hover:text-white"
                      }`}
                    >
                      {rf.toUpperCase()}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#6D7588] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search cloud bots..."
                    className="h-9 pl-8 pr-3 w-56 rounded-lg bg-[#121621] border border-[#22283A] text-xs text-white placeholder:text-[#636C80] focus:outline-none focus:border-[#D9FF3F]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredCloudBots.map((bot) => (
                  <div
                    key={bot.name}
                    className="p-5 rounded-xl bg-[#0F131D] border border-[#1E2434] hover:border-[#323C56] flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-fc text-lg text-white truncate">{bot.displayName}</div>
                          <div className="text-[11px] text-[#7D8599] truncate">by {bot.developer}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-[#D9FF3F]/15 text-[#D9FF3F] font-fc text-[10px]">
                          {bot.subTier.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-xs text-[#9AA3B5] line-clamp-2 leading-relaxed">
                        {bot.description || "0% CPU RocketHost cloud neural bot."}
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => addCloudBotToSide(bot.name, "blue")}
                        className="h-8 rounded-lg bg-sky-500/15 hover:bg-sky-500 border border-sky-400/35 text-sky-200 hover:text-white font-fc text-[11px] transition-colors"
                      >
                        + BLUE
                      </button>
                      <button
                        type="button"
                        onClick={() => addCloudBotToSide(bot.name, "orange")}
                        className="h-8 rounded-lg bg-orange-500/15 hover:bg-orange-500 border border-orange-400/35 text-orange-200 hover:text-white font-fc text-[11px] transition-colors"
                      >
                        + ORANGE
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLaunchCloud(bot.name)}
                        className="h-8 rounded-lg bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-[11px] transition-colors"
                      >
                        PLAY
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subTab === "lobbies" && (
            <div className="space-y-4">
              <div className="relative max-w-sm">
                <Search className="w-3.5 h-3.5 text-[#6D7588] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search live public servers..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#121621] border border-[#22283A] text-xs text-white placeholder:text-[#636C80] focus:outline-none focus:border-[#D9FF3F]"
                />
              </div>

              {filteredLobbies.length === 0 ? (
                <div className="p-12 rounded-2xl border border-[#1E2434] bg-[#0F131D] text-center space-y-2">
                  <div className="font-fc text-lg text-white">NO PUBLIC SERVERS ONLINE RIGHT NOW</div>
                  <p className="text-xs text-[#8B94A7]">
                    Host your own 0% CPU RocketHost cloud match in the Match &amp; Mutators tab.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredLobbies.map((lobby) => (
                    <div
                      key={lobby.id}
                      className="p-5 rounded-xl bg-[#0F131D] border border-[#1E2434] flex items-center justify-between gap-4 flex-wrap"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-fc text-base text-white truncate">{lobby.name}</span>
                          {lobby.hasPassword && <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        </div>
                        <div className="text-xs text-[#8B94A7] flex items-center gap-2 font-mono-num">
                          <span>{lobby.map}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-emerald-300">
                            <Users className="w-3 h-3" />
                            {lobby.playerCount} online
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {lobby.hasPassword && (
                          <input
                            type="password"
                            placeholder="Password"
                            value={passwords[lobby.id] || ""}
                            onChange={(e) => setPasswords((p) => ({ ...p, [lobby.id]: e.target.value }))}
                            className="h-9 w-28 px-2.5 rounded-lg bg-[#161B28] border border-[#252D40] text-xs text-white"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => handleJoinLobby(lobby)}
                          className="h-9 px-4 rounded-lg bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-xs tracking-wider"
                        >
                          JOIN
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

      {/* Sticky Bottom Host Cloud Match Bar */}
      <div className="px-8 py-4 border-t border-[#1E222E] bg-[#0B0D14] flex items-center justify-between gap-4 flex-wrap shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap text-xs">
          <span className="font-fc text-base text-white">{effectiveMode.toUpperCase()}</span>
          <span className="px-2.5 py-1 rounded-md bg-[#161B28] border border-[#242B3D] text-[#D7DCE7] font-mono-num">
            {activeRank.label}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-[#161B28] border border-[#242B3D] text-[#D7DCE7]">
            {cloudArena === RANDOM_ALL_ARENA_KEY
              ? `Auto-Rotate (${ARENA_PRESETS.length})`
              : getArenaDisplayName(cloudArena)}
          </span>
          {activeServer && (
            <span className="px-2.5 py-1 rounded-md bg-[#161B28] border border-[#242B3D] text-emerald-300 font-mono-num">
              {activeServer.location}
              {activeServer.latencyMs !== null ? ` · ${activeServer.latencyMs}ms` : ""}
            </span>
          )}
          {activeCloudMutatorCount > 0 && (
            <span className="px-2.5 py-1 rounded-md bg-[#D9FF3F]/15 border border-[#D9FF3F]/40 text-[#D9FF3F] font-fc">
              {activeCloudMutatorCount} MUTATOR{activeCloudMutatorCount === 1 ? "" : "S"}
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
                  {launchMessage || "ALLOCATING CLOUD..."}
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
              <span>LEAVE CLOUD MATCH</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleLaunchCloud()}
              className="w-full h-11 rounded-lg bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-sm tracking-wider flex items-center justify-center gap-2 shadow-[0_8px_22px_rgba(217,255,63,0.2)] press-scale"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>HOST CLOUD {effectiveMode.toUpperCase()} · {activeRank.short}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
