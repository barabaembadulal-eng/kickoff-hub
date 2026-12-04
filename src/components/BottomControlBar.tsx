import { RefreshCw } from "lucide-react";
import { useHubStore } from "../store/hubStore";

export function BottomControlBar() {
  const {
    lowPowerMode,
    setLowPowerMode,
    signalingConnected,
    daemonConnected,
    localBots,
    rocketHostBots,
    selectedTransport,
    inOfflineMatch,
    stopOfflineMatch,
    bootstrap,
  } = useHubStore();

  const botCount = selectedTransport === "rockethost" ? rocketHostBots.length : localBots.length;

  return (
    <footer className="h-8 px-6 border-t border-[#1A1D27] bg-[#090A0D] flex items-center justify-between text-[11px] text-[#6D7588] shrink-0 z-30">
      <div className="flex items-center gap-4">
        <span className="flex items-center gap-1.5">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              daemonConnected ? "bg-emerald-400" : "bg-rose-500"
            }`}
          />
          <span className={daemonConnected ? "text-[#9AA3B5]" : "text-rose-400 font-medium"}>
            {daemonConnected ? "Controller Online" : "Controller Disconnected"}
          </span>
        </span>

        {!daemonConnected && (
          <button
            type="button"
            onClick={() => bootstrap()}
            className="flex items-center gap-1 text-[#D9FF3F] hover:underline"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
        )}

        <span className="text-[#2D3242]">|</span>
        <span className="font-mono-num">
          {botCount} {selectedTransport === "rockethost" ? "Cloud" : "Local"} Bots Ready
        </span>
        <span className="text-[#2D3242] hidden sm:inline">|</span>
        <span className="hidden sm:inline">
          {signalingConnected ? "Squad Server Connected" : "Offline Solo"}
        </span>
      </div>

      <div className="flex items-center gap-3">
        {inOfflineMatch && (
          <button
            type="button"
            onClick={stopOfflineMatch}
            className="text-rose-400 hover:text-rose-300 font-semibold"
          >
            End Match
          </button>
        )}

        <button
          type="button"
          onClick={() => setLowPowerMode(!lowPowerMode)}
          className={`text-[11px] font-medium transition-colors ${
            lowPowerMode ? "text-[#D9FF3F]" : "text-[#6D7588] hover:text-white"
          }`}
          title="Reduce UI animations while Rocket League is running"
        >
          Eco Mode: {lowPowerMode ? "ON" : "OFF"}
        </button>
      </div>
    </footer>
  );
}
