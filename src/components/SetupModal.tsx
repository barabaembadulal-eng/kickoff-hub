import { useEffect, useState } from "react";
import { Check, Download, Loader2, RefreshCw, X } from "lucide-react";
import { desktopApi } from "../lib/api";
import { useHubStore } from "../store/hubStore";
import type { ComponentStatus } from "../types/hub";

type LatestMap = Partial<
  Record<ComponentStatus["id"], { latestVersion: string | null; publishedAt: string | null; error?: string }>
>;

const FALLBACK_COMPONENTS: ComponentStatus[] = [
  {
    id: "rlbot_server",
    name: "RLBot v5 Server Core",
    installed: false,
    version: null,
    installPath: "%LOCALAPPDATA%\\RLBot5\\bin\\RLBotServer.exe",
    sizeHintMb: 6,
    requiredFor: "all",
    description: "Required (~6 MB). Launches Steam/Epic Rocket League in No-EAC offline mode and connects to matches.",
  },
  {
    id: "pytorch_archive",
    name: "Shared CPU PyTorch Runtime",
    installed: false,
    version: null,
    installPath: "%LOCALAPPDATA%\\RLBot5\\bots\\torch-archive",
    sizeHintMb: 105,
    requiredFor: "local_host",
    description: "Required for running local ML bots on your PC (Chronos, Wisp, Nexto, Necto, Ripple).",
  },
  {
    id: "botpack",
    name: "RLBot v5 Official Botpack",
    installed: false,
    version: null,
    installPath: "%LOCALAPPDATA%\\RLBot5\\bots\\botpack",
    sizeHintMb: 922,
    requiredFor: "local_host",
    description: "31 local Diamond, Champ, GC, and SSL bots for offline solo and encrypted LAN hosting.",
  },
  {
    id: "bakkesmod",
    name: "BakkesMod (Offline Non-EAC)",
    installed: false,
    version: null,
    installPath: "%APPDATA%\\bakkesmod\\bakkesmod",
    sizeHintMb: 31,
    requiredFor: "optional",
    description: "Required for applying your custom Garage car loadout (decal, wheels, boost, paint) in-game.",
  },
];

export function SetupModal() {
  const {
    setupModalOpen,
    setSetupModalOpen,
    daemonConnected,
    provisioning,
    provisionProgress,
    installDep,
    refreshStatus,
  } = useHubStore();

  const [latestMap, setLatestMap] = useState<LatestMap>({});
  const [checkingLatest, setCheckingLatest] = useState(false);
  const [installingAll, setInstallingAll] = useState(false);

  const checkLatest = async () => {
    setCheckingLatest(true);
    try {
      await refreshStatus();
      const res = await desktopApi.checkLatestComponents();
      setLatestMap(res.latest || {});
    } catch {
      // Offline or controller unavailable
    } finally {
      setCheckingLatest(false);
    }
  };

  useEffect(() => {
    if (setupModalOpen) {
      checkLatest();
    }
  }, [setupModalOpen]);

  if (!setupModalOpen) return null;

  const components =
    provisioning?.components && provisioning.components.length > 0
      ? provisioning.components
      : FALLBACK_COMPONENTS;

  const handleInstallOrUpdateAll = async () => {
    setInstallingAll(true);
    try {
      for (const c of components) {
        const latestVer = latestMap[c.id]?.latestVersion;
        const needsUpdate = !c.installed || Boolean(latestVer && c.version && c.version !== latestVer);
        if (needsUpdate) {
          await installDep(c.id);
        }
      }
    } finally {
      setInstallingAll(false);
    }
  };

  const anyNeedsInstallOrUpdate = components.some((c) => {
    const latestVer = latestMap[c.id]?.latestVersion;
    return !c.installed || Boolean(latestVer && c.version && c.version !== latestVer);
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      onClick={() => setSetupModalOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-lg bg-[#0E1015] border border-[#242937] shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-[#1E222E] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-fc text-xl text-white">PACKAGES & DOWNLOADS</h2>
            <p className="text-xs text-[#7D8599] mt-0.5">
              Install or update individual official RLBot v5 packages (SHA-256 verified)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={checkingLatest}
              onClick={checkLatest}
              className="h-8 px-3 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] text-xs font-medium text-white flex items-center gap-1.5 press-scale disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingLatest ? "animate-spin" : ""}`} />
              <span>Check Latest</span>
            </button>
            <button
              type="button"
              onClick={() => setSetupModalOpen(false)}
              className="w-8 h-8 rounded bg-[#151821] hover:bg-[#1E222E] border border-[#252A38] flex items-center justify-center text-[#9AA3B5] hover:text-white"
              aria-label="Close Packages"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-3 max-h-[70vh] overflow-y-auto">
          {!daemonConnected && (
            <div className="p-3.5 rounded bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-3 text-xs text-rose-200">
              <span>
                Local controller is offline — launch Kickoff Hub via the Desktop shortcut (signed node.exe, no Admin) so packages can download.
              </span>
              <button
                type="button"
                onClick={checkLatest}
                className="px-3 h-7 rounded bg-rose-600 text-white font-semibold shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          <div className="p-3.5 rounded bg-[#13161F] border border-[#222736] flex items-center justify-between gap-4">
            <div className="text-xs text-[#9AA3B5]">
              Download individually below or install everything needed for Cloud, Local LAN, and Garage sync in one click.
            </div>
            <button
              type="button"
              disabled={!daemonConnected || installingAll || !anyNeedsInstallOrUpdate}
              onClick={handleInstallOrUpdateAll}
              className="px-4 h-9 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-xs tracking-wide shrink-0 flex items-center gap-1.5 press-scale disabled:opacity-40"
            >
              {installingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>{anyNeedsInstallOrUpdate ? "INSTALL / UPDATE ALL" : "ALL UP TO DATE"}</span>
            </button>
          </div>

          {components.map((c) => {
            const prog = provisionProgress[c.id];
            const isBusy = Boolean(prog && !["complete", "error"].includes(prog.stage));
            const latestVer = latestMap[c.id]?.latestVersion;
            const hasUpdate = Boolean(c.installed && latestVer && c.version && c.version !== latestVer);

            return (
              <div
                key={c.id}
                className="rounded p-4 bg-[#12151D] border border-[#212533] space-y-2.5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-semibold text-sm text-white">{c.name}</span>
                      <span className="font-mono-num text-[11px] text-[#6D7588]">
                        ~{c.sizeHintMb} MB
                      </span>
                      {c.installed && (
                        <span className="font-mono-num text-[11px] text-emerald-400">
                          {c.version || "installed"}
                        </span>
                      )}
                      {hasUpdate && latestVer && (
                        <span className="font-mono-num text-[11px] text-amber-400">
                          → {latestVer} available
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#8B94A7] mt-1">{c.description}</p>
                  </div>

                  <button
                    type="button"
                    disabled={!daemonConnected || isBusy || installingAll}
                    onClick={() => installDep(c.id)}
                    className={`px-3.5 h-8 rounded text-xs font-semibold flex items-center gap-1.5 shrink-0 press-scale disabled:opacity-40 ${
                      !c.installed || hasUpdate
                        ? "bg-[#D9FF3F] text-[#090A0D] hover:bg-[#e5ff70]"
                        : "bg-[#1A1E2B] border border-[#2A3042] text-[#D7DCE7] hover:bg-[#23283A]"
                    }`}
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{prog?.percent ?? 0}%</span>
                      </>
                    ) : hasUpdate ? (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Update</span>
                      </>
                    ) : c.installed ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Re-install</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </>
                    )}
                  </button>
                </div>

                {prog && prog.stage !== "complete" && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono-num text-[#9AA3B5]">
                      <span>{prog.message}</span>
                      <span>{prog.percent}%</span>
                    </div>
                    <div className="h-1 bg-[#1E222E] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-150 ${
                          prog.stage === "error" ? "bg-rose-500" : "bg-[#D9FF3F]"
                        }`}
                        style={{ width: `${Math.max(4, prog.percent)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="px-6 py-3.5 border-t border-[#1E222E] bg-[#0B0C10] flex items-center justify-between text-xs text-[#6D7588]">
          <span className="font-mono-num truncate">
            {provisioning?.rlbotRoot || "%LOCALAPPDATA%\\RLBot5"}
          </span>
          <button
            type="button"
            onClick={() => setSetupModalOpen(false)}
            className="px-4 py-1.5 rounded bg-[#181C27] hover:bg-[#222736] text-white font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
