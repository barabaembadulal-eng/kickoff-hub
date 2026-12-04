import type {
  DifficultyTier,
  DiscoveredBot,
  GameMode,
  HardSubTier,
  RocketHostBot,
  TeamCount,
} from "../types/hub";

function parseModeSizesLocal(mode: string): { blueSize: TeamCount; orangeSize: TeamCount } {
  const m = /^([1-4])v([1-4])$/i.exec((mode || "3v3").trim());
  return {
    blueSize: (m ? Number(m[1]) : 3) as TeamCount,
    orangeSize: (m ? Number(m[2]) : 3) as TeamCount,
  };
}

export const RANDOM_ALL_ARENA_KEY = "RANDOM_ALL";

export interface ArenaPreset {
  upk: string;
  name: string;
  atmosphere: string;
  accent: string;
}

/**
 * Every UPK below is ground-verified against Rocket League's CookedPCConsole standard Soccar maps.
 */
export const ARENA_PRESETS: ArenaPreset[] = [
  { upk: "Stadium_P", name: "DFH Stadium", atmosphere: "Daylight Pitch", accent: "#38BDF8" },
  { upk: "Stadium_Foggy_P", name: "DFH Stadium (Stormy)", atmosphere: "Overcast Rain", accent: "#60A5FA" },
  { upk: "Stadium_Winter_P", name: "DFH Stadium (Snowy)", atmosphere: "Winter Frost", accent: "#BAE6FD" },
  { upk: "Stadium_Race_Day_P", name: "DFH Stadium (Circuit)", atmosphere: "Track Grandstand", accent: "#F59E0B" },
  { upk: "EuroStadium_P", name: "Mannfield", atmosphere: "Classic Stadium", accent: "#22C55E" },
  { upk: "EuroStadium_Dusk_P", name: "Mannfield (Dusk)", atmosphere: "Amber Twilight", accent: "#FB923C" },
  { upk: "EuroStadium_Night_P", name: "Mannfield (Night)", atmosphere: "Floodlit Evening", accent: "#818CF8" },
  { upk: "EuroStadium_Rainy_P", name: "Mannfield (Stormy)", atmosphere: "Heavy Rain", accent: "#64748B" },
  { upk: "EuroStadium_SnowNight_P", name: "Mannfield (Snowy)", atmosphere: "Snowfall Night", accent: "#93C5FD" },
  { upk: "CS_P", name: "Champions Field", atmosphere: "RLCS Championship", accent: "#D9FF3F" },
  { upk: "CS_Day_P", name: "Champions Field (Day)", atmosphere: "Bright Broadcast", accent: "#FACC15" },
  { upk: "TrainStation_P", name: "Urban Central", atmosphere: "Industrial Rail", accent: "#94A3B8" },
  { upk: "TrainStation_Dawn_P", name: "Urban Central (Dawn)", atmosphere: "Early Sunrise", accent: "#FDA4AF" },
  { upk: "TrainStation_Night_P", name: "Urban Central (Night)", atmosphere: "Midnight Yards", accent: "#6366F1" },
  { upk: "Park_P", name: "Beckwith Park", atmosphere: "Day Training Pitch", accent: "#34D399" },
  { upk: "Park_Rainy_P", name: "Beckwith Park (Stormy)", atmosphere: "Wet Grass", accent: "#38BDF8" },
  { upk: "Park_Night_P", name: "Beckwith Park (Midnight)", atmosphere: "Night Training", accent: "#10B981" },
  { upk: "Park_Snowy_P", name: "Beckwith Park (Snowy)", atmosphere: "Snowy Pitch", accent: "#E0F2FE" },
  { upk: "UtopiaStadium_P", name: "Utopia Coliseum", atmosphere: "Sunlit Marble", accent: "#FDE047" },
  { upk: "UtopiaStadium_Dusk_P", name: "Utopia Coliseum (Dusk)", atmosphere: "Golden Sunset", accent: "#FB923C" },
  { upk: "UtopiaStadium_Snow_P", name: "Utopia Coliseum (Snowy)", atmosphere: "Alpine Winter", accent: "#7DD3FC" },
  { upk: "UtopiaStadium_Lux_P", name: "Utopia Coliseum (Gilded)", atmosphere: "Golden Grand", accent: "#FBBF24" },
  { upk: "NeoTokyo_Standard_P", name: "Neo Tokyo", atmosphere: "Cyberpunk Neon", accent: "#F43F5E" },
  { upk: "Underwater_P", name: "Aquadome", atmosphere: "Deep Sea Dome", accent: "#06B6D4" },
  { upk: "Wasteland_S_P", name: "Wasteland", atmosphere: "Desert Dust", accent: "#D97706" },
  { upk: "Wasteland_Night_S_P", name: "Wasteland (Night)", atmosphere: "Desert Floodlights", accent: "#EA580C" },
  { upk: "ARC_Standard_P", name: "Starbase ARC", atmosphere: "Orbital Station", accent: "#A855F7" },
  { upk: "Farm_P", name: "Farmstead", atmosphere: "Autumn Barn", accent: "#EA580C" },
  { upk: "Farm_Night_P", name: "Farmstead (Night)", atmosphere: "Harvest Moon", accent: "#C084FC" },
  { upk: "Beach_P", name: "Salty Shores", atmosphere: "Coastal Boardwalk", accent: "#2DD4BF" },
  { upk: "Beach_Night_P", name: "Salty Shores (Night)", atmosphere: "Pier Lights", accent: "#0EA5E9" },
  { upk: "CHN_Stadium_P", name: "Forbidden Temple", atmosphere: "Lantern Courtyard", accent: "#EF4444" },
  { upk: "CHN_Stadium_Day_P", name: "Forbidden Temple (Day)", atmosphere: "Sunlit Dragon Gate", accent: "#F97316" },
  { upk: "Music_P", name: "Neon Fields", atmosphere: "Synthwave Arena", accent: "#EC4899" },
  { upk: "Outlaw_P", name: "Deadeye Canyon", atmosphere: "Red Rock Mesa", accent: "#F59E0B" },
  { upk: "Outlaw_Oasis_P", name: "Deadeye Canyon (Oasis)", atmosphere: "Desert Lagoon", accent: "#14B8A6" },
  { upk: "Street_P", name: "Sovereign Heights", atmosphere: "City Park Court", accent: "#84CC16" },
  { upk: "FF_Dusk_P", name: "Estadio Vida", atmosphere: "Coastal Sunset", accent: "#FB7185" },
  { upk: "Woods_P", name: "Drift Woods", atmosphere: "Forest Clearing", accent: "#22C55E" },
  { upk: "Woods_Night_P", name: "Drift Woods (Night)", atmosphere: "Firefly Pines", accent: "#4ADE80" },
  { upk: "Mall_Day_P", name: "Futura Garden", atmosphere: "Solarpunk Plaza", accent: "#38BDF8" },
  { upk: "Paname_Dusk_P", name: "Parc de Paris", atmosphere: "Parisian Dusk", accent: "#F472B6" },
];

export function getArenaPreset(upk: string): ArenaPreset | undefined {
  if (!upk) return undefined;
  const low = upk.toLowerCase();
  return ARENA_PRESETS.find((a) => a.upk.toLowerCase() === low);
}

export function getArenaDisplayName(upk: string): string {
  if (!upk || upk === RANDOM_ALL_ARENA_KEY) return "All Arenas (Auto-Rotate)";
  return getArenaPreset(upk)?.name || upk.replace(/_P$/i, "").replace(/_/g, " ");
}

/**
 * Resolves the concrete UE3 UPK map to launch.
 * When `selectedArena === "RANDOM_ALL"` (default for Ranked/Casual/Tournaments & selectable anywhere),
 * rotates cleanly across all 42 verified Rocket League arenas without repeating recent maps.
 */
export function pickNextArena(
  selectedArena: string,
  recentArenas: string[] = [],
  rng: () => number = Math.random
): { upk: string; name: string; nextRecent: string[] } {
  if (selectedArena && selectedArena !== RANDOM_ALL_ARENA_KEY) {
    const matched = getArenaPreset(selectedArena);
    const upk = matched ? matched.upk : selectedArena;
    const nextRecent = [upk, ...recentArenas.filter((a) => a.toLowerCase() !== upk.toLowerCase())].slice(0, 12);
    return { upk, name: matched?.name || getArenaDisplayName(upk), nextRecent };
  }

  const recentSet = new Set(recentArenas.slice(0, 10).map((a) => a.toLowerCase()));
  const freshPool = ARENA_PRESETS.filter((a) => !recentSet.has(a.upk.toLowerCase()));
  const pool = freshPool.length > 0 ? freshPool : ARENA_PRESETS;
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  const picked = pool[idx];
  const nextRecent = [
    picked.upk,
    ...recentArenas.filter((a) => a.toLowerCase() !== picked.upk.toLowerCase()),
  ].slice(0, 12);
  return { upk: picked.upk, name: picked.name, nextRecent };
}

export interface DifficultyProfile {
  tier: DifficultyTier;
  label: string;
  rankLabel: string;
  rating: number;
  tagline: string;
  accentHex: string;
  glowRgba: string;
  defaultLocalBots: string[];
  defaultCloudBots: string[];
  stats: {
    MEC: number;
    FLK: number;
    AER: number;
    DEF: number;
    SPD: number;
    TMW: number;
  };
}

export const DIFFICULTY_PROFILES: Record<DifficultyTier, DifficultyProfile> = {
  easy: {
    tier: "easy",
    label: "EASY",
    rankLabel: "DIAMOND TIER",
    rating: 78,
    tagline: "Human-like misreads & solid ground pressure — ideal for Diamond drills & warmups.",
    accentHex: "#38BDF8",
    glowRgba: "rgba(56, 189, 248, 0.24)",
    defaultLocalBots: ["Phoenix CS", "Element", "Phoenix CS"],
    defaultCloudBots: ["Ordis", "Kilobyte", "Discombobulated-2"],
    stats: { MEC: 74, FLK: 76, AER: 69, DEF: 78, SPD: 79, TMW: 75 },
  },
  medium: {
    tier: "medium",
    label: "MEDIUM",
    rankLabel: "CHAMPION TIER",
    rating: 86,
    tagline: "Crisp flicks, disciplined saves, and quick challenges tuned for Champ squads.",
    accentHex: "#A855F7",
    glowRgba: "rgba(168, 85, 247, 0.26)",
    defaultLocalBots: ["Kilobyte[Champ I]", "Necto", "Ducky"],
    defaultCloudBots: ["Taipan", "Discombobulated-3", "Kiyo-v2.2"],
    stats: { MEC: 84, FLK: 89, AER: 81, DEF: 86, SPD: 87, TMW: 85 },
  },
  hard: {
    tier: "hard",
    label: "HARD",
    rankLabel: "GC / SSL TIER",
    rating: 96,
    tagline: "Mechanical GC–SSL aerial, flip-reset, and pro-imitation bots with relentless speed.",
    accentHex: "#F43F5E",
    glowRgba: "rgba(244, 63, 94, 0.28)",
    defaultLocalBots: ["ChronosV2.1", "GalactusV2", "Ripple v1.1"],
    defaultCloudBots: ["Chronos-V2.2", "Vortex", "RocketLM"],
    stats: { MEC: 96, FLK: 97, AER: 96, DEF: 95, SPD: 98, TMW: 94 },
  },
};

export function getPresetBotsForMatch(
  difficulty: DifficultyTier,
  hardSubTier: HardSubTier,
  transport: "rockethost" | "p2p",
  count: number,
  liveCloudBots?: RocketHostBot[],
  mode: GameMode = "3v3",
  liveLocalBots?: DiscoveredBot[]
): string[] {
  if (count <= 0) return [];
  const modeTag: "1v1" | "2v2" | "3v3" =
    count === 1 && mode === "1v1" ? "1v1" : count <= 2 ? "2v2" : "3v3";
  let pool: string[] = [];

  if (transport === "rockethost" && liveCloudBots && liveCloudBots.length > 0) {
    const byMode = (list: RocketHostBot[]) => {
      const m = list.filter((b) => !b.supportedModes || b.supportedModes.includes(modeTag));
      return m.length > 0 ? m : list;
    };
    const exact =
      difficulty === "hard"
        ? byMode(liveCloudBots.filter((b) => b.tier === "hard" && b.subTier === hardSubTier))
        : byMode(liveCloudBots.filter((b) => b.tier === difficulty));
    const matched = exact.length > 0 ? exact : byMode(liveCloudBots.filter((b) => b.tier === difficulty));
    // Prioritize flashy mechanical aerial/flip-reset bots at the front of SSL!
    const sorted =
      difficulty === "hard" && hardSubTier === "ssl"
        ? [...(matched.length > 0 ? matched : liveCloudBots)].sort((a, b) => {
            const rank = (n: string) => {
              const l = n.toLowerCase();
              if (l.includes("chronos")) return 0;
              if (l.includes("vortex")) return 1;
              if (l.includes("rocketlm")) return 2;
              if (l.includes("kiyo-v4")) return 3;
              if (l.includes("hyperion")) return 4;
              if (l.includes("vora")) return 5;
              return 10;
            };
            return rank(a.name) - rank(b.name);
          })
        : matched.length > 0
          ? matched
          : liveCloudBots;
    pool = sorted.map((b) => b.name);
  } else if (transport === "p2p" && liveLocalBots && liveLocalBots.length > 0) {
    const clean = liveLocalBots.filter((b) => !b.excludedFromDefaults);
    const byMode = (list: DiscoveredBot[]) => {
      const m = list.filter((b) => !b.supportedModes || b.supportedModes.includes(modeTag));
      return m.length > 0 ? m : list;
    };
    const exact =
      difficulty === "hard"
        ? byMode(clean.filter((b) => b.tier === "hard" && b.subTier === hardSubTier))
        : byMode(clean.filter((b) => b.tier === difficulty));
    const matched = exact.length > 0 ? exact : byMode(clean.filter((b) => b.tier === difficulty));
    pool = (matched.length > 0 ? matched : clean).map((b) => b.name);
  } else if (difficulty === "hard" && hardSubTier === "gc") {
    pool =
      transport === "rockethost"
        ? ["Wisp", "Kiyo-v3.0", "Pulsar-2.5"]
        : ["Wisp v2-75B", "Nexto", "Megabyte"];
  } else if (difficulty === "hard" && hardSubTier === "ssl") {
    pool =
      transport === "rockethost"
        ? ["Chronos-V2.2", "Vortex", "RocketLM"]
        : ["ChronosV2.1", "GalactusV2", "Ripple v1.1"];
  } else {
    const profile = DIFFICULTY_PROFILES[difficulty];
    pool = transport === "rockethost" ? profile.defaultCloudBots : profile.defaultLocalBots;
  }

  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(pool[i % pool.length]);
  }
  return out;
}

export interface MatchConfigStateSlice {
  selectedMode: GameMode;
  selectedDifficulty: DifficultyTier;
  selectedHardSubTier: HardSubTier;
  selectedArena: string;
  selectedTransport: "rockethost" | "p2p";
  selectedPreferredBot: string;
  fillTeammateBots: boolean;
  customBlueBots: string[];
  customOrangeBots: string[];
}

export interface MatchConfigPatch {
  mode?: GameMode;
  difficulty?: DifficultyTier;
  hardSubTier?: HardSubTier;
  arena?: string;
  transport?: "rockethost" | "p2p";
  preferredBot?: string;
  fillTeammateBots?: boolean;
  customBlueBots?: string[];
  customOrangeBots?: string[];
}

/**
 * Pure state transition for Custom Pitch match configuration.
 * Guarantees editing Orange NEVER resets Blue, editing Blue NEVER resets Orange,
 * toggling arena/fillTeammateBots or passing unchanged transport NEVER wipes bots,
 * and changing team format (e.g. 1v3 -> 2v3 -> 2v2) preserves already-chosen slots.
 */
export function applyMatchConfigPatch(
  s: MatchConfigStateSlice,
  patch: MatchConfigPatch
): MatchConfigStateSlice {
  const nextMode = patch.mode ?? s.selectedMode;
  const nextDifficulty = patch.difficulty ?? s.selectedDifficulty;
  const nextHardSubTier = patch.hardSubTier ?? s.selectedHardSubTier;
  const nextTransport = patch.transport ?? s.selectedTransport;
  const { blueSize: nextBlueSize, orangeSize: nextOrangeSize } = parseModeSizesLocal(nextMode);

  const transportChanged = patch.transport !== undefined && patch.transport !== s.selectedTransport;
  const difficultyChanged =
    (patch.difficulty !== undefined && patch.difficulty !== s.selectedDifficulty) ||
    (patch.hardSubTier !== undefined && patch.hardSubTier !== s.selectedHardSubTier);
  const shouldResetBothTiers = transportChanged || difficultyChanged;

  const nextPreferredBot =
    patch.preferredBot !== undefined
      ? patch.preferredBot
      : shouldResetBothTiers
        ? ""
        : s.selectedPreferredBot;

  let nextCustomBlue: string[];
  if (patch.customBlueBots !== undefined) {
    nextCustomBlue = [...patch.customBlueBots];
  } else if (shouldResetBothTiers) {
    nextCustomBlue = [];
  } else if (patch.mode !== undefined && patch.mode !== s.selectedMode) {
    nextCustomBlue = s.customBlueBots.slice(0, nextBlueSize);
  } else {
    nextCustomBlue = s.customBlueBots;
  }

  let nextCustomOrange: string[];
  if (patch.customOrangeBots !== undefined) {
    nextCustomOrange = [...patch.customOrangeBots];
  } else if (patch.preferredBot !== undefined) {
    nextCustomOrange = patch.preferredBot
      ? Array.from({ length: nextOrangeSize }, () => patch.preferredBot!)
      : [];
  } else if (shouldResetBothTiers) {
    nextCustomOrange = [];
  } else if (patch.mode !== undefined && patch.mode !== s.selectedMode) {
    if (s.customOrangeBots.length > 0) {
      nextCustomOrange = s.customOrangeBots.slice(0, nextOrangeSize);
    } else if (nextPreferredBot) {
      nextCustomOrange = Array.from({ length: nextOrangeSize }, () => nextPreferredBot);
    } else {
      nextCustomOrange = [];
    }
  } else {
    nextCustomOrange = s.customOrangeBots;
  }

  return {
    selectedMode: nextMode,
    selectedDifficulty: nextDifficulty,
    selectedHardSubTier: nextHardSubTier,
    selectedArena: patch.arena ?? s.selectedArena,
    selectedTransport: nextTransport,
    selectedPreferredBot: nextPreferredBot,
    fillTeammateBots: patch.fillTeammateBots ?? s.fillTeammateBots,
    customBlueBots: nextCustomBlue,
    customOrangeBots: nextCustomOrange,
  };
}

export function getTeamSizeForMode(mode: GameMode): number {
  return parseModeSizesLocal(mode).blueSize;
}

export interface ResolvedLineup {
  teamSize: number;
  blueSize: number;
  orangeSize: number;
  blueHumans: Array<{ userId: string; displayName: string; avatarColor: string }>;
  orangeHumans: Array<{ userId: string; displayName: string; avatarColor: string }>;
  spectators: Array<{ userId: string; displayName: string; avatarColor: string }>;
  blueBots: string[];
  orangeBots: string[];
  summaryLabel: string;
}

export function computeMatchLineup(params: {
  mode: GameMode;
  difficulty: DifficultyTier;
  hardSubTier: HardSubTier;
  transport: "rockethost" | "p2p";
  humans: Array<{ userId: string; displayName: string; avatarColor: string; team: "blue" | "orange" | "spectator" }>;
  fillTeammateBots: boolean;
  customBlueBots?: string[];
  customOrangeBots?: string[];
  liveCloudBots?: RocketHostBot[];
  liveLocalBots?: DiscoveredBot[];
}): ResolvedLineup {
  const { blueSize, orangeSize } = parseModeSizesLocal(params.mode);
  const blueHumans = params.humans.filter((h) => h.team === "blue").slice(0, blueSize);
  const orangeHumans = params.humans.filter((h) => h.team === "orange").slice(0, orangeSize);
  const usedIds = new Set([...blueHumans, ...orangeHumans].map((h) => h.userId));
  const spectators = params.humans.filter((h) => !usedIds.has(h.userId));

  const neededBlueBots = params.fillTeammateBots ? Math.max(0, blueSize - blueHumans.length) : 0;
  const neededOrangeBots = Math.max(0, orangeSize - orangeHumans.length);

  const defaultBlue = getPresetBotsForMatch(
    params.difficulty,
    params.hardSubTier,
    params.transport,
    neededBlueBots,
    params.liveCloudBots,
    params.mode,
    params.liveLocalBots
  );
  const defaultOrange = getPresetBotsForMatch(
    params.difficulty,
    params.hardSubTier,
    params.transport,
    neededOrangeBots,
    params.liveCloudBots,
    params.mode,
    params.liveLocalBots
  );

  // Preserve per-slot custom bot selections even when team counts grow or shrink (e.g. 1v2 -> 1v3 or 2v2 -> 2v3)
  const blueBots = defaultBlue.map((def, i) => {
    const custom = params.customBlueBots?.[i];
    return custom && custom.trim() ? custom : def;
  });
  const orangeBots = defaultOrange.map((def, i) => {
    const custom = params.customOrangeBots?.[i];
    return custom && custom.trim() ? custom : def;
  });

  const totalHumansBlue = blueHumans.length;
  const totalBlue = totalHumansBlue + blueBots.length;
  const totalOrange = orangeHumans.length + orangeBots.length;
  const summaryLabel =
    orangeHumans.length === 0 && totalHumansBlue === blueSize
      ? `${totalHumansBlue} Human${totalHumansBlue > 1 ? "s" : ""} vs ${orangeBots.length} ${DIFFICULTY_PROFILES[params.difficulty].rankLabel.replace(" TIER", "")} Bot${orangeBots.length > 1 ? "s" : ""}`
      : orangeHumans.length === 0
        ? `${totalHumansBlue} Human${totalHumansBlue > 1 ? "s" : ""}${blueBots.length > 0 ? ` + ${blueBots.length} AI` : ""} vs ${orangeBots.length} Bot${orangeBots.length > 1 ? "s" : ""}`
        : `${totalBlue}v${totalOrange} Custom Squad`;

  return {
    teamSize: Math.max(blueSize, orangeSize),
    blueSize,
    orangeSize,
    blueHumans,
    orangeHumans,
    spectators,
    blueBots,
    orangeBots,
    summaryLabel,
  };
}
