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
  tier: "easy" | "medium" | "hard";
  subTier: "diamond" | "champ" | "gc" | "ssl";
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
  necto: ["Daizen", "Taipan", "Kilobyte", "London"],
  nexto: ["Wisp", "Kiyo-v3.0", "Zeus", "Pulsar-GCO"],
  nextoplus: ["Wisp", "Kiyo-v3.0", "Zeus"],
  ducky: ["Kiyo-v3.0", "BonkDaddy-v2.4", "Taipan"],
  ripple: ["Vortex", "RocketLM", "Hyperion"],
  "ripplev1.1": ["Vortex", "RocketLM", "Hyperion"],
  "ripple v1.1": ["Vortex", "RocketLM", "Hyperion"],
  opti: ["Hyperion", "Vora", "Kiyo-v4.0"],
  fury: ["RocketLM", "Vortex", "Chronos-V2.2"],
  seerv6: ["Vora", "Hyperion", "BonkDaddy-v4.14"],
  "wisp v2": ["Wisp"],
  byte: ["Kilobyte", "Ordis"],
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

export function classifyRHostBot(
  name: string,
  displayName: string,
  description = ""
): {
  tier: "easy" | "medium" | "hard";
  subTier: "diamond" | "champ" | "gc" | "ssl";
} {
  const hay = `${name} ${displayName} ${description}`.toLowerCase();

  // Easy — Diamond tier (basic / early-generation bots)
  if (
    hay.includes("ordis") ||
    hay.includes("kilobyte") ||
    hay.includes("discombobulated-2") ||
    hay.includes("disco-2") ||
    hay.includes("vibes-v0.4") ||
    (name.toLowerCase() === "vibes") ||
    hay.includes("element") ||
    hay.includes("diamond")
  ) {
    return { tier: "easy", subTier: "diamond" };
  }

  // Medium — Champion tier (solid multi-mode bots without top SSL dominance)
  if (
    hay.includes("daizen") ||
    hay.includes("taipan") ||
    hay.includes("discombobulated-3") ||
    hay.includes("disco-3") ||
    hay.includes("london") ||
    hay.includes("kiyo-v2") ||
    hay.includes("kiyo 2") ||
    hay.includes("astra") ||
    (hay.includes("necto") && !hay.includes("nexto")) ||
    hay.includes("(champ)")
  ) {
    return { tier: "medium", subTier: "champ" };
  }

  // Hard — Grand Champion tier
  if (
    hay.includes("wisp") ||
    hay.includes("kiyo-v3") ||
    hay.includes("kiyo 3") ||
    hay.includes("zeus") ||
    hay.includes("pulsar") ||
    hay.includes("bonkdaddy-v2") ||
    hay.includes("bonkdaddy-v4.5") ||
    hay.includes("nexto") ||
    hay.includes("ducky")
  ) {
    return { tier: "hard", subTier: "gc" };
  }

  // Hard — Supersonic Legend (SSL) tier (Vortex, RocketLM, Hyperion, Vora, Kiyo-v4, Vibes-v1, Chronos, BonkDaddy 4.14, Disco-4.5)
  return { tier: "hard", subTier: "ssl" };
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
    return {
      name,
      displayName,
      family: b.family || "",
      description,
      developer: b.developer || "RLBot Community",
      tags: b.tags ?? ["1v1", "2v2", "3v3"],
      ...classifyRHostBot(name, displayName, description),
    };
  });

  serverBotCache.set(serverAddress, { fetchedAt: Date.now(), bots: mapped });
  return mapped;
}

/**
 * Resolves any requested bot names against a specific RocketHost server's live `ready` bot list.
 * Guarantees every returned bot name exists on that server so BOT_NOT_FOUND can never happen.
 */
export function resolveBotsAgainstLiveList(params: {
  liveBots: RocketHostBot[];
  requestedBots: string[];
  count: number;
  difficulty: "easy" | "medium" | "hard";
  hardSubTier: "gc" | "ssl";
}): { resolved: string[]; substitutions: string[] } {
  if (params.count <= 0) {
    return { resolved: [], substitutions: [] };
  }
  if (params.liveBots.length === 0) {
    throw new Error("Selected RocketHost server currently reports 0 ready bots.");
  }

  const byExact = new Map<string, RocketHostBot>();
  const byLower = new Map<string, RocketHostBot>();
  for (const b of params.liveBots) {
    byExact.set(b.name, b);
    byLower.set(b.name.toLowerCase(), b);
    byLower.set(b.displayName.toLowerCase(), b);
  }

  const tierPool = (() => {
    if (params.difficulty === "hard") {
      const exactSub = params.liveBots.filter(
        (b) => b.tier === "hard" && b.subTier === params.hardSubTier
      );
      if (exactSub.length > 0) return exactSub;
    }
    const exactTier = params.liveBots.filter((b) => b.tier === params.difficulty);
    if (exactTier.length > 0) return exactTier;
    return params.liveBots;
  })();

  const resolved: string[] = [];
  const substitutions: string[] = [];

  for (let i = 0; i < params.count; i++) {
    const req = (params.requestedBots[i] || "").trim();
    if (req) {
      // 1. Exact match
      const exact = byExact.get(req);
      if (exact) {
        resolved.push(exact.name);
        continue;
      }

      // 2. Case-insensitive name/displayName match
      const low = req.toLowerCase();
      const ci = byLower.get(low);
      if (ci) {
        resolved.push(ci.name);
        continue;
      }

      // 3. Alias match (e.g. AstraV5 -> Astra, RippleV1.1 -> Vortex)
      const aliases = RHOST_BOT_ALIASES[low] || [];
      const aliasHit = aliases
        .map((a) => byExact.get(a) || byLower.get(a.toLowerCase()))
        .find(Boolean);
      if (aliasHit) {
        resolved.push(aliasHit.name);
        substitutions.push(`${req} → ${aliasHit.name}`);
        continue;
      }

      // 4. Prefix/substring match (e.g. "AstraV5" starts with "Astra", "Wisp v2" starts with "Wisp")
      const prefixHit = params.liveBots.find((b) => {
        const bn = b.name.toLowerCase();
        return low.startsWith(bn) || bn.startsWith(low);
      });
      if (prefixHit) {
        resolved.push(prefixHit.name);
        substitutions.push(`${req} → ${prefixHit.name}`);
        continue;
      }

      // 5. Fallback to a real ready bot in the requested difficulty tier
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

/**
 * Requests a dedicated RocketHost cloud match using the exact query schema verified from RLBot/gui/rockethost.go.
 * Commas between bot names are preserved unencoded (matching rockethost.go's strings.Join).
 * Returns the allocated IP:Port string for RLBotServer `start` / `open` commands.
 */
export async function requestRocketHostMatch(params: {
  serverAddress: string;
  mapUpk: string;
  blueBots: string[];
  orangeBots: string[];
}): Promise<string> {
  const safeMap = params.mapUpk.replace(/[^a-zA-Z0-9_]/g, "") || "Stadium_P";
  const blueCsv = params.blueBots.map((b) => encodeURIComponent(b)).join(",");
  const orangeCsv = params.orangeBots.map((b) => encodeURIComponent(b)).join(",");

  const url = `http://${params.serverAddress}/?mapName=${encodeURIComponent(
    safeMap
  )}&gameMode=TAGame.GameInfo_Soccar_TA&mutators=BotsNone,PlayerCount8&networkOptions=?NumPublicConnections=10?NumOpenPublicConnections=10?Lan?Listen&rlbot=yes&blueBots=${blueCsv}&orangeBots=${orangeCsv}`;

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
