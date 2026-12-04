export type HubTab = "match" | "public" | "garage";
export type TeamCount = 1 | 2 | 3 | 4;
export type GameMode = `${TeamCount}v${TeamCount}`;

export function parseModeSizes(mode: string): { blueSize: TeamCount; orangeSize: TeamCount } {
  const m = /^([1-4])v([1-4])$/i.exec((mode || "3v3").trim());
  const b = (m ? Number(m[1]) : 3) as TeamCount;
  const o = (m ? Number(m[2]) : 3) as TeamCount;
  return { blueSize: b, orangeSize: o };
}

export function formatMode(blueSize: number, orangeSize: number): GameMode {
  const clamp = (n: number) => Math.max(1, Math.min(4, Math.round(n))) as TeamCount;
  return `${clamp(blueSize)}v${clamp(orangeSize)}`;
}
export type DifficultyTier = "easy" | "medium" | "hard";
export type HardSubTier = "gc" | "ssl";
export type TransportMode = "rockethost" | "p2p";
export type TeamSlot = "blue" | "orange" | "spectator";
export type KickoffPadId =
  | "left_diagonal"
  | "right_diagonal"
  | "left_back"
  | "right_back"
  | "far_back";
export type PresenceStatus = "offline" | "online_hub" | "in_lobby" | "voting" | "in_match";
export type LauncherPlatform = "steam" | "epic" | "heroic" | "legendary";
export type SquadPrivacy = "invite_only" | "friends_only" | "code_join";

export interface MatchMutators {
  matchLength: "FiveMinutes" | "TenMinutes" | "TwentyMinutes" | "Unlimited";
  boostAmount: "NormalBoost" | "UnlimitedBoost" | "SlowRecharge" | "RapidRecharge";
  gameSpeed: "Default" | "SloMo" | "TimeWarp";
  maxScore: "Unlimited" | "ThreeGoals" | "FiveGoals" | "TenGoals";
  skipReplays: boolean;
}

export interface DetectedInstall {
  platform: "steam" | "epic" | "custom";
  exePath: string;
  installDir: string;
  hasEacSibling: boolean;
}

export interface ProcessSafetyReport {
  safeToLaunchOffline: boolean;
  eacRunning: boolean;
  onlineRlRunning: boolean;
  offlineRlbotRunning: boolean;
  blockingProcesses: Array<{ pid: number; name: string; reason: string }>;
  offlinePid: number | null;
}

export interface ComponentStatus {
  id: "rlbot_server" | "pytorch_archive" | "botpack" | "bakkesmod";
  name: string;
  installed: boolean;
  version: string | null;
  installPath: string;
  sizeHintMb: number;
  requiredFor: "all" | "local_host" | "optional";
  description: string;
}

export interface ProvisioningSnapshot {
  rlbotRoot: string;
  fastJoinReady: boolean;
  localHostReady: boolean;
  bakkesModReady: boolean;
  components: ComponentStatus[];
}

export interface ProvisionProgressEvent {
  componentId: ComponentStatus["id"];
  stage: "fetching_release" | "downloading" | "verifying" | "extracting" | "complete" | "error";
  percent: number;
  message: string;
  bytesDone?: number;
  bytesTotal?: number;
}

export interface HardwareAdvice {
  cpuModel: string;
  logicalCores: number;
  totalRamGb: number;
  local3v3Tier: "optimal" | "moderate" | "recommend_cloud";
  processMemoryMb: number;
  recommendedEngine: TransportMode;
  note: string;
}

export interface DiscoveredBot {
  id: string;
  name: string;
  agentId: string;
  configPath: string;
  developer: string;
  description: string;
  funFact: string;
  language: string;
  tags: string[];
  supportedModes?: Array<"1v1" | "2v2" | "3v3">;
  mechanics?: string[];
  excludedFromDefaults?: boolean;
  hivemind: boolean;
  tier: DifficultyTier;
  subTier: "diamond" | "champ" | "gc" | "ssl";
  cpuCost: "low" | "medium" | "high";
  requiresFiveMinMatch: boolean;
  source: "local" | "rockethost";
}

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
  supportedModes?: Array<"1v1" | "2v2" | "3v3">;
  mechanics?: string[];
  tier: DifficultyTier;
  subTier: "diamond" | "champ" | "gc" | "ssl";
}

export interface UserProfile {
  userId: string;
  displayName: string;
  friendCode: string;
  discordHandle?: string;
  avatarColor: string;
}

export interface FriendView {
  userId: string;
  displayName: string;
  friendCode: string;
  discordHandle?: string;
  avatarColor: string;
  status: PresenceStatus;
  squadId: string | null;
  inviteCode: string | null;
  squadSize: number;
  activitySummary: string;
}

export interface SquadVote {
  mode: GameMode;
  difficulty: DifficultyTier;
  hardSubTier: HardSubTier;
  arena: string;
  transport: TransportMode;
  preferredBot?: string;
}

export interface SquadMember {
  userId: string;
  displayName: string;
  friendCode: string;
  avatarColor: string;
  ready: boolean;
  team: TeamSlot;
  vote?: SquadVote;
}

export interface RLLobbyListing {
  id: string;
  name: string;
  map: string;
  description: string;
  playerCount: number;
  players: string[];
  hasPassword: boolean;
  ipAddress: string;
  port: number;
  secondsSinceUpdate: number;
}

export interface SquadMatchLoadState {
  overallPercent: number;
  loadedCount: number;
  totalCount: number;
  allLoaded: boolean;
  perMember: Array<{
    userId: string;
    displayName: string;
    progress: number;
    loaded: boolean;
    stage: string;
  }>;
}

export interface SquadState {
  squadId: string;
  inviteCode: string;
  hostUserId: string;
  leaderName?: string;
  privacy?: SquadPrivacy;
  invitedUserIds?: string[];
  status: "lobby" | "voting" | "launching" | "in_match";
  tieBreakMode: "random" | "host";
  members: SquadMember[];
  matchConfig?: {
    mode?: GameMode;
    difficulty?: DifficultyTier;
    hardSubTier?: HardSubTier;
    arena?: string;
    transport?: TransportMode;
    fillTeammateBots?: boolean;
    customBlueBots?: string[];
    customOrangeBots?: string[];
    kickoffSlots?: Record<string, KickoffPadId>;
    mutators?: Partial<MatchMutators>;
  } | null;
  tally: {
    mode: GameMode;
    difficulty: DifficultyTier;
    hardSubTier: HardSubTier;
    arena: string;
    transport: TransportMode;
    preferredBot?: string;
    wasTieBreak: boolean;
    modeCounts: Record<string, number>;
    difficultyCounts: Record<DifficultyTier, number>;
  };
  lockedResult: {
    mode: GameMode;
    difficulty: DifficultyTier;
    hardSubTier: HardSubTier;
    arena: string;
    transport: TransportMode;
    wasTieBreak: boolean;
  } | null;
  matchLoad?: SquadMatchLoadState | null;
}

export interface IncomingInvite {
  fromUserId: string;
  fromDisplayName: string;
  squadId: string;
  inviteCode: string;
  memberCount: number;
}
