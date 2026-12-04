import { useState } from "react";
import { motion } from "motion/react";
import {
  Check,
  Copy,
  Flame,
  Palette,
  RotateCcw,
  Sparkles,
  Wand2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { useHubStore } from "../store/hubStore";
import { CarShowroom3D, type CameraPreset } from "../components/CarShowroom3D";
import {
  DEFAULT_CAR_LOADOUT,
  PRO_CAR_PRESETS,
  RL_BODIES,
  RL_BOOSTS,
  RL_DECALS,
  RL_FINISHES,
  RL_GOAL_EXPLOSIONS,
  RL_PAINTS,
  RL_TITLE_PRESETS,
  RL_TOPPERS,
  RL_TRAILS,
  RL_WHEELS,
  type TeamCarLoadout,
} from "../lib/bakkesLoadout";

type GarageCategory =
  | "presets"
  | "title"
  | "body"
  | "decal"
  | "colors"
  | "wheels"
  | "boost"
  | "extras";

const CATEGORIES: Array<{ id: GarageCategory; label: string }> = [
  { id: "presets", label: "Presets" },
  { id: "title", label: "Title" },
  { id: "body", label: "Car" },
  { id: "decal", label: "Decal" },
  { id: "colors", label: "Paint" },
  { id: "wheels", label: "Wheels" },
  { id: "boost", label: "Boost" },
  { id: "extras", label: "Top / GE" },
];

const BLUE_PRIMARY_SWATCHES = [
  "#0B0F19", "#1E3A8A", "#1D4ED8", "#0284C7", "#0891B2", "#0D9488", "#059669", "#4F46E5", "#6D28D9", "#7E22CE",
];
const ORANGE_PRIMARY_SWATCHES = [
  "#0B0F19", "#7F1D1D", "#DC2626", "#EA580C", "#D97706", "#CA8A04", "#BE123C", "#DB2777", "#9333EA", "#F5C451",
];
const ACCENT_SWATCHES = [
  "#FFFFFF", "#0B0F19", "#D9FF3F", "#38BDF8", "#F5C451", "#F43F5E", "#A855F7", "#FB923C", "#10B981", "#F472B6",
];

function PaintRow({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (paintId: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="pt-2">
      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400 mb-2">
        <span>ITEM PAINT</span>
        <span className="text-slate-200">{RL_PAINTS.find((p) => p.id === value)?.name || "Unpainted"}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {RL_PAINTS.map((p) => {
          const active = value === p.id;
          return (
            <button
              key={p.id}
              type="button"
              disabled={disabled}
              onClick={() => onChange(p.id)}
              title={p.name}
              className={`w-6 h-6 rounded-full border-2 transition-transform press-scale disabled:opacity-30 ${
                active ? "border-[#D9FF3F] scale-110 shadow-[0_0_10px_rgba(217,255,63,0.6)]" : "border-white/15 hover:scale-105"
              }`}
              style={{
                background:
                  p.id === 0
                    ? "linear-gradient(135deg, #334155 45%, #0F172A 55%)"
                    : p.hex,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

export function GarageView() {
  const {
    carLoadout,
    setCarLoadout,
    applyCarLoadout,
    applyingLoadout,
    lastBakkesCode,
    displayName,
    lowPowerMode,
  } = useHubStore();

  const [teamView, setTeamView] = useState<"blue" | "orange">("blue");
  const [category, setCategory] = useState<GarageCategory>("body");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("hero");
  const [boosting, setBoosting] = useState(false);
  const [goalBlastTrigger, setGoalBlastTrigger] = useState(0);
  const [copied, setCopied] = useState(false);

  const activeCar: TeamCarLoadout =
    carLoadout.sameForBothTeams || teamView === "blue" ? carLoadout.blue : carLoadout.orange;

  const patchActiveCar = (patch: Partial<TeamCarLoadout>) => {
    if (carLoadout.sameForBothTeams) {
      const updated = { ...carLoadout.blue, ...patch };
      setCarLoadout({
        ...carLoadout,
        blue: updated,
        orange: updated,
      });
    } else if (teamView === "blue") {
      setCarLoadout({
        ...carLoadout,
        blue: { ...carLoadout.blue, ...patch },
      });
    } else {
      setCarLoadout({
        ...carLoadout,
        orange: { ...carLoadout.orange, ...patch },
      });
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(lastBakkesCode);
      setCopied(true);
      toast.success("Copied verified BakkesMod cl_itemmod_code!");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Clipboard copy failed");
    }
  };

  const activeBodyName = RL_BODIES.find((b) => b.id === activeCar.bodyId)?.name || "Octane";
  const activeDecalObj = RL_DECALS.find((d) => d.id === activeCar.decalId) || RL_DECALS[0];
  const activeWheelObj = RL_WHEELS.find((w) => w.id === activeCar.wheelsId) || RL_WHEELS[0];
  const activeBoostObj = RL_BOOSTS.find((b) => b.id === activeCar.boostId) || RL_BOOSTS[0];
  const activeTopperObj = RL_TOPPERS.find((t) => t.id === activeCar.topperId) || RL_TOPPERS[0];

  return (
    <div className="h-full w-full grid grid-cols-1 lg:grid-cols-[1fr_410px] overflow-hidden">
      {/* LEFT 62%: 1:1 INTERACTIVE 3D CAR SHOWROOM */}
      <section className="relative h-full flex flex-col overflow-hidden bg-gradient-to-b from-[#070B13] via-[#0A101D] to-[#06080E]">
        {/* Top Floating Header: Team Switch + Authentic Floating Player Title Preview */}
        <div className="absolute top-5 left-6 right-6 z-20 flex items-start justify-between pointer-events-none">
          <div className="pointer-events-auto">
            <div className="flex items-center gap-2">
              <div className="inline-flex p-1 rounded-xl bg-[#070A12]/80 border border-white/[0.1] backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setTeamView("blue")}
                  className={`px-3.5 py-1.5 rounded-lg text-[11px] font-fc tracking-wide transition-colors press-scale ${
                    teamView === "blue"
                      ? "bg-sky-500 text-[#06080E]"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  BLUE CAR
                </button>
                <button
                  type="button"
                  onClick={() => setTeamView("orange")}
                  className={`px-3.5 py-1.5 rounded-lg text-[11px] font-fc tracking-wide transition-colors press-scale ${
                    teamView === "orange"
                      ? "bg-orange-500 text-[#06080E]"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  ORANGE CAR
                </button>
              </div>

              <label className="h-9 px-3 rounded-xl bg-[#070A12]/75 border border-white/[0.08] backdrop-blur-md flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={carLoadout.sameForBothTeams}
                  onChange={(e) =>
                    setCarLoadout({
                      ...carLoadout,
                      sameForBothTeams: e.target.checked,
                      orange: e.target.checked ? { ...carLoadout.blue } : carLoadout.orange,
                    })
                  }
                  className="accent-[#D9FF3F]"
                />
                <span>Same Both Teams</span>
              </label>
            </div>
          </div>

          {/* Camera Preset Pills */}
          <div className="pointer-events-auto hidden sm:flex items-center gap-1 p-1 rounded-xl bg-[#070A12]/80 border border-white/[0.1] backdrop-blur-md">
            {(
              [
                ["hero", "3/4"],
                ["side", "SIDE"],
                ["rear", "BOOST"],
                ["top", "TOP"],
              ] as Array<[CameraPreset, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setCameraPreset(id)}
                className={`px-3 py-1 rounded-lg text-[10px] font-fc tracking-wider transition-colors press-scale ${
                  cameraPreset === id
                    ? "bg-white/15 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Authentic Floating Rocket League Nameplate + Glowing Title Banner */}
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-10 text-center pointer-events-none select-none">
          <div className="font-fc text-2xl sm:text-3xl text-white tracking-[-0.02em] drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
            {displayName}
          </div>
          {carLoadout.titleText && (
            <div
              className="text-xs sm:text-sm font-bold tracking-[0.22em] uppercase mt-1"
              style={{
                color: carLoadout.titleColor,
                textShadow: `0 0 12px ${carLoadout.titleGlow}, 0 0 24px ${carLoadout.titleGlow}`,
              }}
            >
              {carLoadout.titleText}
            </div>
          )}
        </div>

        {/* Full-bleed Three.js 3D Interactive Canvas */}
        <div className="flex-1 min-h-0 w-full">
          <CarShowroom3D
            car={activeCar}
            cameraPreset={cameraPreset}
            boosting={boosting}
            goalBlastTrigger={goalBlastTrigger}
            paused={lowPowerMode}
          />
        </div>

        {/* Bottom Interactive Showroom Controls (Hold to Boost, Goal Blast, Spec Strip) */}
        <div className="absolute bottom-5 left-6 right-6 z-20 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onPointerDown={() => setBoosting(true)}
              onPointerUp={() => setBoosting(false)}
              onPointerLeave={() => setBoosting(false)}
              onClick={() => setBoosting((b) => !b)}
              className={`h-9 px-4 rounded-xl border text-xs font-fc tracking-wider flex items-center gap-2 transition-colors press-scale ${
                boosting
                  ? "bg-amber-400 border-amber-300 text-[#06080E] shadow-[0_0_24px_rgba(245,196,81,0.6)]"
                  : "bg-[#070A12]/80 border-white/[0.12] text-white hover:bg-white/[0.1]"
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>{boosting ? "BOOSTING..." : "TEST BOOST"}</span>
            </button>

            <button
              type="button"
              onClick={() => setGoalBlastTrigger((n) => n + 1)}
              className="h-9 px-3.5 rounded-xl bg-[#070A12]/80 hover:bg-white/[0.1] border border-white/[0.12] text-xs font-fc tracking-wider text-slate-200 flex items-center gap-1.5 press-scale"
            >
              <Zap className="w-3.5 h-3.5 text-[#D9FF3F]" />
              <span>PREVIEW GOAL</span>
            </button>
          </div>

          <div className="pointer-events-auto px-3.5 py-2 rounded-xl bg-[#070A12]/75 border border-white/[0.08] backdrop-blur-md text-[11px] text-slate-300 flex items-center gap-2.5">
            <span className="font-semibold text-white">{activeBodyName}</span>
            <span className="text-slate-600">•</span>
            <span>{activeDecalObj.name}</span>
            <span className="text-slate-600">•</span>
            <span>{activeWheelObj.name}</span>
            <span className="text-slate-600">•</span>
            <span>{activeBoostObj.name}</span>
            <span className="text-slate-600 hidden xl:inline">•</span>
            <span className="text-slate-500 hidden xl:inline">Drag to Rotate 360°</span>
          </div>
        </div>
      </section>

      {/* RIGHT 38%: MINIMALIST CUSTOMIZER INSPECTOR + BAKKESMOD APPLY */}
      <aside className="h-full border-l border-white/[0.08] bg-[#080B13]/95 flex flex-col overflow-hidden">
        {/* Category Pill Strip */}
        <div className="px-4 pt-4 pb-3 border-b border-white/[0.07] shrink-0">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-fc text-lg text-white tracking-[-0.02em]">CAR STUDIO</h2>
            <button
              type="button"
              onClick={() => setCarLoadout(DEFAULT_CAR_LOADOUT)}
              className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 press-scale"
              title="Reset to default loadout"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {CATEGORIES.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCategory(c.id);
                    if (c.id === "boost") setCameraPreset("rear");
                    else if (c.id === "wheels") setCameraPreset("side");
                    else setCameraPreset("hero");
                  }}
                  className={`relative py-2 rounded-lg text-[11px] font-semibold transition-colors press-scale ${
                    active ? "text-[#06080E]" : "text-slate-400 hover:text-white bg-white/[0.03]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="garageCatPill"
                      transition={{ type: "spring", stiffness: 520, damping: 38 }}
                      className="absolute inset-0 rounded-lg bg-[#D9FF3F]"
                    />
                  )}
                  <span className="relative z-10">{c.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Category Content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {category === "presets" && (
            <div className="space-y-2.5">
              <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-400">
                PRO & RLCS PRESETS (1-CLICK)
              </div>
              {PRO_CAR_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setCarLoadout(preset.loadout);
                    toast.success(`Loaded "${preset.name}" preset`);
                  }}
                  className="w-full p-3.5 rounded-xl bg-white/[0.035] hover:bg-white/[0.08] border border-white/[0.08] hover:border-[#D9FF3F]/40 text-left transition-colors press-scale"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-fc text-sm text-white">{preset.name}</span>
                    <Sparkles className="w-3.5 h-3.5 text-[#D9FF3F]" />
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">{preset.subtitle}</div>
                </button>
              ))}
            </div>
          )}

          {category === "title" && (
            <div className="space-y-4">
              <div>
                <label className="block text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-400 mb-1.5">
                  CUSTOM TITLE TEXT
                </label>
                <input
                  type="text"
                  maxLength={36}
                  value={carLoadout.titleText}
                  onChange={(e) => setCarLoadout({ ...carLoadout, titleText: e.target.value })}
                  placeholder="Type any custom title..."
                  className="w-full h-10 px-3 rounded-xl bg-white/[0.05] border border-white/[0.12] text-xs font-semibold uppercase tracking-wider text-white focus:outline-none focus:border-[#D9FF3F]/60"
                />
              </div>

              <div>
                <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-400 mb-2">
                  TITLE GLOW COLOR
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { c: "#FFFFFF", g: "#F8FAFC", n: "SSL White" },
                    { c: "#AEF7FF", g: "#38BDF8", n: "RLCS Cyan" },
                    { c: "#FF4D6D", g: "#E11D48", n: "GC Crimson" },
                    { c: "#FFEB5C", g: "#F59E0B", n: "ESL Gold" },
                    { c: "#FFF2F8", g: "#F472B6", n: "SSL Pink" },
                    { c: "#D9FF3F", g: "#A3E635", n: "Volt Green" },
                  ].map((sw) => (
                    <button
                      key={sw.n}
                      type="button"
                      onClick={() =>
                        setCarLoadout({ ...carLoadout, titleColor: sw.c, titleGlow: sw.g })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[10px] font-bold uppercase tracking-wider press-scale"
                      style={{ color: sw.c, textShadow: `0 0 8px ${sw.g}` }}
                    >
                      {sw.n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-400">
                  OFFICIAL RLCS & RANK TITLES
                </div>
                {RL_TITLE_PRESETS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setCarLoadout({
                        ...carLoadout,
                        titleText: t.text,
                        titleColor: t.color,
                        titleGlow: t.glow,
                      })
                    }
                    className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center justify-between transition-colors press-scale ${
                      carLoadout.titleText === t.text
                        ? "bg-white/[0.1] border-[#D9FF3F]/50"
                        : "bg-white/[0.025] border-white/[0.07] hover:bg-white/[0.06]"
                    }`}
                  >
                    <span
                      className="text-xs font-bold tracking-[0.14em] uppercase"
                      style={{
                        color: t.color,
                        textShadow: t.glow !== "transparent" ? `0 0 10px ${t.glow}` : "none",
                      }}
                    >
                      {t.text || "No Title"}
                    </span>
                    <span className="text-[9px] text-slate-500 uppercase">{t.category}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {category === "body" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {RL_BODIES.map((b) => {
                  const active = activeCar.bodyId === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => patchActiveCar({ bodyId: b.id })}
                      className={`p-3 rounded-xl border text-left transition-colors press-scale ${
                        active
                          ? "bg-[#D9FF3F]/12 border-[#D9FF3F]/55 text-white"
                          : "bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07]"
                      }`}
                    >
                      <div className="font-fc text-sm">{b.name}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{b.hitbox} Hitbox</div>
                    </button>
                  );
                })}
              </div>
              <PaintRow
                value={activeCar.bodyPaint}
                onChange={(bodyPaint) => patchActiveCar({ bodyPaint })}
              />
            </div>
          )}

          {category === "decal" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1.5">
                {RL_DECALS.map((d) => {
                  const active = activeCar.decalId === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => patchActiveCar({ decalId: d.id })}
                      className={`px-3 py-2.5 rounded-xl border text-left transition-colors press-scale ${
                        active
                          ? "bg-[#D9FF3F]/12 border-[#D9FF3F]/55 text-white"
                          : "bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.07]"
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{d.name}</div>
                      <div className="text-[10px] text-slate-500">{d.styleTag || "Decal"}</div>
                    </button>
                  );
                })}
              </div>
              <PaintRow
                value={activeCar.decalPaint}
                disabled={!activeDecalObj.paintable}
                onChange={(decalPaint) => patchActiveCar({ decalPaint })}
              />
            </div>
          )}

          {category === "colors" && (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-400 mb-2">
                  <span>PRIMARY COLOR</span>
                  <span className="font-mono-num text-slate-300">{activeCar.primaryHex}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(teamView === "blue" ? BLUE_PRIMARY_SWATCHES : ORANGE_PRIMARY_SWATCHES).map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => patchActiveCar({ primaryHex: hex, overrideColors: true })}
                      className={`w-7 h-7 rounded-lg border-2 press-scale ${
                        activeCar.primaryHex.toLowerCase() === hex.toLowerCase()
                          ? "border-[#D9FF3F] scale-110"
                          : "border-white/15"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <label className="w-7 h-7 rounded-lg border border-white/20 bg-white/[0.06] flex items-center justify-center cursor-pointer">
                    <Palette className="w-3.5 h-3.5 text-slate-300" />
                    <input
                      type="color"
                      value={activeCar.primaryHex}
                      onChange={(e) =>
                        patchActiveCar({ primaryHex: e.target.value.toUpperCase(), overrideColors: true })
                      }
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-400 mb-2">
                  <span>ACCENT / SECONDARY COLOR</span>
                  <span className="font-mono-num text-slate-300">{activeCar.secondaryHex}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => patchActiveCar({ secondaryHex: hex, overrideColors: true })}
                      className={`w-7 h-7 rounded-lg border-2 press-scale ${
                        activeCar.secondaryHex.toLowerCase() === hex.toLowerCase()
                          ? "border-[#D9FF3F] scale-110"
                          : "border-white/15"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <label className="w-7 h-7 rounded-lg border border-white/20 bg-white/[0.06] flex items-center justify-center cursor-pointer">
                    <Palette className="w-3.5 h-3.5 text-slate-300" />
                    <input
                      type="color"
                      value={activeCar.secondaryHex}
                      onChange={(e) =>
                        patchActiveCar({ secondaryHex: e.target.value.toUpperCase(), overrideColors: true })
                      }
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-400 mb-2">
                  PAINT FINISH
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RL_FINISHES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => patchActiveCar({ primaryFinishId: f.id })}
                      className={`px-3 py-2 rounded-xl border text-left text-xs font-medium press-scale ${
                        activeCar.primaryFinishId === f.id
                          ? "bg-[#D9FF3F]/12 border-[#D9FF3F]/55 text-white"
                          : "bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.07]"
                      }`}
                    >
                      {f.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {category === "wheels" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1.5">
                {RL_WHEELS.map((w) => {
                  const active = activeCar.wheelsId === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => patchActiveCar({ wheelsId: w.id })}
                      className={`px-3 py-2.5 rounded-xl border text-left press-scale ${
                        active
                          ? "bg-[#D9FF3F]/12 border-[#D9FF3F]/55 text-white"
                          : "bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.07]"
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{w.name}</div>
                      <div className="text-[10px] text-slate-500">{w.styleTag || "Wheel"}</div>
                    </button>
                  );
                })}
              </div>
              <PaintRow
                value={activeCar.wheelsPaint}
                disabled={!activeWheelObj.paintable}
                onChange={(wheelsPaint) => patchActiveCar({ wheelsPaint })}
              />
            </div>
          )}

          {category === "boost" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1.5">
                {RL_BOOSTS.map((b) => {
                  const active = activeCar.boostId === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => patchActiveCar({ boostId: b.id })}
                      className={`px-3 py-2.5 rounded-xl border text-left flex items-center gap-2 press-scale ${
                        active
                          ? "bg-[#D9FF3F]/12 border-[#D9FF3F]/55 text-white"
                          : "bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.07]"
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: b.flameHex, boxShadow: `0 0 8px ${b.flameHex}` }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{b.name}</div>
                        <div className="text-[10px] text-slate-500">{b.styleTag || "Boost"}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
              <PaintRow
                value={activeCar.boostPaint}
                disabled={!activeBoostObj.paintable}
                onChange={(boostPaint) => patchActiveCar({ boostPaint })}
              />

              <div className="pt-2 border-t border-white/[0.07]">
                <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-400 mb-2">
                  SUPERSONIC TRAIL
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RL_TRAILS.map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => patchActiveCar({ trailId: tr.id })}
                      className={`px-3 py-2 rounded-xl border text-left text-xs font-medium press-scale ${
                        activeCar.trailId === tr.id
                          ? "bg-[#D9FF3F]/12 border-[#D9FF3F]/55 text-white"
                          : "bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.07]"
                      }`}
                    >
                      {tr.name}
                    </button>
                  ))}
                </div>
                <PaintRow
                  value={activeCar.trailPaint}
                  onChange={(trailPaint) => patchActiveCar({ trailPaint })}
                />
              </div>
            </div>
          )}

          {category === "extras" && (
            <div className="space-y-4">
              <div>
                <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-400 mb-2">
                  TOPPER
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RL_TOPPERS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => patchActiveCar({ topperId: t.id })}
                      className={`px-3 py-2 rounded-xl border text-left text-xs font-medium press-scale ${
                        activeCar.topperId === t.id
                          ? "bg-[#D9FF3F]/12 border-[#D9FF3F]/55 text-white"
                          : "bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.07]"
                      }`}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
                <PaintRow
                  value={activeCar.topperPaint}
                  disabled={!activeTopperObj.paintable}
                  onChange={(topperPaint) => patchActiveCar({ topperPaint })}
                />
              </div>

              <div className="pt-2 border-t border-white/[0.07]">
                <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-400 mb-2">
                  GOAL EXPLOSION
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RL_GOAL_EXPLOSIONS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        patchActiveCar({ goalExplosionId: g.id });
                        setGoalBlastTrigger((n) => n + 1);
                      }}
                      className={`px-3 py-2 rounded-xl border text-left text-xs font-medium flex items-center gap-2 press-scale ${
                        activeCar.goalExplosionId === g.id
                          ? "bg-[#D9FF3F]/12 border-[#D9FF3F]/55 text-white"
                          : "bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.07]"
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: g.blastHex }}
                      />
                      <span className="truncate">{g.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Apply to Rocket League (BakkesMod v4) Footer */}
        <div className="p-4 border-t border-white/[0.08] bg-[#060911] space-y-2.5 shrink-0">
          <button
            type="button"
            disabled={applyingLoadout}
            onClick={applyCarLoadout}
            className="w-full h-12 rounded-xl bg-[#D9FF3F] hover:bg-[#e5ff70] disabled:opacity-50 text-[#06080E] font-fc text-sm tracking-wide flex items-center justify-center gap-2 shadow-[0_10px_28px_-8px_rgba(217,255,63,0.55)] press-scale"
          >
            <Wand2 className="w-4 h-4" />
            <span>{applyingLoadout ? "SYNCING..." : "APPLY TO ROCKET LEAGUE"}</span>
          </button>

          <div className="flex items-center gap-2">
            <div className="flex-1 h-8 px-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center font-mono-num text-[10px] text-slate-400 truncate">
              {lastBakkesCode}
            </div>
            <button
              type="button"
              onClick={copyCode}
              className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[10px] font-semibold text-white flex items-center gap-1 press-scale shrink-0"
              title="Copy BakkesMod v4 ItemMod Loadout Code"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? "Copied" : "Code"}</span>
            </button>
          </div>

          <p className="text-[10px] leading-relaxed text-slate-500">
            Syncs verified <code className="text-slate-400">cl_itemmod_code</code> + RGB colors straight to BakkesMod (decal, paint, wheels, boost, topper, trail & GE). Select your car body in RL Garage; BakkesMod applies its painted trim.
          </p>
        </div>
      </aside>
    </div>
  );
}
