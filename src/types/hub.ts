export type HubTab = "match" | "workshop" | "tournaments" | "leaderboard" | "coach" | "public";
export type MatchLengthFormat = "long" | "short";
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
export type SquadPrivacy = "invite_only" | "friends_only" | "open" | "code_join";

export interface MatchMutators {
  matchLength: "FiveMinutes" | "TenMinutes" | "TwentyMinutes" | "Unlimited";
  maxScore: "Unlimited" | "OneGoal" | "ThreeGoals" | "FiveGoals" | "SevenGoals" | "TenGoals" | "TwentyGoals";
  overtime?: "Unlimited" | "FiveMaxFirstScore" | "FiveMaxRandomTeam";
  boostAmount: "NormalBoost" | "UnlimitedBoost" | "SlowRecharge" | "RapidRecharge" | "NoBoost";
  boostStrength?: "One" | "OneAndAHalf" | "Two" | "Five" | "Ten";
  gameSpeed: "Default" | "SloMo" | "TimeWarp";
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

export type AccountPlatform = "steam" | "epic";

export interface DetectedPlatformAccount {
  platform: AccountPlatform;
  platformId: string;
  platformHandle: string;
  accountName?: string;
  mostRecent: boolean;
  source: string;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  friendCode: string;
  discordHandle?: string;
  avatarColor: string;
  platform?: AccountPlatform;
  platformId?: string;
  platformHandle?: string;
  verified?: boolean;
}

export interface FriendLiveMatch {
  playlist: string;
  mode: string;
  matchFormat?: MatchLengthFormat;
  arena: string;
  blueScore: number;
  orangeScore: number;
  gameTimeRemaining: number;
  isOvertime: boolean;
  spectatable: boolean;
  hostUserId?: string;
  updatedAt: number;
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
  liveMatch?: FriendLiveMatch | null;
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

export type BotPlaystyle =
  | "Balanced"
  | "Aggressive Striker"
  | "Defensive Anchor"
  | "Demo / Disruptor"
  | "Mechanical Carry"
  | "Passing Playmaker";

export interface SquadQueueState {
  active: boolean;
  playlist: string;
  mode: GameMode;
  targetMmr: number;
  startedAt: number;
  phase: "searching" | "found";
}

export interface SquadActiveMatch {
  transport: TransportMode;
  mode: GameMode;
  matchFormat?: MatchLengthFormat;
  difficulty?: DifficultyTier;
  arena?: string;
  mapUpk?: string;
  playlist?: string;
  hostUserId?: string;
  matchId?: string;
  quickMatchId?: string;
  tournamentMatchId?: string;
  launchedAt?: number;
  waitForAllPlayers?: boolean;
  rocketHostAddress?: string;
  matchPassword?: string;
  rlExpectedPassword?: string;
  workshopMap?: {
    mapId?: string;
    bakkesMapId?: string;
    title: string;
    mapFileName?: string;
    stagedUpkName?: string;
    downloadUrl?: string;
    previewUrl?: string | null;
  };
  hostPublicUdp?: string;
  hostLanUdp?: string;
  sessionKeyB64?: string;
  teamAssignments?: Record<string, TeamSlot>;
  opponentAvgMmr?: number;
  blueBots?: string[];
  orangeBots?: string[];
  botNames?: string[];
  publishedAt?: number;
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
  activeMatch?: SquadActiveMatch | null;
  queueState?: SquadQueueState | null;
  matchLoad?: SquadMatchLoadState | null;
}

export interface IncomingInvite {
  fromUserId: string;
  fromDisplayName: string;
  fromFriendCode?: string;
  fromPlatform?: AccountPlatform;
  fromPlatformHandle?: string;
  squadId: string;
  inviteCode: string;
  memberCount: number;
}

export interface FriendRequestIncoming {
  requestId: string;
  fromUserId: string;
  fromDisplayName: string;
  fromFriendCode: string;
  fromAvatarColor: string;
  fromPlatform?: AccountPlatform;
  fromPlatformHandle?: string;
  createdAt: number;
}

export interface FriendRequestOutgoing {
  requestId: string;
  toUserId: string;
  toDisplayName: string;
  toFriendCode: string;
  toAvatarColor: string;
  toPlatform?: AccountPlatform;
  toPlatformHandle?: string;
  createdAt: number;
}

export interface TrackerMatchLog {
  score: string;
  won: boolean;
  opponent: string;
  arena: string;
  mode: string;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  rating: number;
  mmrDelta: number;
  mmrAfter: number;
  ts: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  friendCode: string;
  avatarColor: string;
  mmr1v1: number;
  mmr2v2: number;
  mmr3v3: number;
  peakMmr: number;
  wins: number;
  losses: number;
  tournamentWins: number;
  online: boolean;
  isBot: boolean;
  botEngine?: string;
  supportedModes?: Array<"1v1" | "2v2" | "3v3">;
  role?: string;
  consistency?: number | null;
  matches1v1?: number;
  matches2v2?: number;
  matches3v3?: number;
  goals?: number;
  assists?: number;
  saves?: number;
  shots?: number;
  recentMatches?: TrackerMatchLog[];
  mmrHistory?: number[];
  platform?: AccountPlatform;
  platformId?: string;
  platformHandle?: string;
  verified?: boolean;
  updatedAt: number;
}

export interface TournamentTeam {
  teamId: string;
  name: string;
  captainUserId: string;
  memberIds: string[];
  memberNames: string[];
  avgMmr: number;
  isBotTeam: boolean;
}

export interface TournamentMatch {
  matchId: string;
  round: number;
  slot: number;
  teamA: TournamentTeam | null;
  teamB: TournamentTeam | null;
  scoreA: number;
  scoreB: number;
  winnerTeamId: string | null;
  status: "pending" | "ready" | "completed";
}

export interface TournamentRecord {
  tournamentId: string;
  name: string;
  mode: "1v1" | "2v2" | "3v3";
  maxTeams: 4 | 8;
  hostUserId: string;
  hostName: string;
  status: "registration" | "in_progress" | "completed";
  createdAt: number;
  teams: TournamentTeam[];
  matches: TournamentMatch[];
  winnerTeam: TournamentTeam | null;
}

export interface WeakPointDiagnosis {
  id: string;
  category: "boost" | "positioning" | "speed" | "defense" | "shooting" | "kickoff" | "teamplay";
  severity: "critical" | "moderate" | "strength";
  title: string;
  measuredStat: string;
  targetStat: string;
  explanation: string;
  drill: string;
}

export type BotVoteVerdict = "fair" | "too_easy" | "too_hard" | "afk_broken";

export interface BotMmrUpdate {
  botId: string;
  gamertag: string;
  botEngine: string;
  team: 0 | 1;
  won: boolean;
  playlist: string;
  mmrBefore: number;
  mmrAfter: number;
  mmrDelta: number;
  role?: string;
  playstyle?: BotPlaystyle;
  consistency?: number;
  stoodStill?: boolean;
}

export interface MatchTelemetrySummary {
  matchId: string;
  timestamp: number;
  playlist: string;
  mode: string;
  matchFormat?: MatchLengthFormat;
  arena: string;
  won: boolean;
  blueScore: number;
  orangeScore: number;
  humanTeam: 0 | 1;
  isOvertime: boolean;
  endReason?: "normal" | "overtime" | "mercy_rule" | "forfeit";
  durationSeconds: number;
  mmrBefore: number;
  mmrAfter: number;
  mmrDelta: number;
  mmrReason: string;
  opponentAvgMmr: number;
  opponents: string[];
  teammates: string[];
  botMmrUpdates?: BotMmrUpdate[];
  scoreboard: {
    score: number;
    goals: number;
    assists: number;
    saves: number;
    shots: number;
    demos: number;
    ownGoals: number;
  };
  metrics: {
    samplesCollected: number;
    avgBoost: number;
    zeroBoostPct: number;
    fullBoostPct: number;
    avgSpeedUu: number;
    supersonicPct: number;
    slowPct: number;
    airbornePct: number;
    defensiveThirdPct: number;
    midfieldPct: number;
    offensiveThirdPct: number;
    avgBallDistUu: number;
    doubleCommitPct: number;
    overcommitsLeadingToGoals: number;
    kickoffGoalsConceded: number;
    shotAccuracyPct: number;
    saveRatePct?: number;
  };
  pillars: {
    boost: number;
    speed: number;
    positioning: number;
    defense: number;
    offense: number;
    kickoffs: number;
  };
  weakPoints: WeakPointDiagnosis[];
  tournamentId?: string;
  tournamentMatchId?: string;
}

export interface PlaylistCareerRecord {
  mmr: number;
  peakMmr: number;
  wins: number;
  losses: number;
  matchesPlayed: number;
  winStreak: number;
}

export interface LifetimeCareerStats {
  totalMatches: number;
  totalWins: number;
  totalLosses: number;
  totalGoals: number;
  totalAssists: number;
  totalSaves: number;
  totalShots: number;
  totalDemos: number;
  arenasPlayed: Record<string, number>;
}

export interface CareerProfile {
  seasonEpoch?: number;
  playlists: Record<string, PlaylistCareerRecord>;
  seasonRewardTierIndex: number;
  seasonRewardWins: number;
  tournamentWins: number;
  lifetimeStats?: LifetimeCareerStats;
  matchHistory: MatchTelemetrySummary[];
}
