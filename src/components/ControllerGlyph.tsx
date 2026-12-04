import {
  getControllerActionLabel,
  type ControllerAction,
  type ControllerFamily,
} from "../lib/controllerProfile";

interface ControllerGlyphProps {
  family: ControllerFamily;
  action: ControllerAction;
  size?: "xs" | "sm" | "md";
  className?: string;
}

/**
 * Crisp authentic PlayStation, Xbox, Nintendo Switch, and Generic controller button icons.
 */
export function ControllerGlyph({
  family,
  action,
  size = "sm",
  className = "",
}: ControllerGlyphProps) {
  const isFace = action === "confirm" || action === "back" || action === "alt" || action === "squad";
  const box = size === "xs" ? "w-4 h-4 text-[9px]" : size === "md" ? "w-6 h-6 text-[11px]" : "w-5 h-5 text-[10px]";

  // PlayStation Face Buttons (Authentic Sony Geometry & Colors)
  if (family === "playstation" && isFace) {
    const svgPx = size === "xs" ? 10 : size === "md" ? 13 : 11;
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full bg-[#161B26] border border-white/25 shadow-xs shrink-0 ${box} ${className}`}
        aria-hidden="true"
      >
        {action === "confirm" && (
          <svg width={svgPx} height={svgPx} viewBox="0 0 16 16" fill="none">
            <path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5" stroke="#60A5FA" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        )}
        {action === "back" && (
          <svg width={svgPx} height={svgPx} viewBox="0 0 16 16" fill="none">
            <circle cx="8" cy="8" r="5" stroke="#FB7185" strokeWidth="2.2" />
          </svg>
        )}
        {action === "alt" && (
          <svg width={svgPx} height={svgPx} viewBox="0 0 16 16" fill="none">
            <rect x="3.5" y="3.5" width="9" height="9" rx="1" stroke="#F472B6" strokeWidth="2.2" />
          </svg>
        )}
        {action === "squad" && (
          <svg width={svgPx} height={svgPx} viewBox="0 0 16 16" fill="none">
            <path d="M8 3L13 12.2H3L8 3Z" stroke="#34D399" strokeWidth="2.1" strokeLinejoin="round" />
          </svg>
        )}
      </span>
    );
  }

  // Xbox / Generic Face Buttons (Authentic ABXY Color Ring)
  if ((family === "xbox" || family === "generic") && isFace) {
    const styles: Record<string, string> = {
      confirm: "bg-emerald-500/20 border-emerald-400/70 text-emerald-300",
      back: "bg-rose-500/20 border-rose-400/70 text-rose-300",
      alt: "bg-sky-500/20 border-sky-400/70 text-sky-300",
      squad: "bg-amber-500/20 border-amber-400/70 text-amber-300",
    };
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full border font-fc font-bold leading-none shrink-0 ${box} ${styles[action]} ${className}`}
        aria-hidden="true"
      >
        {getControllerActionLabel(family, action)}
      </span>
    );
  }

  // Nintendo Switch Face Buttons (Clean Monochrome White-on-Charcoal Ring with A highlighted)
  if (family === "switch" && isFace) {
    const hi = action === "confirm" ? "border-[#D9FF3F]/75 text-[#D9FF3F] bg-[#D9FF3F]/15" : "border-white/35 text-white bg-[#171C28]";
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full border font-fc font-bold leading-none shrink-0 ${box} ${hi} ${className}`}
        aria-hidden="true"
      >
        {getControllerActionLabel(family, action)}
      </span>
    );
  }

  // Shoulder / Trigger / Menu / Stick Pill Glyphs
  const label = getControllerActionLabel(family, action);
  const pillSize = size === "xs" ? "h-4 px-1.5 text-[9px]" : size === "md" ? "h-6 px-2 text-[10px]" : "h-5 px-1.5 text-[9px]";
  const isBumper = action === "prev_tab" || action === "next_tab" || action === "prev_sub" || action === "next_sub";
  return (
    <span
      className={`inline-flex items-center justify-center ${
        isBumper ? "rounded-t-md rounded-b-sm" : "rounded"
      } bg-[#181D2B] border border-white/22 text-[#E2E8F0] font-fc tracking-wider leading-none shrink-0 ${pillSize} ${className}`}
      aria-hidden="true"
    >
      {label}
    </span>
  );
}
