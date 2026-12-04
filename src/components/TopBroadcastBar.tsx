import { motion } from "motion/react";
import { Download, Settings, ShieldAlert, Users } from "lucide-react";
import { useHubStore } from "../store/hubStore";
import type { HubTab } from "../types/hub";

const NAV_TABS: Array<{ id: HubTab; label: string }> = [
  { id: "match", label: "PLAY" },
  { id: "garage", label: "GARAGE" },
];

export function TopBroadcastBar() {
  const {
    activeTab,
    setActiveTab,
    safety,
    selectedTransport,
    provisioning,
    latestVersions,
    squad,
    friends,
    setFriendsDrawerOpen,
    setSetupModalOpen,
    setSettingsModalOpen,
    setEacModalOpen,
  } = useHubStore();

  const onlineFriends = friends.filter((f) => f.status !== "offline").length;
  const needsSetup = !provisioning || !provisioning.fastJoinReady;
  const updateCount = (provisioning?.components ?? []).filter((c) => {
    const latest = latestVersions[c.id]?.latestVersion;
    if (!c.installed || !latest) return false;
    return !c.version || c.version === "installed" || c.version === "detected" || c.version !== latest;
  }).length;

  return (
    <header className="h-14 px-6 flex items-center justify-between border-b border-[#1E222E] bg-[#0B0C10] shrink-0 z-30">
      {/* Left: Stark FC27 Brand + Clean 2-Screen Underline Tabs */}
      <div className="flex items-center gap-10 h-full">
        <button
          type="button"
          onClick={() => setActiveTab("match")}
          className="flex items-center gap-2.5 focus:outline-none press-scale"
          aria-label="Kickoff Hub"
        >
          <span className="w-2.5 h-6 bg-[#D9FF3F] block" />
          <span className="font-fc text-lg text-white tracking-[-0.03em]">KICKOFF</span>
        </button>

        <nav className="flex items-center gap-7 h-full" aria-label="Main Navigation">
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative h-full flex items-center font-fc text-sm tracking-[0.04em] transition-colors ${
                  active ? "text-white" : "text-[#6D7588] hover:text-[#C4CBD9]"
                }`}
              >
                <span>{tab.label}</span>
                {active && (
                  <motion.span
                    layoutId="topNavUnderline"
                    transition={{ type: "spring", stiffness: 520, damping: 40 }}
                    className="absolute left-0 right-0 bottom-0 h-[3px] bg-[#D9FF3F]"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Right: Quiet, Disciplined Utility Controls */}
      <div className="flex items-center gap-2">
        {!safety.safeToLaunchOffline ? (
          <button
            type="button"
            onClick={() => setEacModalOpen(true)}
            className="h-8 px-3 rounded bg-rose-600 text-white text-xs font-semibold flex items-center gap-1.5 press-scale"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Close EAC RL</span>
          </button>
        ) : selectedTransport === "p2p" ? (
          <div
            className="hidden md:flex items-center gap-2 px-2.5 h-8 text-[11px] font-medium text-[#8B94A7]"
            title="100% Private Local/Encrypted Host — Hidden from BakkesMod & RLLobby. Zero strangers can join."
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>No-EAC · Private</span>
          </div>
        ) : (
          <div
            className="hidden md:flex items-center gap-2 px-2.5 h-8 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] font-medium text-amber-300"
            title="RocketHost Cloud auto-lists matches on BakkesMod's public RLLobby browser — switch to Private Host to block strangers."
          >
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            <span>Public Cloud (Open)</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setSetupModalOpen(true)}
          className={`h-8 px-3 rounded text-xs font-medium flex items-center gap-1.5 border transition-colors press-scale ${
            needsSetup
              ? "bg-[#D9FF3F] border-[#D9FF3F] text-[#090A0D] font-semibold"
              : updateCount > 0
                ? "bg-[#151821] border-amber-400/50 text-amber-200 hover:bg-[#1C202C]"
                : "bg-[#151821] border-[#252A38] text-[#D7DCE7] hover:bg-[#1C202C]"
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>{updateCount > 0 ? `Packages (${updateCount})` : "Packages"}</span>
        </button>

        <button
          type="button"
          onClick={() => setFriendsDrawerOpen(true)}
          className="h-8 px-3 rounded bg-[#151821] hover:bg-[#1C202C] border border-[#252A38] text-xs font-medium text-[#E6EBF5] flex items-center gap-2 transition-colors press-scale"
        >
          <Users className="w-3.5 h-3.5 text-[#8B94A7]" />
          <span>{squad ? `Squad ${squad.members.length}/6` : "Squad"}</span>
          {onlineFriends > 0 && (
            <span className="font-mono-num text-[10px] text-[#D9FF3F]">{onlineFriends}</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          className="h-8 w-8 rounded bg-[#151821] hover:bg-[#1C202C] border border-[#252A38] flex items-center justify-center text-[#8B94A7] hover:text-white transition-colors press-scale"
          aria-label="Settings"
          title="Settings (Steam/Epic, Profile, BakkesMod)"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
