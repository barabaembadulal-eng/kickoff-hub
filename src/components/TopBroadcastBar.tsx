import {
  Cloud,
  Cpu,
  Download,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import type { HubTab } from "../types/hub";

const NAV_TABS: Array<{ id: HubTab; label: string }> = [
  { id: "home", label: "Home" },
  { id: "play", label: "Play & Vote" },
  { id: "pitch", label: "Tactical Pitch" },
  { id: "vault", label: "Bot Vault" },
];

export function TopBroadcastBar() {
  const {
    activeTab,
    setActiveTab,
    safety,
    provisioning,
    friends,
    squad,
    selectedTransport,
    setMatchConfig,
    setFriendsDrawerOpen,
    setSetupModalOpen,
    setEacModalOpen,
  } = useHubStore();

  const onlineFriends = friends.filter((f) => f.status !== "offline").length;
  const needsCoreSetup = provisioning && !provisioning.fastJoinReady;

  return (
    <header className="h-16 px-6 flex items-center justify-between border-b border-white/8 bg-[#070A11]/75 backdrop-blur-md shrink-0 z-30">
      {/* Left: Original Kickoff Hub Crest + Primary Tabs */}
      <div className="flex items-center gap-8 min-w-0">
        <button
          type="button"
          onClick={() => setActiveTab("home")}
          className="flex items-center gap-2.5 group press-scale focus:outline-none"
          aria-label="Kickoff Hub Home"
        >
          <span className="w-9 h-9 rounded-lg bg-[#101828] border border-white/15 flex items-center justify-center shadow-inner group-hover:border-[#D9FF3F]/50 transition-colors">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="9.5" stroke="#38BDF8" strokeWidth="1.75" opacity="0.85" />
              <path
                d="M7.5 14.5L12 8.5L16.5 14.5"
                stroke="#D9FF3F"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="15.5" r="1.8" fill="#D9FF3F" />
            </svg>
          </span>
          <div className="text-left leading-none">
            <div className="font-display text-lg font-bold tracking-wider uppercase text-white">
              Kickoff Hub
            </div>
            <div className="text-[10px] font-medium tracking-widest uppercase text-slate-400">
              Offline RLBot Arena
            </div>
          </div>
        </button>

        <nav className="flex items-center gap-1" aria-label="Primary Navigation">
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-4 py-2 text-sm font-medium rounded-md transition-colors press-scale ${
                  active ? "text-white" : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute left-3 right-3 -bottom-[15px] h-[2px] bg-[#D9FF3F] rounded-full shadow-[0_0_12px_#D9FF3F]" />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Right: Safety Shield + Engine Quick Switch + Setup + Friends */}
      <div className="flex items-center gap-2.5">
        {/* No-EAC Offline Safety Pill */}
        <button
          type="button"
          onClick={() => (safety.safeToLaunchOffline ? setActiveTab("settings") : setEacModalOpen(true))}
          className={`h-9 px-3 rounded-full text-xs font-semibold tracking-wide flex items-center gap-1.5 border transition-colors press-scale ${
            safety.safeToLaunchOffline
              ? "bg-emerald-500/12 border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/20"
              : "bg-rose-500/18 border-rose-400/50 text-rose-200 animate-pulse"
          }`}
          title="Strict Offline No-EAC Guard status"
        >
          {safety.safeToLaunchOffline ? (
            <>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>NO-EAC OFFLINE</span>
            </>
          ) : (
            <>
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
              <span>EAC ACTIVE — BLOCKED</span>
            </>
          )}
        </button>

        {/* Zero-CPU Cloud vs Private P2P Toggle */}
        <button
          type="button"
          onClick={() =>
            setMatchConfig({
              transport: selectedTransport === "rockethost" ? "p2p" : "rockethost",
            })
          }
          className="h-9 px-3 rounded-full text-xs font-medium bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center gap-1.5 transition-colors press-scale"
          title="Switch between RocketHost Cloud (0% local bot CPU) and Private P2P Tunnel"
        >
          {selectedTransport === "rockethost" ? (
            <>
              <Cloud className="w-3.5 h-3.5 text-sky-400" />
              <span>Cloud Bots</span>
              <span className="text-[10px] font-mono-num text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded">
                0% CPU
              </span>
            </>
          ) : (
            <>
              <Cpu className="w-3.5 h-3.5 text-violet-400" />
              <span>Private P2P</span>
            </>
          )}
        </button>

        {/* Auto-Provisioner Button */}
        <button
          type="button"
          onClick={() => setSetupModalOpen(true)}
          className={`h-9 px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 border transition-colors press-scale ${
            needsCoreSetup
              ? "bg-[#D9FF3F] text-[#070A11] border-[#D9FF3F] hover:bg-[#e5ff70]"
              : "bg-white/5 text-slate-300 border-white/10 hover:bg-white/10 hover:text-white"
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>{needsCoreSetup ? "Finish Setup" : "Deps"}</span>
        </button>

        {/* Friends & Squad Drawer Pill */}
        <button
          type="button"
          onClick={() => setFriendsDrawerOpen(true)}
          className="h-9 px-3.5 rounded-full text-xs font-semibold bg-white/8 hover:bg-white/14 border border-white/12 text-white flex items-center gap-2 transition-colors press-scale"
        >
          <Users className="w-3.5 h-3.5 text-sky-400" />
          <span className="tabular-nums">
            {squad ? `Squad ${squad.members.length}/6` : `Friends (${onlineFriends})`}
          </span>
          <span
            className={`w-2 h-2 rounded-full ${
              onlineFriends > 0 || squad ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-slate-500"
            }`}
          />
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("settings")}
          aria-label="Settings and Diagnostics"
          className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors press-scale ${
            activeTab === "settings"
              ? "bg-white/15 border-white/30 text-white"
              : "bg-white/5 border-white/10 text-slate-400 hover:text-white hover:bg-white/10"
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
