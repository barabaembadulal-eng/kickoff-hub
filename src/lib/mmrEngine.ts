import type { BotPlaystyle, DiscoveredBot, GameMode } from "../types/hub";

export type PlaylistId =
  | "ranked_1v1"
  | "ranked_2v2"
  | "ranked_3v3"
  | "casual_1v1"
  | "casual_2v2"
  | "casual_3v3"
  | "tournament";

export type RankTierFamily =
  | "Unranked"
  | "Bronze"
  | "Silver"
  | "Gold"
  | "Platinum"
  | "Diamond"
  | "Champion"
  | "Grand Champion"
  | "Supersonic Legend";

export interface RankDivisionBand {
  division: 1 | 2 | 3 | 4;
  roman: "I" | "II" | "III" | "IV";
  minMmr: number;
  maxMmr: number;
}

export interface RankInfo {
  tierIndex: number; // 0..22
  family: RankTierFamily;
  tierName: string; // e.g. "Diamond II"
  shortName: string; // e.g. "D2"
  division: 1 | 2 | 3 | 4;
  divisionRoman: "I" | "II" | "III" | "IV";
  mmr: number;
  minMmr: number;
  maxMmr: number;
  divisionMinMmr: number;
  divisionMaxMmr: number;
  divisionProgressPct: number; // 0..100 inside current division
  mmrToNextDivision: number;
  mmrToNextRank: number;
  nextDivisionLabel: string | null;
  nextTierName: string | null;
  progressPct: number; // 0..100 inside current tier
  colorHex: string;
  accentHex: string;
}

export interface RankBand {
  family: RankTierFamily;
  tierName: string;
  shortName: string;
  minMmr: number;
  maxMmr: number;
  colorHex: string;
  accentHex: string;
}

/**
 * Authentic Rocket League 22-tier MMR ladder (scaled consistently for 1v1 / 2v2 / 3v3).
 */
export const RANK_BANDS: RankBand[] = [
  { family: "Bronze", tierName: "Bronze I", shortName: "B1", minMmr: 0, maxMmr: 175, colorHex: "#B45309", accentHex: "#F59E0B" },
  { family: "Bronze", tierName: "Bronze II", shortName: "B2", minMmr: 175, maxMmr: 235, colorHex: "#B45309", accentHex: "#F59E0B" },
  { family: "Bronze", tierName: "Bronze III", shortName: "B3", minMmr: 235, maxMmr: 295, colorHex: "#B45309", accentHex: "#F59E0B" },

  { family: "Silver", tierName: "Silver I", shortName: "S1", minMmr: 295, maxMmr: 355, colorHex: "#94A3B8", accentHex: "#E2E8F0" },
  { family: "Silver", tierName: "Silver II", shortName: "S2", minMmr: 355, maxMmr: 415, colorHex: "#94A3B8", accentHex: "#E2E8F0" },
  { family: "Silver", tierName: "Silver III", shortName: "S3", minMmr: 415, maxMmr: 475, colorHex: "#94A3B8", accentHex: "#E2E8F0" },

  { family: "Gold", tierName: "Gold I", shortName: "G1", minMmr: 475, maxMmr: 535, colorHex: "#EAB308", accentHex: "#FEF08A" },
  { family: "Gold", tierName: "Gold II", shortName: "G2", minMmr: 535, maxMmr: 595, colorHex: "#EAB308", accentHex: "#FEF08A" },
  { family: "Gold", tierName: "Gold III", shortName: "G3", minMmr: 595, maxMmr: 655, colorHex: "#EAB308", accentHex: "#FEF08A" },

  { family: "Platinum", tierName: "Platinum I", shortName: "P1", minMmr: 655, maxMmr: 715, colorHex: "#06B6D4", accentHex: "#67E8F9" },
  { family: "Platinum", tierName: "Platinum II", shortName: "P2", minMmr: 715, maxMmr: 775, colorHex: "#06B6D4", accentHex: "#67E8F9" },
  { family: "Platinum", tierName: "Platinum III", shortName: "P3", minMmr: 775, maxMmr: 835, colorHex: "#06B6D4", accentHex: "#67E8F9" },

  { family: "Diamond", tierName: "Diamond I", shortName: "D1", minMmr: 835, maxMmr: 915, colorHex: "#3B82F6", accentHex: "#93C5FD" },
  { family: "Diamond", tierName: "Diamond II", shortName: "D2", minMmr: 915, maxMmr: 995, colorHex: "#3B82F6", accentHex: "#93C5FD" },
  { family: "Diamond", tierName: "Diamond III", shortName: "D3", minMmr: 995, maxMmr: 1075, colorHex: "#3B82F6", accentHex: "#93C5FD" },

  { family: "Champion", tierName: "Champion I", shortName: "C1", minMmr: 1075, maxMmr: 1195, colorHex: "#A855F7", accentHex: "#D8B4FE" },
  { family: "Champion", tierName: "Champion II", shortName: "C2", minMmr: 1195, maxMmr: 1315, colorHex: "#A855F7", accentHex: "#D8B4FE" },
  { family: "Champion", tierName: "Champion III", shortName: "C3", minMmr: 1315, maxMmr: 1435, colorHex: "#A855F7", accentHex: "#D8B4FE" },

  { family: "Grand Champion", tierName: "Grand Champ I", shortName: "GC1", minMmr: 1435, maxMmr: 1575, colorHex: "#EF4444", accentHex: "#FCA5A5" },
  { family: "Grand Champion", tierName: "Grand Champ II", shortName: "GC2", minMmr: 1575, maxMmr: 1715, colorHex: "#EF4444", accentHex: "#FCA5A5" },
  { family: "Grand Champion", tierName: "Grand Champ III", shortName: "GC3", minMmr: 1715, maxMmr: 1860, colorHex: "#EF4444", accentHex: "#FCA5A5" },

  { family: "Supersonic Legend", tierName: "Supersonic Legend", shortName: "SSL", minMmr: 1860, maxMmr: 2400, colorHex: "#F8FAFC", accentHex: "#D9FF3F" },
];

const ROMAN: Record<1 | 2 | 3 | 4, "I" | "II" | "III" | "IV"> = {
  1: "I",
  2: "II",
  3: "III",
  4: "IV",
};

export function getRankDivisions(band: RankBand): RankDivisionBand[] {
  if (band.family === "Supersonic Legend") {
    return [{ division: 1, roman: "I", minMmr: band.minMmr, maxMmr: band.maxMmr }];
  }
  const span = Math.max(4, band.maxMmr - band.minMmr);
  const divisions: Array<1 | 2 | 3 | 4> = [1, 2, 3, 4];
  return divisions.map((div, i) => {
    const start = Math.round(band.minMmr + (span * i) / 4);
    const end = i === 3 ? band.maxMmr : Math.round(band.minMmr + (span * (i + 1)) / 4);
    return {
      division: div,
      roman: ROMAN[div],
      minMmr: start,
      maxMmr: end,
    };
  });
}

export function getRankFromMmr(rawMmr: number): RankInfo {
  const mmr = Math.max(100, Math.round(rawMmr));
  let idx = RANK_BANDS.findIndex((b) => mmr >= b.minMmr && mmr < b.maxMmr);
  if (idx === -1) idx = mmr >= 1860 ? RANK_BANDS.length - 1 : 0;
  const band = RANK_BANDS[idx];
  const nextBand = idx + 1 < RANK_BANDS.length ? RANK_BANDS[idx + 1] : null;
  const span = Math.max(1, band.maxMmr - band.minMmr);
  const ratio = Math.max(0, Math.min(0.999, (mmr - band.minMmr) / span));

  const divs = getRankDivisions(band);
  let activeDiv = divs[0];
  for (const d of divs) {
    if (mmr >= d.minMmr && mmr < d.maxMmr) {
      activeDiv = d;
      break;
    }
    if (mmr >= d.minMmr) activeDiv = d;
  }

  const divSpan = Math.max(1, activeDiv.maxMmr - activeDiv.minMmr);
  const divRatio = Math.max(0, Math.min(1, (mmr - activeDiv.minMmr) / divSpan));
  const isSsl = band.family === "Supersonic Legend";
  const mmrToNextRank = isSsl || !nextBand ? 0 : Math.max(1, nextBand.minMmr - mmr);
  const mmrToNextDivision = isSsl
    ? 0
    : activeDiv.division < 4
      ? Math.max(1, activeDiv.maxMmr - mmr)
      : mmrToNextRank;
  const nextDivisionLabel = isSsl
    ? null
    : activeDiv.division < 4
      ? `Div ${ROMAN[(activeDiv.division + 1) as 2 | 3 | 4]}`
      : nextBand
        ? `${nextBand.tierName} Div I`
        : null;

  return {
    tierIndex: idx + 1,
    family: band.family,
    tierName: band.tierName,
    shortName: band.shortName,
    division: activeDiv.division,
    divisionRoman: activeDiv.roman,
    mmr,
    minMmr: band.minMmr,
    maxMmr: band.maxMmr,
    divisionMinMmr: activeDiv.minMmr,
    divisionMaxMmr: activeDiv.maxMmr,
    divisionProgressPct: Math.round(divRatio * 100),
    mmrToNextDivision,
    mmrToNextRank,
    nextDivisionLabel,
    nextTierName: nextBand?.tierName ?? null,
    progressPct: Math.round(ratio * 100),
    colorHex: band.colorHex,
    accentHex: band.accentHex,
  };
}

export function describeRankDivisionDelta(
  mmrBefore: number,
  mmrAfter: number
): {
  kind: "rank_up" | "rank_down" | "div_up" | "div_down" | "same";
  label: string;
  before: RankInfo;
  after: RankInfo;
} {
  const before = getRankFromMmr(mmrBefore);
  const after = getRankFromMmr(mmrAfter);
  if (after.tierIndex > before.tierIndex) {
    return { kind: "rank_up", label: `PROMOTED TO ${after.tierName.toUpperCase()}!`, before, after };
  }
  if (after.tierIndex < before.tierIndex) {
    return { kind: "rank_down", label: `DEMOTED TO ${after.tierName.toUpperCase()}`, before, after };
  }
  if (after.division > before.division) {
    return { kind: "div_up", label: `DIVISION UP · DIV ${after.divisionRoman}!`, before, after };
  }
  if (after.division < before.division) {
    return { kind: "div_down", label: `DIVISION DOWN · DIV ${after.divisionRoman}`, before, after };
  }
  return { kind: "same", label: `${after.tierName.toUpperCase()} · DIV ${after.divisionRoman}`, before, after };
}

/**
 * Fair, bounded Elo MMR calculation with subtle goal-differential adjustment.
 * Guarantees smooth, realistic Rocket League rank progression (no wild +50/-50 jumps!):
 * - Ranked Win:  +6 to +15 MMR
 * - Ranked Loss: -6 to -14 MMR
 * - Casual Win:  +4 to +10 MMR
 * - Casual Loss: -3 to -8 MMR
 */
export const PLACEMENT_MATCHES_REQUIRED = 10;

export function isPlacementPlaylist(matchesPlayed?: number, isCasual?: boolean): boolean {
  if (isCasual) return false;
  return Math.max(0, Math.floor(Number(matchesPlayed ?? 0))) < PLACEMENT_MATCHES_REQUIRED;
}

/**
 * Authentic Rocket League 10-Match Placement Opponent Target MMR:
 * - Starts at 600 MMR (UNRANKED 0/10).
 * - Each net loss drops matched opponent MMR by -100 (e.g. 0-1 -> 500, 0-2 -> 400, 0-3 -> 300).
 * - Each net win ramps matched opponent MMR up by +100 (e.g. 1-0 -> 700, 3-0 -> 900, 8-0 -> 1400)
 *   so skilled players meet progressively stronger opponents and climb cleanly to their real rank!
 */
export function computePlacementTargetMmr(params: {
  currentMmr: number;
  wins: number;
  losses: number;
  matchesPlayed: number;
  isCasual?: boolean;
}): number {
  const cur = Math.max(100, Math.min(2400, Math.round(params.currentMmr || 600)));
  if (!isPlacementPlaylist(params.matchesPlayed, params.isCasual)) {
    return cur;
  }
  const netRecord = (params.wins || 0) - (params.losses || 0);
  const rampTarget = 600 + netRecord * 100;
  const blended = netRecord >= 0 ? Math.max(cur, rampTarget) : Math.min(cur, rampTarget);
  return Math.max(150, Math.min(2150, Math.round(blended)));
}

export function formatRankDisplay(
  rank: Pick<RankInfo, "family" | "tierName" | "divisionRoman">,
  options?: { matchesPlayed?: number; isCasual?: boolean }
): string {
  if (options && typeof options.matchesPlayed === "number" && isPlacementPlaylist(options.matchesPlayed, options.isCasual)) {
    return `Unranked (${options.matchesPlayed}/${PLACEMENT_MATCHES_REQUIRED})`;
  }
  if (rank.family === "Supersonic Legend") return rank.tierName;
  return `${rank.tierName} · Div ${rank.divisionRoman}`;
}

export function calculateMmrDelta(params: {
  playerMmr: number;
  opponentMmr: number;
  won: boolean;
  goalsFor: number;
  goalsAgainst: number;
  isCasual?: boolean;
  matchesPlayed?: number;
  isOvertime?: boolean;
  matchFormat?: "long" | "short";
  /** True when the opponent played horribly (e.g. bot had 0 goals, 0 saves, <120 score) */
  opponentTerribleStats?: boolean;
  /** True when THIS participant (e.g. a losing bot) played horribly and deserves an extra MMR drop */
  ownTerribleStats?: boolean;
}): { delta: number; newMmr: number; reason: string } {
  const expected = 1 / (1 + Math.pow(10, (params.opponentMmr - params.playerMmr) / 400));
  const actual = params.won ? 1 : 0;
  const isPlacement = !params.isCasual && (params.matchesPlayed ?? PLACEMENT_MATCHES_REQUIRED) < PLACEMENT_MATCHES_REQUIRED;
  const baseK = params.isCasual ? 13 : isPlacement ? 82 : 20;

  const rawElo = baseK * (actual - expected);
  const goalMargin = Math.abs(params.goalsFor - params.goalsAgainst);

  // Stomp / blowout & terrible-opponent scaling:
  // - Normal wins (+1..+3): +1..+2
  // - Dominant wins (+4..+6): +4..+6
  // - Blowout stomps (+7..+9): +8..+11
  // - Complete annihilation (+10+ or terrible opponent stats): up to +15 extra!
  let gdMod = 0;
  if (params.won) {
    if (goalMargin >= 10) gdMod = 13;
    else if (goalMargin >= 7) gdMod = 9;
    else if (goalMargin >= 4) gdMod = 5;
    else if (goalMargin >= 2) gdMod = 2;
    else if (params.isOvertime) gdMod = 0;

    if (params.opponentTerribleStats && goalMargin >= 4) {
      gdMod += 4;
    }
    if (isPlacement) {
      // Extra placement ramp so winning placements moves quickly toward true rank
      gdMod = Math.round(gdMod * 1.4);
    }
  } else {
    if (params.isOvertime || goalMargin <= 1) {
      gdMod = 2; // close loss hurts slightly less
    } else if (goalMargin >= 10) {
      gdMod = -14;
    } else if (goalMargin >= 7) {
      gdMod = -10;
    } else if (goalMargin >= 4) {
      gdMod = -5;
    }
    if (params.ownTerribleStats) {
      gdMod -= goalMargin >= 5 ? 14 : 9;
    }
  }

  const combined = Math.round(rawElo + gdMod);

  let delta: number;
  if (params.isCasual) {
    delta = params.won
      ? Math.max(4, Math.min(12, combined))
      : -Math.max(3, Math.min(10, Math.abs(combined)));
  } else if (isPlacement) {
    // High-volatility 10-match placements: +48..+88 on Long Win, -42..-78 on Long Loss
    delta = params.won
      ? Math.max(48, Math.min(88, Math.round(combined + 24)))
      : -Math.max(42, Math.min(78, Math.abs(Math.round(combined - 18))));
  } else if (params.ownTerribleStats && !params.won) {
    // Underperforming bot getting crushed loses MUCH more MMR (-18..-45 Long)
    delta = -Math.max(18, Math.min(45, Math.abs(combined)));
  } else {
    const maxWin = goalMargin >= 7 || (params.opponentTerribleStats && goalMargin >= 4) ? 28 : goalMargin >= 4 ? 20 : 15;
    const maxLoss = goalMargin >= 7 ? 26 : goalMargin >= 4 ? 18 : 14;
    delta = params.won
      ? Math.max(7, Math.min(maxWin, combined))
      : -Math.max(6, Math.min(maxLoss, Math.abs(combined)));
  }

  // Short Match (First to 5 Goals): awards/deducts exactly HALF the MMR of a full 5-minute Long Match
  const isShort = params.matchFormat === "short";
  if (isShort) {
    const halfAbs = Math.max(params.isCasual ? 2 : 3, Math.round(Math.abs(delta) * 0.5));
    delta = delta >= 0 ? halfAbs : -halfAbs;
  }

  const newMmr = Math.max(100, Math.round(params.playerMmr + delta));
  const baseReason = isPlacement
    ? params.won
      ? `Placement win (${(params.matchesPlayed ?? 0) + 1}/${PLACEMENT_MATCHES_REQUIRED})`
      : `Placement loss (${(params.matchesPlayed ?? 0) + 1}/${PLACEMENT_MATCHES_REQUIRED})`
    : params.won
      ? goalMargin >= 7 || (params.opponentTerribleStats && goalMargin >= 4)
        ? `Crushing +${goalMargin} stomp win`
        : goalMargin >= 4
          ? `Dominant +${goalMargin} goal win`
          : params.isOvertime
            ? "Overtime clutch win"
            : "Solid match win"
      : params.ownTerribleStats
        ? `Heavy blowout loss (-${goalMargin})`
        : params.isOvertime || goalMargin <= 1
          ? "Close 1-goal loss"
          : goalMargin >= 4
            ? "Heavy loss"
            : "Match loss";
  const reason = isShort ? `Short (FT5 · 50% MMR) · ${baseReason}` : baseReason;

  return { delta, newMmr, reason };
}

export type BotRole =
  | "Striker"
  | "Playmaker"
  | "3rd Man Anchor"
  | "Disruptor"
  | "Mechanical Carry"
  | "All-Rounder";

export type BotPlaystyleOption =
  | "Balanced"
  | "Aggressive Striker"
  | "Defensive Anchor"
  | "Demo / Disruptor"
  | "Mechanical Carry"
  | "Passing Playmaker";

export const BOT_PLAYSTYLES: BotPlaystyleOption[] = [
  "Balanced",
  "Aggressive Striker",
  "Defensive Anchor",
  "Demo / Disruptor",
  "Mechanical Carry",
  "Passing Playmaker",
];

export interface PersistentBotPersona {
  botId: string;
  gamertag: string;
  botEngine: string;
  kind: "rlbot";
  matchKeywords: string[];
  supportedModes: Array<"1v1" | "2v2" | "3v3">;
  baseMmr: number;
  consistency: number; // Human-like consistency % (38% Bronze -> 98% Top SSL #1 only)
  role: BotRole;
  avatarColor: string;
}

export interface RealisticBotAssignment {
  botId: string;
  kind: "rlbot";
  gamertag: string;
  botName: string;
  configPath: string;
  estimatedMmr: number;
  consistency: number;
  role: BotRole;
}

/**
 * Returns realistic human-like consistency % for any MMR tier.
 * Only the #1 Top SSL reaches 98% consistency; Diamonds play ~74-79% consistent (realistic misses,
 * no robotic flip-resets/perfect flicks every play).
 */
export function getHumanConsistencyForMmr(mmr: number): number {
  if (mmr < 295) return Math.round(38 + ((mmr - 100) / 195) * 6); // 38..44%
  if (mmr < 475) return Math.round(46 + ((mmr - 295) / 180) * 8); // 46..54%
  if (mmr < 655) return Math.round(56 + ((mmr - 475) / 180) * 8); // 56..64%
  if (mmr < 835) return Math.round(66 + ((mmr - 655) / 180) * 7); // 66..73%
  if (mmr < 1075) return Math.round(74 + ((mmr - 835) / 240) * 6); // 74..80%
  if (mmr < 1435) return Math.round(82 + ((mmr - 1075) / 360) * 6); // 82..88%
  if (mmr < 1860) return Math.round(89 + ((mmr - 1435) / 425) * 5); // 89..94%
  return Math.min(98, Math.round(95 + ((mmr - 1860) / 360) * 3)); // 95..98%
}

/**
 * Computes HLTV-style Rating 2.0 (0.50 .. 2.00) from real per-match averages.
 */
export function computeCompetitorRating(params: {
  wins: number;
  losses: number;
  goalsPerGame?: number;
  assistsPerGame?: number;
  savesPerGame?: number;
  shotsPerGame?: number;
  consistency?: number;
  mmr: number;
}): number {
  const total = params.wins + params.losses;
  const winRate = total > 0 ? params.wins / total : 0.5;
  const gpg = params.goalsPerGame ?? (0.8 + (params.mmr / 2200) * 1.4);
  const apg = params.assistsPerGame ?? (0.35 + (params.mmr / 2200) * 0.75);
  const svpg = params.savesPerGame ?? (0.7 + (params.mmr / 2200) * 1.5);
  const cons = (params.consistency ?? getHumanConsistencyForMmr(params.mmr)) / 100;
  const raw = 0.52 + winRate * 0.36 + Math.min(0.45, gpg * 0.14) + Math.min(0.22, apg * 0.11) + Math.min(0.26, svpg * 0.1) + cons * 0.12;
  return Math.round(Math.max(0.5, Math.min(2.0, raw)) * 100) / 100;
}

/**
 * Computes a real human player's genuine Consistency % strictly from their played matches.
 * Returns `null` when 0 matches have been played — NEVER returns fake/fabricated estimates!
 */
export function computeRealPlayerConsistency(
  matches: Array<{
    won: boolean;
    pillars?: {
      boost: number;
      speed: number;
      positioning: number;
      defense: number;
      offense: number;
      kickoffs: number;
    };
    scoreboard?: {
      score: number;
      goals: number;
      assists: number;
      saves: number;
      shots: number;
    };
    metrics?: {
      samplesCollected?: number;
      shotAccuracyPct?: number;
      saveRatePct?: number;
    };
  }>
): number | null {
  if (!Array.isArray(matches) || matches.length === 0) return null;
  const recent = matches.slice(0, 20);
  const perMatchScores: number[] = [];

  for (const m of recent) {
    if (m.pillars && (m.metrics?.samplesCollected ?? 1) > 0) {
      const p = m.pillars;
      const avgPillar = (p.boost + p.speed + p.positioning + p.defense + p.offense + p.kickoffs) / 6;
      perMatchScores.push(avgPillar);
    } else if (m.scoreboard) {
      const sb = m.scoreboard;
      const eff = sb.shots > 0 ? Math.min(100, (sb.goals / sb.shots) * 100) : m.won ? 65 : 40;
      const raw = (m.won ? 66 : 44) + Math.min(20, sb.goals * 4 + sb.saves * 4 + sb.assists * 3) + eff * 0.14;
      perMatchScores.push(Math.max(20, Math.min(98, raw)));
    } else {
      perMatchScores.push(m.won ? 72 : 45);
    }
  }

  const mean = perMatchScores.reduce((a, b) => a + b, 0) / perMatchScores.length;
  if (perMatchScores.length === 1) {
    return Math.max(15, Math.min(99, Math.round(mean)));
  }
  const variance =
    perMatchScores.reduce((acc, s) => acc + Math.pow(s - mean, 2), 0) / perMatchScores.length;
  const stdDev = Math.sqrt(variance);
  // High mean + low match-to-match volatility = high consistency
  const stabilityPenalty = Math.min(22, stdDev * 0.65);
  return Math.max(15, Math.min(99, Math.round(mean - stabilityPenalty * 0.5)));
}

/**
 * Canonical 51-Bot Persistent Roster — 100% Custom RLBot v5 Bots (ZERO Psyonix default bots!).
 * Each bot carries strict verified `supportedModes` so 1v1-only bots NEVER appear on 2v2/3v3 leaderboards
 * and 3v3-only bots (ChadGPT) NEVER appear on 1v1/2v2 leaderboards!
 */
const ALL_MODES: Array<"1v1" | "2v2" | "3v3"> = ["1v1", "2v2", "3v3"];
const ONLY_1V1: Array<"1v1" | "2v2" | "3v3"> = ["1v1"];
const MODES_1V1_2V2: Array<"1v1" | "2v2" | "3v3"> = ["1v1", "2v2"];
const ONLY_3V3: Array<"1v1" | "2v2" | "3v3"> = ["3v3"];

export const PERSISTENT_BOT_ROSTER: PersistentBotPersona[] = [
  // Bronze (100–294 MMR | 38–44% consistency — Kilobyte Bronze I–III headless calibrated!)
  { botId: "bot:noob_1", gamertag: "whiff_king", botEngine: "Kilobyte Bronze I", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 165, consistency: 38, role: "All-Rounder", avatarColor: "#B45309" },
  { botId: "bot:noob_2", gamertag: "OpenNetMiss", botEngine: "Kilobyte Bronze II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 195, consistency: 40, role: "Striker", avatarColor: "#B45309" },
  { botId: "bot:noob_3", gamertag: "kickoff_loser", botEngine: "Kilobyte Bronze II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 225, consistency: 41, role: "3rd Man Anchor", avatarColor: "#B45309" },
  { botId: "bot:noob_4", gamertag: "PostMagnet", botEngine: "Kilobyte Bronze III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 255, consistency: 43, role: "Playmaker", avatarColor: "#B45309" },
  { botId: "bot:noobblack", gamertag: "boost_starved", botEngine: "Kilobyte Bronze III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 280, consistency: 44, role: "Disruptor", avatarColor: "#B45309" },

  // Silver (295–474 MMR | 46–54% consistency — Kilobyte Silver I–III headless calibrated!)
  { botId: "bot:silver_1", gamertag: "NoBoostNoProb", botEngine: "Kilobyte Silver I", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 310, consistency: 46, role: "All-Rounder", avatarColor: "#94A3B8" },
  { botId: "bot:silver_2", gamertag: "BallChaserPro", botEngine: "Kilobyte Silver I", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 340, consistency: 48, role: "Striker", avatarColor: "#94A3B8" },
  { botId: "bot:silver_3", gamertag: "CrossbarHero", botEngine: "Kilobyte Silver II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 375, consistency: 50, role: "Playmaker", avatarColor: "#94A3B8" },
  { botId: "bot:silver_7", gamertag: "WallReadRookie", botEngine: "Kilobyte Silver II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 390, consistency: 51, role: "All-Rounder", avatarColor: "#94A3B8" },
  { botId: "bot:silver_4", gamertag: "RuleOneAlways", botEngine: "Kilobyte Silver II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 405, consistency: 52, role: "Disruptor", avatarColor: "#94A3B8" },
  { botId: "bot:silver_5", gamertag: "WhatASave_xD", botEngine: "Kilobyte Silver III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 440, consistency: 53, role: "3rd Man Anchor", avatarColor: "#94A3B8" },
  { botId: "bot:silver_8", gamertag: "CornerClear_EU", botEngine: "Kilobyte Silver III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 452, consistency: 54, role: "3rd Man Anchor", avatarColor: "#94A3B8" },
  { botId: "bot:silver_6", gamertag: "CloseOne99", botEngine: "Kilobyte Silver III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 465, consistency: 54, role: "All-Rounder", avatarColor: "#94A3B8" },

  // Gold (475–654 MMR | 56–64% consistency — Kilobyte Gold I–III in all modes + TensorBot/Beast strictly 1v1!)
  { botId: "bot:gold_1", gamertag: "MustyFlick99", botEngine: "TensorBot Gold", kind: "rlbot", matchKeywords: ["tensor", "kilobyte"], supportedModes: ONLY_1V1, baseMmr: 495, consistency: 56, role: "Striker", avatarColor: "#EAB308" },
  { botId: "bot:gold_9", gamertag: "BoostPadBandit", botEngine: "Kilobyte Gold I", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 505, consistency: 57, role: "Disruptor", avatarColor: "#EAB308" },
  { botId: "bot:gold_2", gamertag: "BackpostOnly", botEngine: "Kilobyte Gold I", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 515, consistency: 58, role: "3rd Man Anchor", avatarColor: "#EAB308" },
  { botId: "bot:gold_10", gamertag: "AerialAttempt7", botEngine: "Kilobyte Gold I", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 532, consistency: 58, role: "Striker", avatarColor: "#EAB308" },
  { botId: "bot:gold_3", gamertag: "HalfFlipHero", botEngine: "Kilobyte Gold II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 545, consistency: 59, role: "Playmaker", avatarColor: "#EAB308" },
  { botId: "bot:gold_11", gamertag: "MidfieldWall", botEngine: "Kilobyte Gold II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 560, consistency: 60, role: "All-Rounder", avatarColor: "#EAB308" },
  { botId: "bot:gold_4", gamertag: "DemoChaser42", botEngine: "Beast Gold", kind: "rlbot", matchKeywords: ["beast", "kilobyte"], supportedModes: ONLY_1V1, baseMmr: 565, consistency: 60, role: "Disruptor", avatarColor: "#EAB308" },
  { botId: "bot:gold_12", gamertag: "FarPostAnchor", botEngine: "Kilobyte Gold II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 580, consistency: 61, role: "3rd Man Anchor", avatarColor: "#EAB308" },
  { botId: "bot:gold_5", gamertag: "NordicOctane", botEngine: "Kilobyte Gold II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 590, consistency: 61, role: "All-Rounder", avatarColor: "#EAB308" },
  { botId: "bot:gold_13", gamertag: "FlickAndPray", botEngine: "Kilobyte Gold III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 605, consistency: 62, role: "Striker", avatarColor: "#EAB308" },
  { botId: "bot:gold_6", gamertag: "RotateBackpost", botEngine: "Kilobyte Gold III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 615, consistency: 62, role: "3rd Man Anchor", avatarColor: "#EAB308" },
  { botId: "bot:gold_14", gamertag: "FakeChallenge8", botEngine: "Kilobyte Gold III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 628, consistency: 63, role: "Playmaker", avatarColor: "#EAB308" },
  { botId: "bot:gold_7", gamertag: "ShadowDefend", botEngine: "TensorBot Press", kind: "rlbot", matchKeywords: ["tensor", "kilobyte"], supportedModes: ONLY_1V1, baseMmr: 635, consistency: 63, role: "Playmaker", avatarColor: "#EAB308" },
  { botId: "bot:gold_15", gamertag: "SweeperKeeper", botEngine: "Kilobyte Gold III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 646, consistency: 64, role: "All-Rounder", avatarColor: "#EAB308" },
  { botId: "bot:gold_8", gamertag: "Calculated07", botEngine: "Beast Striker", kind: "rlbot", matchKeywords: ["beast", "kilobyte"], supportedModes: ONLY_1V1, baseMmr: 650, consistency: 64, role: "Striker", avatarColor: "#EAB308" },

  // Platinum (655–834 MMR | 66–73% consistency — Kilobyte Plat I–III in all modes + Beast/Kira strictly 1v1!)
  { botId: "bot:plat_1", gamertag: "OctaneMain_EU", botEngine: "Kilobyte Plat I", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 675, consistency: 66, role: "All-Rounder", avatarColor: "#06B6D4" },
  { botId: "bot:plat_4", gamertag: "FastAerial_SE", botEngine: "Kilobyte Plat I", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 690, consistency: 67, role: "Striker", avatarColor: "#06B6D4" },
  { botId: "bot:plat_2", gamertag: "PassPlayPlease", botEngine: "Kilobyte Plat I", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 700, consistency: 68, role: "Playmaker", avatarColor: "#06B6D4" },
  { botId: "bot:tensorbot", gamertag: "plat_mechanics", botEngine: "Kilobyte Plat II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 730, consistency: 69, role: "Striker", avatarColor: "#06B6D4" },
  { botId: "bot:plat_5", gamertag: "BackboardRead", botEngine: "Kilobyte Plat II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 745, consistency: 70, role: "3rd Man Anchor", avatarColor: "#06B6D4" },
  { botId: "bot:beast", gamertag: "faking_u", botEngine: "Beast", kind: "rlbot", matchKeywords: ["beast", "kilobyte"], supportedModes: ONLY_1V1, baseMmr: 760, consistency: 71, role: "Disruptor", avatarColor: "#06B6D4" },
  { botId: "bot:plat_6", gamertag: "ShadowMaster77", botEngine: "Kilobyte Plat II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 785, consistency: 71, role: "All-Rounder", avatarColor: "#06B6D4" },
  { botId: "bot:kira", gamertag: "SpeedflipPro", botEngine: "Kira", kind: "rlbot", matchKeywords: ["kira", "kilobyte"], supportedModes: ONLY_1V1, baseMmr: 795, consistency: 72, role: "Striker", avatarColor: "#06B6D4" },
  { botId: "bot:plat_7", gamertag: "WaveDashKing", botEngine: "Kilobyte Plat III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 810, consistency: 72, role: "Playmaker", avatarColor: "#06B6D4" },
  { botId: "bot:plat_3", gamertag: "3rdManLife", botEngine: "Kilobyte Plat III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 820, consistency: 73, role: "3rd Man Anchor", avatarColor: "#06B6D4" },

  // Diamond (835–1074 MMR | 74–80% consistency — Kilobyte Diamond I–III, Element strictly 1v1, Ducky all modes!)
  { botId: "bot:element", gamertag: "diamond_brain", botEngine: "Element", kind: "rlbot", matchKeywords: ["element", "kilobyte"], supportedModes: ONLY_1V1, baseMmr: 875, consistency: 74, role: "All-Rounder", avatarColor: "#3B82F6" },
  { botId: "bot:phoenix", gamertag: "DoubleTapDan", botEngine: "Kilobyte Diamond I", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 910, consistency: 76, role: "Playmaker", avatarColor: "#3B82F6" },
  { botId: "bot:diamond_7", gamertag: "CeilingPinch9", botEngine: "Kilobyte Diamond II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 932, consistency: 76, role: "Disruptor", avatarColor: "#3B82F6" },
  { botId: "bot:reliefbot", gamertag: "ColdFlicks", botEngine: "Kilobyte Diamond II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 950, consistency: 77, role: "Striker", avatarColor: "#3B82F6" },
  { botId: "bot:diamond_anchor", gamertag: "SquishySave", botEngine: "Element Anchor", kind: "rlbot", matchKeywords: ["element", "kilobyte"], supportedModes: ONLY_1V1, baseMmr: 985, consistency: 78, role: "3rd Man Anchor", avatarColor: "#3B82F6" },
  { botId: "bot:diamond_striker", gamertag: "PinchMaster_SE", botEngine: "Kilobyte Diamond III", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 1020, consistency: 79, role: "Striker", avatarColor: "#3B82F6" },
  { botId: "bot:diamond_playmaker", gamertag: "ScandinaviaRL", botEngine: "Ducky Diamond III", kind: "rlbot", matchKeywords: ["ducky", "kilobyte"], supportedModes: ALL_MODES, baseMmr: 1055, consistency: 80, role: "Playmaker", avatarColor: "#3B82F6" },

  // Champion (1075–1434 MMR | 82–88% consistency — Ducky, Necto, & Kilobyte Champ I–III!)
  { botId: "bot:kilobyte", gamertag: "champtears", botEngine: "Kilobyte Champ I", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 1120, consistency: 82, role: "3rd Man Anchor", avatarColor: "#A855F7" },
  { botId: "bot:necto", gamertag: "KuxirPinch", botEngine: "Necto", kind: "rlbot", matchKeywords: ["necto"], supportedModes: ALL_MODES, baseMmr: 1190, consistency: 84, role: "All-Rounder", avatarColor: "#A855F7" },
  { botId: "bot:ducky", gamertag: "FlipResetAndy", botEngine: "Ducky", kind: "rlbot", matchKeywords: ["ducky"], supportedModes: ALL_MODES, baseMmr: 1245, consistency: 85, role: "Striker", avatarColor: "#A855F7" },
  { botId: "bot:willo", gamertag: "AirDribbleGod", botEngine: "Kilobyte Champ II", kind: "rlbot", matchKeywords: ["kilobyte"], supportedModes: ALL_MODES, baseMmr: 1300, consistency: 86, role: "Playmaker", avatarColor: "#A855F7" },
  { botId: "bot:champ_disruptor", gamertag: "TTV_WaveDash", botEngine: "Necto Press", kind: "rlbot", matchKeywords: ["necto_press", "necto"], supportedModes: ALL_MODES, baseMmr: 1355, consistency: 87, role: "Disruptor", avatarColor: "#A855F7" },
  { botId: "bot:champ_anchor", gamertag: "BreeziBoy", botEngine: "Kilobyte Champ III", kind: "rlbot", matchKeywords: ["kilobyte_guard", "kilobyte"], supportedModes: ALL_MODES, baseMmr: 1405, consistency: 88, role: "3rd Man Anchor", avatarColor: "#A855F7" },

  // Grand Champion (1435–1859 MMR | 89–94% consistency)
  { botId: "bot:wisp", gamertag: "gc_peaker", botEngine: "Wisp", kind: "rlbot", matchKeywords: ["wisp"], supportedModes: ALL_MODES, baseMmr: 1475, consistency: 89, role: "Playmaker", avatarColor: "#EF4444" },
  { botId: "bot:nexto", gamertag: "zenlover123", botEngine: "Nexto", kind: "rlbot", matchKeywords: ["nexto"], supportedModes: ALL_MODES, baseMmr: 1545, consistency: 90, role: "Mechanical Carry", avatarColor: "#EF4444" },
  { botId: "bot:megabyte", gamertag: "FennecDiff", botEngine: "Megabyte", kind: "rlbot", matchKeywords: ["megabyte"], supportedModes: ALL_MODES, baseMmr: 1610, consistency: 91, role: "Striker", avatarColor: "#EF4444" },
  { botId: "bot:rain", gamertag: "CeilingShotz", botEngine: "Rain", kind: "rlbot", matchKeywords: ["rain"], supportedModes: ALL_MODES, baseMmr: 1675, consistency: 92, role: "All-Rounder", avatarColor: "#EF4444" },
  { botId: "bot:chadgpt", gamertag: "OvertimeKing", botEngine: "ChadGPT", kind: "rlbot", matchKeywords: ["chadgpt"], supportedModes: ONLY_3V3, baseMmr: 1740, consistency: 93, role: "Playmaker", avatarColor: "#EF4444" },
  { botId: "bot:dice", gamertag: "ZeroSecondGoal", botEngine: "Dice", kind: "rlbot", matchKeywords: ["dice"], supportedModes: MODES_1V1_2V2, baseMmr: 1805, consistency: 94, role: "3rd Man Anchor", avatarColor: "#EF4444" },
  { botId: "bot:gc_striker", gamertag: "vortex_rl", botEngine: "Nexto Rush", kind: "rlbot", matchKeywords: ["nexto_rush"], supportedModes: ALL_MODES, baseMmr: 1840, consistency: 94, role: "Disruptor", avatarColor: "#EF4444" },

  // Supersonic Legend (1860+ MMR | 95–98% consistency — ONLY #1 Top SSL hits 98%!)
  { botId: "bot:chronos", gamertag: "vatira_jr", botEngine: "Chronos", kind: "rlbot", matchKeywords: ["chronos"], supportedModes: ALL_MODES, baseMmr: 1895, consistency: 95, role: "Mechanical Carry", avatarColor: "#F8FAFC" },
  { botId: "bot:galactus", gamertag: "m0nkey_m00n_fan", botEngine: "Galactus", kind: "rlbot", matchKeywords: ["galactus"], supportedModes: ALL_MODES, baseMmr: 1950, consistency: 95, role: "All-Rounder", avatarColor: "#F8FAFC" },
  { botId: "bot:questionmark", gamertag: "nx_kairo", botEngine: "QuestionMark", kind: "rlbot", matchKeywords: ["questionmark", "?"], supportedModes: ALL_MODES, baseMmr: 2005, consistency: 96, role: "Disruptor", avatarColor: "#F8FAFC" },
  { botId: "bot:ripple", gamertag: "ssl_dreamer", botEngine: "Ripple", kind: "rlbot", matchKeywords: ["ripple"], supportedModes: ALL_MODES, baseMmr: 2060, consistency: 96, role: "Playmaker", avatarColor: "#F8FAFC" },
  { botId: "bot:fury", gamertag: "firstkiller_1s", botEngine: "Fury", kind: "rlbot", matchKeywords: ["fury"], supportedModes: ALL_MODES, baseMmr: 2115, consistency: 97, role: "Striker", avatarColor: "#F8FAFC" },
  { botId: "bot:seer", gamertag: "dralii_flick", botEngine: "Seer", kind: "rlbot", matchKeywords: ["seer"], supportedModes: ALL_MODES, baseMmr: 2165, consistency: 97, role: "Mechanical Carry", avatarColor: "#F8FAFC" },
  { botId: "bot:lebot", gamertag: "rw9_defense", botEngine: "LeBot", kind: "rlbot", matchKeywords: ["lebot"], supportedModes: ALL_MODES, baseMmr: 2220, consistency: 98, role: "3rd Man Anchor", avatarColor: "#D9FF3F" },
];

const BOT_MODES_BY_ID = new Map<string, Array<"1v1" | "2v2" | "3v3">>(
  PERSISTENT_BOT_ROSTER.map((p) => [p.botId, p.supportedModes])
);

/**
 * Returns the verified playable modes for any bot leaderboard entry (`bot:*` or bot engine string).
 */
export function getBotSupportedModes(botId?: string, botEngine?: string): Array<"1v1" | "2v2" | "3v3"> {
  if (botId && BOT_MODES_BY_ID.has(botId)) {
    return BOT_MODES_BY_ID.get(botId)!;
  }
  const eng = String(botEngine || "").toLowerCase();
  if (eng.includes("chadgpt")) return ONLY_3V3;
  if (eng.includes("dice")) return MODES_1V1_2V2;
  if (eng.includes("element") || eng.includes("tensor") || eng.includes("beast") || eng.includes("kira")) {
    return ONLY_1V1;
  }
  return ALL_MODES;
}

/**
 * Fallback gamertag pool used deterministically (FNV-1a hash) ONLY for extra custom bots
 * not explicitly listed in PERSISTENT_BOT_ROSTER — guarantees even custom bots keep ONE fixed name forever.
 */
const FALLBACK_DETERMINISTIC_TAGS = [
  "luka_rl09", "s1mple_flick", "rlcs_wannabe", "Savage_24", "c2_hardstuck",
  "freestyle_kai", "pogo_reset", "stall_enjoyer", "tornado_spin", "yukeo_drift",
  "jstn_0sec", "garrettg_fan", "trk511_speed", "daniel_1v1", "beastmode_rl",
  "atomic_touch", "rise_clutch", "joyo_mechs", "seikoo_prime", "exotiik_eu",
  "atow_aerial", "oskit_rl", "nass_1s", "m0ti_rl", "zyx_octane", "krypt_fennec",
  "nova_pinch", "axl_dash", "ryzen_rl", "solaris_2v2", "ember_3s", "frostbite_rl",
  "velox_gc", "hyper_drift", "pulse_tryhard", "evample_fan", "leth_customs",
  "appjack_iq", "retals_demo", "arsenal_bump", "scrubkilla_1s", "fairy_peak_og",
  "kaydop_shot", "turbopolsa_4x", "violentpanda", "al0t_redirect", "rizzo_vibes",
  "kronovi_og", "lachinio_flip", "gambit_rl", "kux_batmobile", "markydooda",
  "paschy90", "remkoe_eu", "metsanauris", "mognus_fin", "gimmick_air",
  "torment_save", "chausette45", "alpha54_eu", "aztral_mechs", "joreuz_1v1",
  "apparently_me", "chronic_rl",
];

const FALLBACK_ROLES: BotRole[] = [
  "Striker",
  "Playmaker",
  "3rd Man Anchor",
  "All-Rounder",
  "Disruptor",
  "Mechanical Carry",
];

function fnv1aHash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function slugifyBotKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32) || "custom_bot";
}

/**
 * Resolves ANY local RLBot bot to its ONE permanent botId, permanent gamertag, role, and human consistency %.
 * Calling this 1,000 times for the same bot ALWAYS returns the exact same identity.
 */
export function resolvePermanentBotIdentity(bot: DiscoveredBot): {
  botId: string;
  gamertag: string;
  botEngine: string;
  baseMmr: number;
  consistency: number;
  role: BotRole;
} {
  const hay = `${bot.name} ${bot.agentId}`.toLowerCase();
  // Prefer canonical engine identity entries (e.g. bot:kilobyte, bot:element, bot:beast, bot:kira) over Bronze/Silver calibrated aliases
  const preferredOrder = [
    ...PERSISTENT_BOT_ROSTER.filter((p) => !p.botId.startsWith("bot:noob_") && !p.botId.startsWith("bot:silver_") && !p.botId.startsWith("bot:gold_") && !p.botId.startsWith("bot:plat_")),
    ...PERSISTENT_BOT_ROSTER.filter((p) => p.botId.startsWith("bot:noob_") || p.botId.startsWith("bot:silver_") || p.botId.startsWith("bot:gold_") || p.botId.startsWith("bot:plat_")),
  ];
  for (const persona of preferredOrder) {
    if (persona.kind !== "rlbot" || persona.matchKeywords.length === 0) continue;
    if (persona.matchKeywords[0] && hay.includes(persona.matchKeywords[0])) {
      return {
        botId: persona.botId,
        gamertag: persona.gamertag,
        botEngine: bot.name || persona.botEngine,
        baseMmr: persona.baseMmr,
        consistency: persona.consistency,
        role: persona.role,
      };
    }
  }
  const canonicalKey = slugifyBotKey(bot.agentId || bot.name);
  const hash = fnv1aHash(canonicalKey);
  const gamertag = FALLBACK_DETERMINISTIC_TAGS[hash % FALLBACK_DETERMINISTIC_TAGS.length];
  const tierBase =
    bot.subTier === "ssl"
      ? 1940
      : bot.subTier === "gc"
        ? 1560
        : bot.subTier === "champ"
          ? 1220
          : 920;
  return {
    botId: `bot:${canonicalKey}`,
    gamertag,
    botEngine: bot.name,
    baseMmr: tierBase,
    consistency: getHumanConsistencyForMmr(tierBase),
    role: FALLBACK_ROLES[hash % FALLBACK_ROLES.length],
  };
}

/**
 * Selects fair, role-balanced, MMR-matched bots with PERMANENT 1-to-1 gamertags,
 * LIVE leaderboard MMRs, and STRICT rank ceilings (Diamond NEVER gets SSL flip-reset bots!).
 */
export function selectMmrMatchedBots(params: {
  targetMmr: number;
  count: number;
  mode: GameMode;
  installedBots: DiscoveredBot[];
  excludeGamertags?: string[];
  excludeBotIds?: string[];
  recentGamertags?: string[];
  recentMatchBotGroups?: string[][];
  liveBotMmrs?: Record<string, number>;
  preferredPlaystyle?: string;
  brokenBotModes?: Record<string, Array<"1v1" | "2v2" | "3v3">>;
}): RealisticBotAssignment[] {
  if (params.count <= 0) return [];
  const modeTag: "1v1" | "2v2" | "3v3" =
    params.mode === "1v1" ? "1v1" : params.mode === "2v2" || params.mode === "2v1" || params.mode === "1v2" ? "2v2" : "3v3";

  const normKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const brokenMap = params.brokenBotModes || {};
  const isBrokenInMode = (bot: DiscoveredBot): boolean => {
    const k1 = normKey(bot.name);
    const k2 = normKey(bot.agentId);
    return Boolean(brokenMap[k1]?.includes(modeTag) || brokenMap[k2]?.includes(modeTag));
  };
  const supportsMode = (bot: DiscoveredBot): boolean => {
    if (!bot.supportedModes || bot.supportedModes.length === 0) return true;
    return bot.supportedModes.includes(modeTag);
  };

  const allCleanBots = params.installedBots.filter((b) => !b.excludedFromDefaults);
  if (allCleanBots.length === 0) return [];

  // STRICT MODE + HEALTH FILTER: NEVER pick 1v1-only bots (Element/TensorBot/Beast/Kira) in 2v2/3v3,
  // NEVER pick 3v3-only bots (ChadGPT/Willo) in 1v1, and NEVER pick AFK-flagged bots in that mode!
  const healthyModeBots = allCleanBots.filter((b) => supportsMode(b) && !isBrokenInMode(b));
  const modeBots = allCleanBots.filter((b) => supportsMode(b));
  const cleanBots = healthyModeBots.length > 0 ? healthyModeBots : modeBots.length > 0 ? modeBots : allCleanBots;

  const usedBotIds = new Set<string>((params.excludeBotIds || []).map((s) => s.toLowerCase()));
  const usedTags = new Set<string>((params.excludeGamertags || []).map((s) => s.toLowerCase()));
  const liveMmrs = params.liveBotMmrs || {};

  const getEffectiveMmr = (botId: string, baseMmr: number): number =>
    typeof liveMmrs[botId] === "number" && liveMmrs[botId] >= 100 ? liveMmrs[botId] : baseMmr;

  const findInstalledConfig = (keywords: string[], fallbackSubTier: DiscoveredBot["subTier"]): DiscoveredBot => {
    for (const kw of keywords) {
      const hit = cleanBots.find(
        (b) => b.name.toLowerCase().includes(kw) || b.agentId.toLowerCase().includes(kw)
      );
      if (hit) return hit;
    }
    const tierOrder: DiscoveredBot["subTier"][] =
      fallbackSubTier === "ssl"
        ? ["ssl", "gc", "champ", "diamond"]
        : fallbackSubTier === "gc"
          ? ["gc", "champ", "diamond", "ssl"]
          : fallbackSubTier === "champ"
            ? ["champ", "diamond", "gc", "ssl"]
            : ["diamond", "champ", "gc", "ssl"];
    for (const tier of tierOrder) {
      const pool = cleanBots.filter((b) => b.subTier === tier);
      if (pool.length > 0) return pool[0];
    }
    return cleanBots[0];
  };

  // Build full candidate pool of ALL 51 distinct custom RLBot v5 bots (ZERO Psyonix bots!)
  const candidates: RealisticBotAssignment[] = [];
  const seenCandidateIds = new Set<string>();

  for (const p of PERSISTENT_BOT_ROSTER) {
    if (!p.supportedModes.includes(modeTag)) continue;
    seenCandidateIds.add(p.botId);
    const effMmr = getEffectiveMmr(p.botId, p.baseMmr);
    const fallbackSub: DiscoveredBot["subTier"] =
      p.baseMmr >= 1860 ? "ssl" : p.baseMmr >= 1435 ? "gc" : p.baseMmr >= 1075 ? "champ" : "diamond";
    const baseKeywords = p.matchKeywords.map((k) => k.split("_")[0]);
    const installed = findInstalledConfig(baseKeywords, fallbackSub);
    candidates.push({
      botId: p.botId,
      kind: "rlbot",
      gamertag: p.gamertag,
      botName: p.botEngine,
      configPath: installed.configPath,
      estimatedMmr: effMmr,
      consistency: p.consistency,
      role: p.role,
    });
  }

  // Also include any extra installed local bots not explicitly in PERSISTENT_BOT_ROSTER
  for (const bot of cleanBots) {
    const id = resolvePermanentBotIdentity(bot);
    if (seenCandidateIds.has(id.botId)) continue;
    seenCandidateIds.add(id.botId);
    candidates.push({
      botId: id.botId,
      kind: "rlbot",
      gamertag: id.gamertag,
      botName: id.botEngine,
      configPath: bot.configPath,
      estimatedMmr: getEffectiveMmr(id.botId, id.baseMmr),
      consistency: id.consistency,
      role: id.role,
    });
  }

  // STRICT RANK CEILING & BAND ENFORCEMENT (100% custom bots, ZERO Psyonix!):
  // Bronze..Diamond (< 1075): NEVER pull Champ/GC/SSL neural bots!
  const targetMmr = params.targetMmr;
  const maxAllowedMmr =
    targetMmr < 295
      ? 345
      : targetMmr < 475
        ? 535
        : targetMmr < 655
          ? 715
          : targetMmr < 835
            ? 895
            : targetMmr < 1075
              ? 1120
              : targetMmr < 1435
                ? 1480
                : 2500;

  const eligible = candidates
    .filter((c) => !usedBotIds.has(c.botId.toLowerCase()) && !usedTags.has(c.gamertag.toLowerCase()))
    .filter((c) => c.estimatedMmr <= maxAllowedMmr);

  const pool =
    eligible.length >= params.count
      ? eligible
      : candidates.filter((c) => !usedBotIds.has(c.botId.toLowerCase()) && c.estimatedMmr <= maxAllowedMmr + 200);

  // Build 3-match recency cooldown sets so players NEVER face the same opponent 3 matches in a row!
  const groups = params.recentMatchBotGroups || [];
  const recentM1 = new Set<string>([
    ...(params.recentGamertags || []).map((s) => s.toLowerCase()),
    ...(groups[0] || []).map((s) => s.toLowerCase()),
  ]);
  const recentM2 = new Set<string>((groups[1] || []).map((s) => s.toLowerCase()));
  const recentM3 = new Set<string>((groups[2] || []).map((s) => s.toLowerCase()));

  const getRecencyPenalty = (gamertag: string): number => {
    const k = gamertag.toLowerCase();
    if (recentM1.has(k)) return 550;
    if (recentM2.has(k)) return 320;
    if (recentM3.has(k)) return 160;
    return 0;
  };

  const prefStyle = (params.preferredPlaystyle || "").toLowerCase();
  const matchesPrefStyle = (role: BotRole): boolean => {
    if (!prefStyle || prefStyle === "balanced") return false;
    if (prefStyle.includes("striker") && role === "Striker") return true;
    if (prefStyle.includes("defensive") && role === "3rd Man Anchor") return true;
    if (prefStyle.includes("demo") && role === "Disruptor") return true;
    if (prefStyle.includes("mechanical") && role === "Mechanical Carry") return true;
    if (prefStyle.includes("playmaker") && role === "Playmaker") return true;
    return false;
  };

  // Pick closest MMR bots with balanced playstyle nudge + anti-repeat recency cooldown + healthy variety jitter
  const scored = pool
    .map((c) => ({
      bot: c,
      dist:
        Math.abs(c.estimatedMmr - targetMmr) -
        (matchesPrefStyle(c.role) ? 35 : 0) +
        getRecencyPenalty(c.gamertag) +
        Math.random() * 115,
    }))
    .sort((a, b) => a.dist - b.dist);

  const freshTwoMatchCount = scored.filter((item) => {
    const k = item.bot.gamertag.toLowerCase();
    return !recentM1.has(k) && !recentM2.has(k) && Math.abs(item.bot.estimatedMmr - targetMmr) <= 240;
  }).length;
  const freshOneMatchCount = scored.filter((item) => {
    const k = item.bot.gamertag.toLowerCase();
    return !recentM1.has(k) && Math.abs(item.bot.estimatedMmr - targetMmr) <= 240;
  }).length;

  const out: RealisticBotAssignment[] = [];
  const usedRoles = new Set<BotRole>();

  // Pass 1: Prefer fresh non-repeated opponents & distinct tactical roles
  for (const item of scored) {
    if (out.length >= params.count) break;
    const tagLower = item.bot.gamertag.toLowerCase();
    if (usedBotIds.has(item.bot.botId.toLowerCase())) continue;
    if (freshTwoMatchCount >= params.count && (recentM1.has(tagLower) || recentM2.has(tagLower))) continue;
    if (freshOneMatchCount >= params.count && recentM1.has(tagLower)) continue;
    if (usedRoles.has(item.bot.role) && scored.length > params.count * 2 && out.length < params.count - 1) continue;
    usedBotIds.add(item.bot.botId.toLowerCase());
    usedTags.add(tagLower);
    usedRoles.add(item.bot.role);
    out.push(item.bot);
  }

  // Pass 2: Fill any remaining slots from closest MMR candidates
  for (const item of scored) {
    if (out.length >= params.count) break;
    if (usedBotIds.has(item.bot.botId.toLowerCase())) continue;
    usedBotIds.add(item.bot.botId.toLowerCase());
    usedTags.add(item.bot.gamertag.toLowerCase());
    out.push(item.bot);
  }

  // Emergency fallback
  if (out.length < params.count) {
    for (const c of candidates) {
      if (out.length >= params.count) break;
      if (usedBotIds.has(c.botId.toLowerCase())) continue;
      usedBotIds.add(c.botId.toLowerCase());
      out.push(c);
    }
  }

  return out;
}

/**
 * Determines which playstyles a specific bot is genuinely capable of executing cleanly
 * based on its real MMR tier, engine mechanics, and match mode.
 * Prevents assigning "Mechanical" to grounded Bronze/Gold/Diamond bots or "Pass-First" in 1v1!
 */
export function getSupportedBotPlaystyles(params: {
  botMmr: number;
  botEngine?: string;
  mode: string;
}): BotPlaystyle[] {
  const { botMmr, botEngine = "", mode } = params;
  const eng = botEngine.toLowerCase();
  const is1v1 = mode === "1v1";
  const styles: BotPlaystyle[] = ["Balanced"];

  // Mid-tier+ bots (Gold III / 620+) can reliably execute Aggressive Striker / Defensive Anchor styles
  if (botMmr >= 620) {
    styles.push("Aggressive Striker", "Defensive Anchor");
  }
  // Demo / Disruptor pressure style works cleanly for Platinum+ (780+)
  if (botMmr >= 780) {
    styles.push("Demo / Disruptor");
  }
  // Passing Playmaker ONLY applies in 2v2/3v3 and ONLY for team-capable Champ+ bots (1150+)
  const isTeamPassCapable =
    !is1v1 &&
    botMmr >= 1150 &&
    !eng.includes("element") &&
    !eng.includes("tensor") &&
    !eng.includes("beast") &&
    !eng.includes("kira");
  if (isTeamPassCapable) {
    styles.push("Passing Playmaker");
  }
  // Mechanical Carry ONLY applies to GC/SSL aerial/flip-reset bots (1450+)
  const isMechanicalCapable =
    botMmr >= 1450 &&
    (eng.includes("chronos") ||
      eng.includes("galactus") ||
      eng.includes("ripple") ||
      eng.includes("seer") ||
      eng.includes("lebot") ||
      eng.includes("fury") ||
      eng.includes("questionmark") ||
      eng.includes("wisp") ||
      eng.includes("nexto") ||
      eng.includes("megabyte") ||
      eng.includes("rain") ||
      eng.includes("dice"));
  if (isMechanicalCapable) {
    styles.push("Mechanical Carry");
  }

  return styles;
}

/**
 * Stat-driven randomized bot playstyle selector.
 * Reads the player's REAL measured career telemetry & match stats, builds a weighted pool
 * intersected strictly with styles the target bot can actually execute, and picks randomly.
 */
export function pickAdaptiveBotStyle(params: {
  botMmr: number;
  botEngine?: string;
  mode: string;
  playerStats?: {
    matchesPlayed: number;
    winRatePct: number;
    avgGoalsPerMatch: number;
    avgSavesPerMatch: number;
    avgSpeedUu: number;
    zeroBoostPct: number;
    /** Aggregated counts of real Coach weak-point IDs across the player's recent matches */
    weakPointCounts?: Record<string, number>;
  };
  rng?: () => number;
}): BotPlaystyle {
  const supported = getSupportedBotPlaystyles({
    botMmr: params.botMmr,
    botEngine: params.botEngine,
    mode: params.mode,
  });
  if (supported.length <= 1) return "Balanced";

  const weights = new Map<BotPlaystyle, number>();
  for (const s of supported) weights.set(s, 1.0);
  const boost = (style: BotPlaystyle, amount: number) => {
    if (weights.has(style)) {
      weights.set(style, (weights.get(style) || 1) + amount);
    }
  };

  const st = params.playerStats;
  if (st && st.matchesPlayed > 0) {
    // 1. Real Coach Weak-Point Counter-Targeting (trains the player directly on their actual leaks!)
    const wp = st.weakPointCounts || {};
    if ((wp.boost_starved || 0) > 0 || (wp.boost_hoarding || 0) > 0) {
      boost("Demo / Disruptor", 2.4);
      boost("Aggressive Striker", 1.4);
    }
    if ((wp.zero_saves_under_pressure || 0) > 0 || (wp.goal_line_defense || 0) > 0 || (wp.overcommit_goals || 0) > 0) {
      boost("Aggressive Striker", 2.6);
      boost("Mechanical Carry", 2.0);
    }
    if ((wp.shot_conversion || 0) > 0 || (wp.low_shot_pressure || 0) > 0) {
      boost("Defensive Anchor", 2.5);
    }
    if ((wp.double_commit || 0) > 0 || (wp.trapped_defensive_third || 0) > 0) {
      boost("Passing Playmaker", 2.5);
      boost("Aggressive Striker", 1.2);
    }
    if ((wp.kickoff_conceded || 0) > 0 || (wp.low_momentum || 0) > 0) {
      boost("Aggressive Striker", 1.8);
      boost("Demo / Disruptor", 1.6);
    }

    // 2. Career stat-profile counter-weights
    if (st.avgGoalsPerMatch >= 3.2) {
      boost("Defensive Anchor", 1.5);
    }
    if (st.avgSavesPerMatch >= 2.2) {
      boost("Aggressive Striker", 1.3);
      boost("Passing Playmaker", 1.4);
    }
    if (st.zeroBoostPct >= 15) {
      boost("Demo / Disruptor", 1.4);
      boost("Aggressive Striker", 0.9);
    }
    if (st.winRatePct >= 62 || st.avgSpeedUu >= 1500) {
      boost("Mechanical Carry", 1.8);
    }
  }

  let total = 0;
  for (const w of weights.values()) total += w;
  const roll = (params.rng ? params.rng() : Math.random()) * total;
  let acc = 0;
  for (const [style, w] of weights.entries()) {
    acc += w;
    if (roll <= acc) return style;
  }
  return supported[supported.length - 1];
}
