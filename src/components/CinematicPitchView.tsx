import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Bot, Crown, Eye, Lock, Move, User } from "lucide-react";
import type { KickoffPadId, TeamSlot } from "../types/hub";
import type { ResolvedLineup } from "../lib/catalog";

export const KICKOFF_PAD_ORDER: KickoffPadId[] = [
  "left_diagonal",
  "right_diagonal",
  "left_back",
  "right_back",
  "far_back",
];

interface PadCoord {
  id: KickoffPadId;
  shortLabel: string;
  fullLabel: string;
  /** Percentage coordinates on the horizontal stadium pitch (Blue left -> Orange right) */
  blueX: number;
  blueY: number;
  orangeX: number;
  orangeY: number;
}

const PAD_COORDS: PadCoord[] = [
  {
    id: "left_diagonal",
    shortLabel: "DIAG L",
    fullLabel: "Left Diagonal",
    blueX: 39,
    blueY: 20,
    orangeX: 61,
    orangeY: 80,
  },
  {
    id: "right_diagonal",
    shortLabel: "DIAG R",
    fullLabel: "Right Diagonal",
    blueX: 39,
    blueY: 80,
    orangeX: 61,
    orangeY: 20,
  },
  {
    id: "left_back",
    shortLabel: "MID L",
    fullLabel: "Mid-Back Left",
    blueX: 23,
    blueY: 33,
    orangeX: 77,
    orangeY: 67,
  },
  {
    id: "right_back",
    shortLabel: "MID R",
    fullLabel: "Mid-Back Right",
    blueX: 23,
    blueY: 67,
    orangeX: 77,
    orangeY: 33,
  },
  {
    id: "far_back",
    shortLabel: "GOAL",
    fullLabel: "Goalie / Far Back",
    blueX: 10,
    blueY: 50,
    orangeX: 90,
    orangeY: 50,
  },
];

interface PitchToken {
  entityKey: string;
  kind: "human" | "bot";
  side: "blue" | "orange";
  label: string;
  subLabel?: string;
  userId?: string;
  botIndex?: number;
  isLeader?: boolean;
  isMe?: boolean;
  padId: KickoffPadId;
}

interface CinematicPitchViewProps {
  arenaName: string;
  modeLabel: string;
  summaryLabel: string;
  lineup: ResolvedLineup;
  kickoffSlots: Record<string, KickoffPadId>;
  myUserId: string;
  leaderUserId?: string;
  myTitleText?: string;
  myTitleColor?: string;
  canManageAll: boolean;
  targetSlot: { side: "blue" | "orange"; index: number } | "all_orange";
  onSelectTargetSlot: (slot: { side: "blue" | "orange"; index: number } | "all_orange") => void;
  onMoveHumanTeam: (userId: string, team: TeamSlot) => void;
  onAssignKickoffPad: (entityKey: string, padId: KickoffPadId) => void;
}

function resolveSideTokens(
  side: "blue" | "orange",
  humans: Array<{ userId: string; displayName: string; avatarColor: string }>,
  bots: string[],
  kickoffSlots: Record<string, KickoffPadId>,
  myUserId: string,
  leaderUserId?: string,
  myTitleText?: string
): PitchToken[] {
  const taken = new Set<KickoffPadId>();
  const pickPad = (entityKey: string): KickoffPadId => {
    const preferred = kickoffSlots[entityKey];
    if (preferred && !taken.has(preferred)) {
      taken.add(preferred);
      return preferred;
    }
    const next = KICKOFF_PAD_ORDER.find((p) => !taken.has(p)) || "far_back";
    taken.add(next);
    return next;
  };

  const out: PitchToken[] = [];
  for (const h of humans) {
    const key = `human:${h.userId}`;
    const isMe = h.userId === myUserId;
    out.push({
      entityKey: key,
      kind: "human",
      side,
      label: h.displayName,
      subLabel: isMe && myTitleText ? myTitleText : "PLAYER",
      userId: h.userId,
      isLeader: leaderUserId === h.userId,
      isMe,
      padId: pickPad(key),
    });
  }
  bots.forEach((botName, idx) => {
    const key = `bot:${side}:${idx}`;
    out.push({
      entityKey: key,
      kind: "bot",
      side,
      label: botName,
      subLabel: `PRIVATE AI #${idx + 1}`,
      botIndex: idx,
      padId: pickPad(key),
    });
  });
  return out;
}

export function CinematicPitchView({
  arenaName,
  modeLabel,
  summaryLabel,
  lineup,
  kickoffSlots,
  myUserId,
  leaderUserId,
  myTitleText,
  myTitleColor,
  canManageAll,
  targetSlot,
  onSelectTargetSlot,
  onMoveHumanTeam,
  onAssignKickoffPad,
}: CinematicPitchViewProps) {
  const [selectedTokenKey, setSelectedTokenKey] = useState<string | null>(null);
  const [selectedSpectatorId, setSelectedSpectatorId] = useState<string | null>(null);
  const [dragPayload, setDragPayload] = useState<{
    entityKey: string;
    kind: "human" | "bot";
    userId?: string;
    sourceSide: TeamSlot;
  } | null>(null);
  const [hoverZone, setHoverZone] = useState<string | null>(null);

  const blueTokens = useMemo(
    () =>
      resolveSideTokens(
        "blue",
        lineup.blueHumans,
        lineup.blueBots,
        kickoffSlots,
        myUserId,
        leaderUserId,
        myTitleText
      ),
    [lineup.blueHumans, lineup.blueBots, kickoffSlots, myUserId, leaderUserId, myTitleText]
  );

  const orangeTokens = useMemo(
    () =>
      resolveSideTokens(
        "orange",
        lineup.orangeHumans,
        lineup.orangeBots,
        kickoffSlots,
        myUserId,
        leaderUserId,
        myTitleText
      ),
    [lineup.orangeHumans, lineup.orangeBots, kickoffSlots, myUserId, leaderUserId, myTitleText]
  );

  const allTokens = useMemo(() => [...blueTokens, ...orangeTokens], [blueTokens, orangeTokens]);
  const selectedToken = useMemo(
    () => allTokens.find((t) => t.entityKey === selectedTokenKey) || null,
    [allTokens, selectedTokenKey]
  );

  const canMoveHuman = (userId: string) => canManageAll || userId === myUserId;

  const placeOnPad = (
    side: "blue" | "orange",
    padId: KickoffPadId,
    actor?: { entityKey: string; kind: "human" | "bot"; userId?: string; sourceSide: TeamSlot }
  ) => {
    const src =
      actor ||
      (selectedSpectatorId
        ? {
            entityKey: `human:${selectedSpectatorId}`,
            kind: "human" as const,
            userId: selectedSpectatorId,
            sourceSide: "spectator" as const,
          }
        : selectedToken
          ? {
              entityKey: selectedToken.entityKey,
              kind: selectedToken.kind,
              userId: selectedToken.userId,
              sourceSide: selectedToken.side as TeamSlot,
            }
          : null);

    if (!src) return;

    // Bots stay on their own side (their team count is controlled by Match Format)
    if (src.kind === "bot" && src.sourceSide !== side) {
      setSelectedTokenKey(null);
      return;
    }

    if (src.kind === "human" && src.userId) {
      if (!canMoveHuman(src.userId)) return;
      if (src.sourceSide !== side) {
        onMoveHumanTeam(src.userId, side);
      }
    }

    // If another token on the same side currently occupies `padId`, swap pads cleanly!
    const sideTokens = side === "blue" ? blueTokens : orangeTokens;
    const occupant = sideTokens.find((t) => t.padId === padId && t.entityKey !== src.entityKey);
    const movingCurrent = sideTokens.find((t) => t.entityKey === src.entityKey);
    if (occupant && movingCurrent) {
      onAssignKickoffPad(occupant.entityKey, movingCurrent.padId);
    }

    onAssignKickoffPad(src.entityKey, padId);
    setSelectedTokenKey(null);
    setSelectedSpectatorId(null);
    setDragPayload(null);
    setHoverZone(null);
  };

  const dropToSpectate = (actor?: { kind: "human" | "bot"; userId?: string }) => {
    const src =
      actor ||
      (selectedToken && selectedToken.kind === "human" && selectedToken.userId
        ? { kind: "human" as const, userId: selectedToken.userId }
        : null);
    if (!src || src.kind !== "human" || !src.userId) return;
    if (!canMoveHuman(src.userId)) return;
    onMoveHumanTeam(src.userId, "spectator");
    setSelectedTokenKey(null);
    setDragPayload(null);
    setHoverZone(null);
  };

  const activeSelection = Boolean(selectedToken || selectedSpectatorId || dragPayload);

  return (
    <div className="rounded-lg border border-[#222736] bg-[#0B0D12] overflow-hidden select-none">
      {/* Pitch Broadcast Header Strip */}
      <div className="px-4 py-2 border-b border-[#1C202C] bg-[#0D1017] flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-fc tracking-[0.14em] text-emerald-400">
            <Lock className="w-3 h-3" />
            <span>TACTICAL PITCH</span>
          </span>
          <span className="text-[#262C3C]">/</span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white truncate">
            {arenaName}
          </span>
          <span className="font-mono-num text-[11px] text-[#7D8599] hidden sm:inline">
            {modeLabel} · {summaryLabel}
          </span>
        </div>

        <div className="flex items-center gap-2 text-[10px] text-[#8B94A7]">
          <Move className="w-3 h-3 text-[#D9FF3F]" />
          <span>
            {selectedToken
              ? `Click any ${selectedToken.kind === "bot" ? selectedToken.side.toUpperCase() : "BLUE / ORANGE"} kickoff pad${
                  selectedToken.kind === "human" ? " or Press Box" : ""
                } to place ${selectedToken.label}`
              : selectedSpectatorId
                ? "Click any BLUE or ORANGE kickoff pad to deploy player"
                : "Drag or click any player / bot to move teams, kickoff spots, or spectate"}
          </span>
        </div>
      </div>

      {/* CINEMATIC STADIUM FIELD SURFACE */}
      <div
        className="relative w-full h-[252px] overflow-hidden"
        style={{
          background:
            "radial-gradient(ellipse 72% 85% at 50% 50%, #13251E 0%, #0D1A15 62%, #080E0C 100%)",
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setSelectedTokenKey(null);
            setSelectedSpectatorId(null);
          }
        }}
      >
        {/* Subtle Mowed Turf Stripes + Stadium Markings SVG */}
        <svg
          viewBox="0 0 1000 380"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {/* Alternating mowed turf bands */}
          {Array.from({ length: 12 }).map((_, i) => (
            <rect
              key={i}
              x={40 + i * 76.66}
              y={16}
              width={38.33}
              height={348}
              fill={i % 2 === 0 ? "rgba(255,255,255,0.018)" : "rgba(0,0,0,0.05)"}
            />
          ))}

          {/* Team-side ambient goal wash (very subtle, matte broadcast) */}
          <rect x={0} y={16} width={165} height={348} fill="url(#blueGoalWash)" />
          <rect x={835} y={16} width={165} height={348} fill="url(#orangeGoalWash)" />

          <defs>
            <linearGradient id="blueGoalWash" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="orangeGoalWash" x1="1" y1="0" x2="0" y2="0">
              <stop offset="0%" stopColor="#F97316" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#F97316" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Outer chamfered Rocket League arena wall */}
          <polygon
            points="72,18 928,18 962,54 962,326 928,362 72,362 38,326 38,54"
            fill="none"
            stroke="rgba(226,232,240,0.22)"
            strokeWidth="2"
          />

          {/* Blue Goal Box (Left) */}
          <rect
            x={8}
            y={128}
            width={30}
            height={124}
            rx={3}
            fill="rgba(56,189,248,0.14)"
            stroke="#38BDF8"
            strokeOpacity="0.65"
            strokeWidth="2"
          />
          {/* Blue Penalty / Goalie Box */}
          <rect
            x={38}
            y={82}
            width={118}
            height={216}
            fill="none"
            stroke="rgba(56,189,248,0.28)"
            strokeWidth="1.5"
          />

          {/* Orange Goal Box (Right) */}
          <rect
            x={962}
            y={128}
            width={30}
            height={124}
            rx={3}
            fill="rgba(249,115,22,0.14)"
            stroke="#F97316"
            strokeOpacity="0.65"
            strokeWidth="2"
          />
          {/* Orange Penalty / Goalie Box */}
          <rect
            x={844}
            y={82}
            width={118}
            height={216}
            fill="none"
            stroke="rgba(249,115,22,0.28)"
            strokeWidth="1.5"
          />

          {/* Halfway line & Center Kickoff Circle */}
          <line
            x1={500}
            y1={18}
            x2={500}
            y2={362}
            stroke="rgba(226,232,240,0.22)"
            strokeWidth="1.75"
          />
          <circle
            cx={500}
            cy={190}
            r={62}
            fill="none"
            stroke="rgba(226,232,240,0.22)"
            strokeWidth="1.75"
          />
          <circle
            cx={500}
            cy={190}
            r={12}
            fill="#141821"
            stroke="#D9FF3F"
            strokeOpacity="0.7"
            strokeWidth="1.75"
          />
          <circle cx={500} cy={190} r={3.5} fill="#D9FF3F" />

          {/* 6 Authentic Corner & Mid Big Boost Pads */}
          {[
            [92, 48],
            [92, 332],
            [500, 38],
            [500, 342],
            [908, 48],
            [908, 332],
          ].map(([bx, by], idx) => (
            <circle
              key={idx}
              cx={bx}
              cy={by}
              r={5.5}
              fill="rgba(245,158,11,0.28)"
              stroke="rgba(251,191,36,0.65)"
              strokeWidth="1.2"
            />
          ))}

          {/* Directional kickoff trajectories from occupied kickoff pads to center ball */}
          {allTokens.map((tok) => {
            const coord = PAD_COORDS.find((p) => p.id === tok.padId);
            if (!coord) return null;
            const x = ((tok.side === "blue" ? coord.blueX : coord.orangeX) / 100) * 1000;
            const y = ((tok.side === "blue" ? coord.blueY : coord.orangeY) / 100) * 380;
            const highlighted = selectedTokenKey === tok.entityKey;
            return (
              <line
                key={`vec-${tok.entityKey}`}
                x1={x}
                y1={y}
                x2={500}
                y2={190}
                stroke={
                  highlighted
                    ? "#D9FF3F"
                    : tok.side === "blue"
                      ? "rgba(56,189,248,0.22)"
                      : "rgba(249,115,22,0.22)"
                }
                strokeWidth={highlighted ? 1.8 : 1}
                strokeDasharray="5 5"
              />
            );
          })}
        </svg>

        {/* Side Team Watermarks */}
        <div className="absolute left-5 top-2.5 pointer-events-none flex items-center gap-2">
          <span className="font-fc text-[11px] tracking-[0.16em] text-sky-400/90">
            BLUE ({lineup.blueHumans.length + lineup.blueBots.length})
          </span>
        </div>
        <div className="absolute right-5 top-2.5 pointer-events-none flex items-center gap-2">
          <span className="font-fc text-[11px] tracking-[0.16em] text-orange-400/90">
            ORANGE ({lineup.orangeHumans.length + lineup.orangeBots.length})
          </span>
        </div>

        {/* 10 Interactive Kickoff Spawn Pads (5 Blue + 5 Orange) */}
        {(["blue", "orange"] as const).map((side) => {
          const sideTokens = side === "blue" ? blueTokens : orangeTokens;
          return PAD_COORDS.map((pad) => {
            const xPct = side === "blue" ? pad.blueX : pad.orangeX;
            const yPct = side === "blue" ? pad.blueY : pad.orangeY;
            const occupant = sideTokens.find((t) => t.padId === pad.id);
            const zoneKey = `${side}:${pad.id}`;
            const isHovered = hoverZone === zoneKey;
            const canDropHere =
              activeSelection &&
              (!dragPayload || dragPayload.kind === "human" || dragPayload.sourceSide === side) &&
              (!selectedToken || selectedToken.kind === "human" || selectedToken.side === side);

            const isBotTargetSelected =
              occupant?.kind === "bot" &&
              typeof targetSlot === "object" &&
              targetSlot.side === side &&
              targetSlot.index === occupant.botIndex;

            const isSelectedToken = occupant && selectedTokenKey === occupant.entityKey;

            return (
              <div
                key={zoneKey}
                style={{ left: `${xPct}%`, top: `${yPct}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
                onDragOver={(e) => {
                  if (!canDropHere) return;
                  e.preventDefault();
                  setHoverZone(zoneKey);
                }}
                onDragLeave={() => {
                  if (hoverZone === zoneKey) setHoverZone(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragPayload) {
                    placeOnPad(side, pad.id, dragPayload);
                  }
                }}
              >
                {occupant ? (
                  <motion.div
                    layoutId={`pitch-token-${occupant.entityKey}`}
                    transition={{ type: "spring", stiffness: 460, damping: 34 }}
                    draggable={
                      occupant.kind === "bot"
                        ? canManageAll
                        : Boolean(occupant.userId && canMoveHuman(occupant.userId))
                    }
                    onDragStart={() => {
                      setDragPayload({
                        entityKey: occupant.entityKey,
                        kind: occupant.kind,
                        userId: occupant.userId,
                        sourceSide: side,
                      });
                      setSelectedTokenKey(occupant.entityKey);
                    }}
                    onDragEnd={() => {
                      setDragPayload(null);
                      setHoverZone(null);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      // If user had another player/spectator selected, clicking this pad swaps/places onto it!
                      if (
                        (selectedSpectatorId || (selectedToken && selectedToken.entityKey !== occupant.entityKey)) &&
                        canDropHere
                      ) {
                        placeOnPad(side, pad.id);
                        return;
                      }
                      if (occupant.kind === "bot" && occupant.botIndex !== undefined) {
                        onSelectTargetSlot({ side, index: occupant.botIndex });
                      }
                      setSelectedSpectatorId(null);
                      setSelectedTokenKey((prev) =>
                        prev === occupant.entityKey ? null : occupant.entityKey
                      );
                    }}
                    className={`group relative cursor-grab active:cursor-grabbing rounded px-2 py-1.5 w-[120px] border shadow-[0_6px_18px_rgba(0,0,0,0.55)] transition-colors ${
                      isSelectedToken || isBotTargetSelected
                        ? "bg-[#19202F] border-[#D9FF3F] ring-1 ring-[#D9FF3F]/60"
                        : isHovered
                          ? "bg-[#1B2232] border-[#D9FF3F]"
                          : side === "blue"
                            ? "bg-[#0F1726]/95 border-sky-400/60 hover:border-sky-300"
                            : "bg-[#22140D]/95 border-orange-400/60 hover:border-orange-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1 min-w-0">
                        {occupant.kind === "human" ? (
                          <User
                            className={`w-3 h-3 shrink-0 ${
                              side === "blue" ? "text-sky-400" : "text-orange-400"
                            }`}
                          />
                        ) : (
                          <Bot
                            className={`w-3 h-3 shrink-0 ${
                              side === "blue" ? "text-sky-300/80" : "text-orange-300/80"
                            }`}
                          />
                        )}
                        <span className="text-[11px] font-bold text-white truncate">
                          {occupant.label}
                        </span>
                        {occupant.isLeader && (
                          <Crown className="w-2.5 h-2.5 text-[#D9FF3F] shrink-0" />
                        )}
                      </div>
                      <span className="font-mono-num text-[9px] font-semibold text-[#9AA3B5] shrink-0">
                        {pad.shortLabel}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1 mt-0.5">
                      <span
                        className="text-[9px] font-semibold uppercase tracking-wider truncate"
                        style={{
                          color:
                            occupant.isMe && myTitleText
                              ? myTitleColor || "#D9FF3F"
                              : occupant.kind === "human"
                                ? side === "blue"
                                  ? "#7DD3FC"
                                  : "#FDBA74"
                                : "#8B94A7",
                        }}
                      >
                        {occupant.subLabel}
                      </span>
                      {occupant.kind === "human" &&
                        occupant.userId &&
                        canMoveHuman(occupant.userId) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveHumanTeam(occupant.userId!, "spectator");
                              if (selectedTokenKey === occupant.entityKey) {
                                setSelectedTokenKey(null);
                              }
                            }}
                            className="opacity-70 group-hover:opacity-100 h-4 px-1 rounded bg-[#0B0D12]/80 hover:bg-[#D9FF3F] text-[#9AA3B5] hover:text-[#090A0D] text-[8px] font-fc transition-colors"
                            title="Move to Spectate"
                          >
                            SPEC
                          </button>
                        )}
                    </div>
                  </motion.div>
                ) : (
                  <button
                    type="button"
                    disabled={!canDropHere}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (canDropHere) placeOnPad(side, pad.id);
                    }}
                    title={`${side.toUpperCase()} ${pad.fullLabel}`}
                    className={`h-8 px-2.5 rounded border border-dashed text-[9px] font-mono-num tracking-wider transition-all flex items-center gap-1 ${
                      isHovered
                        ? "bg-[#D9FF3F]/20 border-[#D9FF3F] text-[#D9FF3F] scale-105"
                        : canDropHere
                          ? side === "blue"
                            ? "bg-sky-500/12 border-sky-400/60 text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                            : "bg-orange-500/12 border-orange-400/60 text-orange-200 hover:bg-orange-500/25 cursor-pointer"
                          : "bg-[#0A100E]/55 border-white/12 text-white/25 cursor-default"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        side === "blue" ? "bg-sky-400/50" : "bg-orange-400/50"
                      }`}
                    />
                    <span>{pad.shortLabel}</span>
                  </button>
                )}
              </div>
            );
          });
        })}
      </div>

      {/* INTEGRATED PRESS BOX · SPECTATE DROP DOCK */}
      <div
        onDragOver={(e) => {
          if (dragPayload?.kind === "human") {
            e.preventDefault();
            setHoverZone("spectator");
          }
        }}
        onDragLeave={() => {
          if (hoverZone === "spectator") setHoverZone(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (dragPayload?.kind === "human") {
            dropToSpectate(dragPayload);
          }
        }}
        onClick={() => {
          if (selectedToken?.kind === "human") {
            dropToSpectate(selectedToken);
          }
        }}
        className={`px-4 py-2 border-t flex items-center justify-between gap-3 flex-wrap transition-colors ${
          hoverZone === "spectator"
            ? "bg-[#1A2130] border-[#D9FF3F]"
            : selectedToken?.kind === "human"
              ? "bg-[#11151E] border-[#2C3346] cursor-pointer hover:bg-[#161B27]"
              : "bg-[#0C0E14] border-[#1C202C]"
        }`}
      >
        <div className="flex items-center gap-2 flex-wrap min-h-[28px]">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-fc tracking-[0.14em] text-[#8B94A7] mr-1">
            <Eye className="w-3.5 h-3.5 text-[#D9FF3F]" />
            <span>PRESS BOX · SPECTATORS ({lineup.spectators.length})</span>
          </span>

          {lineup.spectators.length === 0 ? (
            <span className="text-[11px] text-[#586073]">
              {selectedToken?.kind === "human"
                ? `Click here or drag ${selectedToken.label} here to Spectate`
                : "Drag any player here or click SPEC to move them to the Press Box"}
            </span>
          ) : (
            lineup.spectators.map((sp) => {
              const isSelected = selectedSpectatorId === sp.userId;
              const movable = canMoveHuman(sp.userId);
              return (
                <div
                  key={`spec-${sp.userId}`}
                  draggable={movable}
                  onDragStart={() => {
                    setDragPayload({
                      entityKey: `human:${sp.userId}`,
                      kind: "human",
                      userId: sp.userId,
                      sourceSide: "spectator",
                    });
                    setSelectedSpectatorId(sp.userId);
                  }}
                  onDragEnd={() => {
                    setDragPayload(null);
                    setHoverZone(null);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!movable) return;
                    setSelectedTokenKey(null);
                    setSelectedSpectatorId((prev) => (prev === sp.userId ? null : sp.userId));
                  }}
                  className={`h-7 pl-2.5 pr-1 rounded border text-xs flex items-center gap-1.5 transition-colors ${
                    movable ? "cursor-grab active:cursor-grabbing" : ""
                  } ${
                    isSelected
                      ? "bg-[#19202F] border-[#D9FF3F] text-white"
                      : "bg-[#141821] border-[#262C3C] text-[#D7DCE7]"
                  }`}
                >
                  <span className="font-medium">{sp.displayName}</span>
                  {movable && (
                    <div className="inline-flex items-center gap-0.5 ml-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveHumanTeam(sp.userId, "blue");
                          setSelectedSpectatorId(null);
                        }}
                        className="h-5 px-1.5 rounded bg-sky-500/20 hover:bg-sky-400 text-sky-300 hover:text-[#090A0D] text-[9px] font-fc"
                      >
                        +BLU
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveHumanTeam(sp.userId, "orange");
                          setSelectedSpectatorId(null);
                        }}
                        className="h-5 px-1.5 rounded bg-orange-500/20 hover:bg-orange-400 text-orange-300 hover:text-[#090A0D] text-[9px] font-fc"
                      >
                        +ORG
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {lineup.orangeBots.length > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectTargetSlot("all_orange");
              setSelectedTokenKey(null);
            }}
            className={`text-[10px] font-semibold uppercase tracking-wider shrink-0 ${
              targetSlot === "all_orange" ? "text-[#D9FF3F]" : "text-[#6D7588] hover:text-white"
            }`}
          >
            {targetSlot === "all_orange" ? "Bot Pick: All Orange" : "Target All Orange Bots"}
          </button>
        )}
      </div>
    </div>
  );
}
