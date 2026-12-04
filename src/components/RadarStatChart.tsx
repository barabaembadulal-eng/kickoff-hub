import { motion } from "motion/react";

export interface RadarAxisPoint {
  label: string;
  displayValue: string;
  /** Normalized 0..100 percentile */
  value: number;
}

interface RadarStatChartProps {
  axes: RadarAxisPoint[];
  accentColor?: string;
  subtitle?: string;
  footerTitle?: string;
}

export function RadarStatChart({
  axes,
  accentColor = "#22C55E",
  subtitle = "Scaled against Kickoff Hub active ladder (0–100 percentile)",
  footerTitle = "KICKOFF HUB · SEASON 1 TRACKER",
}: RadarStatChartProps) {
  const size = 380;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 116;
  const rings = [20, 40, 60, 80, 100];
  const n = axes.length;

  const angleFor = (idx: number) => -Math.PI / 2 + (idx * 2 * Math.PI) / n;

  const pointAt = (idx: number, pct: number) => {
    const clamped = Math.max(10, Math.min(100, pct));
    const r = (clamped / 100) * maxR;
    const a = angleFor(idx);
    return {
      x: cx + Math.cos(a) * r,
      y: cy + Math.sin(a) * r,
    };
  };

  const polygonPoints = axes
    .map((ax, i) => {
      const p = pointAt(i, ax.value);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="relative h-full w-full rounded-xl border border-[#222B3B] bg-[radial-gradient(circle_at_50%_42%,rgba(34,197,94,0.14),rgba(11,15,24,0.98)_70%)] p-5 flex flex-col justify-between overflow-hidden">
      {/* Top Broadcast Meta */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8B97AD]">
            PERFORMANCE PROFILE
          </div>
          <div className="text-[11px] text-[#6D7990] mt-0.5">{subtitle}</div>
        </div>
        <div className="px-2 py-1 rounded bg-[#141C2B] border border-[#26324A] font-fc text-[10px] tracking-wider text-white">
          KICKOFF STATS
        </div>
      </div>

      {/* Concentric HLTV-style Spider Radar */}
      <div className="relative flex-1 flex items-center justify-center my-1">
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[356px] h-auto overflow-visible">
          <defs>
            <radialGradient id="khRadarFill" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.48" />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0.16" />
            </radialGradient>
            <filter id="khRadarGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Concentric Circular Rings */}
          {rings.map((pct, i) => (
            <circle
              key={pct}
              cx={cx}
              cy={cy}
              r={(pct / 100) * maxR}
              fill={i % 2 === 0 ? "rgba(15, 22, 34, 0.55)" : "rgba(21, 31, 48, 0.35)"}
              stroke="rgba(148, 163, 184, 0.16)"
              strokeWidth="1"
            />
          ))}

          {/* Radial Axis Spokes */}
          {axes.map((ax, i) => {
            const outer = pointAt(i, 100);
            return (
              <line
                key={ax.label}
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke="rgba(148, 163, 184, 0.14)"
                strokeWidth="1"
              />
            );
          })}

          {/* Animated Glowing Polygon */}
          <motion.polygon
            points={polygonPoints}
            fill="url(#khRadarFill)"
            stroke={accentColor}
            strokeWidth="2.4"
            strokeLinejoin="round"
            filter="url(#khRadarGlow)"
            initial={{ opacity: 0, scale: 0.45 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
            style={{ transformOrigin: `${cx}px ${cy}px` }}
          />

          {/* Vertex Dots */}
          {axes.map((ax, i) => {
            const p = pointAt(i, ax.value);
            return (
              <motion.circle
                key={`dot-${ax.label}`}
                cx={p.x}
                cy={p.y}
                r="3.6"
                fill="#FFFFFF"
                stroke={accentColor}
                strokeWidth="2"
                initial={{ opacity: 0, scale: 0 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.08 + i * 0.03, type: "spring", stiffness: 360, damping: 22 }}
              />
            );
          })}

          {/* Outer Axis Labels & Exact Values */}
          {axes.map((ax, i) => {
            const a = angleFor(i);
            const labelR = maxR + 34;
            const lx = cx + Math.cos(a) * labelR;
            const ly = cy + Math.sin(a) * labelR;
            const cos = Math.cos(a);
            const anchor = cos > 0.25 ? "start" : cos < -0.25 ? "end" : "middle";
            return (
              <g key={`lbl-${ax.label}`} transform={`translate(${lx.toFixed(1)}, ${ly.toFixed(1)})`}>
                <text
                  textAnchor={anchor}
                  y="-4"
                  className="fill-white text-[11px] font-bold"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  {ax.displayValue}
                </text>
                <text
                  textAnchor={anchor}
                  y="10"
                  className="fill-[#8E9BB0] text-[9px] font-semibold uppercase tracking-[0.09em]"
                >
                  {ax.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Bottom Broadcast Banner Footer */}
      <div className="pt-3 border-t border-[#1D2638] flex items-center justify-between gap-2">
        <div className="font-fc text-sm tracking-[0.06em] text-white">{footerTitle}</div>
        <div className="font-mono-num text-[10px] text-[#7F8CA3]">LIVE TELEMETRY</div>
      </div>
    </div>
  );
}
