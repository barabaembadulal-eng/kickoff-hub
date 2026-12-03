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

function classifyRHostBot(name: string, displayName: string): {
  tier: "easy" | "medium" | "hard";
  subTier: "diamond" | "champ" | "gc" | "ssl";
} {
  const hay = `${name} ${displayName}`.toLowerCase();
  if (hay.includes("element") || hay.includes("diamond")) {
    return { tier: "easy", subTier: "diamond" };
  }
  if (
    (hay.includes("necto") && !hay.includes("nexto")) ||
    hay.includes("astra") ||
    hay.includes("daizen") ||
    hay.includes("zeus") ||
    hay.includes("(champ)")
  ) {
    return { tier: "medium", subTier: "champ" };
  }
  if (hay.includes("nexto") || hay.includes("ducky") || hay.includes("optifr")) {
    return { tier: "hard", subTier: "gc" };
  }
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

export async function fetchRocketHostBots(serverAddress: string): Promise<RocketHostBot[]> {
  try {
    const res = await fetch(`http://${serverAddress}/status`, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "KickoffHub/1.0" },
    });
    if (res.ok) {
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
      if (ready.length > 0) {
        return ready.map((b) => {
          const name = b.name!;
          const displayName = b.display_name || name;
          return {
            name,
            displayName,
            family: b.family || "",
            description: b.description || "Cloud-hosted RocketHost RLBot (0% local CPU load).",
            developer: b.developer || "RLBot Community",
            tags: b.tags ?? ["1v1", "2v2", "3v3"],
            ...classifyRHostBot(name, displayName),
          };
        });
      }
    }
  } catch {
    // Fall back to curated RocketHost catalog JSON
  }

  const fallbackRes = await fetch("https://rockethost.jetfox.ovh/api/botList2.json", {
    signal: AbortSignal.timeout(5000),
  });
  if (!fallbackRes.ok) return [];
  const list = (await fallbackRes.json()) as Array<string | { name: string; versions: string[] }>;
  const out: RocketHostBot[] = [];
  for (const item of list) {
    if (typeof item === "string") {
      const cleanName = item.replace(/\s*\([^)]*\)\s*/g, "").trim();
      out.push({
        name: cleanName,
        displayName: item,
        family: "",
        description: "Cloud-hosted RocketHost bot (0% local CPU).",
        developer: "RLBot Community",
        tags: ["1v1", "2v2", "3v3"],
        ...classifyRHostBot(cleanName, item),
      });
    } else if (item && Array.isArray(item.versions)) {
      for (const v of item.versions) {
        const cleanName = v.replace(/\s*\([^)]*\)\s*/g, "").trim();
        out.push({
          name: cleanName,
          displayName: v,
          family: item.name,
          description: `${item.name} cloud-hosted RLBot (0% local CPU).`,
          developer: "RLBot Community",
          tags: ["1v1", "2v2", "3v3"],
          ...classifyRHostBot(cleanName, v),
        });
      }
    }
  }
  return out;
}

/**
 * Requests a dedicated RocketHost cloud match using the exact query schema verified from RLBot/gui/rockethost.go.
 * Returns the allocated IP:Port string for RLBotServer `start` / `open` commands.
 */
export async function requestRocketHostMatch(params: {
  serverAddress: string;
  mapUpk: string;
  blueBots: string[];
  orangeBots: string[];
}): Promise<string> {
  const safeMap = params.mapUpk.replace(/[^a-zA-Z0-9_]/g, "") || "Stadium_P";
  const blueCsv = encodeURIComponent(params.blueBots.join(","));
  const orangeCsv = encodeURIComponent(params.orangeBots.join(","));

  const url = `http://${params.serverAddress}/?mapName=${encodeURIComponent(
    safeMap
  )}&gameMode=TAGame.GameInfo_Soccar_TA&mutators=BotsNone,PlayerCount8&networkOptions=?NumPublicConnections=10?NumOpenPublicConnections=10?Lan?Listen&rlbot=yes&blueBots=${blueCsv}&orangeBots=${orangeCsv}`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(25_000),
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
