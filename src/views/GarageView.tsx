import { useState } from "react";
import { Check, Copy, Flame, Palette, RotateCcw, Zap } from "lucide-react";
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
  { id: "body", label: "Car" },
  { id: "decal", label: "Decal" },
  { id: "colors", label: "Paint" },
  { id: "wheels", label: "Wheels" },
  { id: "boost", label: "Boost" },
  { id: "extras", label: "Top / GE" },
  { id: "title", label: "Title" },
  { id: "presets", label: "Presets" },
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
      <div className="flex items-center justify-between text-[11px] font-medium text-[#7D8599] mb-2">
        <span>Painted Variant</span>
        <span className="text-white">{RL_PAINTS.find((p) => p.id === value)?.name || "Unpainted"}</span>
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
              className={`w-6 h-6 rounded border-2 press-scale disabled:opacity-25 ${
                active ? "border-[#D9FF3F] scale-110" : "border-[#2B3040] hover:border-white/50"
              }`}
              style={{
                background:
                  p.id === 0
                    ? "linear-gradient(135deg, #334155 48%, #0F172A 52%)"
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
      setCarLoadout({ ...carLoadout, blue: updated, orange: updated });
    } else if (teamView === "blue") {
      setCarLoadout({ ...carLoadout, blue: { ...carLoadout.blue, ...patch } });
    } else {
      setCarLoadout({ ...carLoadout, orange: { ...carLoadout.orange, ...patch } });
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(lastBakkesCode);
      setCopied(true);
      toast.success("Copied BakkesMod cl_itemmod_code");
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
    <div className="h-full w-full grid grid-cols-1 lg:grid-cols-[1fr_390px] overflow-hidden bg-[#090A0D]">
      {/* LEFT 65%: CLEAN 3D CAR SHOWROOM */}
      <section className="relative h-full flex flex-col overflow-hidden bg-[#090A0D]">
        {/* Minimal Top Controls */}
        <div className="absolute top-5 left-6 right-6 z-20 flex items-center justify-between pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2">
            <div className="inline-flex p-0.5 rounded bg-[#12151D] border border-[#242937]">
              <button
                type="button"
                onClick={() => setTeamView("blue")}
                className={`px-3.5 py-1.5 rounded text-[11px] font-fc tracking-wide transition-colors ${
                  teamView === "blue" ? "bg-sky-500 text-[#090A0D]" : "text-[#8B94A7] hover:text-white"
                }`}
              >
                BLUE
              </button>
              <button
                type="button"
                onClick={() => setTeamView("orange")}
                className={`px-3.5 py-1.5 rounded text-[11px] font-fc tracking-wide transition-colors ${
                  teamView === "orange" ? "bg-orange-500 text-[#090A0D]" : "text-[#8B94A7] hover:text-white"
                }`}
              >
                ORANGE
              </button>
            </div>

            <label className="h-8 px-3 rounded bg-[#12151D] border border-[#242937] flex items-center gap-2 text-[11px] text-[#9AA3B5] cursor-pointer">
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
              <span>Mirror Teams</span>
            </label>
          </div>

          <div className="pointer-events-auto hidden sm:flex items-center gap-1 p-0.5 rounded bg-[#12151D] border border-[#242937]">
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
                className={`px-2.5 py-1 rounded text-[10px] font-fc tracking-wider transition-colors ${
                  cameraPreset === id ? "bg-[#242938] text-white" : "text-[#6D7588] hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Authentic Floating Rocket League Player Name & Title */}
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-10 text-center pointer-events-none select-none">
          <div className="font-fc text-2xl sm:text-3xl text-white tracking-[-0.02em]">
            {displayName}
          </div>
          {carLoadout.titleText && (
            <div
              className="text-xs font-bold tracking-[0.22em] uppercase mt-1"
              style={{
                color: carLoadout.titleColor,
                textShadow: `0 0 12px ${carLoadout.titleGlow}`,
              }}
            >
              {carLoadout.titleText}
            </div>
          )}
        </div>

        {/* 3D Interactive Canvas */}
        <div className="flex-1 min-h-0 w-full">
          <CarShowroom3D
            car={activeCar}
            cameraPreset={cameraPreset}
            boosting={boosting}
            goalBlastTrigger={goalBlastTrigger}
            paused={lowPowerMode}
          />
        </div>

        {/* Clean Bottom Studio Controls */}
        <div className="absolute bottom-5 left-6 right-6 z-20 flex items-center justify-between gap-3 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBoosting((b) => !b)}
              className={`h-8 px-3.5 rounded border text-xs font-fc tracking-wider flex items-center gap-1.5 press-scale ${
                boosting
                  ? "bg-amber-400 border-amber-400 text-[#090A0D]"
                  : "bg-[#12151D] border-[#252A38] text-white hover:bg-[#1B202C]"
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>{boosting ? "BOOST ON" : "TEST BOOST"}</span>
            </button>

            <button
              type="button"
              onClick={() => setGoalBlastTrigger((n) => n + 1)}
              className="h-8 px-3.5 rounded bg-[#12151D] hover:bg-[#1B202C] border border-[#252A38] text-xs font-fc tracking-wider text-[#D7DCE7] flex items-center gap-1.5 press-scale"
            >
              <Zap className="w-3.5 h-3.5 text-[#D9FF3F]" />
              <span>PREVIEW GOAL</span>
            </button>
          </div>

          <div className="text-[11px] text-[#7D8599] hidden md:block">
            {activeBodyName} · {activeDecalObj.name} · {activeWheelObj.name} · {activeBoostObj.name}
          </div>
        </div>
      </section>

      {/* RIGHT 35%: MATTE CUSTOMIZER INSPECTOR */}
      <aside className="h-full border-l border-[#1E222E] bg-[#0E1015] flex flex-col overflow-hidden">
        <div className="px-4 pt-4 pb-3 border-b border-[#1E222E] shrink-0">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-fc text-base text-white">LOADOUT</h2>
            <button
              type="button"
              onClick={() => setCarLoadout(DEFAULT_CAR_LOADOUT)}
              className="text-[11px] text-[#7D8599] hover:text-white flex items-center gap-1"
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
                  className={`h-8 rounded text-[11px] font-semibold transition-colors press-scale ${
                    active
                      ? "bg-[#D9FF3F] text-[#090A0D]"
                      : "bg-[#151821] text-[#8B94A7] hover:text-white hover:bg-[#1C202C]"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {category === "presets" && (
            <div className="space-y-2">
              {PRO_CAR_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setCarLoadout(preset.loadout);
                    toast.success(`Loaded ${preset.name}`);
                  }}
                  className="w-full p-3 rounded bg-[#141720] hover:bg-[#1C202C] border border-[#232836] text-left press-scale"
                >
                  <div className="font-fc text-sm text-white">{preset.name}</div>
                  <div className="text-[11px] text-[#7D8599] mt-0.5">{preset.subtitle}</div>
                </button>
              ))}
            </div>
          )}

          {category === "title" && (
            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-medium text-[#7D8599] mb-1.5">
                  Custom Title
                </label>
                <input
                  type="text"
                  maxLength={36}
                  value={carLoadout.titleText}
                  onChange={(e) => setCarLoadout({ ...carLoadout, titleText: e.target.value })}
                  placeholder="Type custom title..."
                  className="w-full h-9 px-3 rounded bg-[#151821] border border-[#252A38] text-xs font-semibold uppercase tracking-wider text-white focus:outline-none focus:border-[#D9FF3F]"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { c: "#FFFFFF", g: "#F8FAFC", n: "SSL White" },
                  { c: "#AEF7FF", g: "#38BDF8", n: "RLCS Cyan" },
                  { c: "#FF4D6D", g: "#E11D48", n: "GC Red" },
                  { c: "#FFEB5C", g: "#F59E0B", n: "ESL Gold" },
                  { c: "#FFF2F8", g: "#F472B6", n: "SSL Pink" },
                  { c: "#D9FF3F", g: "#A3E635", n: "Volt" },
                ].map((sw) => (
                  <button
                    key={sw.n}
                    type="button"
                    onClick={() => setCarLoadout({ ...carLoadout, titleColor: sw.c, titleGlow: sw.g })}
                    className="px-2.5 py-1 rounded bg-[#151821] border border-[#252A38] text-[10px] font-bold uppercase press-scale"
                    style={{ color: sw.c }}
                  >
                    {sw.n}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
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
                    className={`w-full px-3 py-2 rounded border text-left flex items-center justify-between press-scale ${
                      carLoadout.titleText === t.text
                        ? "bg-[#191D29] border-[#D9FF3F]"
                        : "bg-[#12151D] border-[#212533] hover:bg-[#171B25]"
                    }`}
                  >
                    <span className="text-xs font-bold uppercase tracking-wider" style={{ color: t.color }}>
                      {t.text || "No Title"}
                    </span>
                    <span className="text-[10px] text-[#6D7588]">{t.category}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {category === "body" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1.5">
                {RL_BODIES.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => patchActiveCar({ bodyId: b.id })}
                    className={`p-3 rounded border text-left press-scale ${
                      activeCar.bodyId === b.id
                        ? "bg-[#1A1E2B] border-[#D9FF3F] text-white"
                        : "bg-[#12151D] border-[#212533] text-[#C4CBD9] hover:bg-[#171B25]"
                    }`}
                  >
                    <div className="font-fc text-sm">{b.name}</div>
                    <div className="text-[10px] text-[#7D8599] mt-0.5">{b.hitbox} Hitbox</div>
                  </button>
                ))}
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
                {RL_DECALS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => patchActiveCar({ decalId: d.id })}
                    className={`px-3 py-2 rounded border text-left press-scale ${
                      activeCar.decalId === d.id
                        ? "bg-[#1A1E2B] border-[#D9FF3F] text-white"
                        : "bg-[#12151D] border-[#212533] text-[#C4CBD9] hover:bg-[#171B25]"
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{d.name}</div>
                    <div className="text-[10px] text-[#6D7588]">{d.styleTag || "Decal"}</div>
                  </button>
                ))}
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
                <div className="flex items-center justify-between text-[11px] text-[#7D8599] mb-2">
                  <span>Primary</span>
                  <span className="font-mono-num text-white">{activeCar.primaryHex}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(teamView === "blue" ? BLUE_PRIMARY_SWATCHES : ORANGE_PRIMARY_SWATCHES).map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => patchActiveCar({ primaryHex: hex, overrideColors: true })}
                      className={`w-7 h-7 rounded border-2 press-scale ${
                        activeCar.primaryHex.toLowerCase() === hex.toLowerCase()
                          ? "border-[#D9FF3F]"
                          : "border-[#2B3040]"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <label className="w-7 h-7 rounded border border-[#2B3040] bg-[#151821] flex items-center justify-center cursor-pointer">
                    <Palette className="w-3.5 h-3.5 text-[#9AA3B5]" />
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
                <div className="flex items-center justify-between text-[11px] text-[#7D8599] mb-2">
                  <span>Secondary</span>
                  <span className="font-mono-num text-white">{activeCar.secondaryHex}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => patchActiveCar({ secondaryHex: hex, overrideColors: true })}
                      className={`w-7 h-7 rounded border-2 press-scale ${
                        activeCar.secondaryHex.toLowerCase() === hex.toLowerCase()
                          ? "border-[#D9FF3F]"
                          : "border-[#2B3040]"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <label className="w-7 h-7 rounded border border-[#2B3040] bg-[#151821] flex items-center justify-center cursor-pointer">
                    <Palette className="w-3.5 h-3.5 text-[#9AA3B5]" />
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
                <div className="text-[11px] text-[#7D8599] mb-2">Finish</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RL_FINISHES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => patchActiveCar({ primaryFinishId: f.id })}
                      className={`px-3 py-2 rounded border text-left text-xs font-medium press-scale ${
                        activeCar.primaryFinishId === f.id
                          ? "bg-[#1A1E2B] border-[#D9FF3F] text-white"
                          : "bg-[#12151D] border-[#212533] text-[#C4CBD9] hover:bg-[#171B25]"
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
                {RL_WHEELS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => patchActiveCar({ wheelsId: w.id })}
                    className={`px-3 py-2 rounded border text-left press-scale ${
                      activeCar.wheelsId === w.id
                        ? "bg-[#1A1E2B] border-[#D9FF3F] text-white"
                        : "bg-[#12151D] border-[#212533] text-[#C4CBD9] hover:bg-[#171B25]"
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{w.name}</div>
                    <div className="text-[10px] text-[#6D7588]">{w.styleTag || "Wheel"}</div>
                  </button>
                ))}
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
                {RL_BOOSTS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => patchActiveCar({ boostId: b.id })}
                    className={`px-3 py-2 rounded border text-left flex items-center gap-2 press-scale ${
                      activeCar.boostId === b.id
                        ? "bg-[#1A1E2B] border-[#D9FF3F] text-white"
                        : "bg-[#12151D] border-[#212533] text-[#C4CBD9] hover:bg-[#171B25]"
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: b.flameHex }} />
                    <span className="text-xs font-semibold truncate">{b.name}</span>
                  </button>
                ))}
              </div>
              <PaintRow
                value={activeCar.boostPaint}
                disabled={!activeBoostObj.paintable}
                onChange={(boostPaint) => patchActiveCar({ boostPaint })}
              />

              <div className="pt-2 border-t border-[#1E222E]">
                <div className="text-[11px] text-[#7D8599] mb-2">Supersonic Trail</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RL_TRAILS.map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => patchActiveCar({ trailId: tr.id })}
                      className={`px-3 py-2 rounded border text-left text-xs font-medium press-scale ${
                        activeCar.trailId === tr.id
                          ? "bg-[#1A1E2B] border-[#D9FF3F] text-white"
                          : "bg-[#12151D] border-[#212533] text-[#C4CBD9] hover:bg-[#171B25]"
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
                <div className="text-[11px] text-[#7D8599] mb-2">Topper</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RL_TOPPERS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => patchActiveCar({ topperId: t.id })}
                      className={`px-3 py-2 rounded border text-left text-xs font-medium press-scale ${
                        activeCar.topperId === t.id
                          ? "bg-[#1A1E2B] border-[#D9FF3F] text-white"
                          : "bg-[#12151D] border-[#212533] text-[#C4CBD9] hover:bg-[#171B25]"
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

              <div className="pt-2 border-t border-[#1E222E]">
                <div className="text-[11px] text-[#7D8599] mb-2">Goal Explosion</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RL_GOAL_EXPLOSIONS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        patchActiveCar({ goalExplosionId: g.id });
                        setGoalBlastTrigger((n) => n + 1);
                      }}
                      className={`px-3 py-2 rounded border text-left text-xs font-medium flex items-center gap-2 press-scale ${
                        activeCar.goalExplosionId === g.id
                          ? "bg-[#1A1E2B] border-[#D9FF3F] text-white"
                          : "bg-[#12151D] border-[#212533] text-[#C4CBD9] hover:bg-[#171B25]"
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: g.blastHex }} />
                      <span className="truncate">{g.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Apply to Rocket League Footer */}
        <div className="p-4 border-t border-[#1E222E] bg-[#0B0C10] space-y-2.5 shrink-0">
          <button
            type="button"
            disabled={applyingLoadout}
            onClick={applyCarLoadout}
            className="w-full h-11 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] disabled:opacity-45 text-[#090A0D] font-fc text-sm tracking-wide press-scale"
          >
            {applyingLoadout ? "SYNCING..." : "APPLY TO ROCKET LEAGUE"}
          </button>

          <div className="flex items-center gap-1.5">
            <div className="flex-1 h-8 px-2.5 rounded bg-[#141720] border border-[#222736] flex items-center font-mono-num text-[10px] text-[#7D8599] truncate">
              {lastBakkesCode}
            </div>
            <button
              type="button"
              onClick={copyCode}
              className="h-8 px-2.5 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-[11px] font-medium text-white flex items-center gap-1 press-scale shrink-0"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
