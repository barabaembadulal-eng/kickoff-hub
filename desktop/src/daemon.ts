import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import {
  detectRocketLeagueInstalls,
  inspectProcessSafety,
  terminateOnlineAndEacProcesses,
} from "./noEacGuard.ts";
import {
  checkLatestComponentVersions,
  getProvisioningStatus,
  getRlbotPaths,
  installComponent,
  type ComponentStatus,
  type ProvisionProgressEvent,
} from "./provisioner.ts";
import {
  buildLanHostCommand,
  buildLanJoinCommand,
  buildMatchToml,
  mapPlatformToRlbotLauncher,
  prepareBotConfigPath,
  RLBotServerController,
  scanInstalledBots,
  type DiscoveredBot,
} from "./rlbotClient.ts";
import {
  fetchRocketHostBots,
  fetchRocketHostServers,
  requestRocketHostMatch,
  resolveBotsAgainstLiveList,
} from "./rockethost.ts";
import { ClientUdpTunnel, generateSessionKey, HostUdpTunnel } from "./p2pTunnel.ts";

const APP_PORT = Number(process.env.KICKOFF_APP_PORT || 43120);
const DEFAULT_CLOUDFLARE_WS = "wss://kickoff-hub.charlofg.workers.dev/ws";
const DIST_DIR = (() => {
  const candidates = [
    process.env.KICKOFF_DIST_DIR,
    path.resolve(process.cwd(), "dist"),
    path.resolve(process.cwd(), "app", "dist"),
    typeof __dirname !== "undefined" ? path.resolve(__dirname, "dist") : null,
  ].filter((p): p is string => Boolean(p));
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, "index.html"))) return c;
  }
  return path.resolve(process.cwd(), "dist");
})();

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
};

const rlbotController = new RLBotServerController();
let activeHostTunnel: HostUdpTunnel | null = null;
let activeClientTunnel: ClientUdpTunnel | null = null;
const sseClients = new Set<http.ServerResponse>();

function broadcastSse(event: string, data: unknown) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, any>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  return text ? (JSON.parse(text) as Record<string, any>) : {};
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(body));
}

function getSystemHardwareAdvice() {
  const cpus = os.cpus();
  const logicalCores = cpus.length;
  const totalRamGb = Math.round((os.totalmem() / 1024 ** 3) * 10) / 10;
  const cpuModel = cpus[0]?.model?.trim() || "Windows x64 CPU";
  const local3v3Tier: "optimal" | "moderate" | "recommend_cloud" =
    logicalCores >= 12 && totalRamGb >= 16
      ? "optimal"
      : logicalCores >= 8 && totalRamGb >= 12
        ? "moderate"
        : "recommend_cloud";

  return {
    cpuModel,
    logicalCores,
    totalRamGb,
    local3v3Tier,
    processMemoryMb: Math.round(process.memoryUsage().rss / 1048576),
    recommendedEngine: local3v3Tier === "optimal" ? "rockethost" : "rockethost",
    note:
      local3v3Tier === "optimal"
        ? "Great specs: RocketHost Cloud uses 0% bot CPU, and local 3v3 hivemind bots also run smoothly."
        : "RocketHost Cloud recommended for 3v3 GC/SSL bots (0% local CPU & RAM overhead).",
  };
}

function pickLocalBotsForTier(
  installed: DiscoveredBot[],
  difficulty: "easy" | "medium" | "hard",
  hardSubTier: "gc" | "ssl",
  count: number,
  explicitNames?: string[]
): { selected: DiscoveredBot[]; warnings: string[] } {
  const warnings: string[] = [];
  if (installed.length === 0 || count <= 0) {
    return { selected: [], warnings: count > 0 ? ["RLBot v5 Botpack is not installed locally yet."] : [] };
  }

  if (explicitNames && explicitNames.length > 0) {
    const picked: DiscoveredBot[] = [];
    for (const name of explicitNames.slice(0, count)) {
      const found = installed.find(
        (b) => b.name.toLowerCase() === name.toLowerCase() || b.agentId.toLowerCase().includes(name.toLowerCase())
      );
      if (found) picked.push(found);
    }
    if (picked.length > 0) {
      while (picked.length < count) picked.push(picked[picked.length - 1]);
      return { selected: picked, warnings };
    }
  }

  // Prefer verified curated priority order + hivemind bots for lower 3v3 CPU load
  const preferredOrder =
    difficulty === "easy"
      ? ["element", "byte", "necto", "tensor", "beast", "phoenix"]
      : difficulty === "medium"
        ? ["necto", "ducky", "kilobyte", "byte", "element"]
        : hardSubTier === "ssl"
          ? ["ripple", "fury", "wisp", "seer", "megabyte", "dice", "galactus", "nexto"]
          : ["nexto", "wisp", "ripple", "ducky", "necto"];

  const matched: DiscoveredBot[] = [];
  for (const key of preferredOrder) {
    const candidate = installed.find(
      (b) => b.name.toLowerCase().includes(key) || b.agentId.toLowerCase().includes(key)
    );
    if (candidate && !matched.some((m) => m.id === candidate.id)) {
      matched.push(candidate);
    }
  }
  const pool = matched.length > 0 ? matched : installed;
  const selected: DiscoveredBot[] = [];
  // Prefer repeating a hivemind bot on the same team to batch 3v3 neural inference in 1 process!
  const bestHivemind = pool.find((b) => b.hivemind);
  for (let i = 0; i < count; i++) {
    selected.push(bestHivemind && count >= 2 ? bestHivemind : pool[i % pool.length]);
  }
  if (selected.some((b) => b.requiresFiveMinMatch)) {
    warnings.push("Seer/LeBot detected: locked match timer to 5:00 for optimal score-aware play.");
  }
  return { selected, warnings };
}

export async function startDesktopDaemon() {
  const defaultSignalingUrl = process.env.KICKOFF_SIGNALING_URL || DEFAULT_CLOUDFLARE_WS;

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || "/", `http://127.0.0.1:${APP_PORT}`);
    const pathname = urlObj.pathname;

    if (req.method === "OPTIONS") {
      sendJson(res, 204, {});
      return;
    }

    try {
      // SSE Live Events (provisioning progress, launch stages, relay packets)
      if (pathname === "/api/events" && req.method === "GET") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
          "Access-Control-Allow-Origin": "*",
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
        sseClients.add(res);
        req.on("close", () => sseClients.delete(res));
        return;
      }

      if (pathname === "/api/status" && req.method === "GET") {
        const [installs, safety, rlbotListening] = await Promise.all([
          detectRocketLeagueInstalls(),
          inspectProcessSafety(),
          rlbotController.isServerListening(),
        ]);
        const provisioning = getProvisioningStatus();
        const hardware = getSystemHardwareAdvice();
        const localBots = scanInstalledBots();
        sendJson(res, 200, {
          ok: true,
          appVersion: "1.0.0",
          embeddedSignalingUrl: defaultSignalingUrl,
          installs,
          safety,
          provisioning,
          hardware,
          rlbotServerRunning: rlbotListening,
          localBotCount: localBots.length,
          tunnel: {
            host: activeHostTunnel?.getMetrics() ?? null,
            client: activeClientTunnel?.getStatus() ?? null,
          },
        });
        return;
      }

      if (pathname === "/api/safety" && req.method === "GET") {
        sendJson(res, 200, await inspectProcessSafety());
        return;
      }

      if (pathname === "/api/safety/close-online" && req.method === "POST") {
        const closed = await terminateOnlineAndEacProcesses();
        const safety = await inspectProcessSafety();
        sendJson(res, 200, { ...closed, safety });
        return;
      }

      if (pathname === "/api/provision/latest" && req.method === "GET") {
        const latest = await checkLatestComponentVersions();
        sendJson(res, 200, { ok: true, latest });
        return;
      }

      if (pathname === "/api/provision/install" && req.method === "POST") {
        const body = await readJsonBody(req);
        const componentId = body.componentId as ComponentStatus["id"];
        const snapshot = await installComponent(componentId, (evt: ProvisionProgressEvent) => {
          broadcastSse("provision-progress", evt);
        });
        sendJson(res, 200, { ok: true, provisioning: snapshot });
        return;
      }

      if (pathname === "/api/bots/local" && req.method === "GET") {
        sendJson(res, 200, { bots: scanInstalledBots() });
        return;
      }

      if (pathname === "/api/rockethost/servers" && req.method === "GET") {
        const servers = await fetchRocketHostServers();
        sendJson(res, 200, { servers });
        return;
      }

      if (pathname === "/api/rockethost/bots" && req.method === "GET") {
        const serverAddr = urlObj.searchParams.get("server") || "";
        const bots = await fetchRocketHostBots(serverAddr);
        sendJson(res, 200, { bots });
        return;
      }

      if (pathname === "/api/match/launch" && req.method === "POST") {
        const body = await readJsonBody(req);
        const platform = String(body.platform || "steam").toLowerCase();
        const transport = (body.transport || "rockethost") as "rockethost" | "p2p";
        const mapUpk = String(body.mapUpk || "Stadium_P");
        const mode = (body.mode || "3v3") as "1v1" | "2v2" | "3v3";
        const difficulty = (body.difficulty || "medium") as "easy" | "medium" | "hard";
        const hardSubTier = (body.hardSubTier || "gc") as "gc" | "ssl";
        const blueBotNames = Array.isArray(body.blueBots) ? (body.blueBots as string[]) : [];
        const orangeBotNames = Array.isArray(body.orangeBots) ? (body.orangeBots as string[]) : [];
        const blueBotCount = Number(body.blueBotCount ?? blueBotNames.length);
        const orangeBotCount = Number(body.orangeBotCount ?? orangeBotNames.length);
        const launchBakkesMod = Boolean(body.launchBakkesMod);
        const isSquad = Boolean(body.isSquad);
        const rocketHostServer = String(body.rocketHostServer || "");

        // 1. Pre-launch Zero-EAC safety gate (blocks if online/EAC Rocket League is already open)
        broadcastSse("launch-stage", { stage: "verifying_no_eac", message: "Verifying Zero-EAC safety guard..." });
        const safety = await inspectProcessSafety();
        if (!safety.safeToLaunchOffline) {
          throw new Error(
            `EAC_BLOCKED: Cannot launch offline while ${safety.blockingProcesses
              .map((p) => p.name)
              .join(", ")} is running. Close online Rocket League first.`
          );
        }

        // Optional non-EAC BakkesMod (only started when Zero-EAC check passed)
        const bakkesPath = getRlbotPaths().bakkesExe;
        if (launchBakkesMod && fs.existsSync(bakkesPath)) {
          const bm = spawn(bakkesPath, [], { detached: true, stdio: "ignore", windowsHide: true });
          bm.unref();
          await new Promise((r) => setTimeout(r, 500));
        }

        const { launcher, launcherArg } = mapPlatformToRlbotLauncher(platform);

        broadcastSse("launch-stage", {
          stage: "starting_rlbot",
          message: `Starting RLBot v5 Server Core (${launcher} No-EAC launcher)...`,
        });
        await rlbotController.ensureRunning();

        if (transport === "rockethost") {
          let targetServer = rocketHostServer;
          if (!targetServer) {
            const servers = await fetchRocketHostServers();
            const best = servers.find((s) => s.online) || servers[0];
            if (!best) throw new Error("No RocketHost servers currently reachable.");
            targetServer = best.address;
          }

          // Validate & resolve EVERY bot against THIS server's live /status ready list BEFORE launching RL!
          broadcastSse("launch-stage", {
            stage: "requesting_cloud",
            message: `Checking live bots on RocketHost (${targetServer})...`,
          });
          const liveBots = await fetchRocketHostBots(targetServer);
          const blueResolved = resolveBotsAgainstLiveList({
            liveBots,
            requestedBots: blueBotNames,
            count: blueBotCount,
            difficulty,
            hardSubTier,
          });
          const orangeResolved = resolveBotsAgainstLiveList({
            liveBots,
            requestedBots: orangeBotNames,
            count: orangeBotCount,
            difficulty,
            hardSubTier,
          });

          // Allocate RocketHost cloud match in parallel while RLBotServer launches Rocket League (Steam/Epic No-EAC)!
          broadcastSse("launch-stage", {
            stage: "waiting_game",
            message: `Launching Rocket League via RLBot (${launcher}, No-EAC) & allocating Cloud Server...`,
          });

          const rhostPromise = requestRocketHostMatch({
            serverAddress: targetServer,
            mapUpk,
            blueBots: blueResolved.resolved,
            orangeBots: orangeResolved.resolved,
          });
          // Prevent unhandled rejection if FieldInfo times out before rhostPromise settles
          rhostPromise.catch(() => {});

          const bootstrapToml = buildMatchToml({
            mapUpk,
            existingMatchBehavior: "Restart",
            blueBotConfigPaths: [],
            orangeBotConfigPaths: [],
            includeLocalHumanBlue: false,
            launcher,
            launcherArg,
          });

          let allocatedAddress = "";
          await rlbotController.launchViaRlbotAndRunCommands({
            tomlContent: bootstrapToml,
            waitForFieldInfoTimeoutMs: 95_000,
            onFieldInfo: () => {
              broadcastSse("launch-stage", {
                stage: "joining_match",
                message: "Rocket League ready via RLBot — connecting to RocketHost match...",
              });
            },
            getCommands: async () => {
              allocatedAddress = await rhostPromise;
              broadcastSse("launch-stage", {
                stage: "joining_match",
                message: `Sending you into RocketHost match (${allocatedAddress})...`,
              });
              // Exact command from RLBot/gui/rockethost.go:309
              return [`start ${allocatedAddress}/?Lan?Password=`];
            },
          });

          broadcastSse("launch-stage", { stage: "in_match", message: "In Offline Match (RLBot No-EAC Verified)" });
          sendJson(res, 200, {
            ok: true,
            transport: "rockethost",
            rocketHostAddress: allocatedAddress,
            mapUpk,
            mode,
            difficulty,
            hardSubTier,
            blueBots: blueResolved.resolved,
            orangeBots: orangeResolved.resolved,
            substitutions: [...blueResolved.substitutions, ...orangeResolved.substitutions],
          });
          return;
        }

        // Private Local / P2P Host Mode (100% launched via RLBotServer.exe!)
        const installedBots = scanInstalledBots();
        const { rlbotRoot } = getRlbotPaths();
        const tempDir = path.join(rlbotRoot, "tmp");

        const bluePick = pickLocalBotsForTier(installedBots, difficulty, hardSubTier, blueBotCount, blueBotNames);
        const orangePick = pickLocalBotsForTier(installedBots, difficulty, hardSubTier, orangeBotCount, orangeBotNames);

        if (orangeBotCount > 0 && orangePick.selected.length === 0) {
          throw new Error(
            "Local RLBot v5 Botpack is not installed yet. Either switch Host Engine to RocketHost Cloud (0 MB download, 0% CPU) or install the Botpack in Setup."
          );
        }

        const bluePaths = bluePick.selected.map((b) => prepareBotConfigPath(b, difficulty, tempDir));
        const orangePaths = orangePick.selected.map((b) => prepareBotConfigPath(b, difficulty, tempDir));

        if (!isSquad) {
          // Solo Local Match: single direct RLBot StartCommand (RLBotServer launches Steam/Epic No-EAC + bots!)
          const soloToml = buildMatchToml({
            mapUpk,
            existingMatchBehavior: "Restart",
            blueBotConfigPaths: bluePaths,
            orangeBotConfigPaths: orangePaths,
            includeLocalHumanBlue: true,
            matchLength: "FiveMinutes",
            launcher,
            launcherArg,
          });

          broadcastSse("launch-stage", {
            stage: "waiting_game",
            message: `Launching Offline ${mode.toUpperCase()} via RLBot (${launcher}, No-EAC)...`,
          });
          await rlbotController.launchViaRlbotAndRunCommands({
            tomlContent: soloToml,
            waitForFieldInfoTimeoutMs: 95_000,
          });
          rlbotController.deprioritizeBotProcesses().catch(() => {});

          broadcastSse("launch-stage", { stage: "in_match", message: "Offline Match Active (RLBot No-EAC Verified)" });
          sendJson(res, 200, {
            ok: true,
            transport: "p2p",
            mapUpk,
            mode,
            difficulty,
            hardSubTier,
            blueBots: bluePick.selected.map((b) => b.name),
            orangeBots: orangePick.selected.map((b) => b.name),
            warnings: [...bluePick.warnings, ...orangePick.warnings],
          });
          return;
        }

        // Squad Private P2P Host Mode
        if (activeHostTunnel) activeHostTunnel.close();
        const sessionKey = generateSessionKey();
        activeHostTunnel = new HostUdpTunnel({
          sessionKey,
          rlTargetPort: 7777,
          onRelayOut: (peerId, frameB64) => {
            broadcastSse("tunnel-relay-out", { targetUserId: peerId, payloadB64: frameB64 });
          },
        });
        const tunnelInfo = await activeHostTunnel.start(0);

        const bootstrapToml = buildMatchToml({
          mapUpk,
          existingMatchBehavior: "Restart",
          blueBotConfigPaths: [],
          orangeBotConfigPaths: [],
          includeLocalHumanBlue: false,
          launcher,
          launcherArg,
        });

        broadcastSse("launch-stage", {
          stage: "opening_lan",
          message: `Launching Rocket League via RLBot (${launcher}, No-EAC) & opening LAN Listen Server...`,
        });
        await rlbotController.launchViaRlbotAndRunCommands({
          tomlContent: bootstrapToml,
          waitForFieldInfoTimeoutMs: 95_000,
          getCommands: async () => [buildLanHostCommand(mapUpk)],
        });
        await new Promise((r) => setTimeout(r, 2500));

        const matchToml = buildMatchToml({
          mapUpk,
          existingMatchBehavior: "ContinueAndSpawn",
          blueBotConfigPaths: bluePaths,
          orangeBotConfigPaths: orangePaths,
          matchLength: "FiveMinutes",
          launcher: "NoLaunch",
        });

        broadcastSse("launch-stage", {
          stage: "spawning_bots",
          message: `Spawning ${bluePaths.length + orangePaths.length} offline RLBot agents...`,
        });
        await rlbotController.startMatchFromToml(matchToml);
        await rlbotController.sendConsoleCommands(["ChangeTeam 0"]);

        broadcastSse("launch-stage", { stage: "in_match", message: "Private Offline Match Active (RLBot No-EAC Verified)" });
        sendJson(res, 200, {
          ok: true,
          transport: "p2p",
          mapUpk,
          mode,
          difficulty,
          hardSubTier,
          hostPublicUdp: tunnelInfo.publicEndpoint || `127.0.0.1:${tunnelInfo.localPort}`,
          sessionKeyB64: sessionKey.toString("base64"),
          relayFallback: true,
          blueBots: bluePick.selected.map((b) => b.name),
          orangeBots: orangePick.selected.map((b) => b.name),
          warnings: [...bluePick.warnings, ...orangePick.warnings],
        });
        return;
      }

      if (pathname === "/api/match/join" && req.method === "POST") {
        const body = await readJsonBody(req);
        const platform = String(body.platform || "steam").toLowerCase();
        const mapUpk = String(body.mapUpk || "Stadium_P");

        broadcastSse("launch-stage", { stage: "verifying_no_eac", message: "Verifying Zero-EAC offline guard..." });
        const safety = await inspectProcessSafety();
        if (!safety.safeToLaunchOffline) {
          throw new Error(
            `EAC_BLOCKED: Cannot join offline while ${safety.blockingProcesses
              .map((p) => p.name)
              .join(", ")} is running. Close online Rocket League first.`
          );
        }

        const { launcher, launcherArg } = mapPlatformToRlbotLauncher(platform);
        await rlbotController.ensureRunning();

        const bootstrapToml = buildMatchToml({
          mapUpk,
          existingMatchBehavior: "Restart",
          blueBotConfigPaths: [],
          orangeBotConfigPaths: [],
          includeLocalHumanBlue: false,
          launcher,
          launcherArg,
        });

        if (body.transport === "rockethost" && body.rocketHostAddress) {
          broadcastSse("launch-stage", {
            stage: "waiting_game",
            message: `Launching Rocket League via RLBot (${launcher}, No-EAC) to join friend's match...`,
          });
          await rlbotController.launchViaRlbotAndRunCommands({
            tomlContent: bootstrapToml,
            waitForFieldInfoTimeoutMs: 95_000,
            // Exact command from RLBot/gui/rockethost.go:387
            getCommands: async () => [`open ${body.rocketHostAddress}?Lan?Password=`],
          });
          broadcastSse("launch-stage", { stage: "in_match", message: "Joined Friend's RocketHost Match" });
          sendJson(res, 200, { ok: true, joinedAddress: body.rocketHostAddress });
          return;
        }

        // Private P2P Join via local encrypted UDP tunnel
        if (activeClientTunnel) activeClientTunnel.close();
        const sessionKey = Buffer.from(String(body.sessionKeyB64 || ""), "base64");
        const [hostIp, hostPortStr] = String(body.hostPublicUdp || "").split(":");
        activeClientTunnel = new ClientUdpTunnel({
          peerId: String(body.peerId || "friend"),
          sessionKey,
          hostIp: hostIp || null,
          hostPort: Number(hostPortStr) || null,
          onRelayOut: (frameB64) => {
            broadcastSse("tunnel-relay-out", {
              targetUserId: String(body.hostUserId || ""),
              payloadB64: frameB64,
            });
          },
        });
        const clientInfo = await activeClientTunnel.start(7777);
        const joinCmd = buildLanJoinCommand("127.0.0.1", clientInfo.localPort, "");

        broadcastSse("launch-stage", {
          stage: "waiting_game",
          message: `Launching Rocket League via RLBot (${launcher}, No-EAC) & connecting P2P tunnel...`,
        });
        await rlbotController.launchViaRlbotAndRunCommands({
          tomlContent: bootstrapToml,
          waitForFieldInfoTimeoutMs: 95_000,
          getCommands: async () => [joinCmd],
        });

        broadcastSse("launch-stage", { stage: "in_match", message: "Connected via Encrypted Zero-VPN Tunnel" });
        sendJson(res, 200, { ok: true, tunnel: clientInfo });
        return;
      }

      if (pathname === "/api/tunnel/relay-in" && req.method === "POST") {
        const body = await readJsonBody(req);
        const payloadB64 = String(body.payloadB64 || "");
        if (activeHostTunnel) activeHostTunnel.ingestRelayFrame(payloadB64);
        if (activeClientTunnel) activeClientTunnel.ingestRelayFrame(payloadB64);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === "/api/match/stop" && req.method === "POST") {
        await rlbotController.stopMatch(false).catch(() => {});
        if (activeHostTunnel) {
          activeHostTunnel.close();
          activeHostTunnel = null;
        }
        if (activeClientTunnel) {
          activeClientTunnel.close();
          activeClientTunnel = null;
        }
        broadcastSse("launch-stage", { stage: "idle", message: "Returned to Hub" });
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === "/api/shutdown" && req.method === "POST") {
        sendJson(res, 200, { ok: true });
        setTimeout(() => shutdown(), 100);
        return;
      }

      // Serve compiled production SPA from dist/
      let filePath = path.join(DIST_DIR, pathname === "/" ? "index.html" : pathname);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, "index.html");
      }
      if (fs.existsSync(filePath)) {
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
        fs.createReadStream(filePath).pipe(res);
        return;
      }

      sendJson(res, 404, { error: "Frontend not built yet. Run npm run build." });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(APP_PORT, "127.0.0.1", () => resolve());
  });

  console.log(`[Kickoff Hub] Native Desktop Controller listening on http://127.0.0.1:${APP_PORT}`);

  const shutdown = () => {
    rlbotController.shutdown();
    activeHostTunnel?.close();
    activeClientTunnel?.close();
    server.close();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  return { server, port: APP_PORT };
}

const isMainModule =
  (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) ||
  (Boolean(process.argv[1]) &&
    path.resolve(process.argv[1]).toLowerCase().endsWith("daemon.ts"));

if (isMainModule) {
  startDesktopDaemon();
}
