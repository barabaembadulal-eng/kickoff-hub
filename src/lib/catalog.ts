import type {
  DifficultyTier,
  DiscoveredBot,
  GameMode,
  HardSubTier,
  RocketHostBot,
} from "../types/hub";

export interface ArenaPreset {
  upk: string;
  name: string;
  atmosphere: string;
  accent: string;
}

export const ARENA_PRESETS: ArenaPreset[] = [
  { upk: "Stadium_P", name: "DFH Stadium", atmosphere: "Daylight Pitch", accent: "#38BDF8" },
  { upk: "EuroStadium_Night_P", name: "Mannfield Night", atmosphere: "Floodlit Evening", accent: "#818CF8" },
  { upk: "cs_p", name: "Champions Field", atmosphere: "Championship Arena", accent: "#D9FF3F" },
  { upk: "UtopiaStadium_Dusk_P", name: "Utopia Dusk", atmosphere: "Golden Sunset", accent: "#FB923C" },
  { upk: "Park_Night_P", name: "Beckwith Park", atmosphere: "Training Ground", accent: "#10B981" },
];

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
  let pool: string[] = [];

  if (transport === "rockethost" && liveCloudBots && liveCloudBots.length > 0) {
    const byMode = (list: RocketHostBot[]) => {
      const m = list.filter((b) => !b.supportedModes || b.supportedModes.includes(mode));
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
      const m = list.filter((b) => !b.supportedModes || b.supportedModes.includes(mode));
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

export function getTeamSizeForMode(mode: GameMode): number {
  return mode === "1v1" ? 1 : mode === "2v2" ? 2 : 3;
}

export interface ResolvedLineup {
  teamSize: number;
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
  const teamSize = getTeamSizeForMode(params.mode);
  const blueHumans = params.humans.filter((h) => h.team === "blue").slice(0, teamSize);
  const orangeHumans = params.humans.filter((h) => h.team === "orange").slice(0, teamSize);
  const usedIds = new Set([...blueHumans, ...orangeHumans].map((h) => h.userId));
  const spectators = params.humans.filter((h) => !usedIds.has(h.userId));

  const neededBlueBots = params.fillTeammateBots ? Math.max(0, teamSize - blueHumans.length) : 0;
  const neededOrangeBots = Math.max(0, teamSize - orangeHumans.length);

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

  const blueBots =
    params.customBlueBots && params.customBlueBots.length === neededBlueBots
      ? params.customBlueBots
      : defaultBlue;
  const orangeBots =
    params.customOrangeBots && params.customOrangeBots.length === neededOrangeBots
      ? params.customOrangeBots
      : defaultOrange;

  const totalHumansBlue = blueHumans.length;
  const summaryLabel =
    orangeHumans.length === 0 && totalHumansBlue === teamSize
      ? `${teamSize} Humans vs ${orangeBots.length} ${DIFFICULTY_PROFILES[params.difficulty].rankLabel.replace(" TIER", "")} Bots`
      : orangeHumans.length === 0
        ? `${totalHumansBlue} Human${totalHumansBlue > 1 ? "s" : ""}${blueBots.length > 0 ? ` + ${blueBots.length} AI` : ""} vs ${orangeBots.length} Bots`
        : `${blueHumans.length + blueBots.length}v${orangeHumans.length + orangeBots.length} Mixed Squad`;

  return {
    teamSize,
    blueHumans,
    orangeHumans,
    spectators,
    blueBots,
    orangeBots,
    summaryLabel,
  };
}
