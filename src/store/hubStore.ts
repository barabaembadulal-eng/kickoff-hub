import { create } from "zustand";
import { toast } from "sonner";
import { desktopApi, getDaemonBaseUrl, type DaemonStatusResponse } from "../lib/api";
import { computeMatchLineup } from "../lib/catalog";
import {
  DEFAULT_BLUE_CAR,
  DEFAULT_CAR_LOADOUT,
  DEFAULT_ORANGE_CAR,
  encodeBakkesLoadoutCode,
  type FullCarLoadout,
} from "../lib/bakkesLoadout";
import {
  parseModeSizes,
  type ComponentStatus,
  DetectedInstall,
  DifficultyTier,
  DiscoveredBot,
  FriendView,
  GameMode,
  HardSubTier,
  HardwareAdvice,
  HubTab,
  IncomingInvite,
  KickoffPadId,
  LauncherPlatform,
  MatchMutators,
  ProcessSafetyReport,
  ProvisioningSnapshot,
  ProvisionProgressEvent,
  RLLobbyListing,
  RocketHostBot,
  RocketHostServer,
  SquadPrivacy,
  SquadState,
  TeamSlot,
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
let signalingReconnectAttempt = 0;
let sseSource: EventSource | null = null;

interface HubStore {
  activeTab: HubTab;
  setActiveTab: (tab: HubTab) => void;
  friendsDrawerOpen: boolean;
  setFriendsDrawerOpen: (open: boolean) => void;
  setupModalOpen: boolean;
  setSetupModalOpen: (open: boolean) => void;
  settingsModalOpen: boolean;
  setSettingsModalOpen: (open: boolean) => void;
  eacModalOpen: boolean;
  setEacModalOpen: (open: boolean) => void;

  // 1:1 Car Customizer (BakkesMod v4 synced)
  carLoadout: FullCarLoadout;
  setCarLoadout: (next: FullCarLoadout) => void;
  applyingLoadout: boolean;
  lastBakkesCode: string;
  applyCarLoadout: () => Promise<void>;

  // Performance & Game Mode
  lowPowerMode: boolean;
  autoLowPowerInMatch: boolean;
  setLowPowerMode: (v: boolean) => void;
  setAutoLowPowerInMatch: (v: boolean) => void;

  // Input mode (keyboard vs controller)
  inputMode: "keyboard" | "xbox" | "dualsense";
  setInputMode: (mode: "keyboard" | "xbox" | "dualsense") => void;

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
  displayName: string;
  setDisplayName: (name: string) => void;
  profile: UserProfile | null;
  friends: FriendView[];
  squad: SquadState | null;
  incomingInvite: IncomingInvite | null;
  dismissInvite: () => void;

  // Match Config & Local Vote Choices (works both Solo and in Squad!)
  soloTeam: TeamSlot;
  setSoloTeam: (team: TeamSlot) => void;
  selectedMode: GameMode;
  selectedDifficulty: DifficultyTier;
  selectedHardSubTier: HardSubTier;
  selectedArena: string;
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

  // Actions
  bootstrap: () => Promise<void>;
  refreshStatus: () => Promise<void>;
  refreshCloudServers: () => Promise<void>;
  installDep: (id: ComponentStatus["id"]) => Promise<void>;
  closeOnlineRl: () => Promise<void>;
  connectSignaling: (urlOverride?: string) => void;
  addFriendByCode: (code: string) => void;
  createSquad: () => void;
  joinSquad: (codeOrId: string) => void;
  leaveSquad: () => void;
  inviteFriend: (targetUserId: string) => void;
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
  }) => Promise<void>;
  joinPublicLobby: (lobby: RLLobbyListing, password?: string) => Promise<void>;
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

function loadSafeCarLoadout(): FullCarLoadout {
  const saved = loadLocalPref<Partial<FullCarLoadout> | null>("carLoadout", null);
  if (!saved || typeof saved !== "object") return DEFAULT_CAR_LOADOUT;
  return {
    sameForBothTeams: Boolean(saved.sameForBothTeams),
    titleText: typeof saved.titleText === "string" ? saved.titleText : DEFAULT_CAR_LOADOUT.titleText,
    titleColor: typeof saved.titleColor === "string" ? saved.titleColor : DEFAULT_CAR_LOADOUT.titleColor,
    titleGlow: typeof saved.titleGlow === "string" ? saved.titleGlow : DEFAULT_CAR_LOADOUT.titleGlow,
    blue: { ...DEFAULT_BLUE_CAR, ...(saved.blue || {}) },
    orange: { ...DEFAULT_ORANGE_CAR, ...(saved.orange || {}) },
  };
}

const INITIAL_CAR_LOADOUT = loadSafeCarLoadout();

export const useHubStore = create<HubStore>((set, get) => ({
  activeTab: "match",
  setActiveTab: (activeTab) => set({ activeTab }),
  friendsDrawerOpen: false,
  setFriendsDrawerOpen: (friendsDrawerOpen) => set({ friendsDrawerOpen }),
  setupModalOpen: false,
  setSetupModalOpen: (setupModalOpen) => set({ setupModalOpen }),
  settingsModalOpen: false,
  setSettingsModalOpen: (settingsModalOpen) => set({ settingsModalOpen }),
  eacModalOpen: false,
  setEacModalOpen: (eacModalOpen) => set({ eacModalOpen }),

  carLoadout: INITIAL_CAR_LOADOUT,
  setCarLoadout: (carLoadout) => {
    saveLocalPref("carLoadout", carLoadout);
    set({ carLoadout, lastBakkesCode: encodeBakkesLoadoutCode(carLoadout) });
  },
  applyingLoadout: false,
  lastBakkesCode: encodeBakkesLoadoutCode(INITIAL_CAR_LOADOUT),
  applyCarLoadout: async () => {
    const s = get();
    set({ applyingLoadout: true });
    try {
      const res = await desktopApi.applyGarageLoadout(s.carLoadout);
      saveLocalPref("useBakkesModOffline", true);
      set({
        applyingLoadout: false,
        lastBakkesCode: res.code,
        useBakkesModOffline: true,
      });
      toast.success(res.note);
    } catch (err) {
      set({ applyingLoadout: false });
      toast.error(err instanceof Error ? err.message : "Failed to apply BakkesMod loadout");
    }
  },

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
    set({ selectedRocketHostServer: addr, customBlueBots: [], customOrangeBots: [] });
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
      saved === "wss://kickoff-hub.charlofg.workers.dev/ws"
    ) {
      return "wss://kickoff-hub.dreccandevelopment.workers.dev/ws";
    }
    return saved;
  })(),
  setSignalingUrl: (url) => {
    saveLocalPref("signalingUrl", url);
    set({ signalingUrl: url });
    get().connectSignaling(url);
  },
  signalingConnected: false,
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
  squad: null,
  incomingInvite: null,
  dismissInvite: () => set({ incomingInvite: null }),

  soloTeam: "blue",
  setSoloTeam: (soloTeam) => set({ soloTeam }),
  selectedMode: "3v3",
  selectedDifficulty: "medium",
  selectedHardSubTier: "ssl",
  selectedArena: "Stadium_P",
  selectedTransport: "p2p",
  selectedPreferredBot: "",
  fillTeammateBots: true,
  customBlueBots: [],
  customOrangeBots: [],
  kickoffSlots: {},
  setKickoffSlot: (entityKey, padId) => {
    set((s) => ({
      kickoffSlots: { ...s.kickoffSlots, [entityKey]: padId },
    }));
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
  matchMutators: {
    matchLength: "FiveMinutes",
    boostAmount: "NormalBoost",
    gameSpeed: "Default",
    maxScore: "Unlimited",
    skipReplays: false,
  },
  setMatchConfig: (patch) => {
    set((s) => {
      const nextMode = patch.mode ?? s.selectedMode;
      const { orangeSize: nextOrangeSize } = parseModeSizes(nextMode);
      const nextPreferredBot =
        patch.preferredBot !== undefined
          ? patch.preferredBot
          : patch.difficulty || patch.hardSubTier || patch.transport
            ? ""
            : s.selectedPreferredBot;

      let nextCustomOrange =
        patch.customOrangeBots ??
        (patch.difficulty || patch.hardSubTier || patch.mode || patch.transport ? [] : s.customOrangeBots);

      if (patch.preferredBot !== undefined) {
        nextCustomOrange = patch.preferredBot
          ? Array.from({ length: nextOrangeSize }, () => patch.preferredBot!)
          : [];
      } else if (patch.mode && nextPreferredBot && !patch.customOrangeBots) {
        nextCustomOrange = Array.from({ length: nextOrangeSize }, () => nextPreferredBot);
      }

      return {
        selectedMode: nextMode,
        selectedDifficulty: patch.difficulty ?? s.selectedDifficulty,
        selectedHardSubTier: patch.hardSubTier ?? s.selectedHardSubTier,
        selectedArena: patch.arena ?? s.selectedArena,
        selectedTransport: patch.transport ?? s.selectedTransport,
        selectedPreferredBot: nextPreferredBot,
        fillTeammateBots: patch.fillTeammateBots ?? s.fillTeammateBots,
        customBlueBots:
          patch.customBlueBots ??
          (patch.difficulty || patch.hardSubTier || patch.mode || patch.transport ? [] : s.customBlueBots),
        customOrangeBots: nextCustomOrange,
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
    set((s) => ({ matchMutators: { ...s.matchMutators, ...patch } }));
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

  bootstrap: async () => {
    await get().refreshStatus();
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
          if (signalingWs && signalingWs.readyState === WebSocket.OPEN) {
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
            endpoint: string;
          };
          if (data.hostUserId && data.endpoint && signalingWs && signalingWs.readyState === WebSocket.OPEN) {
            signalingWs.send(
              JSON.stringify({
                type: "P2P_SIGNAL",
                targetUserId: data.hostUserId,
                signal: { kind: "client_udp", endpoint: data.endpoint },
              })
            );
          }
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
      const detectedPlatform: LauncherPlatform =
        firstInstall?.platform === "epic" ? "epic" : "steam";
      const resolvedPlatform: LauncherPlatform = hasSavedPlatform
        ? get().selectedPlatform
        : detectedPlatform;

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
        ws.send(
          JSON.stringify({
            type: "AUTH",
            userId: getOrCreateUserId(),
            displayName: get().displayName,
          })
        );
      });

      ws.addEventListener("message", async (ev) => {
        const msg = JSON.parse(String(ev.data)) as Record<string, any>;
        switch (msg.type) {
          case "AUTH_OK":
            set({
              profile: msg.profile,
              friends: msg.friends || [],
              squad: msg.squad || null,
            });
            break;
          case "FRIENDS_SYNC":
            set({ friends: msg.friends || [] });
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
            set({ incomingInvite: msg as IncomingInvite });
            toast(`${msg.fromDisplayName} invited you to a squad (${msg.inviteCode})`, {
              action: {
                label: "Join",
                onClick: () => get().joinSquad(msg.inviteCode),
              },
            });
            break;
          case "MATCH_READY": {
            const match = msg.match;
            const meId = get().profile?.userId || "";
            const myTeam = match.teamAssignments?.[meId] || "blue";
            const hostId = get().squad?.hostUserId || "";
            set({
              launching: true,
              launchStage: "joining_match",
              launchPercent: 15,
              launchMessage: "Party Leader's Private Server ready — joining...",
            });
            toast.info("Party Leader launched Private Match — auto-joining in No-EAC mode...");
            try {
              const joinRes = await desktopApi.joinMatch({
                platform: get().selectedPlatform,
                mapUpk: match.mapUpk || "Stadium_P",
                transport: match.transport || "p2p",
                rocketHostAddress: match.rocketHostAddress,
                matchPassword: match.matchPassword || "",
                hostPublicUdp: match.hostPublicUdp,
                hostLanUdp: match.hostLanUdp,
                sessionKeyB64: match.sessionKeyB64,
                peerId: meId,
                hostUserId: hostId,
                team: myTeam,
              });
              // Simultaneous NAT hole-punching: share our STUN endpoint ONLY with the Party Leader
              if (
                (match.transport || "p2p") === "p2p" &&
                hostId &&
                joinRes?.tunnel?.publicEndpoint &&
                signalingWs?.readyState === WebSocket.OPEN
              ) {
                signalingWs.send(
                  JSON.stringify({
                    type: "P2P_SIGNAL",
                    targetUserId: hostId,
                    signal: {
                      kind: "client_udp",
                      endpoint: joinRes.tunnel.publicEndpoint,
                    },
                  })
                );
              }
              set({
                inOfflineMatch: true,
                launching: false,
                launchPercent: 100,
                launchStage: "in_match",
                activeMatchInfo: match,
              });
              if (signalingWs?.readyState === WebSocket.OPEN) {
                signalingWs.send(
                  JSON.stringify({
                    type: "PLAYER_LOAD_STATUS",
                    progress: 100,
                    loaded: true,
                    stage: "in_match",
                  })
                );
              }
            } catch (err) {
              set({ launching: false, launchPercent: 0, launchStage: "idle", launchMessage: "" });
              toast.error(err instanceof Error ? err.message : "Auto-join failed");
            }
            break;
          }
          case "P2P_SIGNAL": {
            const fromUserId = String(msg.fromUserId || "");
            const endpoint = String(msg.signal?.endpoint || "");
            if (msg.signal?.kind === "client_udp" && fromUserId && endpoint) {
              desktopApi.punchTunnelPeer(fromUserId, endpoint).catch(() => {});
            }
            break;
          }
          case "RELAY_PACKET":
            desktopApi.sendRelayIn(msg.payloadB64).catch(() => {});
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
    if (!get().squad) {
      get().createSquad();
      setTimeout(() => {
        signalingWs?.send(JSON.stringify({ type: "INVITE_FRIEND", targetUserId }));
      }, 250);
      return;
    }
    signalingWs?.send(JSON.stringify({ type: "INVITE_FRIEND", targetUserId }));
    toast.success("Squad invite sent!");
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
    signalingWs?.send(JSON.stringify({ type: "SET_SQUAD_PRIVACY", privacy }));
    toast.success(
      privacy === "invite_only"
        ? "Lobby locked to Invite-Only (maximum privacy)."
        : privacy === "friends_only"
          ? "Lobby set to Friends-Only."
          : "Lobby set to Invite Code Join."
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

      const result = await desktopApi.launchMatch({
        platform: s.selectedPlatform,
        transport: "p2p",
        mapUpk: s.selectedArena,
        mode: s.selectedMode,
        difficulty: s.selectedDifficulty,
        hardSubTier: s.selectedHardSubTier,
        mutators: s.matchMutators,
        blueBots: orderedBlueBots,
        orangeBots: orderedOrangeBots,
        blueBotCount: orderedBlueBots.length,
        orangeBotCount: orderedOrangeBots.length,
        launchBakkesMod: s.useBakkesModOffline,
        isSquad: isMultiPlayerSquad,
        hostTeam,
        allowedPeerIds,
      });

      set({
        inOfflineMatch: true,
        launching: false,
        launchPercent: 100,
        launchStage: "in_match",
        activeMatchInfo: result,
      });
      if (s.autoLowPowerInMatch) {
        get().setLowPowerMode(true);
      }

      // Broadcast MATCH_READY to squad friends using EXACT lineup assignments (Blue / Orange / Spectator)
      if (s.squad && s.squad.hostUserId === s.profile?.userId && signalingWs?.readyState === WebSocket.OPEN) {
        const teamAssignments: Record<string, TeamSlot> = {};
        for (const h of lineup.blueHumans) teamAssignments[h.userId] = "blue";
        for (const h of lineup.orangeHumans) teamAssignments[h.userId] = "orange";
        for (const h of lineup.spectators) teamAssignments[h.userId] = "spectator";
        signalingWs.send(
          JSON.stringify({
            type: "PUBLISH_HOST_MATCH",
            match: {
              ...result,
              teamAssignments,
            },
          })
        );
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
      const result = await desktopApi.launchMatch({
        platform: s.selectedPlatform,
        transport: "rockethost",
        mapUpk: opts.arena,
        mode: opts.mode,
        difficulty: opts.difficulty,
        hardSubTier: opts.hardSubTier,
        mutators: s.matchMutators,
        blueBots: opts.blueBots,
        orangeBots: opts.orangeBots,
        blueBotCount: opts.blueBots.length,
        orangeBotCount: opts.orangeBots.length,
        rocketHostServer: opts.serverAddress || s.selectedRocketHostServer,
        launchBakkesMod: s.useBakkesModOffline,
        isSquad: false,
        hostTeam: "blue",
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

  stopOfflineMatch: async () => {
    try {
      await desktopApi.stopMatch();
      if (get().squad && signalingWs?.readyState === WebSocket.OPEN) {
        signalingWs.send(JSON.stringify({ type: "END_MATCH" }));
      }
      set({
        inOfflineMatch: false,
        launching: false,
        launchStage: "idle",
        launchPercent: 0,
        launchMessage: "",
        activeMatchInfo: null,
      });
      get().setLowPowerMode(false);
      toast.info("Match ended. Returned to Kickoff Hub.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to stop match");
    }
  },
}));
