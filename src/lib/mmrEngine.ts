import type { DiscoveredBot, GameMode } from "../types/hub";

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
  progressPct: number; // 0..100 inside current tier
  colorHex: string;
  accentHex: string;
}

interface RankBand {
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

export function getRankFromMmr(rawMmr: number): RankInfo {
  const mmr = Math.max(100, Math.round(rawMmr));
  let idx = RANK_BANDS.findIndex((b) => mmr >= b.minMmr && mmr < b.maxMmr);
  if (idx === -1) idx = mmr >= 1860 ? RANK_BANDS.length - 1 : 0;
  const band = RANK_BANDS[idx];
  const span = Math.max(1, band.maxMmr - band.minMmr);
  const ratio = Math.max(0, Math.min(0.999, (mmr - band.minMmr) / span));
  const division = (band.family === "Supersonic Legend" ? 1 : Math.floor(ratio * 4) + 1) as 1 | 2 | 3 | 4;

  return {
    tierIndex: idx + 1,
    family: band.family,
    tierName: band.tierName,
    shortName: band.shortName,
    division,
    divisionRoman: ROMAN[division],
    mmr,
    minMmr: band.minMmr,
    maxMmr: band.maxMmr,
    progressPct: Math.round(ratio * 100),
    colorHex: band.colorHex,
    accentHex: band.accentHex,
  };
}

/**
 * Fair, bounded Elo MMR calculation with subtle goal-differential adjustment.
 * Guarantees smooth, realistic Rocket League rank progression (no wild +50/-50 jumps!):
 * - Ranked Win:  +6 to +15 MMR
 * - Ranked Loss: -6 to -14 MMR
 * - Casual Win:  +4 to +10 MMR
 * - Casual Loss: -3 to -8 MMR
 */
export function calculateMmrDelta(params: {
  playerMmr: number;
  opponentMmr: number;
  won: boolean;
  goalsFor: number;
  goalsAgainst: number;
  isCasual?: boolean;
  matchesPlayed?: number;
  isOvertime?: boolean;
}): { delta: number; newMmr: number; reason: string } {
  const expected = 1 / (1 + Math.pow(10, (params.opponentMmr - params.playerMmr) / 400));
  const actual = params.won ? 1 : 0;
  const isPlacement = !params.isCasual && (params.matchesPlayed ?? 10) < 10;
  const baseK = params.isCasual ? 13 : isPlacement ? 22 : 18;

  const rawElo = baseK * (actual - expected);
  const goalMargin = Math.abs(params.goalsFor - params.goalsAgainst);

  // Subtle goal-differential modifier: rewards dominant wins (+1..+3), softens tight 1-goal / OT losses (+1..+2)
  let gdMod = 0;
  if (params.won) {
    if (goalMargin >= 4) gdMod = 3;
    else if (goalMargin >= 2) gdMod = 1.5;
    else if (params.isOvertime) gdMod = 0;
  } else {
    if (params.isOvertime || goalMargin <= 1) gdMod = 1.5; // close loss hurts slightly less
    else if (goalMargin >= 4) gdMod = -2;
  }

  const combined = Math.round(rawElo + gdMod);

  let delta: number;
  if (params.isCasual) {
    delta = params.won
      ? Math.max(4, Math.min(10, combined))
      : -Math.max(3, Math.min(8, Math.abs(combined)));
  } else {
    delta = params.won
      ? Math.max(6, Math.min(15, combined))
      : -Math.max(6, Math.min(14, Math.abs(combined)));
  }

  const newMmr = Math.max(100, Math.round(params.playerMmr + delta));
  const reason = params.won
    ? goalMargin >= 4
      ? `Dominant +${goalMargin} goal win`
      : params.isOvertime
        ? "Overtime clutch win"
        : "Solid match win"
    : params.isOvertime || goalMargin <= 1
      ? "Close 1-goal loss (reduced MMR drop)"
      : goalMargin >= 4
        ? "Heavy loss"
        : "Standard match loss";

  return { delta, newMmr, reason };
}

export interface PersistentBotPersona {
  botId: string;
  gamertag: string;
  botEngine: string;
  kind: "rlbot" | "psyonix";
  matchKeywords: string[];
  psyonixSkill?: "Beginner" | "Rookie" | "Pro" | "AllStar";
  baseMmr: number;
  avatarColor: string;
}

export interface RealisticBotAssignment {
  botId: string;
  kind: "rlbot" | "psyonix";
  gamertag: string;
  botName: string;
  configPath?: string;
  psyonixSkill?: "Beginner" | "Rookie" | "Pro" | "AllStar";
  estimatedMmr: number;
}

/**
 * Canonical 1-to-1 Persistent Bot Roster.
 * EVERY bot has ONE permanent Rocket League gamertag and ONE permanent botId across
 * all matches and the live global leaderboard — the same bot NEVER changes its name.
 */
export const PERSISTENT_BOT_ROSTER: PersistentBotPersona[] = [
  // Bronze / Low Silver — Psyonix Beginner & Rookie
  { botId: "bot:psyonix_beg_1", gamertag: "whiff_king", botEngine: "Psyonix Beginner", kind: "psyonix", matchKeywords: [], psyonixSkill: "Beginner", baseMmr: 185, avatarColor: "#B45309" },
  { botId: "bot:psyonix_beg_2", gamertag: "OpenNetMiss", botEngine: "Psyonix Beginner", kind: "psyonix", matchKeywords: [], psyonixSkill: "Beginner", baseMmr: 215, avatarColor: "#B45309" },
  { botId: "bot:psyonix_beg_3", gamertag: "kickoff_loser", botEngine: "Psyonix Beginner", kind: "psyonix", matchKeywords: [], psyonixSkill: "Beginner", baseMmr: 245, avatarColor: "#B45309" },
  { botId: "bot:psyonix_rookie_1", gamertag: "NoBoostNoProb", botEngine: "Psyonix Rookie", kind: "psyonix", matchKeywords: [], psyonixSkill: "Rookie", baseMmr: 305, avatarColor: "#94A3B8" },
  { botId: "bot:psyonix_rookie_2", gamertag: "BallChaserPro", botEngine: "Psyonix Rookie", kind: "psyonix", matchKeywords: [], psyonixSkill: "Rookie", baseMmr: 335, avatarColor: "#94A3B8" },
  { botId: "bot:psyonix_rookie_3", gamertag: "CrossbarHero", botEngine: "Psyonix Rookie", kind: "psyonix", matchKeywords: [], psyonixSkill: "Rookie", baseMmr: 365, avatarColor: "#94A3B8" },

  // High Silver / Gold — Psyonix Pro & AllStar
  { botId: "bot:psyonix_pro_1", gamertag: "MustyFlick99", botEngine: "Psyonix Pro", kind: "psyonix", matchKeywords: [], psyonixSkill: "Pro", baseMmr: 445, avatarColor: "#EAB308" },
  { botId: "bot:psyonix_pro_2", gamertag: "BackpostOnly", botEngine: "Psyonix Pro", kind: "psyonix", matchKeywords: [], psyonixSkill: "Pro", baseMmr: 490, avatarColor: "#EAB308" },
  { botId: "bot:psyonix_pro_3", gamertag: "HalfFlipHero", botEngine: "Psyonix Pro", kind: "psyonix", matchKeywords: [], psyonixSkill: "Pro", baseMmr: 530, avatarColor: "#EAB308" },
  { botId: "bot:psyonix_allstar_1", gamertag: "NordicOctane", botEngine: "Psyonix AllStar", kind: "psyonix", matchKeywords: [], psyonixSkill: "AllStar", baseMmr: 575, avatarColor: "#EAB308" },
  { botId: "bot:psyonix_allstar_2", gamertag: "RotateBackpost", botEngine: "Psyonix AllStar", kind: "psyonix", matchKeywords: [], psyonixSkill: "AllStar", baseMmr: 615, avatarColor: "#EAB308" },
  { botId: "bot:psyonix_allstar_3", gamertag: "ShadowDefend", botEngine: "Psyonix AllStar", kind: "psyonix", matchKeywords: [], psyonixSkill: "AllStar", baseMmr: 650, avatarColor: "#EAB308" },

  // Platinum — Entry RLBot v5
  { botId: "bot:tensorbot", gamertag: "plat_mechanics", botEngine: "TensorBot", kind: "rlbot", matchKeywords: ["tensor"], baseMmr: 720, avatarColor: "#06B6D4" },
  { botId: "bot:beast", gamertag: "faking_u", botEngine: "Beast", kind: "rlbot", matchKeywords: ["beast"], baseMmr: 760, avatarColor: "#06B6D4" },
  { botId: "bot:kira", gamertag: "SpeedflipPro", botEngine: "Kira", kind: "rlbot", matchKeywords: ["kira"], baseMmr: 805, avatarColor: "#06B6D4" },

  // Diamond — Solid RLBot v5
  { botId: "bot:element", gamertag: "diamond_brain", botEngine: "Element", kind: "rlbot", matchKeywords: ["element"], baseMmr: 885, avatarColor: "#3B82F6" },
  { botId: "bot:phoenix", gamertag: "DoubleTapDan", botEngine: "Phoenix CS", kind: "rlbot", matchKeywords: ["phoenix"], baseMmr: 955, avatarColor: "#3B82F6" },
  { botId: "bot:reliefbot", gamertag: "ColdFlicks", botEngine: "ReliefBot", kind: "rlbot", matchKeywords: ["relief"], baseMmr: 1020, avatarColor: "#3B82F6" },

  // Champion — Neural-Network RLBot v5
  { botId: "bot:kilobyte", gamertag: "champtears", botEngine: "Kilobyte", kind: "rlbot", matchKeywords: ["kilobyte"], baseMmr: 1135, avatarColor: "#A855F7" },
  { botId: "bot:necto", gamertag: "KuxirPinch", botEngine: "Necto", kind: "rlbot", matchKeywords: ["necto"], baseMmr: 1215, avatarColor: "#A855F7" },
  { botId: "bot:ducky", gamertag: "FlipResetAndy", botEngine: "Ducky", kind: "rlbot", matchKeywords: ["ducky"], baseMmr: 1295, avatarColor: "#A855F7" },
  { botId: "bot:willo", gamertag: "AirDribbleGod", botEngine: "Willo 24k", kind: "rlbot", matchKeywords: ["willo"], baseMmr: 1365, avatarColor: "#A855F7" },

  // Grand Champion
  { botId: "bot:wisp", gamertag: "gc_peaker", botEngine: "Wisp", kind: "rlbot", matchKeywords: ["wisp"], baseMmr: 1475, avatarColor: "#EF4444" },
  { botId: "bot:nexto", gamertag: "zenlover123", botEngine: "Nexto", kind: "rlbot", matchKeywords: ["nexto"], baseMmr: 1555, avatarColor: "#EF4444" },
  { botId: "bot:megabyte", gamertag: "FennecDiff", botEngine: "Megabyte", kind: "rlbot", matchKeywords: ["megabyte"], baseMmr: 1625, avatarColor: "#EF4444" },
  { botId: "bot:rain", gamertag: "CeilingShotz", botEngine: "Rain", kind: "rlbot", matchKeywords: ["rain"], baseMmr: 1695, avatarColor: "#EF4444" },
  { botId: "bot:chadgpt", gamertag: "OvertimeKing", botEngine: "ChadGPT", kind: "rlbot", matchKeywords: ["chadgpt"], baseMmr: 1765, avatarColor: "#EF4444" },
  { botId: "bot:dice", gamertag: "ZeroSecondGoal", botEngine: "Dice", kind: "rlbot", matchKeywords: ["dice"], baseMmr: 1815, avatarColor: "#EF4444" },

  // Supersonic Legend
  { botId: "bot:chronos", gamertag: "vatira_jr", botEngine: "Chronos", kind: "rlbot", matchKeywords: ["chronos"], baseMmr: 1895, avatarColor: "#F8FAFC" },
  { botId: "bot:galactus", gamertag: "m0nkey_m00n_fan", botEngine: "Galactus", kind: "rlbot", matchKeywords: ["galactus"], baseMmr: 1955, avatarColor: "#F8FAFC" },
  { botId: "bot:ripple", gamertag: "ssl_dreamer", botEngine: "Ripple", kind: "rlbot", matchKeywords: ["ripple"], baseMmr: 2020, avatarColor: "#F8FAFC" },
  { botId: "bot:fury", gamertag: "firstkiller_1s", botEngine: "Fury", kind: "rlbot", matchKeywords: ["fury"], baseMmr: 2085, avatarColor: "#F8FAFC" },
  { botId: "bot:seer", gamertag: "dralii_flick", botEngine: "Seer", kind: "rlbot", matchKeywords: ["seer"], baseMmr: 2145, avatarColor: "#F8FAFC" },
  { botId: "bot:lebot", gamertag: "rw9_defense", botEngine: "LeBot", kind: "rlbot", matchKeywords: ["lebot"], baseMmr: 2205, avatarColor: "#F8FAFC" },
];

/**
 * Fallback gamertag pool used deterministically (FNV-1a hash) ONLY for extra custom bots
 * not explicitly listed in PERSISTENT_BOT_ROSTER — guarantees even custom bots keep ONE fixed name forever.
 */
const FALLBACK_DETERMINISTIC_TAGS = [
  "SquishySave", "OctaneMain_EU", "Calculated07", "DemoChaser42", "TTV_WaveDash",
  "BreeziBoy", "vortex_rl", "nx_kairo", "luka_rl09", "s1mple_flick",
  "rlcs_wannabe", "WhatASave_xD", "CloseOne99", "3rdManLife", "PinchMaster_SE",
  "ScandinaviaRL", "PassPlayPlease", "PostMagnet", "RuleOneAlways", "Savage_24",
  "c2_hardstuck", "freestyle_kai", "pogo_reset", "stall_enjoyer", "tornado_spin",
  "yukeo_drift", "jstn_0sec", "garrettg_fan", "trk511_speed", "daniel_1v1",
  "beastmode_rl", "atomic_touch", "rise_clutch", "joyo_mechs", "seikoo_prime",
  "exotiik_eu", "atow_aerial", "oskit_rl", "nass_1s", "m0ti_rl",
  "zyx_octane", "krypt_fennec", "nova_pinch", "axl_dash", "ryzen_rl",
  "solaris_2v2", "ember_3s", "frostbite_rl", "velox_gc", "hyper_drift",
  "pulse_tryhard", "evample_fan", "leth_customs", "appjack_iq", "retals_demo",
  "arsenal_bump", "scrubkilla_1s", "fairy_peak_og", "kaydop_shot", "turbopolsa_4x",
  "violentpanda", "al0t_redirect", "rizzo_vibes", "kronovi_og", "lachinio_flip",
  "gambit_rl", "kux_batmobile", "markydooda", "paschy90", "remkoe_eu",
  "metsanauris", "mognus_fin", "gimmick_air", "torment_save", "chausette45",
  "alpha54_eu", "aztral_mechs", "joreuz_1v1", "apparently_me", "chronic_rl",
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
 * Resolves ANY local RLBot bot to its ONE permanent botId & permanent Rocket League gamertag.
 * Calling this 1,000 times for the same bot ALWAYS returns the exact same botId and gamertag.
 */
export function resolvePermanentBotIdentity(bot: DiscoveredBot): {
  botId: string;
  gamertag: string;
  botEngine: string;
  baseMmr: number;
} {
  const hay = `${bot.name} ${bot.agentId}`.toLowerCase();
  for (const persona of PERSISTENT_BOT_ROSTER) {
    if (persona.kind !== "rlbot") continue;
    if (persona.matchKeywords.some((kw) => hay.includes(kw))) {
      return {
        botId: persona.botId,
        gamertag: persona.gamertag,
        botEngine: bot.name || persona.botEngine,
        baseMmr: persona.baseMmr,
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
  };
}

/**
 * Selects fair MMR-matched bots with PERMANENT 1-to-1 gamertags and LIVE leaderboard MMRs!
 * - Same bot NEVER gets a different name.
 * - Never puts the same botId twice in the same match.
 * - Uses liveBotMmrs from the global leaderboard so bot MMR gains/losses affect matchmaking.
 */
export function selectMmrMatchedBots(params: {
  targetMmr: number;
  count: number;
  mode: GameMode;
  installedBots: DiscoveredBot[];
  excludeGamertags?: string[];
  excludeBotIds?: string[];
  liveBotMmrs?: Record<string, number>;
}): RealisticBotAssignment[] {
  if (params.count <= 0) return [];
  const cleanBots = params.installedBots.filter((b) => !b.excludedFromDefaults);
  const usedBotIds = new Set<string>((params.excludeBotIds || []).map((s) => s.toLowerCase()));
  const usedTags = new Set<string>((params.excludeGamertags || []).map((s) => s.toLowerCase()));
  const liveMmrs = params.liveBotMmrs || {};

  const getEffectiveMmr = (botId: string, baseMmr: number): number =>
    typeof liveMmrs[botId] === "number" && liveMmrs[botId] >= 100 ? liveMmrs[botId] : baseMmr;

  // Build candidate pool of ALL available distinct bot identities (Psyonix personas + installed local RLBot bots)
  const candidates: RealisticBotAssignment[] = [];
  const seenCandidateIds = new Set<string>();

  for (const p of PERSISTENT_BOT_ROSTER) {
    if (p.kind === "psyonix") {
      seenCandidateIds.add(p.botId);
      candidates.push({
        botId: p.botId,
        kind: "psyonix",
        gamertag: p.gamertag,
        botName: p.botEngine,
        psyonixSkill: p.psyonixSkill,
        estimatedMmr: getEffectiveMmr(p.botId, p.baseMmr),
      });
    }
  }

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
    });
  }

  // Strictly respect skill brackets so Bronze-Gold face Psyonix Beginner..AllStar,
  // and Platinum-SSL prefer installed local RLBot bots when available.
  const targetMmr = params.targetMmr;
  const preferPsyonix = targetMmr < 655;
  const hasRlbotCandidates = candidates.some((c) => c.kind === "rlbot");

  const eligible = candidates
    .filter((c) => !usedBotIds.has(c.botId.toLowerCase()) && !usedTags.has(c.gamertag.toLowerCase()))
    .filter((c) => {
      if (preferPsyonix) return c.kind === "psyonix";
      if (targetMmr >= 835 && hasRlbotCandidates) return c.kind === "rlbot";
      return true;
    });

  const pool = eligible.length >= params.count ? eligible : candidates.filter((c) => !usedBotIds.has(c.botId.toLowerCase()));

  // Rank candidates by proximity to targetMmr with gentle ±35 MMR variety so matchmaking feels natural
  const scored = pool
    .map((c) => ({
      bot: c,
      dist: Math.abs(c.estimatedMmr - targetMmr) + Math.random() * 45,
    }))
    .sort((a, b) => a.dist - b.dist);

  const out: RealisticBotAssignment[] = [];
  for (const item of scored) {
    if (out.length >= params.count) break;
    if (usedBotIds.has(item.bot.botId.toLowerCase())) continue;
    usedBotIds.add(item.bot.botId.toLowerCase());
    usedTags.add(item.bot.gamertag.toLowerCase());
    out.push(item.bot);
  }

  // Fallback if user has fewer distinct bots than slots requested (rare): pull from remaining Psyonix personas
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

export const CALIBRATION_PRESETS: Array<{ label: string; mmr: number; desc: string }> = [
  { label: "Silver II", mmr: 380, desc: "Beginner-friendly Psyonix Rookie/Pro bots" },
  { label: "Gold II", mmr: 560, desc: "Psyonix Pro/All-Star fundamentals" },
  { label: "Platinum II", mmr: 740, desc: "Entry RLBot v5 bots (TensorBot, Beast, Kira)" },
  { label: "Diamond II", mmr: 950, desc: "Element, Phoenix CS & steady rotations" },
  { label: "Champion II", mmr: 1240, desc: "Necto, Kilobyte, Ducky & fast aerials" },
  { label: "Grand Champ I", mmr: 1490, desc: "Wisp, Nexto, Megabyte & high-speed play" },
  { label: "Supersonic Legend", mmr: 1900, desc: "Chronos, Galactus, Ripple & flip resets" },
];
