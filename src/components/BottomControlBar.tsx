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
          { key: "1 / 2", label: "Match / Garage" },
          { key: "Tab", label: "Squad & Friends" },
          { key: "Esc", label: "Close Overlay" },
        ]
      : inputMode === "dualsense"
        ? [
            { key: "L1 / R1", label: "Match / Garage" },
            { key: "△", label: "Squad" },
            { key: "○", label: "Back" },
          ]
        : [
            { key: "LB / RB", label: "Match / Garage" },
            { key: "Y", label: "Squad" },
            { key: "B", label: "Back" },
          ];

  return (
    <footer className="h-9 px-6 border-t border-white/[0.07] bg-[#05070C]/90 flex items-center justify-between text-[11px] text-slate-400 shrink-0 z-30">
      <div className="flex items-center gap-4">
        <span className="text-slate-500">
          {inputMode === "keyboard" ? (
            <Keyboard className="w-3.5 h-3.5" />
          ) : (
            <Gamepad2 className="w-3.5 h-3.5 text-[#D9FF3F]" />
          )}
        </span>
        {hints.map((h) => (
          <span key={h.label} className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono-num font-semibold rounded bg-white/[0.08] text-slate-200 border border-white/[0.1]">
              {h.key}
            </kbd>
            <span>{h.label}</span>
          </span>
        ))}
      </div>

      <div className="flex items-center gap-3.5">
        {inOfflineMatch && (
          <button
            type="button"
            onClick={stopOfflineMatch}
            className="px-2.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500/30 font-semibold transition-colors press-scale"
          >
            End Match
          </button>
        )}

        <span className="hidden md:flex items-center gap-1.5 font-mono-num text-[11px] text-slate-500">
          <span className={`w-1.5 h-1.5 rounded-full ${daemonConnected ? "bg-emerald-400" : "bg-amber-400"}`} />
          <span>{hardware ? `${hardware.processMemoryMb} MB` : daemonConnected ? "Engine Ready" : "Preview"}</span>
          <span>•</span>
          <span>{signalingConnected ? "Cloud Squad Online" : "Solo Mode"}</span>
        </span>

        <button
          type="button"
          onClick={() => setLowPowerMode(!lowPowerMode)}
          className={`px-2.5 py-0.5 rounded-full flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider border transition-colors press-scale ${
            lowPowerMode
              ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
              : "bg-white/[0.04] border-white/[0.09] text-slate-400 hover:text-white"
          }`}
          title="Strips UI blur & animations for 0% GPU impact while in Rocket League"
        >
          <Zap className="w-3 h-3" />
          <span>{lowPowerMode ? "Eco ON" : "Eco"}</span>
        </button>
      </div>
    </footer>
  );
}
