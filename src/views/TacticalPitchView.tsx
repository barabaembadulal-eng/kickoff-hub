import { useState } from "react";
import {
  Cloud,
  Cpu,
  Crown,
  Eye,
  Lock,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Square,
  Users,
} from "lucide-react";
import {
  ARENA_PRESETS,
  computeMatchLineup,
  DIFFICULTY_PROFILES,
} from "../lib/catalog";
import { useHubStore } from "../store/hubStore";
import type { GameMode, MatchMutators, TeamSlot } from "../types/hub";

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
    selectedPreferredBot,
    fillTeammateBots,
    customBlueBots,
    customOrangeBots,
    matchMutators,
    setMatchConfig,
    setMatchMutators,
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
    shuffleSquadLineup,
  } = useHubStore();

  const [editingSlot, setEditingSlot] = useState<{ team: "blue" | "orange"; idx: number } | null>(
    null
  );
  const [botPickerQuery, setBotPickerQuery] = useState("");
  const [botPickerSubTier, setBotPickerSubTier] = useState<"all" | "diamond" | "champ" | "gc" | "ssl">("all");
  const [showMutators, setShowMutators] = useState(false);

  const isPartyLeader = !squad || !profile?.userId || squad.hostUserId === profile.userId;
  const partyLeaderName = squad
    ? squad.members.find((m) => m.userId === squad.hostUserId)?.displayName || squad.leaderName || "Leader"
    : displayName;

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
    liveLocalBots: localBots,
  });

  const diff = DIFFICULTY_PROFILES[selectedDifficulty];
  const activeServer = rocketHostServers.find((s) => s.address === selectedRocketHostServer);

  const selectableBots =
    selectedTransport === "rockethost"
      ? rocketHostBots.length > 0
        ? rocketHostBots.map((b) => ({
            name: b.name,
            displayName: b.displayName || b.name,
            subTier: b.subTier,
            mechanics: b.mechanics || [],
          }))
        : [
            { name: "Ordis", displayName: "Ordis", subTier: "diamond" as const, mechanics: ["Basic Shots"] },
            { name: "Kilobyte", displayName: "Kilobyte", subTier: "diamond" as const, mechanics: ["Rotations"] },
            { name: "Taipan", displayName: "Taipan", subTier: "champ" as const, mechanics: ["Powershots"] },
            { name: "Daizen", displayName: "Daizen", subTier: "champ" as const, mechanics: ["Flicks"] },
            { name: "Wisp", displayName: "Wisp v2", subTier: "gc" as const, mechanics: ["Aerials", "Teamplay"] },
            { name: "Kiyo-v3.0", displayName: "Kiyo 3.0", subTier: "gc" as const, mechanics: ["Flip Resets"] },
            { name: "Chronos-V2.2", displayName: "Chronos V2.2", subTier: "ssl" as const, mechanics: ["Flip Resets", "Air Dribbles"] },
            { name: "Vortex", displayName: "Vortex", subTier: "ssl" as const, mechanics: ["Ripple Successor", "Aerials"] },
            { name: "RocketLM", displayName: "RocketLM", subTier: "ssl" as const, mechanics: ["Zen Pro Imitation"] },
            { name: "Hyperion", displayName: "Hyperion", subTier: "ssl" as const, mechanics: ["653B Steps SSL"] },
            { name: "Kiyo-v4.0", displayName: "Kiyo 4.0", subTier: "ssl" as const, mechanics: ["Flip Resets"] },
            { name: "Vora", displayName: "Vora 3.6", subTier: "ssl" as const, mechanics: ["SSL Mechanics"] },
          ]
      : localBots
          .filter((b) => !b.excludedFromDefaults)
          .map((b) => ({
            name: b.name,
            displayName: b.name,
            subTier: b.subTier,
            mechanics: b.mechanics || [],
          }));

  const filteredPickerBots = selectableBots.filter((b) => {
    if (botPickerSubTier !== "all" && b.subTier !== botPickerSubTier) return false;
    if (
      botPickerQuery.trim() &&
      !`${b.name} ${b.displayName} ${b.mechanics.join(" ")}`
        .toLowerCase()
        .includes(botPickerQuery.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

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
                    disabled={!isPartyLeader}
                    onClick={() => setMatchConfig({ difficulty: t })}
                    className={`h-9 rounded-lg text-[11px] font-bold uppercase press-scale transition-colors disabled:opacity-50 ${
                      selectedDifficulty === t
                        ? "bg-white text-[#070A11]"
                        : "bg-white/6 text-slate-300 hover:bg-white/12"
                    }`}
                  >
                    {t === "easy" ? "Diamond" : t === "medium" ? "Champ" : "GC / SSL"}
                  </button>
                ))}
              </div>
              {selectedDifficulty === "hard" && (
                <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                  {(
                    [
                      ["gc", "GC Tier"],
                      ["ssl", "SSL · Flip Resets"],
                    ] as const
                  ).map(([sub, label]) => (
                    <button
                      key={sub}
                      type="button"
                      disabled={!isPartyLeader}
                      onClick={() => setMatchConfig({ hardSubTier: sub })}
                      className={`h-7 rounded-md text-[10px] font-bold uppercase transition-colors disabled:opacity-50 ${
                        selectedHardSubTier === sub
                          ? "bg-rose-500 text-white"
                          : "bg-white/6 text-slate-300 hover:bg-white/12"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="opponent-bot-select"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
              >
                Opponent Bot Choice
              </label>
              <select
                id="opponent-bot-select"
                disabled={!isPartyLeader}
                value={selectedPreferredBot}
                onChange={(e) => setMatchConfig({ preferredBot: e.target.value })}
                className="mt-1.5 w-full h-9 px-3 rounded-lg bg-[#090E19] border border-white/14 text-xs text-white focus:outline-none focus:border-[#D9FF3F] disabled:opacity-50"
              >
                <option value="">Auto (Best for {selectedDifficulty === "easy" ? "Diamond" : selectedDifficulty === "medium" ? "Champ" : selectedHardSubTier.toUpperCase()})</option>
                {selectableBots.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.displayName} [{b.subTier.toUpperCase()}]
                  </option>
                ))}
              </select>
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
                disabled={!isPartyLeader}
                value={selectedArena}
                onChange={(e) => setMatchConfig({ arena: e.target.value })}
                className="mt-1.5 w-full h-9 px-3 rounded-lg bg-[#090E19] border border-white/14 text-xs text-white focus:outline-none focus:border-[#D9FF3F] disabled:opacity-50"
              >
                {ARENA_PRESETS.map((a) => (
                  <option key={a.upk} value={a.upk}>
                    {a.name} — {a.atmosphere}
                  </option>
                ))}
              </select>
            </div>

            {/* In-App Match Mutators & Rules (Works for Solo & Multiplayer!) */}
            <div className="pt-2 border-t border-white/8 space-y-2">
              <button
                type="button"
                onClick={() => setShowMutators((v) => !v)}
                className="w-full flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-300 hover:text-white"
              >
                <span className="flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#D9FF3F]" />
                  Match Rules & Mutators
                </span>
                <span className="text-[10px] text-slate-400">{showMutators ? "Hide" : "Customize"}</span>
              </button>
              {showMutators && (
                <div className="space-y-2 pt-1 text-xs">
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase mb-0.5">Time</span>
                      <select
                        disabled={!isPartyLeader}
                        value={matchMutators.matchLength}
                        onChange={(e) =>
                          setMatchMutators({
                            matchLength: e.target.value as MatchMutators["matchLength"],
                          })
                        }
                        className="w-full h-8 px-2 rounded-md bg-[#090E19] border border-white/12 text-[11px] text-white"
                      >
                        <option value="FiveMinutes">5 Minutes</option>
                        <option value="TenMinutes">10 Minutes</option>
                        <option value="TwentyMinutes">20 Minutes</option>
                        <option value="Unlimited">Unlimited</option>
                      </select>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase mb-0.5">Boost</span>
                      <select
                        disabled={!isPartyLeader}
                        value={matchMutators.boostAmount}
                        onChange={(e) =>
                          setMatchMutators({
                            boostAmount: e.target.value as MatchMutators["boostAmount"],
                          })
                        }
                        className="w-full h-8 px-2 rounded-md bg-[#090E19] border border-white/12 text-[11px] text-white"
                      >
                        <option value="NormalBoost">Normal</option>
                        <option value="UnlimitedBoost">Unlimited</option>
                        <option value="RapidRecharge">Fast Recharge</option>
                        <option value="SlowRecharge">Slow Recharge</option>
                      </select>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase mb-0.5">Max Goals</span>
                      <select
                        disabled={!isPartyLeader}
                        value={matchMutators.maxScore}
                        onChange={(e) =>
                          setMatchMutators({
                            maxScore: e.target.value as MatchMutators["maxScore"],
                          })
                        }
                        className="w-full h-8 px-2 rounded-md bg-[#090E19] border border-white/12 text-[11px] text-white"
                      >
                        <option value="Unlimited">Unlimited</option>
                        <option value="ThreeGoals">First to 3</option>
                        <option value="FiveGoals">First to 5</option>
                        <option value="TenGoals">First to 10</option>
                      </select>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase mb-0.5">Speed</span>
                      <select
                        disabled={!isPartyLeader}
                        value={matchMutators.gameSpeed}
                        onChange={(e) =>
                          setMatchMutators({
                            gameSpeed: e.target.value as MatchMutators["gameSpeed"],
                          })
                        }
                        className="w-full h-8 px-2 rounded-md bg-[#090E19] border border-white/12 text-[11px] text-white"
                      >
                        <option value="Default">Default</option>
                        <option value="SloMo">Slo-Mo</option>
                        <option value="TimeWarp">Time Warp</option>
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center justify-between cursor-pointer pt-1">
                    <span className="text-[11px] text-slate-300">Skip Goal Replays (Local)</span>
                    <input
                      type="checkbox"
                      disabled={!isPartyLeader}
                      checked={matchMutators.skipReplays}
                      onChange={(e) => setMatchMutators({ skipReplays: e.target.checked })}
                      className="w-3.5 h-3.5 accent-[#D9FF3F]"
                    />
                  </label>
                </div>
              )}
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
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  <span>Tactical Formation</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30 text-[10px]">
                    <Crown className="w-3 h-3" />
                    Leader: {partyLeaderName}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 text-[10px]">
                    <Lock className="w-2.5 h-2.5" />
                    Private Password
                  </span>
                </div>
                <h2 className="font-display text-3xl font-extrabold uppercase text-white leading-none mt-1">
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
                {selectedDifficulty === "hard"
                  ? selectedHardSubTier === "ssl"
                    ? "SSL TIER"
                    : "GC TIER"
                  : diff.rankLabel}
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

            {/* Inline Searchable & Rank-Filtered Bot Swapper (ALL verified bots — no 16-bot cap!) */}
            {editingSlot && (
              <div className="rounded-xl p-3.5 bg-[#090F1D] border border-[#D9FF3F]/40 space-y-2.5">
                <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
                  <span className="font-semibold text-[#D9FF3F] uppercase tracking-wider">
                    Pick Bot for {editingSlot.team} Slot #{editingSlot.idx + 1} ({filteredPickerBots.length})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <div className="relative">
                      <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={botPickerQuery}
                        onChange={(e) => setBotPickerQuery(e.target.value)}
                        placeholder="Search flip resets, Chronos..."
                        className="h-7 pl-6 pr-2 rounded-md bg-black/50 border border-white/12 text-[11px] text-white w-44 focus:outline-none focus:border-[#D9FF3F]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSlot(null);
                        setBotPickerQuery("");
                        setBotPickerSubTier("all");
                      }}
                      className="text-slate-400 hover:text-white px-1.5"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
                <div className="flex gap-1 flex-wrap">
                  {(["all", "diamond", "champ", "gc", "ssl"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setBotPickerSubTier(st)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        botPickerSubTier === st
                          ? "bg-[#D9FF3F] text-[#070A11]"
                          : "bg-white/8 text-slate-300 hover:bg-white/14"
                      }`}
                    >
                      {st === "all" ? "All Ranks" : st}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
                  {filteredPickerBots.map((bot) => (
                    <button
                      key={bot.name}
                      type="button"
                      onClick={() => {
                        handleAssignBot(bot.name);
                        setBotPickerQuery("");
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-[#D9FF3F] hover:text-[#070A11] text-xs font-medium text-white transition-colors flex items-center gap-1.5"
                      title={bot.mechanics.join(" • ")}
                    >
                      <span>{bot.displayName}</span>
                      <span className="text-[9px] font-bold uppercase opacity-75">{bot.subTier}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Party Player Selector & Random Shuffle (Choose who plays vs Spectates in 1v1 / 2v2 / 3v3!) */}
            {squad && squad.members.length > 0 && (
              <div className="rounded-xl p-3.5 bg-[#090F1D]/90 border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Users className="w-3.5 h-3.5 text-sky-400" />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-white">
                      Party Lineup ({lineup.blueHumans.length}/{lineup.teamSize} Playing
                      {lineup.spectators.length > 0 ? ` · ${lineup.spectators.length} Spectating` : ""})
                    </span>
                  </div>
                  {isPartyLeader && (
                    <button
                      type="button"
                      onClick={() => shuffleSquadLineup(selectedMode)}
                      className="h-7 px-3 rounded-lg bg-[#D9FF3F]/18 hover:bg-[#D9FF3F] text-[#D9FF3F] hover:text-[#070A11] border border-[#D9FF3F]/40 text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors press-scale"
                    >
                      <Shuffle className="w-3 h-3" />
                      <span>
                        {selectedMode === "1v1"
                          ? "Random Shuffle 1 Player"
                          : selectedMode === "2v2"
                            ? "Random Shuffle 2 Players"
                            : "Shuffle / All 3 Playing"}
                      </span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {squad.members.map((m) => {
                    const isPlayingBlue = lineup.blueHumans.some((h) => h.userId === m.userId);
                    const isPlayingOrange = lineup.orangeHumans.some((h) => h.userId === m.userId);
                    const isSpec = !isPlayingBlue && !isPlayingOrange;
                    return (
                      <div
                        key={m.userId}
                        className={`flex items-center gap-2 pl-2.5 pr-1.5 py-1 rounded-lg border text-xs ${
                          isPlayingBlue
                            ? "bg-sky-500/14 border-sky-400/45 text-white"
                            : isPlayingOrange
                              ? "bg-orange-500/14 border-orange-400/45 text-white"
                              : "bg-white/[0.03] border-white/10 text-slate-300"
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-[#070A11]"
                          style={{ backgroundColor: m.avatarColor }}
                        >
                          {m.displayName.slice(0, 2).toUpperCase()}
                        </span>
                        <span className="font-semibold max-w-[96px] truncate">{m.displayName}</span>
                        {isPartyLeader ? (
                          <div className="flex items-center gap-1 ml-1">
                            <button
                              type="button"
                              onClick={() => setMemberTeam("blue", m.userId)}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                isPlayingBlue
                                  ? "bg-sky-400 text-[#070A11]"
                                  : "bg-white/8 text-slate-300 hover:bg-white/16"
                              }`}
                            >
                              Play
                            </button>
                            <button
                              type="button"
                              onClick={() => setMemberTeam("spectator", m.userId)}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase flex items-center gap-0.5 ${
                                isSpec
                                  ? "bg-amber-400 text-[#070A11]"
                                  : "bg-white/8 text-slate-300 hover:bg-white/16"
                              }`}
                            >
                              <Eye className="w-2.5 h-2.5" />
                              Spec
                            </button>
                          </div>
                        ) : (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-black/40 text-slate-200">
                            {isSpec ? "Spectating" : isPlayingBlue ? "Playing" : "Orange"}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Primary Launch / Stop CTA Bar (Enforces Party Leader authority in squads!) */}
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
              ) : !isPartyLeader ? (
                <button
                  type="button"
                  disabled
                  className="flex-1 h-12 rounded-xl bg-white/10 border border-amber-400/35 text-amber-200 font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2.5"
                >
                  <Crown className="w-4 h-4 text-amber-300" />
                  <span>Waiting for Party Leader ({partyLeaderName}) to Launch...</span>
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
                      ? launchMessage || "Launching Private Offline Match..."
                      : `Launch Private ${selectedMode.toUpperCase()} (${lineup.summaryLabel})`}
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
