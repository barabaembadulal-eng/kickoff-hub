import { Gamepad2, Keyboard, Zap } from "lucide-react";
import { useHubStore } from "../store/hubStore";

export function BottomControlBar() {
  const {
    inputMode,
    lowPowerMode,
    setLowPowerMode,
    hardware,
    signalingConnected,
    daemonConnected,
    inOfflineMatch,
    stopOfflineMatch,
  } = useHubStore();

  const hints =
    inputMode === "keyboard"
      ? [
          { key: "1–4", label: "Switch Screen" },
          { key: "V", label: "Vote Mode & Tier" },
          { key: "Tab", label: "Friends & Squad" },
          { key: "Esc", label: "Back" },
        ]
      : inputMode === "dualsense"
        ? [
            { key: "L1 / R1", label: "Switch Screen" },
            { key: "△", label: "Friends & Squad" },
            { key: "○", label: "Back" },
          ]
        : [
            { key: "LB / RB", label: "Switch Screen" },
            { key: "Y", label: "Friends & Squad" },
            { key: "B", label: "Back" },
          ];

  return (
    <footer className="h-10 px-6 border-t border-white/8 bg-[#060910]/90 flex items-center justify-between text-xs text-slate-400 shrink-0 z-30">
      {/* Left: Dynamic Keyboard / Controller Hints */}
      <div className="flex items-center gap-5">
        <span className="flex items-center gap-1.5 text-slate-500">
          {inputMode === "keyboard" ? (
            <Keyboard className="w-3.5 h-3.5" />
          ) : (
            <Gamepad2 className="w-3.5 h-3.5 text-[#D9FF3F]" />
          )}
        </span>
        {hints.map((h) => (
          <span key={h.label} className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono-num font-semibold rounded bg-white/10 text-slate-200 border border-white/12">
              {h.key}
            </kbd>
            <span>{h.label}</span>
          </span>
        ))}
      </div>

      {/* Right: Ultra-Lightweight Telemetry & Low-Power Game Mode Toggle */}
      <div className="flex items-center gap-4">
        {inOfflineMatch && (
          <button
            type="button"
            onClick={stopOfflineMatch}
            className="px-2.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500/30 font-semibold transition-colors"
          >
            End Offline Match
          </button>
        )}

        <span className="hidden md:flex items-center gap-1.5 font-mono-num text-[11px] text-slate-400">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              daemonConnected ? "bg-emerald-400" : "bg-amber-400"
            }`}
          />
          <span>
            Engine {hardware ? `${hardware.processMemoryMb} MB` : daemonConnected ? "Ready" : "Preview"}
          </span>
          <span className="text-slate-600">•</span>
          <span>Hub {signalingConnected ? "Connected" : "Solo"}</span>
        </span>

        <button
          type="button"
          onClick={() => setLowPowerMode(!lowPowerMode)}
          className={`px-2.5 py-1 rounded-full flex items-center gap-1.5 text-[11px] font-medium border transition-colors ${
            lowPowerMode
              ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
              : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
          }`}
          title="Strips UI blur & animations for maximum Rocket League FPS"
        >
          <Zap className="w-3 h-3" />
          <span>{lowPowerMode ? "Eco Game Mode: ON" : "Eco Mode"}</span>
        </button>
      </div>
    </footer>
  );
}
