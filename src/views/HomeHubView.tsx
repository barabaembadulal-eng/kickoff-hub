import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Cpu,
  Download,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  Users,
} from "lucide-react";
import { ARENA_PRESETS, computeMatchLineup, DIFFICULTY_PROFILES } from "../lib/catalog";
import { useHubStore } from "../store/hubStore";
import type { TeamSlot } from "../types/hub";

export function HomeHubView() {
  const {
    displayName,
    profile,
    friends,
    squad,
    selectedMode,
    selectedDifficulty,
    selectedHardSubTier,
    selectedArena,
    selectedTransport,
    fillTeammateBots,
    provisioning,
    safety,
    rocketHostServers,
    selectedRocketHostServer,
    launching,
    launchMessage,
    setActiveTab,
    setFriendsDrawerOpen,
    setSetupModalOpen,
    setMatchConfig,
    createSquad,
    launchOfflineMatch,
  } = useHubStore();

  const [slide, setSlide] = useState(0);

  const humans = squad
    ? squad.members.map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        avatarColor: m.avatarColor,
        team: m.team,
      }))
    : [
        {
          userId: profile?.userId || "local",
          displayName,
          avatarColor: "#38BDF8",
          team: "blue" as TeamSlot,
        },
      ];

  const lineup = computeMatchLineup({
    mode: selectedMode,
    difficulty: selectedDifficulty,
    hardSubTier: selectedHardSubTier,
    transport: selectedTransport,
    humans,
    fillTeammateBots,
  });

  const diff = DIFFICULTY_PROFILES[selectedDifficulty];
  const arena = ARENA_PRESETS.find((a) => a.upk === selectedArena) || ARENA_PRESETS[0];
  const onlineFriends = friends.filter((f) => f.status !== "offline");
  const activeServer = rocketHostServers.find((s) => s.address === selectedRocketHostServer);

  const spotlightCards = [
    {
      tag: `${selectedMode.toUpperCase()} • ${diff.label}`,
      title: lineup.summaryLabel,
      subtitle: `${arena.name} · ${selectedTransport === "rockethost" ? "RocketHost Cloud (0% Bot CPU)" : "Private Encrypted P2P"}`,
      bots: lineup.orangeBots,
      accent: diff.accentHex,
      ctaLabel: "Open Tactical Pitch",
      onClick: () => setActiveTab("pitch"),
    },
    {
      tag: "POPULAR DRILL",
      title: "3v3 Squad vs 3 Hard Bots",
      subtitle: "Team up with 2 friends on Blue vs 3 GC/SSL neural-network opponents.",
      bots: ["Nexto", "Ripple v1.1", "Wisp v2"],
      accent: "#F43F5E",
      ctaLabel: "Load 3v3 vs 3 Hard Bots",
      onClick: () => {
        setMatchConfig({ mode: "3v3", difficulty: "hard", hardSubTier: "gc" });
        setActiveTab("pitch");
      },
    },
    {
      tag: "ZERO-BLOAT ENGINE",
      title: activeServer
        ? `Cloud Server ${activeServer.location} (${activeServer.latencyMs ?? "--"} ms)`
        : "RocketHost Dedicated Cloud",
      subtitle: "Runs all bots off your PC for maximum FPS and zero 922 MB download wait.",
      bots: ["Opti", "Nexto", "Necto"],
      accent: "#38BDF8",
      ctaLabel: "Browse Bot Vault",
      onClick: () => setActiveTab("vault"),
    },
  ];

  const currentCard = spotlightCards[slide];

  return (
    <div className="h-full flex items-center justify-center px-8 py-6 overflow-y-auto">
      <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* LEFT COLUMN (7 cols — Asymmetric Broadcast Focal Panel) */}
        <section className="lg:col-span-7 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-sky-300">
              <span className="w-2 h-2 rounded-full bg-[#D9FF3F]" />
              <span>
                {squad
                  ? `Active Squad ${squad.inviteCode} • ${squad.members.length} Online`
                  : "Offline Training Session • Zero Anti-Cheat"}
              </span>
            </div>
            <h1 className="font-display text-5xl sm:text-6xl font-extrabold uppercase leading-[0.95] text-white text-balance">
              {selectedMode.toUpperCase()} · {diff.rankLabel}
            </h1>
            <p className="text-sm text-slate-300 max-w-xl leading-relaxed">
              {lineup.summaryLabel} on <span className="text-white font-medium">{arena.name}</span>.
              Launches <code className="text-emerald-300 text-xs">RocketLeague.exe -noeac -rlbot</code>{" "}
              directly—Easy Anti-Cheat and online servers are never touched.
            </p>
          </div>

          {/* Fixture Strip (Blue Squad vs Orange Bots) */}
          <div className="flex items-center gap-5 py-2">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center font-display text-xl font-bold text-sky-300">
                BLU
              </div>
              <div>
                <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                  Your Side
                </div>
                <div className="text-sm font-semibold text-white">
                  {lineup.blueHumans.length} Human{lineup.blueHumans.length > 1 ? "s" : ""}
                  {lineup.blueBots.length > 0
                    ? ` + ${lineup.blueBots.length} Bot${lineup.blueBots.length > 1 ? "s" : ""}`
                    : ""}
                </div>
              </div>
            </div>

            <div className="font-display text-xl font-bold text-slate-500">VS</div>

            <div className="flex items-center gap-3">
              <div
                className="w-11 h-11 rounded-xl border flex items-center justify-center font-display text-xl font-bold"
                style={{
                  backgroundColor: `${diff.accentHex}1F`,
                  borderColor: `${diff.accentHex}55`,
                  color: diff.accentHex,
                }}
              >
                BOT
              </div>
              <div>
                <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                  {diff.label} Opponents
                </div>
                <div className="text-sm font-semibold text-white">
                  {lineup.orangeBots.length}× {lineup.orangeBots[0] || "Bots"}
                </div>
              </div>
            </div>
          </div>

          {/* Primary Launch & Vote Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={launching}
              onClick={launchOfflineMatch}
              className="h-12 px-7 rounded-xl bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#070A11] font-bold text-sm uppercase tracking-wider flex items-center gap-2.5 shadow-[0_0_28px_rgba(217,255,63,0.28)] press-scale disabled:opacity-60"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{launching ? launchMessage || "Launching..." : "Launch Offline Match"}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("play")}
              className="h-12 px-5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/14 text-white font-semibold text-sm flex items-center gap-2 press-scale"
            >
              <Swords className="w-4 h-4 text-sky-400" />
              <span>Vote Mode & Difficulty</span>
            </button>
          </div>

          {/* Luminous Broadcast Status Pill (Ref 3 signature element) */}
          <button
            type="button"
            onClick={() => {
              if (provisioning && !provisioning.fastJoinReady) setSetupModalOpen(true);
              else if (!squad) createSquad();
              else setActiveTab("play");
            }}
            className="w-full max-w-xl h-12 px-4 rounded-xl bg-gradient-to-r from-[#2D4578]/85 via-[#3D4B82]/75 to-[#6E6799]/55 border border-white/20 hover:border-white/35 flex items-center justify-between text-left transition-all press-scale shadow-lg"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                {provisioning && !provisioning.fastJoinReady ? (
                  <Download className="w-3.5 h-3.5 text-[#D9FF3F]" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#D9FF3F]" />
                )}
              </span>
              <span className="text-sm font-semibold text-white truncate">
                {provisioning && !provisioning.fastJoinReady
                  ? "First-Run Setup: Install 6 MB RLBot v5 Server Core to Play"
                  : squad
                    ? `Squad ${squad.inviteCode} Active — Vote 1v1 / 2v2 / 3v3 with Friends`
                    : "Start a Friend Squad — Vote Modes & Play 3v3 vs 3 Bots"}
              </span>
            </div>
            <ArrowRight className="w-4 h-4 text-white/80 shrink-0" />
          </button>

          {/* Clean Hairline Action Stack (Ref 3 bottom list) */}
          <div className="max-w-xl divide-y divide-white/8 border-t border-white/8 pt-1">
            <button
              type="button"
              onClick={() => setFriendsDrawerOpen(true)}
              className="w-full py-3 flex items-center justify-between text-sm text-slate-300 hover:text-white transition-colors group"
            >
              <span className="flex items-center gap-3">
                <Users className="w-4 h-4 text-slate-400 group-hover:text-sky-400" />
                <span>
                  {onlineFriends.length > 0
                    ? `${onlineFriends.length} Friend${onlineFriends.length > 1 ? "s" : ""} Online in Kickoff Hub`
                    : "Open Friends & Squad Drawer (Share Your Friend Code)"}
                </span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-white" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("pitch")}
              className="w-full py-3 flex items-center justify-between text-sm text-slate-300 hover:text-white transition-colors group"
            >
              <span className="flex items-center gap-3">
                {selectedTransport === "rockethost" ? (
                  <Cloud className="w-4 h-4 text-slate-400 group-hover:text-emerald-400" />
                ) : (
                  <Cpu className="w-4 h-4 text-slate-400 group-hover:text-violet-400" />
                )}
                <span>Tactical Pitch — Customize Slots, Arena & 3v3 vs 3 Bots</span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-white" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              className="w-full py-3 flex items-center justify-between text-sm text-slate-300 hover:text-white transition-colors group"
            >
              <span className="flex items-center gap-3">
                {safety.safeToLaunchOffline ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                )}
                <span>
                  Offline Guard:{" "}
                  {safety.safeToLaunchOffline
                    ? "Verified No-EAC (Zero Online Mode Risk)"
                    : "Action Required — Online RL Detected"}
                </span>
              </span>
              {safety.safeToLaunchOffline ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-rose-400" />
              )}
            </button>
          </div>
        </section>

        {/* RIGHT COLUMN (5 cols — Broadcast Hero Spotlight Card with Carousel Dots) */}
        <section className="lg:col-span-5 space-y-3">
          <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#0D1424] min-h-[430px] flex flex-col justify-between p-6 shadow-2xl">
            {/* Procedural Geometric Soccar Stadium Spotlight SVG (Original art, 0 KB external images) */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
              viewBox="0 0 420 440"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
            >
              <defs>
                <radialGradient id="spotGlow" cx="65%" cy="22%" r="68%">
                  <stop offset="0%" stopColor={currentCard.accent} stopOpacity="0.32" />
                  <stop offset="60%" stopColor="#0D162A" stopOpacity="0.1" />
                  <stop offset="100%" stopColor="#070A11" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="420" height="440" fill="url(#spotGlow)" />
              {/* Stylized isometric arena geometry */}
              <g stroke="rgba(255,255,255,0.09)" strokeWidth="1.2" fill="none">
                <polygon points="40,260 210,170 380,260 210,350" />
                <line x1="125" y1="215" x2="295" y2="305" />
                <ellipse cx="210" cy="260" rx="46" ry="24" />
                <circle cx="210" cy="260" r="5" fill={currentCard.accent} opacity="0.9" />
              </g>
              {/* Boost-pad nodes */}
              <circle cx="110" cy="260" r="3" fill="#38BDF8" opacity="0.7" />
              <circle cx="310" cy="260" r="3" fill="#FB923C" opacity="0.7" />
              <circle cx="210" cy="202" r="3" fill="#D9FF3F" opacity="0.6" />
              <circle cx="210" cy="318" r="3" fill="#D9FF3F" opacity="0.6" />
            </svg>

            {/* Top Tag Row */}
            <div className="relative z-10 flex items-center justify-between">
              <span className="text-xs font-mono-num uppercase tracking-wider text-slate-300">
                Kickoff Broadcast
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[#D9FF3F] text-[#070A11] text-[11px] font-extrabold uppercase tracking-wider">
                {currentCard.tag}
              </span>
            </div>

            {/* Bottom Content over Dark Gradient Scrim */}
            <div className="relative z-10 space-y-4 pt-24">
              <div className="space-y-1.5">
                <h2 className="font-display text-3xl font-bold uppercase text-white leading-tight">
                  {currentCard.title}
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">{currentCard.subtitle}</p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {currentCard.bots.map((bot, idx) => (
                  <span
                    key={`${bot}-${idx}`}
                    className="px-2.5 py-1 rounded-md bg-white/8 border border-white/12 text-xs font-medium text-slate-100"
                  >
                    {bot}
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={currentCard.onClick}
                className="w-full h-10 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-bold uppercase tracking-wider text-white flex items-center justify-center gap-2 press-scale"
              >
                <span>{currentCard.ctaLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Pagination Dots (Ref 3) */}
          <div className="flex items-center justify-center gap-2">
            {spotlightCards.map((c, idx) => (
              <button
                key={c.title}
                type="button"
                onClick={() => setSlide(idx)}
                aria-label={`Spotlight slide ${idx + 1}`}
                className={`h-2 rounded-full transition-all ${
                  idx === slide ? "w-6 bg-[#D9FF3F]" : "w-2 bg-white/25 hover:bg-white/45"
                }`}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
