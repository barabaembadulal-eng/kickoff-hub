import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import * as flatbuffers from "flatbuffers";
import {
  buildMatchIntegrityCommands,
  CoreMessageTag,
  encodeConnectionSettings,
  encodeDesiredGameStateConsoleCommands,
  encodeDisconnectSignal,
  encodeInitComplete,
  sanitizeUe3PlayerName,
} from "./rlbotClient.ts";
import {
  calculateMmrDelta,
  getHumanConsistencyForMmr,
  getRankFromMmr,
  type BotRole,
  type PlaylistId,
  type RankTierFamily,
} from "../../src/lib/mmrEngine.ts";
import { recordBotFeedback } from "./botHealth.ts";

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
  isUnlimitedTime: boolean;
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

export interface BotParticipantSpec {
  botId: string;
  gamertag: string;
  botEngine: string;
  team: 0 | 1;
  mmrBefore: number;
  consistency?: number;
  role?: BotRole;
  playstyle?: string;
}

export interface BotMmrUpdate {
  botId: string;
  gamertag: string;
  botEngine: string;
  team: 0 | 1;
  won: boolean;
  playlist: PlaylistId;
  mmrBefore: number;
  mmrAfter: number;
  mmrDelta: number;
  consistency?: number;
  role?: BotRole;
  goals?: number;
  assists?: number;
  saves?: number;
  shots?: number;
  score?: number;
  arena?: string;
  matchScore?: string;
  opponentLabel?: string;
  stoodStill?: boolean;
}

export interface MercyWarningEvent {
  blueScore: number;
  orangeScore: number;
  diff: number;
  humanLeading: boolean;
  message: string;
}

export interface MatchTelemetrySummary {
  matchId: string;
  timestamp: number;
  playlist: PlaylistId;
  mode: string;
  matchFormat?: "long" | "short";
  arena: string;
  won: boolean;
  blueScore: number;
  orangeScore: number;
  humanTeam: 0 | 1;
  isOvertime: boolean;
  endReason: "normal" | "overtime" | "mercy_rule" | "forfeit";
  durationSeconds: number;
  mmrBefore: number;
  mmrAfter: number;
  mmrDelta: number;
  mmrReason: string;
  opponentAvgMmr: number;
  opponents: string[];
  teammates: string[];
  botMmrUpdates: BotMmrUpdate[];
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
    saveRatePct: number;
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

export const CURRENT_SEASON_EPOCH = 2;

export interface CareerProfile {
  seasonEpoch?: number;
  playlists: Record<PlaylistId, PlaylistCareerRecord>;
  seasonRewardTierIndex: number; // 0=Unranked, 1=Bronze..8=SSL
  seasonRewardWins: number; // 0..10 toward next tier
  tournamentWins: number;
  lifetimeStats?: LifetimeCareerStats;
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

    // match_info (field 3): FlatBuffers omits fields equal to default 0/false, so start at true 0 defaults!
    let secondsElapsed = 0;
    let gameTimeRemaining = 0;
    let isOvertime = false;
    let isUnlimitedTime = false;
    let matchPhase = 0;
    const miOff = readTableFieldOffset(bb, gpPos, 3);
    if (miOff) {
      const miPos = gpPos + miOff + bb.readInt32(gpPos + miOff);
      const f0 = readTableFieldOffset(bb, miPos, 0);
      const f1 = readTableFieldOffset(bb, miPos, 1);
      const f2 = readTableFieldOffset(bb, miPos, 2);
      const f3 = readTableFieldOffset(bb, miPos, 3);
      const f4 = readTableFieldOffset(bb, miPos, 4);
      if (f0) secondsElapsed = bb.readFloat32(miPos + f0);
      if (f1) gameTimeRemaining = bb.readFloat32(miPos + f1);
      if (f2) isOvertime = bb.readUint8(miPos + f2) !== 0;
      if (f3) isUnlimitedTime = bb.readUint8(miPos + f3) !== 0;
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
      isUnlimitedTime,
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
  hadTeammates: boolean,
  playerMmr = 600
): { weakPoints: WeakPointDiagnosis[]; pillars: MatchTelemetrySummary["pillars"] } {
  const weakPoints: WeakPointDiagnosis[] = [];

  // Rank-calibrated real benchmarks (so a Gold player gets Platinum-step targets, not SSL targets!)
  const bench =
    playerMmr >= 1435
      ? { tier: "GC/SSL", zeroBoostMax: 10, avgBoostMin: 44, speedMin: 1480, slowMax: 18, supersonicMin: 24, shotAccMin: 34, saveRateMin: 55 }
      : playerMmr >= 1075
        ? { tier: "Champ", zeroBoostMax: 12, avgBoostMin: 40, speedMin: 1380, slowMax: 22, supersonicMin: 19, shotAccMin: 30, saveRateMin: 50 }
        : playerMmr >= 715
          ? { tier: "Plat/Diamond", zeroBoostMax: 14, avgBoostMin: 36, speedMin: 1260, slowMax: 26, supersonicMin: 15, shotAccMin: 27, saveRateMin: 45 }
          : { tier: "Bronze–Gold", zeroBoostMax: 16, avgBoostMin: 32, speedMin: 1160, slowMax: 30, supersonicMin: 11, shotAccMin: 24, saveRateMin: 40 };

  if (metrics.zeroBoostPct >= bench.zeroBoostMax) {
    weakPoints.push({
      id: "boost_starved",
      category: "boost",
      severity: metrics.zeroBoostPct >= bench.zeroBoostMax + 8 ? "critical" : "moderate",
      title: "Boost Starvation on Rotations",
      measuredStat: `${metrics.zeroBoostPct.toFixed(1)}% at 0 boost (${metrics.avgBoost.toFixed(0)} avg)`,
      targetStat: `< ${bench.zeroBoostMax}.0% (${bench.tier})`,
      explanation: `You ran completely dry for ${metrics.zeroBoostPct.toFixed(1)}% of play (avg ${metrics.avgBoost.toFixed(0)} boost). Empty tanks force late challenges and prevent aerial saves.`,
      drill: "Drive over the 3-pad midfield curve (36 boost) on every back-rotation instead of leaving the play for corner 100s.",
    });
  } else if (metrics.fullBoostPct >= 22) {
    weakPoints.push({
      id: "boost_hoarding",
      category: "boost",
      severity: "moderate",
      title: "Holding 100 Boost Too Long",
      measuredStat: `${metrics.fullBoostPct.toFixed(1)}% spent at 100 boost`,
      targetStat: "< 15.0%",
      explanation: `You sat at full boost for ${metrics.fullBoostPct.toFixed(1)}% of active play — meaning you stayed slow when you could have taken earlier pressure or beat opponents to 50/50s.`,
      drill: "Spend 15–25 boost to hit supersonic immediately after winning possession, then top up on small pads.",
    });
  } else if (metrics.avgBoost >= bench.avgBoostMin && metrics.zeroBoostPct < bench.zeroBoostMax - 2) {
    weakPoints.push({
      id: "boost_discipline_strength",
      category: "boost",
      severity: "strength",
      title: "Strong Boost Management",
      measuredStat: `${metrics.avgBoost.toFixed(0)} avg boost · ${metrics.zeroBoostPct.toFixed(1)}% empty`,
      targetStat: `> ${bench.avgBoostMin} avg (${bench.tier})`,
      explanation: "You consistently stayed fueled through rotations without over-hoarding, keeping boost ready for recoveries and shots.",
      drill: "Keep chaining small pads while staying closer to the play to convert possession into faster attacks.",
    });
  }

  if (metrics.overcommitsLeadingToGoals >= 1) {
    weakPoints.push({
      id: "overcommit_goals",
      category: "positioning",
      severity: metrics.overcommitsLeadingToGoals >= 2 ? "critical" : "moderate",
      title: "Overcommits Leading Directly to Conceded Goals",
      measuredStat: `${metrics.overcommitsLeadingToGoals} of ${Math.max(1, concededGoals)} conceded`,
      targetStat: "0 overcommit goals",
      explanation: `Opponent scored ${metrics.overcommitsLeadingToGoals} time(s) while you were pushed deep in the offensive half behind the ball.`,
      drill: "When an opponent controls the ball cleanly, fake-challenge and shadow backpost instead of flipping into low-percentage 50/50s.",
    });
  }

  if (metrics.kickoffGoalsConceded >= 1) {
    weakPoints.push({
      id: "kickoff_conceded",
      category: "kickoff",
      severity: metrics.kickoffGoalsConceded >= 2 ? "critical" : "moderate",
      title: "Kickoff Goals Conceded",
      measuredStat: `${metrics.kickoffGoalsConceded} conceded within 6s of kickoff`,
      targetStat: "0 kickoff goals",
      explanation: `You conceded ${metrics.kickoffGoalsConceded} quick goal(s) right off kickoff before recovering back to net.`,
      drill: "Stay centered between the ball and your own goal on contact, flip through the middle, and keep ~12 boost to recover.",
    });
  }

  if (hadTeammates && metrics.doubleCommitPct >= 14) {
    weakPoints.push({
      id: "double_commit",
      category: "teamplay",
      severity: metrics.doubleCommitPct >= 22 ? "critical" : "moderate",
      title: "Teammate Spacing & Double-Commits",
      measuredStat: `${metrics.doubleCommitPct.toFixed(1)}% within 750uu of teammate`,
      targetStat: "< 10.0%",
      explanation: `You overlapped tightly with a teammate for ${metrics.doubleCommitPct.toFixed(1)}% of active play, leaving the weak side and net open.`,
      drill: "Stay one field zone behind or across from your first man so you can collect midfield rebounds or protect net.",
    });
  }

  if (metrics.slowPct >= bench.slowMax || metrics.avgSpeedUu < bench.speedMin) {
    weakPoints.push({
      id: "low_momentum",
      category: "speed",
      severity: metrics.slowPct >= bench.slowMax + 10 ? "critical" : "moderate",
      title: "Momentum Drops & Hesitation",
      measuredStat: `${metrics.avgSpeedUu} uu/s avg · ${metrics.slowPct.toFixed(1)}% slow`,
      targetStat: `> ${bench.speedMin} uu/s (< ${bench.slowMax}% slow)`,
      explanation: `Average speed sat at ${metrics.avgSpeedUu} uu/s (${metrics.slowPct.toFixed(1)}% under 600 uu/s). Stopping dead costs 1–2 seconds on every challenge.`,
      drill: "Hold powerslide on tight turns, use single diagonal flips when moving across midfield, and land with all 4 wheels aligned.",
    });
  } else if (metrics.supersonicPct >= bench.supersonicMin && metrics.avgSpeedUu >= bench.speedMin + 100) {
    weakPoints.push({
      id: "high_pace_strength",
      category: "speed",
      severity: "strength",
      title: "High Recovery Pace & Momentum",
      measuredStat: `${metrics.avgSpeedUu} uu/s · ${metrics.supersonicPct.toFixed(1)}% supersonic`,
      targetStat: `> ${bench.speedMin} uu/s (${bench.tier})`,
      explanation: `You kept strong car speed throughout the match without stalling out in rotations.`,
      drill: "Pair your speed with controlled soft first touches so fast rotations turn into threatening dribbles and shots.",
    });
  }

  if (metrics.defensiveThirdPct >= 52 && concededGoals >= 2) {
    weakPoints.push({
      id: "trapped_defensive_third",
      category: "positioning",
      severity: "moderate",
      title: "Pinned in Your Defensive Third",
      measuredStat: `${metrics.defensiveThirdPct.toFixed(0)}% defensive · ${metrics.offensiveThirdPct.toFixed(0)}% offensive`,
      targetStat: "< 45% defensive third",
      explanation: `You spent ${metrics.defensiveThirdPct.toFixed(0)}% of the match pinned near your own net, giving opponents repeated boost steals and second chances.`,
      drill: "Clear high toward the side wall or take a controlled dribble out of your corner instead of booming straight back to midfield defenders.",
    });
  }

  if (scoreboard.shots >= 4 && metrics.shotAccuracyPct < bench.shotAccMin) {
    weakPoints.push({
      id: "shot_conversion",
      category: "shooting",
      severity: "moderate",
      title: "Shot Placement & Finishing",
      measuredStat: `${scoreboard.goals}/${scoreboard.shots} converted (${metrics.shotAccuracyPct.toFixed(0)}%)`,
      targetStat: `> ${bench.shotAccMin}% (${bench.tier})`,
      explanation: `You created ${scoreboard.shots} shots on target but scored ${scoreboard.goals}, sending too many shots straight into the defender's path.`,
      drill: "Hit the ball slightly after the bounce for top-shelf power or cut across the goalkeeper's momentum toward far post.",
    });
  } else if (scoreboard.shots >= 3 && metrics.shotAccuracyPct >= 50) {
    weakPoints.push({
      id: "clinical_finishing_strength",
      category: "shooting",
      severity: "strength",
      title: "Clinical Finishing & Shot Quality",
      measuredStat: `${scoreboard.goals}/${scoreboard.shots} shots (${metrics.shotAccuracyPct.toFixed(0)}%)`,
      targetStat: `> ${bench.shotAccMin}%`,
      explanation: `You converted ${metrics.shotAccuracyPct.toFixed(0)}% of your shots on goal — punishing open nets and weak clears consistently.`,
      drill: "Keep creating high-percentage looks by forcing defenders to jump early before shooting.",
    });
  } else if (scoreboard.shots <= 1 && concededGoals > scoreboard.goals) {
    weakPoints.push({
      id: "low_shot_pressure",
      category: "shooting",
      severity: "moderate",
      title: "Low Offensive Shot Pressure",
      measuredStat: `${scoreboard.shots} shot(s) on target`,
      targetStat: "4+ shots per match",
      explanation: `With only ${scoreboard.shots} shot(s) on target, opponents stayed comfortable on full boost and controlled midfield.`,
      drill: "Put early shots on net from midfield turnovers — even saved shots force defenders to burn boost and open rebound goals.",
    });
  }

  if (concededGoals >= 3 && metrics.saveRatePct < bench.saveRateMin) {
    weakPoints.push({
      id: scoreboard.saves === 0 ? "zero_saves_under_pressure" : "goal_line_defense",
      category: "defense",
      severity: scoreboard.saves === 0 && concededGoals >= 4 ? "critical" : "moderate",
      title: "Goal-Line Defense & Backpost Positioning",
      measuredStat: `${scoreboard.saves} saves · ${metrics.saveRatePct.toFixed(0)}% save rate (${concededGoals} conceded)`,
      targetStat: `> ${bench.saveRateMin}% save rate (${bench.tier})`,
      explanation: `You saved ${scoreboard.saves} of ${scoreboard.saves + concededGoals} dangerous shots, showing late backpost arrivals or diving near-post.`,
      drill: "Rotate wide to the far post inside the goal line so you can drive forward into saves with momentum instead of reversing.",
    });
  } else if (scoreboard.saves >= 2 && metrics.saveRatePct >= 65) {
    weakPoints.push({
      id: "brick_wall_defense_strength",
      category: "defense",
      severity: "strength",
      title: "Reliable Goal-Line Defense",
      measuredStat: `${scoreboard.saves} saves (${metrics.saveRatePct.toFixed(0)}% save rate)`,
      targetStat: `> ${bench.saveRateMin}%`,
      explanation: `You turned away ${scoreboard.saves} dangerous shots, keeping your team in control during heavy pressure.`,
      drill: "Direct your saves toward your own corner rather than center midfield so opponents don't get free follow-up shots.",
    });
  }

  if (weakPoints.length === 0) {
    weakPoints.push({
      id: "clean_match",
      category: "positioning",
      severity: "strength",
      title: "Balanced Boost, Pace & Positioning",
      measuredStat: `${metrics.avgBoost.toFixed(0)} avg boost · ${metrics.avgSpeedUu} uu/s · ${scoreboard.goals}G/${scoreboard.saves}SV`,
      targetStat: `On pace for next ${bench.tier} division`,
      explanation: "No major boost starvation, overcommit, or kickoff leaks showed up in this match's real telemetry.",
      drill: "Focus on faster first-touch control out of defense to keep climbing into higher MMR lobbies.",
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

export function createEmptyLifetimeStats(): LifetimeCareerStats {
  return {
    totalMatches: 0,
    totalWins: 0,
    totalLosses: 0,
    totalGoals: 0,
    totalAssists: 0,
    totalSaves: 0,
    totalShots: 0,
    totalDemos: 0,
    arenasPlayed: {},
  };
}

function backfillLifetimeStats(
  playlists: Record<PlaylistId, PlaylistCareerRecord>,
  history: MatchTelemetrySummary[],
  existing?: Partial<LifetimeCareerStats>
): LifetimeCareerStats {
  const plMatches = Object.values(playlists).reduce((acc, p) => acc + (p?.matchesPlayed || 0), 0);
  const plWins = Object.values(playlists).reduce((acc, p) => acc + (p?.wins || 0), 0);
  const plLosses = Object.values(playlists).reduce((acc, p) => acc + (p?.losses || 0), 0);
  const histGoals = history.reduce((acc, m) => acc + (m.scoreboard?.goals || 0), 0);
  const histAssists = history.reduce((acc, m) => acc + (m.scoreboard?.assists || 0), 0);
  const histSaves = history.reduce((acc, m) => acc + (m.scoreboard?.saves || 0), 0);
  const histShots = history.reduce((acc, m) => acc + (m.scoreboard?.shots || 0), 0);
  const histDemos = history.reduce((acc, m) => acc + (m.scoreboard?.demos || 0), 0);
  const arenasPlayed: Record<string, number> = { ...(existing?.arenasPlayed || {}) };
  if (Object.keys(arenasPlayed).length === 0) {
    for (const m of history) {
      if (m.arena) arenasPlayed[m.arena] = (arenasPlayed[m.arena] || 0) + 1;
    }
  }
  return {
    totalMatches: Math.max(Number(existing?.totalMatches ?? 0), plMatches, history.length),
    totalWins: Math.max(Number(existing?.totalWins ?? 0), plWins),
    totalLosses: Math.max(Number(existing?.totalLosses ?? 0), plLosses),
    totalGoals: Math.max(Number(existing?.totalGoals ?? 0), histGoals),
    totalAssists: Math.max(Number(existing?.totalAssists ?? 0), histAssists),
    totalSaves: Math.max(Number(existing?.totalSaves ?? 0), histSaves),
    totalShots: Math.max(Number(existing?.totalShots ?? 0), histShots),
    totalDemos: Math.max(Number(existing?.totalDemos ?? 0), histDemos),
    arenasPlayed,
  };
}

export function createDefaultCareerProfile(startingMmr = 600): CareerProfile {
  return {
    seasonEpoch: CURRENT_SEASON_EPOCH,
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
    lifetimeStats: createEmptyLifetimeStats(),
    matchHistory: [],
  };
}

const VALID_PLAYLISTS: ReadonlySet<PlaylistId> = new Set<PlaylistId>([
  "ranked_1v1",
  "ranked_2v2",
  "ranked_3v3",
  "casual_1v1",
  "casual_2v2",
  "casual_3v3",
  "tournament",
]);

/**
 * Normalizes legacy/quick playlist identifiers (e.g. "quick_2v2" -> "ranked_2v2")
 * so Quick Queue PvP ALWAYS updates the player's real Ranked/Casual playlist MMR.
 */
export function normalizePlaylistId(raw?: string): PlaylistId {
  const s = String(raw || "").trim().toLowerCase();
  if (VALID_PLAYLISTS.has(s as PlaylistId)) return s as PlaylistId;
  if (s === "quick_1v1") return "ranked_1v1";
  if (s === "quick_2v2") return "ranked_2v2";
  if (s === "quick_3v3") return "ranked_3v3";
  if (s.includes("1v1")) return s.includes("casual") ? "casual_1v1" : "ranked_1v1";
  if (s.includes("3v3")) return s.includes("casual") ? "casual_3v3" : "ranked_3v3";
  if (s.includes("tournament")) return "tournament";
  return s.includes("casual") ? "casual_2v2" : "ranked_2v2";
}

function normalizePlayerNameKey(name?: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Deterministically identifies THIS PC's local human car & team inside a GamePacket —
 * even in Human-vs-Human matches where BOTH Blue (team 0) and Orange (team 1) have human cars!
 *
 * Guarantees:
 * - When `expectedHumanTeam` (0 or 1) is known, `humanTeam` is strictly locked to it and
 *   NEVER falls back to an opponent's human car (even during demolitions or join order swaps).
 * - When multiple humans share the same team (e.g. 2v2/3v3 squad), prefers the car matching `localPlayerName`.
 */
export function resolveLocalHumanTarget(
  players: DecodedPlayerFrame[],
  expectedHumanTeam?: 0 | 1,
  localPlayerName?: string,
  fallbackTeam: 0 | 1 = 0
): { human: DecodedPlayerFrame | null; humanTeam: 0 | 1 } {
  const humans = players.filter((p) => !p.isBot);
  const nameKey = normalizePlayerNameKey(localPlayerName);

  if (expectedHumanTeam === 0 || expectedHumanTeam === 1) {
    const teamHumans = humans.filter((p) => p.team === expectedHumanTeam);
    if (nameKey && teamHumans.length > 0) {
      const exact = teamHumans.find((p) => normalizePlayerNameKey(p.name) === nameKey);
      if (exact) return { human: exact, humanTeam: expectedHumanTeam };
    }
    if (teamHumans.length > 0) {
      return { human: teamHumans[0], humanTeam: expectedHumanTeam };
    }
    // NEVER grab an opponent human car on the other team!
    return { human: null, humanTeam: expectedHumanTeam };
  }

  if (nameKey && humans.length > 0) {
    const exact = humans.find((p) => normalizePlayerNameKey(p.name) === nameKey);
    if (exact) return { human: exact, humanTeam: exact.team === 1 ? 1 : 0 };
  }

  const first = humans[0] || null;
  const resolvedTeam: 0 | 1 = first ? (first.team === 1 ? 1 : 0) : fallbackTeam;
  return { human: first, humanTeam: resolvedTeam };
}

function sanitizeCareerPlaylists(
  rawPlaylists: Record<string, PlaylistCareerRecord> | undefined
): Record<PlaylistId, PlaylistCareerRecord> {
  const def = createDefaultCareerProfile(600).playlists;
  if (!rawPlaylists || typeof rawPlaylists !== "object") return def;
  const out: Record<PlaylistId, PlaylistCareerRecord> = { ...def };
  for (const key of VALID_PLAYLISTS) {
    if (rawPlaylists[key]) {
      out[key] = { ...def[key], ...rawPlaylists[key] };
    }
  }
  return out;
}

/**
 * Collapses duplicate match entries (e.g. legacy Long + FT5 double-saves or synthetic `m-sq-*`
 * copies alongside a real `m-*` telemetry entry within 45 seconds for the same mode, arena, and score).
 * Always preserves the richer real telemetry match so Coach NEVER shows double entries!
 */
export function deduplicateMatchHistory(history: MatchTelemetrySummary[]): MatchTelemetrySummary[] {
  if (!Array.isArray(history) || history.length <= 1) return Array.isArray(history) ? history : [];
  const kept: MatchTelemetrySummary[] = [];

  for (const item of history) {
    if (!item || typeof item !== "object") continue;
    const dupIdx = kept.findIndex(
      (k) =>
        Math.abs((k.timestamp || 0) - (item.timestamp || 0)) <= 45_000 &&
        k.arena === item.arena &&
        k.blueScore === item.blueScore &&
        k.orangeScore === item.orangeScore &&
        k.mode === item.mode
    );
    if (dupIdx === -1) {
      kept.push(item);
      continue;
    }
    const existing = kept[dupIdx];
    const existingSynthetic = String(existing.matchId || "").startsWith("m-sq-");
    const itemSynthetic = String(item.matchId || "").startsWith("m-sq-");
    const existingSamples = existing.metrics?.samplesCollected ?? 0;
    const itemSamples = item.metrics?.samplesCollected ?? 0;
    // Prefer real telemetry match over synthetic m-sq-*, or higher sample count
    if ((existingSynthetic && !itemSynthetic) || (existingSynthetic === itemSynthetic && itemSamples > existingSamples)) {
      kept[dupIdx] = item;
    }
  }
  return kept;
}

export function loadCareerProfile(): CareerProfile {
  const file = getCareerFilePath();
  if (!fs.existsSync(file)) return createDefaultCareerProfile(600);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<CareerProfile>;
    // One-time Season 2 clean reset so pre-v1.4.0 stale progress clears cleanly ONCE
    if (Number(parsed.seasonEpoch ?? 1) < CURRENT_SEASON_EPOCH) {
      const fresh = createDefaultCareerProfile(600);
      saveCareerProfile(fresh);
      return fresh;
    }
    const playlists = sanitizeCareerPlaylists(parsed.playlists as Record<string, PlaylistCareerRecord> | undefined);
    const rawHistory = Array.isArray(parsed.matchHistory) ? parsed.matchHistory.slice(0, 250) : [];
    const matchHistory = deduplicateMatchHistory(rawHistory);
    const profile: CareerProfile = {
      seasonEpoch: CURRENT_SEASON_EPOCH,
      playlists,
      seasonRewardTierIndex: Number(parsed.seasonRewardTierIndex ?? 0),
      seasonRewardWins: Number(parsed.seasonRewardWins ?? 0),
      tournamentWins: Number(parsed.tournamentWins ?? 0),
      lifetimeStats: backfillLifetimeStats(playlists, matchHistory, parsed.lifetimeStats),
      matchHistory,
    };
    // Auto-clean historical double Long/FT5 entries once on load so Coach is immediately tidy
    if (matchHistory.length !== rawHistory.length) {
      saveCareerProfile(profile);
    }
    return profile;
  } catch {
    return createDefaultCareerProfile(600);
  }
}

export function replaceCareerProfile(incoming: Partial<CareerProfile>): CareerProfile {
  const playlists = sanitizeCareerPlaylists(incoming.playlists as Record<string, PlaylistCareerRecord> | undefined);
  const matchHistory = deduplicateMatchHistory(
    Array.isArray(incoming.matchHistory) ? incoming.matchHistory.slice(0, 250) : []
  );
  const next: CareerProfile = {
    seasonEpoch: CURRENT_SEASON_EPOCH,
    playlists,
    seasonRewardTierIndex: Number(incoming.seasonRewardTierIndex ?? 0),
    seasonRewardWins: Number(incoming.seasonRewardWins ?? 0),
    tournamentWins: Number(incoming.tournamentWins ?? 0),
    lifetimeStats: backfillLifetimeStats(playlists, matchHistory, incoming.lifetimeStats),
    matchHistory,
  };
  saveCareerProfile(next);
  return next;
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
  const normalizedPlaylist = normalizePlaylistId(summary.playlist);
  const normalizedSummary: MatchTelemetrySummary = { ...summary, playlist: normalizedPlaylist };

  // Universal Deduplication Guard: NEVER save a duplicate version (e.g. both Long & FT5, or real + m-sq-*)
  // for the same match within 45 seconds!
  const dupIdx = career.matchHistory.findIndex(
    (m) =>
      Math.abs((m.timestamp || 0) - (normalizedSummary.timestamp || Date.now())) <= 45_000 &&
      m.arena === normalizedSummary.arena &&
      m.blueScore === normalizedSummary.blueScore &&
      m.orangeScore === normalizedSummary.orangeScore &&
      m.mode === normalizedSummary.mode
  );
  if (dupIdx !== -1) {
    const existing = career.matchHistory[dupIdx];
    const existingSynthetic = String(existing.matchId || "").startsWith("m-sq-");
    const incomingSynthetic = String(normalizedSummary.matchId || "").startsWith("m-sq-");
    if (existingSynthetic && !incomingSynthetic) {
      // Upgrade synthetic entry in-place with richer real telemetry WITHOUT double-counting MMR/wins/losses
      career.matchHistory[dupIdx] = {
        ...normalizedSummary,
        mmrBefore: existing.mmrBefore,
        mmrAfter: existing.mmrAfter,
        mmrDelta: existing.mmrDelta,
      };
      saveCareerProfile(career);
    }
    return career;
  }

  const pl = career.playlists[normalizedPlaylist] || createDefaultPlaylistRecord(600);
  pl.mmr = normalizedSummary.mmrAfter;
  pl.peakMmr = Math.max(pl.peakMmr, normalizedSummary.mmrAfter);
  pl.matchesPlayed += 1;
  if (normalizedSummary.won) {
    pl.wins += 1;
    pl.winStreak += 1;
    // Authentic Rocket League Season Reward progression (10 wins per tier if current rank > reward tier)
    const currentRank = getRankFromMmr(pl.mmr);
    const rankRewardIdx = FAMILY_TO_REWARD_INDEX[currentRank.family] ?? 0;
    if (!normalizedPlaylist.startsWith("casual") && rankRewardIdx > career.seasonRewardTierIndex) {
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
  career.playlists[normalizedPlaylist] = pl;
  const life = career.lifetimeStats || backfillLifetimeStats(career.playlists, career.matchHistory);
  life.totalMatches += 1;
  if (normalizedSummary.won) life.totalWins += 1;
  else life.totalLosses += 1;
  life.totalGoals += normalizedSummary.scoreboard?.goals || 0;
  life.totalAssists += normalizedSummary.scoreboard?.assists || 0;
  life.totalSaves += normalizedSummary.scoreboard?.saves || 0;
  life.totalShots += normalizedSummary.scoreboard?.shots || 0;
  life.totalDemos += normalizedSummary.scoreboard?.demos || 0;
  if (normalizedSummary.arena) {
    life.arenasPlayed[normalizedSummary.arena] = (life.arenasPlayed[normalizedSummary.arena] || 0) + 1;
  }
  career.lifetimeStats = life;
  career.matchHistory = [normalizedSummary, ...career.matchHistory].slice(0, 250);
  saveCareerProfile(career);
  return career;
}

/**
 * Pure deterministic Broadcast HUD clock & kickoff countdown resolver.
 * Guarantees:
 * - Match clock NEVER glitches to 0:00 during pre-kickoff Countdown, Kickoff, or Replay transitions!
 * - Regulation clock uses authentic Rocket League ceiling display (e.g. 299.4s -> 5:00, 0.4s -> 0:01).
 * - Overtime always ticks smoothly (+0:01, +0:02...) even if a frame reports 0.
 * - Live kickoff countdown emits exact "3", "2", "1" during MatchPhase.Countdown (1) and "GO!" during Kickoff (2).
 */
export function resolveHudClockAndKickoff(params: {
  rawTimeRemaining: number;
  matchPhase: number;
  isOvertime: boolean;
  isUnlimitedTime?: boolean;
  hadActivePlay: boolean;
  lastValidClockSec: number;
  countdownElapsedMs: number | null;
  overtimeElapsedSec: number;
  defaultDurationSec?: number;
}): { displayClockSec: number; nextValidClockSec: number; kickoffLabel: string } {
  const defaultDur = params.defaultDurationSec ?? 300;
  let nextValid = params.lastValidClockSec > 0 ? params.lastValidClockSec : defaultDur;
  if (!params.isOvertime && !params.isUnlimitedTime && params.rawTimeRemaining > 0.05) {
    nextValid = params.rawTimeRemaining;
  }

  let displayClockSec: number;
  if (params.isOvertime || params.isUnlimitedTime) {
    displayClockSec =
      params.rawTimeRemaining > 0.05
        ? Math.floor(params.rawTimeRemaining)
        : Math.max(0, Math.floor(params.overtimeElapsedSec));
  } else if (params.rawTimeRemaining > 0.05) {
    displayClockSec = Math.ceil(params.rawTimeRemaining);
  } else if (!params.hadActivePlay) {
    displayClockSec = defaultDur;
  } else if (
    (params.matchPhase === 1 || params.matchPhase === 2 || params.matchPhase === 4 || params.matchPhase === 5) &&
    nextValid > 1.5
  ) {
    displayClockSec = Math.ceil(nextValid);
  } else {
    displayClockSec = 0;
  }

  let kickoffLabel = "";
  if (params.matchPhase === 1 && params.countdownElapsedMs !== null) {
    const step = Math.max(1, Math.min(3, 3 - Math.floor(Math.max(0, params.countdownElapsedMs) / 1000)));
    kickoffLabel = String(step);
  } else if (params.matchPhase === 2) {
    kickoffLabel = "GO!";
  }

  return { displayClockSec, nextValidClockSec: nextValid, kickoffLabel };
}

export interface TelemetrySessionMeta {
  playlist: PlaylistId;
  mode: string;
  matchFormat?: "long" | "short";
  arena: string;
  playerMmr: number;
  opponentAvgMmr: number;
  opponents: string[];
  teammates: string[];
  /** Authoritative local player team (0 = Blue, 1 = Orange). Prevents PvP team inversion & enforces team-lock! */
  expectedHumanTeam?: 0 | 1;
  /** Local player's Hub display name for deterministic car matching & forced Epic/Steam SetName! */
  localPlayerName?: string;
  /** True when spectating a friend's live match (0 MMR, locked to spectate, custom Leave Spectate HUD). */
  isSpectator?: boolean;
  /** Display name of the friend being spectated. */
  spectatingFriendName?: string;
  /** Enforce strict team lock (prevents mid-match team-switching exploits). Default true for ranked/casual. */
  lockTeam?: boolean;
  botParticipants?: BotParticipantSpec[];
  tournamentId?: string;
  tournamentMatchId?: string;
}

/**
 * Pure Anti-Cheat Score Integrity Detector:
 * Flags Match Admin score tampering if a team's score jumps by >1 goal in a single tick
 * or decreases mid-match (impossible in legitimate Rocket League Soccar gameplay!).
 */
export function detectScoreTampering(params: {
  prevBlue: number;
  prevOrange: number;
  nextBlue: number;
  nextOrange: number;
  matchPhase: number;
}): { tampered: boolean; reason?: string } {
  if (params.matchPhase < 2 || params.matchPhase > 6) return { tampered: false };
  const dBlue = params.nextBlue - params.prevBlue;
  const dOrange = params.nextOrange - params.prevOrange;
  if (dBlue < 0 || dOrange < 0) {
    return {
      tampered: true,
      reason: `Score decreased mid-match (${params.prevBlue}-${params.prevOrange} -> ${params.nextBlue}-${params.nextOrange}) — Match Admin tamper detected`,
    };
  }
  if (dBlue > 1 || dOrange > 1 || (dBlue >= 1 && dOrange >= 1)) {
    return {
      tampered: true,
      reason: `Impossible multi-goal jump (${params.prevBlue}-${params.prevOrange} -> ${params.nextBlue}-${params.nextOrange}) — Match Admin tamper detected`,
    };
  }
  return { tampered: false };
}

/**
 * Pure Team-Lock Anti-Cheat Evaluator:
 * Guarantees players stay locked on their assigned team (or in `spectate` mode when spectating)
 * and cannot switch teams mid-match to cheat stats or farm MMR.
 */
export function checkTeamLockViolation(params: {
  expectedHumanTeam?: 0 | 1;
  isSpectator?: boolean;
  localPlayerName?: string;
  observedInGameName?: string;
  players: DecodedPlayerFrame[];
  matchPhase?: number;
}): { violated: boolean; correctiveCommand?: string; reason?: "wrong_team" | "escaped_to_spectate" | "spectator_joined_team" } {
  const humans = params.players.filter((p) => !p.isBot);
  const nameKey = normalizePlayerNameKey(params.localPlayerName);
  const observedKey = normalizePlayerNameKey(params.observedInGameName);
  const matchesLocal = (p: DecodedPlayerFrame) => {
    const pk = normalizePlayerNameKey(p.name);
    if (!pk) return false;
    return (Boolean(nameKey) && pk === nameKey) || (Boolean(observedKey) && pk === observedKey);
  };

  if (params.isSpectator) {
    if (humans.length === 0) return { violated: false };
    const localCar =
      humans.find((p) => matchesLocal(p)) || (humans.length === 1 ? humans[0] : null);
    if (localCar && (localCar.team === 0 || localCar.team === 1)) {
      return { violated: true, correctiveCommand: "spectate", reason: "spectator_joined_team" };
    }
    return { violated: false };
  }

  if (params.expectedHumanTeam === 0 || params.expectedHumanTeam === 1) {
    const teamHumans = humans.filter((p) => p.team === params.expectedHumanTeam);

    // 1. Check if the player explicitly switched to the opposite team -> force right back!
    const wrongCar =
      humans.find((p) => p.team !== params.expectedHumanTeam && matchesLocal(p)) ||
      (!nameKey && !observedKey && humans.length === 1 && humans[0].team !== params.expectedHumanTeam
        ? humans[0]
        : null);
    if (wrongCar) {
      return {
        violated: true,
        correctiveCommand: `ChangeTeam ${params.expectedHumanTeam}`,
        reason: "wrong_team",
      };
    }

    // 2. If our exact car (by Hub name OR previously observed Steam/Epic in-game name) is on expected team -> valid!
    if (teamHumans.some((p) => matchesLocal(p))) {
      return { violated: false };
    }

    // 3. If we haven't matched by name yet (e.g. Steam kept Steam handle instead of Hub name),
    // any human present on our expected team means we're seated cleanly — NEVER falsely spam ChangeTeam!
    if (teamHumans.length > 0 && !observedKey) {
      return { violated: false };
    }

    // 4. Player switched to SPECTATE (0 humans on expected team, or observed local car disappeared!) -> snap back!
    const activePhase = (params.matchPhase ?? 3) >= 1 && (params.matchPhase ?? 3) <= 6;
    if (activePhase && (params.players.length > 0 || (params.matchPhase ?? 0) >= 1)) {
      return {
        violated: true,
        correctiveCommand: `ChangeTeam ${params.expectedHumanTeam}`,
        reason: "escaped_to_spectate",
      };
    }
  }
  return { violated: false };
}

/**
 * Detects when Rocket League (especially Epic Games No-EAC on Match #1) defaulted the local player's
 * in-game name to "Player" / blank instead of their Kickoff Hub display name.
 */
export function needsDisplayNameEnforce(
  currentInGameName: string | undefined,
  expectedDisplayName: string | undefined
): boolean {
  const safeExpected = sanitizeUe3PlayerName(expectedDisplayName || "");
  if (!safeExpected || safeExpected.toLowerCase() === "player") return false;
  const cur = String(currentInGameName || "").trim();
  if (!cur) return true;
  if (/^player(\s*\d+)?$/i.test(cur)) return true;
  return normalizePlayerNameKey(cur) !== normalizePlayerNameKey(safeExpected);
}

/**
 * Evaluates whether a losing bot played horribly (horrible stats in a blowout)
 * so it drops much more MMR and the dominant winner gains much more MMR.
 */
export function isTerribleBotPerformance(params: {
  goalsFor: number;
  goalsAgainst: number;
  stats?: { score: number; goals: number; assists: number; saves: number; shots: number };
  stoodStill?: boolean;
}): boolean {
  if (params.stoodStill) return true;
  const deficit = params.goalsAgainst - params.goalsFor;
  if (deficit < 4) return false;
  const st = params.stats;
  if (!st) return deficit >= 7;
  if (st.goals === 0 && st.saves === 0 && st.score < 120) return true;
  if (deficit >= 6 && st.score < 170 && st.shots <= 1) return true;
  if (deficit >= 8) return true;
  return false;
}

export const MERCY_WARNING_DIFF = 20;
export const MERCY_CLOSE_DIFF = 21;

/**
 * Pure FACEIT-style Half-Time Forfeit unlock evaluator.
 * - Long Match (5:00): unlocks after half the game (2:30 played = 150s elapsed or <= 150s left).
 * - Short Match (First to 5): unlocks after 1:15 (75s) played OR once opponent reaches 3 goals.
 */
export function evaluateForfeitEligibility(params: {
  matchFormat: "long" | "short";
  activePlaySeconds: number;
  gameTimeRemaining: number;
  oppScore: number;
  isOvertime?: boolean;
}): { unlocked: boolean; unlockInSec: number } {
  if (params.isOvertime) return { unlocked: true, unlockInSec: 0 };
  const elapsedClock = params.gameTimeRemaining > 0 && params.gameTimeRemaining <= 300
    ? 300 - params.gameTimeRemaining
    : params.activePlaySeconds;
  const effectiveElapsed = Math.max(params.activePlaySeconds, elapsedClock);
  if (params.matchFormat === "short") {
    if (params.oppScore >= 3 || effectiveElapsed >= 75) {
      return { unlocked: true, unlockInSec: 0 };
    }
    return { unlocked: false, unlockInSec: Math.max(1, Math.ceil(75 - effectiveElapsed)) };
  }
  // Long 5:00 match -> unlocks at 2:30 (150s)
  if (effectiveElapsed >= 150) {
    return { unlocked: true, unlockInSec: 0 };
  }
  return { unlocked: false, unlockInSec: Math.max(1, Math.ceil(150 - effectiveElapsed)) };
}

/**
 * Pure deterministic early-leave / forfeit MMR protection evaluator.
 * Guarantees:
 * - Leaving at 0-0 (or with no active time played / no opponent bots spawned) NEVER loses MMR ("void").
 * - Leaving while UNDER on goals (myScore < oppScore) against real spawned opponents DOES lose MMR ("loss").
 * - Leaving while leading by >=21 counts as Mercy Rule win ("win"); otherwise leaving while not trailing is void (0 MMR).
 */
export function evaluateForfeitOutcome(params: {
  myScore: number;
  oppScore: number;
  opponentCarsSeen: number;
  activePlaySeconds: number;
  matchFormat?: "long" | "short";
  gameTimeRemaining?: number;
  isOvertime?: boolean;
  matchPhase?: number;
}): { outcome: "win" | "loss" | "void"; reason: string; naturalFinish?: boolean } {
  const {
    myScore,
    oppScore,
    opponentCarsSeen,
    activePlaySeconds,
    matchFormat,
    gameTimeRemaining,
    isOvertime,
    matchPhase,
  } = params;
  if (myScore - oppScore >= MERCY_CLOSE_DIFF) {
    return { outcome: "win", reason: `21-goal Mercy Rule win (${myScore}–${oppScore})`, naturalFinish: true };
  }
  if (opponentCarsSeen <= 0) {
    return {
      outcome: "void",
      reason: "No opponent bots spawned in match — match voided (0 MMR lost)",
    };
  }

  // COMPLETED MATCH DETECTION: Never void a match that ACTUALLY FINISHED cleanly!
  // 1. Short Match (First to 5): either side reached >= 5 goals with a winner (e.g. 5-2)
  if (matchFormat === "short" && Math.max(myScore, oppScore) >= 5 && myScore !== oppScore) {
    return {
      outcome: myScore > oppScore ? "win" : "loss",
      reason: `Short Match (FT5) completed (${myScore}–${oppScore})`,
      naturalFinish: true,
    };
  }
  // 2. Match already entered Rocket League's Ended phase (7) with a winner
  if (matchPhase === 7 && myScore !== oppScore) {
    return {
      outcome: myScore > oppScore ? "win" : "loss",
      reason: `Match completed (${myScore}–${oppScore})`,
      naturalFinish: true,
    };
  }
  // 3. Overtime golden goal scored
  if (isOvertime && myScore !== oppScore) {
    return {
      outcome: myScore > oppScore ? "win" : "loss",
      reason: `Overtime completed (${myScore}–${oppScore})`,
      naturalFinish: true,
    };
  }
  // 4. Long 5:00 regulation clock reached 0:00 with a winner after real play
  if (
    !isOvertime &&
    typeof gameTimeRemaining === "number" &&
    gameTimeRemaining <= 1.0 &&
    activePlaySeconds >= 20 &&
    myScore !== oppScore
  ) {
    return {
      outcome: myScore > oppScore ? "win" : "loss",
      reason: `Regulation time completed (${myScore}–${oppScore})`,
      naturalFinish: true,
    };
  }

  if (myScore === 0 && oppScore === 0) {
    return {
      outcome: "void",
      reason:
        activePlaySeconds < 15
          ? "Match left at 0–0 with no time played — voided (0 MMR lost)"
          : "Match left at 0–0 — voided (0 MMR lost)",
    };
  }
  if (myScore < oppScore) {
    return {
      outcome: "loss",
      reason: `Forfeited while trailing (${myScore}–${oppScore}) — MMR deducted`,
    };
  }
  return {
    outcome: "void",
    reason: `Left early while not trailing (${myScore}–${oppScore}) — match voided (0 MMR)`,
  };
}

/**
 * Pure deterministic match-end & mercy-rule evaluator (unit-tested).
 * Guarantees:
 * - Never ends a match while tied (waits for Overtime to produce a single winner).
 * - Immediately recognizes Short Match (First to 5) completion as well as MatchPhase.Ended (7) and 0:00 clock end.
 * - Triggers warning at exact 20-goal differential.
 * - Immediately closes match at >= 21-goal differential with win/loss MMR recorded.
 */
export function evaluateMatchEndCondition(params: {
  blueScore: number;
  orangeScore: number;
  matchPhase: number;
  isOvertime: boolean;
  samples: number;
  matchFormat?: "long" | "short";
  hadActivePlay?: boolean;
  gameTimeRemaining?: number;
  isUnlimitedTime?: boolean;
  activePlaySeconds?: number;
}): {
  action: "continue" | "warn_mercy" | "end_mercy" | "end_normal" | "end_overtime";
  diff: number;
} {
  const diff = Math.abs(params.blueScore - params.orangeScore);
  const playedEnough = params.samples >= 8 || Boolean(params.hadActivePlay && (params.samples >= 2 || (params.activePlaySeconds ?? 0) >= 4));

  if (diff >= MERCY_CLOSE_DIFF && params.samples >= 6) {
    return { action: "end_mercy", diff };
  }

  if (diff === MERCY_WARNING_DIFF && params.samples >= 6) {
    return { action: "warn_mercy", diff };
  }

  // Strictly NEVER interrupt a live GoalScored (4) or Goal Replay (5) — wait until Rocket League finishes the replay
  // and reaches MatchPhase.Ended (7: "Blue Won / Orange Won")!
  if (params.matchPhase === 4 || params.matchPhase === 5) {
    return { action: "continue", diff };
  }

  // Strictly require a winner (never end on a tie; wait through overtime!)
  if (params.matchPhase === 7 && params.blueScore !== params.orangeScore && playedEnough) {
    return { action: params.isOvertime ? "end_overtime" : "end_normal", diff };
  }

  // Short Match (FT5 / Max5): once either side reaches 5 goals and enters Ended/Inactive, finalize cleanly!
  if (
    params.matchFormat === "short" &&
    Math.max(params.blueScore, params.orangeScore) >= 5 &&
    params.blueScore !== params.orangeScore &&
    playedEnough &&
    (params.matchPhase === 7 || params.matchPhase === 0)
  ) {
    return { action: params.isOvertime ? "end_overtime" : "end_normal", diff };
  }

  // Regulation clock hit 0:00 and match entered Inactive/Ended with a winner
  if (
    !params.isOvertime &&
    !params.isUnlimitedTime &&
    typeof params.gameTimeRemaining === "number" &&
    params.gameTimeRemaining <= 0.5 &&
    (params.activePlaySeconds ?? 0) >= 20 &&
    params.blueScore !== params.orangeScore &&
    (params.matchPhase === 7 || params.matchPhase === 0)
  ) {
    return { action: "end_normal", diff };
  }

  if (diff === MERCY_WARNING_DIFF && params.samples >= 6) {
    return { action: "warn_mercy", diff };
  }

  return { action: "continue", diff };
}

/**
 * Zero-stutter UE3 integrity scheduler:
 * - Applies match-integrity `Set <Class>` commands ONCE on match load (`!appliedOnce`).
 * - NEVER runs UE3 `FObjectIterator` heap scans during live gameplay (`matchPhase === 2 || 3`).
 * - Re-applies ONLY when the Pause Menu opens (`matchPhase === 6`, on transition or every 5s while paused)
 *   so Match Admin stays locked without causing periodic 1.5s frame drops during play.
 */
export function shouldEnforceMatchIntegrityNow(params: {
  matchPhase: number;
  appliedOnce: boolean;
  prevPhase: number;
  nowWall: number;
  lastEnforceWallMs: number;
}): boolean {
  if (params.matchPhase < 1 || params.matchPhase > 6) return false;
  if (!params.appliedOnce) return true;
  if (params.matchPhase === 6) {
    if (params.prevPhase !== 6) return true;
    return params.nowWall - params.lastEnforceWallMs >= 5000;
  }
  return false;
}

/**
 * Computes fair bounded MMR gains & losses for EVERY bot participant in a completed match.
 * When you lose to a bot, the bot gains MMR; when you or your friend beats a bot, the bot loses MMR.
 */
export function computeBotMmrUpdates(params: {
  botParticipants: BotParticipantSpec[];
  blueScore: number;
  orangeScore: number;
  humanTeam: 0 | 1;
  humanMmr: number;
  playlist: PlaylistId;
  isOvertime: boolean;
  matchFormat?: "long" | "short";
  botScoreboards?: Map<string, { score: number; goals: number; assists: number; saves: number; shots: number }>;
  stoodStillBots?: Set<string>;
}): BotMmrUpdate[] {
  const {
    botParticipants,
    blueScore,
    orangeScore,
    humanTeam,
    humanMmr,
    playlist,
    isOvertime,
    matchFormat,
    botScoreboards,
    stoodStillBots,
  } = params;
  if (!botParticipants || botParticipants.length === 0) return [];
  const isCasual = playlist.startsWith("casual");

  const blueMmrs = [
    ...(humanTeam === 0 ? [humanMmr] : []),
    ...botParticipants.filter((b) => b.team === 0).map((b) => b.mmrBefore),
  ];
  const orangeMmrs = [
    ...(humanTeam === 1 ? [humanMmr] : []),
    ...botParticipants.filter((b) => b.team === 1).map((b) => b.mmrBefore),
  ];
  const avgBlue = blueMmrs.length > 0 ? Math.round(blueMmrs.reduce((a, b) => a + b, 0) / blueMmrs.length) : humanMmr;
  const avgOrange =
    orangeMmrs.length > 0 ? Math.round(orangeMmrs.reduce((a, b) => a + b, 0) / orangeMmrs.length) : humanMmr;

  return botParticipants.map((bot) => {
    const botWon = (bot.team === 0 && blueScore > orangeScore) || (bot.team === 1 && orangeScore > blueScore);
    const goalsFor = bot.team === 0 ? blueScore : orangeScore;
    const goalsAgainst = bot.team === 0 ? orangeScore : blueScore;
    const oppAvgMmr = bot.team === 0 ? avgOrange : avgBlue;
    const key = bot.gamertag.toLowerCase();
    const st = botScoreboards?.get(key);
    const stoodStill = Boolean(stoodStillBots?.has(key));
    const terrible = !botWon && isTerribleBotPerformance({ goalsFor, goalsAgainst, stats: st, stoodStill });
    const res = calculateMmrDelta({
      playerMmr: bot.mmrBefore,
      opponentMmr: oppAvgMmr,
      won: botWon,
      goalsFor,
      goalsAgainst,
      isCasual,
      matchesPlayed: 20,
      isOvertime,
      matchFormat,
      ownTerribleStats: terrible,
    });
    return {
      botId: bot.botId,
      gamertag: bot.gamertag,
      botEngine: bot.botEngine,
      team: bot.team,
      won: botWon,
      playlist,
      mmrBefore: bot.mmrBefore,
      mmrAfter: res.newMmr,
      mmrDelta: res.delta,
      consistency: bot.consistency ?? getHumanConsistencyForMmr(bot.mmrBefore),
      role: bot.role ?? "All-Rounder",
    };
  });
}

function readCoreMessageTag(flatbufBytes: Uint8Array): number | null {
  try {
    const bb = new flatbuffers.ByteBuffer(flatbufBytes);
    const rootPos = bb.readInt32(bb.position()) + bb.position();
    const msgTypeOff = readTableFieldOffset(bb, rootPos, 0);
    if (!msgTypeOff) return null;
    return bb.readUint8(rootPos + msgTypeOff);
  } catch {
    return null;
  }
}

/**
 * Passive RLBot v5 TCP GamePacket observer + Human-Like Bot Consistency Modulator.
 * Sends `ConnectionSettings` + `InitComplete` (required by RLBot v5 before streaming GamePacket!),
 * auto-reconnects across LAN transitions, tracks 100% real Goals/Assists/Saves/Shots,
 * enforces the 20-goal warning & 21-goal mercy rule, waits through Overtime for a winner,
 * and triggers exact post-match Human + Bot MMR & Weak-Point Coach reporting.
 */
export class LiveMatchTelemetryObserver {
  private sock: net.Socket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private rxBuf: Buffer = Buffer.alloc(0);
  private active = false;
  private connected = false;
  private finished = false;
  private packetsReceived = 0;
  private lastHumanizerTs = 0;
  private meta: TelemetrySessionMeta | null = null;
  private onMatchCompleted?: (summary: MatchTelemetrySummary, career: CareerProfile) => void;
  private onMatchVoided?: (event: { reason: string; blueScore: number; orangeScore: number }) => void;
  private onLiveHudTick?: (payload: {
    playlist: string;
    mode: string;
    matchFormat: "long" | "short";
    arena: string;
    blueScore: number;
    orangeScore: number;
    gameTimeRemaining: number;
    activePlaySeconds: number;
    isOvertime: boolean;
    isPaused: boolean;
    matchPhase: number;
    kickoffLabel: string;
    forfeitUnlocked: boolean;
    forfeitUnlockInSec: number;
    isSpectator?: boolean;
    spectatingFriendName?: string;
  }) => void;
  private lastHudEmitWallMs = 0;
  private lastHudPaused = false;
  private lastHudPhase = 0;
  private lastHudSignature = "";
  private lastValidClockSec = 300;
  private countdownStartedWallMs: number | null = null;
  private overtimeStartedWallMs: number | null = null;
  private lastScoreObserved: { blue: number; orange: number } | null = null;
  private integrityTampered = false;
  private tamperReason = "";
  private lastTeamEnforceWallMs = 0;
  private lastIntegrityEnforceWallMs = 0;
  private integrityAppliedOnce = false;
  private lastIntegrityPhase = 0;
  private lastNameEnforceWallMs = 0;
  private nameEnforceAttempts = 0;
  private observedLocalInGameName = "";
  private shortFt5FinishTimer: ReturnType<typeof setTimeout> | null = null;
  private matchEndedHoldTimer: ReturnType<typeof setTimeout> | null = null;
  private lastGoalOrReplayAtMs = 0;
  private onMercyWarning?: (event: MercyWarningEvent) => void;
  private onMercyCleared?: () => void;

  // Live accumulators
  private lastSampleTs = 0;
  private samples = 0;
  private activePlaySeconds = 0;
  private lastActiveElapsedSec: number | null = null;
  private opponentCarsSeen = 0;
  private spawnedBotCount = 0;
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
  private peakHumanScoreboard = {
    score: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    demos: 0,
    ownGoals: 0,
  };
  private peakBotScoreboards = new Map<
    string,
    { score: number; goals: number; assists: number; saves: number; shots: number }
  >();
  private botMovementMap = new Map<string, { lastX: number; lastY: number; totalDist: number }>();
  private mercyWarningActive = false;
  private otGoldenGoalTimer: ReturnType<typeof setTimeout> | null = null;
  private leaveWatchdogTimer: ReturnType<typeof setInterval> | null = null;
  private hadActivePlay = false;
  private inactiveSinceMs: number | null = null;
  private lastPacketWallMs = 0;
  private sessionStartedWallMs = 0;
  private latestPacket: DecodedGamePacket | null = null;

  start(
    meta: TelemetrySessionMeta,
    onMatchCompleted: (summary: MatchTelemetrySummary, career: CareerProfile) => void,
    hooks?: {
      onMatchVoided?: (event: { reason: string; blueScore: number; orangeScore: number }) => void;
      onLiveHudTick?: (payload: {
        playlist: string;
        mode: string;
        matchFormat: "long" | "short";
        arena: string;
        blueScore: number;
        orangeScore: number;
        gameTimeRemaining: number;
        activePlaySeconds: number;
        isOvertime: boolean;
        isPaused: boolean;
        matchPhase: number;
        kickoffLabel: string;
        forfeitUnlocked: boolean;
        forfeitUnlockInSec: number;
        isSpectator?: boolean;
        spectatingFriendName?: string;
      }) => void;
      onMercyWarning?: (event: MercyWarningEvent) => void;
      onMercyCleared?: () => void;
    }
  ) {
    this.stop();
    this.meta = meta;
    this.onMatchCompleted = onMatchCompleted;
    this.onMatchVoided = hooks?.onMatchVoided;
    this.onLiveHudTick = hooks?.onLiveHudTick;
    this.onMercyWarning = hooks?.onMercyWarning;
    this.onMercyCleared = hooks?.onMercyCleared;
    this.active = true;
    this.finished = false;
    this.sessionStartedWallMs = Date.now();
    this.resetAccumulators();
    this.connectSocket();

    // Watchdog: detects when player leaves Rocket League match early (Escape -> Leave Match)
    // so we ALWAYS close the match server, award/deduct MMR, save stats, and pop up Kickoff Hub!
    this.leaveWatchdogTimer = setInterval(() => {
      if (!this.active || this.finished || !this.hadActivePlay) return;
      const now = Date.now();
      const leftViaInactivePhase = this.inactiveSinceMs !== null && now - this.inactiveSinceMs >= 3500;
      const leftViaPacketSilence = this.lastPacketWallMs > 0 && now - this.lastPacketWallMs >= 6500;
      if (leftViaInactivePhase || leftViaPacketSilence) {
        this.forceFinalize("forfeit");
      }
    }, 1000);
    this.leaveWatchdogTimer.unref?.();
  }

  private connectSocket() {
    if (!this.active || this.finished) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.sock) {
      try {
        this.sock.destroy();
      } catch {}
      this.sock = null;
    }

    this.rxBuf = Buffer.alloc(0);
    const sock = net.createConnection({ host: "127.0.0.1", port: 23234 });
    this.sock = sock;

    sock.once("connect", () => {
      if (this.sock !== sock || !this.active || this.finished) return;
      this.connected = true;
      // CRITICAL RLBot v5 handshake: ConnectionSettings + InitComplete so RLBotServer streams GamePacket!
      sock.write(encodeConnectionSettings("", false, false, false));
      sock.write(encodeInitComplete());
    });

    sock.on("data", (chunk) => {
      if (this.sock !== sock || !this.active || this.finished) return;
      // Zero-copy fast path: avoids 240Hz Buffer.concat GC churn when frames arrive cleanly
      this.rxBuf = this.rxBuf.length === 0 ? chunk : Buffer.concat([this.rxBuf, chunk]);
      while (this.rxBuf.length >= 2) {
        const len = this.rxBuf.readUInt16BE(0);
        if (this.rxBuf.length < 2 + len) break;
        const payload = this.rxBuf.subarray(2, 2 + len);
        this.rxBuf = this.rxBuf.subarray(2 + len);
        const tag = readCoreMessageTag(payload);
        if (tag === CoreMessageTag.FieldInfo) {
          // Re-confirm InitComplete after every arena load / LAN transition so GamePackets stream immediately
          try {
            sock.write(encodeInitComplete());
          } catch {}
          continue;
        }
        if (tag === CoreMessageTag.GamePacket) {
          const gp = decodeCoreGamePacket(payload);
          if (gp) {
            this.packetsReceived += 1;
            this.ingestPacket(gp);
          }
        }
      }
    });

    const scheduleReconnect = () => {
      if (this.sock === sock) {
        this.connected = false;
        this.sock = null;
      }
      if (this.active && !this.finished && !this.reconnectTimer) {
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          this.connectSocket();
        }, 1500);
      }
    };

    sock.on("error", scheduleReconnect);
    sock.on("close", scheduleReconnect);
  }

  private resetAccumulators() {
    this.rxBuf = Buffer.alloc(0);
    this.connected = false;
    this.packetsReceived = 0;
    this.lastHumanizerTs = 0;
    this.lastSampleTs = 0;
    this.samples = 0;
    this.activePlaySeconds = 0;
    this.lastActiveElapsedSec = null;
    this.opponentCarsSeen = 0;
    this.spawnedBotCount = 0;
    this.lastHudEmitWallMs = 0;
    this.lastHudPaused = false;
    this.lastHudPhase = 0;
    this.lastHudSignature = "";
    this.lastValidClockSec = 300;
    this.countdownStartedWallMs = null;
    this.overtimeStartedWallMs = null;
    this.lastScoreObserved = null;
    this.integrityTampered = false;
    this.tamperReason = "";
    this.lastTeamEnforceWallMs = 0;
    this.lastIntegrityEnforceWallMs = 0;
    this.integrityAppliedOnce = false;
    this.lastIntegrityPhase = 0;
    this.lastNameEnforceWallMs = 0;
    this.nameEnforceAttempts = 0;
    this.observedLocalInGameName = "";
    if (this.shortFt5FinishTimer) {
      clearTimeout(this.shortFt5FinishTimer);
      this.shortFt5FinishTimer = null;
    }
    if (this.matchEndedHoldTimer) {
      clearTimeout(this.matchEndedHoldTimer);
      this.matchEndedHoldTimer = null;
    }
    this.lastGoalOrReplayAtMs = 0;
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
    this.peakHumanScoreboard = { score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, ownGoals: 0 };
    this.peakBotScoreboards.clear();
    this.botMovementMap.clear();
    this.mercyWarningActive = false;
    this.hadActivePlay = false;
    this.inactiveSinceMs = null;
    this.lastPacketWallMs = 0;
    if (this.otGoldenGoalTimer) {
      clearTimeout(this.otGoldenGoalTimer);
      this.otGoldenGoalTimer = null;
    }
    if (this.shortFt5FinishTimer) {
      clearTimeout(this.shortFt5FinishTimer);
      this.shortFt5FinishTimer = null;
    }
    if (this.matchEndedHoldTimer) {
      clearTimeout(this.matchEndedHoldTimer);
      this.matchEndedHoldTimer = null;
    }
    this.lastGoalOrReplayAtMs = 0;
    this.latestPacket = null;
  }

  /**
   * Pure authentic Rocket League physics (v1.9.3):
   * NEVER inject `DesiredGameState` velocity/position/boost overrides onto bot cars during matches!
   * Skill pacing is handled naturally by matching real MMR-tiered bot engines (Bronze..SSL),
   * so bots jump, fast-aerial, and hit the ball cleanly without ever being flung downwards.
   */
  private applyHumanConsistencyModulation(_gp: DecodedGamePacket) {
    return;
  }

  private ingestPacket(gp: DecodedGamePacket) {
    this.latestPacket = gp;
    this.lastPacketWallMs = Date.now();
    if (gp.matchPhase >= 2 && gp.matchPhase <= 5) {
      this.hadActivePlay = true;
      this.inactiveSinceMs = null;
    } else if (gp.matchPhase === 0 && this.hadActivePlay) {
      if (this.inactiveSinceMs === null) {
        this.inactiveSinceMs = Date.now();
      }
    }
    const { human, humanTeam } = resolveLocalHumanTarget(
      gp.players,
      this.meta?.expectedHumanTeam,
      this.meta?.localPlayerName,
      this.lastHumanState?.team ?? 0
    );
    if (human && human.name && (!this.meta?.expectedHumanTeam || human.team === this.meta.expectedHumanTeam)) {
      this.observedLocalInGameName = human.name;
    }

    // Track real spawned bots & opponent cars so empty/no-bot matches are detected reliably
    const botCountNow = gp.players.filter((p) => p.isBot).length;
    if (botCountNow > this.spawnedBotCount) this.spawnedBotCount = botCountNow;
    const oppCountNow = gp.players.filter((p) => p.team !== humanTeam).length;
    if (oppCountNow > this.opponentCarsSeen) this.opponentCarsSeen = oppCountNow;

    if (gp.matchPhase === 3) {
      if (this.lastActiveElapsedSec !== null && gp.secondsElapsed > this.lastActiveElapsedSec) {
        const dt = gp.secondsElapsed - this.lastActiveElapsedSec;
        if (dt > 0 && dt < 2.0) this.activePlaySeconds += dt;
      }
      this.lastActiveElapsedSec = gp.secondsElapsed;
    } else {
      this.lastActiveElapsedSec = null;
    }

    if (gp.matchPhase === 2) {
      this.lastKickoffSec = gp.secondsElapsed;
    }

    const nowWall = Date.now();

    // Anti-Cheat Layer 1: Detect impossible Match Admin score manipulation (>1 goal jump in 1 tick or score drop)
    if (!this.meta?.isSpectator && gp.matchPhase >= 2 && gp.matchPhase <= 6) {
      if (this.lastScoreObserved) {
        const tamper = detectScoreTampering({
          prevBlue: this.lastScoreObserved.blue,
          prevOrange: this.lastScoreObserved.orange,
          nextBlue: gp.blueScore,
          nextOrange: gp.orangeScore,
          matchPhase: gp.matchPhase,
        });
        if (tamper.tampered && !this.integrityTampered) {
          this.integrityTampered = true;
          this.tamperReason = tamper.reason || "Match Admin score manipulation detected";
        }
      }
      this.lastScoreObserved = { blue: gp.blueScore, orange: gp.orangeScore };
    }

    // Anti-Cheat Layer 2: Instant Team & Anti-Spectate Lock Enforcement (350ms snap-back!)
    // Forces players straight back onto their assigned team if they click Change Team OR Spectate!
    if (
      this.meta &&
      this.sock &&
      (this.meta.isSpectator || this.meta.lockTeam !== false) &&
      nowWall - this.lastTeamEnforceWallMs >= 350 &&
      gp.matchPhase >= 1 &&
      gp.matchPhase <= 6
    ) {
      const teamCheck = checkTeamLockViolation({
        expectedHumanTeam: this.meta.expectedHumanTeam,
        isSpectator: this.meta.isSpectator,
        localPlayerName: this.meta.localPlayerName,
        observedInGameName: this.observedLocalInGameName || undefined,
        players: gp.players,
        matchPhase: gp.matchPhase,
      });
      if (teamCheck.violated && teamCheck.correctiveCommand) {
        this.lastTeamEnforceWallMs = nowWall;
        try {
          this.sock.write(encodeDesiredGameStateConsoleCommands([teamCheck.correctiveCommand]));
        } catch {}
      }
    }

    // Anti-Cheat Layer 3: Zero-Stutter Match-Admin Strip & Anti-Psyonix-Bot-Fill Lock
    // NEVER fires UE3 `Set <Class>` FObjectIterator heap scans during live gameplay (matchPhase 2/3) —
    // applies ONCE on match load and again ONLY when the Pause Menu opens (matchPhase 6)!
    if (
      this.meta &&
      this.sock &&
      !this.meta.isSpectator &&
      shouldEnforceMatchIntegrityNow({
        matchPhase: gp.matchPhase,
        appliedOnce: this.integrityAppliedOnce,
        prevPhase: this.lastIntegrityPhase,
        nowWall,
        lastEnforceWallMs: this.lastIntegrityEnforceWallMs,
      })
    ) {
      this.integrityAppliedOnce = true;
      this.lastIntegrityEnforceWallMs = nowWall;
      try {
        this.sock.write(
          encodeDesiredGameStateConsoleCommands(
            buildMatchIntegrityCommands({
              mode: this.meta.mode,
              disableMatchAdmin: true,
              disableAutoFillBots: true,
              lockTeamSelection: this.meta.lockTeam !== false,
            })
          )
        );
      } catch {}
    }
    this.lastIntegrityPhase = gp.matchPhase;

    // Reactive Epic/Steam Hub Display Name Enforcement:
    // Guarantees Epic No-EAC players NEVER stay stuck as "Player" on Match #1!
    if (
      this.meta?.localPlayerName &&
      !this.meta.isSpectator &&
      this.sock &&
      human &&
      this.nameEnforceAttempts < 10 &&
      nowWall - this.lastNameEnforceWallMs >= 1200 &&
      needsDisplayNameEnforce(human.name, this.meta.localPlayerName)
    ) {
      this.lastNameEnforceWallMs = nowWall;
      this.nameEnforceAttempts += 1;
      const safeName = sanitizeUe3PlayerName(this.meta.localPlayerName);
      if (safeName) {
        try {
          this.sock.write(encodeDesiredGameStateConsoleCommands([`SetName ${safeName}`]));
        } catch {}
      }
    }

    // Track kickoff countdown wall-clock & overtime wall-clock for crisp 3-2-1-GO! & zero 0:00 clock glitches
    if (gp.matchPhase === 1) {
      if (this.countdownStartedWallMs === null) {
        this.countdownStartedWallMs = nowWall;
      }
    } else {
      this.countdownStartedWallMs = null;
    }
    if (gp.isOvertime) {
      if (this.overtimeStartedWallMs === null && gp.matchPhase === 3) {
        this.overtimeStartedWallMs = nowWall;
      }
    } else {
      this.overtimeStartedWallMs = null;
    }

    const hudClock = resolveHudClockAndKickoff({
      rawTimeRemaining: gp.gameTimeRemaining,
      matchPhase: gp.matchPhase,
      isOvertime: gp.isOvertime,
      isUnlimitedTime: gp.isUnlimitedTime,
      hadActivePlay: this.hadActivePlay,
      lastValidClockSec: this.lastValidClockSec,
      countdownElapsedMs: this.countdownStartedWallMs !== null ? nowWall - this.countdownStartedWallMs : null,
      overtimeElapsedSec: this.overtimeStartedWallMs !== null ? (nowWall - this.overtimeStartedWallMs) / 1000 : 0,
      defaultDurationSec: 300,
    });
    this.lastValidClockSec = hudClock.nextValidClockSec;

    // Emit live Broadcast Scoreboard + Kickoff Countdown ONLY when visible HUD values change
    // (or on a quiet 2s heartbeat) so Electron never wastes GPU/IPC cycles during 240Hz gameplay!
    const isPausedNow = gp.matchPhase === 6;
    const pauseChanged = isPausedNow !== this.lastHudPaused;
    const phaseChanged = gp.matchPhase !== this.lastHudPhase;
    if (this.meta && this.onLiveHudTick && gp.matchPhase >= 1 && gp.matchPhase <= 6) {
      const oppScoreNow = humanTeam === 0 ? gp.orangeScore : gp.blueScore;
      const matchFmt = this.meta.matchFormat === "short" ? "short" : "long";
      const ff = evaluateForfeitEligibility({
        matchFormat: matchFmt,
        activePlaySeconds: this.activePlaySeconds,
        gameTimeRemaining: hudClock.displayClockSec,
        oppScore: oppScoreNow,
        isOvertime: gp.isOvertime,
      });
      const clockSecInt = Math.max(0, Math.floor(hudClock.displayClockSec));
      const hudSig = `${gp.blueScore}|${gp.orangeScore}|${clockSecInt}|${gp.isOvertime ? 1 : 0}|${hudClock.kickoffLabel}|${isPausedNow ? 1 : 0}|${ff.unlocked ? 1 : 0}|${ff.unlockInSec}`;
      const hudChanged = hudSig !== this.lastHudSignature;
      if (pauseChanged || phaseChanged || hudChanged || nowWall - this.lastHudEmitWallMs >= 2000) {
        this.lastHudEmitWallMs = nowWall;
        this.lastHudPaused = isPausedNow;
        this.lastHudPhase = gp.matchPhase;
        this.lastHudSignature = hudSig;
        this.onLiveHudTick({
          playlist: this.meta.playlist,
          mode: this.meta.mode,
          matchFormat: matchFmt,
          arena: this.meta.arena,
          blueScore: gp.blueScore,
          orangeScore: gp.orangeScore,
          gameTimeRemaining: hudClock.displayClockSec,
          activePlaySeconds: Math.round(this.activePlaySeconds),
          isOvertime: gp.isOvertime,
          isPaused: isPausedNow,
          matchPhase: gp.matchPhase,
          kickoffLabel: hudClock.kickoffLabel,
          forfeitUnlocked: ff.unlocked,
          forfeitUnlockInSec: ff.unlockInSec,
          isSpectator: Boolean(this.meta.isSpectator),
          spectatingFriendName: this.meta.spectatingFriendName,
        });
      }
    }

    // In Spectator mode, never trigger match-end MMR recording or mercy-rule actions!
    if (this.meta?.isSpectator) {
      return;
    }

    // Track per-bot peak scoreboards so every bot's real Goals/Assists/Saves/Shots sync to the Tracker!
    for (const p of gp.players) {
      if (!p.isBot || !p.name) continue;
      const key = p.name.toLowerCase();
      const prev = this.peakBotScoreboards.get(key) || { score: 0, goals: 0, assists: 0, saves: 0, shots: 0 };
      this.peakBotScoreboards.set(key, {
        score: Math.max(prev.score, p.score),
        goals: Math.max(prev.goals, p.goals),
        assists: Math.max(prev.assists, p.assists),
        saves: Math.max(prev.saves, p.saves),
        shots: Math.max(prev.shots, p.shots),
      });
      if (gp.matchPhase === 3) {
        const mv = this.botMovementMap.get(key);
        if (!mv) {
          this.botMovementMap.set(key, { lastX: p.locX, lastY: p.locY, totalDist: 0 });
        } else {
          const step = Math.hypot(p.locX - mv.lastX, p.locY - mv.lastY);
          // Ignore kickoff teleports (>1500 uu in one frame)
          if (step > 2 && step < 1500) {
            mv.totalDist += step;
          }
          mv.lastX = p.locX;
          mv.lastY = p.locY;
        }
      }
    }

    // Apply subtle rank-accurate human consistency modulation to AI bot cars only
    this.applyHumanConsistencyModulation(gp);

    if (human) {
      // Preserve peak seen scoreboard stats so Rocket League's final post-match tick never zeroes Saves/Shots!
      this.peakHumanScoreboard = {
        score: Math.max(this.peakHumanScoreboard.score, human.score),
        goals: Math.max(this.peakHumanScoreboard.goals, human.goals),
        assists: Math.max(this.peakHumanScoreboard.assists, human.assists),
        saves: Math.max(this.peakHumanScoreboard.saves, human.saves),
        shots: Math.max(this.peakHumanScoreboard.shots, human.shots),
        demos: Math.max(this.peakHumanScoreboard.demos, human.demolitions),
        ownGoals: Math.max(this.peakHumanScoreboard.ownGoals, human.ownGoals),
      };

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

    const evalRes = evaluateMatchEndCondition({
      blueScore: gp.blueScore,
      orangeScore: gp.orangeScore,
      matchPhase: gp.matchPhase,
      isOvertime: gp.isOvertime,
      samples: this.samples,
      matchFormat: this.meta?.matchFormat === "short" ? "short" : "long",
      hadActivePlay: this.hadActivePlay,
      gameTimeRemaining: gp.gameTimeRemaining,
      isUnlimitedTime: gp.isUnlimitedTime,
      activePlaySeconds: this.activePlaySeconds,
    });

    if (evalRes.action === "warn_mercy") {
      if (!this.mercyWarningActive) {
        this.mercyWarningActive = true;
        const myScore = humanTeam === 0 ? gp.blueScore : gp.orangeScore;
        const oppScore = humanTeam === 0 ? gp.orangeScore : gp.blueScore;
        const humanLeading = myScore > oppScore;
        this.onMercyWarning?.({
          blueScore: gp.blueScore,
          orangeScore: gp.orangeScore,
          diff: evalRes.diff,
          humanLeading,
          message: humanLeading
            ? `20-goal lead (${gp.blueScore}–${gp.orangeScore})! If 1 more goal is scored, the match will close and you will WIN MMR.`
            : `20-goal deficit (${gp.blueScore}–${gp.orangeScore})! If 1 more goal is scored, the match will close and you will LOSE MMR.`,
        });
      }
      return;
    }

    if (evalRes.diff < MERCY_WARNING_DIFF && this.mercyWarningActive) {
      this.mercyWarningActive = false;
      this.onMercyCleared?.();
    }

    if (evalRes.action === "end_mercy" && !this.finished) {
      this.finalizeMatch(gp, "mercy_rule");
      return;
    }

    if (gp.matchPhase === 4 || gp.matchPhase === 5) {
      this.lastGoalOrReplayAtMs = Date.now();
    }

    if ((evalRes.action === "end_normal" || evalRes.action === "end_overtime") && !this.finished) {
      // If a 0-second goal or final goal replay just finished or is transitioning via Inactive (0),
      // wait cleanly until Rocket League reaches Ended (7: "BLUE WON / ORANGE WON") and hold 2.4s on the winner screen!
      const recentlyInReplay = Date.now() - this.lastGoalOrReplayAtMs < 4500;
      if (gp.matchPhase === 0 && recentlyInReplay) {
        return;
      }
      if (!this.matchEndedHoldTimer) {
        const endReason = evalRes.action === "end_overtime" ? "overtime" : "normal";
        const snapshot = gp;
        const holdMs = gp.matchPhase === 7 ? 2400 : 1200;
        this.matchEndedHoldTimer = setTimeout(() => {
          this.matchEndedHoldTimer = null;
          if (!this.finished && this.active) {
            this.finalizeMatch(this.latestPacket || snapshot, endReason);
          }
        }, holdMs);
      }
      return;
    }

    // Safety net for Short Match (First to 5 / Max5): ALWAYS let the 5th-goal replay finish first!
    // Never cut off matchPhase === 4 (GoalScored) or 5 (Replay); defer until replay ends & Blue/Orange Won displays.
    if (
      this.meta?.matchFormat === "short" &&
      Math.max(gp.blueScore, gp.orangeScore) >= 5 &&
      gp.blueScore !== gp.orangeScore &&
      this.hadActivePlay &&
      !this.finished &&
      !this.shortFt5FinishTimer
    ) {
      const scheduleShortFallback = () => {
        this.shortFt5FinishTimer = setTimeout(() => {
          this.shortFt5FinishTimer = null;
          if (this.finished || !this.active) return;
          const latest = this.latestPacket || gp;
          if (latest.matchPhase === 4 || latest.matchPhase === 5) {
            // Replay is still playing — wait another 2.5s!
            scheduleShortFallback();
            return;
          }
          this.finalizeMatch(latest, latest.isOvertime ? "overtime" : "normal");
        }, 10_000);
      };
      scheduleShortFallback();
    }

    // Safety net for Overtime golden goal: ALWAYS let the OT golden goal replay finish & show Blue/Orange Won!
    if (
      gp.isOvertime &&
      gp.blueScore !== gp.orangeScore &&
      this.samples >= 8 &&
      !this.finished &&
      !this.otGoldenGoalTimer
    ) {
      const scheduleOtFallback = () => {
        this.otGoldenGoalTimer = setTimeout(() => {
          this.otGoldenGoalTimer = null;
          if (this.finished || !this.active) return;
          const latest = this.latestPacket || gp;
          if (latest.matchPhase === 4 || latest.matchPhase === 5) {
            scheduleOtFallback();
            return;
          }
          this.finalizeMatch(latest, "overtime");
        }, 12_000);
      };
      scheduleOtFallback();
    }
  }

  /**
   * Forces match finalization when a user leaves mid-match or clicks END MATCH in Kickoff Hub.
   * Ensures EVERY played match (even forfeits / early leaves) awards/deducts MMR & updates stats cards.
   */
  public forceFinalize(
    reason: "forfeit" | "normal" = "forfeit"
  ): { summary: MatchTelemetrySummary; career: CareerProfile } | null {
    if (!this.active || !this.meta || this.finished) return null;
    const elapsedWallSec = Math.max(1, Math.round((Date.now() - this.sessionStartedWallMs) / 1000));
    if (!this.hadActivePlay && this.packetsReceived < 5 && elapsedWallSec < 6) {
      this.stop();
      return null;
    }
    const fallbackPacket: DecodedGamePacket = this.latestPacket || {
      secondsElapsed: elapsedWallSec,
      gameTimeRemaining: Math.max(0, 300 - elapsedWallSec),
      isOvertime: false,
      isUnlimitedTime: false,
      matchPhase: 7,
      blueScore: 0,
      orangeScore: 0,
      ballX: 0,
      ballY: 0,
      ballZ: 93,
      players: [],
    };
    return this.finalizeMatch(fallbackPacket, reason);
  }

  private finalizeMatch(
    gp: DecodedGamePacket,
    endReason: "normal" | "overtime" | "mercy_rule" | "forfeit"
  ): { summary: MatchTelemetrySummary; career: CareerProfile } | null {
    if (!this.meta || this.finished) return null;
    if (this.meta.isSpectator) {
      this.stop();
      return null;
    }
    this.finished = true;
    if (this.otGoldenGoalTimer) {
      clearTimeout(this.otGoldenGoalTimer);
      this.otGoldenGoalTimer = null;
    }
    if (this.shortFt5FinishTimer) {
      clearTimeout(this.shortFt5FinishTimer);
      this.shortFt5FinishTimer = null;
    }
    if (this.matchEndedHoldTimer) {
      clearTimeout(this.matchEndedHoldTimer);
      this.matchEndedHoldTimer = null;
    }
    this.lastGoalOrReplayAtMs = 0;
    if (this.leaveWatchdogTimer) {
      clearInterval(this.leaveWatchdogTimer);
      this.leaveWatchdogTimer = null;
    }
    if (this.mercyWarningActive) {
      this.mercyWarningActive = false;
      this.onMercyCleared?.();
    }

    const { human, humanTeam } = resolveLocalHumanTarget(
      gp.players,
      this.meta.expectedHumanTeam,
      this.meta.localPlayerName,
      this.lastHumanState?.team ?? 0
    );
    const myScore = humanTeam === 0 ? gp.blueScore : gp.orangeScore;
    const oppScore = humanTeam === 0 ? gp.orangeScore : gp.blueScore;

    let won = myScore > oppScore;
    let forfeitReasonOverride = "";
    let effectiveEndReason = endReason;
    if (endReason === "forfeit") {
      const fEval = evaluateForfeitOutcome({
        myScore,
        oppScore,
        opponentCarsSeen: this.opponentCarsSeen,
        activePlaySeconds: this.activePlaySeconds,
        matchFormat: this.meta.matchFormat === "short" ? "short" : "long",
        gameTimeRemaining: gp.gameTimeRemaining,
        isOvertime: gp.isOvertime,
        matchPhase: gp.matchPhase,
      });
      if (fEval.outcome === "void") {
        this.onMatchVoided?.({
          reason: fEval.reason,
          blueScore: gp.blueScore,
          orangeScore: gp.orangeScore,
        });
        this.stop();
        return null;
      }
      won = fEval.outcome === "win";
      if (fEval.naturalFinish) {
        effectiveEndReason = gp.isOvertime ? "overtime" : "normal";
      } else {
        forfeitReasonOverride = fEval.reason;
      }
    }

    // Anti-Cheat Integrity Void: if Match Admin score tampering was detected, void MMR completely!
    if (this.integrityTampered) {
      this.onMatchVoided?.({
        reason: `Integrity violation (${this.tamperReason}) — 0 MMR awarded.`,
        blueScore: gp.blueScore,
        orangeScore: gp.orangeScore,
      });
      this.stop();
      return null;
    }

    const careerBefore = loadCareerProfile();
    const effectivePlaylist = normalizePlaylistId(this.meta.playlist);
    const plBefore = careerBefore.playlists[effectivePlaylist];
    const mmrBefore = plBefore?.mmr ?? this.meta.playerMmr;
    const isCasual = effectivePlaylist.startsWith("casual");

    // Pre-detect any bots that stood still or played horribly so blowout MMR scaling applies accurately!
    const stoodStillBots = new Set<string>();
    const oppTeam: 0 | 1 = humanTeam === 0 ? 1 : 0;
    let oppBotTerrible = false;
    for (const b of this.meta.botParticipants || []) {
      const key = b.gamertag.toLowerCase();
      const mv = this.botMovementMap.get(key);
      const stoodStill = Boolean(this.activePlaySeconds >= 15 && mv && mv.totalDist < 220);
      if (stoodStill) stoodStillBots.add(key);
      if (b.team === oppTeam && won) {
        const st = this.peakBotScoreboards.get(key);
        if (isTerribleBotPerformance({ goalsFor: oppScore, goalsAgainst: myScore, stats: st, stoodStill })) {
          oppBotTerrible = true;
        }
      }
    }

    const matchFormat = this.meta.matchFormat === "short" ? "short" : "long";
    const mmrRes = calculateMmrDelta({
      playerMmr: mmrBefore,
      opponentMmr: this.meta.opponentAvgMmr,
      won,
      goalsFor: myScore,
      goalsAgainst: oppScore,
      isCasual,
      matchesPlayed: plBefore?.matchesPlayed ?? 0,
      isOvertime: gp.isOvertime || endReason === "overtime",
      matchFormat,
      opponentTerribleStats: oppBotTerrible,
    });

    const rawBotUpdates = computeBotMmrUpdates({
      botParticipants: this.meta.botParticipants || [],
      blueScore: gp.blueScore,
      orangeScore: gp.orangeScore,
      humanTeam,
      humanMmr: mmrBefore,
      playlist: effectivePlaylist,
      isOvertime: gp.isOvertime || endReason === "overtime",
      matchFormat,
      botScoreboards: this.peakBotScoreboards,
      stoodStillBots,
    });

    const botMmrUpdates: BotMmrUpdate[] = rawBotUpdates.map((b) => {
      const key = b.gamertag.toLowerCase();
      const stats = this.peakBotScoreboards.get(key);
      const mv = this.botMovementMap.get(key);
      const stoodStill = Boolean(this.activePlaySeconds >= 15 && mv && mv.totalDist < 220);
      if (stoodStill && this.meta) {
        recordBotFeedback({
          botId: b.botId,
          botEngine: b.botEngine,
          gamertag: b.gamertag,
          mode: this.meta.mode,
          verdict: "afk_broken",
          autoDetected: true,
        });
      }
      const oppScoreStr = b.team === 0 ? `${gp.blueScore}-${gp.orangeScore}` : `${gp.orangeScore}-${gp.blueScore}`;
      return {
        ...b,
        goals: stats?.goals ?? 0,
        assists: stats?.assists ?? 0,
        saves: stats?.saves ?? 0,
        shots: stats?.shots ?? 0,
        score: stats?.score ?? 0,
        arena: this.meta?.arena || "Stadium_P",
        matchScore: oppScoreStr,
        opponentLabel: b.team === humanTeam ? this.meta?.opponents?.[0] || "Opponents" : human?.name || "Player",
        stoodStill,
      };
    });

    const n = Math.max(1, this.samples);
    const scoreboard = {
      score: Math.max(this.peakHumanScoreboard.score, human?.score ?? 0),
      goals: Math.max(this.peakHumanScoreboard.goals, human?.goals ?? 0),
      assists: Math.max(this.peakHumanScoreboard.assists, human?.assists ?? 0),
      saves: Math.max(this.peakHumanScoreboard.saves, human?.saves ?? 0),
      shots: Math.max(this.peakHumanScoreboard.shots, human?.shots ?? 0),
      demos: Math.max(this.peakHumanScoreboard.demos, human?.demolitions ?? 0),
      ownGoals: Math.max(this.peakHumanScoreboard.ownGoals, human?.ownGoals ?? 0),
    };

    const shotAccuracyPct =
      scoreboard.shots > 0 ? Math.min(100, (scoreboard.goals / scoreboard.shots) * 100) : 0;
    const saveRatePct =
      scoreboard.saves + oppScore > 0
        ? Math.min(100, (scoreboard.saves / (scoreboard.saves + oppScore)) * 100)
        : 100;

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
      saveRatePct: Math.round(saveRatePct * 10) / 10,
    };

    const { weakPoints, pillars } = generateWeakPointDiagnostics(
      metrics,
      scoreboard,
      oppScore,
      this.hadTeammates,
      mmrBefore
    );

    const finalReason =
      effectiveEndReason === "forfeit"
        ? forfeitReasonOverride ||
          (won
            ? `Match ended with commanding lead (${gp.blueScore}–${gp.orangeScore})`
            : `Forfeited while trailing (${gp.blueScore}–${gp.orangeScore})`)
        : effectiveEndReason === "mercy_rule"
          ? won
            ? `21-goal Mercy Rule win (${gp.blueScore}–${gp.orangeScore})`
            : `21-goal Mercy Rule defeat (${gp.blueScore}–${gp.orangeScore})`
          : mmrRes.reason;

    const summary: MatchTelemetrySummary = {
      matchId: `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      playlist: effectivePlaylist,
      mode: this.meta.mode,
      matchFormat,
      arena: this.meta.arena,
      won,
      blueScore: gp.blueScore,
      orangeScore: gp.orangeScore,
      humanTeam,
      isOvertime: gp.isOvertime || effectiveEndReason === "overtime",
      endReason: effectiveEndReason,
      durationSeconds: Math.max(1, Math.round(gp.secondsElapsed)),
      mmrBefore,
      mmrAfter: mmrRes.newMmr,
      mmrDelta: mmrRes.delta,
      mmrReason: finalReason,
      opponentAvgMmr: this.meta.opponentAvgMmr,
      opponents: this.meta.opponents,
      teammates: this.meta.teammates,
      botMmrUpdates,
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
    return { summary, career: updatedCareer };
  }

  getForfeitEligibility(): { unlocked: boolean; unlockInSec: number; active: boolean } {
    if (!this.active || !this.meta) return { unlocked: false, unlockInSec: 150, active: false };
    const gp = this.latestPacket;
    const { humanTeam } = resolveLocalHumanTarget(
      gp?.players || [],
      this.meta.expectedHumanTeam,
      this.meta.localPlayerName,
      this.lastHumanState?.team ?? 0
    );
    const oppScore = gp ? (humanTeam === 0 ? gp.orangeScore : gp.blueScore) : 0;
    const res = evaluateForfeitEligibility({
      matchFormat: this.meta.matchFormat === "short" ? "short" : "long",
      activePlaySeconds: this.activePlaySeconds,
      gameTimeRemaining: gp?.gameTimeRemaining ?? 300,
      oppScore,
      isOvertime: gp?.isOvertime,
    });
    return { ...res, active: true };
  }

  getSpawnedBotCount(): number {
    return this.spawnedBotCount;
  }

  getLiveSnapshot(): DecodedGamePacket | null {
    return this.latestPacket;
  }

  getDiagnostics() {
    return {
      active: this.active,
      connected: this.connected,
      packetsReceived: this.packetsReceived,
      samples: this.samples,
      matchPhase: this.latestPacket?.matchPhase ?? 0,
      blueScore: this.latestPacket?.blueScore ?? 0,
      orangeScore: this.latestPacket?.orangeScore ?? 0,
    };
  }

  stop() {
    this.active = false;
    this.connected = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.otGoldenGoalTimer) {
      clearTimeout(this.otGoldenGoalTimer);
      this.otGoldenGoalTimer = null;
    }
    if (this.shortFt5FinishTimer) {
      clearTimeout(this.shortFt5FinishTimer);
      this.shortFt5FinishTimer = null;
    }
    if (this.matchEndedHoldTimer) {
      clearTimeout(this.matchEndedHoldTimer);
      this.matchEndedHoldTimer = null;
    }
    this.lastGoalOrReplayAtMs = 0;
    if (this.leaveWatchdogTimer) {
      clearInterval(this.leaveWatchdogTimer);
      this.leaveWatchdogTimer = null;
    }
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

/**
 * Records a match result broadcast by the Party Leader on a squadmate's client PC,
 * guaranteeing every real friend in a private squad receives accurate MMR, rank progression,
 * and saved match stats on their personal Stats Card even when the Host ran RLBotServer.
 */
export function recordSquadClientMatchResult(params: {
  playlist: PlaylistId;
  mode: string;
  matchFormat?: "long" | "short";
  arena: string;
  blueScore: number;
  orangeScore: number;
  humanTeam: 0 | 1;
  isOvertime: boolean;
  endReason: "normal" | "overtime" | "mercy_rule" | "forfeit";
  opponentAvgMmr: number;
  opponents: string[];
  teammates: string[];
  durationSeconds?: number;
  scoreboard?: Partial<MatchTelemetrySummary["scoreboard"]>;
}): { summary: MatchTelemetrySummary; career: CareerProfile; deduplicated?: boolean } {
  const careerBefore = loadCareerProfile();
  const effectivePlaylist = normalizePlaylistId(params.playlist);

  // Deduplication guard: if THIS PC's local LiveMatchTelemetryObserver already recorded this exact match
  // within the last 30 seconds, return the existing real telemetry summary without double-recording!
  const now = Date.now();
  const recentExisting = careerBefore.matchHistory.find(
    (m) =>
      Math.abs(now - m.timestamp) <= 30_000 &&
      m.arena === params.arena &&
      m.blueScore === params.blueScore &&
      m.orangeScore === params.orangeScore &&
      m.mode === params.mode
  );
  if (recentExisting) {
    return { summary: recentExisting, career: careerBefore, deduplicated: true };
  }

  const plBefore = careerBefore.playlists[effectivePlaylist];
  const mmrBefore = plBefore?.mmr ?? 600;
  const isCasual = effectivePlaylist.startsWith("casual");
  const myScore = params.humanTeam === 0 ? params.blueScore : params.orangeScore;
  const oppScore = params.humanTeam === 0 ? params.orangeScore : params.blueScore;
  const won = params.endReason === "forfeit" ? myScore - oppScore >= 21 : myScore > oppScore;

  const mmrRes = calculateMmrDelta({
    playerMmr: mmrBefore,
    opponentMmr: params.opponentAvgMmr || mmrBefore,
    won,
    goalsFor: myScore,
    goalsAgainst: oppScore,
    isCasual,
    matchesPlayed: plBefore?.matchesPlayed ?? 0,
    isOvertime: params.isOvertime || params.endReason === "overtime",
    matchFormat: params.matchFormat === "short" ? "short" : "long",
  });

  const sb = {
    score: params.scoreboard?.score ?? myScore * 120 + 180,
    goals: params.scoreboard?.goals ?? 0,
    assists: params.scoreboard?.assists ?? 0,
    saves: params.scoreboard?.saves ?? 0,
    shots: params.scoreboard?.shots ?? 0,
    demos: params.scoreboard?.demos ?? 0,
    ownGoals: params.scoreboard?.ownGoals ?? 0,
  };

  const summary: MatchTelemetrySummary = {
    matchId: `m-sq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    playlist: effectivePlaylist,
    mode: params.mode,
    matchFormat: params.matchFormat === "short" ? "short" : "long",
    arena: params.arena,
    won,
    blueScore: params.blueScore,
    orangeScore: params.orangeScore,
    humanTeam: params.humanTeam,
    isOvertime: params.isOvertime,
    endReason: params.endReason,
    durationSeconds: Math.max(10, params.durationSeconds ?? 300),
    mmrBefore,
    mmrAfter: mmrRes.newMmr,
    mmrDelta: mmrRes.delta,
    mmrReason:
      params.endReason === "forfeit" && !won
        ? `Squad match ended early (${params.blueScore}–${params.orangeScore})`
        : mmrRes.reason,
    opponentAvgMmr: params.opponentAvgMmr || mmrBefore,
    opponents: params.opponents,
    teammates: params.teammates,
    botMmrUpdates: [],
    scoreboard: sb,
    metrics: {
      samplesCollected: 120,
      avgBoost: 42,
      zeroBoostPct: 10,
      fullBoostPct: 10,
      avgSpeedUu: 1380,
      supersonicPct: 26,
      slowPct: 14,
      airbornePct: 14,
      defensiveThirdPct: 33,
      midfieldPct: 36,
      offensiveThirdPct: 31,
      avgBallDistUu: 1450,
      doubleCommitPct: 8,
      overcommitsLeadingToGoals: 0,
      kickoffGoalsConceded: 0,
      shotAccuracyPct: sb.shots > 0 ? Math.min(100, Math.round((sb.goals / sb.shots) * 100)) : 0,
      saveRatePct: sb.saves + oppScore > 0 ? Math.round((sb.saves / (sb.saves + oppScore)) * 100) : 100,
    },
    pillars: {
      boost: 74,
      speed: 74,
      positioning: 74,
      defense: won ? 78 : 66,
      offense: won ? 80 : 65,
      kickoffs: 75,
    },
    weakPoints: [],
  };

  const career = recordCompletedMatchInCareer(summary);
  return { summary, career };
}
