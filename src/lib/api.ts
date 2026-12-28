import type {
  BotVoteVerdict,
  CareerProfile,
  ComponentStatus,
  DetectedInstall,
  DetectedPlatformAccount,
  DiscoveredBot,
  HardwareAdvice,
  MatchTelemetrySummary,
  ProcessSafetyReport,
  ProvisioningSnapshot,
  RLLobbyListing,
  RocketHostBot,
  RocketHostServer,
} from "../types/hub";

// When served by our desktop daemon (port 43120), use same-origin; during Vite dev (1420), call 43120 directly.
export function getDaemonBaseUrl(): string {
  if (typeof window === "undefined") return "http://127.0.0.1:43120";
  if (window.location.port === "1420") {
    return "http://127.0.0.1:43120";
  }
  return window.location.origin;
}

export interface DaemonStatusResponse {
  ok: boolean;
  appVersion: string;
  embeddedSignalingUrl: string;
  installs: DetectedInstall[];
  safety: ProcessSafetyReport;
  provisioning: ProvisioningSnapshot;
  hardware: HardwareAdvice;
  rlbotServerRunning: boolean;
  localBotCount: number;
  tunnel: {
    host: unknown;
    client: unknown;
  };
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getDaemonBaseUrl()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    if (!res.ok) {
      throw new Error(`Daemon HTTP ${res.status}`);
    }
    return {} as T;
  }
  const obj = data as { ok?: boolean; error?: string } | null;
  if (!res.ok || (obj?.ok === false && typeof obj.error === "string" && obj.error.length > 0)) {
    throw new Error(obj?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const desktopApi = {
  getStatus: () => apiFetch<DaemonStatusResponse>("/api/status"),
  getSafety: () => apiFetch<ProcessSafetyReport>("/api/safety"),
  closeOnlineRocketLeague: () =>
    apiFetch<{ closedPids: number[]; safety: ProcessSafetyReport }>("/api/safety/close-online", {
      method: "POST",
      body: "{}",
    }),
  installComponent: (componentId: ComponentStatus["id"]) =>
    apiFetch<{ ok: true; provisioning: ProvisioningSnapshot }>("/api/provision/install", {
      method: "POST",
      body: JSON.stringify({ componentId }),
    }),
  checkLatestComponents: () =>
    apiFetch<{
      ok: true;
      latest: Record<
        ComponentStatus["id"],
        { latestVersion: string | null; publishedAt: string | null; error?: string }
      >;
    }>("/api/provision/latest"),
  getLocalBots: () => apiFetch<{ bots: DiscoveredBot[] }>("/api/bots/local"),
  voteBotPerformance: (payload: {
    botId: string;
    botEngine: string;
    gamertag: string;
    mode: string;
    verdict: BotVoteVerdict;
    stars?: number;
  }) =>
    apiFetch<{ ok: true }>("/api/bots/vote", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getRocketHostServers: () => apiFetch<{ servers: RocketHostServer[] }>("/api/rockethost/servers"),
  getRocketHostBots: (server: string) =>
    apiFetch<{ bots: RocketHostBot[] }>(
      `/api/rockethost/bots?server=${encodeURIComponent(server)}`
    ),
  getRlLobbies: () => apiFetch<{ ok: true; lobbies: RLLobbyListing[] }>("/api/rllobby/lobbies"),
  launchMatch: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, any>>("/api/match/launch", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  joinMatch: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, any>>("/api/match/join", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  stopMatch: () =>
    apiFetch<{
      ok: true;
      finalized?: boolean;
      summary?: MatchTelemetrySummary | null;
      career?: CareerProfile | null;
    }>("/api/match/stop", { method: "POST", body: "{}" }),
  recordSquadMatchResult: (payload: Record<string, unknown>) =>
    apiFetch<{ ok: true; summary: MatchTelemetrySummary; career: CareerProfile }>(
      "/api/career/record-squad-result",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  sendRelayIn: (payloadB64: string) =>
    apiFetch<{ ok: true }>("/api/tunnel/relay-in", {
      method: "POST",
      body: JSON.stringify({ payloadB64 }),
    }),
  sendRelayInBatch: (frames: string[]) =>
    apiFetch<{ ok: true; count: number }>("/api/tunnel/relay-in", {
      method: "POST",
      body: JSON.stringify({ frames }),
    }),
  punchTunnelPeer: (peerId: string, endpoint: string) =>
    apiFetch<{ ok: true; punched: boolean }>("/api/tunnel/punch", {
      method: "POST",
      body: JSON.stringify({ peerId, endpoint }),
    }),
  setClientRlPassword: (password: string) =>
    apiFetch<{ ok: true }>("/api/tunnel/rl-password", {
      method: "POST",
      body: JSON.stringify({ password }),
    }),
  getDetectedAccounts: () =>
    apiFetch<{ ok: true; accounts: DetectedPlatformAccount[] }>("/api/accounts/detected"),
  getCareer: () => apiFetch<{ ok: true; career: CareerProfile }>("/api/career"),
  replaceCareer: (career: CareerProfile) =>
    apiFetch<{ ok: true; career: CareerProfile }>("/api/career/replace", {
      method: "POST",
      body: JSON.stringify({ career }),
    }),
  resetCareer: () =>
    apiFetch<{ ok: true; career: CareerProfile }>("/api/career/reset", {
      method: "POST",
      body: "{}",
    }),
  launchQueuedMatch: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, any>>("/api/match/queue-launch", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  forfeitMatch: () =>
    apiFetch<{ ok: boolean; message: string }>("/api/match/forfeit", {
      method: "POST",
      body: "{}",
    }),
  releaseMatchBarrier: () =>
    apiFetch<{ ok: true; released: boolean }>("/api/match/barrier-release", {
      method: "POST",
      body: "{}",
    }),
  applyClientReadyTeam: () =>
    apiFetch<{ ok: true; applied: boolean }>("/api/match/client-ready-team", {
      method: "POST",
      body: "{}",
    }),
  abortIncompleteMatch: (reason?: string) =>
    apiFetch<{ ok: true }>("/api/match/abort", {
      method: "POST",
      body: JSON.stringify({ reason: reason || "" }),
    }),
  allowSpectatorPeer: (peerId: string) =>
    apiFetch<{
      ok: boolean;
      match?: {
        matchId?: string;
        mapUpk: string;
        mode: string;
        playlist: string;
        matchFormat: "long" | "short";
        matchPassword: string;
        rlExpectedPassword?: string;
        hostPublicUdp: string;
        hostLanUdp: string;
        sessionKeyB64: string;
      };
    }>("/api/tunnel/allow-spectator", {
      method: "POST",
      body: JSON.stringify({ peerId }),
    }),
  spectateMatch: (payload: {
    matchId?: string;
    platform: string;
    playerName: string;
    peerId: string;
    hostUserId: string;
    friendName: string;
    mapUpk: string;
    mode: string;
    playlist: string;
    matchFormat?: "long" | "short";
    matchPassword: string;
    rlExpectedPassword?: string;
    hostPublicUdp: string;
    hostLanUdp: string;
    sessionKeyB64: string;
    signalingUrl?: string;
  }) =>
    apiFetch<{ ok: boolean; spectating?: string }>("/api/match/spectate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  leaveSpectate: () =>
    apiFetch<{ ok: boolean; message?: string }>("/api/match/leave-spectate", {
      method: "POST",
      body: "{}",
    }),
  toggleWindowFullscreen: () =>
    apiFetch<{ ok: true; fullscreen: boolean }>("/api/window/toggle-fullscreen", {
      method: "POST",
      body: "{}",
    }),
  runPreflightDiagnostics: () =>
    apiFetch<{
      ok: boolean;
      healthy: boolean;
      appVersion: string;
      generatedAt: number;
      totalDurationMs: number;
      passCount: number;
      warnCount: number;
      failCount: number;
      smartAppControlBlocked: boolean;
      checks: Array<{
        id: string;
        category: string;
        title: string;
        status: "pass" | "warn" | "fail";
        summary: string;
        detail?: string;
        fixAction?: "repair" | "open_windows_security" | "close_eac_rl" | "check_updates" | "setup_rlbot";
        fixLabel?: string;
        durationMs: number;
      }>;
    }>("/api/debug/preflight"),
  runPreflightRepair: () =>
    apiFetch<{
      ok: boolean;
      repaired: boolean;
      actions: string[];
      warnings: string[];
      report: {
        ok: boolean;
        healthy: boolean;
        appVersion: string;
        generatedAt: number;
        totalDurationMs: number;
        passCount: number;
        warnCount: number;
        failCount: number;
        smartAppControlBlocked: boolean;
        checks: Array<{
          id: string;
          category: string;
          title: string;
          status: "pass" | "warn" | "fail";
          summary: string;
          detail?: string;
          fixAction?: "repair" | "open_windows_security" | "close_eac_rl" | "check_updates" | "setup_rlbot";
          fixLabel?: string;
          durationMs: number;
        }>;
      };
    }>("/api/debug/repair", { method: "POST", body: "{}" }),
  getUpdateChangelog: () =>
    apiFetch<{
      ok: boolean;
      appVersion: string;
      entries: Array<{
        version: string;
        title: string;
        publishedAt: string;
        highlights: string[];
        url: string;
      }>;
    }>("/api/updates/changelog"),
  getWorkshopMaps: () =>
    apiFetch<{
      ok: boolean;
      maps: Array<{
        id: string;
        title: string;
        description: string;
        author: string;
        category: "rings" | "dribble" | "speedjump" | "training" | "multiplayer" | "other";
        source: "steam" | "bakkesmod" | "custom";
        mapFilePath: string;
        mapFileName: string;
        folderPath: string;
        fileSizeBytes: number;
        previewUrl: string | null;
        steamWorkshopId: string | null;
        bakkesMapId?: string | null;
        downloadUrl?: string | null;
      }>;
      roots: Array<{ path: string; source: "steam" | "bakkesmod" | "custom" }>;
      customFolders: string[];
      textures?: {
        installed: boolean;
        presentCount: number;
        totalCount: number;
        missingFiles: string[];
        cookedDir: string;
      };
    }>("/api/workshop/maps"),
  autoInstallWorkshopTextures: () =>
    apiFetch<{
      ok: boolean;
      installed: boolean;
      downloaded: boolean;
      extractedAssets: number;
      textures: {
        installed: boolean;
        presentCount: number;
        totalCount: number;
        missingFiles: string[];
        cookedDir: string;
      };
    }>("/api/workshop/textures/auto-install", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  uploadWorkshopFile: async (
    file: File,
    opts?: { title?: string; mode?: "map" | "textures" }
  ) => {
    const params = new URLSearchParams({
      filename: file.name,
      mode: opts?.mode || "map",
    });
    if (opts?.title?.trim()) params.set("title", opts.title.trim());
    const res = await fetch(`${getDaemonBaseUrl()}/api/workshop/import?${params.toString()}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
    const data = await res.json();
    if (!res.ok || data?.ok === false) {
      throw new Error(data?.error || `Upload failed (${res.status})`);
    }
    return data as {
      ok: boolean;
      mode: "map" | "textures";
      map?: { id: string; title: string };
      extractedAssets?: number;
      maps: Array<{
        id: string;
        title: string;
        description: string;
        author: string;
        category: "rings" | "dribble" | "speedjump" | "training" | "multiplayer" | "other";
        source: "steam" | "bakkesmod" | "custom";
        mapFilePath: string;
        mapFileName: string;
        folderPath: string;
        fileSizeBytes: number;
        previewUrl: string | null;
        steamWorkshopId: string | null;
        bakkesMapId?: string | null;
        downloadUrl?: string | null;
      }>;
      roots: Array<{ path: string; source: "steam" | "bakkesmod" | "custom" }>;
      textures?: {
        installed: boolean;
        presentCount: number;
        totalCount: number;
        missingFiles: string[];
        cookedDir: string;
      };
    };
  },
  searchWorkshopCatalog: (query = "", page = 1) =>
    apiFetch<{
      ok: boolean;
      items: Array<{
        bakkesMapId: string;
        title: string;
        author: string;
        rating: string;
        version: string;
        previewUrl: string | null;
        category: "rings" | "dribble" | "speedjump" | "training" | "multiplayer" | "other";
        pageUrl: string;
        installed: boolean;
        installedMapId: string | null;
      }>;
      page: number;
      query: string;
      warning?: string;
    }>(`/api/workshop/catalog?q=${encodeURIComponent(query)}&page=${page}`),
  downloadWorkshopMap: (payload: {
    bakkesMapId?: string;
    downloadUrl?: string;
    title?: string;
    author?: string;
    previewUrl?: string | null;
  }) =>
    apiFetch<{
      ok: boolean;
      map: {
        id: string;
        title: string;
        mapFileName: string;
        bakkesMapId?: string | null;
        downloadUrl?: string | null;
        previewUrl: string | null;
      };
      maps: Array<{
        id: string;
        title: string;
        description: string;
        author: string;
        category: "rings" | "dribble" | "speedjump" | "training" | "multiplayer" | "other";
        source: "steam" | "bakkesmod" | "custom";
        mapFilePath: string;
        mapFileName: string;
        folderPath: string;
        fileSizeBytes: number;
        previewUrl: string | null;
        steamWorkshopId: string | null;
        bakkesMapId?: string | null;
        downloadUrl?: string | null;
      }>;
    }>("/api/workshop/download", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  saveWorkshopConfig: (customFolders: string[]) =>
    apiFetch<{
      ok: boolean;
      customFolders: string[];
      maps: Array<{
        id: string;
        title: string;
        description: string;
        author: string;
        category: "rings" | "dribble" | "speedjump" | "training" | "multiplayer" | "other";
        source: "steam" | "bakkesmod" | "custom";
        mapFilePath: string;
        mapFileName: string;
        folderPath: string;
        fileSizeBytes: number;
        previewUrl: string | null;
        steamWorkshopId: string | null;
      }>;
      roots: Array<{ path: string; source: "steam" | "bakkesmod" | "custom" }>;
    }>("/api/workshop/config", {
      method: "POST",
      body: JSON.stringify({ customFolders }),
    }),
  launchWorkshopMap: (payload: {
    mapId: string;
    multiplayer: boolean;
    playerName?: string;
    userId?: string;
    allowedPeerIds?: string[];
    sessionKeyB64?: string;
    signalingUrl?: string;
    unlimitedBoost?: boolean;
  }) =>
    apiFetch<{
      ok: boolean;
      matchId: string;
      mapId: string;
      mapTitle: string;
      mapFileName?: string;
      stagedUpkName?: string;
      bakkesMapId?: string | null;
      downloadUrl?: string | null;
      previewUrl?: string | null;
      multiplayer: boolean;
      transport: "p2p" | "local";
      matchPassword: string;
      rlExpectedPassword?: string;
      hostPublicUdp?: string;
      hostLanUdp?: string;
      sessionKeyB64?: string;
    }>("/api/workshop/launch", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  shutdownApp: () => apiFetch<{ ok: true }>("/api/shutdown", { method: "POST", body: "{}" }),
};
