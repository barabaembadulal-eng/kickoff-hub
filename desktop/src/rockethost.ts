import net from "node:net";

export interface RocketHostServer {
  ip: string;
  port: string;
  location: string;
  domain: string;
  address: string;
  latencyMs: number | null;
  online: boolean;
}

export interface RocketHostBot {
  name: string;
  displayName: string;
  family: string;
  description: string;
  developer: string;
  tags: string[];
  supportedModes: Array<"1v1" | "2v2" | "3v3">;
  mechanics: string[];
  tier: "easy" | "medium" | "hard";
  subTier: "diamond" | "champ" | "gc" | "ssl";
}

export interface MatchMutatorOptions {
  matchLength?: "FiveMinutes" | "TenMinutes" | "TwentyMinutes" | "Unlimited";
  maxScore?: "Unlimited" | "OneGoal" | "ThreeGoals" | "FiveGoals" | "SevenGoals" | "TenGoals" | "TwentyGoals";
  overtime?: "Unlimited" | "FiveMaxFirstScore" | "FiveMaxRandomTeam";
  boostAmount?: "NormalBoost" | "UnlimitedBoost" | "SlowRecharge" | "RapidRecharge" | "NoBoost";
  boostStrength?: "One" | "OneAndAHalf" | "Two" | "Five" | "Ten";
  gameSpeed?: "Default" | "SloMo" | "TimeWarp";
  ballMaxSpeed?: "Default" | "Slow" | "Fast" | "SuperFast";
  ballType?: "Default" | "Cube" | "Puck" | "Basketball" | "Beachball";
  ballWeight?: "Default" | "Light" | "Heavy" | "SuperLight" | "CurveBall";
  ballSize?: "Default" | "Small" | "Medium" | "Large" | "Gigantic";
  ballBounciness?: "Default" | "Low" | "High" | "SuperHigh";
  gravity?: "Default" | "Low" | "High" | "SuperHigh" | "Reverse";
  demolish?: "Default" | "Disabled" | "FriendlyFire" | "OnContact" | "OnContactFF";
  respawnTime?: "ThreeSeconds" | "TwoSeconds" | "OneSecond" | "DisableGoalReset";
  rumble?: "Off" | "DefaultRumble" | "Slow" | "Civilized" | "DestructionDerby" | "SpringLoaded" | "SpikesOnly" | "SpikeRush";
  multiBall?: "One" | "Two" | "Four" | "Six";
  jump?: "Default" | "Two" | "Three" | "Unlimited" | "NoJumps";
  inputRestriction?: "Default" | "Backwards";
  skipReplays?: boolean;
}

interface BotCacheEntry {
  fetchedAt: number;
  bots: RocketHostBot[];
}

const serverBotCache = new Map<string, BotCacheEntry>();
const BOT_CACHE_TTL_MS = 60_000;

/**
 * Maps legacy / display / preset bot names onto real live RocketHost bot names
 * so stale names (e.g. "AstraV5", "RippleV1.1", "Nexto") NEVER trigger BOT_NOT_FOUND.
 */
const RHOST_BOT_ALIASES: Record<string, string[]> = {
  astrav5: ["Astra"],
  astra: ["Astra"],
  element: ["Ordis", "Kilobyte", "Discombobulated-2"],
  necto: ["Taipan", "Discombobulated-3", "Kilobyte", "Daizen"],
  nexto: ["Wisp", "Kiyo-v3.0", "Pulsar-2.5", "Zeus"],
  nextoplus: ["Wisp", "Kiyo-v3.0", "Pulsar-2.5"],
  ducky: ["Kiyo-v3.0", "Taipan", "Discombobulated-3"],
  ripple: ["Vortex", "Chronos-V2.2", "RocketLM", "Hyperion"],
  "ripplev1.1": ["Vortex", "Chronos-V2.2", "RocketLM", "Hyperion"],
  "ripple v1.1": ["Vortex", "Chronos-V2.2", "RocketLM", "Hyperion"],
  opti: ["Hyperion", "Vora", "Kiyo-v4.0"],
  fury: ["RocketLM", "Vortex", "Chronos-V2.2"],
  seerv6: ["Vora", "Hyperion", "Kiyo-v4.0"],
  "wisp v2": ["Wisp"],
  byte: ["Kilobyte", "Ordis"],
  chronos: ["Chronos-V2.2"],
};

function measureTcpLatency(host: string, port: number, timeoutMs = 2000): Promise<number | null> {
  return new Promise((resolve) => {
    const start = performance.now();
    const sock = net.createConnection({ host, port });
    const timer = setTimeout(() => {
      sock.destroy();
      resolve(null);
    }, timeoutMs);
    sock.once("connect", () => {
      clearTimeout(timer);
      const ms = Math.max(1, Math.round(performance.now() - start));
      sock.destroy();
      resolve(ms);
    });
    sock.once("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
  });
}

function deriveSupportedModes(tags: string[], description: string): Array<"1v1" | "2v2" | "3v3"> {
  const lowTags = tags.map((t) => t.toLowerCase());
  const lowDesc = description.toLowerCase();
  const modes: Array<"1v1" | "2v2" | "3v3"> = [];
  if (lowTags.includes("1v1")) modes.push("1v1");
  if (lowTags.includes("2v2") || lowTags.includes("teamplay") || lowDesc.includes("all modes") || lowDesc.includes("2s")) {
    modes.push("2v2");
  }
  if (lowTags.includes("3v3") || lowTags.includes("teamplay") || lowDesc.includes("all modes") || lowDesc.includes("3s")) {
    modes.push("3v3");
  }
  if (modes.length === 0) return ["1v1", "2v2", "3v3"];
  return Array.from(new Set(modes));
}

export function classifyRHostBot(
  name: string,
  displayName: string,
  description = "",
  tags: string[] = []
): {
  tier: "easy" | "medium" | "hard";
  subTier: "diamond" | "champ" | "gc" | "ssl";
  mechanics: string[];
  supportedModes: Array<"1v1" | "2v2" | "3v3">;
} {
  const low = name.toLowerCase();
  const hay = `${name} ${displayName} ${description}`.toLowerCase();
  const supportedModes = deriveSupportedModes(tags, description);

  // Easy — Diamond tier (basic / early-generation bots)
  if (
    low === "ordis" ||
    low === "kilobyte" ||
    low === "discombobulated-2" ||
    low === "vibes-v0.4" ||
    low === "vibes" ||
    hay.includes("element") ||
    hay.includes("diamond")
  ) {
    return {
      tier: "easy",
      subTier: "diamond",
      mechanics: low === "kilobyte" ? ["Ground Control", "Rotations"] : ["Basic Shots", "All Modes"],
      supportedModes,
    };
  }

  // Medium — Champion tier (crisp flicks, fast strikes, multi-mode without full SSL dominance)
  if (
    low === "taipan" ||
    low === "discombobulated-3" ||
    low === "daizen" ||
    low === "kiyo-v2.2" ||
    low === "london" ||
    low === "astra" ||
    (hay.includes("necto") && !hay.includes("nexto"))
  ) {
    const mechanics =
      low === "kiyo-v2.2"
        ? ["Aerials", "Teamplay", "Advanced Mechanics"]
        : low === "taipan"
          ? ["100+ km/h Powershots", "Teamplay"]
          : low === "daizen"
            ? ["Aggressive Challenges", "Flicks"]
            : ["Flicks", "Fast Recoveries"];
    return { tier: "medium", subTier: "champ", mechanics, supportedModes };
  }

  // Hard — Grand Champion tier (high aerials, strong possession, early flip resets)
  if (
    low === "wisp" ||
    low === "kiyo-v3.0" ||
    low === "zeus" ||
    low === "pulsar-2.5" ||
    low === "pulsar-gco" ||
    low === "vibes-v0.6.2" ||
    low === "bonkdaddy-v2.4" ||
    low === "bonkdaddy-v4.5" ||
    hay.includes("nexto") ||
    hay.includes("ducky")
  ) {
    const mechanics =
      low === "wisp"
        ? ["Aerials", "Possession", "Teamplay"]
        : low === "kiyo-v3.0"
          ? ["Flip Resets", "Aerials", "Teamplay"]
          : ["Aerials", "Flicks", "50/50s"];
    return { tier: "hard", subTier: "gc", mechanics, supportedModes };
  }

  // Hard — Supersonic Legend (SSL) tier (Full mechanical flip-reset / air-dribble / pro-imitation bots!)
  const mechanics =
    low.includes("chronos")
      ? ["Flip Resets", "Air Dribbles", "Flashy Mechanics"]
      : low.includes("kiyo-v4")
        ? ["Flip Resets", "Ceiling Shots", "Aerials"]
        : low.includes("rocketlm")
          ? ["Zen Pro Imitation", "Flip Resets", "Speedflip Kickoffs"]
          : low.includes("vortex")
            ? ["Ripple Successor", "Aerials", "Double Taps"]
            : low.includes("hyperion")
              ? ["653B Steps SSL", "Aerials", "Teamplay"]
              : low.includes("vora")
                ? ["SSL Mechanics", "Flip Resets", "Teamplay"]
                : ["Flip Resets", "Aerials", "SSL Speed"];

  return { tier: "hard", subTier: "ssl", mechanics, supportedModes };
}

export async function fetchRocketHostServers(): Promise<RocketHostServer[]> {
  const res = await fetch("http://serverlist.jetfox.ovh/servers", {
    signal: AbortSignal.timeout(5000),
    headers: { "User-Agent": "KickoffHub/1.0" },
  });
  if (!res.ok) {
    throw new Error(`RocketHost server list unavailable (HTTP ${res.status})`);
  }
  const raw = (await res.json()) as Array<{
    ip: string;
    port: string;
    location: string;
    domain: string;
  }>;

  const measured = await Promise.all(
    raw.map(async (s) => {
      const portNum = Number(s.port) || 8080;
      const latencyMs = await measureTcpLatency(s.ip, portNum, 1800);
      return {
        ...s,
        address: `${s.ip}:${s.port}`,
        latencyMs,
        online: latencyMs !== null,
      };
    })
  );

  measured.sort((a, b) => (a.latencyMs ?? 9999) - (b.latencyMs ?? 9999));
  return measured;
}

export async function fetchRocketHostBots(
  serverAddress: string,
  bypassCache = false
): Promise<RocketHostBot[]> {
  if (!serverAddress) return [];

  const cached = serverBotCache.get(serverAddress);
  if (!bypassCache && cached && Date.now() - cached.fetchedAt < BOT_CACHE_TTL_MS) {
    return cached.bots;
  }

  const res = await fetch(`http://${serverAddress}/status`, {
    signal: AbortSignal.timeout(6000),
    headers: { "User-Agent": "KickoffHub/1.0" },
  });
  if (!res.ok) {
    throw new Error(`RocketHost status request failed on ${serverAddress} (HTTP ${res.status})`);
  }

  const data = (await res.json()) as {
    bots?: {
      list?: Array<{
        name?: string;
        display_name?: string;
        family?: string;
        description?: string;
        developer?: string;
        tags?: string[];
        status?: string;
      }>;
    };
  };

  const ready = (data.bots?.list ?? []).filter((b) => b.name && b.status === "ready");
  const mapped: RocketHostBot[] = ready.map((b) => {
    const name = b.name!;
    const displayName = b.display_name || name;
    const description = b.description || "Cloud-hosted RocketHost RLBot (0% local CPU load).";
    const tags = b.tags ?? ["1v1", "2v2", "3v3"];
    return {
      name,
      displayName,
      family: b.family || "",
      description,
      developer: b.developer || "RLBot Community",
      tags,
      ...classifyRHostBot(name, displayName, description, tags),
    };
  });

  serverBotCache.set(serverAddress, { fetchedAt: Date.now(), bots: mapped });
  return mapped;
}

/**
 * Resolves any requested bot names against a specific RocketHost server's live `ready` bot list.
 * Mode-aware (prefers 2v2/3v3 teamplay bots for 2v2/3v3 matches so bots never stand still or clump)
 * and guarantees every returned bot name exists on that server so BOT_NOT_FOUND can never happen.
 */
export function resolveBotsAgainstLiveList(params: {
  liveBots: RocketHostBot[];
  requestedBots: string[];
  count: number;
  difficulty: "easy" | "medium" | "hard";
  hardSubTier: "gc" | "ssl";
  mode?: string;
}): { resolved: string[]; substitutions: string[] } {
  if (params.count <= 0) {
    return { resolved: [], substitutions: [] };
  }
  if (params.liveBots.length === 0) {
    throw new Error("Selected RocketHost server currently reports 0 ready bots.");
  }

  // Map any custom team size (1v4, 3v2, 2v3, 4v4) onto the closest bot capability tag
  const modeTag: "1v1" | "2v2" | "3v3" =
    params.count === 1 && params.mode === "1v1"
      ? "1v1"
      : params.count <= 2
        ? "2v2"
        : "3v3";
  const byExact = new Map<string, RocketHostBot>();
  const byLower = new Map<string, RocketHostBot>();
  for (const b of params.liveBots) {
    byExact.set(b.name, b);
    byLower.set(b.name.toLowerCase(), b);
    byLower.set(b.displayName.toLowerCase(), b);
  }

  const filterByMode = (list: RocketHostBot[]) => {
    const m = list.filter((b) => b.supportedModes.includes(modeTag));
    return m.length > 0 ? m : list;
  };

  const tierPool = (() => {
    if (params.difficulty === "hard") {
      const exactSub = filterByMode(
        params.liveBots.filter((b) => b.tier === "hard" && b.subTier === params.hardSubTier)
      );
      if (exactSub.length > 0) return exactSub;
    }
    const exactTier = filterByMode(params.liveBots.filter((b) => b.tier === params.difficulty));
    if (exactTier.length > 0) return exactTier;
    return filterByMode(params.liveBots);
  })();

  const resolved: string[] = [];
  const substitutions: string[] = [];

  for (let i = 0; i < params.count; i++) {
    const req = (params.requestedBots[i] || "").trim();
    if (req) {
      const exact = byExact.get(req);
      if (exact) {
        resolved.push(exact.name);
        continue;
      }

      const low = req.toLowerCase();
      const ci = byLower.get(low);
      if (ci) {
        resolved.push(ci.name);
        continue;
      }

      const aliases = RHOST_BOT_ALIASES[low] || [];
      const aliasHit = aliases
        .map((a) => byExact.get(a) || byLower.get(a.toLowerCase()))
        .find(Boolean);
      if (aliasHit) {
        resolved.push(aliasHit.name);
        substitutions.push(`${req} → ${aliasHit.name}`);
        continue;
      }

      const prefixHit = params.liveBots.find((b) => {
        const bn = b.name.toLowerCase();
        return low.startsWith(bn) || bn.startsWith(low);
      });
      if (prefixHit) {
        resolved.push(prefixHit.name);
        substitutions.push(`${req} → ${prefixHit.name}`);
        continue;
      }

      const fallback = tierPool[i % tierPool.length];
      resolved.push(fallback.name);
      substitutions.push(`${req} → ${fallback.name}`);
    } else {
      const pick = tierPool[i % tierPool.length];
      resolved.push(pick.name);
    }
  }

  return { resolved, substitutions };
}

export function buildRocketHostMutatorTags(mutators?: MatchMutatorOptions): string[] {
  const tags = ["BotsNone", "PlayerCount8"];
  if (!mutators) return tags;

  if (mutators.matchLength === "TenMinutes") tags.push("10Minutes");
  else if (mutators.matchLength === "TwentyMinutes") tags.push("20Minutes");
  else if (mutators.matchLength === "Unlimited") tags.push("UnlimitedTime");

  if (mutators.maxScore === "OneGoal") tags.push("Max1");
  else if (mutators.maxScore === "ThreeGoals") tags.push("Max3");
  else if (mutators.maxScore === "FiveGoals") tags.push("Max5");
  else if (mutators.maxScore === "SevenGoals") tags.push("Max7");
  else if (mutators.maxScore === "TenGoals") tags.push("Max10");
  else if (mutators.maxScore === "TwentyGoals") tags.push("Max20");

  if (mutators.boostAmount === "UnlimitedBoost") tags.push("UnlimitedBooster");
  else if (mutators.boostAmount === "SlowRecharge") tags.push("SlowRecharge");
  else if (mutators.boostAmount === "RapidRecharge") tags.push("RapidRecharge");
  else if (mutators.boostAmount === "NoBoost") tags.push("NoBooster");

  if (mutators.boostStrength === "OneAndAHalf") tags.push("BoostMultiplier1_5x");
  else if (mutators.boostStrength === "Two") tags.push("BoostMultiplier2x");
  else if (mutators.boostStrength === "Ten") tags.push("BoostMultiplier10x");

  if (mutators.gameSpeed === "SloMo") tags.push("SloMoGameSpeed");
  else if (mutators.gameSpeed === "TimeWarp") tags.push("TimeWarpGameSpeed");

  if (mutators.gravity === "Low") tags.push("LowGravity");
  else if (mutators.gravity === "High") tags.push("HighGravity");
  else if (mutators.gravity === "SuperHigh") tags.push("SuperGravity");

  if (mutators.ballSize === "Small") tags.push("SmallBall");
  else if (mutators.ballSize === "Large") tags.push("BigBall");
  else if (mutators.ballSize === "Gigantic") tags.push("GiantBall");

  if (mutators.ballBounciness === "Low") tags.push("LowBounciness");
  else if (mutators.ballBounciness === "High") tags.push("HighBounciness");
  else if (mutators.ballBounciness === "SuperHigh") tags.push("SuperBounciness");

  if (mutators.ballWeight === "Light") tags.push("LightBall");
  else if (mutators.ballWeight === "Heavy") tags.push("HeavyBall");
  else if (mutators.ballWeight === "SuperLight") tags.push("SuperLightBall");

  if (mutators.ballType === "Cube") tags.push("BallType_Cube");
  else if (mutators.ballType === "Puck") tags.push("BallType_Puck");
  else if (mutators.ballType === "Basketball") tags.push("BallType_Basketball");

  if (mutators.demolish === "Disabled") tags.push("DemolishDisabled");
  else if (mutators.demolish === "FriendlyFire") tags.push("FriendlyFire");
  else if (mutators.demolish === "OnContact") tags.push("DemolishAll");
  else if (mutators.demolish === "OnContactFF") tags.push("DemolishAllFF");

  if (mutators.respawnTime === "TwoSeconds") tags.push("TwoSecondsRespawn");
  else if (mutators.respawnTime === "OneSecond") tags.push("OneSecondsRespawn");
  else if (mutators.respawnTime === "DisableGoalReset") tags.push("DisableGoalReset");

  if (mutators.rumble === "DefaultRumble") tags.push("ItemsMode");
  else if (mutators.rumble === "Slow") tags.push("ItemsModeSlow");
  else if (mutators.rumble === "SpringLoaded") tags.push("ItemsModeSpringLoaded");
  else if (mutators.rumble === "SpikesOnly") tags.push("ItemsModeSpikesOnly");

  return tags;
}

/**
 * Requests a third-party RocketHost cloud match.
 * NOTE: Live verification against 65.108.236.38:8080 & 154.7.120.61:2000 proved that
 * RocketHost's server ignores ?Password= in UE3 networkOptions and auto-publishes matches
 * to BakkesMod's public RLLobby browser (rllobby.martinn.no, hasPassword: false).
 * We still send &rllobby=no as a forward-compatible hint, while Kickoff Hub defaults to
 * Private Local/P2P Host for 100% stranger-proof matches.
 */
export async function requestRocketHostMatch(params: {
  serverAddress: string;
  mapUpk: string;
  blueBots: string[];
  orangeBots: string[];
  password?: string;
  mutators?: MatchMutatorOptions;
}): Promise<string> {
  const safeMap = params.mapUpk.replace(/[^a-zA-Z0-9_]/g, "") || "Stadium_P";
  const safePassword = (params.password || "").replace(/[^a-zA-Z0-9]/g, "");
  const blueCsv = params.blueBots.map((b) => encodeURIComponent(b)).join(",");
  const orangeCsv = params.orangeBots.map((b) => encodeURIComponent(b)).join(",");
  const mutatorCsv = buildRocketHostMutatorTags(params.mutators).join(",");
  const pwSegment = safePassword ? `?Password=${safePassword}` : "";

  const url = `http://${params.serverAddress}/?mapName=${encodeURIComponent(
    safeMap
  )}&gameMode=TAGame.GameInfo_Soccar_TA&mutators=${encodeURIComponent(
    mutatorCsv
  )}&networkOptions=?NumPublicConnections=10?NumOpenPublicConnections=10?Lan?Listen${pwSegment}&rlbot=yes&rllobby=no&blueBots=${blueCsv}&orangeBots=${orangeCsv}`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(30_000),
    headers: { "User-Agent": "KickoffHub/1.0" },
  });
  const body = (await res.text()).trim();
  if (!res.ok) {
    throw new Error(`RocketHost match spawn failed (${res.status}): ${body}`);
  }
  if (!body || !body.includes(":")) {
    throw new Error(`Unexpected RocketHost response: "${body}"`);
  }
  return body;
}
