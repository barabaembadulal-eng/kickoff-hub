import { useState } from "react";
import {
  Cloud,
  Cpu,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Users,
} from "lucide-react";
import {
  ARENA_PRESETS,
  computeMatchLineup,
  DIFFICULTY_PROFILES,
} from "../lib/catalog";
import { useHubStore } from "../store/hubStore";
import type { GameMode, TeamSlot } from "../types/hub";

export function TacticalPitchView() {
  const {
    displayName,
    profile,
    squad,
    selectedMode,
    selectedDifficulty,
    selectedHardSubTier,
    selectedArena,
    selectedTransport,
    fillTeammateBots,
    customBlueBots,
    customOrangeBots,
    setMatchConfig,
    safety,
    hardware,
    selectedPlatform,
    setSelectedInstall,
    rocketHostServers,
    selectedRocketHostServer,
    setSelectedRocketHostServer,
    rocketHostBots,
    localBots,
    launching,
    launchMessage,
    inOfflineMatch,
    refreshCloudServers,
    launchOfflineMatch,
    stopOfflineMatch,
    toggleReady,
    setMemberTeam,
  } = useHubStore();

  const [editingSlot, setEditingSlot] = useState<{ team: "blue" | "orange"; idx: number } | null>(
    null
  );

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
    customBlueBots: customBlueBots.length ? customBlueBots : undefined,
    customOrangeBots: customOrangeBots.length ? customOrangeBots : undefined,
    liveCloudBots: rocketHostBots,
  });

  const diff = DIFFICULTY_PROFILES[selectedDifficulty];
  const activeServer = rocketHostServers.find((s) => s.address === selectedRocketHostServer);

  const availableBotNames =
    selectedTransport === "rockethost"
      ? rocketHostBots.length > 0
        ? rocketHostBots.map((b) => b.name)
        : ["Ordis", "Kilobyte", "Daizen", "Taipan", "Astra", "Wisp", "Kiyo-v3.0", "Zeus", "Vortex", "RocketLM", "Hyperion", "Vora"]
      : localBots.length > 0
        ? localBots.map((b) => b.name)
        : ["Element", "Necto", "Nexto", "Ripple v1.1", "SeerV6", "Fury", "Ducky", "Byte"];

  const handleAssignBot = (botName: string) => {
    if (!editingSlot) return;
    if (editingSlot.team === "blue") {
      const next = [...lineup.blueBots];
      next[editingSlot.idx] = botName;
      setMatchConfig({ customBlueBots: next });
    } else {
      const next = [...lineup.orangeBots];
      next[editingSlot.idx] = botName;
      setMatchConfig({ customOrangeBots: next });
    }
    setEditingSlot(null);
  };

  // Pitch slot coordinates (Blue on left, Orange on right)
  const blueSlots = [
    ...lineup.blueHumans.map((h) => ({ kind: "human" as const, name: h.displayName, color: h.avatarColor })),
    ...lineup.blueBots.map((b, i) => ({ kind: "bot" as const, name: b, botIdx: i })),
  ];
  const orangeSlots = [
    ...lineup.orangeHumans.map((h) => ({ kind: "human" as const, name: h.displayName, color: h.avatarColor })),
    ...lineup.orangeBots.map((b, i) => ({ kind: "bot" as const, name: b, botIdx: i })),
  ];

  const getYPositions = (count: number) =>
    count <= 1 ? [50] : count === 2 ? [32, 68] : [22, 50, 78];

  const myMember = squad?.members.find((m) => m.userId === profile?.userId);

  return (
    <div className="h-full overflow-y-auto px-7 py-5">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT RAIL (3 cols — Match & Rules Control, Ref 1 + Ref 6) */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="rounded-2xl p-4 glass-panel space-y-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Match Format
              </div>
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                {(["1v1", "2v2", "3v3"] as GameMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMatchConfig({ mode: m })}
                    className={`h-9 rounded-lg text-xs font-extrabold uppercase press-scale transition-colors ${
                      selectedMode === m
                        ? "bg-[#D9FF3F] text-[#070A11]"
                        : "bg-white/6 text-slate-300 hover:bg-white/12"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Bot Rank Tier
              </div>
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                {(["easy", "medium", "hard"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setMatchConfig({ difficulty: t })}
                    className={`h-9 rounded-lg text-[11px] font-bold uppercase press-scale transition-colors ${
                      selectedDifficulty === t
                        ? "bg-white text-[#070A11]"
                        : "bg-white/6 text-slate-300 hover:bg-white/12"
                    }`}
                  >
                    {t === "easy" ? "Diamond" : t === "medium" ? "Champ" : "GC/SSL"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="arena-select"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
              >
                Arena
              </label>
              <select
                id="arena-select"
                value={selectedArena}
                onChange={(e) => setMatchConfig({ arena: e.target.value })}
                className="mt-1.5 w-full h-9 px-3 rounded-lg bg-[#090E19] border border-white/14 text-xs text-white focus:outline-none focus:border-[#D9FF3F]"
              >
                {ARENA_PRESETS.map((a) => (
                  <option key={a.upk} value={a.upk}>
                    {a.name} — {a.atmosphere}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                RLBot Launcher (Steam / Epic)
              </div>
              <div className="grid grid-cols-2 gap-1.5 mt-2">
                {(
                  [
                    { id: "steam", label: "Steam" },
                    { id: "epic", label: "Epic Games" },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedInstall(p.id)}
                    className={`h-8 rounded-lg text-[11px] font-bold uppercase press-scale transition-colors ${
                      selectedPlatform === p.id
                        ? "bg-emerald-400 text-[#070A11]"
                        : "bg-white/6 text-slate-300 hover:bg-white/12"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Teammate Bot Fill Toggle (lets 2 friends play 2v3 handicap OR 2+1 AI vs 3 Bots) */}
            <label className="flex items-center justify-between gap-2 pt-2 border-t border-white/8 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-white">Fill Teammate Bots</div>
                <div className="text-[11px] text-slate-400">
                  Off = play outnumbered (e.g. 2v3)
                </div>
              </div>
              <input
                type="checkbox"
                checked={fillTeammateBots}
                onChange={(e) => setMatchConfig({ fillTeammateBots: e.target.checked })}
                className="w-4 h-4 accent-[#D9FF3F]"
              />
            </label>

            {squad && (
              <div className="pt-2 border-t border-white/8 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 font-semibold uppercase">Your Team</span>
                  <div className="flex gap-1">
                    {(["blue", "orange"] as const).map((tm) => (
                      <button
                        key={tm}
                        type="button"
                        onClick={() => setMemberTeam(tm)}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                          myMember?.team === tm
                            ? tm === "blue"
                              ? "bg-sky-500 text-[#070A11]"
                              : "bg-orange-400 text-[#070A11]"
                            : "bg-white/8 text-slate-300"
                        }`}
                      >
                        {tm}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleReady}
                  className={`w-full h-9 rounded-lg text-xs font-bold uppercase tracking-wider press-scale ${
                    myMember?.ready
                      ? "bg-emerald-500/20 border border-emerald-400/40 text-emerald-300"
                      : "bg-white/10 hover:bg-white/16 text-white"
                  }`}
                >
                  {myMember?.ready ? "Ready ✓" : "Mark Ready"}
                </button>
              </div>
            )}
          </div>

          {/* Anti-Despawn & Rules Summary */}
          <div className="rounded-2xl p-4 glass-panel text-xs text-slate-300 space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Match Safeguards
            </div>
            <div className="flex justify-between">
              <span>Match Length</span>
              <span className="font-mono-num text-white">5:00</span>
            </div>
            <div className="flex justify-between">
              <span>Demo Anti-Despawn</span>
              <span className="font-mono-num text-emerald-300">PlayerCount8</span>
            </div>
            <div className="flex justify-between">
              <span>RLBot Spawn Mode</span>
              <span className="font-mono-num text-sky-300">ContinueAndSpawn</span>
            </div>
          </div>
        </aside>

        {/* CENTER FOCAL POINT (6 cols — Perspective Soccar Pitch + Formation Slots, Ref 1) */}
        <section className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl p-5 glass-panel space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  Tactical Formation
                </div>
                <h2 className="font-display text-3xl font-extrabold uppercase text-white leading-none">
                  {lineup.summaryLabel}
                </h2>
              </div>
              <span
                className="px-3 py-1 rounded-full text-xs font-bold uppercase border"
                style={{
                  color: diff.accentHex,
                  borderColor: `${diff.accentHex}55`,
                  backgroundColor: `${diff.accentHex}18`,
                }}
              >
                {diff.rankLabel}
              </span>
            </div>

            {/* Interactive Dark-Obsidian Soccar Arena Blueprint */}
            <div className="relative w-full aspect-[16/10] rounded-xl overflow-hidden border border-white/12 bg-[#07101C]">
              <svg
                className="absolute inset-0 w-full h-full"
                viewBox="0 0 640 400"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="pitchFloor" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#0C243D" stopOpacity="0.85" />
                    <stop offset="50%" stopColor="#0A1926" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#351C10" stopOpacity="0.82" />
                  </linearGradient>
                </defs>
                <rect width="640" height="400" fill="url(#pitchFloor)" />
                {/* Perspective pitch border */}
                <polygon
                  points="52,36 588,36 616,368 24,368"
                  fill="rgba(16, 185, 129, 0.05)"
                  stroke="rgba(255,255,255,0.18)"
                  strokeWidth="2"
                />
                {/* Center line & kickoff circle */}
                <line x1="320" y1="36" x2="320" y2="368" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
                <ellipse cx="320" cy="202" rx="54" ry="62" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
                <circle cx="320" cy="202" r="5" fill="#D9FF3F" />
                {/* Blue & Orange Goal Boxes */}
                <rect x="34" y="132" width="66" height="140" fill="rgba(56,189,248,0.08)" stroke="rgba(56,189,248,0.45)" strokeWidth="1.5" />
                <rect x="540" y="132" width="66" height="140" fill="rgba(251,146,60,0.08)" stroke="rgba(251,146,60,0.45)" strokeWidth="1.5" />
                {/* 6 Corner/Mid Full Boost Pads */}
                {[
                  [68, 60],
                  [320, 56],
                  [572, 60],
                  [52, 344],
                  [320, 348],
                  [588, 344],
                ].map(([bx, by], i) => (
                  <circle key={i} cx={bx} cy={by} r="4.5" fill="#F59E0B" opacity="0.65" />
                ))}
              </svg>

              {/* Blue Team Formation Nodes (Left Half) */}
              {blueSlots.map((slot, idx) => {
                const ys = getYPositions(blueSlots.length);
                const leftPct = blueSlots.length === 3 && idx === 1 ? 31 : 21;
                return (
                  <button
                    key={`b-${idx}`}
                    type="button"
                    onClick={() =>
                      slot.kind === "bot"
                        ? setEditingSlot({ team: "blue", idx: slot.botIdx })
                        : undefined
                    }
                    style={{ left: `${leftPct}%`, top: `${ys[idx]}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1 group ${
                      slot.kind === "bot" ? "cursor-pointer" : "cursor-default"
                    }`}
                  >
                    <span
                      className={`w-12 h-12 rounded-full border-2 flex items-center justify-center font-display text-sm font-bold shadow-lg transition-transform ${
                        slot.kind === "human"
                          ? "bg-sky-400 text-[#070A11] border-white"
                          : "bg-[#0D1A2B] text-sky-200 border-sky-400/70 group-hover:scale-105 group-hover:border-[#D9FF3F]"
                      }`}
                    >
                      {slot.kind === "human"
                        ? slot.name.slice(0, 2).toUpperCase()
                        : "AI"}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-black/75 border border-white/12 text-[11px] font-semibold text-white whitespace-nowrap max-w-[116px] truncate">
                      {slot.name}
                    </span>
                  </button>
                );
              })}

              {/* Orange Team Formation Nodes (Right Half — Click any bot to swap!) */}
              {orangeSlots.map((slot, idx) => {
                const ys = getYPositions(orangeSlots.length);
                const leftPct = orangeSlots.length === 3 && idx === 1 ? 69 : 79;
                return (
                  <button
                    key={`o-${idx}`}
                    type="button"
                    onClick={() =>
                      slot.kind === "bot"
                        ? setEditingSlot({ team: "orange", idx: slot.botIdx })
                        : undefined
                    }
                    style={{ left: `${leftPct}%`, top: `${ys[idx]}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1 group ${
                      slot.kind === "bot" ? "cursor-pointer" : "cursor-default"
                    }`}
                    title={slot.kind === "bot" ? "Click to swap this bot" : slot.name}
                  >
                    <span
                      className={`w-12 h-12 rounded-full border-2 flex items-center justify-center font-display text-sm font-bold shadow-lg transition-transform ${
                        slot.kind === "human"
                          ? "bg-orange-400 text-[#070A11] border-white"
                          : "bg-[#22120B] text-orange-200 border-orange-400/80 group-hover:scale-105 group-hover:border-[#D9FF3F]"
                      }`}
                    >
                      {slot.kind === "human"
                        ? slot.name.slice(0, 2).toUpperCase()
                        : "BOT"}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-black/75 border border-white/12 text-[11px] font-semibold text-white whitespace-nowrap max-w-[116px] truncate">
                      {slot.name}
                    </span>
                  </button>
                );
              })}

              <div className="absolute bottom-2.5 inset-x-3 flex justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-300/80 pointer-events-none">
                <span>Blue Squad ({blueSlots.length})</span>
                <span>Click any Bot node to customize</span>
                <span>Orange Bots ({orangeSlots.length})</span>
              </div>
            </div>

            {/* Inline Quick Bot Swapper when clicking a bot node */}
            {editingSlot && (
              <div className="rounded-xl p-3.5 bg-[#090F1D] border border-[#D9FF3F]/40 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#D9FF3F] uppercase tracking-wider">
                    Pick Bot for {editingSlot.team} Slot #{editingSlot.idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingSlot(null)}
                    className="text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableBotNames.slice(0, 16).map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => handleAssignBot(name)}
                      className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-[#D9FF3F] hover:text-[#070A11] text-xs font-medium text-white transition-colors"
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Primary Launch / Stop CTA Bar */}
            <div className="flex items-center gap-3">
              {inOfflineMatch ? (
                <button
                  type="button"
                  onClick={stopOfflineMatch}
                  className="flex-1 h-12 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 press-scale"
                >
                  <Square className="w-4 h-4 fill-current" />
                  <span>Stop Match & Return to Hub</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={launching}
                  onClick={launchOfflineMatch}
                  className="flex-1 h-12 rounded-xl bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#070A11] font-extrabold text-sm uppercase tracking-wider flex items-center justify-center gap-2.5 shadow-[0_0_26px_rgba(217,255,63,0.28)] press-scale disabled:opacity-65"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>
                    {launching
                      ? launchMessage || "Launching Offline Match..."
                      : `Launch Offline ${selectedMode.toUpperCase()} (${lineup.summaryLabel})`}
                  </span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* RIGHT TELEMETRY STACK (3 cols — 3 Ambient-Lit Bento Tiles inspired by Ref 6) */}
        <aside className="lg:col-span-3 space-y-3.5">
          {/* Tile 1: Anti-Cheat Isolation */}
          <div className="relative rounded-2xl p-4 glass-panel overflow-hidden">
            <div
              className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
              style={{
                background: safety.safeToLaunchOffline
                  ? "linear-gradient(0deg, rgba(16,185,129,0.28) 0%, transparent 100%)"
                  : "linear-gradient(0deg, rgba(244,63,94,0.34) 0%, transparent 100%)",
              }}
            />
            <div className="relative z-10 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Anti-Cheat Isolation</span>
                {safety.safeToLaunchOffline ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                )}
              </div>
              <div className="font-display text-2xl font-extrabold uppercase text-white">
                {safety.safeToLaunchOffline ? "NO-EAC VERIFIED" : "EAC BLOCKED"}
              </div>
              <div className="text-[11px] text-slate-300">
                Launched strictly via <code className="text-emerald-300">RLBotServer</code> (
                {selectedPlatform.toUpperCase()} No-EAC). Zero online matchmaking.
              </div>
            </div>
          </div>

          {/* Tile 2: Network Transport & Region */}
          <div className="relative rounded-2xl p-4 glass-panel overflow-hidden">
            <div
              className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
              style={{
                background: "linear-gradient(0deg, rgba(56,189,248,0.28) 0%, transparent 100%)",
              }}
            />
            <div className="relative z-10 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Host Engine</span>
                <button
                  type="button"
                  onClick={refreshCloudServers}
                  title="Ping RocketHost regions"
                  className="text-slate-400 hover:text-white"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setMatchConfig({ transport: "rockethost" })}
                  className={`py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 ${
                    selectedTransport === "rockethost"
                      ? "bg-sky-400 text-[#070A11]"
                      : "bg-white/8 text-slate-300"
                  }`}
                >
                  <Cloud className="w-3 h-3" />
                  Cloud
                </button>
                <button
                  type="button"
                  onClick={() => setMatchConfig({ transport: "p2p" })}
                  className={`py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 ${
                    selectedTransport === "p2p"
                      ? "bg-violet-400 text-[#070A11]"
                      : "bg-white/8 text-slate-300"
                  }`}
                >
                  <Users className="w-3 h-3" />
                  Private P2P
                </button>
              </div>

              {selectedTransport === "rockethost" ? (
                <div className="space-y-1">
                  <select
                    value={selectedRocketHostServer}
                    onChange={(e) => setSelectedRocketHostServer(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg bg-black/45 border border-white/12 text-xs text-white font-mono-num"
                  >
                    {rocketHostServers.length === 0 ? (
                      <option value="">Discovering regions...</option>
                    ) : (
                      rocketHostServers.map((s) => (
                        <option key={s.address} value={s.address}>
                          {s.location} ({s.latencyMs ? `${s.latencyMs} ms` : "offline"})
                        </option>
                      ))
                    )}
                  </select>
                  <div className="text-[11px] text-slate-300">
                    {activeServer
                      ? `Zero VPN · Dedicated ${activeServer.location} cloud server`
                      : "No Hamachi or port forwarding needed."}
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-slate-300 leading-relaxed">
                  Built-in encrypted ChaCha20 UDP hole-punch + relay tunnel. Zero Hamachi or Radmin.
                </div>
              )}
            </div>
          </div>

          {/* Tile 3: PC Load / FPS Protection */}
          <div className="relative rounded-2xl p-4 glass-panel overflow-hidden">
            <div
              className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
              style={{
                background:
                  selectedTransport === "rockethost"
                    ? "linear-gradient(0deg, rgba(16,185,129,0.28) 0%, transparent 100%)"
                    : "linear-gradient(0deg, rgba(245,158,11,0.32) 0%, transparent 100%)",
              }}
            />
            <div className="relative z-10 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>PC Bot Load</span>
                <Cpu className="w-4 h-4 text-amber-300" />
              </div>
              <div className="font-display text-2xl font-extrabold uppercase text-white">
                {selectedTransport === "rockethost"
                  ? "0% LOCAL CPU"
                  : hardware?.local3v3Tier === "optimal"
                    ? "LOCAL READY"
                    : "MODERATE LOAD"}
              </div>
              <div className="text-[11px] text-slate-300 leading-relaxed">
                {selectedTransport === "rockethost"
                  ? "All bots run remotely in the cloud. Full GPU & CPU stays free for Rocket League."
                  : `${hardware?.logicalCores ?? 8} threads / ${hardware?.totalRamGb ?? 16} GB RAM. Bots pinned to Below-Normal priority.`}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
