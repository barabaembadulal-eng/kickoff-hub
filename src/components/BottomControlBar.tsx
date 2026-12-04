import { Gamepad2, RefreshCw } from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { ControllerGlyph } from "./ControllerGlyph";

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
    connectedController,
    incomingInvite,
    incomingFriendRequests,
  } = useHubStore();

  const botCount = selectedTransport === "rockethost" ? rocketHostBots.length : localBots.length;
  const hasSocialPrompt = Boolean(incomingInvite || incomingFriendRequests.length > 0);

  return (
    <footer className="h-9 px-6 border-t border-[#1A1D27] bg-[#090A0D] flex items-center justify-between gap-4 text-[11px] text-[#6D7588] shrink-0 z-30 overflow-hidden">
      {/* Left: Daemon & Controller Status */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <span className="flex items-center gap-1.5">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              daemonConnected ? "bg-emerald-400" : "bg-rose-500"
            }`}
          />
          <span className={daemonConnected ? "text-[#9AA3B5]" : "text-rose-400 font-medium"}>
            {daemonConnected ? "Hub Online" : "Hub Disconnected"}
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

        {connectedController ? (
          <>
            <span className="text-[#2D3242]">|</span>
            <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
              <Gamepad2 className="w-3.5 h-3.5 text-[#D9FF3F]" />
              <span>{connectedController.shortName}</span>
            </span>
          </>
        ) : (
          <>
            <span className="text-[#2D3242]">|</span>
            <span className="font-mono-num">
              {botCount} {selectedTransport === "rockethost" ? "Cloud" : "Local"} Bots Ready
            </span>
            <span className="text-[#2D3242] hidden sm:inline">|</span>
            <span className="hidden sm:inline">
              {signalingConnected ? "Squad Server Connected" : "Offline Solo"}
            </span>
          </>
        )}
      </div>

      {/* Center: Live Auto-Detected Controller Button Prompt Strip */}
      {connectedController && (
        <div className="hidden lg:flex items-center gap-3.5 text-[10px] text-[#B6C0D4] overflow-hidden">
          <span className="inline-flex items-center gap-1.5">
            <ControllerGlyph family={connectedController.family} action="move" size="xs" />
            <span>Move</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ControllerGlyph family={connectedController.family} action="confirm" size="xs" />
            <span>Select</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ControllerGlyph family={connectedController.family} action="back" size="xs" />
            <span>Back</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ControllerGlyph family={connectedController.family} action="alt" size="xs" />
            <span>{hasSocialPrompt ? "Accept" : "Quick Queue"}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ControllerGlyph family={connectedController.family} action="squad" size="xs" />
            <span>Squad</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ControllerGlyph family={connectedController.family} action="ranks" size="xs" />
            <span>Ranks</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ControllerGlyph family={connectedController.family} action="settings" size="xs" />
            <span>Settings</span>
          </span>
        </div>
      )}

      {/* Right: Match Control & Eco Mode */}
      <div className="flex items-center gap-3 shrink-0">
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
