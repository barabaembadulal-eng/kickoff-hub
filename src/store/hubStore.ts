import { create } from "zustand";
import { toast } from "sonner";
import { desktopApi, getDaemonBaseUrl, type DaemonStatusResponse } from "../lib/api";
import {
  RANDOM_ALL_ARENA_KEY,
  applyMatchConfigPatch,
  computeMatchLineup,
  pickNextArena,
} from "../lib/catalog";
import {
  playAcceptChime,
  playDeclineTone,
  playDivisionChangeChime,
  playFriendRequestPing,
  playMatchFoundPing,
  playSquadInvitePing,
} from "../lib/soundEffects";
import {
  computePlacementTargetMmr,
  computeRealPlayerConsistency,
  describeRankDivisionDelta,
  type PlaylistId,
} from "../lib/mmrEngine";
import type { ControllerFamily } from "../lib/controllerProfile";
import {
  parseModeSizes,
  type AccountPlatform,
  type BotPlaystyle,
  type BotVoteVerdict,
  type CareerProfile,
  type ComponentStatus,
  type MatchLengthFormat,
  DetectedInstall,
  type DetectedPlatformAccount,
  DifficultyTier,
  DiscoveredBot,
  FriendRequestIncoming,
  FriendRequestOutgoing,
  FriendView,
  GameMode,
  HardSubTier,
  HardwareAdvice,
  HubTab,
  IncomingInvite,
  KickoffPadId,
  LauncherPlatform,
  LeaderboardEntry,
  MatchMutators,
  MatchTelemetrySummary,
  ProcessSafetyReport,
  ProvisioningSnapshot,
  ProvisionProgressEvent,
  RLLobbyListing,
  RocketHostBot,
  RocketHostServer,
  SquadPrivacy,
  SquadState,
  TeamSlot,
  TournamentMatch,
  TournamentRecord,
  TransportMode,
  UserProfile,
} from "../types/hub";

function loadLocalPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`kickoffhub:${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveLocalPref(key: string, val: unknown) {
  try {
    localStorage.setItem(`kickoffhub:${key}`, JSON.stringify(val));
  } catch {
    // ignore storage errors
  }
}

let signalingWs: WebSocket | null = null;
let signalingReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let signalingPingTimer: ReturnType<typeof setInterval> | null = null;
let signalingReconnectAttempt = 0;
let pendingSignalingQueue: Array<Record<string, unknown>> = [];
const autoJoinedMatchKeys = new Set<string>();
const failedAutoJoinMatchKeys = new Set<string>();
let joinInFlightKey: string | null = null;
let activeLiveMatchId: string | null = null;
const pendingSquadTicketResolvers = new Map<
  string,
  (ticket: { matchId: string; sessionKeyB64: string }) => void
>();

function requestBackendSquadMatchTicket(
  timeoutMs = 1500
): Promise<{ matchId: string; sessionKeyB64: string } | null> {
  if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) {
    return Promise.resolve(null);
  }
  const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingSquadTicketResolvers.delete(requestId);
      resolve(null);
    }, timeoutMs);
    pendingSquadTicketResolvers.set(requestId, (ticket) => {
      clearTimeout(timer);
      pendingSquadTicketResolvers.delete(requestId);
      resolve(ticket);
    });
    try {
      signalingWs?.send(JSON.stringify({ type: "REQUEST_SQUAD_MATCH_TICKET", requestId }));
    } catch {
      clearTimeout(timer);
      pendingSquadTicketResolvers.delete(requestId);
      resolve(null);
    }
  });
}
let sseSource: EventSource | null = null;
let queueInterval: ReturnType<typeof setInterval> | null = null;

function sendSignalingReliable(payload: Record<string, unknown>) {
  if (signalingWs && signalingWs.readyState === WebSocket.OPEN) {
    try {
      signalingWs.send(JSON.stringify(payload));
      return;
    } catch {
      // fall through to queue
    }
  }
  // Keep critical squad/match messages queued until WebSocket reconnects + authenticates
  if (pendingSignalingQueue.length < 24) {
    pendingSignalingQueue.push(payload);
  }
}

let inboundRelayBatch: string[] = [];
let inboundRelayFlushTimer: ReturnType<typeof setTimeout> | null = null;

function flushInboundRelayBatch() {
  if (inboundRelayFlushTimer) {
    clearTimeout(inboundRelayFlushTimer);
    inboundRelayFlushTimer = null;
  }
  if (inboundRelayBatch.length === 0) return;
  const batch = inboundRelayBatch;
  inboundRelayBatch = [];
  desktopApi.sendRelayInBatch(batch).catch(() => {});
}

function enqueueInboundRelayFrame(payloadB64: string) {
  if (!payloadB64) return;
  inboundRelayBatch.push(payloadB64);
  if (inboundRelayBatch.length >= 6) {
    flushInboundRelayBatch();
  } else if (!inboundRelayFlushTimer) {
    // Zero artificial delay on legacy fallback path (0ms microtask/macrotask flush instead of 8ms lag)
    inboundRelayFlushTimer = setTimeout(flushInboundRelayBatch, 0);
  }
}

interface HubStore {
  activeTab: HubTab;
  setActiveTab: (tab: HubTab) => void;
  friendsDrawerOpen: boolean;
  setFriendsDrawerOpen: (open: boolean) => void;
  accountModalOpen: boolean;
  setAccountModalOpen: (open: boolean) => void;
  rankLadderOpen: boolean;
  setRankLadderOpen: (open: boolean) => void;
  detectedAccounts: DetectedPlatformAccount[];
  linkedAccount: { platform: AccountPlatform; platformId: string; platformHandle: string } | null;
  accountAuthPending: boolean;
  accountAuthError: string;
  refreshDetectedAccounts: () => Promise<void>;
  verifyPlatformAccount: (opts: {
    platform: AccountPlatform;
    platformId: string;
    platformHandle: string;
    pin?: string;
    localVerified?: boolean;
    displayName?: string;
  }) => void;
  setupModalOpen: boolean;
  setSetupModalOpen: (open: boolean) => void;
  settingsModalOpen: boolean;
  setSettingsModalOpen: (open: boolean) => void;
  eacModalOpen: boolean;
  setEacModalOpen: (open: boolean) => void;

  // Performance & Game Mode
  lowPowerMode: boolean;
  autoLowPowerInMatch: boolean;
  setLowPowerMode: (v: boolean) => void;
  setAutoLowPowerInMatch: (v: boolean) => void;

  // Input mode (keyboard vs auto-detected PlayStation / Xbox / Switch / Generic controller)
  inputMode: "keyboard" | ControllerFamily;
  setInputMode: (mode: "keyboard" | ControllerFamily) => void;
  connectedController: { family: ControllerFamily; shortName: string } | null;
  setConnectedController: (ctrl: { family: ControllerFamily; shortName: string } | null) => void;

  // Desktop Daemon & No-EAC State
  daemonConnected: boolean;
  installs: DetectedInstall[];
  selectedExePath: string;
  selectedPlatform: LauncherPlatform;
  setSelectedInstall: (platform: LauncherPlatform, exePath?: string) => void;
  useBakkesModOffline: boolean;
  setUseBakkesModOffline: (v: boolean) => void;
  safety: ProcessSafetyReport;
  provisioning: ProvisioningSnapshot | null;
  provisionProgress: Partial<Record<ComponentStatus["id"], ProvisionProgressEvent>>;
  latestVersions: Partial<
    Record<ComponentStatus["id"], { latestVersion: string | null; publishedAt: string | null; error?: string }>
  >;
  checkingLatestVersions: boolean;
  checkLatestPackages: () => Promise<void>;
  hardware: HardwareAdvice | null;
  rlbotServerRunning: boolean;

  // Bots, RocketHost & Live RLLobby Servers
  localBots: DiscoveredBot[];
  rocketHostServers: RocketHostServer[];
  selectedRocketHostServer: string;
  setSelectedRocketHostServer: (addr: string) => void;
  rocketHostBots: RocketHostBot[];
  loadingCloud: boolean;
  rlLobbies: RLLobbyListing[];
  loadingLobbies: boolean;
  refreshRlLobbies: () => Promise<void>;

  // User, Friends & Signaling
  signalingUrl: string;
  setSignalingUrl: (url: string) => void;
  signalingConnected: boolean;
  serverPool: {
    totalPrivateServers: number;
    standbyPrivateServers: number;
    livePrivateMatches: number;
    myServerId: string | null;
    myServerStatus: "standby" | "live_host" | "merged_client" | "offline";
  };
  displayName: string;
  setDisplayName: (name: string) => void;
  profile: UserProfile | null;
  friends: FriendView[];
  incomingFriendRequests: FriendRequestIncoming[];
  outgoingFriendRequests: FriendRequestOutgoing[];
  squad: SquadState | null;
  incomingInvite: IncomingInvite | null;
  dismissInvite: () => void;
  acceptSquadInvite: () => void;
  declineSquadInvite: () => void;

  // Match Config & Local Vote Choices (works both Solo and in Squad!)
  soloTeam: TeamSlot;
  setSoloTeam: (team: TeamSlot) => void;
  selectedMode: GameMode;
  selectedDifficulty: DifficultyTier;
  selectedHardSubTier: HardSubTier;
  selectedArena: string;
  recentArenas: string[];
  lastSavedConfigAt: number | null;
  selectedTransport: TransportMode;
  selectedPreferredBot: string;
  fillTeammateBots: boolean;
  customBlueBots: string[];
  customOrangeBots: string[];
  kickoffSlots: Record<string, KickoffPadId>;
  setKickoffSlot: (entityKey: string, padId: KickoffPadId) => void;
  matchMutators: MatchMutators;
  setMatchConfig: (patch: {
    mode?: GameMode;
    difficulty?: DifficultyTier;
    hardSubTier?: HardSubTier;
    arena?: string;
    transport?: TransportMode;
    preferredBot?: string;
    fillTeammateBots?: boolean;
    customBlueBots?: string[];
    customOrangeBots?: string[];
  }) => void;
  setMatchMutators: (patch: Partial<MatchMutators>) => void;

  // Launch Lifecycle
  launchStage: string;
  launchMessage: string;
  launchPercent: number;
  launching: boolean;
  inOfflineMatch: boolean;
  activeMatchInfo: Record<string, any> | null;

  // Career MMR, Ranked/Casual Queue, Tournaments, Leaderboard & Live Coach
  career: CareerProfile | null;
  latestMatchReport: MatchTelemetrySummary | null;
  postMatchModalOpen: boolean;
  setPostMatchModalOpen: (open: boolean) => void;
  myStatsModalOpen: boolean;
  setMyStatsModalOpen: (open: boolean) => void;
  globalBotPlaystyle: BotPlaystyle;
  setGlobalBotPlaystyle: (style: BotPlaystyle) => void;
  matchFormat: MatchLengthFormat;
  setMatchFormat: (format: MatchLengthFormat) => void;
  botPlaystyles: Record<string, BotPlaystyle>;
  setBotPlaystyle: (botId: string, style: BotPlaystyle) => void;
  submitBotVote: (payload: {
    botId: string;
    botEngine: string;
    gamertag: string;
    mode: string;
    verdict: BotVoteVerdict;
  }) => Promise<void>;
  leaderboard: LeaderboardEntry[];
  tournaments: TournamentRecord[];
  queueState: {
    active: boolean;
    phase: "idle" | "searching" | "found" | "launching";
    searchStage: "players" | "bots";
    onlineInQueue: number;
    otherFormatInQueue?: number;
    otherFormatLabel?: string;
    playlist: PlaylistId;
    mode: "1v1" | "2v2" | "3v3";
    elapsedSec: number;
    countdownSec: number;
    targetMmr: number;
    quickMode: boolean;
    matchedHumanOpponent: {
      displayName: string;
      platform?: AccountPlatform;
      platformHandle?: string;
      mmr: number;
      role: "host" | "client";
      matchId: string;
    } | null;
  };
  refreshCareer: () => Promise<void>;
  syncCareerToLeaderboard: () => void;
  startMatchQueue: (playlist: PlaylistId, mode: "1v1" | "2v2" | "3v3", quickMode?: boolean) => void;
  cancelMatchQueue: () => void;
  createTournament: (opts: { name: string; mode: "1v1" | "2v2" | "3v3"; maxTeams: 4 | 8 }) => void;
  registerTournament: (tournamentId: string) => void;
  leaveTournament: (tournamentId: string) => void;
  startTournament: (tournamentId: string) => void;
  launchTournamentMatch: (tournament: TournamentRecord, match: TournamentMatch) => Promise<void>;
  reportTournamentResult: (tournamentId: string, matchId: string, scoreA: number, scoreB: number, winnerTeamId: string) => void;
  exitApplication: () => Promise<void>;

  // Actions
  bootstrap: () => Promise<void>;
  refreshStatus: () => Promise<void>;
  refreshCloudServers: () => Promise<void>;
  installDep: (id: ComponentStatus["id"]) => Promise<void>;
  closeOnlineRl: () => Promise<void>;
  connectSignaling: (urlOverride?: string) => void;
  addFriendByCode: (code: string) => void;
  sendFriendRequestToUser: (targetUserId: string) => void;
  respondToFriendRequest: (requestId: string, accept: boolean) => void;
  createSquad: () => void;
  joinSquad: (codeOrId: string) => void;
  leaveSquad: () => void;
  inviteFriend: (targetUserId: string) => void;
  inviteByFriendCode: (friendCode: string) => void;
  castSquadVote: () => void;
  toggleReady: () => void;
  setMemberTeam: (team: TeamSlot, targetUserId?: string) => void;
  shuffleSquadLineup: (modeOverride?: GameMode, pvp?: boolean) => void;
  setSquadPlayingPlayers: (playingUserIds: string[]) => void;
  transferLeader: (targetUserId: string) => void;
  kickSquadMember: (targetUserId: string) => void;
  setSquadPrivacy: (privacy: SquadPrivacy) => void;
  lockSquadVote: () => void;
  launchOfflineMatch: () => Promise<void>;
  launchPublicCloudMatch: (opts: {
    mode: GameMode;
    difficulty: DifficultyTier;
    hardSubTier: HardSubTier;
    arena: string;
    blueBots: string[];
    orangeBots: string[];
    serverAddress?: string;
    mutators?: Partial<MatchMutators>;
    hostTeam?: TeamSlot;
  }) => Promise<void>;
  joinPublicLobby: (lobby: RLLobbyListing, password?: string) => Promise<void>;
  joinLeaderActiveMatch: (matchOverride?: Record<string, any>, isManualClick?: boolean) => Promise<void>;
  broadcastWorkshopMatchToParty: (payload: {
    matchId: string;
    mapTitle: string;
    mapId: string;
    mapFileName?: string;
    stagedUpkName?: string;
    bakkesMapId?: string | null;
    downloadUrl?: string | null;
    previewUrl?: string | null;
    matchPassword: string;
    rlExpectedPassword?: string;
    hostPublicUdp?: string;
    hostLanUdp?: string;
    sessionKeyB64?: string;
  }) => void;
  spectateFriend: (targetUserId: string, friendName?: string) => void;
  leaveSpectate: () => Promise<void>;
  stopOfflineMatch: () => Promise<void>;
}

const DEFAULT_SAFETY: ProcessSafetyReport = {
  safeToLaunchOffline: true,
  eacRunning: false,
  onlineRlRunning: false,
  offlineRlbotRunning: false,
  blockingProcesses: [],
  offlinePid: null,
};

function getOrCreateUserId(): string {
  const existing = loadLocalPref<string>("userId", "");
  if (existing) return existing;
  const fresh =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `pilot-${Math.random().toString(36).slice(2, 10)}`;
  saveLocalPref("userId", fresh);
  return fresh;
}

export const useHubStore = create<HubStore>((set, get) => ({
  activeTab: "match",
  setActiveTab: (activeTab) => set({ activeTab }),
  friendsDrawerOpen: false,
  setFriendsDrawerOpen: (friendsDrawerOpen) => set({ friendsDrawerOpen }),
  accountModalOpen: false,
  setAccountModalOpen: (accountModalOpen) => set({ accountModalOpen, accountAuthError: "" }),
  rankLadderOpen: false,
  setRankLadderOpen: (rankLadderOpen) => set({ rankLadderOpen }),
  detectedAccounts: [],
  linkedAccount: loadLocalPref<{ platform: AccountPlatform; platformId: string; platformHandle: string } | null>(
    "linkedAccount",
    null
  ),
  accountAuthPending: false,
  accountAuthError: "",
  refreshDetectedAccounts: async () => {
    try {
      const res = await desktopApi.getDetectedAccounts();
      const accounts = Array.isArray(res.accounts) ? res.accounts : [];
      set({ detectedAccounts: accounts });
      // Auto-suggest detected Steam/Epic persona if user still has default "Pilot" name
      const st = get();
      if (accounts.length > 0 && st.displayName === "Pilot") {
        const primary = accounts[0];
        if (primary.platformHandle && !primary.platformHandle.startsWith("Steam_")) {
          saveLocalPref("displayName", primary.platformHandle.slice(0, 24));
          set({ displayName: primary.platformHandle.slice(0, 24) });
        }
      }
    } catch {
      // optional when daemon offline
    }
  },
  verifyPlatformAccount: (opts) => {
    if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) {
      set({ accountAuthError: "Connect to Kickoff Hub server first." });
      return;
    }
    const st = get();
    set({ accountAuthPending: true, accountAuthError: "" });
    const c = st.career;
    const careerStats = c
      ? {
          mmr1v1: c.playlists.ranked_1v1?.mmr ?? 600,
          mmr2v2: c.playlists.ranked_2v2?.mmr ?? 600,
          mmr3v3: c.playlists.ranked_3v3?.mmr ?? 600,
          wins: Object.values(c.playlists).reduce((a, p) => a + p.wins, 0),
          losses: Object.values(c.playlists).reduce((a, p) => a + p.losses, 0),
          tournamentWins: c.tournamentWins ?? 0,
        }
      : undefined;
    signalingWs.send(
      JSON.stringify({
        type: "VERIFY_PLATFORM_ACCOUNT",
        platform: opts.platform,
        platformId: opts.platformId,
        platformHandle: opts.platformHandle,
        pin: opts.pin || "",
        localVerified: Boolean(opts.localVerified),
        displayName: opts.displayName || opts.platformHandle,
        careerJson: c || null,
        careerStats,
      })
    );
  },
  setupModalOpen: false,
  setSetupModalOpen: (setupModalOpen) => set({ setupModalOpen }),
  settingsModalOpen: false,
  setSettingsModalOpen: (settingsModalOpen) => set({ settingsModalOpen }),
  eacModalOpen: false,
  setEacModalOpen: (eacModalOpen) => set({ eacModalOpen }),

  lowPowerMode: false,
  autoLowPowerInMatch: loadLocalPref("autoLowPower", true),
  setLowPowerMode: (v) => {
    document.documentElement.dataset.lowPower = v ? "true" : "false";
    set({ lowPowerMode: v });
  },
  setAutoLowPowerInMatch: (v) => {
    saveLocalPref("autoLowPower", v);
    set({ autoLowPowerInMatch: v });
  },

  inputMode: "keyboard",
  setInputMode: (inputMode) => set({ inputMode }),
  connectedController: null,
  setConnectedController: (connectedController) => set({ connectedController }),

  daemonConnected: false,
  installs: [],
  selectedExePath: loadLocalPref("selectedExePath", ""),
  selectedPlatform: (() => {
    const saved = loadLocalPref<string>("selectedPlatform", "steam");
    if (saved === "steam" || saved === "epic" || saved === "heroic" || saved === "legendary") {
      return saved;
    }
    return "steam";
  })(),
  setSelectedInstall: (platform, exePath = "") => {
    saveLocalPref("selectedPlatform", platform);
    saveLocalPref("selectedExePath", exePath);
    set({ selectedPlatform: platform, selectedExePath: exePath });
  },
  useBakkesModOffline: loadLocalPref("useBakkesModOffline", false),
  setUseBakkesModOffline: (v) => {
    saveLocalPref("useBakkesModOffline", v);
    set({ useBakkesModOffline: v });
  },
  safety: DEFAULT_SAFETY,
  provisioning: null,
  provisionProgress: {},
  latestVersions: {},
  checkingLatestVersions: false,
  checkLatestPackages: async () => {
    set({ checkingLatestVersions: true });
    try {
      const res = await desktopApi.checkLatestComponents();
      set({ latestVersions: res.latest || {} });
    } catch {
      // Offline or GitHub API rate-limited
    } finally {
      set({ checkingLatestVersions: false });
    }
  },
  hardware: null,
  rlbotServerRunning: false,

  localBots: [],
  rocketHostServers: [],
  selectedRocketHostServer: "",
  setSelectedRocketHostServer: (addr) => {
    saveLocalPref("selectedRocketHostServer", addr);
    set({ selectedRocketHostServer: addr });
    desktopApi
      .getRocketHostBots(addr)
      .then((res) => set({ rocketHostBots: res.bots }))
      .catch(() => {});
  },
  rocketHostBots: [],
  loadingCloud: false,
  rlLobbies: [],
  loadingLobbies: false,
  refreshRlLobbies: async () => {
    set({ loadingLobbies: true });
    try {
      const res = await desktopApi.getRlLobbies();
      set({ rlLobbies: res.lobbies || [] });
    } catch {
      // Optional when offline
    } finally {
      set({ loadingLobbies: false });
    }
  },

  signalingUrl: (() => {
    const saved = loadLocalPref("signalingUrl", "");
    if (
      !saved ||
      saved === "ws://127.0.0.1:8787/ws" ||
      saved === "wss://kickoff-hub.dreccandevelopment.workers.dev/ws"
    ) {
      return "wss://kickoff-hub.charlofg.workers.dev/ws";
    }
    return saved;
  })(),
  setSignalingUrl: (url) => {
    saveLocalPref("signalingUrl", url);
    set({ signalingUrl: url });
    get().connectSignaling(url);
  },
  signalingConnected: false,
  serverPool: {
    totalPrivateServers: 0,
    standbyPrivateServers: 0,
    livePrivateMatches: 0,
    myServerId: null,
    myServerStatus: "offline",
  },
  displayName: loadLocalPref("displayName", "Pilot"),
  setDisplayName: (name) => {
    const clean = name.trim().slice(0, 24) || "Pilot";
    saveLocalPref("displayName", clean);
    set({ displayName: clean });
    if (signalingWs && signalingWs.readyState === WebSocket.OPEN) {
      signalingWs.send(
        JSON.stringify({
          type: "AUTH",
          userId: getOrCreateUserId(),
          displayName: clean,
        })
      );
    }
  },
  profile: null,
  friends: [],
  incomingFriendRequests: [],
  outgoingFriendRequests: [],
  squad: null,
  incomingInvite: null,
  dismissInvite: () => set({ incomingInvite: null }),
  acceptSquadInvite: () => {
    const inv = get().incomingInvite;
    if (!inv) return;
    playAcceptChime();
    get().joinSquad(inv.inviteCode);
  },
  declineSquadInvite: () => {
    const inv = get().incomingInvite;
    if (!inv) return;
    playDeclineTone();
    if (signalingWs && signalingWs.readyState === WebSocket.OPEN) {
      signalingWs.send(
        JSON.stringify({
          type: "DECLINE_SQUAD_INVITE",
          squadId: inv.squadId,
          fromUserId: inv.fromUserId,
        })
      );
    }
    set({ incomingInvite: null });
    toast.info(`Declined squad invite from ${inv.fromDisplayName}.`);
  },

  soloTeam: loadLocalPref<TeamSlot>("soloTeam", "blue"),
  setSoloTeam: (soloTeam) => {
    saveLocalPref("soloTeam", soloTeam);
    set({ soloTeam, lastSavedConfigAt: Date.now() });
  },
  selectedMode: loadLocalPref<GameMode>("selectedMode", "3v3"),
  selectedDifficulty: loadLocalPref<DifficultyTier>("selectedDifficulty", "medium"),
  selectedHardSubTier: loadLocalPref<HardSubTier>("selectedHardSubTier", "ssl"),
  selectedArena: loadLocalPref<string>("selectedArena", RANDOM_ALL_ARENA_KEY),
  recentArenas: loadLocalPref<string[]>("recentArenas", []),
  lastSavedConfigAt: null,
  selectedTransport: "p2p",
  selectedPreferredBot: loadLocalPref<string>("selectedPreferredBot", ""),
  fillTeammateBots: loadLocalPref<boolean>("fillTeammateBots", true),
  customBlueBots: loadLocalPref<string[]>("customBlueBots", []),
  customOrangeBots: loadLocalPref<string[]>("customOrangeBots", []),
  kickoffSlots: loadLocalPref<Record<string, KickoffPadId>>("kickoffSlots", {}),
  setKickoffSlot: (entityKey, padId) => {
    set((s) => {
      const nextSlots = { ...s.kickoffSlots, [entityKey]: padId };
      saveLocalPref("kickoffSlots", nextSlots);
      return {
        kickoffSlots: nextSlots,
        lastSavedConfigAt: Date.now(),
      };
    });
    const next = get();
    if (
      next.squad &&
      next.squad.hostUserId === next.profile?.userId &&
      signalingWs?.readyState === WebSocket.OPEN
    ) {
      signalingWs.send(
        JSON.stringify({
          type: "SET_SQUAD_CONFIG",
          matchConfig: {
            mode: next.selectedMode,
            difficulty: next.selectedDifficulty,
            hardSubTier: next.selectedHardSubTier,
            arena: next.selectedArena,
            transport: next.selectedTransport,
            fillTeammateBots: next.fillTeammateBots,
            customBlueBots: next.customBlueBots,
            customOrangeBots: next.customOrangeBots,
            kickoffSlots: next.kickoffSlots,
            mutators: next.matchMutators,
          },
        })
      );
    }
  },
  matchMutators: loadLocalPref<MatchMutators>("matchMutators", {
    matchLength: "FiveMinutes",
    boostAmount: "NormalBoost",
    gameSpeed: "Default",
    maxScore: "Unlimited",
    skipReplays: false,
  }),
  setMatchConfig: (patch) => {
    set((s) => {
      const merged = applyMatchConfigPatch(
        {
          selectedMode: s.selectedMode,
          selectedDifficulty: s.selectedDifficulty,
          selectedHardSubTier: s.selectedHardSubTier,
          selectedArena: s.selectedArena,
          selectedTransport: s.selectedTransport,
          selectedPreferredBot: s.selectedPreferredBot,
          fillTeammateBots: s.fillTeammateBots,
          customBlueBots: s.customBlueBots,
          customOrangeBots: s.customOrangeBots,
        },
        patch
      );
      saveLocalPref("selectedMode", merged.selectedMode);
      saveLocalPref("selectedDifficulty", merged.selectedDifficulty);
      saveLocalPref("selectedHardSubTier", merged.selectedHardSubTier);
      saveLocalPref("selectedArena", merged.selectedArena);
      saveLocalPref("selectedPreferredBot", merged.selectedPreferredBot);
      saveLocalPref("fillTeammateBots", merged.fillTeammateBots);
      saveLocalPref("customBlueBots", merged.customBlueBots);
      saveLocalPref("customOrangeBots", merged.customOrangeBots);
      return {
        ...merged,
        lastSavedConfigAt: Date.now(),
      };
    });
    const next = get();
    if (
      next.squad &&
      next.squad.hostUserId === next.profile?.userId &&
      signalingWs?.readyState === WebSocket.OPEN
    ) {
      signalingWs.send(
        JSON.stringify({
          type: "SET_SQUAD_CONFIG",
          matchConfig: {
            mode: next.selectedMode,
            difficulty: next.selectedDifficulty,
            hardSubTier: next.selectedHardSubTier,
            arena: next.selectedArena,
            transport: next.selectedTransport,
            fillTeammateBots: next.fillTeammateBots,
            customBlueBots: next.customBlueBots,
            customOrangeBots: next.customOrangeBots,
            kickoffSlots: next.kickoffSlots,
            mutators: next.matchMutators,
          },
        })
      );
    }
  },
  setMatchMutators: (patch) => {
    set((s) => {
      const nextMutators = { ...s.matchMutators, ...patch };
      saveLocalPref("matchMutators", nextMutators);
      return { matchMutators: nextMutators, lastSavedConfigAt: Date.now() };
    });
    const next = get();
    if (
      next.squad &&
      next.squad.hostUserId === next.profile?.userId &&
      signalingWs?.readyState === WebSocket.OPEN
    ) {
      signalingWs.send(
        JSON.stringify({
          type: "SET_SQUAD_CONFIG",
          matchConfig: {
            mode: next.selectedMode,
            difficulty: next.selectedDifficulty,
            hardSubTier: next.selectedHardSubTier,
            arena: next.selectedArena,
            transport: next.selectedTransport,
            fillTeammateBots: next.fillTeammateBots,
            customBlueBots: next.customBlueBots,
            customOrangeBots: next.customOrangeBots,
            kickoffSlots: next.kickoffSlots,
            mutators: next.matchMutators,
          },
        })
      );
    }
  },

  launchStage: "idle",
  launchMessage: "",
  launchPercent: 0,
  launching: false,
  inOfflineMatch: false,
  activeMatchInfo: null,

  career: null,
  latestMatchReport: null,
  postMatchModalOpen: false,
  setPostMatchModalOpen: (postMatchModalOpen) => set({ postMatchModalOpen }),
  myStatsModalOpen: false,
  setMyStatsModalOpen: (myStatsModalOpen) => set({ myStatsModalOpen }),
  globalBotPlaystyle: loadLocalPref<BotPlaystyle>("globalBotPlaystyle", "Balanced"),
  setGlobalBotPlaystyle: () => {
    // Bot playstyle is 100% adaptive based on the player's real Coach weak points
  },
  matchFormat: loadLocalPref<MatchLengthFormat>("matchFormat", "long"),
  setMatchFormat: (format) => {
    const clean: MatchLengthFormat = format === "short" ? "short" : "long";
    saveLocalPref("matchFormat", clean);
    set({ matchFormat: clean });
  },
  botPlaystyles: {},
  setBotPlaystyle: () => {
    // Bot playstyle is 100% adaptive based on the player's real Coach weak points
  },
  submitBotVote: async (payload) => {
    try {
      await desktopApi.voteBotPerformance(payload);
    } catch {
      // optional when daemon offline
    }
    sendSignalingReliable({
      type: "REPORT_BOT_FEEDBACK",
      ...payload,
    });
    if (payload.verdict === "afk_broken") {
      toast.warning(
        `${payload.gamertag} (${payload.botEngine}) marked AFK/Broken in ${payload.mode.toUpperCase()} — won't spawn in this mode again!`
      );
    } else if (payload.verdict === "fair") {
      toast.success(`Rated ${payload.gamertag} as Fair / Good!`);
    } else if (payload.verdict === "too_easy") {
      toast.info(`Rated ${payload.gamertag} as Too Easy for this rank.`);
    } else {
      toast.info(`Rated ${payload.gamertag} as Too Hard for this rank.`);
    }
  },
  leaderboard: [],
  tournaments: [],
  queueState: {
    active: false,
    phase: "idle",
    searchStage: "players",
    onlineInQueue: 0,
    playlist: "ranked_2v2",
    mode: "2v2",
    elapsedSec: 0,
    countdownSec: 3,
    targetMmr: 600,
    quickMode: false,
    matchedHumanOpponent: null,
  },

  refreshCareer: async () => {
    try {
      const res = await desktopApi.getCareer();
      set({
        career: res.career,
        latestMatchReport: res.career.matchHistory[0] || get().latestMatchReport,
      });
      get().syncCareerToLeaderboard();
    } catch {
      // ignore if daemon offline
    }
  },

  syncCareerToLeaderboard: () => {
    const career = get().career;
    if (!career) return;
    const r1 = career.playlists.ranked_1v1;
    const r2 = career.playlists.ranked_2v2;
    const r3 = career.playlists.ranked_3v3;
    const totalWins = (r1?.wins || 0) + (r2?.wins || 0) + (r3?.wins || 0) + (career.playlists.tournament?.wins || 0);
    const totalLosses = (r1?.losses || 0) + (r2?.losses || 0) + (r3?.losses || 0) + (career.playlists.tournament?.losses || 0);
    const history = career.matchHistory || [];
    const goals = history.reduce((acc, m) => acc + (m.scoreboard?.goals || 0), 0);
    const assists = history.reduce((acc, m) => acc + (m.scoreboard?.assists || 0), 0);
    const saves = history.reduce((acc, m) => acc + (m.scoreboard?.saves || 0), 0);
    const shots = history.reduce((acc, m) => acc + (m.scoreboard?.shots || 0), 0);
    const recentMatches = history.slice(0, 30).map((m) => {
      const mySc = m.humanTeam === 1 ? m.orangeScore : m.blueScore;
      const oppSc = m.humanTeam === 1 ? m.blueScore : m.orangeScore;
      return {
        score: `${mySc}-${oppSc}`,
        won: m.won,
        opponent: (m.opponents || []).slice(0, 2).join(", ") || "Opponents",
        arena: m.arena || "Stadium_P",
        mode: m.mode || "2v2",
        goals: m.scoreboard?.goals || 0,
        assists: m.scoreboard?.assists || 0,
        saves: m.scoreboard?.saves || 0,
        shots: m.scoreboard?.shots || 0,
        rating:
          Math.round(
            Math.max(
              0.55,
              Math.min(
                1.95,
                (m.won ? 1.05 : 0.78) +
                  (m.scoreboard?.goals || 0) * 0.12 +
                  (m.scoreboard?.assists || 0) * 0.08 +
                  (m.scoreboard?.saves || 0) * 0.09
              )
            ) * 100
          ) / 100,
        mmrDelta: m.mmrDelta || 0,
        mmrAfter: m.mmrAfter || 600,
        ts: m.timestamp || Date.now(),
      };
    });
    const mmrHistory = [...history]
      .slice(0, 30)
      .reverse()
      .map((m) => m.mmrAfter)
      .filter((v) => Number.isFinite(v));

    const realConsistency = computeRealPlayerConsistency(history);

    sendSignalingReliable({
      type: "SYNC_CAREER_STATS",
      seasonEpoch: career.seasonEpoch ?? 2,
      mmr1v1: r1?.mmr ?? 600,
      mmr2v2: r2?.mmr ?? 600,
      mmr3v3: r3?.mmr ?? 600,
      matches1v1: r1?.matchesPlayed ?? 0,
      matches2v2: r2?.matchesPlayed ?? 0,
      matches3v3: r3?.matchesPlayed ?? 0,
      wins: totalWins,
      losses: totalLosses,
      tournamentWins: career.tournamentWins || 0,
      consistency: realConsistency ?? 0,
      goals,
      assists,
      saves,
      shots,
      recentMatches,
      mmrHistory,
      role: "Competitor",
    });
  },

  cancelMatchQueue: () => {
    if (queueInterval) {
      clearInterval(queueInterval);
      queueInterval = null;
    }
    sendSignalingReliable({ type: "QUICK_QUEUE_LEAVE" });
    if (get().squad && get().squad?.hostUserId === get().profile?.userId) {
      sendSignalingReliable({ type: "CANCEL_QUEUE" });
    }
    set((s) => ({
      queueState: {
        ...s.queueState,
        active: false,
        phase: "idle",
        searchStage: "players",
        onlineInQueue: 0,
        elapsedSec: 0,
        countdownSec: 3,
        quickMode: false,
        matchedHumanOpponent: null,
      },
    }));
  },

  startMatchQueue: (playlist, mode, quickMode = false) => {
    const s = get();
    if (s.launching || s.queueState.active) return;
    if (s.squad && s.profile?.userId && s.squad.hostUserId !== s.profile.userId) {
      toast.info("Only the Party Leader can start matchmaking.");
      return;
    }
    if (!s.safety.safeToLaunchOffline) {
      set({ eacModalOpen: true });
      return;
    }
    if (!s.provisioning?.localHostReady) {
      set({ setupModalOpen: true });
      toast.info(
        "Install the Local Botpack in Packages (~3 min once) — Kickoff Hub uses 100% custom ranked bots (zero Psyonix defaults)."
      );
      return;
    }
    const modeMaxParty = mode === "1v1" ? 1 : mode === "2v2" ? 2 : 3;
    const playingPartyCount = s.squad
      ? s.squad.members.filter((m) => m.team !== "spectator").length
      : 1;
    if (playingPartyCount > modeMaxParty) {
      toast.error(
        mode === "1v1"
          ? `1v1 requires a solo queue — switch to 2v2/3v3 or leave your ${playingPartyCount}-player party.`
          : `${mode.toUpperCase()} fits up to ${modeMaxParty} party players (you have ${playingPartyCount}). Switch mode or move extras to Spectator.`
      );
      return;
    }

    const plRec = s.career?.playlists?.[playlist];
    const targetMmr = computePlacementTargetMmr({
      currentMmr: plRec?.mmr ?? 600,
      wins: plRec?.wins ?? 0,
      losses: plRec?.losses ?? 0,
      matchesPlayed: plRec?.matchesPlayed ?? 0,
      isCasual: playlist.startsWith("casual"),
    });
    // Phase 1: Search live real players for 10s with periodic server re-scans (expanding ±250 -> ±550 -> ±1200 MMR)
    // Phase 2: If no live players are queuing in this playlist/format, seamlessly switch to MMR-matched Custom Bots!
    const humanSearchWindowSec = 10;
    const botFallbackDuration = humanSearchWindowSec + (quickMode ? 2 : 3);
    if (queueInterval) clearInterval(queueInterval);

    set({
      postMatchModalOpen: false,
      queueState: {
        active: true,
        phase: "searching",
        searchStage: "players",
        onlineInQueue: 1,
        otherFormatInQueue: 0,
        otherFormatLabel: "",
        playlist,
        mode,
        elapsedSec: 0,
        countdownSec: 3,
        targetMmr,
        quickMode,
        matchedHumanOpponent: null,
      },
    });

    // Enter live Cloudflare real-player matchmaking queue using EXACT Ranked/Casual playlist + Long/Short format!
    // CRITICAL BACKEND AUTHORITY: When connected to Cloudflare, the backend owns queue timing, MMR expansion,
    // human match packing, AND atomic bot-fallback tickets (`QUICK_MATCH_FOUND` / `QUICK_QUEUE_BOT_MATCH`)
    // so two frontends NEVER split or invent mismatched encryption keys!
    failedAutoJoinMatchKeys.clear();
    sendSignalingReliable({
      type: "QUICK_QUEUE_JOIN",
      playlist,
      mode,
      matchFormat: s.matchFormat,
      mmr: targetMmr,
      arena: s.selectedArena,
    });

    if (s.squad && s.squad.members.length > 1) {
      sendSignalingReliable({
        type: "BEGIN_QUEUE",
        playlist,
        mode,
        targetMmr,
        phase: "searching",
      });
    }

    let elapsed = 0;
    let countdown = 3;
    queueInterval = setInterval(async () => {
      const cur = get().queueState;
      if (!cur.active) {
        if (queueInterval) clearInterval(queueInterval);
        queueInterval = null;
        return;
      }
      if (cur.matchedHumanOpponent) {
        if (queueInterval) clearInterval(queueInterval);
        queueInterval = null;
        return;
      }

      const backendConnected = Boolean(signalingWs && signalingWs.readyState === WebSocket.OPEN);

      if (cur.phase === "searching") {
        elapsed += 1;
        if (backendConnected) {
          // Thin frontend: poll backend every 2s and render backend-authoritative queue state!
          // Backend decides atomically whether to emit QUICK_MATCH_FOUND or QUICK_QUEUE_BOT_MATCH.
          if (elapsed % 2 === 0) {
            sendSignalingReliable({ type: "QUICK_QUEUE_POLL" });
          }
          set((st) => ({
            queueState: st.queueState.active
              ? { ...st.queueState, elapsedSec: Math.max(st.queueState.elapsedSec, elapsed) }
              : st.queueState,
          }));
          return;
        }

        // Offline-only fallback (ONLY when Cloudflare WS is completely disconnected / no internet)
        if (elapsed >= botFallbackDuration) {
          playMatchFoundPing();
          set({ queueState: { ...cur, phase: "found", searchStage: "bots", elapsedSec: elapsed, countdownSec: 3 } });
        } else {
          set({ queueState: { ...cur, elapsedSec: elapsed } });
        }
        return;
      }

      if (cur.phase === "found") {
        if (get().queueState.matchedHumanOpponent || get().launching || activeLiveMatchId) {
          if (queueInterval) clearInterval(queueInterval);
          queueInterval = null;
          return;
        }
        countdown -= 1;
        if (countdown > 0) {
          set({ queueState: { ...cur, countdownSec: countdown } });
          return;
        }
        if (queueInterval) clearInterval(queueInterval);
        queueInterval = null;
        if (get().queueState.matchedHumanOpponent || get().launching || activeLiveMatchId) {
          return;
        }
        set({
          queueState: { ...cur, phase: "launching", countdownSec: 0 },
          launching: true,
          launchPercent: 8,
          launchStage: "verifying_no_eac",
          launchMessage: "Offline Match Ready — launching Rocket League...",
        });

        const st = get();
        try {
          const liveBotMmrs: Record<string, number> = {};
          for (const row of st.leaderboard) {
            if (!row.isBot) continue;
            liveBotMmrs[row.userId] =
              mode === "1v1" ? row.mmr1v1 : mode === "2v2" ? row.mmr2v2 : row.mmr3v3;
          }
          const resolvedArena = pickNextArena(st.selectedArena, st.recentArenas);
          saveLocalPref("recentArenas", resolvedArena.nextRecent);
          set({ recentArenas: resolvedArena.nextRecent });
          const offlineMatchId = `offline-${Date.now()}`;
          const result = await desktopApi.launchQueuedMatch({
            matchId: offlineMatchId,
            platform: st.selectedPlatform,
            playerName: st.profile?.displayName || st.displayName || "Player",
            playlist,
            mode,
            matchFormat: st.matchFormat,
            mapUpk: resolvedArena.upk,
            playerMmr: targetMmr,
            liveBotMmrs,
            botPlaystyles: st.botPlaystyles,
            globalBotPlaystyle: st.globalBotPlaystyle,
            isSquad: false,
            squadBlueHumans: 1,
            squadOrangeHumans: 0,
            hostTeam: "blue",
            allowedPeerIds: [],
            localUserId: st.profile?.userId || "",
            signalingUrl: st.signalingUrl,
            launchBakkesMod: st.useBakkesModOffline,
          });
          set({
            inOfflineMatch: true,
            launching: false,
            launchPercent: 100,
            launchStage: "in_match",
            activeMatchInfo: result,
            queueState: { ...get().queueState, active: false, phase: "idle" },
          });
          toast.success(
            `Match live vs ${(result.orangeBots || []).join(", ") || "MMR Opponents"} — Kickoff Hub moved to background!`
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Queue launch failed";
          set({
            launching: false,
            launchStage: "idle",
            launchPercent: 0,
            launchMessage: "",
            queueState: { ...get().queueState, active: false, phase: "idle" },
          });
          if (msg.includes("EAC_BLOCKED")) set({ eacModalOpen: true });
          else toast.error(msg);
        }
      }
    }, 1000);
  },

  createTournament: (opts) => {
    if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) {
      toast.error("Connect to Kickoff Hub server first.");
      return;
    }
    signalingWs.send(JSON.stringify({ type: "CREATE_TOURNAMENT", ...opts }));
    toast.success(`Created ${opts.mode.toUpperCase()} Tournament: ${opts.name}`);
  },

  registerTournament: (tournamentId) => {
    signalingWs?.send(JSON.stringify({ type: "REGISTER_TOURNAMENT", tournamentId }));
    toast.success("Signed in to tournament bracket!");
  },

  leaveTournament: (tournamentId) => {
    signalingWs?.send(JSON.stringify({ type: "LEAVE_TOURNAMENT", tournamentId }));
    toast.info("Withdrew from tournament.");
  },

  startTournament: (tournamentId) => {
    signalingWs?.send(JSON.stringify({ type: "START_TOURNAMENT", tournamentId }));
    toast.success("Tournament bracket generated — Round 1 is live!");
  },

  launchTournamentMatch: async (tournament, match) => {
    const s = get();
    const meId = s.profile?.userId || "";
    const inTeamA = Boolean(match.teamA?.memberIds.includes(meId));
    const inTeamB = Boolean(match.teamB?.memberIds.includes(meId));
    if (!inTeamA && !inTeamB) {
      toast.info("You are not a participant in this bracket match.");
      return;
    }
    if (!s.safety.safeToLaunchOffline) {
      set({ eacModalOpen: true });
      return;
    }

    const oppTeam = inTeamA ? match.teamB : match.teamA;
    const myTeamObj = inTeamA ? match.teamA : match.teamB;
    const isRealVsReal = Boolean(match.teamA && !match.teamA.isBotTeam && match.teamB && !match.teamB.isBotTeam);
    const allHumanPeers = [
      ...(match.teamA?.memberIds || []),
      ...(match.teamB?.memberIds || []),
    ].filter((id) => id !== meId);

    // Backend-Authoritative Single-Host Election & Match Ticket when connected to Cloudflare!
    // Prevents two captains/players from opening competing servers with mismatched encryption keys.
    if (signalingWs && signalingWs.readyState === WebSocket.OPEN) {
      failedAutoJoinMatchKeys.clear();
      set({
        launching: true,
        launchPercent: 12,
        launchStage: "verifying_no_eac",
        launchMessage: `Requesting Tournament Server assignment vs ${oppTeam?.name || "Opponent"}...`,
      });
      sendSignalingReliable({
        type: "LAUNCH_TOURNAMENT_MATCH",
        tournamentId: tournament.tournamentId,
        matchId: match.matchId,
        arena: s.selectedArena,
      });
      return;
    }

    const teamSize = tournament.mode === "1v1" ? 1 : tournament.mode === "2v2" ? 2 : 3;
    const targetMmr = oppTeam?.avgMmr || s.career?.playlists?.tournament?.mmr || 600;

    set({
      launching: true,
      launchPercent: 10,
      launchStage: "verifying_no_eac",
      launchMessage: `Launching Tournament Match vs ${oppTeam?.name || "Opponent"}...`,
    });

    try {
      const resolvedArena = pickNextArena(s.selectedArena, s.recentArenas);
      saveLocalPref("recentArenas", resolvedArena.nextRecent);
      set({ recentArenas: resolvedArena.nextRecent });
      const result = await desktopApi.launchQueuedMatch({
        platform: s.selectedPlatform,
        playerName: s.profile?.displayName || s.displayName || "Player",
        playlist: "tournament",
        mode: tournament.mode,
        mapUpk: resolvedArena.upk,
        playerMmr: targetMmr,
        isSquad: isRealVsReal || allHumanPeers.length > 0,
        squadBlueHumans: inTeamA ? Math.min(teamSize, myTeamObj?.memberIds.length || 1) : Math.min(teamSize, match.teamA?.memberIds.length || 0),
        squadOrangeHumans: inTeamB ? Math.min(teamSize, myTeamObj?.memberIds.length || 1) : Math.min(teamSize, match.teamB?.memberIds.length || 0),
        hostTeam: inTeamA ? "blue" : "orange",
        allowedPeerIds: allHumanPeers,
        localUserId: s.profile?.userId || "",
        signalingUrl: s.signalingUrl,
        launchBakkesMod: s.useBakkesModOffline,
        tournamentId: tournament.tournamentId,
        tournamentMatchId: match.matchId,
      });

      set({
        inOfflineMatch: true,
        launching: false,
        launchPercent: 100,
        launchStage: "in_match",
        activeMatchInfo: result,
      });

      if (allHumanPeers.length > 0 && signalingWs?.readyState === WebSocket.OPEN) {
        const teamAssignments: Record<string, TeamSlot> = {};
        for (const uid of match.teamA?.memberIds || []) teamAssignments[uid] = "blue";
        for (const uid of match.teamB?.memberIds || []) teamAssignments[uid] = "orange";
        signalingWs.send(
          JSON.stringify({
            type: "PUBLISH_TOURNAMENT_MATCH",
            tournamentId: tournament.tournamentId,
            matchId: match.matchId,
            match: { ...result, hostUserId: meId, teamAssignments },
          })
        );
      }
      toast.success(`Tournament Round ${match.round} live vs ${oppTeam?.name || "Challenger"}!`);
    } catch (err) {
      set({ launching: false, launchPercent: 0, launchStage: "idle", launchMessage: "" });
      toast.error(err instanceof Error ? err.message : "Tournament launch failed");
    }
  },

  reportTournamentResult: (tournamentId, matchId, scoreA, scoreB, winnerTeamId) => {
    signalingWs?.send(
      JSON.stringify({
        type: "REPORT_TOURNAMENT_RESULT",
        tournamentId,
        matchId,
        scoreA,
        scoreB,
        winnerTeamId,
      })
    );
  },

  exitApplication: async () => {
    const nativeBridge = (window as unknown as { kickoffNative?: { exitApp?: () => Promise<void> } }).kickoffNative;
    if (nativeBridge?.exitApp) {
      try {
        await nativeBridge.exitApp();
        return;
      } catch {
        // fallback to HTTP shutdown
      }
    }
    try {
      await desktopApi.shutdownApp();
    } catch {
      // daemon already exiting
    }
    try {
      window.close();
    } catch {
      // ignore
    }
  },

  bootstrap: async () => {
    await get().refreshStatus();
    get().refreshCareer();
    await get().refreshDetectedAccounts();
    get().refreshCloudServers();
    get().refreshRlLobbies();
    get().connectSignaling();

    if (!sseSource && typeof EventSource !== "undefined") {
      try {
        sseSource = new EventSource(`${getDaemonBaseUrl()}/api/events`);
        sseSource.addEventListener("provision-progress", (e) => {
          const evt = JSON.parse((e as MessageEvent).data) as ProvisionProgressEvent;
          set((s) => ({
            provisionProgress: { ...s.provisionProgress, [evt.componentId]: evt },
          }));
        });
        sseSource.addEventListener("launch-stage", (e) => {
          const data = JSON.parse((e as MessageEvent).data) as {
            stage: string;
            message: string;
            percent?: number;
          };
          const isMatch = data.stage === "in_match";
          const isIdle = data.stage === "idle";
          const nextPercent =
            typeof data.percent === "number"
              ? Math.max(0, Math.min(100, Math.round(data.percent)))
              : isMatch
                ? 100
                : isIdle
                  ? 0
                  : get().launchPercent;
          set({
            launchStage: data.stage,
            launchMessage: data.message,
            launchPercent: nextPercent,
            inOfflineMatch: isMatch,
            launching: !isIdle && !isMatch,
          });
          // Sync live per-member load percentage across the entire private squad!
          if (!isIdle && get().squad && signalingWs && signalingWs.readyState === WebSocket.OPEN) {
            signalingWs.send(
              JSON.stringify({
                type: "PLAYER_LOAD_STATUS",
                progress: nextPercent,
                loaded: isMatch,
                stage: data.stage,
              })
            );
          }
          if (isMatch && get().autoLowPowerInMatch) {
            get().setLowPowerMode(true);
          } else if (isIdle && get().autoLowPowerInMatch) {
            get().setLowPowerMode(false);
          }
        });
        sseSource.addEventListener("tunnel-relay-out", (e) => {
          const data = JSON.parse((e as MessageEvent).data) as {
            targetUserId: string;
            payloadB64: string;
          };
          if (data.targetUserId && data.payloadB64 && signalingWs && signalingWs.readyState === WebSocket.OPEN) {
            signalingWs.send(
              JSON.stringify({
                type: "RELAY_PACKET",
                targetUserId: data.targetUserId,
                payloadB64: data.payloadB64,
              })
            );
          }
        });
        sseSource.addEventListener("tunnel-client-ready", (e) => {
          const data = JSON.parse((e as MessageEvent).data) as {
            hostUserId: string;
            endpoint?: string | null;
            lanEndpoint?: string | null;
          };
          if (data.hostUserId && (data.endpoint || data.lanEndpoint)) {
            sendSignalingReliable({
              type: "P2P_SIGNAL",
              targetUserId: data.hostUserId,
              signal: {
                kind: "client_udp",
                endpoint: data.endpoint || "",
                lanEndpoint: data.lanEndpoint || "",
              },
            });
          }
        });
        sseSource.addEventListener("host-rl-password-detected", (e) => {
          try {
            const data = JSON.parse((e as MessageEvent).data) as {
              password?: string;
              peerIds?: string[];
            };
            const peerIds = Array.isArray(data.peerIds) ? data.peerIds : [];
            for (const pid of peerIds) {
              if (!pid) continue;
              sendSignalingReliable({
                type: "P2P_SIGNAL",
                targetUserId: pid,
                signal: {
                  kind: "rl_expected_password",
                  password: String(data.password ?? ""),
                },
              });
            }
          } catch {}
        });
        sseSource.addEventListener("live-match-presence", (e) => {
          try {
            const ev = JSON.parse((e as MessageEvent).data) as Record<string, unknown>;
            if (signalingWs && signalingWs.readyState === WebSocket.OPEN) {
              signalingWs.send(
                JSON.stringify({
                  type: "LIVE_MATCH_PRESENCE",
                  ...ev,
                  hostUserId: get().activeMatchInfo?.hostUserId || get().squad?.hostUserId || get().profile?.userId || "",
                })
              );
            }
          } catch {}
        });
        sseSource.addEventListener("mercy-warning", (e) => {
          const ev = JSON.parse((e as MessageEvent).data) as {
            blueScore: number;
            orangeScore: number;
            message: string;
          };
          toast.warning(ev.message, { duration: 8000 });
        });
        sseSource.addEventListener("match-aborted", (e) => {
          const ev = JSON.parse((e as MessageEvent).data) as { reason?: string };
          const abortedId = activeLiveMatchId;
          activeLiveMatchId = null;
          set({
            inOfflineMatch: false,
            launching: false,
            launchStage: "idle",
            launchPercent: 0,
            launchMessage: "",
            activeMatchInfo: null,
            queueState: { ...get().queueState, active: false, phase: "idle", matchedHumanOpponent: null },
          });
          if (abortedId || get().squad) {
            sendSignalingReliable({
              type: "MATCH_ABORT",
              matchId: abortedId || undefined,
              reason: ev.reason || "Match cancelled before all players joined (0 MMR lost).",
            });
          }
          toast.error(ev.reason || "Match cancelled before all players joined (0 MMR lost).", { duration: 7000 });
        });
        sseSource.addEventListener("match-voided", (e) => {
          activeLiveMatchId = null;
          const ev = JSON.parse((e as MessageEvent).data) as {
            reason: string;
            blueScore: number;
            orangeScore: number;
          };
          set({
            inOfflineMatch: false,
            launching: false,
            launchStage: "idle",
            launchPercent: 0,
            launchMessage: "",
            activeMatchInfo: null,
          });
          toast.info(ev.reason || "Match voided (0–0 / no opponent spawned) — 0 MMR lost.", { duration: 6000 });
        });
        sseSource.addEventListener("match-completed", (e) => {
          const completedLiveMatchId = activeLiveMatchId;
          activeLiveMatchId = null;
          const data = JSON.parse((e as MessageEvent).data) as {
            summary: MatchTelemetrySummary;
            career: CareerProfile;
          };
          const deltaInfo = describeRankDivisionDelta(data.summary.mmrBefore, data.summary.mmrAfter);
          if (deltaInfo.kind === "rank_up" || deltaInfo.kind === "div_up") {
            playDivisionChangeChime(true);
          } else if (deltaInfo.kind === "rank_down" || deltaInfo.kind === "div_down") {
            playDivisionChangeChime(false);
          }
          set({
            career: data.career,
            latestMatchReport: data.summary,
            postMatchModalOpen: true,
            inOfflineMatch: false,
            launching: false,
            launchStage: "idle",
            launchPercent: 0,
          });
          get().syncCareerToLeaderboard();
          sendSignalingReliable({ type: "SYNC_CLOUD_CAREER", career: data.career });
          if (data.summary.botMmrUpdates && data.summary.botMmrUpdates.length > 0) {
            sendSignalingReliable({
              type: "REPORT_BOT_MATCH_RESULTS",
              matchId: completedLiveMatchId || get().activeMatchInfo?.matchId || undefined,
              updates: data.summary.botMmrUpdates,
            });
          }
          // Broadcast exact match result to all PvP / squad participants (Blue teammates + Orange opponents)
          // so every real player's MMR, Stats Cards & Post-Match Modal update with their own team!
          const curSq = get().squad;
          const isSquadHost = Boolean(curSq && curSq.hostUserId === get().profile?.userId && curSq.members.length > 1);
          if (completedLiveMatchId || isSquadHost) {
            const teamAssignments = get().activeMatchInfo?.teamAssignments || {};
            sendSignalingReliable({
              type: "SQUAD_MATCH_COMPLETED",
              matchId: completedLiveMatchId || undefined,
              result: {
                playlist: data.summary.playlist,
                mode: data.summary.mode,
                matchFormat: data.summary.matchFormat || get().matchFormat,
                arena: data.summary.arena,
                blueScore: data.summary.blueScore,
                orangeScore: data.summary.orangeScore,
                isOvertime: data.summary.isOvertime,
                endReason: data.summary.endReason || "normal",
                opponentAvgMmr: data.summary.opponentAvgMmr,
                opponents: data.summary.opponents,
                teammates: data.summary.teammates,
                durationSeconds: data.summary.durationSeconds,
                teamAssignments,
              },
            });
          }
          if (data.summary.tournamentId && data.summary.tournamentMatchId) {
            const trn = get().tournaments.find((t) => t.tournamentId === data.summary.tournamentId);
            const tm = trn?.matches.find((m) => m.matchId === data.summary.tournamentMatchId);
            if (trn && tm && tm.teamA && tm.teamB) {
              const sA = data.summary.blueScore;
              const sB = data.summary.orangeScore;
              const winId = sB > sA ? tm.teamB.teamId : tm.teamA.teamId;
              get().reportTournamentResult(trn.tournamentId, tm.matchId, sA, sB, winId);
            }
          }
          const reasonTag =
            data.summary.endReason === "mercy_rule"
              ? " [21-GOAL MERCY]"
              : data.summary.isOvertime
                ? " [OT]"
                : "";
          toast.success(
            `${data.summary.won ? "VICTORY" : "DEFEAT"}${reasonTag} (${data.summary.blueScore}–${data.summary.orangeScore}) · ${
              data.summary.mmrDelta >= 0 ? "+" : ""
            }${data.summary.mmrDelta} MMR · ${data.summary.scoreboard.saves} Saves · ${data.summary.scoreboard.shots} Shots`
          );
        });
      } catch {
        // SSE optional in static preview
      }
    }
  },

  refreshStatus: async () => {
    try {
      const st: DaemonStatusResponse = await desktopApi.getStatus();
      const hasSavedPlatform = Boolean(loadLocalPref<string>("selectedPlatform", ""));
      const currentExe = get().selectedExePath;
      const firstInstall = st.installs[0];
      const resolvedExe = currentExe || firstInstall?.exePath || "";
      const hasSteamInstall = st.installs.some((i) => i.platform === "steam");
      const hasEpicInstall = st.installs.some((i) => i.platform === "epic");
      const detectedPlatform: LauncherPlatform =
        firstInstall?.platform === "epic" ? "epic" : "steam";
      let resolvedPlatform: LauncherPlatform = hasSavedPlatform
        ? get().selectedPlatform
        : detectedPlatform;
      // Auto-correct if saved platform isn't installed on this PC (e.g. "steam" saved on an Epic-only PC!)
      if (resolvedPlatform === "steam" && !hasSteamInstall && hasEpicInstall) {
        resolvedPlatform = "epic";
        saveLocalPref("selectedPlatform", "epic");
      } else if (resolvedPlatform === "epic" && !hasEpicInstall && hasSteamInstall) {
        resolvedPlatform = "steam";
        saveLocalPref("selectedPlatform", "steam");
      }

      set({
        daemonConnected: true,
        installs: st.installs,
        selectedExePath: resolvedExe,
        selectedPlatform: resolvedPlatform,
        safety: st.safety,
        provisioning: st.provisioning,
        hardware: st.hardware,
        rlbotServerRunning: st.rlbotServerRunning,
      });

      if (st.safety.offlineRlbotRunning && get().autoLowPowerInMatch) {
        get().setLowPowerMode(true);
      }

      if (st.safety.safeToLaunchOffline && get().eacModalOpen) {
        set({ eacModalOpen: false });
      }

      if (st.localBotCount > 0) {
        const botsRes = await desktopApi.getLocalBots();
        set({ localBots: botsRes.bots });
      }
      if (Object.keys(get().latestVersions).length === 0) {
        get().checkLatestPackages().catch(() => {});
      }
    } catch {
      set({ daemonConnected: false });
    }
  },

  refreshCloudServers: async () => {
    set({ loadingCloud: true });
    try {
      const { servers } = await desktopApi.getRocketHostServers();
      const best = servers.find((s) => s.online) || servers[0];
      set({
        rocketHostServers: servers,
        selectedRocketHostServer: best?.address || "",
      });
      if (best?.address) {
        const { bots } = await desktopApi.getRocketHostBots(best.address);
        set({ rocketHostBots: bots });
      }
    } catch {
      // Cloud optional if offline
    } finally {
      set({ loadingCloud: false });
    }
  },

  installDep: async (id) => {
    try {
      const res = await desktopApi.installComponent(id);
      set({ provisioning: res.provisioning });
      toast.success("Installed & SHA-256 verified.");
      await get().refreshStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Installation failed");
    }
  },

  closeOnlineRl: async () => {
    try {
      const res = await desktopApi.closeOnlineRocketLeague();
      set({ safety: res.safety, eacModalOpen: !res.safety.safeToLaunchOffline });
      if (res.safety.safeToLaunchOffline) {
        toast.success("Online EAC Rocket League closed. Safe for offline RLBot launch.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to close online Rocket League");
    }
  },

  connectSignaling: (urlOverride) => {
    const url = urlOverride || get().signalingUrl;
    if (signalingReconnectTimer) {
      clearTimeout(signalingReconnectTimer);
      signalingReconnectTimer = null;
    }
    if (signalingWs) {
      try {
        signalingWs.close();
      } catch {
        // ignore
      }
    }

    try {
      const ws = new WebSocket(url);
      signalingWs = ws;

      ws.addEventListener("open", () => {
        signalingReconnectAttempt = 0;
        set({ signalingConnected: true });
        if (signalingPingTimer) clearInterval(signalingPingTimer);
        signalingPingTimer = setInterval(() => {
          if (signalingWs === ws && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: "PING" }));
            } catch {}
          }
        }, 15_000);
        const linked = get().linkedAccount;
        const primaryDetected = get().detectedAccounts[0];
        ws.send(
          JSON.stringify({
            type: "AUTH",
            userId: getOrCreateUserId(),
            displayName: get().displayName,
            platform: linked?.platform || primaryDetected?.platform || "",
            platformId: linked?.platformId || primaryDetected?.platformId || "",
            platformHandle: linked?.platformHandle || primaryDetected?.platformHandle || "",
            seasonEpoch: get().career?.seasonEpoch ?? 2,
          })
        );
      });

      ws.addEventListener("message", async (ev) => {
        const msg = JSON.parse(String(ev.data)) as Record<string, any>;
        switch (msg.type) {
          case "AUTH_OK": {
            if (msg.latestAppVersion) {
              const nativeBridge = (
                window as unknown as {
                  kickoffNative?: {
                    getAppVersion?: () => Promise<string>;
                    checkForUpdates?: (autoInstall?: boolean) => Promise<{ updateAvailable?: boolean }>;
                  };
                }
              ).kickoffNative;
              if (nativeBridge?.getAppVersion && nativeBridge?.checkForUpdates) {
                nativeBridge
                  .getAppVersion()
                  .then((localVer) => {
                    if (localVer && localVer !== String(msg.latestAppVersion)) {
                      nativeBridge.checkForUpdates?.(true).catch(() => {});
                    }
                  })
                  .catch(() => {});
              }
            }
            if (msg.profile?.userId) {
              saveLocalPref("userId", msg.profile.userId);
            }
            if (msg.profile?.platform && msg.profile?.platformId && msg.profile?.platformHandle) {
              const nextLinked = {
                platform: msg.profile.platform as AccountPlatform,
                platformId: String(msg.profile.platformId),
                platformHandle: String(msg.profile.platformHandle),
              };
              saveLocalPref("linkedAccount", nextLinked);
              set({ linkedAccount: nextLinked });
            }
            set({
              profile: msg.profile,
              friends: msg.friends || [],
              incomingFriendRequests: msg.friendRequests?.incoming || [],
              outgoingFriendRequests: msg.friendRequests?.outgoing || [],
              squad: msg.squad || null,
              leaderboard: Array.isArray(msg.leaderboard) ? msg.leaderboard : get().leaderboard,
              tournaments: Array.isArray(msg.tournaments) ? msg.tournaments : get().tournaments,
              ...(msg.serverPool
                ? {
                    serverPool: {
                      totalPrivateServers: Number(msg.serverPool.totalPrivateServers || 1),
                      standbyPrivateServers: Number(msg.serverPool.standbyPrivateServers || 1),
                      livePrivateMatches: Number(msg.serverPool.livePrivateMatches || 0),
                      myServerId: msg.serverPool.myServer?.serverId || null,
                      myServerStatus: msg.serverPool.myServer?.status || "standby",
                    },
                  }
                : {}),
            });
            // If cloudCareer exists from verified cross-device account, restore it cleanly
            if (msg.cloudCareer && typeof msg.cloudCareer === "object" && Number(msg.cloudCareer.seasonEpoch ?? 0) >= 2) {
              try {
                const res = await desktopApi.replaceCareer(msg.cloudCareer as CareerProfile);
                set({ career: res.career });
              } catch {}
            }
            // Flush any queued squad/match signals that happened during reconnect!
            if (pendingSignalingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
              const queued = [...pendingSignalingQueue];
              pendingSignalingQueue = [];
              for (const item of queued) {
                try {
                  ws.send(JSON.stringify(item));
                } catch {}
              }
            }
            get().syncCareerToLeaderboard();
            // Auto-join recovery: if our Party Leader already launched an active match while we reconnected
            const authSquad: SquadState | null = msg.squad || null;
            if (
              authSquad &&
              authSquad.status === "in_match" &&
              authSquad.activeMatch &&
              authSquad.hostUserId !== msg.profile?.userId
            ) {
              get().joinLeaderActiveMatch(authSquad.activeMatch).catch(() => {});
            }
            break;
          }
          case "ACCOUNT_VERIFIED": {
            const prof = msg.profile;
            if (prof?.userId) saveLocalPref("userId", prof.userId);
            if (prof?.displayName) saveLocalPref("displayName", prof.displayName);
            const nextLinked =
              prof?.platform && prof?.platformId && prof?.platformHandle
                ? {
                    platform: prof.platform as AccountPlatform,
                    platformId: String(prof.platformId),
                    platformHandle: String(prof.platformHandle),
                  }
                : get().linkedAccount;
            if (nextLinked) saveLocalPref("linkedAccount", nextLinked);
            set({
              profile: prof,
              displayName: prof?.displayName || get().displayName,
              linkedAccount: nextLinked,
              friends: msg.friends || get().friends,
              squad: msg.squad ?? get().squad,
              leaderboard: Array.isArray(msg.leaderboard) ? msg.leaderboard : get().leaderboard,
              tournaments: Array.isArray(msg.tournaments) ? msg.tournaments : get().tournaments,
              accountAuthPending: false,
              accountAuthError: "",
              accountModalOpen: false,
            });
            if (msg.cloudCareer && typeof msg.cloudCareer === "object" && Number(msg.cloudCareer.seasonEpoch ?? 0) >= 2) {
              try {
                const res = await desktopApi.replaceCareer(msg.cloudCareer as CareerProfile);
                set({ career: res.career });
              } catch {}
            }
            // Immediately sync verified Steam/Epic user to global leaderboard on Match #0!
            get().syncCareerToLeaderboard();
            toast.success(
              msg.mode === "signed_in"
                ? `Signed in to verified ${String(prof?.platform || "").toUpperCase()} account (${prof?.platformHandle || prof?.displayName})!`
                : `Verified ${String(prof?.platform || "").toUpperCase()} account linked (${prof?.platformHandle || prof?.displayName})!`
            );
            break;
          }
          case "ACCOUNT_ERROR": {
            const errMsg = String(msg.message || "Verification failed");
            set({ accountAuthPending: false, accountAuthError: errMsg });
            toast.error(errMsg);
            break;
          }
          case "SERVER_POOL_SYNC": {
            set({
              serverPool: {
                totalPrivateServers: Number(msg.totalPrivateServers || 0),
                standbyPrivateServers: Number(msg.standbyPrivateServers || 0),
                livePrivateMatches: Number(msg.livePrivateMatches || 0),
                myServerId: msg.myServer?.serverId || null,
                myServerStatus: msg.myServer?.status || "standby",
              },
            });
            break;
          }
          case "QUICK_QUEUE_STATUS": {
            set((s) => ({
              queueState: s.queueState.active
                ? {
                    ...s.queueState,
                    elapsedSec:
                      typeof msg.elapsedSec === "number"
                        ? Math.max(s.queueState.elapsedSec, msg.elapsedSec)
                        : s.queueState.elapsedSec,
                    onlineInQueue: Number(msg.onlineInQueue ?? s.queueState.onlineInQueue),
                    otherFormatInQueue: Number(msg.otherFormatInQueue ?? 0),
                    otherFormatLabel: String(msg.otherFormatLabel || ""),
                  }
                : s.queueState,
            }));
            break;
          }
          case "QUICK_QUEUE_BOT_MATCH": {
            if (queueInterval) {
              clearInterval(queueInterval);
              queueInterval = null;
            }
            if (get().launching || activeLiveMatchId) break;
            const matchId = String(msg.matchId || "");
            const sessionKeyB64 = String(msg.sessionKeyB64 || "");
            activeLiveMatchId = matchId || null;
            const bMode = (msg.mode || "2v2") as "1v1" | "2v2" | "3v3";
            const bPlaylist = (msg.playlist || `ranked_${bMode}`) as PlaylistId;
            const bFormat: MatchLengthFormat = msg.matchFormat === "short" ? "short" : "long";
            const targetMmr = Number(msg.targetMmr ?? get().queueState.targetMmr ?? 600);
            const isSquad = Boolean(msg.isSquad);
            const allowedPeerIds = Array.isArray(msg.allowedPeerIds) ? (msg.allowedPeerIds as string[]) : [];
            const squadBlueHumans = Number(msg.squadBlueHumans ?? 1);
            const backendArena = String(msg.arena || "Stadium_P");

            playMatchFoundPing();
            set((s) => ({
              queueState: { ...s.queueState, active: true, phase: "launching", searchStage: "bots", countdownSec: 0 },
              launching: true,
              launchPercent: 10,
              launchStage: "verifying_no_eac",
              launchMessage: "Match ready — opening Private Ranked Arena...",
            }));

            const st = get();
            const liveBotMmrs: Record<string, number> =
              msg.liveBotMmrs && typeof msg.liveBotMmrs === "object"
                ? (msg.liveBotMmrs as Record<string, number>)
                : {};
            if (Object.keys(liveBotMmrs).length === 0) {
              for (const row of st.leaderboard) {
                if (!row.isBot) continue;
                liveBotMmrs[row.userId] =
                  bMode === "1v1" ? row.mmr1v1 : bMode === "2v2" ? row.mmr2v2 : row.mmr3v3;
              }
            }

            desktopApi
              .launchQueuedMatch({
                matchId,
                sessionKeyB64,
                platform: st.selectedPlatform,
                playerName: st.profile?.displayName || st.displayName || "Player",
                playlist: bPlaylist,
                mode: bMode,
                matchFormat: bFormat,
                mapUpk: backendArena,
                playerMmr: targetMmr,
                liveBotMmrs,
                botPlaystyles: st.botPlaystyles,
                globalBotPlaystyle: st.globalBotPlaystyle,
                isSquad,
                squadBlueHumans,
                squadOrangeHumans: 0,
                hostTeam: "blue",
                allowedPeerIds,
                localUserId: st.profile?.userId || "",
                signalingUrl: st.signalingUrl,
                launchBakkesMod: st.useBakkesModOffline,
              })
              .then((result) => {
                set({
                  inOfflineMatch: !result.waitingForPlayers,
                  launching: Boolean(result.waitingForPlayers),
                  launchPercent: result.waitingForPlayers ? 88 : 100,
                  launchStage: result.waitingForPlayers ? "waiting_players" : "in_match",
                  activeMatchInfo: { ...result, matchId, sessionKeyB64 },
                  queueState: { ...get().queueState, active: false, phase: "idle" },
                });
                if (isSquad) {
                  const teamAssignments: Record<string, TeamSlot> =
                    msg.teamAssignments && typeof msg.teamAssignments === "object"
                      ? (msg.teamAssignments as Record<string, TeamSlot>)
                      : {};
                  sendSignalingReliable({
                    type: "PUBLISH_HOST_MATCH",
                    match: {
                      ...result,
                      matchId,
                      sessionKeyB64,
                      hostUserId: st.profile?.userId || "",
                      teamAssignments,
                    },
                  });
                }
                toast.success(
                  `Match live vs ${(result.orangeBots || []).join(", ") || "MMR Opponents"} — Kickoff Hub moved to background!`
                );
              })
              .catch((err) => {
                activeLiveMatchId = null;
                const em = err instanceof Error ? err.message : "Queue launch failed";
                if (isSquad) {
                  sendSignalingReliable({
                    type: "MATCH_ABORT",
                    matchId,
                    reason: `Host could not open server (${em}) — match cancelled (0 MMR lost).`,
                  });
                }
                set({
                  launching: false,
                  launchStage: "idle",
                  launchPercent: 0,
                  launchMessage: "",
                  queueState: { ...get().queueState, active: false, phase: "idle" },
                });
                if (em.includes("EAC_BLOCKED")) set({ eacModalOpen: true });
                else toast.error(em);
              });
            break;
          }
          case "SQUAD_MATCH_TICKET": {
            const reqId = String(msg.requestId || "");
            const resolver = pendingSquadTicketResolvers.get(reqId);
            if (resolver && msg.matchId && msg.sessionKeyB64) {
              resolver({
                matchId: String(msg.matchId),
                sessionKeyB64: String(msg.sessionKeyB64),
              });
            }
            break;
          }
          case "TOURNAMENT_MATCH_ASSIGNED": {
            const assignedMatchId = String(msg.matchId || "");
            const sessionKeyB64 = String(msg.sessionKeyB64 || "");
            activeLiveMatchId = assignedMatchId || null;
            if (msg.role !== "host") {
              set({
                launching: true,
                launchStage: "waiting_players",
                launchPercent: 36,
                launchMessage: "Match Host is opening the Private Tournament Server — auto-joining shortly...",
              });
              toast.info("Match Host is starting the Tournament Server — you will join automatically!");
              break;
            }
            const st = get();
            const liveBotMmrs: Record<string, number> =
              msg.liveBotMmrs && typeof msg.liveBotMmrs === "object"
                ? (msg.liveBotMmrs as Record<string, number>)
                : {};
            const peerIds = Array.isArray(msg.allowedPeerIds) ? (msg.allowedPeerIds as string[]) : [];
            set({
              launching: true,
              launchPercent: 20,
              launchStage: "opening_tunnel",
              launchMessage: `Hosting Tournament Match vs ${String(msg.opponentName || "Challenger")}...`,
            });
            desktopApi
              .launchQueuedMatch({
                matchId: assignedMatchId,
                sessionKeyB64,
                platform: st.selectedPlatform,
                playerName: st.profile?.displayName || st.displayName || "Player",
                playlist: "tournament",
                mode: String(msg.mode || "2v2"),
                mapUpk: String(msg.arena || "Stadium_P"),
                playerMmr: Number(msg.targetMmr || 600),
                liveBotMmrs,
                isSquad: peerIds.length > 0,
                squadBlueHumans: Number(msg.squadBlueHumans ?? 1),
                squadOrangeHumans: Number(msg.squadOrangeHumans ?? 0),
                hostTeam: String(msg.hostTeam || "blue"),
                allowedPeerIds: peerIds,
                localUserId: st.profile?.userId || "",
                signalingUrl: st.signalingUrl,
                launchBakkesMod: st.useBakkesModOffline,
                tournamentId: String(msg.tournamentId || ""),
                tournamentMatchId: String(msg.tournamentMatchId || ""),
              })
              .then((result) => {
                set({
                  inOfflineMatch: !result.waitingForPlayers,
                  launching: Boolean(result.waitingForPlayers),
                  launchPercent: result.waitingForPlayers ? 88 : 100,
                  launchStage: result.waitingForPlayers ? "waiting_players" : "in_match",
                  activeMatchInfo: {
                    ...result,
                    matchId: assignedMatchId,
                    quickMatchId: peerIds.length > 0 ? assignedMatchId : undefined,
                    sessionKeyB64,
                    teamAssignments: msg.teamAssignments || {},
                  },
                });
                if (peerIds.length > 0) {
                  sendSignalingReliable({
                    type: "PUBLISH_TOURNAMENT_MATCH",
                    tournamentId: msg.tournamentId,
                    matchId: msg.tournamentMatchId,
                    match: {
                      ...result,
                      matchId: assignedMatchId,
                      sessionKeyB64,
                      hostUserId: st.profile?.userId || "",
                      teamAssignments: msg.teamAssignments || {},
                    },
                  });
                }
                toast.success(
                  `Tournament Round ${Number(msg.round || 1)} live vs ${String(msg.opponentName || "Challenger")}!`
                );
              })
              .catch((err) => {
                activeLiveMatchId = null;
                const em = err instanceof Error ? err.message : "Tournament launch failed";
                if (peerIds.length > 0) {
                  sendSignalingReliable({
                    type: "MATCH_ABORT",
                    matchId: assignedMatchId,
                    reason: `Host could not open Tournament server (${em}) — match cancelled.`,
                  });
                }
                set({ launching: false, launchPercent: 0, launchStage: "idle", launchMessage: "" });
                if (em.includes("EAC_BLOCKED")) set({ eacModalOpen: true });
                else toast.error(em);
              });
            break;
          }
          case "QUICK_MATCH_FOUND": {
            if (queueInterval) {
              clearInterval(queueInterval);
              queueInterval = null;
            }
            const opp = msg.opponent || {};
            const matchId = String(msg.matchId || "");
            activeLiveMatchId = matchId || null;
            const role = msg.role === "host" ? "host" : "client";
            const qMode = (msg.mode || "2v2") as "1v1" | "2v2" | "3v3";
            const rawPlaylist = String(msg.playlist || `ranked_${qMode}`);
            const qPlaylist = (
              rawPlaylist.startsWith("quick_") ? rawPlaylist.replace("quick_", "ranked_") : rawPlaylist
            ) as PlaylistId;
            const isCoopMatch = Boolean(msg.isCoopSameTeam || opp.isTeammateMatch);
            set((s) => ({
              queueState: {
                ...s.queueState,
                active: true,
                phase: "launching",
                searchStage: "players",
                mode: qMode,
                playlist: qPlaylist,
                matchedHumanOpponent: {
                  displayName: String(opp.displayName || "Player"),
                  platform: opp.platform,
                  platformHandle: opp.platformHandle,
                  mmr: Number(opp.mmr ?? 600),
                  role,
                  matchId,
                },
              },
              launching: true,
              launchPercent: 12,
              launchStage: "verifying_no_eac",
              launchMessage: isCoopMatch
                ? role === "host"
                  ? `LIVE TEAMMATE FOUND: ${opp.displayName} — hosting Co-op Private Server...`
                  : `LIVE TEAMMATE FOUND: ${opp.displayName} — merging into Private Server...`
                : role === "host"
                  ? `LIVE PLAYER FOUND: ${opp.displayName} — hosting Private Server...`
                  : `LIVE PLAYER FOUND: ${opp.displayName} — merging into Private Server...`,
            }));
            toast.success(
              isCoopMatch
                ? `Teammate Matched: ${opp.displayName} — playing on the SAME team!`
                : `Live Match Found: ${opp.displayName}!`
            );
            playMatchFoundPing();

            if (role === "host") {
              const st = get();
              const backendSessionKeyB64 = String(msg.sessionKeyB64 || "");
              const resolvedUpk =
                msg.arena && String(msg.arena) !== "RANDOM_ALL"
                  ? String(msg.arena)
                  : pickNextArena(st.selectedArena, st.recentArenas).upk;
              const peerUserIds = Array.isArray(msg.peerUserIds) ? (msg.peerUserIds as string[]) : [];
              const liveBotMmrs: Record<string, number> =
                msg.liveBotMmrs && typeof msg.liveBotMmrs === "object"
                  ? (msg.liveBotMmrs as Record<string, number>)
                  : {};
              try {
                const hostUserId = st.profile?.userId || "";
                const qFormat = msg.matchFormat === "short" ? "short" : msg.matchFormat === "long" ? "long" : st.matchFormat;
                const result = await desktopApi.launchQueuedMatch({
                  matchId,
                  sessionKeyB64: backendSessionKeyB64,
                  platform: st.selectedPlatform,
                  playerName: st.profile?.displayName || st.displayName || "Player",
                  playlist: qPlaylist,
                  mode: qMode,
                  matchFormat: qFormat,
                  mapUpk: resolvedUpk,
                  playerMmr: Number(opp.mmr ?? st.queueState.targetMmr ?? 600),
                  liveBotMmrs,
                  botPlaystyles: st.botPlaystyles,
                  globalBotPlaystyle: st.globalBotPlaystyle,
                  isSquad: true,
                  squadBlueHumans: Number(msg.blueHumanCount ?? 1),
                  squadOrangeHumans: Number(msg.orangeHumanCount ?? 1),
                  hostTeam: "blue",
                  allowedPeerIds: peerUserIds,
                  localUserId: hostUserId,
                  signalingUrl: st.signalingUrl,
                  launchBakkesMod: st.useBakkesModOffline,
                });
                set({
                  inOfflineMatch: !result.waitingForPlayers,
                  launching: Boolean(result.waitingForPlayers),
                  launchPercent: result.waitingForPlayers ? 88 : 100,
                  launchStage: result.waitingForPlayers ? "waiting_players" : "in_match",
                  launchMessage: result.waitingForPlayers
                    ? "Private Server live — waiting for all players to connect before starting..."
                    : "Match LIVE!",
                  activeMatchInfo: {
                    ...result,
                    matchId,
                    quickMatchId: matchId,
                    sessionKeyB64: backendSessionKeyB64 || result.sessionKeyB64,
                  },
                  queueState: { ...get().queueState, active: false, phase: "idle", matchedHumanOpponent: null },
                });
                // CRITICAL: Preserve exact server-authoritative Blue/Orange teamAssignments so party teammates
                // and matched solo teammates ALWAYS spawn on BLUE with the Host and opponents on ORANGE!
                const teamAssignments: Record<string, TeamSlot> = {};
                if (msg.teamAssignments && typeof msg.teamAssignments === "object") {
                  for (const [uid, tm] of Object.entries(msg.teamAssignments as Record<string, string>)) {
                    teamAssignments[uid] = tm === "blue" ? "blue" : tm === "spectator" ? "spectator" : "orange";
                  }
                } else {
                  if (hostUserId) teamAssignments[hostUserId] = "blue";
                  for (const uid of Array.isArray(msg.blueUserIds) ? (msg.blueUserIds as string[]) : []) {
                    teamAssignments[uid] = "blue";
                  }
                  for (const uid of Array.isArray(msg.orangeUserIds) ? (msg.orangeUserIds as string[]) : []) {
                    teamAssignments[uid] = "orange";
                  }
                  for (const pid of peerUserIds) {
                    if (!teamAssignments[pid]) teamAssignments[pid] = "orange";
                  }
                }
                sendSignalingReliable({
                  type: "PUBLISH_QUICK_MATCH",
                  matchId,
                  match: {
                    ...result,
                    matchId,
                    sessionKeyB64: backendSessionKeyB64 || result.sessionKeyB64,
                    hostUserId,
                    teamAssignments,
                    matchFormat: qFormat,
                  },
                });
              } catch (err) {
                const em = err instanceof Error ? err.message : "Failed to host live player match";
                activeLiveMatchId = null;
                sendSignalingReliable({
                  type: "MATCH_ABORT",
                  matchId,
                  reason: `Host could not open server (${em}) — match cancelled (0 MMR lost).`,
                });
                set({
                  launching: false,
                  launchStage: "idle",
                  launchPercent: 0,
                  launchMessage: "",
                  queueState: { ...get().queueState, active: false, phase: "idle", matchedHumanOpponent: null },
                });
                toast.error(em);
              }
            }
            break;
          }
          case "QUICK_MATCH_READY": {
            if (msg.matchId) activeLiveMatchId = String(msg.matchId);
            set((s) => ({
              queueState: { ...s.queueState, active: false, phase: "idle", matchedHumanOpponent: null },
            }));
            if (msg.match) {
              get().joinLeaderActiveMatch(msg.match).catch(() => {});
            }
            break;
          }
          case "MATCH_JOIN_PROGRESS": {
            const joined = Number(msg.joinedCount || 1);
            const expected = Number(msg.expectedCount || 2);
            set({
              launchMessage: msg.allJoined
                ? `All ${expected}/${expected} players connected — starting match!`
                : `Waiting for all players to join (${joined}/${expected} connected)...`,
            });
            break;
          }
          case "MATCH_ALL_PLAYERS_READY": {
            // Every human player is physically connected to Host's server — release barrier & teams together!
            desktopApi.releaseMatchBarrier().catch(() => {});
            desktopApi.applyClientReadyTeam().catch(() => {});
            set({
              inOfflineMatch: true,
              launching: false,
              launchPercent: 100,
              launchStage: "in_match",
              launchMessage: "All players joined — Match LIVE!",
            });
            toast.success("All players connected — Match LIVE!");
            break;
          }
          case "MATCH_ABORTED": {
            const reason = String(msg.reason || "A player failed to connect — match cancelled (0 MMR lost).");
            activeLiveMatchId = null;
            desktopApi.abortIncompleteMatch(reason).catch(() => {});
            set({
              inOfflineMatch: false,
              launching: false,
              launchStage: "idle",
              launchPercent: 0,
              launchMessage: "",
              activeMatchInfo: null,
              queueState: { ...get().queueState, active: false, phase: "idle", matchedHumanOpponent: null },
            });
            toast.error(reason, { duration: 7000 });
            break;
          }
          case "SPECTATOR_JOIN_REQUEST": {
            const specId = String(msg.spectatorUserId || "").trim();
            const specName = String(msg.spectatorName || "Friend");
            if (!specId) break;
            desktopApi
              .allowSpectatorPeer(specId)
              .then((res) => {
                if (res.ok && res.match) {
                  sendSignalingReliable({
                    type: "SPECTATE_HOST_READY",
                    spectatorUserId: specId,
                    match: res.match,
                  });
                  toast.info(`${specName} started spectating your live match.`);
                } else {
                  sendSignalingReliable({
                    type: "SPECTATE_HOST_READY",
                    spectatorUserId: specId,
                    denied: true,
                    reason: "Host is not in a spectatable match right now.",
                  });
                }
              })
              .catch(() => {
                sendSignalingReliable({
                  type: "SPECTATE_HOST_READY",
                  spectatorUserId: specId,
                  denied: true,
                  reason: "Host is not in a spectatable match right now.",
                });
              });
            break;
          }
          case "SPECTATE_GRANTED": {
            const m = msg.match || {};
            const st = get();
            const hostName = String(msg.hostDisplayName || "Friend");
            set({
              launching: true,
              launchStage: "joining_match",
              launchPercent: 32,
              launchMessage: `Joining ${hostName}'s live match as Spectator...`,
              friendsDrawerOpen: false,
            });
            desktopApi
              .spectateMatch({
                matchId: String(m.matchId || ""),
                platform: st.selectedPlatform,
                playerName: st.profile?.displayName || st.displayName || "Spectator",
                peerId: st.profile?.userId || getOrCreateUserId(),
                hostUserId: String(msg.hostUserId || ""),
                friendName: hostName,
                mapUpk: String(m.mapUpk || "Stadium_P"),
                mode: String(m.mode || "2v2"),
                playlist: String(m.playlist || "ranked_2v2"),
                matchFormat: m.matchFormat === "short" ? "short" : "long",
                matchPassword: String(m.matchPassword || ""),
                rlExpectedPassword: String(m.rlExpectedPassword || ""),
                hostPublicUdp: String(m.hostPublicUdp || ""),
                hostLanUdp: String(m.hostLanUdp || ""),
                sessionKeyB64: String(m.sessionKeyB64 || ""),
                signalingUrl: st.signalingUrl,
              })
              .then(() => {
                set({
                  inOfflineMatch: true,
                  launching: false,
                  launchStage: "in_match",
                  launchPercent: 100,
                  launchMessage: `Spectating ${hostName} (0 MMR)`,
                });
                toast.success(`Spectating ${hostName}'s match — click LEAVE → HUB overlay anytime!`);
              })
              .catch((err) => {
                set({ launching: false, launchStage: "idle", launchPercent: 0, launchMessage: "" });
                sendSignalingReliable({ type: "SPECTATE_END" });
                toast.error(err instanceof Error ? err.message : "Could not connect to spectate friend.");
              });
            break;
          }
          case "SPECTATE_DENIED": {
            set({ launching: false, launchStage: "idle", launchPercent: 0, launchMessage: "" });
            toast.info(String(msg.reason || "Unable to spectate that match right now."));
            break;
          }
          case "LEADERBOARD_UPDATE":
            set({ leaderboard: Array.isArray(msg.entries) ? msg.entries : [] });
            break;
          case "TOURNAMENTS_UPDATE":
            set({ tournaments: Array.isArray(msg.tournaments) ? msg.tournaments : [] });
            break;
          case "FRIENDS_SYNC":
            set({ friends: msg.friends || [] });
            break;
          case "FRIEND_REQUESTS_SYNC":
            set({
              incomingFriendRequests: Array.isArray(msg.incoming) ? msg.incoming : [],
              outgoingFriendRequests: Array.isArray(msg.outgoing) ? msg.outgoing : [],
            });
            break;
          case "FRIEND_REQUEST_SENT":
            toast.success(`Friend request sent to ${msg.target?.displayName || "player"} (waiting for accept).`);
            break;
          case "FRIEND_REQUEST_RECEIVED":
            playFriendRequestPing();
            if (msg.request) {
              set((s) => ({
                incomingFriendRequests: [
                  msg.request as FriendRequestIncoming,
                  ...s.incomingFriendRequests.filter((r) => r.requestId !== msg.request.requestId),
                ],
              }));
              toast(`${msg.request.fromDisplayName} sent you a Friend Request!`, {
                action: {
                  label: "Accept",
                  onClick: () => get().respondToFriendRequest(msg.request.requestId, true),
                },
              });
            }
            break;
          case "FRIEND_REQUEST_ACCEPTED":
            playAcceptChime();
            toast.success(`Now friends with ${msg.friend?.displayName || "player"} (${msg.friend?.friendCode || ""})!`);
            break;
          case "FRIEND_REQUEST_DECLINED":
            if (!msg.byMe) {
              toast.info(`${msg.otherName || "Player"} declined your friend request.`);
            }
            break;
          case "FRIEND_ADDED":
            toast.success(`Added ${msg.friend.displayName} (${msg.friend.friendCode})`);
            break;
          case "SQUAD_UPDATE": {
            const prevLeader = get().squad?.hostUserId;
            const nextSquad: SquadState | null = msg.squad || null;
            set({ squad: nextSquad });
            if (nextSquad && prevLeader && nextSquad.hostUserId !== prevLeader) {
              const newLeader = nextSquad.members.find((m) => m.userId === nextSquad.hostUserId);
              if (newLeader) {
                toast.info(`Party Leader is now ${newLeader.displayName}`);
              }
            }
            const isLeader = nextSquad && nextSquad.hostUserId === get().profile?.userId;
            // Auto-join recovery via SQUAD_UPDATE whenever Party Leader's Private Match goes live!
            if (
              nextSquad &&
              !isLeader &&
              nextSquad.status === "in_match" &&
              nextSquad.activeMatch
            ) {
              get().joinLeaderActiveMatch(nextSquad.activeMatch).catch(() => {});
            }
            if (nextSquad?.matchConfig && !isLeader) {
              const mc = nextSquad.matchConfig;
              set((s) => ({
                selectedMode: mc.mode ?? s.selectedMode,
                selectedDifficulty: mc.difficulty ?? s.selectedDifficulty,
                selectedHardSubTier: mc.hardSubTier ?? s.selectedHardSubTier,
                selectedArena: mc.arena ?? s.selectedArena,
                selectedTransport: mc.transport ?? s.selectedTransport,
                fillTeammateBots: mc.fillTeammateBots ?? s.fillTeammateBots,
                customBlueBots: mc.customBlueBots ?? s.customBlueBots,
                customOrangeBots: mc.customOrangeBots ?? s.customOrangeBots,
                kickoffSlots: mc.kickoffSlots ?? s.kickoffSlots,
                matchMutators: mc.mutators ? { ...s.matchMutators, ...mc.mutators } : s.matchMutators,
              }));
            } else if (nextSquad?.tally && nextSquad.status === "voting") {
              const t = nextSquad.tally;
              const { orangeSize } = parseModeSizes(t.mode);
              set({
                selectedMode: t.mode,
                selectedDifficulty: t.difficulty,
                selectedHardSubTier: t.hardSubTier,
                selectedArena: t.arena,
                selectedTransport: t.transport,
                selectedPreferredBot: t.preferredBot || "",
                customOrangeBots: t.preferredBot
                  ? Array.from({ length: orangeSize }, () => t.preferredBot!)
                  : [],
              });
            }
            break;
          }
          case "LINEUP_SHUFFLED": {
            const playing = Array.isArray(msg.playingNames) ? msg.playingNames.join(" & ") : "";
            const specs = Array.isArray(msg.spectatingNames) ? msg.spectatingNames.join(", ") : "";
            toast.success(
              `Shuffled for ${String(msg.mode || "").toUpperCase()}: ${playing} playing${
                specs ? ` • ${specs} spectating` : ""
              }`
            );
            break;
          }
          case "SQUAD_INVITE":
            playSquadInvitePing();
            set({ incomingInvite: msg as IncomingInvite });
            break;
          case "INVITE_SENT":
            toast.success(`Squad invite sent to ${msg.targetDisplayName || "player"}!`);
            break;
          case "SQUAD_INVITE_DECLINED":
            toast.info(`${msg.byDisplayName || "Player"} declined your squad invite.`);
            break;
          case "MATCH_READY": {
            await get().joinLeaderActiveMatch(msg.match);
            break;
          }
          case "SQUAD_MATCH_COMPLETED": {
            activeLiveMatchId = null;
            const res = msg.result || {};
            const meId = get().profile?.userId || "";
            const myTeam =
              res.teamAssignments?.[meId] ||
              get().activeMatchInfo?.teamAssignments?.[meId] ||
              get().squad?.members.find((m) => m.userId === meId)?.team ||
              "blue";
            try {
              const recorded = await desktopApi.recordSquadMatchResult({
                ...res,
                humanTeam: myTeam === "orange" ? 1 : 0,
              });
              set({
                career: recorded.career,
                latestMatchReport: recorded.summary,
                postMatchModalOpen: true,
                inOfflineMatch: false,
                launching: false,
                launchStage: "idle",
                launchPercent: 0,
                activeMatchInfo: null,
              });
              get().setLowPowerMode(false);
              get().syncCareerToLeaderboard();
              sendSignalingReliable({ type: "SYNC_CLOUD_CAREER", career: recorded.career });
            } catch {
              set({ inOfflineMatch: false, launching: false, launchStage: "idle", launchPercent: 0 });
            }
            break;
          }
          case "P2P_SIGNAL": {
            const fromUserId = String(msg.fromUserId || "");
            const endpoint = String(msg.signal?.endpoint || "");
            const lanEndpoint = String(msg.signal?.lanEndpoint || "");
            if (msg.signal?.kind === "client_udp" && fromUserId) {
              if (endpoint) desktopApi.punchTunnelPeer(fromUserId, endpoint).catch(() => {});
              if (lanEndpoint && lanEndpoint !== endpoint) {
                desktopApi.punchTunnelPeer(fromUserId, lanEndpoint).catch(() => {});
              }
            } else if (msg.signal?.kind === "rl_expected_password") {
              desktopApi.setClientRlPassword(String(msg.signal?.password ?? "")).catch(() => {});
            }
            break;
          }
          case "RELAY_PACKET":
            if (typeof msg.payloadB64 === "string" && msg.payloadB64) {
              enqueueInboundRelayFrame(msg.payloadB64);
            }
            break;
          case "ERROR":
            toast.error(msg.message || "Signaling error");
            break;
        }
      });

      ws.addEventListener("close", () => {
        if (signalingWs !== ws) return;
        set({ signalingConnected: false });
        signalingReconnectAttempt = Math.min(signalingReconnectAttempt + 1, 5);
        const delayMs = Math.min(8000, 1800 * signalingReconnectAttempt);
        if (signalingReconnectTimer) clearTimeout(signalingReconnectTimer);
        signalingReconnectTimer = setTimeout(() => {
          if (signalingWs === ws && !get().signalingConnected) {
            get().connectSignaling(url);
          }
        }, delayMs);
      });
    } catch {
      set({ signalingConnected: false });
    }
  },

  addFriendByCode: (code) => {
    if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) {
      toast.error("Signaling server offline.");
      return;
    }
    signalingWs.send(JSON.stringify({ type: "ADD_FRIEND", friendCode: code.trim() }));
  },

  sendFriendRequestToUser: (targetUserId) => {
    if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) {
      toast.error("Signaling server offline.");
      return;
    }
    signalingWs.send(JSON.stringify({ type: "ADD_FRIEND", targetUserId }));
  },

  respondToFriendRequest: (requestId, accept) => {
    if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) {
      toast.error("Signaling server offline.");
      return;
    }
    if (accept) playAcceptChime();
    else playDeclineTone();
    signalingWs.send(JSON.stringify({ type: "RESPOND_FRIEND_REQUEST", requestId, accept }));
    set((s) => ({
      incomingFriendRequests: s.incomingFriendRequests.filter((r) => r.requestId !== requestId),
    }));
  },

  createSquad: () => {
    if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) {
      toast.error("Connect to Friends Server first.");
      return;
    }
    signalingWs.send(JSON.stringify({ type: "CREATE_SQUAD" }));
    toast.success("Squad created! Invite friends or share your KICK code.");
  },

  joinSquad: (codeOrId) => {
    if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) {
      toast.error("Connect to Friends Server first.");
      return;
    }
    signalingWs.send(JSON.stringify({ type: "JOIN_SQUAD", inviteCode: codeOrId.trim() }));
    set({ incomingInvite: null });
  },

  leaveSquad: () => {
    if (signalingWs && signalingWs.readyState === WebSocket.OPEN) {
      signalingWs.send(JSON.stringify({ type: "LEAVE_SQUAD" }));
    }
    set({ squad: null });
  },

  inviteFriend: (targetUserId) => {
    if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) {
      toast.error("Connect to Friends Server first.");
      return;
    }
    signalingWs.send(JSON.stringify({ type: "INVITE_FRIEND", targetUserId }));
  },

  inviteByFriendCode: (friendCode) => {
    if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) {
      toast.error("Connect to Friends Server first.");
      return;
    }
    signalingWs.send(JSON.stringify({ type: "INVITE_FRIEND", friendCode: friendCode.trim() }));
  },

  castSquadVote: () => {
    const s = get();
    if (s.squad && signalingWs && signalingWs.readyState === WebSocket.OPEN) {
      signalingWs.send(
        JSON.stringify({
          type: "CAST_VOTE",
          mode: s.selectedMode,
          difficulty: s.selectedDifficulty,
          hardSubTier: s.selectedHardSubTier,
          arena: s.selectedArena,
          transport: s.selectedTransport,
          preferredBot: s.selectedPreferredBot || "",
        })
      );
      toast.success(
        `Vote cast: ${s.selectedMode.toUpperCase()} • ${s.selectedDifficulty.toUpperCase()}${
          s.selectedPreferredBot ? ` • ${s.selectedPreferredBot}` : ""
        }`
      );
    } else {
      toast.success(
        `Match locked: ${s.selectedMode.toUpperCase()} • ${s.selectedDifficulty.toUpperCase()}`
      );
    }
  },

  toggleReady: () => {
    signalingWs?.send(JSON.stringify({ type: "TOGGLE_READY" }));
  },

  setMemberTeam: (team, targetUserId) => {
    signalingWs?.send(JSON.stringify({ type: "SET_TEAM", team, targetUserId }));
  },

  shuffleSquadLineup: (modeOverride, pvp = false) => {
    const mode = pvp ? "1v1" : modeOverride ?? get().selectedMode;
    if (!get().squad) {
      toast.info("Create or join a squad in Squad drawer to shuffle party players.");
      return;
    }
    if (pvp) {
      set({ selectedMode: "1v1", customBlueBots: [], customOrangeBots: [] });
    }
    signalingWs?.send(JSON.stringify({ type: "SHUFFLE_LINEUP", mode, pvp }));
  },

  setSquadPlayingPlayers: (playingUserIds) => {
    signalingWs?.send(JSON.stringify({ type: "SET_LINEUP_PLAYERS", playingUserIds }));
  },

  transferLeader: (targetUserId) => {
    signalingWs?.send(JSON.stringify({ type: "TRANSFER_LEADER", targetUserId }));
    toast.success("Transferred Party Leader.");
  },

  kickSquadMember: (targetUserId) => {
    signalingWs?.send(JSON.stringify({ type: "KICK_MEMBER", targetUserId }));
    toast.info("Removed player from private squad.");
  },

  setSquadPrivacy: (privacy) => {
    const existingSquad = get().squad;
    if (!existingSquad) {
      signalingWs?.send(JSON.stringify({ type: "CREATE_SQUAD", privacy }));
    } else {
      signalingWs?.send(JSON.stringify({ type: "SET_SQUAD_PRIVACY", privacy }));
    }
    toast.success(
      privacy === "invite_only"
        ? "Party set to Invite Only."
        : privacy === "friends_only"
          ? "Party set to Friends Only."
          : privacy === "open"
            ? "Party set to Open Lobby."
            : "Party set to Invite Code Join."
    );
  },

  lockSquadVote: () => {
    signalingWs?.send(JSON.stringify({ type: "LOCK_VOTE" }));
  },

  launchOfflineMatch: async () => {
    const s = get();

    // Enforce Party Leader launch authority when in a squad
    if (s.squad && s.profile?.userId && s.squad.hostUserId !== s.profile.userId) {
      const leader = s.squad.members.find((m) => m.userId === s.squad?.hostUserId);
      toast.info(
        `Only Party Leader (${leader?.displayName || "Leader"}) can launch the squad match. Mark Ready and wait!`
      );
      return;
    }

    await s.refreshStatus();

    const latestSafety = get().safety;
    if (!latestSafety.safeToLaunchOffline) {
      set({ eacModalOpen: true });
      return;
    }

    if (!get().provisioning?.fastJoinReady) {
      set({ setupModalOpen: true });
      toast.info("Install RLBot v5 Server Core (~5.6 MB) first — takes ~5 seconds.");
      return;
    }

    const humans = s.squad
      ? s.squad.members.map((m) => ({
          userId: m.userId,
          displayName: m.displayName,
          avatarColor: m.avatarColor,
          team: m.team,
        }))
      : [
          {
            userId: s.profile?.userId || "local",
            displayName: s.displayName,
            avatarColor: "#38BDF8",
            team: s.soloTeam,
          },
        ];

    // PLAY tab is ALWAYS 100% Private Local / Encrypted P2P (zero cloud servers!)
    const lineup = computeMatchLineup({
      mode: s.selectedMode,
      difficulty: s.selectedDifficulty,
      hardSubTier: s.selectedHardSubTier,
      transport: "p2p",
      humans,
      fillTeammateBots: s.fillTeammateBots,
      customBlueBots: s.customBlueBots.length ? s.customBlueBots : undefined,
      customOrangeBots: s.customOrangeBots.length ? s.customOrangeBots : undefined,
      liveLocalBots: s.localBots,
    });

    const totalBotsNeeded = lineup.blueBots.length + lineup.orangeBots.length;
    if (totalBotsNeeded > 0 && !get().provisioning?.localHostReady) {
      set({ setupModalOpen: true });
      toast.info(
        "Install the Local Botpack & PyTorch in Packages (~3 min once) for 100% Private Bot matches that strangers cannot join."
      );
      return;
    }

    const isMultiPlayerSquad = Boolean(s.squad && s.squad.members.length > 1);
    set({
      selectedTransport: "p2p",
      launching: true,
      launchStage: "verifying_no_eac",
      launchPercent: 6,
      launchMessage: "Verifying Zero-EAC offline guard...",
    });

    if (isMultiPlayerSquad && signalingWs?.readyState === WebSocket.OPEN) {
      signalingWs.send(JSON.stringify({ type: "BEGIN_MATCH_LAUNCH" }));
    }

    try {
      const allowedPeerIds = s.squad
        ? s.squad.members.filter((m) => m.userId !== s.profile?.userId).map((m) => m.userId)
        : [];
      const meId = s.profile?.userId || "local";
      const hostTeam: TeamSlot = lineup.blueHumans.some((h) => h.userId === meId)
        ? "blue"
        : lineup.orangeHumans.some((h) => h.userId === meId)
          ? "orange"
          : lineup.spectators.some((h) => h.userId === meId)
            ? "spectator"
            : "blue";

      const padOrder: Record<KickoffPadId, number> = {
        left_diagonal: 0,
        right_diagonal: 1,
        left_back: 2,
        right_back: 3,
        far_back: 4,
      };
      const sortBotsByKickoff = (bots: string[], side: "blue" | "orange") =>
        bots
          .map((name, idx) => ({
            name,
            rank: padOrder[s.kickoffSlots[`bot:${side}:${idx}`]] ?? idx + 10,
          }))
          .sort((a, b) => a.rank - b.rank)
          .map((x) => x.name);

      const orderedBlueBots = sortBotsByKickoff(lineup.blueBots, "blue");
      const orderedOrangeBots = sortBotsByKickoff(lineup.orangeBots, "orange");

      const resolvedArena = pickNextArena(s.selectedArena, s.recentArenas);
      saveLocalPref("recentArenas", resolvedArena.nextRecent);
      set({ recentArenas: resolvedArena.nextRecent });

      // Mint authoritative matchId + sessionKeyB64 on Cloudflare Backend before opening Squad tunnel!
      const backendTicket = isMultiPlayerSquad ? await requestBackendSquadMatchTicket(1500) : null;
      const customMatchId = backendTicket?.matchId || `custom-${Date.now()}`;
      const customSessionKeyB64 = backendTicket?.sessionKeyB64 || "";
      if (isMultiPlayerSquad) {
        activeLiveMatchId = customMatchId;
      }

      const result = await desktopApi.launchMatch({
        matchId: customMatchId,
        sessionKeyB64: customSessionKeyB64,
        platform: s.selectedPlatform,
        playerName: s.profile?.displayName || s.displayName || "Player",
        transport: "p2p",
        mapUpk: resolvedArena.upk,
        mode: s.selectedMode,
        difficulty: s.selectedDifficulty,
        hardSubTier: s.selectedHardSubTier,
        mutators: s.matchMutators,
        blueBots: orderedBlueBots,
        orangeBots: orderedOrangeBots,
        blueBotCount: orderedBlueBots.length,
        orangeBotCount: orderedOrangeBots.length,
        botPlaystyles: s.botPlaystyles,
        globalBotPlaystyle: s.globalBotPlaystyle,
        launchBakkesMod: s.useBakkesModOffline,
        isSquad: isMultiPlayerSquad,
        hostTeam,
        allowedPeerIds,
        localUserId: s.profile?.userId || "",
        signalingUrl: s.signalingUrl,
      });

      set({
        inOfflineMatch: !result.waitingForPlayers,
        launching: Boolean(result.waitingForPlayers),
        launchPercent: result.waitingForPlayers ? 88 : 100,
        launchStage: result.waitingForPlayers ? "waiting_players" : "in_match",
        activeMatchInfo: {
          ...result,
          matchId: customMatchId,
          sessionKeyB64: customSessionKeyB64 || result.sessionKeyB64,
        },
      });
      if (s.autoLowPowerInMatch && !result.waitingForPlayers) {
        get().setLowPowerMode(true);
      }

      // Broadcast MATCH_READY to squad friends using EXACT backend-minted matchId & sessionKeyB64
      if (s.squad && s.squad.hostUserId === s.profile?.userId) {
        const teamAssignments: Record<string, TeamSlot> = {};
        for (const h of lineup.blueHumans) teamAssignments[h.userId] = "blue";
        for (const h of lineup.orangeHumans) teamAssignments[h.userId] = "orange";
        for (const h of lineup.spectators) teamAssignments[h.userId] = "spectator";
        sendSignalingReliable({
          type: "PUBLISH_HOST_MATCH",
          match: {
            ...result,
            matchId: customMatchId,
            sessionKeyB64: customSessionKeyB64 || result.sessionKeyB64,
            hostUserId: s.profile?.userId || "",
            teamAssignments,
          },
        });
      }

      toast.success(`Launched 100% Private ${s.selectedMode.toUpperCase()} (${lineup.summaryLabel}) — Zero EAC!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to launch private match";
      set({ launching: false, launchStage: "idle", launchPercent: 0, launchMessage: "" });
      if (isMultiPlayerSquad && signalingWs?.readyState === WebSocket.OPEN) {
        signalingWs.send(JSON.stringify({ type: "END_MATCH" }));
      }
      if (msg.includes("EAC_BLOCKED")) {
        set({ eacModalOpen: true });
      } else {
        toast.error(msg);
      }
    }
  },

  launchPublicCloudMatch: async (opts) => {
    const s = get();
    await s.refreshStatus();
    if (!get().safety.safeToLaunchOffline) {
      set({ eacModalOpen: true });
      return;
    }
    if (!get().provisioning?.fastJoinReady) {
      set({ setupModalOpen: true });
      toast.info("Install RLBot v5 Server Core (~5.6 MB) first — takes ~5 seconds.");
      return;
    }

    set({
      launching: true,
      launchStage: "verifying_no_eac",
      launchPercent: 8,
      launchMessage: "Allocating Public RocketHost Cloud server...",
    });

    try {
      const resolvedArena = pickNextArena(opts.arena, s.recentArenas);
      saveLocalPref("recentArenas", resolvedArena.nextRecent);
      set({ recentArenas: resolvedArena.nextRecent });
      const result = await desktopApi.launchMatch({
        platform: s.selectedPlatform,
        playerName: s.profile?.displayName || s.displayName || "Player",
        transport: "rockethost",
        mapUpk: resolvedArena.upk,
        mode: opts.mode,
        difficulty: opts.difficulty,
        hardSubTier: opts.hardSubTier,
        mutators: { ...s.matchMutators, ...(opts.mutators || {}) },
        blueBots: opts.blueBots,
        orangeBots: opts.orangeBots,
        blueBotCount: opts.blueBots.length,
        orangeBotCount: opts.orangeBots.length,
        rocketHostServer: opts.serverAddress || s.selectedRocketHostServer,
        launchBakkesMod: s.useBakkesModOffline,
        isSquad: false,
        hostTeam: opts.hostTeam || "blue",
        allowedPeerIds: [],
      });
      set({
        inOfflineMatch: true,
        launching: false,
        launchPercent: 100,
        launchStage: "in_match",
        activeMatchInfo: result,
      });
      toast.success(`Joined Public Cloud ${opts.mode.toUpperCase()} (${result.rocketHostAddress})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to launch cloud match";
      set({ launching: false, launchStage: "idle", launchPercent: 0, launchMessage: "" });
      if (msg.includes("EAC_BLOCKED")) {
        set({ eacModalOpen: true });
      } else {
        toast.error(msg);
      }
    }
  },

  joinPublicLobby: async (lobby, password = "") => {
    const s = get();
    await s.refreshStatus();
    if (!get().safety.safeToLaunchOffline) {
      set({ eacModalOpen: true });
      return;
    }
    if (!get().provisioning?.fastJoinReady) {
      set({ setupModalOpen: true });
      toast.info("Install RLBot v5 Server Core (~5.6 MB) first — takes ~5 seconds.");
      return;
    }

    const address = `${lobby.ipAddress}:${lobby.port}`;
    set({
      launching: true,
      launchStage: "verifying_no_eac",
      launchPercent: 10,
      launchMessage: `Joining ${lobby.name || address}...`,
    });

    try {
      const res = await desktopApi.joinMatch({
        platform: s.selectedPlatform,
        playerName: s.profile?.displayName || s.displayName || "Player",
        mapUpk: lobby.map || "Stadium_P",
        transport: "rockethost",
        rocketHostAddress: address,
        matchPassword: password,
        team: "",
      });
      set({
        inOfflineMatch: true,
        launching: false,
        launchPercent: 100,
        launchStage: "in_match",
        activeMatchInfo: res,
      });
      toast.success(`Joined ${lobby.name || address} (No-EAC)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to join server";
      set({ launching: false, launchStage: "idle", launchPercent: 0, launchMessage: "" });
      if (msg.includes("EAC_BLOCKED")) {
        set({ eacModalOpen: true });
      } else {
        toast.error(msg);
      }
    }
  },

  broadcastWorkshopMatchToParty: (payload) => {
    const st = get();
    if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) return;
    if (!st.squad || st.squad.hostUserId !== st.profile?.userId) return;
    signalingWs.send(
      JSON.stringify({
        type: "PUBLISH_HOST_MATCH",
        match: {
          matchId: payload.matchId,
          launchedAt: Date.now(),
          hostUserId: st.profile?.userId || "",
          transport: "p2p",
          mapUpk: payload.stagedUpkName || "Stadium_P",
          mode: "workshop",
          playlist: "casual_2v2",
          matchPassword: payload.matchPassword,
          rlExpectedPassword: payload.rlExpectedPassword || "",
          hostPublicUdp: payload.hostPublicUdp || "",
          hostLanUdp: payload.hostLanUdp || "",
          sessionKeyB64: payload.sessionKeyB64 || "",
          workshopMap: {
            mapId: payload.mapId,
            bakkesMapId: payload.bakkesMapId || undefined,
            title: payload.mapTitle,
            mapFileName: payload.mapFileName,
            stagedUpkName: payload.stagedUpkName,
            downloadUrl: payload.downloadUrl || undefined,
            previewUrl: payload.previewUrl || undefined,
          },
        },
      })
    );
  },

  joinLeaderActiveMatch: async (matchOverride, isManualClick = false) => {
    const st = get();
    const match = matchOverride || st.squad?.activeMatch;
    if (!match) return;
    // CRITICAL v2.6.0 FIX: Key deduplication strictly on unique per-match backend IDs (NEVER sessionKeyB64 or common password!)
    // so Match #2, #3, #10 in a session ALWAYS auto-join cleanly!
    const canonicalMatchId = String(
      match.matchId || match.quickMatchId || match.tournamentMatchId || ""
    ).trim();
    const matchKey =
      canonicalMatchId ||
      String(match.launchedAt || match.rocketHostAddress || `${match.hostUserId || "host"}:${match.hostPublicUdp || ""}:${match.mapUpk || ""}`);
    if (joinInFlightKey === matchKey) return;
    if (isManualClick) {
      failedAutoJoinMatchKeys.delete(matchKey);
      autoJoinedMatchKeys.delete(matchKey);
    }
    if (!isManualClick && failedAutoJoinMatchKeys.has(matchKey)) return;
    if (!isManualClick && autoJoinedMatchKeys.has(matchKey)) return;
    if (isManualClick && (st.launching || st.inOfflineMatch)) return;

    const meId = st.profile?.userId || "";
    const hostId = String(match.hostUserId || st.squad?.hostUserId || "");
    if (hostId && meId && hostId === meId) return; // Leader already hosts it

    joinInFlightKey = matchKey;
    failedAutoJoinMatchKeys.delete(matchKey);
    autoJoinedMatchKeys.add(matchKey);

    const myTeam = match.teamAssignments?.[meId] || "blue";
    const isOrangeJoin = myTeam === "orange";
    const myOpponents = isOrangeJoin ? match.blueBots || [] : match.orangeBots || [];
    const myTeammates = isOrangeJoin ? match.orangeBots || [] : match.blueBots || [];
    const rawMatchPlaylist = String(match.playlist || "ranked_2v2");
    const normalizedMatchPlaylist = rawMatchPlaylist.startsWith("quick_")
      ? rawMatchPlaylist.replace("quick_", "ranked_")
      : rawMatchPlaylist;
    set({
      launching: true,
      launchStage: "joining_match",
      launchPercent: 18,
      launchMessage: "Party Leader's Private Server ready — launching Rocket League...",
    });
    toast.info("Party Leader launched Private Match — joining automatically in No-EAC mode...");

    try {
      const joinRes = await desktopApi.joinMatch({
        matchId: canonicalMatchId || undefined,
        quickMatchId: match.quickMatchId || undefined,
        platform: get().selectedPlatform,
        playerName: st.profile?.displayName || st.displayName || "Player",
        mapUpk: match.mapUpk || "Stadium_P",
        transport: match.transport || "p2p",
        rocketHostAddress: match.rocketHostAddress,
        matchPassword: match.matchPassword || "",
        rlExpectedPassword: match.rlExpectedPassword || "",
        workshopMap: match.workshopMap,
        hostPublicUdp: match.hostPublicUdp,
        hostLanUdp: match.hostLanUdp,
        sessionKeyB64: match.sessionKeyB64,
        peerId: meId,
        hostUserId: hostId,
        signalingUrl: st.signalingUrl,
        team: myTeam,
        playlist: normalizedMatchPlaylist,
        mode: match.mode || "2v2",
        matchFormat: match.matchFormat || st.matchFormat,
        waitForAllPlayers: Boolean(match.waitForAllPlayers),
        opponentAvgMmr: match.opponentAvgMmr || 600,
        opponents: myOpponents,
        teammates: myTeammates,
      });

      if ((match.transport || "p2p") === "p2p" && hostId && (joinRes?.tunnel?.publicEndpoint || joinRes?.tunnel?.localLanEndpoint)) {
        sendSignalingReliable({
          type: "P2P_SIGNAL",
          targetUserId: hostId,
          signal: {
            kind: "client_udp",
            endpoint: joinRes.tunnel.publicEndpoint || "",
            lanEndpoint: joinRes.tunnel.localLanEndpoint || "",
          },
        });
      }

      const stillWaiting = Boolean(joinRes?.waitingForPlayers);
      set({
        inOfflineMatch: !stillWaiting,
        launching: stillWaiting,
        launchPercent: stillWaiting ? 94 : 100,
        launchStage: stillWaiting ? "waiting_players" : "in_match",
        launchMessage: stillWaiting
          ? "Connected to Host's Server — waiting for all players to ready up..."
          : "Connected to Private Match",
        activeMatchInfo: match,
      });
      // Notify Cloudflare + Host that THIS PC is physically verified inside Host's server!
      sendSignalingReliable({
        type: "MATCH_PLAYER_JOINED",
        matchId: match.quickMatchId || activeLiveMatchId || undefined,
      });
      sendSignalingReliable({
        type: "PLAYER_LOAD_STATUS",
        progress: 100,
        loaded: true,
        stage: "in_match",
      });
    } catch (err) {
      autoJoinedMatchKeys.delete(matchKey);
      failedAutoJoinMatchKeys.add(matchKey); // Stop auto-retry spam; user can click JOIN PARTY MATCH manually!
      const failedMatchId = match.quickMatchId || activeLiveMatchId || undefined;
      activeLiveMatchId = null;
      set({ launching: false, launchPercent: 0, launchStage: "idle", launchMessage: "" });
      const msg = err instanceof Error ? err.message : "Auto-join failed";
      // Notify Host + Cloudflare immediately so nobody is left playing 2v1 with bots!
      sendSignalingReliable({
        type: "MATCH_ABORT",
        matchId: failedMatchId,
        reason: `${st.profile?.displayName || st.displayName || "A player"} could not connect to the server — match cancelled (0 MMR lost).`,
      });
      if (msg.includes("EAC_BLOCKED")) set({ eacModalOpen: true });
      else toast.error(msg);
    } finally {
      if (joinInFlightKey === matchKey) joinInFlightKey = null;
    }
  },

  spectateFriend: (targetUserId, friendName) => {
    const st = get();
    if (!targetUserId) return;
    if (st.launching || st.inOfflineMatch) {
      toast.info("Leave your current match before spectating a friend.");
      return;
    }
    if (!st.safety.safeToLaunchOffline) {
      set({ eacModalOpen: true });
      return;
    }
    if (!signalingWs || signalingWs.readyState !== WebSocket.OPEN) {
      toast.error("Not connected to Kickoff Hub server.");
      return;
    }
    set({
      launching: true,
      launchStage: "joining_match",
      launchPercent: 16,
      launchMessage: `Requesting live spectator slot for ${friendName || "friend"}...`,
    });
    sendSignalingReliable({ type: "REQUEST_SPECTATE_FRIEND", targetUserId });
  },

  leaveSpectate: async () => {
    sendSignalingReliable({ type: "SPECTATE_END" });
    try {
      await desktopApi.leaveSpectate();
    } catch {}
    set({
      inOfflineMatch: false,
      launching: false,
      launchStage: "idle",
      launchPercent: 0,
      launchMessage: "",
      activeMatchInfo: null,
    });
    get().setLowPowerMode(false);
  },

  stopOfflineMatch: async () => {
    try {
      const prevMatchId = activeLiveMatchId;
      activeLiveMatchId = null;
      const wasWaiting = get().launchStage === "waiting_players";
      const stopRes = await desktopApi.stopMatch();
      if (wasWaiting && (prevMatchId || get().squad)) {
        sendSignalingReliable({
          type: "MATCH_ABORT",
          matchId: prevMatchId || undefined,
          reason: "Host cancelled match while waiting for players (0 MMR lost).",
        });
      }
      const curSq = get().squad;
      if (curSq && curSq.hostUserId === get().profile?.userId) {
        if (stopRes?.summary && curSq.members.length > 1) {
          const teamAssignments = get().activeMatchInfo?.teamAssignments || {};
          sendSignalingReliable({
            type: "SQUAD_MATCH_COMPLETED",
            result: {
              playlist: stopRes.summary.playlist,
              mode: stopRes.summary.mode,
              matchFormat: stopRes.summary.matchFormat || get().matchFormat,
              arena: stopRes.summary.arena,
              blueScore: stopRes.summary.blueScore,
              orangeScore: stopRes.summary.orangeScore,
              isOvertime: stopRes.summary.isOvertime,
              endReason: stopRes.summary.endReason || "forfeit",
              opponentAvgMmr: stopRes.summary.opponentAvgMmr,
              opponents: stopRes.summary.opponents,
              teammates: stopRes.summary.teammates,
              durationSeconds: stopRes.summary.durationSeconds,
              teamAssignments,
            },
          });
        } else {
          sendSignalingReliable({ type: "END_MATCH" });
        }
      }
      set((prev) => ({
        inOfflineMatch: false,
        launching: false,
        launchStage: "idle",
        launchPercent: 0,
        launchMessage: "",
        activeMatchInfo: null,
        career: stopRes?.career ?? prev.career,
        latestMatchReport: stopRes?.summary ?? prev.latestMatchReport,
        postMatchModalOpen: stopRes?.summary ? true : prev.postMatchModalOpen,
      }));
      get().setLowPowerMode(false);
      if (stopRes?.summary) {
        get().syncCareerToLeaderboard();
        if (stopRes.summary.botMmrUpdates && stopRes.summary.botMmrUpdates.length > 0) {
          sendSignalingReliable({
            type: "REPORT_BOT_MATCH_RESULTS",
            updates: stopRes.summary.botMmrUpdates,
          });
        }
      } else {
        toast.info("Match server closed — Rocket League stays ready for your next match.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to stop match");
    }
  },
}));
