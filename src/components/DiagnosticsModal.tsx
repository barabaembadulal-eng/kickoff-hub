import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { desktopApi } from "../lib/api";
import { useHubStore } from "../store/hubStore";

type PreflightReportData = Awaited<ReturnType<typeof desktopApi.runPreflightDiagnostics>>;
type ChangelogEntry = Awaited<ReturnType<typeof desktopApi.getUpdateChangelog>>["entries"][number];

type NativeBridge = {
  checkForUpdates?: (autoInstall?: boolean) => Promise<{
    ok: boolean;
    updateAvailable: boolean;
    currentVersion: string;
    latestVersion: string;
    error?: string;
  }>;
  openWindowsSecurity?: (section?: string) => Promise<{ ok: boolean }>;
};

export function DiagnosticsModal() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"diagnostics" | "changelog">("diagnostics");
  const [report, setReport] = useState<PreflightReportData | null>(null);
  const [changelog, setChangelog] = useState<ChangelogEntry[]>([]);
  const [scanning, setScanning] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const setSetupModalOpen = useHubStore((s) => s.setSetupModalOpen);
  const setEacModalOpen = useHubStore((s) => s.setEacModalOpen);

  const nativeBridge = (window as unknown as { kickoffNative?: NativeBridge }).kickoffNative;

  const runScan = async () => {
    setScanning(true);
    try {
      const data = await desktopApi.runPreflightDiagnostics();
      setReport(data);
      window.dispatchEvent(new CustomEvent("kickoff:preflight-updated", { detail: data }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Preflight scan failed.");
    } finally {
      setScanning(false);
    }
  };

  const loadChangelog = async () => {
    try {
      const data = await desktopApi.getUpdateChangelog();
      setChangelog(data.entries || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const handler = (evt: Event) => {
      const detail = (evt as CustomEvent<{ tab?: "diagnostics" | "changelog" }>).detail;
      setTab(detail?.tab === "changelog" ? "changelog" : "diagnostics");
      setOpen(true);
      runScan();
      loadChangelog();
    };
    window.addEventListener("kickoff:open-diagnostics", handler);
    return () => window.removeEventListener("kickoff:open-diagnostics", handler);
  }, []);

  const handleAutoRepair = async () => {
    setRepairing(true);
    try {
      const res = await desktopApi.runPreflightRepair();
      setReport(res.report);
      window.dispatchEvent(new CustomEvent("kickoff:preflight-updated", { detail: res.report }));
      if (res.actions.length > 0) {
        toast.success(res.actions[0]);
      }
      if (res.warnings.length > 0) {
        toast.warning(res.warnings[0]);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Auto-repair failed.");
    } finally {
      setRepairing(false);
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    try {
      if (nativeBridge?.checkForUpdates) {
        const res = await nativeBridge.checkForUpdates(true);
        if (res.updateAvailable) {
          toast.info(`Updating to v${res.latestVersion} — Kickoff Hub will restart automatically.`);
        } else if (res.ok) {
          toast.success(`You are on the latest version (v${res.currentVersion}).`);
        } else {
          toast.error(res.error || "Could not check for updates.");
        }
      } else {
        toast.info("Auto-updater runs inside the installed Windows app.");
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleFixAction = (action?: string) => {
    if (action === "open_windows_security") {
      nativeBridge?.openWindowsSecurity?.("smartappcontrol");
      toast.info("Opening Windows Security -> App & browser control -> Smart App Control.");
    } else if (action === "repair") {
      handleAutoRepair();
    } else if (action === "close_eac_rl") {
      setOpen(false);
      setEacModalOpen(true);
    } else if (action === "setup_rlbot") {
      setOpen(false);
      setSetupModalOpen(true);
    } else if (action === "check_updates") {
      handleCheckUpdates();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl bg-[#0B0C10] border border-[#1E222E] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[#1E222E] flex items-center justify-between bg-[#0E1016]">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#D9FF3F]/10 border border-[#D9FF3F]/30 flex items-center justify-center text-[#D9FF3F]">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-fc text-sm tracking-[0.06em] text-white uppercase">
                      Preflight Engine & Update Log
                    </h2>
                    <span className="px-2 py-0.5 rounded bg-[#1A1F2C] border border-[#2A3142] text-[10px] font-bold text-[#D9FF3F] tabular-nums">
                      v{report?.appVersion || "3.1.0"}
                    </span>
                  </div>
                  <p className="text-xs text-[#8D96AA]">
                    Singleplayer & multiplayer health diagnostics · automatic self-updater
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8D96AA] hover:text-white hover:bg-[#191D28]"
                aria-label="Close diagnostics"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-5 pt-3 border-b border-[#1E222E] flex items-center justify-between bg-[#0B0C10]">
              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => setTab("diagnostics")}
                  className={`pb-2.5 text-xs font-fc tracking-[0.06em] uppercase border-b-2 transition-colors ${
                    tab === "diagnostics"
                      ? "border-[#D9FF3F] text-white"
                      : "border-transparent text-[#6D7588] hover:text-[#C4CBD9]"
                  }`}
                >
                  System Diagnostics
                </button>
                <button
                  type="button"
                  onClick={() => setTab("changelog")}
                  className={`pb-2.5 text-xs font-fc tracking-[0.06em] uppercase border-b-2 transition-colors flex items-center gap-1.5 ${
                    tab === "changelog"
                      ? "border-[#D9FF3F] text-white"
                      : "border-transparent text-[#6D7588] hover:text-[#C4CBD9]"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Update Log</span>
                </button>
              </div>

              <div className="pb-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCheckUpdates}
                  disabled={checkingUpdate}
                  className="h-7 px-2.5 rounded bg-[#161A24] hover:bg-[#1E2433] border border-[#283044] text-[11px] font-semibold text-[#C9D2E3] flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${checkingUpdate ? "animate-spin" : ""}`} />
                  <span>Check Updates</span>
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {tab === "diagnostics" ? (
                <>
                  {/* Overall Banner */}
                  <div
                    className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                      !report
                        ? "bg-[#11131A] border-white/10"
                        : report.healthy
                          ? "bg-emerald-500/10 border-emerald-500/30"
                          : report.smartAppControlBlocked
                            ? "bg-rose-500/10 border-rose-500/40"
                            : "bg-amber-500/10 border-amber-500/30"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {!report ? (
                        <RefreshCw className="w-5 h-5 text-[#D9FF3F] animate-spin shrink-0" />
                      ) : report.healthy ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                      ) : (
                        <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
                      )}
                      <div>
                        <div className="text-sm font-bold text-white">
                          {!report
                            ? "Running Preflight Scan..."
                            : report.healthy
                              ? "All Systems Ready for Singleplayer & Multiplayer"
                              : report.smartAppControlBlocked
                                ? "Windows Smart App Control Blocked RLBotServer.exe (Win32 4551)"
                                : `${report.failCount} Issue${report.failCount === 1 ? "" : "s"} Need Attention`}
                        </div>
                        <div className="text-xs text-[#A5AFC2]">
                          {report
                            ? `${report.passCount} passed · ${report.warnCount} warnings · ${report.failCount} blocked · scanned in ${report.totalDurationMs} ms`
                            : "Inspecting binaries, Windows Security, RLBot, UDP ports, and Cloudflare relay..."}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={runScan}
                        disabled={scanning}
                        className="h-8 px-3 rounded bg-[#171B26] hover:bg-[#222838] border border-[#2A3142] text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${scanning ? "animate-spin" : ""}`} />
                        <span>Re-Scan</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleAutoRepair}
                        disabled={repairing}
                        className="h-8 px-3 rounded bg-[#D9FF3F] hover:bg-[#E7FF75] text-[#090A0D] text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>{repairing ? "Repairing..." : "Auto-Repair"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Smart App Control Callout if detected */}
                  {report?.smartAppControlBlocked && (
                    <div className="p-3.5 rounded-lg bg-[#16121A] border border-rose-500/35 text-xs text-[#E2E8F0] space-y-2">
                      <div className="font-bold text-rose-300">
                        Why you saw "spawn UNKNOWN":
                      </div>
                      <p className="text-[#B8C1D1] leading-relaxed">
                        Windows 11 <strong>Smart App Control</strong> blocked{" "}
                        <code className="px-1 py-0.5 rounded bg-black/50 text-[#D9FF3F]">RLBotServer.exe</code>{" "}
                        (Win32 error 4551) because it is an unsigned open-source Rocket League bot server.
                        Re-downloading alone cannot clear a Smart App Control policy block — open{" "}
                        <strong>Windows Security → App &amp; browser control → Smart App Control</strong> to review
                        or disable it, then click <strong>Re-Scan</strong>.
                      </p>
                      <button
                        type="button"
                        onClick={() => handleFixAction("open_windows_security")}
                        className="h-7 px-3 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Windows Security</span>
                      </button>
                    </div>
                  )}

                  {/* Individual Checks */}
                  <div className="space-y-2">
                    {(report?.checks ?? []).map((chk) => (
                      <div
                        key={chk.id}
                        className="p-3.5 rounded-lg bg-[#11141C] border border-[#1E2330] flex items-start justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          {chk.status === "pass" ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                          ) : chk.status === "warn" ? (
                            <AlertTriangle className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                          ) : (
                            <XCircle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-white">{chk.title}</span>
                              <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#1A1F2C] text-[#8D96AA]">
                                {chk.category}
                              </span>
                              <span className="text-[10px] text-[#647087] tabular-nums">{chk.durationMs}ms</span>
                            </div>
                            <div
                              className={`text-xs font-semibold mt-0.5 ${
                                chk.status === "pass"
                                  ? "text-emerald-300"
                                  : chk.status === "warn"
                                    ? "text-amber-300"
                                    : "text-rose-300"
                              }`}
                            >
                              {chk.summary}
                            </div>
                            {chk.detail && (
                              <p className="text-[11px] text-[#8D96AA] mt-1 leading-relaxed break-words">
                                {chk.detail}
                              </p>
                            )}
                          </div>
                        </div>

                        {chk.fixAction && chk.fixLabel && (
                          <button
                            type="button"
                            onClick={() => handleFixAction(chk.fixAction)}
                            className="h-7 px-2.5 rounded bg-[#1C2230] hover:bg-[#262E40] border border-[#303A50] text-[11px] font-bold text-[#D9FF3F] shrink-0"
                          >
                            {chk.fixLabel}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  {changelog.map((rel, idx) => (
                    <div
                      key={rel.version}
                      className={`p-4 rounded-lg border ${
                        idx === 0
                          ? "bg-[#121620] border-[#D9FF3F]/35"
                          : "bg-[#10131B] border-[#1E2330]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-extrabold tabular-nums ${
                              idx === 0
                                ? "bg-[#D9FF3F] text-[#090A0D]"
                                : "bg-[#1B2030] text-[#CBD5E1]"
                            }`}
                          >
                            v{rel.version}
                          </span>
                          <span className="text-xs font-bold text-white">{rel.title}</span>
                        </div>
                        <span className="text-[11px] text-[#7A8499] tabular-nums shrink-0">
                          {rel.publishedAt}
                        </span>
                      </div>
                      <ul className="space-y-1.5 pl-4 list-disc text-xs text-[#B5BFCF]">
                        {rel.highlights.map((h, i) => (
                          <li key={i} className="leading-relaxed">
                            {h}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
