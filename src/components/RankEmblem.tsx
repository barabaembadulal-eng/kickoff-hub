import type { RankInfo } from "../lib/mmrEngine";

interface RankEmblemProps {
  rank: RankInfo;
  size?: "sm" | "md" | "lg";
}

/**
 * Crisp geometric Rocket League-inspired rank shield emblem (pure inline SVG, zero blurry bitmaps).
 */
export function RankEmblem({ rank, size = "md" }: RankEmblemProps) {
  const px = size === "sm" ? 28 : size === "lg" ? 56 : 40;
  const isSsl = rank.family === "Supersonic Legend";
  const isGc = rank.family === "Grand Champion";
  const isChamp = rank.family === "Champion";
  const isDiamond = rank.family === "Diamond";

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      fill="none"
      className="shrink-0"
      aria-label={`${rank.tierName} Division ${rank.divisionRoman}`}
    >
      {/* Outer hexagonal/shield frame */}
      <polygon
        points="32,4 56,16 52,44 32,60 12,44 8,16"
        fill="#0E121B"
        stroke={rank.colorHex}
        strokeWidth="3"
      />
      {/* Inner faceted emblem */}
      <polygon
        points="32,11 49,20 46,41 32,53 18,41 15,20"
        fill={rank.colorHex}
        fillOpacity={isSsl ? "0.22" : "0.18"}
        stroke={rank.accentHex}
        strokeWidth="1.5"
        strokeOpacity="0.7"
      />
      {/* Tier chevrons / star motif */}
      {isSsl ? (
        <polygon
          points="32,16 36,27 48,27 38,34 42,46 32,39 22,46 26,34 16,27 28,27"
          fill="#FFFFFF"
          stroke="#D9FF3F"
          strokeWidth="1.5"
        />
      ) : isGc ? (
        <>
          <path d="M18 35 L32 20 L46 35 L39 35 L32 27 L25 35 Z" fill={rank.colorHex} />
          <path d="M22 43 L32 32 L42 43 L36 43 L32 38 L28 43 Z" fill={rank.accentHex} />
        </>
      ) : isChamp ? (
        <>
          <path d="M20 38 L32 22 L44 38" stroke={rank.accentHex} strokeWidth="3.5" strokeLinecap="square" />
          <circle cx="32" cy="38" r="4" fill={rank.colorHex} />
        </>
      ) : isDiamond ? (
        <polygon points="32,17 45,32 32,47 19,32" fill={rank.colorHex} stroke={rank.accentHex} strokeWidth="1.5" />
      ) : (
        <text
          x="32"
          y="38"
          textAnchor="middle"
          fill={rank.accentHex}
          fontSize="16"
          fontWeight="800"
          fontFamily="sans-serif"
        >
          {rank.shortName}
        </text>
      )}
    </svg>
  );
}
