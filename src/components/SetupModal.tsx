import { useEffect, useState } from "react";
import { CheckCircle2, Cloud, Download, Loader2, RefreshCw, ShieldCheck, X } from "lucide-react";
import { desktopApi } from "../lib/api";
import { useHubStore } from "../store/hubStore";
import type { ComponentStatus } from "../types/hub";

type LatestMap = Partial<
  Record<ComponentStatus["id"], { latestVersion: string | null; publishedAt: string | null; error?: string }>
>;

export function SetupModal() {
  const {
    setupModalOpen,
    setSetupModalOpen,
    provisioning,
    provisionProgress,
    installDep,
  } = useHubStore();

  const [latestMap, setLatestMap] = useState<LatestMap>({});
  const [checkingLatest, setCheckingLatest] = useState(false);
  const [installingAll, setInstallingAll] = useState(false);

  const checkLatest = async () => {
    setCheckingLatest(true);
    try {
      const res = await desktopApi.checkLatestComponents();
      setLatestMap(res.latest || {});
    } catch {
      // Offline or GitHub rate-limited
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

  const components = provisioning?.components ?? [];

  const handleInstall = (id: ComponentStatus["id"]) => {
    installDep(id);
  };

  const handleInstallOrUpdateAll = async () => {
    setInstallingAll(true);
    try {
      for (const c of components) {
        const latestVer = latestMap[c.id]?.latestVersion;
        const needsUpdate = !c.installed || (latestVer && c.version && c.version !== latestVer);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl bg-[#0D1322] border border-white/15 shadow-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#D9FF3F]">
              <ShieldCheck className="w-4 h-4" />
              <span>One-Click Offline Dependency Provisioner</span>
            </div>
            <h2 className="font-display text-3xl font-bold uppercase text-white mt-0.5">
              Latest RLBot v5, Botpack & BakkesMod
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={checkingLatest}
              onClick={checkLatest}
              className="h-9 px-3 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-semibold text-white flex items-center gap-1.5 press-scale disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingLatest ? "animate-spin" : ""}`} />
              <span>Check Latest</span>
            </button>
            <button
              type="button"
              onClick={() => setSetupModalOpen(false)}
              className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/12 flex items-center justify-center text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          {/* Ultra-Lightweight Tip Banner */}
          <div className="rounded-xl p-4 bg-sky-500/10 border border-sky-400/25 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Cloud className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-200 leading-relaxed">
                <strong className="text-white">Zero-EAC Private RLBot Matches:</strong>{" "}
                <span className="text-[#D9FF3F] font-semibold">RLBot v5 Server Core (~6 MB)</span>{" "}
                alone lets you play private multiplayer on{" "}
                <strong className="text-white">RocketHost Cloud (0% CPU)</strong>. Install PyTorch +
                Botpack too if you want to host local private RLBot matches on your PC.
              </div>
            </div>
            <button
              type="button"
              disabled={installingAll || !anyNeedsInstallOrUpdate}
              onClick={handleInstallOrUpdateAll}
              className="px-3.5 h-9 rounded-lg bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#070A11] text-xs font-bold shrink-0 flex items-center gap-1.5 press-scale disabled:opacity-50"
            >
              {installingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{anyNeedsInstallOrUpdate ? "Install / Update All" : "All Up to Date"}</span>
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
                className="rounded-xl p-4 bg-white/[0.035] border border-white/10 space-y-3"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-white">{c.name}</span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          c.requiredFor === "all"
                            ? "bg-[#D9FF3F]/20 text-[#D9FF3F]"
                            : c.requiredFor === "local_host"
                              ? "bg-violet-500/20 text-violet-300"
                              : "bg-white/10 text-slate-300"
                        }`}
                      >
                        {c.requiredFor === "all"
                          ? "Required (~6 MB)"
                          : c.requiredFor === "local_host"
                            ? `Local Host (~${c.sizeHintMb} MB)`
                            : `Optional (~${c.sizeHintMb} MB)`}
                      </span>
                      {c.version && (
                        <span className="text-[11px] font-mono-num text-emerald-300">
                          {c.version}
                        </span>
                      )}
                      {latestVer && (
                        <span
                          className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded ${
                            hasUpdate
                              ? "bg-amber-500/20 text-amber-300 border border-amber-400/35"
                              : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {hasUpdate ? `Update → ${latestVer}` : `Latest ${latestVer}`}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">{c.description}</p>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy || installingAll}
                    onClick={() => handleInstall(c.id)}
                    className={`px-4 h-9 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 press-scale ${
                      hasUpdate || !c.installed
                        ? "bg-[#D9FF3F] text-[#070A11] hover:bg-[#e5ff70]"
                        : "bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/25"
                    } disabled:opacity-60`}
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
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Re-verify</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Install</span>
                      </>
                    )}
                  </button>
                </div>

                {prog && prog.stage !== "complete" && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono-num text-slate-300">
                      <span>{prog.message}</span>
                      <span>{prog.percent}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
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

        <div className="px-6 py-4 border-t border-white/10 bg-[#080C16] flex items-center justify-between">
          <span className="text-xs text-slate-400 font-mono-num truncate">
            SHA-256 verified official GitHub releases → {provisioning?.rlbotRoot || "%LOCALAPPDATA%\\RLBot5"}
          </span>
          <button
            type="button"
            onClick={() => setSetupModalOpen(false)}
            className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-semibold text-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
