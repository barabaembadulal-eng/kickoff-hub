import { motion } from "motion/react";
import {
  CarFront,
  Cloud,
  Cpu,
  Download,
  Lock,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Users,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import type { HubTab } from "../types/hub";

const NAV_TABS: Array<{ id: HubTab; label: string; icon: typeof Swords }> = [
  { id: "match", label: "MATCH", icon: Swords },
  { id: "garage", label: "GARAGE", icon: CarFront },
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
    setSettingsModalOpen,
    setEacModalOpen,
  } = useHubStore();

  const onlineFriends = friends.filter((f) => f.status !== "offline").length;
  const needsCoreSetup = provisioning && !provisioning.fastJoinReady;

  return (
    <header className="h-16 px-6 flex items-center justify-between border-b border-white/[0.07] bg-[#06080E]/85 backdrop-blur-md shrink-0 z-30">
      {/* Left: Bold FC27 Brand Wordmark + Minimal 2-Screen Switcher */}
      <div className="flex items-center gap-8 min-w-0">
        <button
          type="button"
          onClick={() => setActiveTab("match")}
          className="flex items-center gap-3 group press-scale focus:outline-none"
          aria-label="Kickoff Hub"
        >
          <span className="w-9 h-9 rounded-lg bg-[#D9FF3F] text-[#06080E] flex items-center justify-center shadow-[0_0_24px_-6px_rgba(217,255,63,0.75)]">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M5 17L12 5L19 17"
                stroke="#06080E"
                strokeWidth="3.2"
                strokeLinecap="square"
                strokeLinejoin="miter"
              />
              <circle cx="12" cy="17.5" r="2.2" fill="#06080E" />
            </svg>
          </span>
          <div className="text-left">
            <div className="font-fc text-[17px] tracking-[-0.03em] text-white leading-none">
              KICKOFF
            </div>
            <div className="text-[9px] font-semibold tracking-[0.22em] uppercase text-slate-400 mt-0.5">
              PRIVATE RLBOT ARENA
            </div>
          </div>
        </button>

        {/* Minimalist 2-Screen Pill Navigation with spring layoutId */}
        <nav
          className="flex items-center p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]"
          aria-label="Primary Screens"
        >
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-5 py-2 rounded-lg text-xs font-fc tracking-[0.04em] flex items-center gap-2 transition-colors press-scale ${
                  active ? "text-[#06080E]" : "text-slate-400 hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="activeNavPill"
                    transition={{ type: "spring", stiffness: 520, damping: 38 }}
                    className="absolute inset-0 rounded-lg bg-[#D9FF3F] shadow-[0_0_20px_-4px_rgba(217,255,63,0.55)]"
                  />
                )}
                <Icon className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Right: Clean Utility Cluster */}
      <div className="flex items-center gap-2">
        {/* Zero-EAC & Private Lock Status */}
        <button
          type="button"
          onClick={() => (safety.safeToLaunchOffline ? setSettingsModalOpen(true) : setEacModalOpen(true))}
          className={`h-9 px-3 rounded-lg text-[11px] font-semibold tracking-wider uppercase flex items-center gap-1.5 border transition-colors press-scale ${
            safety.safeToLaunchOffline
              ? "bg-emerald-500/10 border-emerald-400/25 text-emerald-300 hover:bg-emerald-500/18"
              : "bg-rose-500/20 border-rose-400/50 text-rose-200 animate-pulse"
          }`}
          title="Strict Offline No-EAC Guard & Private Password-Locked Match"
        >
          {safety.safeToLaunchOffline ? (
            <>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden lg:inline">NO-EAC</span>
              <span className="text-emerald-500/50 hidden lg:inline">•</span>
              <Lock className="w-3 h-3 text-emerald-400 hidden lg:inline" />
              <span className="hidden xl:inline">PRIVATE</span>
            </>
          ) : (
            <>
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
              <span>EAC BLOCKED</span>
            </>
          )}
        </button>

        {/* Cloud vs Local Quick Engine Switch */}
        <button
          type="button"
          onClick={() =>
            setMatchConfig({
              transport: selectedTransport === "rockethost" ? "p2p" : "rockethost",
            })
          }
          className="h-9 px-3 rounded-lg text-[11px] font-semibold tracking-wide flex items-center gap-1.5 bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.09] text-slate-200 transition-colors press-scale"
          title="Switch between RocketHost Cloud (0% CPU) and Private Local LAN"
        >
          {selectedTransport === "rockethost" ? (
            <>
              <Cloud className="w-3.5 h-3.5 text-sky-400" />
              <span>Cloud</span>
            </>
          ) : (
            <>
              <Cpu className="w-3.5 h-3.5 text-amber-400" />
              <span>Local</span>
            </>
          )}
        </button>

        {/* Setup / Updates */}
        <button
          type="button"
          onClick={() => setSetupModalOpen(true)}
          className={`h-9 px-3 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 border transition-colors press-scale ${
            needsCoreSetup
              ? "bg-[#D9FF3F]/15 border-[#D9FF3F]/45 text-[#D9FF3F] hover:bg-[#D9FF3F]/25"
              : "bg-white/[0.04] border-white/[0.09] text-slate-300 hover:bg-white/[0.09] hover:text-white"
          }`}
          title="Download & Update RLBot v5, Botpack & BakkesMod"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{needsCoreSetup ? "Setup" : "Deps"}</span>
        </button>

        {/* Friends & Squad Drawer */}
        <button
          type="button"
          onClick={() => setFriendsDrawerOpen(true)}
          className="h-9 px-3.5 rounded-lg text-[11px] font-semibold flex items-center gap-2 bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.1] text-white transition-colors press-scale"
          title="Squad & Friends (Tab)"
        >
          <Users className="w-3.5 h-3.5 text-[#D9FF3F]" />
          <span>{squad ? `Squad ${squad.members.length}/6` : "Squad"}</span>
          {onlineFriends > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono-num bg-emerald-500/20 text-emerald-300">
              {onlineFriends}
            </span>
          )}
        </button>

        {/* Settings Modal Button */}
        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          className="h-9 w-9 rounded-lg flex items-center justify-center border bg-white/[0.04] border-white/[0.09] text-slate-300 hover:text-white hover:bg-white/[0.09] transition-colors press-scale"
          aria-label="Settings"
          title="Platform (Steam/Epic), Profile & Server Settings"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
