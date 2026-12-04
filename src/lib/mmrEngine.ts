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

export interface RealisticBotAssignment {
  kind: "rlbot" | "psyonix";
  gamertag: string;
  botName: string;
  configPath?: string;
  psyonixSkill?: "Beginner" | "Rookie" | "Pro" | "AllStar";
  estimatedMmr: number;
}

/**
 * 120+ authentic Rocket League player gamertags so offline Ranked/Casual/Tournament
 * matches feel indistinguishable from real Rocket League lobbies (never "Ducky" or "Bot").
 */
const REALISTIC_GAMERTAGS = [
  "zenlover123", "MustyFlick99", "KuxirPinch", "boost_starved", "FlipResetAndy",
  "SquishySave", "SpeedflipPro", "faking_u", "OctaneMain_EU", "whiff_king",
  "CeilingShotz", "Calculated07", "DemoChaser42", "AirDribbleGod", "FennecDiff",
  "TTV_WaveDash", "NoBoostNoProb", "BackpostOnly", "DoubleTapDan", "BreeziBoy",
  "vortex_rl", "nx_kairo", "luka_rl09", "s1mple_flick", "m0nkey_m00n_fan",
  "vatira_jr", "rlcs_wannabe", "toxic_quickchat", "WhatASave_xD", "CloseOne99",
  "kickoff_loser", "BallChaserPro", "3rdManLife", "ShadowDefend", "HalfFlipHero",
  "PinchMaster_SE", "NordicOctane", "ScandinaviaRL", "ColdFlicks", "ZeroSecondGoal",
  "OvertimeKing", "PassPlayPlease", "RotateBackpost", "OpenNetMiss", "CrossbarHero",
  "PostMagnet", "RuleOneAlways", "NiceBump!", "ThisIsRocketLg", "Savage!_24",
  "c2_hardstuck", "gc_peaker", "ssl_dreamer", "plat_mechanics", "diamond_brain",
  "champtears", "freestyle_kai", "pogo_reset", "stall_enjoyer", "tornado_spin",
  "yukeo_drift", "jstn_0sec", "garrettg_fan", "firstkiller_1s", "rw9_defense",
  "trk511_speed", "daniel_1v1", "beastmode_rl", "atomic_touch", "rise_clutch",
  "joyo_mechs", "seikoo_prime", "exotiik_eu", "dralii_flick", "atow_aerial",
  "oskit_rl", "nass_1s", "m0ti_rl", "zyx_octane", "krypt_fennec",
  "nova_pinch", "axl_dash", "ryzen_rl", "solaris_2v2", "ember_3s",
  "frostbite_rl", "velox_gc", "hyper_drift", "apex_whiff", "pulse_tryhard",
  "evample_fan", "leth_customs", "appjack_iq", "retals_demo", "arsenal_bump",
  "scrubkilla_1s", "fairy_peak_og", "kaydop_shot", "turbopolsa_4x", "violentpanda",
  "al0t_redirect", "rizzo_vibes", "sizz_cob", "kronovi_og", "lachinio_flip",
  "gambit_rl", "kux_batmobile", "markydooda", "paschy90", "remkoe_eu",
  "metsanauris", "mognus_fin", "gimmick_air", "torment_save", "chausette45",
  "alpha54_eu", "aztral_mechs", "joreuz_1v1", "apparently_me", "chronic_rl",
];

const CLUB_TAGS = ["", "", "", "", "", "[RLCS]", "[EU]", "[FF]", "[1S]", "[2S]", "[DEMO]", "[MECH]", "[GG]", "[NOOB]"];

export function generateRealisticGamertags(count: number, exclude: string[] = []): string[] {
  const used = new Set(exclude.map((s) => s.toLowerCase()));
  const pool = [...REALISTIC_GAMERTAGS];
  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const out: string[] = [];
  for (const base of pool) {
    if (out.length >= count) break;
    if (used.has(base.toLowerCase())) continue;
    used.add(base.toLowerCase());
    const tag = CLUB_TAGS[Math.floor(Math.random() * CLUB_TAGS.length)];
    out.push(tag ? `${tag} ${base}` : base);
  }
  while (out.length < count) {
    const fallback = `Pilot_${Math.floor(100 + Math.random() * 899)}`;
    if (!used.has(fallback.toLowerCase())) {
      used.add(fallback.toLowerCase());
      out.push(fallback);
    }
  }
  return out;
}

/**
 * Selects fair MMR-matched bots (Psyonix Beginner..AllStar for Bronze-Gold,
 * local RLBot v5 neural-network bots for Platinum..SSL) with randomized Rocket League gamertags!
 */
export function selectMmrMatchedBots(params: {
  targetMmr: number;
  count: number;
  mode: GameMode;
  installedBots: DiscoveredBot[];
  excludeGamertags?: string[];
}): RealisticBotAssignment[] {
  if (params.count <= 0) return [];
  const cleanBots = params.installedBots.filter((b) => !b.excludedFromDefaults);
  const gamertags = generateRealisticGamertags(params.count, params.excludeGamertags || []);

  const pickFromNames = (preferredNames: string[], fallbackSubTier?: DiscoveredBot["subTier"]): DiscoveredBot | null => {
    const hits: DiscoveredBot[] = [];
    for (const pref of preferredNames) {
      const low = pref.toLowerCase();
      const found = cleanBots.find(
        (b) => b.name.toLowerCase().includes(low) || b.agentId.toLowerCase().includes(low)
      );
      if (found) hits.push(found);
    }
    if (hits.length > 0) {
      return hits[Math.floor(Math.random() * hits.length)];
    }
    if (fallbackSubTier) {
      const tierPool = cleanBots.filter((b) => b.subTier === fallbackSubTier);
      if (tierPool.length > 0) return tierPool[Math.floor(Math.random() * tierPool.length)];
    }
    return cleanBots.length > 0 ? cleanBots[Math.floor(Math.random() * cleanBots.length)] : null;
  };

  const out: RealisticBotAssignment[] = [];
  const mmr = params.targetMmr;

  for (let i = 0; i < params.count; i++) {
    const jitter = Math.round((Math.random() - 0.5) * 45);
    const estMmr = Math.max(150, mmr + jitter);

    // Bracket 1: Bronze – Low Silver (< 360 MMR) -> Psyonix Beginner / Rookie
    if (mmr < 360) {
      const skill = mmr < 240 ? "Beginner" : "Rookie";
      out.push({
        kind: "psyonix",
        gamertag: gamertags[i],
        botName: `Psyonix ${skill}`,
        psyonixSkill: skill,
        estimatedMmr: estMmr,
      });
      continue;
    }

    // Bracket 2: High Silver – Gold (360 – 654 MMR) -> Psyonix Pro / AllStar
    if (mmr < 655) {
      const skill = mmr < 520 ? "Pro" : "AllStar";
      out.push({
        kind: "psyonix",
        gamertag: gamertags[i],
        botName: `Psyonix ${skill}`,
        psyonixSkill: skill,
        estimatedMmr: estMmr,
      });
      continue;
    }

    // Bracket 3: Platinum (655 – 834 MMR) -> Entry RLBot v5 bots (TensorBot / Beast / Kira / AllStar mix)
    if (mmr < 835) {
      const usePsyonixMix = mmr < 720 && i % 2 === 1;
      const bot = usePsyonixMix ? null : pickFromNames(["tensor", "beast", "kira", "phoenix"], "diamond");
      if (bot) {
        out.push({
          kind: "rlbot",
          gamertag: gamertags[i],
          botName: bot.name,
          configPath: bot.configPath,
          estimatedMmr: estMmr,
        });
      } else {
        out.push({
          kind: "psyonix",
          gamertag: gamertags[i],
          botName: "Psyonix AllStar",
          psyonixSkill: "AllStar",
          estimatedMmr: estMmr,
        });
      }
      continue;
    }

    // Bracket 4: Diamond (835 – 1074 MMR) -> Element, Phoenix CS, Kira, Beast
    if (mmr < 1075) {
      const bot = pickFromNames(["element", "phoenix", "kira", "beast", "tensor"], "diamond");
      if (bot) {
        out.push({
          kind: "rlbot",
          gamertag: gamertags[i],
          botName: bot.name,
          configPath: bot.configPath,
          estimatedMmr: estMmr,
        });
        continue;
      }
    }

    // Bracket 5: Champion (1075 – 1434 MMR) -> Kilobyte[Champ I], Necto, Ducky, Willo 24k
    if (mmr < 1435) {
      const bot = pickFromNames(["kilobyte", "necto", "ducky", "willo"], "champ");
      if (bot) {
        out.push({
          kind: "rlbot",
          gamertag: gamertags[i],
          botName: bot.name,
          configPath: bot.configPath,
          estimatedMmr: estMmr,
        });
        continue;
      }
    }

    // Bracket 6: Grand Champion (1435 – 1859 MMR) -> Wisp v2-75B, Nexto, Megabyte, Rain, ChadGPT 3v3
    if (mmr < 1860) {
      const bot = pickFromNames(["wisp", "nexto", "megabyte", "rain", "chadgpt", "dice"], "gc");
      if (bot) {
        out.push({
          kind: "rlbot",
          gamertag: gamertags[i],
          botName: bot.name,
          configPath: bot.configPath,
          estimatedMmr: estMmr,
        });
        continue;
      }
    }

    // Bracket 7: Supersonic Legend (1860+ MMR) -> ChronosV2.1, GalactusV2, Ripple v1.1, Fury, SeerV6
    const sslBot = pickFromNames(["chronos", "galactus", "ripple", "fury", "seer", "lebot"], "ssl");
    if (sslBot) {
      out.push({
        kind: "rlbot",
        gamertag: gamertags[i],
        botName: sslBot.name,
        configPath: sslBot.configPath,
        estimatedMmr: estMmr,
      });
    } else {
      out.push({
        kind: "psyonix",
        gamertag: gamertags[i],
        botName: "Psyonix AllStar",
        psyonixSkill: "AllStar",
        estimatedMmr: estMmr,
      });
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
