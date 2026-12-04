import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import * as flatbuffers from "flatbuffers";
import {
  CoreMessageTag,
  encodeConnectionSettings,
  encodeDisconnectSignal,
} from "./rlbotClient.ts";
import {
  calculateMmrDelta,
  getRankFromMmr,
  type PlaylistId,
  type RankTierFamily,
} from "../../src/lib/mmrEngine.ts";

export interface DecodedPlayerFrame {
  name: string;
  team: number;
  isBot: boolean;
  boost: number;
  isSupersonic: boolean;
  airState: number;
  locX: number;
  locY: number;
  locZ: number;
  speed: number;
  score: number;
  goals: number;
  ownGoals: number;
  assists: number;
  saves: number;
  shots: number;
  demolitions: number;
}

export interface DecodedGamePacket {
  secondsElapsed: number;
  gameTimeRemaining: number;
  isOvertime: boolean;
  matchPhase: number; // 0=Inactive, 1=Countdown, 2=Kickoff, 3=Active, 4=GoalScored, 5=Replay, 6=Paused, 7=Ended
  blueScore: number;
  orangeScore: number;
  ballX: number;
  ballY: number;
  ballZ: number;
  players: DecodedPlayerFrame[];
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

export interface MatchTelemetrySummary {
  matchId: string;
  timestamp: number;
  playlist: PlaylistId;
  mode: string;
  arena: string;
  won: boolean;
  blueScore: number;
  orangeScore: number;
  humanTeam: 0 | 1;
  isOvertime: boolean;
  durationSeconds: number;
  mmrBefore: number;
  mmrAfter: number;
  mmrDelta: number;
  mmrReason: string;
  opponentAvgMmr: number;
  opponents: string[];
  teammates: string[];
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

export interface CareerProfile {
  playlists: Record<PlaylistId, PlaylistCareerRecord>;
  seasonRewardTierIndex: number; // 0=Unranked, 1=Bronze..8=SSL
  seasonRewardWins: number; // 0..10 toward next tier
  tournamentWins: number;
  matchHistory: MatchTelemetrySummary[];
}

function readTableFieldOffset(bb: flatbuffers.ByteBuffer, tablePos: number, fieldIndex: number): number {
  const vtablePos = tablePos - bb.readInt32(tablePos);
  const vtableLen = bb.readInt16(vtablePos);
  const slot = 4 + fieldIndex * 2;
  if (slot >= vtableLen) return 0;
  return bb.readInt16(vtablePos + slot);
}

function readFbString(bb: flatbuffers.ByteBuffer, tablePos: number, fieldIndex: number): string {
  const off = readTableFieldOffset(bb, tablePos, fieldIndex);
  if (!off) return "";
  const strPos = tablePos + off + bb.readInt32(tablePos + off);
  const len = bb.readInt32(strPos);
  if (len <= 0 || strPos + 4 + len > bb.bytes().byteLength) return "";
  return Buffer.from(bb.bytes().subarray(strPos + 4, strPos + 4 + len)).toString("utf8");
}

/**
 * Bit-exact FlatBuffers decoder for RLBot v5 `CorePacket` -> `GamePacket` (tag = 2),
 * strictly matching `RLBot/flatbuffers-schema/schema/gamedata.fbs` & `corepacket.fbs`.
 */
export function decodeCoreGamePacket(flatbufBytes: Uint8Array): DecodedGamePacket | null {
  try {
    const bb = new flatbuffers.ByteBuffer(flatbufBytes);
    const rootPos = bb.readInt32(bb.position()) + bb.position();
    const msgTypeOff = readTableFieldOffset(bb, rootPos, 0);
    if (!msgTypeOff) return null;
    const msgType = bb.readUint8(rootPos + msgTypeOff);
    if (msgType !== CoreMessageTag.GamePacket) return null;

    const msgTableOff = readTableFieldOffset(bb, rootPos, 1);
    if (!msgTableOff) return null;
    const gpPos = rootPos + msgTableOff + bb.readInt32(rootPos + msgTableOff);

    // match_info (field 3)
    let secondsElapsed = 0;
    let gameTimeRemaining = 300;
    let isOvertime = false;
    let matchPhase = 0;
    const miOff = readTableFieldOffset(bb, gpPos, 3);
    if (miOff) {
      const miPos = gpPos + miOff + bb.readInt32(gpPos + miOff);
      const f0 = readTableFieldOffset(bb, miPos, 0);
      const f1 = readTableFieldOffset(bb, miPos, 1);
      const f2 = readTableFieldOffset(bb, miPos, 2);
      const f4 = readTableFieldOffset(bb, miPos, 4);
      if (f0) secondsElapsed = bb.readFloat32(miPos + f0);
      if (f1) gameTimeRemaining = bb.readFloat32(miPos + f1);
      if (f2) isOvertime = bb.readUint8(miPos + f2) !== 0;
      if (f4) matchPhase = bb.readUint8(miPos + f4);
    }

    // teams (field 4): vector of 8-byte TeamInfo structs { team_index: uint32, score: uint32 }
    let blueScore = 0;
    let orangeScore = 0;
    const teamsOff = readTableFieldOffset(bb, gpPos, 4);
    if (teamsOff) {
      const vecPos = gpPos + teamsOff + bb.readInt32(gpPos + teamsOff);
      const count = bb.readInt32(vecPos);
      const base = vecPos + 4;
      for (let i = 0; i < count; i++) {
        const teamIdx = bb.readUint32(base + i * 8);
        const sc = bb.readUint32(base + i * 8 + 4);
        if (teamIdx === 0) blueScore = sc;
        else if (teamIdx === 1) orangeScore = sc;
      }
    }

    // balls (field 2): vector of BallInfo table offsets; BallInfo.physics (field 0) is inline Physics struct
    let ballX = 0;
    let ballY = 0;
    let ballZ = 93;
    const ballsOff = readTableFieldOffset(bb, gpPos, 2);
    if (ballsOff) {
      const vecPos = gpPos + ballsOff + bb.readInt32(gpPos + ballsOff);
      const count = bb.readInt32(vecPos);
      if (count > 0) {
        const b0Slot = vecPos + 4;
        const b0Pos = b0Slot + bb.readInt32(b0Slot);
        const physOff = readTableFieldOffset(bb, b0Pos, 0);
        if (physOff) {
          const p = b0Pos + physOff;
          ballX = bb.readFloat32(p);
          ballY = bb.readFloat32(p + 4);
          ballZ = bb.readFloat32(p + 8);
        }
      }
    }

    // players (field 0): vector of PlayerInfo table offsets
    const players: DecodedPlayerFrame[] = [];
    const playersOff = readTableFieldOffset(bb, gpPos, 0);
    if (playersOff) {
      const vecPos = gpPos + playersOff + bb.readInt32(gpPos + playersOff);
      const count = bb.readInt32(vecPos);
      for (let i = 0; i < count; i++) {
        const slot = vecPos + 4 + i * 4;
        const pPos = slot + bb.readInt32(slot);

        let locX = 0, locY = 0, locZ = 17, speed = 0;
        const physOff = readTableFieldOffset(bb, pPos, 0);
        if (physOff) {
          const pp = pPos + physOff;
          locX = bb.readFloat32(pp);
          locY = bb.readFloat32(pp + 4);
          locZ = bb.readFloat32(pp + 8);
          // velocity is after location (12B) + rotation (12B) = +24B
          const vx = bb.readFloat32(pp + 24);
          const vy = bb.readFloat32(pp + 28);
          const vz = bb.readFloat32(pp + 32);
          speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
        }

        let score = 0, goals = 0, ownGoals = 0, assists = 0, saves = 0, shots = 0, demolitions = 0;
        const scOff = readTableFieldOffset(bb, pPos, 1);
        if (scOff) {
          const sp = pPos + scOff;
          score = bb.readUint32(sp);
          goals = bb.readUint32(sp + 4);
          ownGoals = bb.readUint32(sp + 8);
          assists = bb.readUint32(sp + 12);
          saves = bb.readUint32(sp + 16);
          shots = bb.readUint32(sp + 20);
          demolitions = bb.readUint32(sp + 24);
        }

        const airOff = readTableFieldOffset(bb, pPos, 5);
        const supOff = readTableFieldOffset(bb, pPos, 8);
        const botOff = readTableFieldOffset(bb, pPos, 9);
        const teamOff = readTableFieldOffset(bb, pPos, 11);
        const boostOff = readTableFieldOffset(bb, pPos, 12);

        players.push({
          name: readFbString(bb, pPos, 10),
          team: teamOff ? bb.readUint32(pPos + teamOff) : 0,
          isBot: botOff ? bb.readUint8(pPos + botOff) !== 0 : false,
          boost: boostOff ? bb.readFloat32(pPos + boostOff) : 0,
          isSupersonic: supOff ? bb.readUint8(pPos + supOff) !== 0 : false,
          airState: airOff ? bb.readUint8(pPos + airOff) : 0,
          locX,
          locY,
          locZ,
          speed,
          score,
          goals,
          ownGoals,
          assists,
          saves,
          shots,
          demolitions,
        });
      }
    }

    return {
      secondsElapsed,
      gameTimeRemaining,
      isOvertime,
      matchPhase,
      blueScore,
      orangeScore,
      ballX,
      ballY,
      ballZ,
      players,
    };
  } catch {
    return null;
  }
}

export function generateWeakPointDiagnostics(
  metrics: MatchTelemetrySummary["metrics"],
  scoreboard: MatchTelemetrySummary["scoreboard"],
  concededGoals: number,
  hadTeammates: boolean
): { weakPoints: WeakPointDiagnosis[]; pillars: MatchTelemetrySummary["pillars"] } {
  const weakPoints: WeakPointDiagnosis[] = [];

  if (metrics.zeroBoostPct >= 16) {
    weakPoints.push({
      id: "boost_starved",
      category: "boost",
      severity: metrics.zeroBoostPct >= 24 ? "critical" : "moderate",
      title: "Boost Starvation on Rotations",
      measuredStat: `${metrics.zeroBoostPct.toFixed(1)}% of match at 0 boost`,
      targetStat: "< 12.0%",
      explanation: `You spent ${metrics.zeroBoostPct.toFixed(1)}% of active play completely out of boost, forcing slow recoveries and missed saves.`,
      drill: "Chain 3 small 12-boost pads through midfield lanes instead of driving all the way to empty corner 100s.",
    });
  } else if (metrics.fullBoostPct >= 22) {
    weakPoints.push({
      id: "boost_hoarding",
      category: "boost",
      severity: "moderate",
      title: "Over-Holding 100 Boost",
      measuredStat: `${metrics.fullBoostPct.toFixed(1)}% of match stuck at 100 boost`,
      targetStat: "< 15.0%",
      explanation: `You held a full tank for ${metrics.fullBoostPct.toFixed(1)}% of play, leaving speed and early challenges on the table.`,
      drill: "Feather 15–25 boost to reach supersonic early on transitions, then refill on small pads.",
    });
  }

  if (metrics.overcommitsLeadingToGoals >= 1) {
    weakPoints.push({
      id: "overcommit_goals",
      category: "positioning",
      severity: metrics.overcommitsLeadingToGoals >= 2 ? "critical" : "moderate",
      title: "Overcommits Leading Directly to Conceded Goals",
      measuredStat: `${metrics.overcommitsLeadingToGoals} of ${Math.max(1, concededGoals)} goals conceded`,
      targetStat: "0 overcommit goals",
      explanation: `Opponent scored ${metrics.overcommitsLeadingToGoals} time(s) while your car was pushed deep past midfield behind the play.`,
      drill: "As last man, shadow-defend from backpost instead of diving at low-percentage offensive 50/50s.",
    });
  }

  if (metrics.kickoffGoalsConceded >= 1) {
    weakPoints.push({
      id: "kickoff_conceded",
      category: "kickoff",
      severity: metrics.kickoffGoalsConceded >= 2 ? "critical" : "moderate",
      title: "Kickoff Goals Conceded",
      measuredStat: `${metrics.kickoffGoalsConceded} goal(s) conceded within 6s of kickoff`,
      targetStat: "0 kickoff goals",
      explanation: `You lost immediate kickoff control leading to ${metrics.kickoffGoalsConceded} quick goal(s) before recovering to net.`,
      drill: "Hit the center of the ball slightly below the equator on kickoff and hold ~12 boost for your recovery flip.",
    });
  }

  if (hadTeammates && metrics.doubleCommitPct >= 14) {
    weakPoints.push({
      id: "double_commit",
      category: "teamplay",
      severity: metrics.doubleCommitPct >= 22 ? "critical" : "moderate",
      title: "Teammate Spacing & Double-Commits",
      measuredStat: `${metrics.doubleCommitPct.toFixed(1)}% within 750uu of a teammate`,
      targetStat: "< 10.0%",
      explanation: `You overlapped tightly with a teammate for ${metrics.doubleCommitPct.toFixed(1)}% of active play, leaving the opposite lane and net unguarded.`,
      drill: "Keep at least one midfield quadrant of separation from the first man and rotate to the far post.",
    });
  }

  if (metrics.slowPct >= 28 || metrics.avgSpeedUu < 1150) {
    weakPoints.push({
      id: "low_momentum",
      category: "speed",
      severity: metrics.slowPct >= 38 ? "critical" : "moderate",
      title: "Momentum Drops & Hesitation",
      measuredStat: `${metrics.avgSpeedUu} uu/s avg (${metrics.slowPct.toFixed(1)}% slow)`,
      targetStat: "> 1,350 uu/s (< 20% slow)",
      explanation: `Your average speed dropped to ${metrics.avgSpeedUu} uu/s with ${metrics.slowPct.toFixed(1)}% of play spent under 600 uu/s.`,
      drill: "Use wavedashes off walls and wide curved turns instead of braking to a dead stop before challenges.",
    });
  }

  if (scoreboard.shots >= 4 && metrics.shotAccuracyPct < 25) {
    weakPoints.push({
      id: "shot_conversion",
      category: "shooting",
      severity: "moderate",
      title: "Low Shot Conversion Rate",
      measuredStat: `${scoreboard.goals}/${scoreboard.shots} shots converted (${metrics.shotAccuracyPct.toFixed(0)}%)`,
      targetStat: "> 30% conversion",
      explanation: `You generated ${scoreboard.shots} shots on target but converted ${scoreboard.goals}, letting defenders farm easy saves.`,
      drill: "Aim top-corner or low far-post with power-slide cuts rather than shooting straight into the goalie.",
    });
  }

  if (weakPoints.length === 0) {
    weakPoints.push({
      id: "clean_match",
      category: "positioning",
      severity: "strength",
      title: "Disciplined Boost, Spacing & Defensive Shape",
      measuredStat: `${metrics.avgBoost.toFixed(0)} avg boost · ${metrics.avgSpeedUu} uu/s · ${scoreboard.saves} saves`,
      targetStat: "Maintain & raise pace",
      explanation: "Zero critical boost-starvation, overcommit, or kickoff leaks detected in this match's telemetry.",
      drill: "Push higher-rank lobbies or practice earlier aerial challenges to keep climbing MMR.",
    });
  }

  const clamp100 = (n: number) => Math.max(15, Math.min(99, Math.round(n)));
  const pillars = {
    boost: clamp100(95 - metrics.zeroBoostPct * 1.9 - Math.max(0, metrics.fullBoostPct - 15) * 0.9),
    speed: clamp100(50 + (metrics.avgSpeedUu - 900) * 0.045 + metrics.supersonicPct * 0.6 - metrics.slowPct * 0.5),
    positioning: clamp100(
      92 - metrics.overcommitsLeadingToGoals * 16 - (hadTeammates ? metrics.doubleCommitPct * 1.1 : 0)
    ),
    defense: clamp100(86 + scoreboard.saves * 6 - concededGoals * 8 - metrics.overcommitsLeadingToGoals * 10),
    offense: clamp100(60 + scoreboard.goals * 11 + scoreboard.assists * 6 + metrics.shotAccuracyPct * 0.25),
    kickoffs: clamp100(94 - metrics.kickoffGoalsConceded * 24),
  };

  return { weakPoints, pillars };
}

function getCareerFilePath(): string {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const dir = path.join(localAppData, "KickoffHub");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "career.json");
}

function createDefaultPlaylistRecord(mmr = 600): PlaylistCareerRecord {
  return { mmr, peakMmr: mmr, wins: 0, losses: 0, matchesPlayed: 0, winStreak: 0 };
}

export function createDefaultCareerProfile(startingMmr = 600): CareerProfile {
  return {
    playlists: {
      ranked_1v1: createDefaultPlaylistRecord(startingMmr),
      ranked_2v2: createDefaultPlaylistRecord(startingMmr),
      ranked_3v3: createDefaultPlaylistRecord(startingMmr),
      casual_1v1: createDefaultPlaylistRecord(startingMmr),
      casual_2v2: createDefaultPlaylistRecord(startingMmr),
      casual_3v3: createDefaultPlaylistRecord(startingMmr),
      tournament: createDefaultPlaylistRecord(startingMmr),
    },
    seasonRewardTierIndex: 0,
    seasonRewardWins: 0,
    tournamentWins: 0,
    matchHistory: [],
  };
}

export function loadCareerProfile(): CareerProfile {
  const file = getCareerFilePath();
  if (!fs.existsSync(file)) return createDefaultCareerProfile(600);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<CareerProfile>;
    const def = createDefaultCareerProfile(600);
    return {
      playlists: { ...def.playlists, ...(parsed.playlists || {}) },
      seasonRewardTierIndex: Number(parsed.seasonRewardTierIndex ?? 0),
      seasonRewardWins: Number(parsed.seasonRewardWins ?? 0),
      tournamentWins: Number(parsed.tournamentWins ?? 0),
      matchHistory: Array.isArray(parsed.matchHistory) ? parsed.matchHistory.slice(0, 50) : [],
    };
  } catch {
    return createDefaultCareerProfile(600);
  }
}

export function saveCareerProfile(profile: CareerProfile): void {
  const file = getCareerFilePath();
  fs.writeFileSync(file, JSON.stringify(profile, null, 2), "utf8");
}

const FAMILY_TO_REWARD_INDEX: Record<RankTierFamily, number> = {
  Unranked: 0,
  Bronze: 1,
  Silver: 2,
  Gold: 3,
  Platinum: 4,
  Diamond: 5,
  Champion: 6,
  "Grand Champion": 7,
  "Supersonic Legend": 8,
};

export function recordCompletedMatchInCareer(summary: MatchTelemetrySummary): CareerProfile {
  const career = loadCareerProfile();
  const pl = career.playlists[summary.playlist] || createDefaultPlaylistRecord(600);
  pl.mmr = summary.mmrAfter;
  pl.peakMmr = Math.max(pl.peakMmr, summary.mmrAfter);
  pl.matchesPlayed += 1;
  if (summary.won) {
    pl.wins += 1;
    pl.winStreak += 1;
    // Authentic Rocket League Season Reward progression (10 wins per tier if current rank > reward tier)
    const currentRank = getRankFromMmr(pl.mmr);
    const rankRewardIdx = FAMILY_TO_REWARD_INDEX[currentRank.family] ?? 0;
    if (!summary.playlist.startsWith("casual") && rankRewardIdx > career.seasonRewardTierIndex) {
      career.seasonRewardWins += 1;
      if (career.seasonRewardWins >= 10) {
        career.seasonRewardTierIndex = Math.min(8, career.seasonRewardTierIndex + 1);
        career.seasonRewardWins = 0;
      }
    }
  } else {
    pl.losses += 1;
    pl.winStreak = 0;
  }
  career.playlists[summary.playlist] = pl;
  career.matchHistory = [summary, ...career.matchHistory].slice(0, 40);
  saveCareerProfile(career);
  return career;
}

export interface TelemetrySessionMeta {
  playlist: PlaylistId;
  mode: string;
  arena: string;
  playerMmr: number;
  opponentAvgMmr: number;
  opponents: string[];
  teammates: string[];
  tournamentId?: string;
  tournamentMatchId?: string;
}

/**
 * Passive, read-only RLBot v5 TCP GamePacket observer.
 * Collects 100% real live physics & scoreboard telemetry while the user plays Rocket League,
 * and triggers exact post-match MMR & Weak-Point Coach reporting when MatchPhase === Ended (7).
 */
export class LiveMatchTelemetryObserver {
  private sock: net.Socket | null = null;
  private rxBuf: Buffer = Buffer.alloc(0);
  private active = false;
  private finished = false;
  private meta: TelemetrySessionMeta | null = null;
  private onMatchCompleted?: (summary: MatchTelemetrySummary, career: CareerProfile) => void;

  // Live accumulators
  private lastSampleTs = 0;
  private samples = 0;
  private boostSum = 0;
  private zeroBoostSamples = 0;
  private fullBoostSamples = 0;
  private speedSum = 0;
  private supersonicSamples = 0;
  private slowSamples = 0;
  private airborneSamples = 0;
  private defSamples = 0;
  private midSamples = 0;
  private offSamples = 0;
  private ballDistSum = 0;
  private doubleCommitSamples = 0;
  private hadTeammates = false;

  private lastOppScore = 0;
  private lastKickoffSec = 0;
  private overcommitsLeadingToGoals = 0;
  private kickoffGoalsConceded = 0;
  private lastHumanState: { y: number; team: 0 | 1; boost: number } | null = null;
  private latestPacket: DecodedGamePacket | null = null;

  start(
    meta: TelemetrySessionMeta,
    onMatchCompleted: (summary: MatchTelemetrySummary, career: CareerProfile) => void
  ) {
    this.stop();
    this.meta = meta;
    this.onMatchCompleted = onMatchCompleted;
    this.active = true;
    this.finished = false;
    this.resetAccumulators();

    const sock = net.createConnection({ host: "127.0.0.1", port: 23234 });
    this.sock = sock;

    sock.once("connect", () => {
      // Passive read-only observer (agentId = "", closeBetweenMatches = false)
      sock.write(encodeConnectionSettings("", false, false, false));
    });

    sock.on("data", (chunk) => {
      if (!this.active || this.finished) return;
      this.rxBuf = Buffer.concat([this.rxBuf, chunk]);
      while (this.rxBuf.length >= 2) {
        const len = this.rxBuf.readUInt16BE(0);
        if (this.rxBuf.length < 2 + len) break;
        const payload = this.rxBuf.subarray(2, 2 + len);
        this.rxBuf = this.rxBuf.subarray(2 + len);
        const gp = decodeCoreGamePacket(payload);
        if (gp) this.ingestPacket(gp);
      }
    });

    sock.on("error", () => {
      // RLBotServer may have closed; ignore quietly
    });
  }

  private resetAccumulators() {
    this.rxBuf = Buffer.alloc(0);
    this.lastSampleTs = 0;
    this.samples = 0;
    this.boostSum = 0;
    this.zeroBoostSamples = 0;
    this.fullBoostSamples = 0;
    this.speedSum = 0;
    this.supersonicSamples = 0;
    this.slowSamples = 0;
    this.airborneSamples = 0;
    this.defSamples = 0;
    this.midSamples = 0;
    this.offSamples = 0;
    this.ballDistSum = 0;
    this.doubleCommitSamples = 0;
    this.hadTeammates = false;
    this.lastOppScore = 0;
    this.lastKickoffSec = 0;
    this.overcommitsLeadingToGoals = 0;
    this.kickoffGoalsConceded = 0;
    this.lastHumanState = null;
    this.latestPacket = null;
  }

  private ingestPacket(gp: DecodedGamePacket) {
    this.latestPacket = gp;
    const human = gp.players.find((p) => !p.isBot) || null;

    if (gp.matchPhase === 2) {
      this.lastKickoffSec = gp.secondsElapsed;
    }

    if (human) {
      const humanTeam: 0 | 1 = human.team === 1 ? 1 : 0;
      const oppScore = humanTeam === 0 ? gp.orangeScore : gp.blueScore;

      // Detect opponent goal conceded
      if (oppScore > this.lastOppScore) {
        this.lastOppScore = oppScore;
        if (gp.secondsElapsed - this.lastKickoffSec <= 6.5) {
          this.kickoffGoalsConceded += 1;
        }
        if (this.lastHumanState) {
          // For Blue (0), offensive half is Y > +600; for Orange (1), offensive half is Y < -600
          const pushedUpfield =
            this.lastHumanState.team === 0
              ? this.lastHumanState.y > 600
              : this.lastHumanState.y < -600;
          if (pushedUpfield) {
            this.overcommitsLeadingToGoals += 1;
          }
        }
      }

      // Sample active gameplay at ~12Hz (lightweight, <0.2% CPU)
      if ((gp.matchPhase === 2 || gp.matchPhase === 3) && gp.secondsElapsed - this.lastSampleTs >= 0.08) {
        this.lastSampleTs = gp.secondsElapsed;
        this.samples += 1;
        this.boostSum += human.boost;
        if (human.boost <= 1) this.zeroBoostSamples += 1;
        if (human.boost >= 99) this.fullBoostSamples += 1;
        this.speedSum += human.speed;
        if (human.isSupersonic || human.speed >= 2200) this.supersonicSamples += 1;
        if (human.speed < 600) this.slowSamples += 1;
        if (human.locZ > 150 || human.airState === 4) this.airborneSamples += 1;

        // Normalize Y so negative = own defensive third, positive = opponent offensive third
        const normY = humanTeam === 0 ? human.locY : -human.locY;
        if (normY < -1700) this.defSamples += 1;
        else if (normY > 1700) this.offSamples += 1;
        else this.midSamples += 1;

        const dx = human.locX - gp.ballX;
        const dy = human.locY - gp.ballY;
        const dz = human.locZ - gp.ballZ;
        this.ballDistSum += Math.sqrt(dx * dx + dy * dy + dz * dz);

        const mates = gp.players.filter((p) => p !== human && p.team === human.team);
        if (mates.length > 0) {
          this.hadTeammates = true;
          const tooClose = mates.some((m) => {
            const mdx = human.locX - m.locX;
            const mdy = human.locY - m.locY;
            return Math.sqrt(mdx * mdx + mdy * mdy) < 750;
          });
          if (tooClose) this.doubleCommitSamples += 1;
        }

        this.lastHumanState = { y: human.locY, team: humanTeam, boost: human.boost };
      }
    }

    // MatchPhase.Ended === 7 (and require at least 15 real gameplay samples so bootstrap matches never count!)
    if (gp.matchPhase === 7 && this.samples >= 15 && !this.finished) {
      this.finalizeMatch(gp);
    }
  }

  private finalizeMatch(gp: DecodedGamePacket) {
    if (!this.meta || this.finished) return;
    this.finished = true;

    const human = gp.players.find((p) => !p.isBot) || null;
    const humanTeam: 0 | 1 = human && human.team === 1 ? 1 : 0;
    const myScore = humanTeam === 0 ? gp.blueScore : gp.orangeScore;
    const oppScore = humanTeam === 0 ? gp.orangeScore : gp.blueScore;
    const won = myScore > oppScore;

    const careerBefore = loadCareerProfile();
    const plBefore = careerBefore.playlists[this.meta.playlist];
    const mmrBefore = plBefore?.mmr ?? this.meta.playerMmr;
    const isCasual = this.meta.playlist.startsWith("casual");

    const mmrRes = calculateMmrDelta({
      playerMmr: mmrBefore,
      opponentMmr: this.meta.opponentAvgMmr,
      won,
      goalsFor: myScore,
      goalsAgainst: oppScore,
      isCasual,
      matchesPlayed: plBefore?.matchesPlayed ?? 0,
      isOvertime: gp.isOvertime,
    });

    const n = Math.max(1, this.samples);
    const scoreboard = {
      score: human?.score ?? 0,
      goals: human?.goals ?? 0,
      assists: human?.assists ?? 0,
      saves: human?.saves ?? 0,
      shots: human?.shots ?? 0,
      demos: human?.demolitions ?? 0,
      ownGoals: human?.ownGoals ?? 0,
    };

    const shotAccuracyPct =
      scoreboard.shots > 0 ? Math.min(100, (scoreboard.goals / scoreboard.shots) * 100) : 0;

    const metrics: MatchTelemetrySummary["metrics"] = {
      samplesCollected: this.samples,
      avgBoost: Math.round((this.boostSum / n) * 10) / 10,
      zeroBoostPct: Math.round((this.zeroBoostSamples / n) * 1000) / 10,
      fullBoostPct: Math.round((this.fullBoostSamples / n) * 1000) / 10,
      avgSpeedUu: Math.round(this.speedSum / n),
      supersonicPct: Math.round((this.supersonicSamples / n) * 1000) / 10,
      slowPct: Math.round((this.slowSamples / n) * 1000) / 10,
      airbornePct: Math.round((this.airborneSamples / n) * 1000) / 10,
      defensiveThirdPct: Math.round((this.defSamples / n) * 1000) / 10,
      midfieldPct: Math.round((this.midSamples / n) * 1000) / 10,
      offensiveThirdPct: Math.round((this.offSamples / n) * 1000) / 10,
      avgBallDistUu: Math.round(this.ballDistSum / n),
      doubleCommitPct: Math.round((this.doubleCommitSamples / n) * 1000) / 10,
      overcommitsLeadingToGoals: this.overcommitsLeadingToGoals,
      kickoffGoalsConceded: this.kickoffGoalsConceded,
      shotAccuracyPct: Math.round(shotAccuracyPct * 10) / 10,
    };

    const { weakPoints, pillars } = generateWeakPointDiagnostics(
      metrics,
      scoreboard,
      oppScore,
      this.hadTeammates
    );

    const summary: MatchTelemetrySummary = {
      matchId: `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      playlist: this.meta.playlist,
      mode: this.meta.mode,
      arena: this.meta.arena,
      won,
      blueScore: gp.blueScore,
      orangeScore: gp.orangeScore,
      humanTeam,
      isOvertime: gp.isOvertime,
      durationSeconds: Math.max(1, Math.round(gp.secondsElapsed)),
      mmrBefore,
      mmrAfter: mmrRes.newMmr,
      mmrDelta: mmrRes.delta,
      mmrReason: mmrRes.reason,
      opponentAvgMmr: this.meta.opponentAvgMmr,
      opponents: this.meta.opponents,
      teammates: this.meta.teammates,
      scoreboard,
      metrics,
      pillars,
      weakPoints,
      tournamentId: this.meta.tournamentId,
      tournamentMatchId: this.meta.tournamentMatchId,
    };

    const updatedCareer = recordCompletedMatchInCareer(summary);
    this.onMatchCompleted?.(summary, updatedCareer);
    this.stop();
  }

  getLiveSnapshot(): DecodedGamePacket | null {
    return this.latestPacket;
  }

  stop() {
    this.active = false;
    if (this.sock) {
      try {
        this.sock.write(encodeDisconnectSignal());
        this.sock.end();
      } catch {
        this.sock.destroy();
      }
      this.sock = null;
    }
  }
}
