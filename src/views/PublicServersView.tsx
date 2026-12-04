import { useEffect, useMemo, useState } from "react";
import {
  Cloud,
  Globe,
  Lock,
  Play,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { ARENA_PRESETS, RANDOM_ALL_ARENA_KEY, getPresetBotsForMatch } from "../lib/catalog";
import {
  type DifficultyTier,
  type GameMode,
  type HardSubTier,
  type RLLobbyListing,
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
  difficulty: DifficultyTier;
  hardSubTier: HardSubTier;
}> = [
  { id: "diamond", short: "DIA", difficulty: "easy", hardSubTier: "gc" },
  { id: "champ", short: "CHP", difficulty: "medium", hardSubTier: "gc" },
  { id: "gc", short: "GC", difficulty: "hard", hardSubTier: "gc" },
  { id: "ssl", short: "SSL", difficulty: "hard", hardSubTier: "ssl" },
];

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

type PublicSubTab = "lobbies" | "cloud_bots";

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

  const [subTab, setSubTab] = useState<PublicSubTab>(() => readCloudPref<PublicSubTab>("subTab", "lobbies"));
  const [query, setQuery] = useState("");
  const [rankFilter, setRankFilter] = useState<"all" | "ssl" | "gc" | "champ" | "diamond">("all");
  const [cloudMode, setCloudMode] = useState<GameMode>(() => readCloudPref<GameMode>("cloudMode", "2v2"));
  const [cloudBlueBotCount, setCloudBlueBotCount] = useState<number>(() =>
    readCloudPref<number>("cloudBlueBotCount", 1)
  );
  const [cloudOrangeBotCount, setCloudOrangeBotCount] = useState<number>(() =>
    readCloudPref<number>("cloudOrangeBotCount", 2)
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
  const [selectedBot, setSelectedBot] = useState<string>(() => readCloudPref<string>("selectedBot", ""));
  const [passwords, setPasswords] = useState<Record<string, string>>({});

  useEffect(() => {
    writeCloudPref("subTab", subTab);
  }, [subTab]);
  useEffect(() => {
    writeCloudPref("cloudMode", cloudMode);
  }, [cloudMode]);
  useEffect(() => {
    writeCloudPref("cloudBlueBotCount", cloudBlueBotCount);
  }, [cloudBlueBotCount]);
  useEffect(() => {
    writeCloudPref("cloudOrangeBotCount", cloudOrangeBotCount);
  }, [cloudOrangeBotCount]);
  useEffect(() => {
    writeCloudPref("cloudDifficulty", cloudDifficulty);
  }, [cloudDifficulty]);
  useEffect(() => {
    writeCloudPref("cloudSubTier", cloudSubTier);
  }, [cloudSubTier]);
  useEffect(() => {
    writeCloudPref("cloudArena", cloudArena);
  }, [cloudArena]);
  useEffect(() => {
    writeCloudPref("selectedBot", selectedBot);
  }, [selectedBot]);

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
  const effectiveBlueSize = Math.max(1, Math.min(4, 1 + cloudBlueBotCount));
  const effectiveOrangeSize = Math.max(1, Math.min(4, Math.max(1, cloudOrangeBotCount)));
  const effectiveMode = `${effectiveBlueSize}v${effectiveOrangeSize}` as GameMode;

  const handleLaunchCloud = (botOverride?: string) => {
    const bot = botOverride ?? selectedBot;
    const orangeBots =
      cloudOrangeBotCount <= 0
        ? []
        : bot
          ? Array.from({ length: cloudOrangeBotCount }, () => bot)
          : getPresetBotsForMatch(
              cloudDifficulty,
              cloudSubTier,
              "rockethost",
              cloudOrangeBotCount,
              rocketHostBots,
              effectiveMode
            );
    const blueBots =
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

    launchPublicCloudMatch({
      mode: effectiveMode,
      difficulty: cloudDifficulty,
      hardSubTier: cloudSubTier,
      arena: cloudArena,
      blueBots,
      orangeBots,
      serverAddress: selectedRocketHostServer,
    });
  };

  const handleJoinLobby = (lobby: RLLobbyListing) => {
    const pw = passwords[lobby.id] || "";
    joinPublicLobby(lobby, pw);
  };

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

  return (
    <div className="h-full w-full grid grid-cols-1 lg:grid-cols-[344px_1fr] overflow-hidden bg-[#090A0D]">
      {/* LEFT CONTROL RAIL — Public Cloud Quick Host */}
      <aside className="h-full border-r border-[#1E222E] bg-[#0E1015] flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto divide-y divide-[#1A1E29]">
          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300">
                Public Servers &amp; Cloud
              </span>
              <span className="font-mono-num text-[10px] text-[#7D8599]">NO-EAC</span>
            </div>
            <p className="text-[11px] text-[#9AA3B5] leading-relaxed">
              Browse live BakkesMod / RLLobby servers or spin up a 0% CPU RocketHost cloud match.
              Matches here are <span className="text-amber-200 font-medium">publicly listed</span> — use{" "}
              <span className="text-emerald-300 font-medium">PLAY</span> for 100% locked private lobbies.
            </p>
          </div>

          <div className="p-5 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7D8599]">
              Quick Cloud Bot Match
            </div>

            <div className="grid grid-cols-4 gap-1">
              {CLOUD_PRESET_MODES.map((p) => {
                const active = cloudBlueBotCount === p.blueBots && cloudOrangeBotCount === p.orangeBots;
                return (
                  <button
                    key={p.mode}
                    type="button"
                    onClick={() => {
                      setCloudMode(p.mode);
                      setCloudBlueBotCount(p.blueBots);
                      setCloudOrangeBotCount(p.orangeBots);
                    }}
                    className={`h-8 rounded text-xs font-fc tracking-wide transition-colors press-scale ${
                      active
                        ? "bg-[#D9FF3F] text-[#090A0D]"
                        : "bg-[#151821] text-[#9AA3B5] hover:bg-[#1E222E] hover:text-white"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {/* Independent Team Bot Counts (1v3, 1v4, 2v4, custom asymmetric setups) */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded bg-[#121621] border border-[#232A3C] px-2.5 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                  Blue Bots (Teammates)
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setCloudBlueBotCount((c) => Math.max(0, c - 1))}
                    className="w-7 h-7 rounded bg-[#1B2030] hover:bg-[#262E44] text-white font-bold text-sm"
                  >
                    –
                  </button>
                  <span className="font-mono-num text-sm font-bold text-white">{cloudBlueBotCount}</span>
                  <button
                    type="button"
                    onClick={() => setCloudBlueBotCount((c) => Math.min(3, c + 1))}
                    className="w-7 h-7 rounded bg-[#1B2030] hover:bg-[#262E44] text-white font-bold text-sm"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="rounded bg-[#121621] border border-[#232A3C] px-2.5 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-orange-400">
                  Orange Bots (Opponents)
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setCloudOrangeBotCount((c) => Math.max(0, c - 1))}
                    className="w-7 h-7 rounded bg-[#1B2030] hover:bg-[#262E44] text-white font-bold text-sm"
                  >
                    –
                  </button>
                  <span className="font-mono-num text-sm font-bold text-white">{cloudOrangeBotCount}</span>
                  <button
                    type="button"
                    onClick={() => setCloudOrangeBotCount((c) => Math.min(4, c + 1))}
                    className="w-7 h-7 rounded bg-[#1B2030] hover:bg-[#262E44] text-white font-bold text-sm"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {CLOUD_RANKS.map((r) => {
                const active = activeRank.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setCloudDifficulty(r.difficulty);
                      setCloudSubTier(r.hardSubTier);
                      setSelectedBot("");
                    }}
                    className={`h-8 rounded text-[11px] font-fc border transition-colors press-scale ${
                      active
                        ? "bg-white text-[#090A0D] border-white"
                        : "bg-[#151821] border-[#242937] text-[#9AA3B5] hover:text-white"
                    }`}
                  >
                    {r.short}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={cloudArena}
                onChange={(e) => setCloudArena(e.target.value)}
                className="h-9 px-2.5 rounded bg-[#151821] border border-[#242937] text-xs text-white focus:outline-none focus:border-[#D9FF3F]"
              >
                <option value={RANDOM_ALL_ARENA_KEY} className="bg-[#0E1015]">
                  All Arenas (Auto-Rotate · {ARENA_PRESETS.length})
                </option>
                {ARENA_PRESETS.map((a) => (
                  <option key={a.upk} value={a.upk} className="bg-[#0E1015]">
                    {a.name}
                  </option>
                ))}
              </select>

              <select
                value={selectedRocketHostServer}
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
            </div>

            {selectedBot && (
              <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#151821] border border-[#242937] text-xs">
                <span className="text-[#9AA3B5] truncate">
                  Bot: <span className="text-white font-semibold">{selectedBot}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedBot("")}
                  className="text-[#7D8599] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Primary Button with Left-to-Right 0-100% Loader */}
        <div className="p-5 border-t border-[#1E222E] bg-[#0B0C10] space-y-2.5 shrink-0">
          {launching ? (
            <div className="relative w-full h-12 rounded bg-[#151821] border border-[#2A3042] overflow-hidden select-none">
              <div
                className="absolute inset-y-0 left-0 bg-[#D9FF3F] transition-[width] duration-300 ease-out"
                style={{ width: `${Math.max(4, launchPercent)}%` }}
              />
              <div className="relative z-10 h-full flex items-center justify-between px-4 font-fc text-sm tracking-wide">
                <span className={launchPercent > 45 ? "text-[#090A0D]" : "text-white"}>
                  LOADING SERVER...
                </span>
                <span className={`font-mono-num font-bold ${launchPercent > 75 ? "text-[#090A0D]" : "text-[#D9FF3F]"}`}>
                  {launchPercent}%
                </span>
              </div>
            </div>
          ) : inOfflineMatch ? (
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
              onClick={() => handleLaunchCloud()}
              className="w-full h-12 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-sm tracking-wide flex items-center justify-center gap-2 press-scale"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                HOST CLOUD {1 + cloudBlueBotCount}V{cloudOrangeBotCount} · {selectedBot || activeRank.short}
              </span>
            </button>
          )}

          <div className="flex items-center justify-between text-[11px] text-[#6D7588]">
            <span className="truncate">
              {launching && launchMessage
                ? launchMessage
                : "Public RocketHost · Listed on BakkesMod RLLobby"}
            </span>
            {activeServer?.latencyMs && (
              <span className="font-mono-num shrink-0 ml-2">{activeServer.latencyMs}ms</span>
            )}
          </div>
        </div>
      </aside>

      {/* RIGHT MAIN STAGE — Live BakkesMod / RLLobby Servers & Cloud Bot Roster */}
      <section className="h-full flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1E222E] bg-[#0B0C10] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="inline-flex p-0.5 rounded bg-[#12151D] border border-[#222736]">
              <button
                type="button"
                onClick={() => setSubTab("lobbies")}
                className={`h-8 px-3.5 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  subTab === "lobbies"
                    ? "bg-white text-[#090A0D]"
                    : "text-[#8B94A7] hover:text-white"
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Live BakkesMod Servers ({rlLobbies.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab("cloud_bots")}
                className={`h-8 px-3.5 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  subTab === "cloud_bots"
                    ? "bg-white text-[#090A0D]"
                    : "text-[#8B94A7] hover:text-white"
                }`}
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>Cloud Bots ({rocketHostBots.length})</span>
              </button>
            </div>

            {subTab === "cloud_bots" && (
              <div className="inline-flex items-center gap-1">
                {(["all", "ssl", "gc", "champ", "diamond"] as const).map((rf) => (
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
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6D7588] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={subTab === "lobbies" ? "Search server, map, IP..." : "Search Cloud bots..."}
                className="h-8 w-52 pl-8 pr-2.5 rounded bg-[#12151D] border border-[#242937] text-xs text-white placeholder:text-[#586073] focus:outline-none focus:border-[#D9FF3F]"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                refreshRlLobbies();
                refreshCloudServers();
              }}
              className="h-8 px-3 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#242937] flex items-center gap-1.5 text-xs text-[#D7DCE7] hover:text-white press-scale"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingLobbies || loadingCloud ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-6">
          {subTab === "lobbies" ? (
            filteredLobbies.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 rounded bg-[#0E1015] border border-[#1E222E]">
                <Globe className="w-6 h-6 text-[#586073] mb-2" />
                <div className="font-fc text-base text-white">
                  {loadingLobbies ? "SCANNING LIVE BAKKESMOD SERVERS..." : "NO LIVE PUBLIC LOBBIES RIGHT NOW"}
                </div>
                <p className="text-xs text-[#8B94A7] max-w-md mt-1.5">
                  Lobbies from rllobby.martinn.no appear here live. Click Refresh or switch to Cloud Bots to spawn one.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {filteredLobbies.map((lobby) => (
                  <div
                    key={lobby.id}
                    className="p-4 rounded bg-[#101218] border border-[#1E222E] hover:border-[#2E3446] flex flex-col justify-between gap-3 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-fc text-sm text-white truncate">
                            {lobby.name || `${lobby.ipAddress}:${lobby.port}`}
                          </div>
                          <div className="font-mono-num text-[11px] text-[#6D7588] truncate">
                            {lobby.ipAddress}:{lobby.port}
                          </div>
                        </div>
                        <span className="h-6 px-2 rounded bg-[#171B26] border border-[#242938] text-[11px] font-mono-num text-[#D9FF3F] flex items-center gap-1 shrink-0">
                          <Users className="w-3 h-3" />
                          <span>{lobby.playerCount}</span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#9AA3B5]">
                        <span>Map: {lobby.map || "Stadium_P"}</span>
                        <span className="font-mono-num text-[10px] text-[#6D7588]">
                          {lobby.secondsSinceUpdate}s ago
                        </span>
                      </div>

                      {lobby.description && (
                        <p className="text-[11px] text-[#8B94A7] line-clamp-2">{lobby.description}</p>
                      )}

                      {lobby.hasPassword && (
                        <div className="flex items-center gap-1.5">
                          <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                          <input
                            type="password"
                            value={passwords[lobby.id] || ""}
                            onChange={(e) =>
                              setPasswords((p) => ({ ...p, [lobby.id]: e.target.value }))
                            }
                            placeholder="Server password..."
                            className="h-7 flex-1 px-2 rounded bg-[#151821] border border-[#242937] text-xs text-white focus:outline-none focus:border-[#D9FF3F]"
                          />
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={launching}
                      onClick={() => handleJoinLobby(lobby)}
                      className="w-full h-8 rounded bg-[#181C27] hover:bg-[#D9FF3F] hover:text-[#090A0D] disabled:opacity-40 border border-[#262B3A] text-white font-fc text-[11px] tracking-wide transition-colors press-scale"
                    >
                      JOIN SERVER (NO-EAC)
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {filteredCloudBots.map((bot) => {
                const picked = selectedBot === bot.name;
                return (
                  <div
                    key={bot.name}
                    className={`p-3.5 rounded border flex flex-col justify-between gap-3 transition-colors ${
                      picked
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
                      <div className="flex items-center gap-1.5 text-[10px] text-amber-300/90">
                        <Cloud className="w-3 h-3 text-amber-400" />
                        <span>RocketHost Cloud · 0% CPU</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={launching}
                      onClick={() => {
                        setSelectedBot(bot.name);
                        handleLaunchCloud(bot.name);
                      }}
                      className={`w-full h-8 px-2.5 rounded text-[11px] font-fc tracking-wide truncate transition-colors press-scale ${
                        picked
                          ? "bg-[#D9FF3F] text-[#090A0D]"
                          : "bg-[#181C27] hover:bg-[#23293A] text-white border border-[#262B3A]"
                      }`}
                    >
                      PLAY {cloudMode.toUpperCase()} VS {bot.displayName.toUpperCase()}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
