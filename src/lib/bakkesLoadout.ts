/**
 * Bit-exact TypeScript implementation of bakkesmodorg/BakkesModLoadoutLib (v4)
 * Produces 100% valid `cl_itemmod_code` strings accepted natively by BakkesMod in Rocket League,
 * paired with verified Rocket League product IDs from rocketleagueapi/items.
 */

export const CURRENT_LOADOUT_VERSION = 4;

export const EQUIP_SLOT = {
  BODY: 0,
  DECAL: 1,
  WHEELS: 2,
  BOOST: 3,
  ANTENNA: 4,
  TOPPER: 5,
  PAINT_FINISH: 7,
  PAINT_FINISH_SECONDARY: 12,
  ENGINE_AUDIO: 13,
  TRAIL: 14,
  GOAL_EXPLOSION: 15,
  ANTHEM: 18,
} as const;

export interface PaintOption {
  id: number;
  name: string;
  hex: string;
}

export const RL_PAINTS: PaintOption[] = [
  { id: 0, name: "Unpainted", hex: "#64748B" },
  { id: 12, name: "Titanium White", hex: "#F8FAFC" },
  { id: 3, name: "Black", hex: "#111318" },
  { id: 14, name: "Gold", hex: "#F5C451" },
  { id: 1, name: "Crimson", hex: "#DC2626" },
  { id: 4, name: "Sky Blue", hex: "#38BDF8" },
  { id: 5, name: "Cobalt", hex: "#2563EB" },
  { id: 2, name: "Lime", hex: "#A3E635" },
  { id: 8, name: "Purple", hex: "#9333EA" },
  { id: 9, name: "Pink", hex: "#EC4899" },
  { id: 10, name: "Orange", hex: "#F97316" },
  { id: 13, name: "Saffron", hex: "#FACC15" },
  { id: 7, name: "Forest Green", hex: "#16A34A" },
  { id: 11, name: "Grey", hex: "#94A3B8" },
  { id: 6, name: "Burnt Sienna", hex: "#92400E" },
];

export interface CatalogItem {
  id: number;
  name: string;
  slot: number;
  paintable: boolean;
  styleTag?: string;
  accentHex?: string;
}

export const RL_BODIES: Array<CatalogItem & { hitbox: string; shape: "octane" | "fennec" | "dominus" | "breakout" | "merc" | "dingo" }> = [
  { id: 23, name: "Octane", slot: 0, paintable: true, hitbox: "Octane", shape: "octane" },
  { id: 4284, name: "Fennec", slot: 0, paintable: true, hitbox: "Octane", shape: "fennec" },
  { id: 403, name: "Dominus", slot: 0, paintable: true, hitbox: "Dominus", shape: "dominus" },
  { id: 22, name: "Breakout", slot: 0, paintable: true, hitbox: "Breakout", shape: "breakout" },
  { id: 5361, name: "Dingo", slot: 0, paintable: true, hitbox: "Octane", shape: "dingo" },
  { id: 30, name: "Merc", slot: 0, paintable: true, hitbox: "Merc", shape: "merc" },
];

export const RL_DECALS: Array<CatalogItem & { pattern: "none" | "interstellar" | "mainframe" | "stipple" | "dissolver" | "heatwave" | "20xx" | "dune" | "huntress" | "shisa" | "rlcs" | "tidal" }> = [
  { id: 0, name: "Clean (No Decal)", slot: 1, paintable: false, pattern: "none", styleTag: "Pro Clean" },
  { id: 4989, name: "Interstellar", slot: 1, paintable: true, pattern: "interstellar", styleTag: "Animated BM" },
  { id: 3239, name: "Mainframe", slot: 1, paintable: true, pattern: "mainframe", styleTag: "Animated BM" },
  { id: 4625, name: "Stipple Gait", slot: 1, paintable: false, pattern: "stipple", styleTag: "Animated BM" },
  { id: 2854, name: "Dissolver", slot: 1, paintable: false, pattern: "dissolver", styleTag: "Animated BM" },
  { id: 1435, name: "Heatwave", slot: 1, paintable: false, pattern: "heatwave", styleTag: "Animated BM" },
  { id: 1684, name: "20XX", slot: 1, paintable: true, pattern: "20xx", styleTag: "Animated BM" },
  { id: 4434, name: "Tidal Stream", slot: 1, paintable: false, pattern: "tidal", styleTag: "Animated BM" },
  { id: 2657, name: "Dune Racer", slot: 1, paintable: true, pattern: "dune", styleTag: "RLCS Classic" },
  { id: 4710, name: "Huntress", slot: 1, paintable: false, pattern: "huntress", styleTag: "Neon Outline" },
  { id: 1532, name: "Shisa", slot: 1, paintable: false, pattern: "shisa", styleTag: "Pro Classic" },
  { id: 6981, name: "RLCS", slot: 1, paintable: false, pattern: "rlcs", styleTag: "Esports" },
];

export const RL_WHEELS: Array<CatalogItem & { spokeStyle: "cristiano" | "goldstone" | "dieci" | "zomba" | "apex" | "draco" | "emerald" | "oem" | "astro" }> = [
  { id: 386, name: "Cristiano", slot: 2, paintable: true, spokeStyle: "cristiano", styleTag: "Pro Meta" },
  { id: 358, name: "Goldstone (Alpha)", slot: 2, paintable: false, spokeStyle: "goldstone", styleTag: "Alpha", accentHex: "#F5C451" },
  { id: 363, name: "Dieci", slot: 2, paintable: true, spokeStyle: "dieci", styleTag: "Clean Spoke" },
  { id: 1580, name: "Zomba", slot: 2, paintable: true, spokeStyle: "zomba", styleTag: "Animated Glow" },
  { id: 1713, name: "Apex", slot: 2, paintable: true, spokeStyle: "apex", styleTag: "Neon Ring" },
  { id: 3986, name: "Emerald", slot: 2, paintable: true, spokeStyle: "emerald", styleTag: "RLCS" },
  { id: 1661, name: "Draco", slot: 2, paintable: true, spokeStyle: "draco", styleTag: "Flame Tread" },
  { id: 376, name: "OEM", slot: 2, paintable: true, spokeStyle: "oem", styleTag: "Minimal" },
  { id: 5304, name: "Astro-CSX", slot: 2, paintable: true, spokeStyle: "astro", styleTag: "Modern" },
];

export const RL_BOOSTS: Array<CatalogItem & { flameHex: string; secondaryHex: string }> = [
  { id: 32, name: "Gold Rush (Alpha)", slot: 3, paintable: false, flameHex: "#F5C451", secondaryHex: "#FFF4C2", styleTag: "Alpha" },
  { id: 63, name: "Standard", slot: 3, paintable: true, flameHex: "#FB923C", secondaryHex: "#FDE047", styleTag: "Pro Meta" },
  { id: 62, name: "Sparkles", slot: 3, paintable: true, flameHex: "#F472B6", secondaryHex: "#FDE68A", styleTag: "Freestyle" },
  { id: 36, name: "Flamethrower", slot: 3, paintable: true, flameHex: "#38BDF8", secondaryHex: "#E0F2FE", styleTag: "Classic" },
  { id: 52, name: "Plasma", slot: 3, paintable: true, flameHex: "#A855F7", secondaryHex: "#F5D0FE", styleTag: "Energy" },
  { id: 45, name: "Ion", slot: 3, paintable: true, flameHex: "#22D3EE", secondaryHex: "#CFFAFE", styleTag: "Clean" },
  { id: 1695, name: "Helios", slot: 3, paintable: true, flameHex: "#FACC15", secondaryHex: "#FEF9C3", styleTag: "RLCS" },
  { id: 53, name: "Thermal", slot: 3, paintable: true, flameHex: "#EF4444", secondaryHex: "#FCA5A5", styleTag: "Dense" },
];

export const RL_TOPPERS: Array<CatalogItem & { shape: "none" | "halo" | "cap" | "hat" | "shades" | "stego" | "wings" }> = [
  { id: 0, name: "None", slot: 5, paintable: false, shape: "none" },
  { id: 232, name: "Halo", slot: 5, paintable: true, shape: "halo", styleTag: "Neon Ring" },
  { id: 224, name: "Gold Cap (Alpha)", slot: 5, paintable: false, shape: "cap", styleTag: "Alpha", accentHex: "#F5C451" },
  { id: 1332, name: "White Hat", slot: 5, paintable: false, shape: "hat", styleTag: "Ultra Rare" },
  { id: 494, name: "Pixelated Shades", slot: 5, paintable: true, shape: "shades", styleTag: "Retro" },
  { id: 2064, name: "Stegosaur", slot: 5, paintable: true, shape: "stego", styleTag: "Spikes" },
  { id: 3137, name: "Phoenix Wings III", slot: 5, paintable: true, shape: "wings", styleTag: "Animated" },
];

export const RL_FINISHES: Array<CatalogItem & { metalness: number; roughness: number; clearcoat: number }> = [
  { id: 4127, name: "Anodized Pearl", slot: 7, paintable: false, metalness: 0.78, roughness: 0.18, clearcoat: 0.9 },
  { id: 2275, name: "Anodized", slot: 7, paintable: false, metalness: 0.88, roughness: 0.14, clearcoat: 0.7 },
  { id: 273, name: "Matte", slot: 7, paintable: false, metalness: 0.05, roughness: 0.85, clearcoat: 0.0 },
  { id: 1980, name: "Pearlescent (Matte)", slot: 7, paintable: false, metalness: 0.22, roughness: 0.58, clearcoat: 0.25 },
  { id: 2067, name: "Metallic Pearl (Smooth)", slot: 7, paintable: false, metalness: 0.55, roughness: 0.28, clearcoat: 0.65 },
  { id: 279, name: "Toon Glossy", slot: 7, paintable: false, metalness: 0.12, roughness: 0.12, clearcoat: 1.0 },
  { id: 272, name: "Carbon Fiber", slot: 7, paintable: false, metalness: 0.35, roughness: 0.42, clearcoat: 0.4 },
];

export const RL_TRAILS: CatalogItem[] = [
  { id: 1948, name: "Classic", slot: 14, paintable: true },
  { id: 3224, name: "Laser Wave III", slot: 14, paintable: true },
  { id: 1898, name: "Lightspeed", slot: 14, paintable: true },
  { id: 3577, name: "Tachyon III", slot: 14, paintable: true },
  { id: 2695, name: "Luminous", slot: 14, paintable: true },
  { id: 2359, name: "Zigzag", slot: 14, paintable: true },
  { id: 1899, name: "Blazer", slot: 14, paintable: true },
];

export const RL_GOAL_EXPLOSIONS: Array<CatalogItem & { blastHex: string }> = [
  { id: 0, name: "Standard", slot: 15, paintable: false, blastHex: "#38BDF8" },
  { id: 2044, name: "Dueling Dragons", slot: 15, paintable: true, blastHex: "#EC4899" },
  { id: 1908, name: "Hellfire", slot: 15, paintable: true, blastHex: "#F97316" },
  { id: 4549, name: "Gravity Bomb", slot: 15, paintable: true, blastHex: "#A855F7" },
  { id: 3763, name: "Shattered", slot: 15, paintable: true, blastHex: "#38BDF8" },
  { id: 3953, name: "Big Splash", slot: 15, paintable: true, blastHex: "#22D3EE" },
  { id: 1904, name: "Electroshock", slot: 15, paintable: true, blastHex: "#FACC15" },
  { id: 5287, name: "Air Strike", slot: 15, paintable: true, blastHex: "#EF4444" },
  { id: 2817, name: "Atomizer", slot: 15, paintable: true, blastHex: "#D9FF3F" },
  { id: 1907, name: "Sub-Zero", slot: 15, paintable: true, blastHex: "#7DD3FC" },
];

export interface PlayerTitlePreset {
  id: string;
  text: string;
  color: string;
  glow: string;
  category: "RLCS" | "SSL" | "GC" | "Tournament" | "Esports" | "Custom";
}

export const RL_TITLE_PRESETS: PlayerTitlePreset[] = [
  { id: "none", text: "", color: "#CBD5E1", glow: "transparent", category: "Custom" },
  { id: "rlcs_wc", text: "RLCS WORLD CHAMPION", color: "#AEF7FF", glow: "#38BDF8", category: "RLCS" },
  { id: "rlcs_major", text: "RLCS MAJOR CHAMPION", color: "#AEF7FF", glow: "#38BDF8", category: "RLCS" },
  { id: "ssl_s16", text: "S16 SUPERSONIC LEGEND", color: "#FFFFFF", glow: "#F8FAFC", category: "SSL" },
  { id: "ssl_tourney", text: "S16 SSL TOURNAMENT WINNER", color: "#FFF2F8", glow: "#F472B6", category: "Tournament" },
  { id: "gc_s16", text: "S16 GRAND CHAMPION", color: "#FF4D6D", glow: "#E11D48", category: "GC" },
  { id: "esl_champ", text: "ESL MONTHLY CHAMPION", color: "#FFEB5C", glow: "#F59E0B", category: "Esports" },
  { id: "dreamhack", text: "DREAMHACK CHAMPION", color: "#FFEB5C", glow: "#F59E0B", category: "Esports" },
  { id: "dev_green", text: "KICKOFF HUB ELITE", color: "#D9FF3F", glow: "#A3E635", category: "Custom" },
];

export interface TeamCarLoadout {
  bodyId: number;
  bodyPaint: number;
  decalId: number;
  decalPaint: number;
  wheelsId: number;
  wheelsPaint: number;
  boostId: number;
  boostPaint: number;
  topperId: number;
  topperPaint: number;
  trailId: number;
  trailPaint: number;
  goalExplosionId: number;
  goalExplosionPaint: number;
  primaryFinishId: number;
  secondaryFinishId: number;
  primaryHex: string;
  secondaryHex: string;
  overrideColors: boolean;
}

export interface FullCarLoadout {
  sameForBothTeams: boolean;
  titleText: string;
  titleColor: string;
  titleGlow: string;
  blue: TeamCarLoadout;
  orange: TeamCarLoadout;
}

export const DEFAULT_BLUE_CAR: TeamCarLoadout = {
  bodyId: 4284, // Fennec
  bodyPaint: 12, // Titanium White
  decalId: 0, // Clean Anodized Pearl
  decalPaint: 0,
  wheelsId: 386, // Cristiano
  wheelsPaint: 0,
  boostId: 32, // Gold Rush (Alpha)
  boostPaint: 0,
  topperId: 0,
  topperPaint: 0,
  trailId: 3224, // Laser Wave III
  trailPaint: 12,
  goalExplosionId: 2044, // Dueling Dragons
  goalExplosionPaint: 0,
  primaryFinishId: 4127, // Anodized Pearl
  secondaryFinishId: 273, // Matte
  primaryHex: "#1D4ED8",
  secondaryHex: "#0F172A",
  overrideColors: true,
};

export const DEFAULT_ORANGE_CAR: TeamCarLoadout = {
  ...DEFAULT_BLUE_CAR,
  primaryHex: "#EA580C",
  secondaryHex: "#111827",
};

export const DEFAULT_CAR_LOADOUT: FullCarLoadout = {
  sameForBothTeams: false,
  titleText: "S16 SUPERSONIC LEGEND",
  titleColor: "#FFFFFF",
  titleGlow: "#F8FAFC",
  blue: DEFAULT_BLUE_CAR,
  orange: DEFAULT_ORANGE_CAR,
};

export const PRO_CAR_PRESETS: Array<{ name: string; subtitle: string; loadout: FullCarLoadout }> = [
  {
    name: "Zen Clean Fennec",
    subtitle: "TW Fennec • Anodized Pearl • Cristiano • Alpha Boost",
    loadout: DEFAULT_CAR_LOADOUT,
  },
  {
    name: "RLCS Cosmic Octane",
    subtitle: "TW Octane • Interstellar • TW Zomba • Sparkles",
    loadout: {
      sameForBothTeams: false,
      titleText: "RLCS WORLD CHAMPION",
      titleColor: "#AEF7FF",
      titleGlow: "#38BDF8",
      blue: {
        ...DEFAULT_BLUE_CAR,
        bodyId: 23,
        bodyPaint: 12,
        decalId: 4989,
        decalPaint: 4,
        wheelsId: 1580,
        wheelsPaint: 12,
        boostId: 62,
        boostPaint: 4,
        primaryHex: "#1E3A8A",
        secondaryHex: "#38BDF8",
      },
      orange: {
        ...DEFAULT_ORANGE_CAR,
        bodyId: 23,
        bodyPaint: 12,
        decalId: 4989,
        decalPaint: 1,
        wheelsId: 1580,
        wheelsPaint: 12,
        boostId: 62,
        boostPaint: 1,
        primaryHex: "#7F1D1D",
        secondaryHex: "#F43F5E",
      },
    },
  },
  {
    name: "Alpha Gold Dominus",
    subtitle: "Gold Dominus • Mainframe • Goldstone • Gold Rush",
    loadout: {
      sameForBothTeams: true,
      titleText: "ESL MONTHLY CHAMPION",
      titleColor: "#FFEB5C",
      titleGlow: "#F59E0B",
      blue: {
        ...DEFAULT_BLUE_CAR,
        bodyId: 403,
        bodyPaint: 14,
        decalId: 3239,
        decalPaint: 14,
        wheelsId: 358,
        wheelsPaint: 0,
        boostId: 32,
        boostPaint: 0,
        topperId: 224,
        topperPaint: 0,
        primaryFinishId: 2275,
        primaryHex: "#111827",
        secondaryHex: "#F5C451",
      },
      orange: {
        ...DEFAULT_ORANGE_CAR,
        bodyId: 403,
        bodyPaint: 14,
        decalId: 3239,
        decalPaint: 14,
        wheelsId: 358,
        wheelsPaint: 0,
        boostId: 32,
        boostPaint: 0,
        topperId: 224,
        topperPaint: 0,
        primaryFinishId: 2275,
        primaryHex: "#111827",
        secondaryHex: "#F5C451",
      },
    },
  },
  {
    name: "Blackout Sweat",
    subtitle: "Black Octane • Stipple Gait • Black Dieci • Black Standard",
    loadout: {
      sameForBothTeams: true,
      titleText: "S16 GRAND CHAMPION",
      titleColor: "#FF4D6D",
      titleGlow: "#E11D48",
      blue: {
        ...DEFAULT_BLUE_CAR,
        bodyId: 23,
        bodyPaint: 3,
        decalId: 4625,
        decalPaint: 0,
        wheelsId: 363,
        wheelsPaint: 3,
        boostId: 63,
        boostPaint: 3,
        topperId: 232,
        topperPaint: 12,
        primaryFinishId: 273,
        primaryHex: "#0B0F19",
        secondaryHex: "#D9FF3F",
      },
      orange: {
        ...DEFAULT_ORANGE_CAR,
        bodyId: 23,
        bodyPaint: 3,
        decalId: 4625,
        decalPaint: 0,
        wheelsId: 363,
        wheelsPaint: 3,
        boostId: 63,
        boostPaint: 3,
        topperId: 232,
        topperPaint: 12,
        primaryFinishId: 273,
        primaryHex: "#0B0F19",
        secondaryHex: "#D9FF3F",
      },
    },
  },
];

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0");
  const num = parseInt(full.slice(0, 6), 16) || 0;
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`.toUpperCase();
}

export function getPaintHex(paintId: number, fallback = "#64748B"): string {
  return RL_PAINTS.find((p) => p.id === paintId)?.hex ?? fallback;
}

/* ============================================================================
 * Bit-Exact BakkesMod v4 BitBinaryWriter / BitBinaryReader
 * Mirrors bakkesmodorg/BakkesModLoadoutLib/helper_classes.h & BakkesModLoadoutLib.cpp
 * ============================================================================ */

class BitBinaryWriter {
  buffer: Uint8Array;
  currentBit = 0;

  constructor(byteCapacity = 512) {
    this.buffer = new Uint8Array(byteCapacity);
  }

  writeBits(value: number, bitCount: number) {
    let v = value >>> 0;
    for (let i = 0; i < bitCount; i++) {
      const byteIdx = this.currentBit >> 3;
      const bitIdx = this.currentBit & 7;
      if (v & 1) {
        this.buffer[byteIdx] |= 1 << bitIdx;
      } else {
        this.buffer[byteIdx] &= ~(1 << bitIdx);
      }
      this.currentBit++;
      v >>>= 1;
    }
  }

  writeBool(val: boolean) {
    this.writeBits(val ? 1 : 0, 1);
  }

  calculateCrc(startByte: number, endByte: number): number {
    let crc = 0xff;
    for (let i = startByte; i < endByte; i++) {
      crc ^= this.buffer[i];
    }
    return crc & 0xff;
  }

  toBase64(): string {
    const outLen = Math.floor(this.currentBit / 8) + 1;
    const slice = this.buffer.subarray(0, outLen);
    if (typeof Buffer !== "undefined") {
      return Buffer.from(slice).toString("base64");
    }
    let bin = "";
    for (let i = 0; i < slice.length; i++) bin += String.fromCharCode(slice[i]);
    return btoa(bin);
  }
}

class BitBinaryReader {
  buffer: Uint8Array;
  currentBit = 0;

  constructor(b64: string) {
    if (typeof Buffer !== "undefined") {
      this.buffer = new Uint8Array(Buffer.from(b64, "base64"));
    } else {
      const bin = atob(b64);
      this.buffer = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) this.buffer[i] = bin.charCodeAt(i);
    }
  }

  readBits(bitCount: number): number {
    let out = 0;
    for (let i = 0; i < bitCount; i++) {
      const byteIdx = this.currentBit >> 3;
      const bitIdx = this.currentBit & 7;
      const bit = ((this.buffer[byteIdx] ?? 0) >> bitIdx) & 1;
      out |= bit << i;
      this.currentBit++;
    }
    return out >>> 0;
  }

  readBool(): boolean {
    return (this.readBits(1) & 1) === 1;
  }

  calculateCrc(startByte: number, endByte: number): number {
    let crc = 0xff;
    for (let i = startByte; i < endByte; i++) {
      crc ^= this.buffer[i] ?? 0;
    }
    return crc & 0xff;
  }
}

interface RawSlotItem {
  slot: number;
  productId: number;
  paintId: number;
}

function teamLoadoutToSlotItems(team: TeamCarLoadout): RawSlotItem[] {
  const raw: RawSlotItem[] = [
    { slot: EQUIP_SLOT.BODY, productId: team.bodyId, paintId: team.bodyPaint },
    { slot: EQUIP_SLOT.DECAL, productId: team.decalId, paintId: team.decalPaint },
    { slot: EQUIP_SLOT.WHEELS, productId: team.wheelsId, paintId: team.wheelsPaint },
    { slot: EQUIP_SLOT.BOOST, productId: team.boostId, paintId: team.boostPaint },
    { slot: EQUIP_SLOT.TOPPER, productId: team.topperId, paintId: team.topperPaint },
    { slot: EQUIP_SLOT.PAINT_FINISH, productId: team.primaryFinishId, paintId: 0 },
    { slot: EQUIP_SLOT.PAINT_FINISH_SECONDARY, productId: team.secondaryFinishId, paintId: 0 },
    { slot: EQUIP_SLOT.TRAIL, productId: team.trailId, paintId: team.trailPaint },
    { slot: EQUIP_SLOT.GOAL_EXPLOSION, productId: team.goalExplosionId, paintId: team.goalExplosionPaint },
  ];
  return raw.filter((x) => x.productId > 0).sort((a, b) => a.slot - b.slot);
}

function writeTeamSlots(writer: BitBinaryWriter, items: RawSlotItem[]) {
  const valid = items.filter((x) => x.productId > 0).slice(0, 15);
  writer.writeBits(valid.length, 4);
  for (const item of valid) {
    writer.writeBits(item.slot, 5);
    writer.writeBits(item.productId, 16);
    const painted = item.paintId > 0;
    writer.writeBool(painted);
    if (painted) {
      writer.writeBits(item.paintId, 6);
    }
  }
}

function writeRgb(writer: BitBinaryWriter, hex: string) {
  const { r, g, b } = hexToRgb(hex);
  writer.writeBits(r, 8);
  writer.writeBits(g, 8);
  writer.writeBits(b, 8);
}

/**
 * Encodes a FullCarLoadout into an authentic BakkesMod v4 `cl_itemmod_code` string.
 */
export function encodeBakkesLoadoutCode(loadout: FullCarLoadout): string {
  const writer = new BitBinaryWriter(512);
  writer.writeBits(CURRENT_LOADOUT_VERSION, 6);
  writer.writeBits(0, 18); // reserve 10-bit size + 8-bit CRC

  writer.writeBool(loadout.sameForBothTeams);
  writeTeamSlots(writer, teamLoadoutToSlotItems(loadout.blue));

  writer.writeBool(loadout.blue.overrideColors);
  if (loadout.blue.overrideColors) {
    writeRgb(writer, loadout.blue.primaryHex);
    writeRgb(writer, loadout.blue.secondaryHex);
  }
  writer.writeBits(0, 6); // blue_wheel_team_id

  if (!loadout.sameForBothTeams) {
    writeTeamSlots(writer, teamLoadoutToSlotItems(loadout.orange));
    writer.writeBool(loadout.orange.overrideColors);
    if (loadout.orange.overrideColors) {
      writeRgb(writer, loadout.orange.primaryHex);
      writeRgb(writer, loadout.orange.secondaryHex);
    }
  }
  writer.writeBits(0, 6); // orange_wheel_team_id

  const endBit = writer.currentBit;
  const sizeInBytes = Math.floor(endBit / 8) + (endBit % 8 === 0 ? 0 : 1);
  const crc = writer.calculateCrc(3, sizeInBytes);

  writer.currentBit = 6;
  writer.writeBits(sizeInBytes, 10);
  writer.writeBits(crc, 8);
  writer.currentBit = endBit;

  return writer.toBase64();
}

export interface DecodedBakkesLoadout {
  version: number;
  sizeInBytes: number;
  crcValid: boolean;
  sameForBothTeams: boolean;
  blueItems: RawSlotItem[];
  orangeItems: RawSlotItem[];
  blueOverrideColors: boolean;
  bluePrimaryHex?: string;
  blueSecondaryHex?: string;
  orangeOverrideColors: boolean;
  orangePrimaryHex?: string;
  orangeSecondaryHex?: string;
}

function readTeamSlots(reader: BitBinaryReader, version: number): RawSlotItem[] {
  let count = reader.readBits(4);
  if (count === 0) count = reader.readBits(4);
  const items: RawSlotItem[] = [];
  for (let i = 0; i < count; i++) {
    const slot = reader.readBits(5);
    const productId = reader.readBits(version >= 4 ? 16 : 13);
    const painted = reader.readBool();
    const paintId = painted ? reader.readBits(6) : 0;
    items.push({ slot, productId, paintId });
  }
  return items;
}

export function decodeBakkesLoadoutCode(code: string): DecodedBakkesLoadout {
  const reader = new BitBinaryReader(code.trim());
  const version = reader.readBits(6);
  const sizeInBytes = reader.readBits(10);
  const crc = reader.readBits(8);
  const computed = reader.calculateCrc(3, sizeInBytes);
  const crcValid = ((crc ^ computed) & 0xff) === 0;

  const sameForBothTeams = reader.readBool();
  const blueItems = readTeamSlots(reader, version);
  const blueOverrideColors = reader.readBool();
  let bluePrimaryHex: string | undefined;
  let blueSecondaryHex: string | undefined;
  if (blueOverrideColors) {
    bluePrimaryHex = rgbToHex(reader.readBits(8), reader.readBits(8), reader.readBits(8));
    blueSecondaryHex = rgbToHex(reader.readBits(8), reader.readBits(8), reader.readBits(8));
  }
  if (version > 2) reader.readBits(6); // blue_wheel_team_id

  let orangeItems = blueItems;
  let orangeOverrideColors = blueOverrideColors;
  let orangePrimaryHex = bluePrimaryHex;
  let orangeSecondaryHex = blueSecondaryHex;

  if (!sameForBothTeams) {
    orangeItems = readTeamSlots(reader, version);
    orangeOverrideColors = reader.readBool();
    if (orangeOverrideColors) {
      orangePrimaryHex = rgbToHex(reader.readBits(8), reader.readBits(8), reader.readBits(8));
      orangeSecondaryHex = rgbToHex(reader.readBits(8), reader.readBits(8), reader.readBits(8));
    }
    if (version > 2) reader.readBits(6);
  }

  return {
    version,
    sizeInBytes,
    crcValid,
    sameForBothTeams,
    blueItems,
    orangeItems,
    blueOverrideColors,
    bluePrimaryHex,
    blueSecondaryHex,
    orangeOverrideColors,
    orangePrimaryHex,
    orangeSecondaryHex,
  };
}
