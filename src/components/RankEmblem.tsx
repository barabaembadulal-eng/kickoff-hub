import { useState } from "react";
import type { RankInfo } from "../lib/mmrEngine";

interface RankEmblemProps {
  rank: RankInfo;
  size?: "sm" | "md" | "lg";
  unranked?: boolean;
}

function getCrestAssetPath(rank: RankInfo, unranked?: boolean): string {
  if (unranked) return "/assets/v3/icons/rank-unranked.png";
  const f = (rank.family || "").toLowerCase();
  if (f.includes("supersonic")) return "/assets/v3/icons/rank-ssl.png";
  if (f.includes("grand")) return "/assets/v3/icons/rank-gc.png";
  if (f.includes("champ")) return "/assets/v3/icons/rank-champion.png";
  if (f.includes("diamond")) return "/assets/v3/icons/rank-diamond.png";
  if (f.includes("plat")) return "/assets/v3/icons/rank-platinum.png";
  if (f.includes("gold")) return "/assets/v3/icons/rank-gold.png";
  if (f.includes("silver")) return "/assets/v3/icons/rank-silver.png";
  if (f.includes("bronze")) return "/assets/v3/icons/rank-bronze.png";
  return "/assets/v3/icons/rank-unranked.png";
}

/**
 * Custom original v3.0 geometric rank crest emblem (sliced from Asset Sheet A)
 * with clean inline SVG fallback. Zero copyrighted Rocket League assets.
 */
export function RankEmblem({ rank, size = "md", unranked = false }: RankEmblemProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const px = size === "sm" ? 26 : size === "lg" ? 56 : 40;
  const src = getCrestAssetPath(rank, unranked);

  if (!imgFailed) {
    return (
      <img
        src={src}
        alt={unranked ? "Unranked" : `${rank.tierName} Division ${rank.divisionRoman}`}
        width={px}
        height={px}
        onError={() => setImgFailed(true)}
        className="shrink-0 object-contain rounded-md select-none"
        style={{
          width: px,
          height: px,
          filter: "drop-shadow(0 2px 8px rgba(0, 0, 0, 0.45))",
        }}
        draggable={false}
      />
    );
  }

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      fill="none"
      className="shrink-0"
      aria-label={unranked ? "Unranked" : `${rank.tierName} Division ${rank.divisionRoman}`}
    >
      <polygon
        points="32,4 56,16 52,44 32,60 12,44 8,16"
        fill="#0E121B"
        stroke={unranked ? "#64748B" : rank.colorHex}
        strokeWidth="3"
      />
      <polygon
        points="32,14 47,22 44,40 32,50 20,40 17,22"
        fill={unranked ? "#334155" : rank.colorHex}
        fillOpacity="0.2"
        stroke={unranked ? "#94A3B8" : rank.accentHex}
        strokeWidth="1.5"
      />
    </svg>
  );
}
