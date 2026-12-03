import { useState } from "react";
import {
  CheckCircle2,
  Cpu,
  FolderCheck,
  RefreshCw,
  ShieldCheck,
  Wifi,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { useHubStore } from "../store/hubStore";
import type { LauncherPlatform } from "../types/hub";

const PLATFORM_OPTIONS: Array<{
  id: LauncherPlatform;
  label: string;
  desc: string;
}> = [
  {
    id: "steam",
    label: "Steam",
    desc: "RLBot v5 native Steam No-EAC launcher (loads Steam profile & settings).",
  },
  {
    id: "epic",
    label: "Epic Games",
    desc: "RLBot v5 native Epic launcher (grabs auth token & launches offline -rlbot).",
  },
  {
    id: "heroic",
    label: "Heroic",
    desc: "Heroic Games Launcher with -noeac -rlbot flags.",
  },
  {
    id: "legendary",
    label: "Legendary",
    desc: "Legendary CLI launcher with -noeac -rlbot flags.",
  },
];

export function SettingsView() {
  const {
    displayName,
    setDisplayName,
    signalingUrl,
    setSignalingUrl,
    signalingConnected,
    installs,
    selectedPlatform,
    setSelectedInstall,
    useBakkesModOffline,
    setUseBakkesModOffline,
    autoLowPowerInMatch,
    setAutoLowPowerInMatch,
    safety,
    provisioning,
    hardware,
    refreshStatus,
    setSetupModalOpen,
  } = useHubStore();

  const [nameInput, setNameInput] = useState(displayName);
  const [urlInput, setUrlInput] = useState(signalingUrl);

  return (
    <div className="h-full overflow-y-auto px-8 py-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-300">
              Configuration & Zero-EAC Diagnostics
            </div>
            <h1 className="font-display text-4xl font-extrabold uppercase text-white">
              Hub Settings
            </h1>
          </div>
          <button
            type="button"
            onClick={refreshStatus}
            className="h-9 px-4 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-semibold text-white flex items-center gap-2 press-scale"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Re-scan System
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Card 1: RLBot v5 Platform Launcher (Steam & Epic Games — Zero EAC) */}
          <div className="rounded-2xl p-5 glass-panel space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <FolderCheck className="w-4 h-4 text-emerald-400" />
                <span>RLBot v5 Game Launcher (No-EAC)</span>
              </div>
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                RLBot Managed
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {PLATFORM_OPTIONS.map((opt) => {
                const selected = selectedPlatform === opt.id;
                const detected = installs.find((i) => i.platform === opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSelectedInstall(opt.id, detected?.exePath || "");
                      toast.success(`RLBot launcher set to ${opt.label} (No-EAC)`);
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors press-scale ${
                      selected
                        ? "bg-emerald-500/14 border-emerald-400/55"
                        : "bg-white/[0.03] border-white/10 hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold uppercase">
                      <span className="text-white">{opt.label}</span>
                      {selected && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                    </div>
                    <div className="text-[11px] text-slate-300 mt-1 leading-snug">{opt.desc}</div>
                    {detected && (
                      <div className="text-[10px] text-emerald-300 mt-1.5 font-semibold">
                        ✓ Installed on this PC
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Kickoff Hub delegates launching to <code className="text-sky-300">RLBotServer.exe</code>{" "}
              (never opening <code className="text-rose-300">RocketLeague_EAC.exe</code>). Tip for{" "}
              <strong className="text-white">Epic Games</strong>: add{" "}
              <code className="text-emerald-300">-noeac</code> under Epic Library → Rocket League →
              Manage → Launch Options so Epic never even flashes EAC during login token handoff.
            </p>
          </div>

          {/* Card 2: Profile & Friends Signaling Server */}
          <div className="rounded-2xl p-5 glass-panel space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Wifi className="w-4 h-4 text-sky-400" />
                <span>Friends & Squad Server</span>
              </div>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  signalingConnected
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-amber-500/20 text-amber-300"
                }`}
              >
                {signalingConnected ? "Connected" : "Disconnected"}
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Display Name
                </label>
                <div className="flex gap-2 mt-1">
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-lg bg-[#080C16] border border-white/12 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setDisplayName(nameInput);
                      toast.success("Updated display name.");
                    }}
                    className="px-3.5 h-9 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-semibold text-white"
                  >
                    Update
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Hub Signaling WebSocket URL
                </label>
                <div className="flex gap-2 mt-1">
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-lg bg-[#080C16] border border-white/12 text-xs font-mono-num text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSignalingUrl(urlInput);
                      toast.info("Reconnecting to Friends Signaling Server...");
                    }}
                    className="px-3.5 h-9 rounded-lg bg-[#D9FF3F] text-[#070A11] text-xs font-bold"
                  >
                    Connect
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                  Connected to your live free Cloudflare Workers Edge server by default. Every
                  teammate who opens Kickoff Hub connects here automatically.
                </p>
              </div>
            </div>
          </div>

          {/* Card 3: Low-PC Performance & Offline BakkesMod */}
          <div className="rounded-2xl p-5 glass-panel space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Zap className="w-4 h-4 text-[#D9FF3F]" />
              <span>Performance & Offline Add-Ons</span>
            </div>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-white">
                  Auto Eco Game Mode During Matches
                </div>
                <div className="text-[11px] text-slate-400">
                  Disables UI blur & animations whenever offline Rocket League launches (~0% GPU).
                </div>
              </div>
              <input
                type="checkbox"
                checked={autoLowPowerInMatch}
                onChange={(e) => setAutoLowPowerInMatch(e.target.checked)}
                className="w-4 h-4 accent-[#D9FF3F]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 pt-3 border-t border-white/8 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-white">
                  Auto-Start Non-EAC BakkesMod
                </div>
                <div className="text-[11px] text-slate-400">
                  Optional. Only opens during offline No-EAC sessions for custom workshop maps &
                  freeplay QoL.
                </div>
              </div>
              <input
                type="checkbox"
                checked={useBakkesModOffline}
                onChange={(e) => setUseBakkesModOffline(e.target.checked)}
                className="w-4 h-4 accent-[#D9FF3F]"
              />
            </label>

            <button
              type="button"
              onClick={() => setSetupModalOpen(true)}
              className="w-full h-9 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-semibold text-white"
            >
              Open Auto-Provisioner (RLBot / Botpack / BakkesMod)
            </button>
          </div>

          {/* Card 4: Live System Diagnostics */}
          <div className="rounded-2xl p-5 glass-panel space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Cpu className="w-4 h-4 text-emerald-400" />
              <span>Live System Diagnostics</span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-white/6">
                <span className="text-slate-400">CPU</span>
                <span className="font-mono-num text-white truncate max-w-[240px]">
                  {hardware ? `${hardware.logicalCores}T · ${hardware.cpuModel}` : "Scanning..."}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-white/6">
                <span className="text-slate-400">System RAM / Hub Footprint</span>
                <span className="font-mono-num text-emerald-300">
                  {hardware
                    ? `${hardware.totalRamGb} GB / ~${hardware.processMemoryMb} MB`
                    : "Scanning..."}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-white/6">
                <span className="text-slate-400">Zero-EAC Safety Check</span>
                <span
                  className={`font-semibold flex items-center gap-1 ${
                    safety.safeToLaunchOffline ? "text-emerald-300" : "text-rose-400"
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {safety.safeToLaunchOffline ? "PASS — Clean" : "BLOCKED — EAC Active"}
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-400">RLBot v5 Server Core</span>
                <span
                  className={`font-semibold ${
                    provisioning?.fastJoinReady ? "text-emerald-300" : "text-amber-300"
                  }`}
                >
                  {provisioning?.fastJoinReady ? "Installed & Ready" : "Not Installed (~6 MB)"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
