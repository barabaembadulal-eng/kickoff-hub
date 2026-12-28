import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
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
  buildMatchIntegrityCommands,
  buildMatchToml,
  getDistinctBootstrapMap,
  mapPlatformToRlbotLauncher,
  prepareBotConfigPath,
  prepareKilobyteConfigIfNeeded,
  RLBotServerController,
  sanitizeUe3PlayerName,
  scanInstalledBots,
  type DiscoveredBot,
  type TomlCarSpec,
} from "./rlbotClient.ts";
import {
  createDefaultCareerProfile,
  LiveMatchTelemetryObserver,
  loadCareerProfile,
  normalizePlaylistId,
  recordSquadClientMatchResult,
  replaceCareerProfile,
  saveCareerProfile,
} from "./telemetryAnalyzer.ts";
import { detectLocalPlatformAccounts } from "./accountDetector.ts";
import {
  fetchAppChangelog,
  runPreflightAutoRepair,
  runPreflightDiagnostics,
} from "./preflightEngine.ts";
import {
  autoImportLocalWorkshopTextures,
  buildWorkshopHostCommand,
  discoverWorkshopMaps,
  downloadAndInstallBakkesMap,
  ensureWorkshopMapInstalledForJoin,
  ensureWorkshopTexturesInstalled,
  getDiscoveredWorkshopMapById,
  getWorkshopTexturesStatus,
  importUploadedWorkshopFile,
  loadWorkshopConfig,
  saveWorkshopConfig,
  searchBakkesPluginsCatalog,
  stageWorkshopMapToCookedMods,
} from "./workshopEngine.ts";
import {
  getBrokenBotModesMap,
  loadBotHealthStore,
  normalizeBotEngineKey,
  recordBotFeedback,
  type BotVoteVerdict,
} from "./botHealth.ts";
import {
  closeHubWindow,
  hideInGameHud,
  hideMercyWarningPopup,
  invokeInGameForfeit,
  invokeLeaveSpectate,
  minimizeHubAndFocusRocketLeague,
  registerInGameForfeitHandler,
  registerLeaveSpectateHandler,
  registerNativeWindowController,
  restoreHubWindow,
  setTrackedHubWindowPid,
  showMercyWarningPopup,
  toggleHubFullscreen,
  updateInGameHud,
} from "./windowManager.ts";
export { registerNativeWindowController, invokeInGameForfeit, invokeLeaveSpectate };
import {
  computePlacementTargetMmr,
  pickAdaptiveBotStyle,
  resolvePermanentBotIdentity,
  selectMmrMatchedBots,
  type PlaylistId,
} from "../../src/lib/mmrEngine.ts";
import {
  buildRocketHostMutatorTags,
  fetchRocketHostBots,
  fetchRocketHostServers,
  requestRocketHostMatch,
  resolveBotsAgainstLiveList,
  type MatchMutatorOptions,
} from "./rockethost.ts";
import {
  ClientUdpTunnel,
  COMMON_KICKOFF_HUB_PASSWORD,
  DaemonBinaryRelayClient,
  deriveCommonKickoffSessionKey,
  generateSessionKey,
  HostUdpTunnel,
  resolveBackendSessionKey,
} from "./p2pTunnel.ts";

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
let activeHostMatchMeta: {
  matchId: string;
  mapUpk: string;
  mode: string;
  playlist: string;
  matchFormat: "long" | "short";
  matchPassword: string;
} | null = null;
let activeClientTunnel: ClientUdpTunnel | null = null;
let activeBinaryRelay: DaemonBinaryRelayClient | null = null;
let activeJoinInFlightKey: string | null = null;
let activeJoinInFlightPromise: Promise<Record<string, unknown>> | null = null;
let lastCompletedJoinKey = "";
let lastCompletedJoinAt = 0;
let lastCompletedJoinResult: Record<string, unknown> | null = null;
const recentLaunchedBotGroups: string[][] = [];
let cachedRlListenPassword = "";
let pendingClientRlPassword: { password: string; receivedAt: number } | null = null;
let activeClientJoinCtx: {
  localPort: number;
  playerName: string;
  expectedPassword: string;
} | null = null;
let lastPresenceBroadcastMs = 0;

/**
 * Parses Rocket League's `Launch.log` for `ListenServer_TA AllowPlayerLogin password mismatch. Expected=<PASS> Given=<GIVEN>`.
 * Returns the LAST observed expected password (which may be `""` if ListenServer expects empty password),
 * or `null` if no password mismatch line appears in the chunk.
 */
export function parseListenServerExpectedPassword(
  logChunk: string
): { expectedPassword: string } | null {
  if (!logChunk) return null;
  const re = /AllowPlayerLogin password mismatch\.\s*Expected=([A-Za-z0-9_-]*)\s+Given=/g;
  let match: RegExpExecArray | null = null;
  let lastExpected: string | null = null;
  while ((match = re.exec(logChunk)) !== null) {
    lastExpected = String(match[1] || "").trim();
  }
  return lastExpected !== null ? { expectedPassword: lastExpected } : null;
}

function getRocketLeagueLaunchLogPath(): string {
  const candidates = [
    path.join(os.homedir(), "Documents", "My Games", "Rocket League", "TAGame", "Logs", "Launch.log"),
    path.join(os.homedir(), "OneDrive", "Documents", "My Games", "Rocket League", "TAGame", "Logs", "Launch.log"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

function readTailOfFile(filePath: string, maxBytes = 65536): string {
  try {
    if (!fs.existsSync(filePath)) return "";
    const stat = fs.statSync(filePath);
    const size = stat.size;
    if (size <= 0) return "";
    const start = Math.max(0, size - maxBytes);
    const len = size - start;
    const fd = fs.openSync(filePath, "r");
    try {
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, start);
      return buf.toString("utf8");
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return "";
  }
}

function getPersistedRlPasswordPath(): string {
  const base = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  return path.join(base, "KickoffHub", "rl_listen_password.txt");
}

function savePersistedRlListenPassword(pass: string): void {
  try {
    const filePath = getPersistedRlPasswordPath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, pass, "utf8");
  } catch {
    // ignore persistence errors
  }
}

function loadPersistedRlListenPassword(): string {
  try {
    const filePath = getPersistedRlPasswordPath();
    if (!fs.existsSync(filePath)) return "";
    return fs.readFileSync(filePath, "utf8").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  } catch {
    return "";
  }
}

function refreshCachedRlListenPassword(): string {
  if (!cachedRlListenPassword) {
    cachedRlListenPassword = loadPersistedRlListenPassword();
  }
  const logPath = getRocketLeagueLaunchLogPath();
  const tail = readTailOfFile(logPath, 131072);
  const parsed = parseListenServerExpectedPassword(tail);
  if (parsed !== null) {
    cachedRlListenPassword = parsed.expectedPassword;
    savePersistedRlListenPassword(cachedRlListenPassword);
  }
  return cachedRlListenPassword;
}

/**
 * Validates that an HTTP request came strictly from the local Kickoff Hub app / loopback
 * (blocks DNS-rebinding and cross-origin browser requests from external websites!).
 */
export function isTrustedLoopbackRequest(hostHeader?: string, originHeader?: string): boolean {
  const host = String(hostHeader || "").trim().toLowerCase();
  if (host && !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) {
    return false;
  }
  const origin = String(originHeader || "").trim().toLowerCase();
  if (!origin || origin === "null" || origin.startsWith("file://")) {
    return true;
  }
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin);
}

function closeBinaryRelay() {
  if (activeBinaryRelay) {
    activeBinaryRelay.close();
    activeBinaryRelay = null;
  }
}

function openBinaryRelay(userId: string, signalingUrl?: string) {
  closeBinaryRelay();
  const cleanUid = String(userId || "").trim();
  if (!cleanUid) return null;
  activeBinaryRelay = new DaemonBinaryRelayClient({
    signalingWsUrl: String(signalingUrl || DEFAULT_CLOUDFLARE_WS),
    userId: cleanUid,
    onInboundFrame: (rawEncrypted) => {
      if (activeHostTunnel) activeHostTunnel.ingestRelayBuffer(rawEncrypted);
      if (activeClientTunnel) activeClientTunnel.ingestRelayBuffer(rawEncrypted);
    },
  });
  return activeBinaryRelay;
}
let lastPresenceScoreKey = "";
const telemetryObserver = new LiveMatchTelemetryObserver();
const sseClients = new Set<http.ServerResponse>();

function emitLivePresenceTick(hud: {
  playlist: string;
  mode: string;
  matchFormat: "long" | "short";
  arena: string;
  blueScore: number;
  orangeScore: number;
  gameTimeRemaining: number;
  isOvertime: boolean;
  isSpectator?: boolean;
}) {
  if (hud.isSpectator) return;
  const now = Date.now();
  const scoreKey = `${hud.blueScore}-${hud.orangeScore}-${hud.isOvertime ? "ot" : "reg"}`;
  if (scoreKey !== lastPresenceScoreKey || now - lastPresenceBroadcastMs >= 2500) {
    lastPresenceScoreKey = scoreKey;
    lastPresenceBroadcastMs = now;
    broadcastSse("live-match-presence", {
      active: true,
      playlist: hud.playlist,
      mode: hud.mode,
      matchFormat: hud.matchFormat,
      arena: hud.arena,
      blueScore: hud.blueScore,
      orangeScore: hud.orangeScore,
      gameTimeRemaining: hud.gameTimeRemaining,
      isOvertime: hud.isOvertime,
      spectatable: Boolean(activeHostTunnel && activeHostMatchMeta),
    });
  }
}

function clearLivePresence() {
  lastPresenceBroadcastMs = 0;
  lastPresenceScoreKey = "";
  broadcastSse("live-match-presence", { active: false });
}

interface ActiveHostJoinBarrier {
  allowedPeerIds: string[];
  released: boolean;
  aborted: boolean;
  release: () => Promise<void>;
  abort: (reason: string) => Promise<void>;
  clearTimers: () => void;
}
let activeHostBarrier: ActiveHostJoinBarrier | null = null;

interface PendingClientReadyState {
  applied: boolean;
  apply: () => Promise<void>;
  clear: () => void;
}
let pendingClientReady: PendingClientReadyState | null = null;

function clearJoinBarriers() {
  lastCompletedJoinKey = "";
  lastCompletedJoinResult = null;
  if (activeHostBarrier) {
    activeHostBarrier.clearTimers();
    activeHostBarrier = null;
  }
  if (pendingClientReady) {
    pendingClientReady.clear();
    pendingClientReady = null;
  }
}

async function abortMatchCleanly(reason: string) {
  clearJoinBarriers();
  telemetryObserver.stop();
  hideInGameHud();
  hideMercyWarningPopup();
  broadcastSse("mercy-cleared", { ok: true });
  await rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
  await rlbotController.stopMatch(false).catch(() => {});
  if (activeHostTunnel) {
    activeHostTunnel.close();
    activeHostTunnel = null;
  }
  if (activeClientTunnel) {
    activeClientTunnel.close();
    activeClientTunnel = null;
  }
  closeBinaryRelay();
  restoreHubWindow().catch(() => {});
  broadcastSse("match-aborted", { reason });
  broadcastSse("launch-stage", { stage: "idle", percent: 0, message: reason });
}

function armHostJoinBarrier(opts: {
  allowedPeerIds: string[];
  matchToml: string | null;
  hostTeamCmds: string[];
  onStartObserver: () => void;
  timeoutMs?: number;
}) {
  clearJoinBarriers();
  const expectedPeers = Array.from(new Set(opts.allowedPeerIds.filter(Boolean)));
  let released = false;
  let aborted = false;
  let consecutiveAllConnectedTicks = 0;

  const clearTimers = () => {
    clearTimeout(timeoutTimer);
    clearInterval(pollTimer);
    clearInterval(logWatchTimer);
  };

  const release = async () => {
    if (released || aborted) return;
    released = true;
    clearTimers();
    activeHostBarrier = null;
    broadcastSse("launch-stage", {
      stage: "spawning_bots",
      percent: 94,
      message: "All players connected — starting match together...",
    });
    await rlbotController.sendConsoleCommands(opts.hostTeamCmds).catch(() => {});
    await new Promise((r) => setTimeout(r, 450));
    if (opts.matchToml) {
      await rlbotController.startMatchFromToml(opts.matchToml).catch(() => {});
    }
    setTimeout(() => {
      rlbotController.sendConsoleCommands(opts.hostTeamCmds).catch(() => {});
    }, 1200);
    opts.onStartObserver();
    minimizeHubAndFocusRocketLeague().catch(() => {});
    broadcastSse("launch-stage", {
      stage: "in_match",
      percent: 100,
      message: "All players joined — Match LIVE!",
    });
  };

  const abort = async (reason: string) => {
    if (released || aborted) return;
    aborted = true;
    clearTimers();
    activeHostBarrier = null;
    await abortMatchCleanly(reason);
  };

  const timeoutTimer = setTimeout(() => {
    abort("Not all players connected in time — match cancelled (0 MMR lost).").catch(() => {});
  }, opts.timeoutMs ?? 55_000);
  timeoutTimer.unref?.();

  // Live Launch.log watcher (300ms, 0% CPU): if Host's Rocket League ListenServer_TA rejects a friend
  // with `AllowPlayerLogin password mismatch. Expected=<PASS>`, immediately harvest <PASS> and push it
  // to all joining peers so they reconnect with the exact password in <500ms!
  const logPath = getRocketLeagueLaunchLogPath();
  let lastLogOffset = 0;
  try {
    if (fs.existsSync(logPath)) {
      lastLogOffset = Math.max(0, fs.statSync(logPath).size - 4096);
    }
  } catch {}
  let lastBroadcastPass: string | null = null;

  const logWatchTimer = setInterval(() => {
    if (released || aborted) return;
    try {
      if (!fs.existsSync(logPath)) return;
      const fd = fs.openSync(logPath, "r");
      let chunk = "";
      try {
        // Use fstatSync on the open handle to bypass Windows NTFS directory-entry stat caching
        const stat = fs.fstatSync(fd);
        if (stat.size < lastLogOffset) {
          lastLogOffset = 0;
        }
        if (stat.size <= lastLogOffset) return;
        const delta = Math.min(65536, stat.size - lastLogOffset);
        const buf = Buffer.alloc(delta);
        fs.readSync(fd, buf, 0, delta, lastLogOffset);
        lastLogOffset += delta;
        chunk = buf.toString("utf8");
      } finally {
        fs.closeSync(fd);
      }
      const parsed = parseListenServerExpectedPassword(chunk);
      if (parsed !== null && parsed.expectedPassword !== lastBroadcastPass) {
        lastBroadcastPass = parsed.expectedPassword;
        cachedRlListenPassword = parsed.expectedPassword;
        savePersistedRlListenPassword(parsed.expectedPassword);
        broadcastSse("host-rl-password-detected", {
          password: parsed.expectedPassword,
          peerIds: expectedPeers,
        });
      }
    } catch {
      // ignore log read errors
    }
  }, 300);
  logWatchTimer.unref?.();

  const pollTimer = setInterval(() => {
    if (released || aborted) return;
    // Require genuine sustained 60Hz UE3 replication traffic (>= 45 packets within the last 3.5s sliding window)
    // so rejected 8-packet InvalidPassword handshakes can NEVER falsely release the barrier & spawn bots!
    const connectedSet = new Set(activeHostTunnel?.getActivePeerIds(45, 3500) || []);
    const connectedCount = expectedPeers.filter((id) => connectedSet.has(id)).length;
    broadcastSse("launch-stage", {
      stage: "waiting_players",
      percent: 88,
      message: `Waiting for all players to join (${connectedCount + 1}/${expectedPeers.length + 1} connected)...`,
    });
    // Fallback auto-release ONLY if every expected peer has sustained active 60Hz bidirectional traffic for >=3s
    if (expectedPeers.length > 0 && connectedCount >= expectedPeers.length) {
      consecutiveAllConnectedTicks += 1;
      if (consecutiveAllConnectedTicks >= 3) {
        release().catch(() => {});
      }
    } else {
      consecutiveAllConnectedTicks = 0;
    }
  }, 1000);
  pollTimer.unref?.();

  activeHostBarrier = {
    allowedPeerIds: expectedPeers,
    get released() {
      return released;
    },
    get aborted() {
      return aborted;
    },
    release,
    abort,
    clearTimers,
  };
}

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

/** Common shared Kickoff Hub passphrase (eliminates per-match random password mismatches). */
function generateMatchPassword(): string {
  return COMMON_KICKOFF_HUB_PASSWORD;
}

function pickLocalBotsForTier(
  installed: DiscoveredBot[],
  difficulty: "easy" | "medium" | "hard",
  hardSubTier: "gc" | "ssl",
  count: number,
  explicitNames?: string[],
  mode = "3v3"
): { selected: DiscoveredBot[]; warnings: string[] } {
  const modeTag: "1v1" | "2v2" | "3v3" =
    count === 1 && mode === "1v1" ? "1v1" : count <= 2 ? "2v2" : "3v3";
  const warnings: string[] = [];
  if (installed.length === 0 || count <= 0) {
    return { selected: [], warnings: count > 0 ? ["RLBot v5 Botpack is not installed locally yet."] : [] };
  }

  // Never auto-pick broken/stand-still/heatseeker/hoops/meme bots
  const brokenMap = getBrokenBotModesMap();
  const isBrokenHere = (b: DiscoveredBot) =>
    Boolean(
      brokenMap[normalizeBotEngineKey(b.name)]?.includes(modeTag) ||
        brokenMap[normalizeBotEngineKey(b.agentId)]?.includes(modeTag)
    );
  const eligible = installed.filter((b) => !b.excludedFromDefaults);
  const modeHealthy = eligible.filter((b) => b.supportedModes.includes(modeTag) && !isBrokenHere(b));
  const safePool = modeHealthy.length > 0 ? modeHealthy : eligible.length > 0 ? eligible : installed;

  if (explicitNames && explicitNames.length > 0) {
    const picked: DiscoveredBot[] = [];
    for (const name of explicitNames.slice(0, count)) {
      const low = name.toLowerCase();
      const found =
        safePool.find((b) => b.name.toLowerCase() === low) ||
        installed.find((b) => b.name.toLowerCase() === low) ||
        safePool.find((b) => b.agentId.toLowerCase().includes(low));
      if (found) {
        // Protect against 1v1-only bots standing still in 2v2/3v3!
        if (!found.supportedModes.includes(modeTag) && modeHealthy.length > 0) {
          const replacement =
            modeHealthy.find((b) => b.subTier === found.subTier) || modeHealthy[0];
          picked.push(replacement);
          warnings.push(
            `${found.name} only supports ${found.supportedModes.join("/")} — swapped to ${replacement.name} so all bots drive in ${modeTag}.`
          );
        } else {
          picked.push(found);
        }
      }
    }
    if (picked.length > 0) {
      while (picked.length < count) picked.push(picked[picked.length - 1]);
      return { selected: picked, warnings };
    }
  }

  // Curated rank-accurate priority order (2v2/3v3 strictly uses verified multi-mode bots!)
  const preferredOrder =
    difficulty === "easy"
      ? modeTag === "1v1"
        ? ["element", "phoenix", "beast", "tensor", "kira"]
        : ["phoenix", "kilobyte", "ducky", "necto"]
      : difficulty === "medium"
        ? modeTag === "1v1"
          ? ["kilobyte", "necto", "ducky", "phoenix"]
          : ["kilobyte", "necto", "ducky", "willo"]
        : hardSubTier === "ssl"
          ? ["chronos", "galactus", "ripple", "fury", "lebot", "seer", "questionmark"]
          : modeTag === "3v3"
            ? ["wisp", "nexto", "megabyte", "rain", "chadgpt"]
            : ["wisp", "nexto", "megabyte", "rain", "dice"];

  const matched: DiscoveredBot[] = [];
  for (const key of preferredOrder) {
    const candidate = safePool.find(
      (b) => b.name.toLowerCase().includes(key) || b.agentId.toLowerCase().includes(key)
    );
    if (candidate && !matched.some((m) => m.id === candidate.id)) {
      matched.push(candidate);
    }
  }
  const modeFiltered = matched.filter((b) => b.supportedModes.includes(modeTag));
  const pool = modeFiltered.length > 0 ? modeFiltered : matched.length > 0 ? matched : safePool;
  const selected: DiscoveredBot[] = [];
  for (let i = 0; i < count; i++) {
    selected.push(pool[i % pool.length]);
  }
  if (selected.some((b) => b.requiresFiveMinMatch)) {
    warnings.push("Seer/LeBot selected: 5:00 match timer recommended for optimal score-aware play.");
  }
  return { selected, warnings };
}

export interface DesktopDaemonOptions {
  port?: number;
  distDir?: string;
  exitOnShutdown?: boolean;
}

export async function startDesktopDaemon(options: DesktopDaemonOptions = {}) {
  const effectivePort = options.port ?? APP_PORT;
  const effectiveDistDir = options.distDir ?? DIST_DIR;
  const exitOnShutdown = options.exitOnShutdown ?? true;
  const defaultSignalingUrl = process.env.KICKOFF_SIGNALING_URL || DEFAULT_CLOUDFLARE_WS;

  /**
   * Auto-corrects mismatched launcher selection (e.g. "steam" saved on an Epic-only PC)
   * using real installed Rocket League detection so Epic friends never hang waiting for Steam!
   */
  const resolveInstalledPlatform = async (requested: string): Promise<string> => {
    const clean = (requested || "steam").toLowerCase().trim();
    if (clean === "heroic" || clean === "legendary" || clean === "nolaunch") return clean;
    try {
      const installs = await detectRocketLeagueInstalls();
      const hasSteam = installs.some((i) => i.platform === "steam");
      const hasEpic = installs.some((i) => i.platform === "epic");
      if (clean === "steam" && !hasSteam && hasEpic) return "epic";
      if (clean === "epic" && !hasEpic && hasSteam) return "steam";
    } catch {
      // fall back to requested platform
    }
    return clean;
  };

  const executeLeaveSpectate = async (): Promise<{ ok: boolean; message: string }> => {
    clearJoinBarriers();
    telemetryObserver.stop();
    hideInGameHud();
    hideMercyWarningPopup();
    clearLivePresence();
    await rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
    await rlbotController.stopMatch(false).catch(() => {});
    if (activeClientTunnel) {
      activeClientTunnel.close();
      activeClientTunnel = null;
    }
    closeBinaryRelay();
    restoreHubWindow().catch(() => {});
    broadcastSse("launch-stage", {
      stage: "idle",
      percent: 0,
      message: "Left Spectate — Returned to Hub",
    });
    return { ok: true, message: "Left spectate mode." };
  };
  registerLeaveSpectateHandler(executeLeaveSpectate);

  const executeInGameForfeit = async (): Promise<{ ok: boolean; message: string }> => {
    const elig = telemetryObserver.getForfeitEligibility();
    if (!elig.active) {
      return { ok: false, message: "No active match to forfeit." };
    }
    if (!elig.unlocked) {
      const m = Math.floor(elig.unlockInSec / 60);
      const s = String(elig.unlockInSec % 60).padStart(2, "0");
      return { ok: false, message: `Forfeit unlocks in ${m}:${s}` };
    }
    const forced = telemetryObserver.forceFinalize("forfeit");
    telemetryObserver.stop();
    hideInGameHud();
    hideMercyWarningPopup();
    clearLivePresence();
    broadcastSse("mercy-cleared", { ok: true });
    await rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
    await rlbotController.stopMatch(false).catch(() => {});
    if (activeHostTunnel) {
      activeHostTunnel.close();
      activeHostTunnel = null;
      activeHostMatchMeta = null;
    }
    if (activeClientTunnel) {
      activeClientTunnel.close();
      activeClientTunnel = null;
    }
    closeBinaryRelay();
    restoreHubWindow().catch(() => {});
    broadcastSse("launch-stage", {
      stage: "idle",
      percent: 0,
      message: forced ? "Match forfeited — returning to Hub" : "Match ended — returning to Hub",
    });
    return { ok: true, message: "Match forfeited." };
  };
  registerInGameForfeitHandler(executeInGameForfeit);

  const server = http.createServer(async (req, res) => {
    if (!isTrustedLoopbackRequest(req.headers.host, req.headers.origin)) {
      res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: "Forbidden external origin" }));
      return;
    }

    const urlObj = new URL(req.url || "/", `http://127.0.0.1:${effectivePort}`);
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
          appVersion: "3.1.7",
          embeddedSignalingUrl: defaultSignalingUrl,
          installs,
          safety,
          provisioning,
          hardware,
          rlbotServerRunning: rlbotListening,
          localBotCount: localBots.length,
          telemetry: telemetryObserver.getDiagnostics(),
          tunnel: {
            host: activeHostTunnel?.getMetrics() ?? null,
            client: activeClientTunnel?.getStatus() ?? null,
            binaryRelayConnected: Boolean(activeBinaryRelay?.isOpen()),
          },
        });
        return;
      }

      if (pathname === "/api/debug/preflight" && req.method === "GET") {
        const report = await runPreflightDiagnostics({
          appVersion: "3.1.7",
          rlbotController,
          cachedRlListenPassword: refreshCachedRlListenPassword(),
        });
        sendJson(res, 200, report);
        return;
      }

      if (pathname === "/api/debug/repair" && req.method === "POST") {
        const repair = await runPreflightAutoRepair(rlbotController);
        const report = await runPreflightDiagnostics({
          appVersion: "3.1.7",
          rlbotController,
          cachedRlListenPassword: refreshCachedRlListenPassword(),
        });
        sendJson(res, 200, { ...repair, report });
        return;
      }

      if (pathname === "/api/updates/changelog" && req.method === "GET") {
        const entries = await fetchAppChangelog("3.1.7");
        sendJson(res, 200, { ok: true, appVersion: "3.1.7", entries });
        return;
      }

      if (pathname === "/api/workshop/maps" && req.method === "GET") {
        const [discovered, installs] = await Promise.all([
          discoverWorkshopMaps(),
          detectRocketLeagueInstalls().catch(() => []),
        ]);
        const cfg = loadWorkshopConfig();
        const rlInstallDir = installs[0]?.installDir || "";
        if (rlInstallDir) {
          autoImportLocalWorkshopTextures(rlInstallDir);
        }
        const textures = getWorkshopTexturesStatus(rlInstallDir);
        sendJson(res, 200, {
          ok: true,
          maps: discovered.maps,
          roots: discovered.roots,
          customFolders: cfg.customFolders,
          textures,
        });
        return;
      }

      if (pathname === "/api/workshop/textures/auto-install" && req.method === "POST") {
        try {
          const installs = await detectRocketLeagueInstalls().catch(() => []);
          const rlInstallDir = installs[0]?.installDir || "";
          if (!rlInstallDir) {
            sendJson(res, 400, { ok: false, error: "Rocket League installation directory not detected." });
            return;
          }
          const result = await ensureWorkshopTexturesInstalled(rlInstallDir, (percent, message) => {
            broadcastSse("workshop-download", {
              bakkesMapId: "workshop-textures",
              percent,
              message,
            });
          });
          sendJson(res, 200, {
            ok: true,
            installed: result.installed,
            downloaded: result.downloaded,
            extractedAssets: result.extractedAssets,
            textures: result.status,
          });
        } catch (err) {
          sendJson(res, 500, {
            ok: false,
            error: err instanceof Error ? err.message : "Could not auto-install Workshop Textures.",
          });
        }
        return;
      }

      if (pathname === "/api/workshop/import" && req.method === "POST") {
        const originalFileName = String(urlObj.searchParams.get("filename") || "uploaded_map.udk");
        const customTitle = String(urlObj.searchParams.get("title") || "").trim();
        const mode = urlObj.searchParams.get("mode") === "textures" ? "textures" : "map";
        const ext = path.extname(originalFileName).toLowerCase() || ".udk";
        const tmpUpload = path.join(os.tmpdir(), `kickoff_upload_${Date.now()}${ext}`);
        try {
          await new Promise<void>((resolve, reject) => {
            const ws = fs.createWriteStream(tmpUpload);
            req.on("error", reject);
            ws.on("error", reject);
            ws.on("finish", () => resolve());
            req.pipe(ws);
          });
          const installs = await detectRocketLeagueInstalls().catch(() => []);
          const rlInstallDir = installs[0]?.installDir || "";
          const result = await importUploadedWorkshopFile({
            tempFilePath: tmpUpload,
            originalFileName,
            customTitle,
            mode,
            rlInstallDir,
          });
          const discovered = await discoverWorkshopMaps();
          const textures = getWorkshopTexturesStatus(rlInstallDir);
          sendJson(res, 200, {
            ok: true,
            ...result,
            maps: discovered.maps,
            roots: discovered.roots,
            textures,
          });
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : "Workshop upload failed.",
          });
        } finally {
          try {
            if (fs.existsSync(tmpUpload)) fs.unlinkSync(tmpUpload);
          } catch {}
        }
        return;
      }

      if (pathname === "/api/workshop/catalog" && req.method === "GET") {
        const q = urlObj.searchParams.get("q") || "";
        const page = Number(urlObj.searchParams.get("page") || "1") || 1;
        try {
          const items = await searchBakkesPluginsCatalog(q, page);
          sendJson(res, 200, { ok: true, items, page, query: q });
        } catch (err) {
          sendJson(res, 200, {
            ok: true,
            items: [],
            page,
            query: q,
            warning: err instanceof Error ? err.message : "Could not reach BakkesMod Workshop catalog.",
          });
        }
        return;
      }

      if (pathname === "/api/workshop/download" && req.method === "POST") {
        const body = await readJsonBody(req);
        try {
          const installs = await detectRocketLeagueInstalls().catch(() => []);
          const rlInstallDir = installs[0]?.installDir || "";
          const installed = await downloadAndInstallBakkesMap({
            bakkesMapId: body.bakkesMapId ? String(body.bakkesMapId) : undefined,
            downloadUrl: body.downloadUrl ? String(body.downloadUrl) : undefined,
            title: body.title ? String(body.title) : undefined,
            author: body.author ? String(body.author) : undefined,
            previewUrl: body.previewUrl ? String(body.previewUrl) : null,
            rlInstallDir,
            onProgress: (percent, message) => {
              broadcastSse("workshop-download", {
                bakkesMapId: body.bakkesMapId || "",
                percent,
                message,
              });
            },
          });
          const refreshed = await discoverWorkshopMaps();
          const textures = getWorkshopTexturesStatus(rlInstallDir);
          sendJson(res, 200, { ok: true, map: installed, maps: refreshed.maps, textures });
        } catch (err) {
          sendJson(res, 500, {
            ok: false,
            error: err instanceof Error ? err.message : "Workshop map download failed.",
          });
        }
        return;
      }

      if (pathname === "/api/workshop/config" && req.method === "POST") {
        const body = await readJsonBody(req);
        const folders = Array.isArray(body.customFolders) ? body.customFolders.map(String) : [];
        const saved = saveWorkshopConfig({ customFolders: folders });
        const discovered = await discoverWorkshopMaps();
        sendJson(res, 200, {
          ok: true,
          customFolders: saved.customFolders,
          maps: discovered.maps,
          roots: discovered.roots,
        });
        return;
      }

      if (pathname === "/api/workshop/thumb" && req.method === "GET") {
        const mapId = urlObj.searchParams.get("id") || "";
        const map = getDiscoveredWorkshopMapById(mapId);
        if (!map || !map.localPreviewPath || !fs.existsSync(map.localPreviewPath)) {
          res.writeHead(404);
          res.end();
          return;
        }
        const ext = path.extname(map.localPreviewPath).toLowerCase();
        const mime =
          ext === ".png"
            ? "image/png"
            : ext === ".webp"
              ? "image/webp"
              : "image/jpeg";
        res.writeHead(200, {
          "Content-Type": mime,
          "Cache-Control": "public, max-age=3600",
        });
        fs.createReadStream(map.localPreviewPath).pipe(res);
        return;
      }

      if (pathname === "/api/workshop/launch" && req.method === "POST") {
        const body = await readJsonBody(req);
        const mapId = String(body.mapId || "");
        let map = getDiscoveredWorkshopMapById(mapId);
        if (!map) {
          await discoverWorkshopMaps();
          map = getDiscoveredWorkshopMapById(mapId);
        }
        if (!map || !fs.existsSync(map.mapFilePath)) {
          sendJson(res, 404, { ok: false, error: "Workshop map not found on disk. Click Refresh Maps." });
          return;
        }

        const safety = await inspectProcessSafety();
        if (!safety.safeToLaunchOffline) {
          sendJson(res, 409, {
            ok: false,
            error: "Close normal EAC Rocket League before launching a Workshop map.",
            safety,
          });
          return;
        }

        const installs = await detectRocketLeagueInstalls();
        const selectedInstall = installs[0];
        const { launcher: wsMappedLauncher, launcherArg: wsMappedLauncherArg } =
          mapPlatformToRlbotLauncher(selectedInstall?.platform ?? "epic");
        const playerName = sanitizeUe3PlayerName(String(body.playerName || "Player"));
        const multiplayer = Boolean(body.multiplayer);
        const unlimitedBoost = body.unlimitedBoost !== false;
        const allowedPeerIds: string[] = Array.isArray(body.allowedPeerIds)
          ? body.allowedPeerIds.map(String).filter(Boolean)
          : [];
        const matchId = `ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const matchPassword = generateMatchPassword();

        const bootstrapToml = buildMatchToml({
          mapUpk: "Stadium_P",
          existingMatchBehavior: "Restart",
          blueBotConfigPaths: [],
          orangeBotConfigPaths: [],
          includeLocalHumanBlue: true,
          humanName: playerName || undefined,
          matchLength: "Unlimited",
          boostAmount: "UnlimitedBoost",
          gameSpeed: "Default",
          skipReplays: true,
          launcher: safety.offlineRlbotRunning ? "NoLaunch" : wsMappedLauncher,
          launcherArg: safety.offlineRlbotRunning ? "" : wsMappedLauncherArg,
        });

        let hostPublicUdp = "";
        let hostLanUdp = "";
        let sessionKeyB64 = String(body.sessionKeyB64 || "");
        let rlExpectedPassword = "";

        if (multiplayer) {
          clearJoinBarriers();
          if (activeHostTunnel) {
            activeHostTunnel.close();
            activeHostTunnel = null;
          }
          if (activeClientTunnel) {
            activeClientTunnel.close();
            activeClientTunnel = null;
          }
          const sessionKey = resolveBackendSessionKey(sessionKeyB64, matchId);
          sessionKeyB64 = sessionKey.toString("base64");
          const wsHostUserId = String(body.userId || "host");
          openBinaryRelay(wsHostUserId, String(body.signalingUrl || defaultSignalingUrl));
          activeHostTunnel = new HostUdpTunnel({
            sessionKey,
            rlTargetPort: 7777,
            allowedPeerIds,
            onRelayOutRaw: (peerId, frameBuf) => activeBinaryRelay?.send(peerId, frameBuf) ?? false,
            onRelayOut: (peerId, frameB64) => {
              broadcastSse("tunnel-relay-out", { targetUserId: peerId, payloadB64: frameB64 });
            },
          });
          const hostInfo = await activeHostTunnel.start(0);
          hostPublicUdp = hostInfo.publicEndpoint || "";
          hostLanUdp = hostInfo.localLanEndpoint || "";
          rlExpectedPassword = refreshCachedRlListenPassword();
          activeHostMatchMeta = {
            matchId,
            mapUpk: map.title,
            mode: "workshop",
            playlist: "workshop",
            matchFormat: "long",
            matchPassword,
          };
        }

        // Always guarantee Workshop Textures (EditorMaterials.upk, etc.) are installed before launch
        // so cars & arenas NEVER load black or untextured!
        if (selectedInstall?.installDir) {
          try {
            await ensureWorkshopTexturesInstalled(selectedInstall.installDir, (pct, msg) => {
              broadcastSse("launch-stage", {
                stage: "opening_lan",
                percent: Math.min(48, Math.max(15, Math.round(15 + pct * 0.33))),
                message: msg,
              });
            });
          } catch {
            // non-fatal; continue with local staging
          }
        }

        const staged = stageWorkshopMapToCookedMods(map.mapFilePath, selectedInstall?.installDir || "");
        const wsCmd = buildWorkshopHostCommand(staged.stagedUpkName, {
          multiplayer,
          hostPlayerName: playerName,
          unlimitedBoost,
        });

        broadcastSse("launch-stage", {
          stage: "opening_lan",
          percent: 55,
          message: `Loading Workshop map: ${map.title}...`,
        });

        if (safety.offlineRlbotRunning) {
          await rlbotController.sendConsoleCommands([wsCmd]);
        } else {
          await rlbotController.launchViaRlbotAndRunCommands({
            tomlContent: bootstrapToml,
            waitForFieldInfoTimeoutMs: 95_000,
            waitForSecondFieldInfoMs: multiplayer ? 14_000 : 8_000,
            settleBeforeCommandsMs: 700,
            verifyUdpPortBound: multiplayer ? 7777 : 0,
            getCommands: async () => [wsCmd],
          });
        }

        // Arm live Launch.log password watcher for Party Workshop hosts so friends auto-sync ListenServer password!
        if (multiplayer && allowedPeerIds.length > 0) {
          armHostJoinBarrier({
            allowedPeerIds,
            matchToml: null,
            hostTeamCmds: [],
            onStartObserver: () => {},
            timeoutMs: 65_000,
          });
        }

        minimizeHubAndFocusRocketLeague().catch(() => {});
        broadcastSse("launch-stage", {
          stage: "in_match",
          percent: 100,
          message: `Workshop Live: ${map.title}`,
        });

        sendJson(res, 200, {
          ok: true,
          matchId,
          mapId: map.id,
          mapTitle: map.title,
          mapFileName: map.mapFileName,
          stagedUpkName: staged.stagedUpkName,
          bakkesMapId: map.bakkesMapId,
          downloadUrl: map.downloadUrl,
          previewUrl: map.previewUrl,
          multiplayer,
          transport: multiplayer ? "p2p" : "local",
          matchPassword,
          rlExpectedPassword,
          hostPublicUdp,
          hostLanUdp,
          sessionKeyB64,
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

      if (pathname === "/api/accounts/detected" && req.method === "GET") {
        sendJson(res, 200, { ok: true, accounts: detectLocalPlatformAccounts() });
        return;
      }

      if (pathname === "/api/career/replace" && req.method === "POST") {
        const body = await readJsonBody(req);
        const career =
          body.career && typeof body.career === "object"
            ? replaceCareerProfile(body.career as Parameters<typeof replaceCareerProfile>[0])
            : loadCareerProfile();
        sendJson(res, 200, { ok: true, career });
        return;
      }

      if (pathname === "/api/career/reset" && req.method === "POST") {
        const fresh = createDefaultCareerProfile(600);
        saveCareerProfile(fresh);
        sendJson(res, 200, { ok: true, career: fresh });
        return;
      }

      if (pathname === "/api/bots/health" && req.method === "GET") {
        sendJson(res, 200, { ok: true, health: loadBotHealthStore() });
        return;
      }

      if (pathname === "/api/bots/vote" && req.method === "POST") {
        const body = await readJsonBody(req);
        const verdict = String(body.verdict || "fair") as BotVoteVerdict;
        const allowedVerdicts: BotVoteVerdict[] = ["fair", "too_easy", "too_hard", "afk_broken"];
        const safeVerdict: BotVoteVerdict = allowedVerdicts.includes(verdict) ? verdict : "fair";
        const updated = recordBotFeedback({
          botId: String(body.botId || ""),
          botEngine: String(body.botEngine || body.gamertag || ""),
          gamertag: String(body.gamertag || body.botEngine || "Bot"),
          mode: String(body.mode || "2v2"),
          verdict: safeVerdict,
          stars: typeof body.stars === "number" ? body.stars : undefined,
        });
        sendJson(res, 200, { ok: true, health: updated });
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

      if (pathname === "/api/rllobby/lobbies" && req.method === "GET") {
        const r = await fetch("https://rllobby.martinn.no/rllobby/lobby", {
          signal: AbortSignal.timeout(6000),
          headers: { "User-Agent": "KickoffHub/1.0" },
        });
        if (!r.ok) {
          throw new Error(`RLLobby server list unavailable (HTTP ${r.status})`);
        }
        const data = (await r.json()) as { lobbies?: Array<Record<string, unknown>> };
        const lobbies = Array.isArray(data.lobbies) ? data.lobbies : [];
        lobbies.sort((a, b) => Number(b.playerCount ?? 0) - Number(a.playerCount ?? 0));
        sendJson(res, 200, { ok: true, lobbies });
        return;
      }

      if (pathname === "/api/career" && req.method === "GET") {
        sendJson(res, 200, { ok: true, career: loadCareerProfile() });
        return;
      }

      if (pathname === "/api/match/queue-launch" && req.method === "POST") {
        const body = await readJsonBody(req);
        const platform = String(body.platform || "steam").toLowerCase();
        const playlist = normalizePlaylistId(String(body.playlist || "ranked_2v2"));
        const mode = /^[1-3]v[1-3]$/i.test(String(body.mode || ""))
          ? (String(body.mode).toLowerCase() as "1v1" | "2v2" | "3v3")
          : "2v2";
        const matchFormat: "long" | "short" = body.matchFormat === "short" ? "short" : "long";
        const teamSize = mode === "1v1" ? 1 : mode === "2v2" ? 2 : 3;
        const mapUpk = String(body.mapUpk || "Stadium_P");
        const isSquad = Boolean(body.isSquad);
        const squadBlueHumans = Math.max(1, Math.min(teamSize, Number(body.squadBlueHumans) || 1));
        const squadOrangeHumans = Math.max(0, Math.min(teamSize, Number(body.squadOrangeHumans) || 0));
        const hostTeam = String(body.hostTeam || "blue");
        const allowedPeerIds = Array.isArray(body.allowedPeerIds)
          ? (body.allowedPeerIds as string[]).filter(Boolean)
          : [];
        const playerName =
          typeof body.playerName === "string" && body.playerName.trim()
            ? sanitizeUe3PlayerName(body.playerName)
            : "";
        const launchBakkesMod = Boolean(body.launchBakkesMod);
        const tournamentId = typeof body.tournamentId === "string" ? body.tournamentId : undefined;
        const tournamentMatchId = typeof body.tournamentMatchId === "string" ? body.tournamentMatchId : undefined;

        clearJoinBarriers();
        if (activeHostTunnel) {
          activeHostTunnel.close();
          activeHostTunnel = null;
        }
        if (activeClientTunnel) {
          activeClientTunnel.close();
          activeClientTunnel = null;
        }
        telemetryObserver.stop();
        hideInGameHud();

        broadcastSse("launch-stage", {
          stage: "verifying_no_eac",
          percent: 10,
          message: "Verifying Zero-EAC offline guard...",
        });
        const safety = await inspectProcessSafety();
        if (!safety.safeToLaunchOffline) {
          throw new Error(
            `EAC_BLOCKED: Cannot launch offline while ${safety.blockingProcesses
              .map((p) => p.name)
              .join(", ")} is running. Close online Rocket League first.`
          );
        }

        const bakkesPath = getRlbotPaths().bakkesExe;
        if (launchBakkesMod && fs.existsSync(bakkesPath)) {
          const bm = spawn(bakkesPath, [], { detached: true, stdio: "ignore", windowsHide: true });
          bm.unref();
          await new Promise((r) => setTimeout(r, 400));
        }

        const effectivePlatform = await resolveInstalledPlatform(platform);
        const { launcher: mappedLauncher, launcherArg: mappedLauncherArg } =
          mapPlatformToRlbotLauncher(effectivePlatform);
        const effectiveLauncher = safety.offlineRlbotRunning ? "NoLaunch" : mappedLauncher;
        const effectiveLauncherArg = safety.offlineRlbotRunning ? "" : mappedLauncherArg;
        broadcastSse("launch-stage", {
          stage: "starting_rlbot",
          percent: 22,
          message: safety.offlineRlbotRunning
            ? "Rocket League already active — loading straight into new Private Match..."
            : `Starting RLBot v5 Core (${mappedLauncher} No-EAC)...`,
        });
        await rlbotController.ensureRunning();

        const career = loadCareerProfile();
        const plRec = career.playlists[playlist];
        const playerMmr = Number(body.playerMmr) || plRec?.mmr || 600;
        const matchmakingTargetMmr = computePlacementTargetMmr({
          currentMmr: playerMmr,
          wins: plRec?.wins ?? 0,
          losses: plRec?.losses ?? 0,
          matchesPlayed: plRec?.matchesPlayed ?? 0,
          isCasual: playlist.startsWith("casual"),
        });
        const hist = career.matchHistory || [];
        const histCount = Math.max(1, hist.length);
        const totalCareerMatches = Math.max(career.lifetimeStats?.totalMatches ?? 0, hist.length);
        const totalCareerWins = Math.max(
          career.lifetimeStats?.totalWins ?? 0,
          hist.filter((m) => m.won).length
        );
        const weakPointCounts: Record<string, number> = {};
        for (const m of hist.slice(0, 12)) {
          for (const wp of m.weakPoints || []) {
            if (wp.severity === "strength") continue;
            weakPointCounts[wp.id] = (weakPointCounts[wp.id] || 0) + (wp.severity === "critical" ? 2 : 1);
          }
        }
        const playerAdaptiveStats = {
          matchesPlayed: totalCareerMatches,
          winRatePct: totalCareerMatches > 0 ? Math.round((totalCareerWins / totalCareerMatches) * 100) : 50,
          avgGoalsPerMatch:
            hist.length > 0 ? hist.reduce((a, m) => a + (m.scoreboard?.goals || 0), 0) / histCount : 0,
          avgSavesPerMatch:
            hist.length > 0 ? hist.reduce((a, m) => a + (m.scoreboard?.saves || 0), 0) / histCount : 0,
          avgSpeedUu:
            hist.length > 0 ? hist.reduce((a, m) => a + (m.metrics?.avgSpeedUu || 1250), 0) / histCount : 1250,
          zeroBoostPct:
            hist.length > 0 ? hist.reduce((a, m) => a + (m.metrics?.zeroBoostPct || 10), 0) / histCount : 10,
          weakPointCounts,
        };

        // 100% Weak-Point-Adaptive Randomized Bot Style (manual playstyle overrides removed!)
        const adaptivePreferredStyle = pickAdaptiveBotStyle({
          botMmr: matchmakingTargetMmr,
          mode,
          playerStats: playerAdaptiveStats,
        });

        const liveBotMmrs: Record<string, number> =
          body.liveBotMmrs && typeof body.liveBotMmrs === "object"
            ? (body.liveBotMmrs as Record<string, number>)
            : {};
        const installedBots = scanInstalledBots();
        const needBlueBots = Math.max(0, teamSize - squadBlueHumans);
        const needOrangeBots = Math.max(0, teamSize - squadOrangeHumans);

        if ((needBlueBots > 0 || needOrangeBots > 0) && installedBots.length === 0) {
          throw new Error(
            "Local RLBot v5 Botpack is not installed yet. Install the Botpack in Packages (~3 min once) — Kickoff Hub uses 100% custom ranked bots (zero Psyonix defaults)."
          );
        }

        // Combine in-memory recent session launches + saved match history so bots NEVER repeat 3 games in a row!
        const savedBotGroups = hist
          .slice(0, 3)
          .map((m) => [...(m.opponents || []), ...(m.teammates || [])].filter(Boolean));
        const combinedRecentGroups = [...recentLaunchedBotGroups, ...savedBotGroups].slice(0, 3);

        const brokenBotModes = getBrokenBotModesMap();
        const blueAssigned = selectMmrMatchedBots({
          targetMmr: matchmakingTargetMmr,
          count: needBlueBots,
          mode,
          installedBots,
          recentMatchBotGroups: combinedRecentGroups,
          liveBotMmrs,
          preferredPlaystyle: adaptivePreferredStyle,
          brokenBotModes,
        });
        const orangeAssigned = selectMmrMatchedBots({
          targetMmr: matchmakingTargetMmr,
          count: needOrangeBots,
          mode,
          installedBots,
          excludeGamertags: blueAssigned.map((b) => b.gamertag),
          excludeBotIds: blueAssigned.map((b) => b.botId),
          recentMatchBotGroups: combinedRecentGroups,
          liveBotMmrs,
          preferredPlaystyle: adaptivePreferredStyle,
          brokenBotModes,
        });
        const newlyPickedTags = [
          ...orangeAssigned.map((b) => b.gamertag),
          ...blueAssigned.map((b) => b.gamertag),
        ];
        if (newlyPickedTags.length > 0) {
          recentLaunchedBotGroups.unshift(newlyPickedTags);
          if (recentLaunchedBotGroups.length > 4) recentLaunchedBotGroups.pop();
        }

        const { rlbotRoot: queueRlbotRoot } = getRlbotPaths();
        const queueTempDir = path.join(queueRlbotRoot, "tmp");
        const customCars: TomlCarSpec[] = [
          ...blueAssigned.map((b): TomlCarSpec => ({
            team: 0,
            type: "rlbot",
            name: b.gamertag,
            configPath: prepareKilobyteConfigIfNeeded(b.configPath, b.estimatedMmr, queueTempDir),
          })),
          ...orangeAssigned.map((b): TomlCarSpec => ({
            team: 1,
            type: "rlbot",
            name: b.gamertag,
            configPath: prepareKilobyteConfigIfNeeded(b.configPath, b.estimatedMmr, queueTempDir),
          })),
        ];

        const opponentAvgMmr =
          orangeAssigned.length > 0
            ? Math.round(orangeAssigned.reduce((a, b) => a + b.estimatedMmr, 0) / orangeAssigned.length)
            : playerMmr;

        const botParticipants = [
          ...blueAssigned.map((b) => ({
            botId: b.botId,
            gamertag: b.gamertag,
            botEngine: b.botName,
            team: 0 as const,
            mmrBefore: b.estimatedMmr,
            consistency: b.consistency,
            role: b.role,
            playstyle: pickAdaptiveBotStyle({
              botMmr: b.estimatedMmr,
              botEngine: b.botName,
              mode,
              playerStats: playerAdaptiveStats,
            }),
          })),
          ...orangeAssigned.map((b) => ({
            botId: b.botId,
            gamertag: b.gamertag,
            botEngine: b.botName,
            team: 1 as const,
            mmrBefore: b.estimatedMmr,
            consistency: b.consistency,
            role: b.role,
            playstyle: pickAdaptiveBotStyle({
              botMmr: b.estimatedMmr,
              botEngine: b.botName,
              mode,
              playerStats: playerAdaptiveStats,
            }),
          })),
        ];

        const startObserver = () => {
          const expectedTeam: 0 | 1 | undefined =
            hostTeam === "spectator" ? undefined : hostTeam === "orange" ? 1 : 0;
          telemetryObserver.start(
            {
              playlist,
              mode,
              matchFormat,
              arena: mapUpk,
              playerMmr,
              opponentAvgMmr,
              opponents: orangeAssigned.map((b) => b.gamertag),
              teammates: blueAssigned.map((b) => b.gamertag),
              expectedHumanTeam: expectedTeam,
              localPlayerName: playerName || undefined,
              botParticipants,
              tournamentId,
              tournamentMatchId,
            },
            (summary, updatedCareer) => {
              hideInGameHud();
              hideMercyWarningPopup();
              clearLivePresence();
              broadcastSse("mercy-cleared", { ok: true });
              broadcastSse("match-completed", { summary, career: updatedCareer });
              broadcastSse("launch-stage", {
                stage: "idle",
                percent: 0,
                message:
                  summary.endReason === "mercy_rule"
                    ? "21-goal Mercy Rule — ending match server & returning to Hub (RL stays open)"
                    : "Match finished — ending match server & returning to Hub (RL stays open)",
              });

              const closeDelayMs = summary.endReason === "mercy_rule" ? 450 : 1800;
              setTimeout(() => {
                // Keep RocketLeague.exe open for instant next-match transition; only close match server & tunnel!
                rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
                rlbotController.stopMatch(false).catch(() => {});
                if (activeHostTunnel) {
                  activeHostTunnel.close();
                  activeHostTunnel = null;
                  activeHostMatchMeta = null;
                }
                if (activeClientTunnel) {
                  activeClientTunnel.close();
                  activeClientTunnel = null;
                }
                restoreHubWindow().catch(() => {});
              }, closeDelayMs);
            },
            {
              onMatchVoided: (ev) => {
                hideInGameHud();
                hideMercyWarningPopup();
                clearLivePresence();
                broadcastSse("mercy-cleared", { ok: true });
                broadcastSse("match-voided", ev);
                broadcastSse("launch-stage", {
                  stage: "idle",
                  percent: 0,
                  message: ev.reason,
                });
                setTimeout(() => {
                  rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
                  rlbotController.stopMatch(false).catch(() => {});
                  if (activeHostTunnel) {
                    activeHostTunnel.close();
                    activeHostTunnel = null;
                    activeHostMatchMeta = null;
                  }
                  if (activeClientTunnel) {
                    activeClientTunnel.close();
                    activeClientTunnel = null;
                  }
                  restoreHubWindow().catch(() => {});
                }, 400);
              },
              onMercyWarning: (ev) => {
                showMercyWarningPopup(ev);
                broadcastSse("mercy-warning", ev);
              },
              onMercyCleared: () => {
                hideMercyWarningPopup();
                broadcastSse("mercy-cleared", { ok: true });
              },
              onLiveHudTick: (hud) => {
                updateInGameHud(hud);
                emitLivePresenceTick(hud);
              },
            }
          );
        };

        const matchPassword = generateMatchPassword();

        // Open Encrypted Private P2P Tunnel for ALL Ranked/Casual matches (solo + squad) so friends can live-spectate!
        // If LAN listen fails on a solo match, seamlessly fall back to instant soloToml with zero regression.
        broadcastSse("launch-stage", {
          stage: "opening_tunnel",
          percent: 30,
          message: isSquad
            ? "Opening 256-bit Encrypted Private Match Tunnel..."
            : "Opening Spectatable Private Ranked Arena...",
        });
        const matchId =
          String(body.matchId || "").trim() || `qhost-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const sessionKey = resolveBackendSessionKey(String(body.sessionKeyB64 || ""), matchId);
        openBinaryRelay(String(body.localUserId || ""), String(body.signalingUrl || defaultSignalingUrl));
        activeHostTunnel = new HostUdpTunnel({
          sessionKey,
          rlTargetPort: 7777,
          allowedPeerIds,
          onRelayOutRaw: (peerId, frameBuf) => activeBinaryRelay?.send(peerId, frameBuf) ?? false,
          onRelayOut: (peerId, frameB64) => {
            broadcastSse("tunnel-relay-out", { targetUserId: peerId, payloadB64: frameB64 });
          },
        });
        const tunnelInfo = await activeHostTunnel.start(0);
        activeHostMatchMeta = { matchId, mapUpk, mode, playlist, matchFormat, matchPassword };

        // NOTE: NEVER pass ?Password= to UE3 LAN Listen Server (Rocket League's ListenServer_TA replaces
        // URL passwords with a random internal hash and rejects clients with InvalidPassword!).
        // Security is 100% enforced by our 256-bit AES-256-GCM HostUdpTunnel + strict allowedPeerIds allowlist!
        const lanHostCmd = buildLanHostCommand(
          mapUpk,
          matchFormat === "short" ? ["Max5"] : [],
          "",
          playerName,
          mode
        );
        const onLanServerReady = () => {
          broadcastSse("launch-stage", {
            stage: "waiting_players",
            percent: 82,
            message:
              allowedPeerIds.length > 0
                ? "Private Server live — waiting for all players to connect before starting..."
                : "Private Server live — spawning match players...",
          });
        };

        broadcastSse("launch-stage", {
          stage: "opening_lan",
          percent: 45,
          message: safety.offlineRlbotRunning
            ? "Rocket League active — opening Private Server..."
            : `Launching Rocket League (${mappedLauncher}, No-EAC) & opening Private Match...`,
        });

        let lanOpened = false;
        if (safety.offlineRlbotRunning) {
          // Fast warm path: RL is already connected to RLBotServer — open Private LAN directly (zero dummy-map race!)
          lanOpened = await rlbotController.openLanServerDirectly({
            lanCommand: lanHostCmd,
            timeoutMs: 16_000,
            verifyUdpPort: 7777,
            onReady: onLanServerReady,
          });
        }
        if (!lanOpened) {
          // Cold launch (or warm fallback): load clean Freeplay bootstrap (0 Psyonix bots!) then open Private LAN!
          const bootstrapToml = buildMatchToml({
            mapUpk: getDistinctBootstrapMap(mapUpk),
            existingMatchBehavior: "Restart",
            blueBotConfigPaths: [],
            orangeBotConfigPaths: [],
            includeLocalHumanBlue: false,
            freeplay: true,
            launcher: effectiveLauncher,
            launcherArg: effectiveLauncherArg,
          });
          const lanHostRes = await rlbotController.launchViaRlbotAndRunCommands({
            tomlContent: bootstrapToml,
            waitForFieldInfoTimeoutMs: 95_000,
            waitForSecondFieldInfoMs: 32_000,
            ignoreStaleFieldInfoMs: safety.offlineRlbotRunning ? 600 : 0,
            settleBeforeCommandsMs: 800,
            retryCommandsAfterMs: 12_000,
            verifyUdpPortBound: 7777,
            onFieldInfo: () => {
              broadcastSse("launch-stage", {
                stage: "opening_lan",
                percent: 64,
                message: "Rocket League ready — creating Private Server...",
              });
            },
            getCommands: async () => [lanHostCmd],
            onSecondFieldInfo: onLanServerReady,
          });
          lanOpened = lanHostRes.secondFieldInfoReceived;
        }
        if (!lanOpened) {
          if (!isSquad) {
            if (activeHostTunnel) {
              activeHostTunnel.close();
              activeHostTunnel = null;
              activeHostMatchMeta = null;
            }
            const soloToml = buildMatchToml({
              mapUpk,
              existingMatchBehavior: "Restart",
              blueBotConfigPaths: [],
              orangeBotConfigPaths: [],
              customCars,
              includeLocalHumanBlue: true,
              humanName: playerName || undefined,
              matchLength: "FiveMinutes",
              boostAmount: "NormalBoost",
              gameSpeed: "Default",
              maxScore: matchFormat === "short" ? "FiveGoals" : "Unlimited",
              skipReplays: false,
              launcher: "NoLaunch",
            });
            await rlbotController.startMatchFromToml(soloToml);
            const soloIntegrityCmds = [
              ...buildMatchIntegrityCommands({
                mode,
                disableMatchAdmin: true,
                disableAutoFillBots: true,
                lockTeamSelection: true,
              }),
              ...(playerName ? [`SetName ${playerName}`] : []),
            ];
            await rlbotController.sendConsoleCommands(soloIntegrityCmds).catch(() => {});
            setTimeout(() => {
              rlbotController.sendConsoleCommands(soloIntegrityCmds).catch(() => {});
            }, 1500);
            rlbotController.deprioritizeBotProcesses().catch(() => {});
            startObserver();
            minimizeHubAndFocusRocketLeague().catch(() => {});
            broadcastSse("launch-stage", {
              stage: "in_match",
              percent: 100,
              message: `Live ${mode.toUpperCase()} Match Active (Background Mode · No-EAC)`,
            });
            sendJson(res, 200, {
              ok: true,
              transport: "p2p",
              privateLocked: true,
              playlist,
              mode,
              mapUpk,
              opponentAvgMmr,
              blueBots: blueAssigned.map((b) => b.gamertag),
              orangeBots: orangeAssigned.map((b) => b.gamertag),
            });
            return;
          }
          await abortMatchCleanly("Failed to open Private LAN server — match cancelled (0 MMR lost).");
          throw new Error("Failed to open Private LAN server — please try again.");
        }
        await new Promise((r) => setTimeout(r, 400));

        const pendingQueueToml =
          customCars.length > 0
            ? buildMatchToml({
                mapUpk,
                existingMatchBehavior: "ContinueAndSpawn",
                blueBotConfigPaths: [],
                orangeBotConfigPaths: [],
                customCars,
                includeLocalHumanBlue: hostTeam === "blue",
                humanName: playerName || undefined,
                matchLength: "FiveMinutes",
                boostAmount: "NormalBoost",
                gameSpeed: "Default",
                maxScore: matchFormat === "short" ? "FiveGoals" : "Unlimited",
                skipReplays: false,
                launcher: "NoLaunch",
              })
            : null;

        const p2pHostCmd =
          hostTeam === "spectator" ? "spectate" : hostTeam === "orange" ? "ChangeTeam 1" : "ChangeTeam 0";
        const matchIntegrityCmds = buildMatchIntegrityCommands({
          mode,
          disableMatchAdmin: true,
          disableAutoFillBots: true,
          lockTeamSelection: hostTeam !== "spectator",
        });
        const p2pHostCmds = [...matchIntegrityCmds, ...(playerName ? [`SetName ${playerName}`] : []), p2pHostCmd];

        if (allowedPeerIds.length > 0) {
          // PRE-MATCH BARRIER: Lock out Psyonix autofill & Match Admin immediately, hold Host in spectate until all players join!
          const barrierIntegrity = buildMatchIntegrityCommands({
            mode,
            disableMatchAdmin: true,
            disableAutoFillBots: true,
            lockTeamSelection: false,
          });
          const holdCmds = [...barrierIntegrity, ...(playerName ? [`SetName ${playerName}`] : []), "spectate"];
          await rlbotController.sendConsoleCommands(holdCmds).catch(() => {});
          armHostJoinBarrier({
            allowedPeerIds,
            matchToml: pendingQueueToml,
            hostTeamCmds: p2pHostCmds,
            onStartObserver: startObserver,
            timeoutMs: 55_000,
          });
          broadcastSse("launch-stage", {
            stage: "waiting_players",
            percent: 88,
            message: `Private Server live — waiting for all players to join (1/${allowedPeerIds.length + 1})...`,
          });
        } else {
          // Lock out Psyonix autofill + Match Admin + place Host on assigned team BEFORE spawning exact RLBot cars!
          await rlbotController.sendConsoleCommands(p2pHostCmds).catch(() => {});
          await new Promise((r) => setTimeout(r, 350));
          if (pendingQueueToml) {
            await rlbotController.startMatchFromToml(pendingQueueToml);
          }
          await new Promise((r) => setTimeout(r, 450));
          await rlbotController.sendConsoleCommands(p2pHostCmds).catch(() => {});
          setTimeout(() => {
            rlbotController.sendConsoleCommands(p2pHostCmds).catch(() => {});
          }, 1600);
          startObserver();
          minimizeHubAndFocusRocketLeague().catch(() => {});
          broadcastSse("launch-stage", {
            stage: "in_match",
            percent: 100,
            message: "Host loaded — Match LIVE!",
          });
        }
        const detectedHostRlPass = refreshCachedRlListenPassword();
        sendJson(res, 200, {
          ok: true,
          matchId,
          transport: "p2p",
          privateLocked: true,
          waitingForPlayers: allowedPeerIds.length > 0,
          playlist,
          matchPassword,
          rlExpectedPassword: detectedHostRlPass,
          mapUpk,
          mode,
          opponentAvgMmr,
          hostPublicUdp: tunnelInfo.publicEndpoint || "",
          hostLanUdp: tunnelInfo.localLanEndpoint,
          sessionKeyB64: sessionKey.toString("base64"),
          relayFallback: true,
          blueBots: blueAssigned.map((b) => b.gamertag),
          orangeBots: orangeAssigned.map((b) => b.gamertag),
          tournamentId,
          tournamentMatchId,
        });
        return;
      }

      if (pathname === "/api/match/launch" && req.method === "POST") {
        const body = await readJsonBody(req);
        const platform = String(body.platform || "steam").toLowerCase();
        const transport = (body.transport || "p2p") as "rockethost" | "p2p";
        const mapUpk = String(body.mapUpk || "Stadium_P");
        const mode = /^[1-4]v[1-4]$/i.test(String(body.mode || ""))
          ? String(body.mode).toLowerCase()
          : "3v3";
        const difficulty = (body.difficulty || "medium") as "easy" | "medium" | "hard";
        const hardSubTier = (body.hardSubTier || "gc") as "gc" | "ssl";
        const blueBotNames = Array.isArray(body.blueBots) ? (body.blueBots as string[]) : [];
        const orangeBotNames = Array.isArray(body.orangeBots) ? (body.orangeBots as string[]) : [];
        const blueBotCount = Number(body.blueBotCount ?? blueBotNames.length);
        const orangeBotCount = Number(body.orangeBotCount ?? orangeBotNames.length);
        const launchBakkesMod = Boolean(body.launchBakkesMod);
        const isSquad = Boolean(body.isSquad);
        const hostTeam = String(body.hostTeam || "blue");
        const allowedPeerIds = Array.isArray(body.allowedPeerIds)
          ? (body.allowedPeerIds as string[]).filter(Boolean)
          : [];
        const playerName =
          typeof body.playerName === "string" && body.playerName.trim()
            ? sanitizeUe3PlayerName(body.playerName)
            : "";
        const rocketHostServer = String(body.rocketHostServer || "");
        const mutators: MatchMutatorOptions =
          body.mutators && typeof body.mutators === "object"
            ? (body.mutators as MatchMutatorOptions)
            : {};

        // Fresh 12-char cryptographic password so NOBODY outside your squad can ever join!
        const matchPassword = generateMatchPassword();

        // Close any stale tunnels & barriers from prior matches so UDP ports never collide
        clearJoinBarriers();
        if (activeHostTunnel) {
          activeHostTunnel.close();
          activeHostTunnel = null;
        }
        if (activeClientTunnel) {
          activeClientTunnel.close();
          activeClientTunnel = null;
        }

        // 1. Pre-launch Zero-EAC safety gate (blocks if online/EAC Rocket League is already open)
        broadcastSse("launch-stage", {
          stage: "verifying_no_eac",
          percent: 8,
          message: "Verifying Zero-EAC safety guard...",
        });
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

        const effectiveLaunchPlatform = await resolveInstalledPlatform(platform);
        const { launcher: launchMapped, launcherArg: launchMappedArg } =
          mapPlatformToRlbotLauncher(effectiveLaunchPlatform);
        const launcher = safety.offlineRlbotRunning ? "NoLaunch" : launchMapped;
        const launcherArg = safety.offlineRlbotRunning ? "" : launchMappedArg;

        broadcastSse("launch-stage", {
          stage: "starting_rlbot",
          percent: 16,
          message: safety.offlineRlbotRunning
            ? "Rocket League already active — transitioning straight into new match..."
            : `Starting RLBot v5 Server Core (${launchMapped} No-EAC launcher)...`,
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
            percent: 24,
            message: `Checking live bots on RocketHost (${targetServer})...`,
          });
          const liveBots = await fetchRocketHostBots(targetServer);
          const blueResolved = resolveBotsAgainstLiveList({
            liveBots,
            requestedBots: blueBotNames,
            count: blueBotCount,
            difficulty,
            hardSubTier,
            mode,
          });
          const orangeResolved = resolveBotsAgainstLiveList({
            liveBots,
            requestedBots: orangeBotNames,
            count: orangeBotCount,
            difficulty,
            hardSubTier,
            mode,
          });

          // Allocate third-party RocketHost cloud match in parallel while RLBotServer launches Rocket League
          broadcastSse("launch-stage", {
            stage: "waiting_game",
            percent: 38,
            message: `Launching Rocket League via RLBot (${launcher}, No-EAC) & allocating Public Cloud Server...`,
          });

          const rhostPromise = requestRocketHostMatch({
            serverAddress: targetServer,
            mapUpk,
            blueBots: blueResolved.resolved,
            orangeBots: orangeResolved.resolved,
            password: matchPassword,
            mutators,
          });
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
            waitForSecondFieldInfoMs: 35_000,
            onFieldInfo: () => {
              broadcastSse("launch-stage", {
                stage: "joining_match",
                percent: 62,
                message: "Rocket League ready via RLBot — connecting to Public Cloud Match...",
              });
            },
            getCommands: async () => {
              allocatedAddress = await rhostPromise;
              broadcastSse("launch-stage", {
                stage: "joining_match",
                percent: 74,
                message: `Sending you into Public Cloud Match (${allocatedAddress})...`,
              });
              const nameParam = playerName ? `?Name=${playerName}` : "";
              return [`start ${allocatedAddress}/?Lan?Password=${matchPassword}${nameParam}`];
            },
            onSecondFieldInfo: () => {
              broadcastSse("launch-stage", {
                stage: "joining_match",
                percent: 92,
                message: "Arrived in Cloud Match — placing you on your team...",
              });
            },
          });

          // Anti-lag CPU boost for RocketLeague.exe + place host into Blue/Orange/Spectator immediately
          rlbotController.deprioritizeBotProcesses().catch(() => {});
          const postTeamCmd =
            hostTeam === "spectator" ? "spectate" : hostTeam === "orange" ? "ChangeTeam 1" : "ChangeTeam 0";
          const cloudPostCmds = [...(playerName ? [`SetName ${playerName}`] : []), postTeamCmd];
          await new Promise((r) => setTimeout(r, 500));
          await rlbotController.sendConsoleCommands(cloudPostCmds).catch(() => {});
          setTimeout(() => {
            rlbotController.sendConsoleCommands(cloudPostCmds).catch(() => {});
          }, 1600);

          // Also track Public Cloud matches (1v3, 2v4, etc.) so match counts, Stats Cards & Coach stay 100% up to date!
          const cloudPlaylist: PlaylistId =
            mode === "1v1" ? "casual_1v1" : mode === "2v2" ? "casual_2v2" : "casual_3v3";
          const cloudCareer = loadCareerProfile();
          const cloudPlayerMmr = cloudCareer.playlists[cloudPlaylist]?.mmr ?? 600;
          const cloudOppMmr =
            difficulty === "easy" ? 950 : difficulty === "medium" ? 1280 : hardSubTier === "ssl" ? 1920 : 1580;
          telemetryObserver.start(
            {
              playlist: cloudPlaylist,
              mode,
              arena: mapUpk,
              playerMmr: cloudPlayerMmr,
              opponentAvgMmr: cloudOppMmr,
              opponents: hostTeam === "orange" ? blueResolved.resolved : orangeResolved.resolved,
              teammates: hostTeam === "orange" ? orangeResolved.resolved : blueResolved.resolved,
              expectedHumanTeam: hostTeam === "spectator" ? undefined : hostTeam === "orange" ? 1 : 0,
              localPlayerName: playerName || undefined,
              botParticipants: [],
            },
            (summary, updatedCareer) => {
              hideMercyWarningPopup();
              broadcastSse("mercy-cleared", { ok: true });
              broadcastSse("match-completed", { summary, career: updatedCareer });
              broadcastSse("launch-stage", {
                stage: "idle",
                percent: 0,
                message: "Public Cloud match finished — returning to Hub (RL stays open)",
              });
              setTimeout(() => {
                rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
                rlbotController.stopMatch(false).catch(() => {});
                restoreHubWindow().catch(() => {});
              }, 800);
            },
            {
              onMatchVoided: (ev) => {
                hideInGameHud();
                hideMercyWarningPopup();
                broadcastSse("mercy-cleared", { ok: true });
                broadcastSse("match-voided", ev);
                broadcastSse("launch-stage", {
                  stage: "idle",
                  percent: 0,
                  message: ev.reason,
                });
                setTimeout(() => {
                  rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
                  rlbotController.stopMatch(false).catch(() => {});
                  if (activeHostTunnel) {
                    activeHostTunnel.close();
                    activeHostTunnel = null;
                  }
                  if (activeClientTunnel) {
                    activeClientTunnel.close();
                    activeClientTunnel = null;
                  }
                  restoreHubWindow().catch(() => {});
                }, 400);
              },
              onMercyWarning: (ev) => {
                showMercyWarningPopup(ev);
                broadcastSse("mercy-warning", ev);
              },
              onMercyCleared: () => {
                hideMercyWarningPopup();
                broadcastSse("mercy-cleared", { ok: true });
              },
            }
          );

          broadcastSse("launch-stage", {
            stage: "in_match",
            percent: 100,
            message: "In Public Cloud Match (RocketHost · Visible in BakkesMod RLLobby)",
          });
          sendJson(res, 200, {
            ok: true,
            transport: "rockethost",
            rocketHostAddress: allocatedAddress,
            matchPassword,
            privateLocked: false,
            publicRllobbyListed: true,
            mapUpk,
            mode,
            difficulty,
            hardSubTier,
            mutators,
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

        const bluePick = pickLocalBotsForTier(installedBots, difficulty, hardSubTier, blueBotCount, blueBotNames, mode);
        const orangePick = pickLocalBotsForTier(installedBots, difficulty, hardSubTier, orangeBotCount, orangeBotNames, mode);

        if (orangeBotCount > 0 && orangePick.selected.length === 0) {
          throw new Error(
            "Local RLBot v5 Botpack is not installed yet. Install the Botpack in Packages (~3 min once) for 100% Private Hosting that strangers cannot join."
          );
        }

        const blueIdentities = bluePick.selected.map((b) => resolvePermanentBotIdentity(b));
        const orangeIdentities = orangePick.selected.map((b) => resolvePermanentBotIdentity(b));
        const customLiveMmrs: Record<string, number> =
          body.liveBotMmrs && typeof body.liveBotMmrs === "object"
            ? (body.liveBotMmrs as Record<string, number>)
            : {};
        const customPlaylist: PlaylistId =
          mode === "1v1" ? "casual_1v1" : mode === "2v2" ? "casual_2v2" : "casual_3v3";
        const customCareer = loadCareerProfile();
        const customPlayerMmr = customCareer.playlists[customPlaylist]?.mmr ?? 600;
        const customBotPlaystyles: Record<string, string> =
          body.botPlaystyles && typeof body.botPlaystyles === "object"
            ? (body.botPlaystyles as Record<string, string>)
            : {};
        const customGlobalPlaystyle =
          typeof body.globalBotPlaystyle === "string" ? body.globalBotPlaystyle : "";
        const customBotParticipants = [
          ...blueIdentities.map((id) => ({
            botId: id.botId,
            gamertag: id.gamertag,
            botEngine: id.botEngine,
            team: 0 as const,
            mmrBefore: customLiveMmrs[id.botId] ?? id.baseMmr,
            consistency: id.consistency,
            role: id.role,
            playstyle: customBotPlaystyles[id.botId] || customGlobalPlaystyle || "Balanced",
          })),
          ...orangeIdentities.map((id) => ({
            botId: id.botId,
            gamertag: id.gamertag,
            botEngine: id.botEngine,
            team: 1 as const,
            mmrBefore: customLiveMmrs[id.botId] ?? id.baseMmr,
            consistency: id.consistency,
            role: id.role,
            playstyle: customBotPlaystyles[id.botId] || customGlobalPlaystyle || "Balanced",
          })),
        ];
        const customOppAvgMmr =
          orangeIdentities.length > 0
            ? Math.round(
                orangeIdentities.reduce((acc, id) => acc + (customLiveMmrs[id.botId] ?? id.baseMmr), 0) /
                  orangeIdentities.length
              )
            : customPlayerMmr;

        const startCustomObserver = () => {
          const expectedCustomTeam: 0 | 1 | undefined =
            hostTeam === "spectator" ? undefined : hostTeam === "orange" ? 1 : 0;
          telemetryObserver.start(
            {
              playlist: customPlaylist,
              mode,
              arena: mapUpk,
              playerMmr: customPlayerMmr,
              opponentAvgMmr: customOppAvgMmr,
              opponents:
                hostTeam === "orange"
                  ? blueIdentities.map((id) => id.gamertag)
                  : orangeIdentities.map((id) => id.gamertag),
              teammates:
                hostTeam === "orange"
                  ? orangeIdentities.map((id) => id.gamertag)
                  : blueIdentities.map((id) => id.gamertag),
              expectedHumanTeam: expectedCustomTeam,
              localPlayerName: playerName || undefined,
              botParticipants: customBotParticipants,
            },
            (summary, updatedCareer) => {
              hideInGameHud();
              hideMercyWarningPopup();
              broadcastSse("mercy-cleared", { ok: true });
              broadcastSse("match-completed", { summary, career: updatedCareer });
              broadcastSse("launch-stage", {
                stage: "idle",
                percent: 0,
                message: "Match finished — ending match server & returning to Hub (RL stays open)",
              });
              const closeDelayMs = summary.endReason === "mercy_rule" ? 450 : 1800;
              setTimeout(() => {
                rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
                rlbotController.stopMatch(false).catch(() => {});
                if (activeHostTunnel) {
                  activeHostTunnel.close();
                  activeHostTunnel = null;
                }
                if (activeClientTunnel) {
                  activeClientTunnel.close();
                  activeClientTunnel = null;
                }
                restoreHubWindow().catch(() => {});
              }, closeDelayMs);
            },
            {
              onMatchVoided: (ev) => {
                hideInGameHud();
                hideMercyWarningPopup();
                broadcastSse("mercy-cleared", { ok: true });
                broadcastSse("match-voided", ev);
                broadcastSse("launch-stage", {
                  stage: "idle",
                  percent: 0,
                  message: ev.reason,
                });
                setTimeout(() => {
                  rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
                  rlbotController.stopMatch(false).catch(() => {});
                  if (activeHostTunnel) {
                    activeHostTunnel.close();
                    activeHostTunnel = null;
                  }
                  if (activeClientTunnel) {
                    activeClientTunnel.close();
                    activeClientTunnel = null;
                  }
                  restoreHubWindow().catch(() => {});
                }, 400);
              },
              onMercyWarning: (ev) => {
                showMercyWarningPopup(ev);
                broadcastSse("mercy-warning", ev);
              },
              onMercyCleared: () => {
                hideMercyWarningPopup();
                broadcastSse("mercy-cleared", { ok: true });
              },
              onLiveHudTick: (hud) => {
                updateInGameHud(hud);
              },
            }
          );
        };

        const bluePaths = bluePick.selected.map((b) => prepareBotConfigPath(b, difficulty, tempDir));
        const orangePaths = orangePick.selected.map((b) => prepareBotConfigPath(b, difficulty, tempDir));
        const customPitchCars: TomlCarSpec[] = [
          ...bluePaths.map((p, idx): TomlCarSpec => ({
            team: 0,
            type: "rlbot",
            name: blueIdentities[idx]?.gamertag,
            configPath: p,
          })),
          ...orangePaths.map((p, idx): TomlCarSpec => ({
            team: 1,
            type: "rlbot",
            name: orangeIdentities[idx]?.gamertag,
            configPath: p,
          })),
        ];

        if (!isSquad) {
          // Solo Local Match: single direct RLBot StartCommand (RLBotServer launches Steam/Epic No-EAC + bots!)
          const soloToml = buildMatchToml({
            mapUpk,
            existingMatchBehavior: "Restart",
            blueBotConfigPaths: [],
            orangeBotConfigPaths: [],
            customCars: customPitchCars,
            includeLocalHumanBlue: hostTeam !== "spectator",
            humanName: playerName || undefined,
            matchLength: mutators.matchLength ?? "FiveMinutes",
            maxScore: mutators.maxScore ?? "Unlimited",
            overtime: mutators.overtime,
            boostAmount: mutators.boostAmount ?? "NormalBoost",
            boostStrength: mutators.boostStrength,
            gameSpeed: mutators.gameSpeed ?? "Default",
            ballMaxSpeed: mutators.ballMaxSpeed,
            ballType: mutators.ballType,
            ballWeight: mutators.ballWeight,
            ballSize: mutators.ballSize,
            ballBounciness: mutators.ballBounciness,
            gravity: mutators.gravity,
            demolish: mutators.demolish,
            respawnTime: mutators.respawnTime,
            rumble: mutators.rumble,
            multiBall: mutators.multiBall,
            jump: mutators.jump,
            inputRestriction: mutators.inputRestriction,
            skipReplays: Boolean(mutators.skipReplays),
            launcher,
            launcherArg,
          });

          broadcastSse("launch-stage", {
            stage: "waiting_game",
            percent: 42,
            message: `Launching Private ${mode.toUpperCase()} via RLBot (${launcher}, No-EAC)...`,
          });
          await rlbotController.launchViaRlbotAndRunCommands({
            tomlContent: soloToml,
            waitForFieldInfoTimeoutMs: 95_000,
            onFieldInfo: () => {
              broadcastSse("launch-stage", {
                stage: "spawning_bots",
                percent: 88,
                message: "Arena loaded — spawning your Private Bots...",
              });
            },
          });
          const soloPostCmds = [
            ...buildMatchIntegrityCommands({
              mode,
              disableMatchAdmin: true,
              disableAutoFillBots: true,
              lockTeamSelection: hostTeam !== "spectator",
            }),
            ...(playerName ? [`SetName ${playerName}`] : []),
            ...(hostTeam === "orange" ? ["ChangeTeam 1"] : hostTeam === "spectator" ? ["spectate"] : ["ChangeTeam 0"]),
          ];
          if (soloPostCmds.length > 0) {
            await rlbotController.sendConsoleCommands(soloPostCmds).catch(() => {});
            setTimeout(() => {
              rlbotController.sendConsoleCommands(soloPostCmds).catch(() => {});
            }, 1500);
          }
          rlbotController.deprioritizeBotProcesses().catch(() => {});
          startCustomObserver();
          if (customPitchCars.length > 0) {
            const retryCustomToml = buildMatchToml({
              mapUpk,
              existingMatchBehavior: "ContinueAndSpawn",
              blueBotConfigPaths: [],
              orangeBotConfigPaths: [],
              customCars: customPitchCars,
              includeLocalHumanBlue: hostTeam !== "spectator",
              humanName: playerName || undefined,
              matchLength: mutators.matchLength ?? "FiveMinutes",
              maxScore: mutators.maxScore ?? "Unlimited",
              overtime: mutators.overtime,
              boostAmount: mutators.boostAmount ?? "NormalBoost",
              boostStrength: mutators.boostStrength,
              gameSpeed: mutators.gameSpeed ?? "Default",
              ballMaxSpeed: mutators.ballMaxSpeed,
              ballType: mutators.ballType,
              ballWeight: mutators.ballWeight,
              ballSize: mutators.ballSize,
              ballBounciness: mutators.ballBounciness,
              gravity: mutators.gravity,
              demolish: mutators.demolish,
              respawnTime: mutators.respawnTime,
              rumble: mutators.rumble,
              multiBall: mutators.multiBall,
              jump: mutators.jump,
              inputRestriction: mutators.inputRestriction,
              skipReplays: Boolean(mutators.skipReplays),
              launcher: "NoLaunch",
            });
            setTimeout(() => {
              if (telemetryObserver.getDiagnostics().active && telemetryObserver.getSpawnedBotCount() === 0) {
                rlbotController.startMatchFromToml(retryCustomToml).catch(() => {});
              }
            }, 4000);
          }
          minimizeHubAndFocusRocketLeague().catch(() => {});

          broadcastSse("launch-stage", {
            stage: "in_match",
            percent: 100,
            message: "100% Private Local Match Active (Hidden from BakkesMod & RLLobby · No-EAC)",
          });
          sendJson(res, 200, {
            ok: true,
            transport: "p2p",
            privateLocked: true,
            mapUpk,
            mode,
            difficulty,
            hardSubTier,
            mutators,
            blueBots: bluePick.selected.map((b) => b.name),
            orangeBots: orangePick.selected.map((b) => b.name),
            warnings: [...bluePick.warnings, ...orangePick.warnings],
          });
          return;
        }

        // Squad Private P2P Host Mode (Encrypted ChaCha20 UDP + Peer Allowlist + UE3 Match Password!)
        broadcastSse("launch-stage", {
          stage: "opening_tunnel",
          percent: 24,
          message: "Opening 256-bit Encrypted Private Squad Tunnel...",
        });
        const customMatchId =
          String(body.matchId || "").trim() || `chost-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const sessionKey = resolveBackendSessionKey(String(body.sessionKeyB64 || ""), customMatchId);
        openBinaryRelay(String(body.localUserId || ""), String(body.signalingUrl || defaultSignalingUrl));
        activeHostTunnel = new HostUdpTunnel({
          sessionKey,
          rlTargetPort: 7777,
          allowedPeerIds,
          onRelayOutRaw: (peerId, frameBuf) => activeBinaryRelay?.send(peerId, frameBuf) ?? false,
          onRelayOut: (peerId, frameB64) => {
            broadcastSse("tunnel-relay-out", { targetUserId: peerId, payloadB64: frameB64 });
          },
        });
        const tunnelInfo = await activeHostTunnel.start(0);
        activeHostMatchMeta = {
          matchId: customMatchId,
          mapUpk,
          mode,
          playlist: mode === "1v1" ? "casual_1v1" : mode === "2v2" ? "casual_2v2" : "casual_3v3",
          matchFormat: mutators.maxScore === "FiveGoals" ? "short" : "long",
          matchPassword,
        };

        const extraMutatorTags = buildRocketHostMutatorTags(mutators).filter(
          (t) => t !== "BotsNone" && !/^PlayerCount\d+$/i.test(t)
        );
        const customLanCmd = buildLanHostCommand(mapUpk, extraMutatorTags, "", playerName, mode);
        const onCustomLanReady = () => {
          broadcastSse("launch-stage", {
            stage: "waiting_players",
            percent: 78,
            message:
              allowedPeerIds.length > 0
                ? "Private LAN ready — waiting for all squadmates to connect..."
                : bluePaths.length + orangePaths.length > 0
                  ? "Private LAN ready — spawning your chosen Private Bots..."
                  : "Private LAN ready — setting up Human vs Human match...",
          });
        };

        broadcastSse("launch-stage", {
          stage: "opening_lan",
          percent: 38,
          message: `Launching Rocket League via RLBot (${launcher}, No-EAC) & opening Private Encrypted LAN...`,
        });

        let customLanOpened = false;
        if (safety.offlineRlbotRunning) {
          customLanOpened = await rlbotController.openLanServerDirectly({
            lanCommand: customLanCmd,
            timeoutMs: 16_000,
            verifyUdpPort: 7777,
            onReady: onCustomLanReady,
          });
        }
        if (!customLanOpened) {
          const bootstrapToml = buildMatchToml({
            mapUpk: getDistinctBootstrapMap(mapUpk),
            existingMatchBehavior: "Restart",
            blueBotConfigPaths: [],
            orangeBotConfigPaths: [],
            includeLocalHumanBlue: false,
            freeplay: true,
            launcher,
            launcherArg,
          });
          const customLanRes = await rlbotController.launchViaRlbotAndRunCommands({
            tomlContent: bootstrapToml,
            waitForFieldInfoTimeoutMs: 95_000,
            waitForSecondFieldInfoMs: 32_000,
            ignoreStaleFieldInfoMs: safety.offlineRlbotRunning ? 600 : 0,
            settleBeforeCommandsMs: 800,
            retryCommandsAfterMs: 12_000,
            verifyUdpPortBound: 7777,
            onFieldInfo: () => {
              broadcastSse("launch-stage", {
                stage: "opening_lan",
                percent: 58,
                message: "Rocket League ready — opening Private LAN Listen Server...",
              });
            },
            getCommands: async () => [customLanCmd],
            onSecondFieldInfo: onCustomLanReady,
          });
          customLanOpened = customLanRes.secondFieldInfoReceived;
        }
        if (!customLanOpened) {
          await abortMatchCleanly("Failed to open Private LAN server — match cancelled (0 MMR lost).");
          throw new Error("Failed to open Private LAN server — please try again.");
        }
        await new Promise((r) => setTimeout(r, 400));

        const pendingCustomToml =
          bluePaths.length + orangePaths.length > 0
            ? buildMatchToml({
                mapUpk,
                existingMatchBehavior: "ContinueAndSpawn",
                blueBotConfigPaths: [],
                orangeBotConfigPaths: [],
                customCars: customPitchCars,
                includeLocalHumanBlue: hostTeam === "blue",
                humanName: playerName || undefined,
                matchLength: mutators.matchLength ?? "FiveMinutes",
                maxScore: mutators.maxScore ?? "Unlimited",
                overtime: mutators.overtime,
                boostAmount: mutators.boostAmount ?? "NormalBoost",
                boostStrength: mutators.boostStrength,
                gameSpeed: mutators.gameSpeed ?? "Default",
                ballMaxSpeed: mutators.ballMaxSpeed,
                ballType: mutators.ballType,
                ballWeight: mutators.ballWeight,
                ballSize: mutators.ballSize,
                ballBounciness: mutators.ballBounciness,
                gravity: mutators.gravity,
                demolish: mutators.demolish,
                respawnTime: mutators.respawnTime,
                rumble: mutators.rumble,
                multiBall: mutators.multiBall,
                jump: mutators.jump,
                inputRestriction: mutators.inputRestriction,
                skipReplays: Boolean(mutators.skipReplays),
                launcher: "NoLaunch",
              })
            : null;

        const p2pHostCmd =
          hostTeam === "spectator" ? "spectate" : hostTeam === "orange" ? "ChangeTeam 1" : "ChangeTeam 0";
        const customIntegrityCmds = buildMatchIntegrityCommands({
          mode,
          disableMatchAdmin: true,
          disableAutoFillBots: true,
          lockTeamSelection: hostTeam !== "spectator",
        });
        const p2pHostCmds = [...customIntegrityCmds, ...(playerName ? [`SetName ${playerName}`] : []), p2pHostCmd];

        if (allowedPeerIds.length > 0) {
          const barrierIntegrity = buildMatchIntegrityCommands({
            mode,
            disableMatchAdmin: true,
            disableAutoFillBots: true,
            lockTeamSelection: false,
          });
          const holdCmds = [...barrierIntegrity, ...(playerName ? [`SetName ${playerName}`] : []), "spectate"];
          await rlbotController.sendConsoleCommands(holdCmds).catch(() => {});
          armHostJoinBarrier({
            allowedPeerIds,
            matchToml: pendingCustomToml,
            hostTeamCmds: p2pHostCmds,
            onStartObserver: startCustomObserver,
            timeoutMs: 55_000,
          });
          broadcastSse("launch-stage", {
            stage: "waiting_players",
            percent: 88,
            message: `Private Server live — waiting for squadmates (1/${allowedPeerIds.length + 1})...`,
          });
        } else {
          await rlbotController.sendConsoleCommands(p2pHostCmds).catch(() => {});
          await new Promise((r) => setTimeout(r, 350));
          if (pendingCustomToml) {
            broadcastSse("launch-stage", {
              stage: "spawning_bots",
              percent: 88,
              message: `Spawning ${bluePaths.length + orangePaths.length} Private RLBot agents...`,
            });
            await rlbotController.startMatchFromToml(pendingCustomToml);
          }
          await new Promise((r) => setTimeout(r, 450));
          await rlbotController.sendConsoleCommands(p2pHostCmds).catch(() => {});
          setTimeout(() => {
            rlbotController.sendConsoleCommands(p2pHostCmds).catch(() => {});
          }, 1600);
          startCustomObserver();
          minimizeHubAndFocusRocketLeague().catch(() => {});
          broadcastSse("launch-stage", {
            stage: "in_match",
            percent: 100,
            message: "Host loaded in 100% Private Match!",
          });
        }
        const detectedCustomRlPass = refreshCachedRlListenPassword();
        sendJson(res, 200, {
          ok: true,
          matchId: customMatchId,
          transport: "p2p",
          privateLocked: true,
          waitingForPlayers: allowedPeerIds.length > 0,
          matchPassword,
          rlExpectedPassword: detectedCustomRlPass,
          mapUpk,
          mode,
          difficulty,
          hardSubTier,
          mutators,
          hostPublicUdp: tunnelInfo.publicEndpoint || "",
          hostLanUdp: tunnelInfo.localLanEndpoint,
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
        const joinMatchId = String(body.matchId || body.quickMatchId || "").trim();
        const joinDedupeKey =
          joinMatchId ||
          `${String(body.hostUserId || "")}:${String(body.hostPublicUdp || "")}:${String(body.hostLanUdp || "")}:${String(body.rocketHostAddress || "")}`;

        // Single-flight & recent-join idempotency guard: if SQUAD_UPDATE + MATCH_READY trigger
        // back-to-back /api/match/join calls for the SAME match, never tear down activeClientTunnel!
        if (activeJoinInFlightKey === joinDedupeKey && activeJoinInFlightPromise) {
          const sharedRes = await activeJoinInFlightPromise;
          sendJson(res, 200, sharedRes);
          return;
        }
        if (
          joinMatchId &&
          lastCompletedJoinKey === joinMatchId &&
          Date.now() - lastCompletedJoinAt < 25_000 &&
          activeClientTunnel &&
          lastCompletedJoinResult
        ) {
          sendJson(res, 200, lastCompletedJoinResult);
          return;
        }

        const executeJoin = async (): Promise<Record<string, unknown>> => {
        const platform = String(body.platform || "steam").toLowerCase();
        const mapUpk = String(body.mapUpk || "Stadium_P");
        const joinTeam = String(body.team || "blue");
        const matchPassword = String(body.matchPassword || "").replace(/[^a-zA-Z0-9]/g, "");

        // If Party Leader launched a Workshop map and this friend (Epic or Steam) doesn't have it yet,
        // auto-download & stage it into TAGame\CookedPCConsole\mods\<stagedUpkName>.upk before joining Host!
        if (body.workshopMap && typeof body.workshopMap === "object") {
          const wm = body.workshopMap as {
            mapId?: string;
            bakkesMapId?: string;
            downloadUrl?: string;
            mapFileName?: string;
            stagedUpkName?: string;
            title?: string;
            previewUrl?: string | null;
          };
          broadcastSse("launch-stage", {
            stage: "opening_lan",
            percent: 20,
            message: `Checking Workshop map: ${wm.title || wm.mapFileName || "Custom Map"}...`,
          });
          const ensuredMap = await ensureWorkshopMapInstalledForJoin({
            mapId: wm.mapId,
            bakkesMapId: wm.bakkesMapId,
            downloadUrl: wm.downloadUrl,
            mapFileName: wm.mapFileName,
            title: wm.title,
            previewUrl: wm.previewUrl,
            onProgress: (pct, msg) => {
              broadcastSse("launch-stage", {
                stage: "opening_lan",
                percent: Math.min(48, Math.max(20, Math.round(20 + pct * 0.28))),
                message: msg,
              });
            },
          }).catch(() => null);
          if (ensuredMap && fs.existsSync(ensuredMap.mapFilePath)) {
            const clientInstalls = await detectRocketLeagueInstalls().catch(() => []);
            const clientInstallDir = clientInstalls[0]?.installDir || "";
            if (clientInstallDir) {
              try {
                await ensureWorkshopTexturesInstalled(clientInstallDir, (pct, msg) => {
                  broadcastSse("launch-stage", {
                    stage: "opening_lan",
                    percent: Math.min(54, Math.max(40, Math.round(40 + pct * 0.14))),
                    message: msg,
                  });
                });
              } catch {}
              stageWorkshopMapToCookedMods(ensuredMap.mapFilePath, clientInstallDir, wm.stagedUpkName);
            }
          }
        }
        const playerName =
          typeof body.playerName === "string" && body.playerName.trim()
            ? sanitizeUe3PlayerName(body.playerName)
            : "";

        clearJoinBarriers();
        if (activeHostTunnel) {
          activeHostTunnel.close();
          activeHostTunnel = null;
        }
        if (activeClientTunnel) {
          activeClientTunnel.close();
          activeClientTunnel = null;
        }

        broadcastSse("launch-stage", {
          stage: "verifying_no_eac",
          percent: 12,
          message: "Verifying Zero-EAC offline guard...",
        });
        const safety = await inspectProcessSafety();
        if (!safety.safeToLaunchOffline) {
          throw new Error(
            `EAC_BLOCKED: Cannot join offline while ${safety.blockingProcesses
              .map((p) => p.name)
              .join(", ")} is running. Close online Rocket League first.`
          );
        }

        const effectiveJoinPlatform = await resolveInstalledPlatform(platform);
        const { launcher: joinMapped, launcherArg: joinMappedArg } =
          mapPlatformToRlbotLauncher(effectiveJoinPlatform);
        const launcher = safety.offlineRlbotRunning ? "NoLaunch" : joinMapped;
        const launcherArg = safety.offlineRlbotRunning ? "" : joinMappedArg;
        await rlbotController.ensureRunning();

        const bootstrapToml = buildMatchToml({
          mapUpk: getDistinctBootstrapMap(mapUpk),
          existingMatchBehavior: "Restart",
          blueBotConfigPaths: [],
          orangeBotConfigPaths: [],
          includeLocalHumanBlue: false,
          freeplay: true,
          launcher,
          launcherArg,
        });

        if (body.transport === "rockethost" && body.rocketHostAddress) {
          broadcastSse("launch-stage", {
            stage: "waiting_game",
            percent: 34,
            message: `Launching Rocket League via RLBot (${launcher}, No-EAC) to join Server...`,
          });
          await rlbotController.launchViaRlbotAndRunCommands({
            tomlContent: bootstrapToml,
            waitForFieldInfoTimeoutMs: 95_000,
            waitForSecondFieldInfoMs: 35_000,
            onFieldInfo: () => {
              broadcastSse("launch-stage", {
                stage: "joining_match",
                percent: 64,
                message: `Connecting to ${body.rocketHostAddress}...`,
              });
            },
            getCommands: async () => [
              `open ${body.rocketHostAddress}?Lan?Password=${matchPassword}${playerName ? `?Name=${playerName}` : ""}`,
            ],
            onSecondFieldInfo: () => {
              broadcastSse("launch-stage", {
                stage: "joining_match",
                percent: 90,
                message: "Arrived in Server — placing you on your team...",
              });
            },
          });
          rlbotController.deprioritizeBotProcesses().catch(() => {});
          const postJoinCmds = [
            ...(playerName ? [`SetName ${playerName}`] : []),
            ...(body.team
              ? [joinTeam === "spectator" ? "spectate" : joinTeam === "orange" ? "ChangeTeam 1" : "ChangeTeam 0"]
              : []),
          ];
          if (postJoinCmds.length > 0) {
            await new Promise((r) => setTimeout(r, 500));
            await rlbotController.sendConsoleCommands(postJoinCmds).catch(() => {});
            setTimeout(() => {
              rlbotController.sendConsoleCommands(postJoinCmds).catch(() => {});
            }, 1600);
          }
          broadcastSse("launch-stage", {
            stage: "in_match",
            percent: 100,
            message: `Joined Server (${body.rocketHostAddress})`,
          });
          return { ok: true, joinedAddress: body.rocketHostAddress };
        }

        // Private P2P Join via local encrypted UDP tunnel + backend-minted session key
        broadcastSse("launch-stage", {
          stage: "opening_tunnel",
          percent: 22,
          message: "Connecting Encrypted Private Squad Tunnel...",
        });
        const sessionKey = resolveBackendSessionKey(String(body.sessionKeyB64 || ""), joinMatchId);
        const rawHostPublic = String(body.hostPublicUdp || "").trim();
        const safeHostPublic = rawHostPublic.startsWith("127.") ? "" : rawHostPublic;
        const [hostIp, hostPortStr] = safeHostPublic.split(":");
        const [hostLanIp, hostLanPortStr] = String(body.hostLanUdp || "").split(":");
        const joinPeerId = String(body.peerId || "friend");
        const joinHostUserId = String(body.hostUserId || "");
        openBinaryRelay(joinPeerId, String(body.signalingUrl || defaultSignalingUrl));
        activeClientTunnel = new ClientUdpTunnel({
          peerId: joinPeerId,
          sessionKey,
          hostIp: hostIp || null,
          hostPort: Number(hostPortStr) || null,
          hostLanIp: hostLanIp || null,
          hostLanPort: Number(hostLanPortStr) || null,
          onRelayOutRaw: (frameBuf) => activeBinaryRelay?.send(joinHostUserId, frameBuf) ?? false,
          onRelayOut: (frameB64) => {
            broadcastSse("tunnel-relay-out", {
              targetUserId: joinHostUserId,
              payloadB64: frameB64,
            });
          },
        });
        // Use ephemeral loopback port (0) so client proxy NEVER collides with Rocket League's port 7777!
        const clientInfo = await activeClientTunnel.start(0);
        if ((clientInfo.publicEndpoint || clientInfo.localLanEndpoint) && body.hostUserId) {
          broadcastSse("tunnel-client-ready", {
            hostUserId: String(body.hostUserId),
            endpoint: clientInfo.publicEndpoint,
            lanEndpoint: clientInfo.localLanEndpoint,
          });
        }
        // Use Host's known ListenServer_TA expected password (if any) upfront, falling back to any
        // recently buffered rl_expected_password signal that arrived before join ctx initialized!
        const upfrontRlPass = String(body.rlExpectedPassword || "").replace(/[^a-zA-Z0-9_-]/g, "");
        const bufferedRlPass =
          pendingClientRlPassword && Date.now() - pendingClientRlPassword.receivedAt < 60_000
            ? pendingClientRlPassword.password
            : "";
        activeClientJoinCtx = {
          localPort: clientInfo.localPort,
          playerName,
          expectedPassword: upfrontRlPass || bufferedRlPass,
        };

        // Give Host 450ms to process P2P_SIGNAL & punch NAT pinhole before Rocket League connects
        await new Promise((r) => setTimeout(r, 450));

        // Step 1: Only launch Freeplay bootstrap if Rocket League is NOT already running!
        if (!safety.offlineRlbotRunning) {
          broadcastSse("launch-stage", {
            stage: "waiting_game",
            percent: 40,
            message: `Launching Rocket League via RLBot (${launcher}, No-EAC)...`,
          });
          await rlbotController.launchViaRlbotAndRunCommands({
            tomlContent: bootstrapToml,
            waitForFieldInfoTimeoutMs: 95_000,
            onFieldInfo: () => {
              broadcastSse("launch-stage", {
                stage: "joining_match",
                percent: 62,
                message: "Rocket League ready — connecting to Host's Private Server...",
              });
            },
          });
          await new Promise((r) => setTimeout(r, 700));
        } else {
          broadcastSse("launch-stage", {
            stage: "joining_match",
            percent: 58,
            message: "Rocket League active — connecting straight to Host's Private Server...",
          });
        }

        // Step 2: Verified 3-Attempt Join Loop — rebuilds joinCmd with latest expectedPassword on every attempt
        // and requires genuine sustained 60Hz packets from Host (not just a rejected 8-packet handshake!).
        let verifiedConnected = false;
        for (let attempt = 1; attempt <= 3; attempt++) {
          const currentPass = activeClientJoinCtx?.expectedPassword ?? "";
          const joinCmd = buildLanJoinCommand("127.0.0.1", clientInfo.localPort, currentPass, playerName);
          broadcastSse("launch-stage", {
            stage: "joining_match",
            percent: 64 + attempt * 8,
            message:
              attempt === 1
                ? "Connecting to Host's Private Server..."
                : `Retrying connection to Host's Server (attempt ${attempt}/3)...`,
          });
          activeClientTunnel?.sendPunch();
          const packetsBefore = activeClientTunnel?.getStatus().packetsFromHost ?? 0;
          const joinWait = await rlbotController.sendJoinCommandAndWait({
            joinCommand: joinCmd,
            timeoutMs: 14_000,
            isTunnelFlowing: () => {
              const st = activeClientTunnel?.getStatus();
              const pkNow = st?.packetsFromHost ?? 0;
              return pkNow >= packetsBefore + 25;
            },
          });
          const tStatus = activeClientTunnel?.getStatus();
          const packetsNow = tStatus?.packetsFromHost ?? 0;
          if ((joinWait.tunnelFlowing || joinWait.fieldLoaded) && packetsNow >= packetsBefore + 20) {
            verifiedConnected = true;
            break;
          }
          if (attempt < 3) {
            // If Rocket League didn't even send a single UDP packet (bridge needed waking up), run Freeplay bootstrap!
            const sentToHost = tStatus?.packetsToHost ?? 0;
            if (attempt === 1 && safety.offlineRlbotRunning && sentToHost === 0 && !joinWait.fieldLoaded) {
              await rlbotController.launchViaRlbotAndRunCommands({
                tomlContent: bootstrapToml,
                waitForFieldInfoTimeoutMs: 25_000,
              }).catch(() => {});
              await new Promise((r) => setTimeout(r, 650));
            } else {
              await new Promise((r) => setTimeout(r, 900));
            }
          }
        }

        if (!verifiedConnected) {
          // NEVER leave a player stranded alone in an empty bootstrap stadium!
          await abortMatchCleanly(
            "Could not connect to Host's server after 3 attempts — match cancelled (0 MMR lost)."
          );
          throw new Error(
            "JOIN_FAILED: Could not connect to Host's server after 3 attempts — match cancelled (0 MMR lost)."
          );
        }

        rlbotController.deprioritizeBotProcesses().catch(() => {});
        const p2pJoinCmd =
          joinTeam === "spectator" ? "spectate" : joinTeam === "orange" ? "ChangeTeam 1" : "ChangeTeam 0";
        const p2pJoinCmds = [
          "Set PRI_TA bMatchAdmin False",
          ...(playerName ? [`SetName ${playerName}`] : []),
          p2pJoinCmd,
        ];
        const waitForAll = Boolean(body.waitForAllPlayers);

        // Also observe match end / mercy rule & enforce anti-spectate team-lock on squadmate & PvP clients!
        const joinPlaylist = normalizePlaylistId(String(body.playlist || "ranked_2v2"));
        const joinCareer = loadCareerProfile();
        const joinPlayerMmr = joinCareer.playlists[joinPlaylist]?.mmr ?? 600;
        const expectedJoinTeam: 0 | 1 | undefined =
          joinTeam === "spectator" ? undefined : joinTeam === "orange" ? 1 : 0;
        const startJoinObserver = () => {
          telemetryObserver.start(
            {
              playlist: joinPlaylist,
              mode: String(body.mode || "2v2"),
              matchFormat: body.matchFormat === "short" ? "short" : "long",
              arena: String(body.mapUpk || "Stadium_P"),
              playerMmr: joinPlayerMmr,
              opponentAvgMmr: Number(body.opponentAvgMmr) || joinPlayerMmr,
              opponents: Array.isArray(body.opponents) ? (body.opponents as string[]) : [],
              teammates: Array.isArray(body.teammates) ? (body.teammates as string[]) : [],
              expectedHumanTeam: expectedJoinTeam,
              isSpectator: joinTeam === "spectator",
              lockTeam: true,
              localPlayerName: playerName || undefined,
            },
            (summary, updatedCareer) => {
              hideInGameHud();
              hideMercyWarningPopup();
              broadcastSse("mercy-cleared", { ok: true });
              broadcastSse("match-completed", { summary, career: updatedCareer });
              broadcastSse("launch-stage", {
                stage: "idle",
                percent: 0,
                message: "Match finished — returning to Hub (Rocket League stays open)",
              });
              const closeDelayMs = summary.endReason === "mercy_rule" ? 450 : 1800;
              setTimeout(() => {
                rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
                rlbotController.stopMatch(false).catch(() => {});
                if (activeClientTunnel) {
                  activeClientTunnel.close();
                  activeClientTunnel = null;
                }
                restoreHubWindow().catch(() => {});
              }, closeDelayMs);
            },
            {
              onMercyWarning: (ev) => {
                showMercyWarningPopup(ev);
                broadcastSse("mercy-warning", ev);
              },
              onMercyCleared: () => {
                hideMercyWarningPopup();
                broadcastSse("mercy-cleared", { ok: true });
              },
              onLiveHudTick: (hud) => {
                updateInGameHud(hud);
                emitLivePresenceTick(hud);
              },
            }
          );
        };

        if (waitForAll) {
          // Hold in spectate inside Host's server until MATCH_ALL_PLAYERS_READY arrives (with 5s compat fallback)
          const holdClientCmds = ["Set PRI_TA bMatchAdmin False", ...(playerName ? [`SetName ${playerName}`] : []), "spectate"];
          await rlbotController.sendConsoleCommands(holdClientCmds).catch(() => {});
          let applied = false;
          const applyClientTeam = async () => {
            if (applied) return;
            applied = true;
            clearTimeout(fallbackTimer);
            pendingClientReady = null;
            await rlbotController.sendConsoleCommands(p2pJoinCmds).catch(() => {});
            setTimeout(() => {
              rlbotController.sendConsoleCommands(p2pJoinCmds).catch(() => {});
            }, 1200);
            startJoinObserver();
            minimizeHubAndFocusRocketLeague().catch(() => {});
            broadcastSse("launch-stage", {
              stage: "in_match",
              percent: 100,
              message: "All players joined — Match LIVE!",
            });
          };
          const fallbackTimer = setTimeout(() => {
            applyClientTeam().catch(() => {});
          }, 5000);
          fallbackTimer.unref?.();
          pendingClientReady = {
            get applied() {
              return applied;
            },
            apply: applyClientTeam,
            clear: () => {
              applied = true;
              clearTimeout(fallbackTimer);
            },
          };
          broadcastSse("launch-stage", {
            stage: "waiting_players",
            percent: 94,
            message: "Connected to Host's Server — waiting for all players to ready up...",
          });
        } else {
          await new Promise((r) => setTimeout(r, 500));
          await rlbotController.sendConsoleCommands(p2pJoinCmds).catch(() => {});
          setTimeout(() => {
            rlbotController.sendConsoleCommands(p2pJoinCmds).catch(() => {});
          }, 1600);
          startJoinObserver();
        }

        if (!waitForAll) {
          minimizeHubAndFocusRocketLeague().catch(() => {});
          broadcastSse("launch-stage", {
            stage: "in_match",
            percent: 100,
            message: "Connected to Party Leader's Private Match",
          });
        }
        const finalJoinPayload = {
          ok: true,
          matchId: joinMatchId || undefined,
          verifiedConnected: true,
          waitingForPlayers: waitForAll,
          tunnel: activeClientTunnel?.getStatus() || clientInfo,
        };
        if (joinMatchId) {
          lastCompletedJoinKey = joinMatchId;
          lastCompletedJoinAt = Date.now();
          lastCompletedJoinResult = finalJoinPayload;
        }
        return finalJoinPayload;
        };

        activeJoinInFlightKey = joinDedupeKey;
        activeJoinInFlightPromise = executeJoin();
        try {
          const joinResult = await activeJoinInFlightPromise;
          sendJson(res, 200, joinResult);
        } finally {
          if (activeJoinInFlightKey === joinDedupeKey) {
            activeJoinInFlightKey = null;
            activeJoinInFlightPromise = null;
          }
        }
        return;
      }

      if (pathname === "/api/match/barrier-release" && req.method === "POST") {
        if (activeHostBarrier) {
          await activeHostBarrier.release();
          sendJson(res, 200, { ok: true, released: true });
        } else {
          sendJson(res, 200, { ok: true, released: false });
        }
        return;
      }

      if (pathname === "/api/match/client-ready-team" && req.method === "POST") {
        if (pendingClientReady) {
          await pendingClientReady.apply();
          sendJson(res, 200, { ok: true, applied: true });
        } else {
          sendJson(res, 200, { ok: true, applied: false });
        }
        return;
      }

      if (pathname === "/api/match/abort" && req.method === "POST") {
        const body = await readJsonBody(req);
        const reason = String(body.reason || "Match cancelled before all players joined (0 MMR lost).");
        await abortMatchCleanly(reason);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === "/api/tunnel/relay-in" && req.method === "POST") {
        const body = await readJsonBody(req);
        const frames: string[] = Array.isArray(body.frames)
          ? (body.frames as unknown[]).map((f) => String(f || "")).filter(Boolean)
          : body.payloadB64
            ? [String(body.payloadB64)]
            : [];
        for (const frameB64 of frames) {
          if (activeHostTunnel) activeHostTunnel.ingestRelayFrame(frameB64);
          if (activeClientTunnel) activeClientTunnel.ingestRelayFrame(frameB64);
        }
        sendJson(res, 200, { ok: true, count: frames.length });
        return;
      }

      if (pathname === "/api/tunnel/punch" && req.method === "POST") {
        const body = await readJsonBody(req);
        const peerId = String(body.peerId || "").trim();
        const endpoint = String(body.endpoint || "").trim();
        let punched = false;
        if (activeHostTunnel && peerId && endpoint.includes(":")) {
          const idx = endpoint.lastIndexOf(":");
          const ip = endpoint.slice(0, idx);
          const port = Number(endpoint.slice(idx + 1));
          if (ip && Number.isFinite(port) && port > 0 && port < 65536) {
            // Peer was already authorized by Cloudflare signaling (P2P_SIGNAL) -> ensure allowed + punch pinhole!
            activeHostTunnel.allowPeer(peerId);
            punched = activeHostTunnel.punchPeer(peerId, ip, port);
          }
        }
        if (activeClientTunnel) {
          activeClientTunnel.sendPunch();
        }
        sendJson(res, 200, { ok: true, punched });
        return;
      }

      if (pathname === "/api/tunnel/rl-password" && req.method === "POST") {
        const body = await readJsonBody(req);
        const nextPass = String(body.password ?? "").replace(/[^a-zA-Z0-9_-]/g, "");
        pendingClientRlPassword = { password: nextPass, receivedAt: Date.now() };
        if (activeClientJoinCtx) {
          const changed = activeClientJoinCtx.expectedPassword !== nextPass;
          activeClientJoinCtx.expectedPassword = nextPass;
          if (changed && activeClientJoinCtx.localPort > 0) {
            const updatedCmd = buildLanJoinCommand(
              "127.0.0.1",
              activeClientJoinCtx.localPort,
              nextPass,
              activeClientJoinCtx.playerName
            );
            rlbotController.sendConsoleCommands([updatedCmd]).catch(() => {});
          }
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === "/api/career/record-squad-result" && req.method === "POST") {
        const body = await readJsonBody(req);
        // Stop local observer without double-recording, then record exact result broadcast by Party Leader
        telemetryObserver.stop();
        hideInGameHud();
        hideMercyWarningPopup();
        broadcastSse("mercy-cleared", { ok: true });
        const recorded = recordSquadClientMatchResult({
          playlist: normalizePlaylistId(String(body.playlist || "ranked_2v2")),
          mode: String(body.mode || "2v2"),
          matchFormat: body.matchFormat === "short" ? "short" : "long",
          arena: String(body.arena || "Stadium_P"),
          blueScore: Number(body.blueScore) || 0,
          orangeScore: Number(body.orangeScore) || 0,
          humanTeam: Number(body.humanTeam) === 1 ? 1 : 0,
          isOvertime: Boolean(body.isOvertime),
          endReason: (body.endReason as "normal" | "overtime" | "mercy_rule" | "forfeit") || "normal",
          opponentAvgMmr: Number(body.opponentAvgMmr) || 600,
          opponents: Array.isArray(body.opponents) ? (body.opponents as string[]) : [],
          teammates: Array.isArray(body.teammates) ? (body.teammates as string[]) : [],
          durationSeconds: Number(body.durationSeconds) || 300,
        });
        rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
        rlbotController.stopMatch(false).catch(() => {});
        if (activeClientTunnel) {
          activeClientTunnel.close();
          activeClientTunnel = null;
        }
        restoreHubWindow().catch(() => {});
        broadcastSse("launch-stage", { stage: "idle", percent: 0, message: "Squad match finished — returned to Hub" });
        sendJson(res, 200, { ok: true, ...recorded });
        return;
      }

      if (pathname === "/api/tunnel/allow-spectator" && req.method === "POST") {
        const body = await readJsonBody(req);
        const peerId = String(body.peerId || "").trim();
        if (!activeHostTunnel || !activeHostMatchMeta || !peerId) {
          sendJson(res, 409, { ok: false, error: "No active spectatable match on this PC." });
          return;
        }
        activeHostTunnel.allowPeer(peerId);
        const info = activeHostTunnel.getConnectionInfo();
        sendJson(res, 200, {
          ok: true,
          match: {
            ...activeHostMatchMeta,
            rlExpectedPassword: refreshCachedRlListenPassword(),
            hostPublicUdp: info.publicEndpoint || "",
            hostLanUdp: info.localLanEndpoint || "",
            sessionKeyB64: info.sessionKeyB64,
          },
        });
        return;
      }

      if (pathname === "/api/match/spectate" && req.method === "POST") {
        const body = await readJsonBody(req);
        const platform = String(body.platform || "steam").toLowerCase();
        const mapUpk = String(body.mapUpk || "Stadium_P");
        const matchPassword = String(body.matchPassword || "").replace(/[^a-zA-Z0-9]/g, "");
        const friendName = String(body.friendName || "Friend").slice(0, 28);
        const playerName =
          typeof body.playerName === "string" && body.playerName.trim()
            ? sanitizeUe3PlayerName(body.playerName)
            : "";

        clearJoinBarriers();
        if (activeHostTunnel) {
          activeHostTunnel.close();
          activeHostTunnel = null;
          activeHostMatchMeta = null;
        }
        if (activeClientTunnel) {
          activeClientTunnel.close();
          activeClientTunnel = null;
        }

        const safety = await inspectProcessSafety();
        if (!safety.safeToLaunchOffline) {
          throw new Error(
            `EAC_BLOCKED: Cannot spectate while ${safety.blockingProcesses.map((p) => p.name).join(", ")} is running.`
          );
        }
        const effectivePlatform = await resolveInstalledPlatform(platform);
        const { launcher: mapped, launcherArg: mappedArg } = mapPlatformToRlbotLauncher(effectivePlatform);
        const launcher = safety.offlineRlbotRunning ? "NoLaunch" : mapped;
        const launcherArg = safety.offlineRlbotRunning ? "" : mappedArg;
        await rlbotController.ensureRunning();

        const specMatchId = String(body.matchId || "").trim();
        const sessionKey = resolveBackendSessionKey(String(body.sessionKeyB64 || ""), specMatchId);
        const rawHostPublic = String(body.hostPublicUdp || "").trim();
        const safeHostPublic = rawHostPublic.startsWith("127.") ? "" : rawHostPublic;
        const [hostIp, hostPortStr] = safeHostPublic.split(":");
        const [hostLanIp, hostLanPortStr] = String(body.hostLanUdp || "").split(":");

        const specPeerId = String(body.peerId || "spectator");
        const specHostUserId = String(body.hostUserId || "");
        openBinaryRelay(specPeerId, String(body.signalingUrl || defaultSignalingUrl));
        activeClientTunnel = new ClientUdpTunnel({
          peerId: specPeerId,
          sessionKey,
          hostIp: hostIp || null,
          hostPort: Number(hostPortStr) || null,
          hostLanIp: hostLanIp || null,
          hostLanPort: Number(hostLanPortStr) || null,
          onRelayOutRaw: (frameBuf) => activeBinaryRelay?.send(specHostUserId, frameBuf) ?? false,
          onRelayOut: (frameB64) => {
            broadcastSse("tunnel-relay-out", {
              targetUserId: specHostUserId,
              payloadB64: frameB64,
            });
          },
        });
        const clientInfo = await activeClientTunnel.start(0);
        if ((clientInfo.publicEndpoint || clientInfo.localLanEndpoint) && body.hostUserId) {
          broadcastSse("tunnel-client-ready", {
            hostUserId: String(body.hostUserId),
            endpoint: clientInfo.publicEndpoint,
            lanEndpoint: clientInfo.localLanEndpoint,
          });
        }
        const specRlPass = String(body.rlExpectedPassword || "").replace(/[^a-zA-Z0-9_-]/g, "");
        const joinCmd = buildLanJoinCommand("127.0.0.1", clientInfo.localPort, specRlPass, playerName);
        await new Promise((r) => setTimeout(r, 400));

        const bootstrapToml = buildMatchToml({
          mapUpk: getDistinctBootstrapMap(mapUpk),
          existingMatchBehavior: "Restart",
          blueBotConfigPaths: [],
          orangeBotConfigPaths: [],
          includeLocalHumanBlue: false,
          freeplay: true,
          launcher,
          launcherArg,
        });

        broadcastSse("launch-stage", {
          stage: "waiting_game",
          percent: 38,
          message: `Connecting to spectate ${friendName}'s live match...`,
        });
        if (!safety.offlineRlbotRunning) {
          await rlbotController.launchViaRlbotAndRunCommands({
            tomlContent: bootstrapToml,
            waitForFieldInfoTimeoutMs: 95_000,
          });
          await new Promise((r) => setTimeout(r, 650));
        }

        let connected = false;
        for (let attempt = 1; attempt <= 3; attempt++) {
          activeClientTunnel?.sendPunch();
          const pkBefore = activeClientTunnel?.getStatus().packetsFromHost ?? 0;
          const joinWait = await rlbotController.sendJoinCommandAndWait({
            joinCommand: joinCmd,
            timeoutMs: 14_000,
            isTunnelFlowing: () => {
              const st = activeClientTunnel?.getStatus();
              const pkNow = st?.packetsFromHost ?? 0;
              return pkNow >= 8 && pkNow > pkBefore + 3;
            },
          });
          const st = activeClientTunnel?.getStatus();
          const pkNow = st?.packetsFromHost ?? 0;
          if ((joinWait.tunnelFlowing || joinWait.fieldLoaded) && pkNow >= 8 && pkNow > pkBefore + 3) {
            connected = true;
            break;
          }
        }
        if (!connected) {
          await executeLeaveSpectate();
          throw new Error(`Could not connect to ${friendName}'s live match.`);
        }

        const specCmds = [...(playerName ? [`SetName ${playerName}`] : []), "spectate"];
        await rlbotController.sendConsoleCommands(specCmds).catch(() => {});
        setTimeout(() => {
          rlbotController.sendConsoleCommands(specCmds).catch(() => {});
        }, 1200);

        telemetryObserver.start(
          {
            playlist: normalizePlaylistId(String(body.playlist || "ranked_2v2")),
            mode: String(body.mode || "2v2"),
            matchFormat: body.matchFormat === "short" ? "short" : "long",
            arena: mapUpk,
            playerMmr: 600,
            opponentAvgMmr: 600,
            opponents: [],
            teammates: [],
            localPlayerName: playerName || undefined,
            isSpectator: true,
            spectatingFriendName: friendName,
            lockTeam: true,
          },
          () => {},
          {
            onLiveHudTick: (hud) => {
              updateInGameHud(hud);
            },
          }
        );

        minimizeHubAndFocusRocketLeague().catch(() => {});
        broadcastSse("launch-stage", {
          stage: "in_match",
          percent: 100,
          message: `Spectating ${friendName} (Locked Spectator · 0 MMR)`,
        });
        sendJson(res, 200, { ok: true, spectating: friendName });
        return;
      }

      if (pathname === "/api/match/leave-spectate" && req.method === "POST") {
        const result = await executeLeaveSpectate();
        sendJson(res, 200, result);
        return;
      }

      if (pathname === "/api/match/forfeit" && req.method === "POST") {
        const result = await executeInGameForfeit();
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (pathname === "/api/match/stop" && req.method === "POST") {
        // If match was still waiting on pre-match player barrier, abort cleanly with 0 MMR lost!
        if (activeHostBarrier && !activeHostBarrier.released) {
          await activeHostBarrier.abort("Match cancelled while waiting for players (0 MMR lost).");
          sendJson(res, 200, { ok: true, finalized: false, summary: null, career: null });
          return;
        }
        clearJoinBarriers();
        // Always finalize active match BEFORE closing the server so leaving/ending awards/deducts MMR & saves stats!
        const forced = telemetryObserver.forceFinalize("forfeit");
        telemetryObserver.stop();
        hideInGameHud();
        hideMercyWarningPopup();
        clearLivePresence();
        broadcastSse("mercy-cleared", { ok: true });
        // Keep RocketLeague.exe open — cleanly exit the match server back to RL main menu!
        await rlbotController.sendConsoleCommands(["ReturnToMainMenu"]).catch(() => {});
        await rlbotController.stopMatch(false).catch(() => {});
        if (activeHostTunnel) {
          activeHostTunnel.close();
          activeHostTunnel = null;
          activeHostMatchMeta = null;
        }
        if (activeClientTunnel) {
          activeClientTunnel.close();
          activeClientTunnel = null;
        }
        closeBinaryRelay();
        restoreHubWindow().catch(() => {});
        broadcastSse("launch-stage", { stage: "idle", percent: 0, message: "Match server closed — Returned to Hub" });
        sendJson(res, 200, { ok: true, finalized: Boolean(forced), summary: forced?.summary ?? null, career: forced?.career ?? null });
        return;
      }

      if (pathname === "/api/window/toggle-fullscreen" && req.method === "POST") {
        const fullscreen = toggleHubFullscreen();
        sendJson(res, 200, { ok: true, fullscreen });
        return;
      }

      if (pathname === "/api/shutdown" && req.method === "POST") {
        sendJson(res, 200, { ok: true });
        setTimeout(() => {
          closeHubWindow().finally(() => shutdown());
        }, 120);
        return;
      }

      // Serve compiled production SPA from dist/ (never rewrite missing /assets/* to HTML!)
      const cleanRel = pathname.replace(/^\/+/, "");
      let filePath = path.join(effectiveDistDir, cleanRel || "index.html");
      const isAssetPath = pathname.startsWith("/assets/");
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        if (isAssetPath) {
          sendJson(res, 404, { error: `Asset not found: ${pathname}` });
          return;
        }
        filePath = path.join(effectiveDistDir, "index.html");
      }
      if (fs.existsSync(filePath)) {
        const ext = path.extname(filePath).toLowerCase();
        const cacheControl =
          ext === ".html"
            ? "no-store, no-cache, must-revalidate"
            : isAssetPath
              ? "public, max-age=31536000, immutable"
              : "no-cache";
        res.writeHead(200, {
          "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
          "Cache-Control": cacheControl,
        });
        fs.createReadStream(filePath).pipe(res);
        return;
      }

      sendJson(res, 404, { error: "Frontend not built yet. Run npm run build." });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  const listenOnce = () =>
    new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(effectivePort, "127.0.0.1", () => {
        server.removeListener("error", reject);
        resolve();
      });
    });

  try {
    await listenOnce();
  } catch (err: any) {
    if (err?.code === "EADDRINUSE") {
      // Politely shut down any stale Kickoff Hub daemon holding this port, then bind cleanly
      await fetch(`http://127.0.0.1:${effectivePort}/api/shutdown`, {
        method: "POST",
        signal: AbortSignal.timeout(1500),
      }).catch(() => {});
      await new Promise((r) => setTimeout(r, 450));
      await listenOnce();
    } else {
      throw err;
    }
  }

  console.log(`[Kickoff Hub] Native Desktop Controller listening on http://127.0.0.1:${effectivePort}`);

  // Zero-lag Private Server Core pre-warm: quietly starts the 5 MB Rust RLBotServer socket (0.0% idle CPU)
  // 2.5s after Hub launch when safe, so Private Servers open much faster with zero background lag!
  const prewarmTimer = setTimeout(async () => {
    try {
      const prov = getProvisioningStatus();
      if (!prov.fastJoinReady) return;
      const safety = await inspectProcessSafety();
      if (safety.safeToLaunchOffline) {
        await rlbotController.ensureRunning();
      }
    } catch {
      // ignore pre-warm errors
    }
  }, 2500);
  prewarmTimer.unref?.();

  let shutdownRan = false;
  const shutdown = () => {
    if (shutdownRan) return;
    shutdownRan = true;
    hideInGameHud();
    telemetryObserver.stop();
    rlbotController.shutdown();
    activeHostTunnel?.close();
    activeClientTunnel?.close();
    closeBinaryRelay();
    server.close();
    if (exitOnShutdown) {
      process.exit(0);
    }
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  // Legacy CLI --open fallback (only when explicitly invoked from CLI, never inside native Electron app)
  if (process.argv.includes("--open")) {
    const appUrl = `http://127.0.0.1:${effectivePort}`;
    const edgeCandidates = [
      "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
      "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    ];
    const edgeExe = edgeCandidates.find((p) => fs.existsSync(p));
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    const profileDir = path.join(localAppData, "KickoffHub", "app-profile");

    if (edgeExe) {
      const startedAt = Date.now();
      const edgeProc = spawn(
        edgeExe,
        [
          `--app=${appUrl}`,
          "--start-fullscreen",
          "--window-size=1920,1080",
          `--user-data-dir=${profileDir}`,
          "--no-first-run",
          "--disable-features=msEdgeSidebarV2",
        ],
        { stdio: "ignore", windowsHide: false }
      );
      setTrackedHubWindowPid(edgeProc.pid ?? null);
      edgeProc.once("exit", () => {
        setTrackedHubWindowPid(null);
        // Only auto-shutdown if Edge actually owned the window session (>1.5s)
        if (Date.now() - startedAt > 1500) {
          shutdown();
        }
      });
    } else {
      spawn("cmd.exe", ["/c", "start", "", appUrl], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    }
  }

  return { server, port: effectivePort, shutdown };
}

const isMainModule =
  (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) ||
  (Boolean(process.argv[1]) &&
    (path.resolve(process.argv[1]).toLowerCase().endsWith("daemon.ts") ||
      path.resolve(process.argv[1]).toLowerCase().endsWith("daemon.cjs")));

if (isMainModule) {
  startDesktopDaemon();
}
