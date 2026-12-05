import { useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  Award,
  BarChart3,
  Bot,
  Crown,
  Radar,
  Search,
  Send,
  ShieldCheck,
  Trophy,
  User,
  UserPlus,
} from "lucide-react";
import { useHubStore } from "../store/hubStore";
import {
  formatRankDisplay,
  getBotSupportedModes,
  getHumanConsistencyForMmr,
  getRankFromMmr,
  isPlacementPlaylist,
  PLACEMENT_MATCHES_REQUIRED,
} from "../lib/mmrEngine";
import { RankEmblem } from "../components/RankEmblem";
import { CompetitorTrackerModal } from "../components/CompetitorTrackerModal";
import type { LeaderboardEntry } from "../types/hub";

type BoardSort = "peak" | "1v1" | "2v2" | "3v3" | "tournaments";
type BoardFilter = "all" | "players" | "bots";

export function LeaderboardView() {
  const {
    leaderboard,
    profile,
    career,
    displayName,
    friends,
    setMyStatsModalOpen,
    setAccountModalOpen,
    setRankLadderOpen,
    sendFriendRequestToUser,
    inviteFriend,
  } = useHubStore();
  const friendIdSet = useMemo(() => new Set(friends.map((f) => f.userId)), [friends]);
  const [sortBy, setSortBy] = useState<BoardSort>("peak");
  const [filterBy, setFilterBy] = useState<BoardFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEntry, setSelectedEntry] = useState<LeaderboardEntry | null>(null);

  // Defensive client-side deduplication + mode-specific bot eligibility filtering!
  // Ensures 1v1 / 2v2 / 3v3 tabs ONLY display bots that genuinely play that mode
  // and REAL PLAYERS never contains bots or test rows.
  const dedupedBoard = useMemo(() => {
    const seen = new Set<string>();
    return leaderboard.filter((e) => {
      if (e.isBot) {
        if (sortBy === "1v1" || sortBy === "2v2" || sortBy === "3v3") {
          const modes =
            Array.isArray(e.supportedModes) && e.supportedModes.length > 0
              ? e.supportedModes
              : getBotSupportedModes(e.userId, e.botEngine);
          if (!modes.includes(sortBy)) return false;
        }
        return true;
      }
      const uid = String(e.userId || "").toLowerCase();
      if (uid.startsWith("bot:") || uid.startsWith("smoke-") || uid.startsWith("probe-")) return false;
      const key =
        e.platform && e.platformId
          ? `acct:${e.platform}:${e.platformId.toLowerCase()}`
          : `name:${e.displayName.trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [leaderboard, sortBy]);

  const counts = useMemo(() => {
    const players = dedupedBoard.filter((e) => !e.isBot).length;
    const bots = dedupedBoard.filter((e) => e.isBot).length;
    return { all: dedupedBoard.length, players, bots };
  }, [dedupedBoard]);

  const getSortMmr = (e: LeaderboardEntry) =>
    sortBy === "1v1" ? e.mmr1v1 : sortBy === "2v2" ? e.mmr2v2 : sortBy === "3v3" ? e.mmr3v3 : e.peakMmr;

  const fullSortedAll = useMemo(() => {
    const copy = [...dedupedBoard];
    copy.sort((a, b) => {
      if (sortBy === "1v1") return b.mmr1v1 - a.mmr1v1;
      if (sortBy === "2v2") return b.mmr2v2 - a.mmr2v2;
      if (sortBy === "3v3") return b.mmr3v3 - a.mmr3v3;
      if (sortBy === "tournaments") return b.tournamentWins - a.tournamentWins || b.peakMmr - a.peakMmr;
      return b.peakMmr - a.peakMmr || b.wins - a.wins;
    });
    return copy;
  }, [dedupedBoard, sortBy]);

  const sorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return fullSortedAll.filter((e) => {
      if (filterBy === "players" && e.isBot) return false;
      if (filterBy === "bots" && !e.isBot) return false;
      if (!q) return true;
      return (
        e.displayName.toLowerCase().includes(q) ||
        (e.platform || "").toLowerCase().includes(q) ||
        (e.platformHandle || "").toLowerCase().includes(q) ||
        (e.botEngine || "").toLowerCase().includes(q) ||
        (e.role || "").toLowerCase().includes(q) ||
        getRankFromMmr(e.peakMmr).tierName.toLowerCase().includes(q)
      );
    });
  }, [fullSortedAll, filterBy, searchQuery]);

  // Pinned personal standing so the player ALWAYS knows their exact rank without scrolling
  const myStanding = useMemo(() => {
    const idx = fullSortedAll.findIndex((e) => e.userId === profile?.userId);
    if (idx >= 0) {
      const e = fullSortedAll[idx];
      const mmr = getSortMmr(e);
      const total = e.wins + e.losses;
      return {
        pos: idx + 1,
        totalBoard: fullSortedAll.length,
        name: e.displayName,
        mmr,
        rank: getRankFromMmr(mmr),
        wins: e.wins,
        losses: e.losses,
        winRate: total > 0 ? Math.round((e.wins / total) * 100) : 0,
        entry: e,
      };
    }
    const pls = career?.playlists;
    const mmr =
      sortBy === "1v1"
        ? pls?.ranked_1v1?.mmr ?? 600
        : sortBy === "2v2"
          ? pls?.ranked_2v2?.mmr ?? 600
          : sortBy === "3v3"
            ? pls?.ranked_3v3?.mmr ?? 600
            : Math.max(pls?.ranked_1v1?.mmr ?? 600, pls?.ranked_2v2?.mmr ?? 600, pls?.ranked_3v3?.mmr ?? 600);
    const wins = pls ? Object.values(pls).reduce((a, p) => a + (p?.wins || 0), 0) : 0;
    const losses = pls ? Object.values(pls).reduce((a, p) => a + (p?.losses || 0), 0) : 0;
    const total = wins + losses;
    return {
      pos: fullSortedAll.filter((e) => getSortMmr(e) > mmr).length + 1,
      totalBoard: Math.max(1, fullSortedAll.length),
      name: profile?.displayName || displayName || "You",
      mmr,
      rank: getRankFromMmr(mmr),
      wins,
      losses,
      winRate: total > 0 ? Math.round((wins / total) * 100) : 0,
      entry: null as LeaderboardEntry | null,
    };
  }, [fullSortedAll, profile, career, displayName, sortBy]);

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-[#090A0D]">
      {/* Clean Header Toolbar */}
      <div className="px-8 py-4 border-b border-[#1E222E] bg-[#0B0C10] flex items-center justify-between gap-4 flex-wrap shrink-0">
        <h1 className="font-fc text-3xl text-white tracking-[-0.03em]">LEADERBOARD</h1>

        <div className="flex items-center gap-2.5 flex-wrap">
          {!profile?.verified && (
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className="h-9 px-3 rounded-md bg-[#151A26] hover:bg-[#1E2536] border border-sky-400/45 text-sky-200 font-fc text-xs tracking-wider flex items-center gap-1.5 press-scale"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
              <span>VERIFY</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setRankLadderOpen(true)}
            className="h-9 px-3 rounded-md bg-[#151A26] hover:bg-[#1E2536] border border-[#2A3348] text-[#D7DCE7] hover:text-white font-fc text-xs tracking-wider flex items-center gap-1.5 press-scale"
          >
            <Award className="w-3.5 h-3.5 text-[#D9FF3F]" />
            <span>RANK LADDER</span>
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6D7588] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name or rank..."
              className="h-9 pl-8 pr-3 w-48 rounded-md bg-[#12151D] border border-[#222736] focus:border-[#D9FF3F]/70 focus:outline-none text-xs text-white placeholder:text-[#636C80]"
            />
          </div>

          <div className="inline-flex p-1 rounded-md bg-[#12151D] border border-[#222736]">
            {(
              [
                ["all", `ALL (${counts.all})`],
                ["players", `PLAYERS (${counts.players})`],
                ["bots", `BOTS (${counts.bots})`],
              ] as Array<[BoardFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilterBy(id)}
                className={`h-7 px-2.5 rounded font-fc text-xs tracking-wider transition-colors ${
                  filterBy === id
                    ? id === "players"
                      ? "bg-emerald-400 text-[#090A0D]"
                      : "bg-[#242B3D] text-white"
                    : "text-[#8B94A7] hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex p-1 rounded-md bg-[#12151D] border border-[#222736]">
            {(
              [
                ["peak", "PEAK"],
                ["1v1", "1V1"],
                ["2v2", "2V2"],
                ["3v3", "3V3"],
                ["tournaments", "CUPS"],
              ] as Array<[BoardSort, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSortBy(id)}
                className={`h-7 px-3 rounded font-fc text-xs tracking-wider transition-colors ${
                  sortBy === id ? "bg-[#D9FF3F] text-[#090A0D]" : "text-[#8B94A7] hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-8 py-6">
        <div className="max-w-6xl mx-auto space-y-6">
          {/* PINNED YOUR STANDING SUMMARY CARD */}
          <div className="rounded-xl border border-[#D9FF3F]/35 bg-[linear-gradient(135deg,#141B14_0%,#0E121B_60%,#0D1017_100%)] p-5 flex items-center justify-between gap-6 flex-wrap">
            <div className="flex items-center gap-4 min-w-0">
              <div className="px-3.5 py-2 rounded-lg bg-[#D9FF3F]/12 border border-[#D9FF3F]/35 text-center shrink-0">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[#D9FF3F]">
                  YOUR RANK
                </div>
                <div className="font-fc text-2xl text-white leading-tight tabular-nums">
                  #{myStanding.pos}
                </div>
              </div>
              <RankEmblem rank={myStanding.rank} size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-fc text-xl text-white truncate">{myStanding.name}</span>
                  <span className="text-[10px] font-fc px-2 py-0.5 rounded bg-[#D9FF3F] text-[#090A0D]">
                    YOU
                  </span>
                </div>
                <div className="text-xs text-[#A9B2C5] mt-0.5 flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-white">{formatRankDisplay(myStanding.rank)}</span>
                  <span>·</span>
                  <span className="font-mono-num">{myStanding.mmr} MMR</span>
                  {myStanding.rank.nextDivisionLabel && (
                    <>
                      <span>·</span>
                      <span className="text-[#D9FF3F] font-mono-num">
                        +{myStanding.rank.mmrToNextDivision} MMR to {myStanding.rank.nextDivisionLabel}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4 flex-wrap">
              <div className="px-3.5 py-2 rounded-lg bg-[#0B0E16] border border-[#22293B] text-right font-mono-num">
                <div className="text-[10px] uppercase tracking-wider text-[#7D8599]">Record</div>
                <div className="text-sm font-bold text-white">
                  {myStanding.wins}W – {myStanding.losses}L{" "}
                  <span className="text-emerald-400">({myStanding.winRate}%)</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMyStatsModalOpen(true)}
                className="h-10 px-4 rounded-lg bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-xs tracking-wider flex items-center gap-2 press-scale"
              >
                <BarChart3 className="w-4 h-4" />
                <span>MY STATS CARD</span>
              </button>
            </div>
          </div>

          {/* Clean Top 3 Podium Cards */}
          {sorted.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {sorted.slice(0, 3).map((entry, idx) => {
                const mmr = getSortMmr(entry);
                const rank = getRankFromMmr(mmr);
                const isFirst = idx === 0;
                const isMe = entry.userId === profile?.userId;
                const total = entry.wins + entry.losses;
                const wr = total > 0 ? Math.round((entry.wins / total) * 100) : 0;
                return (
                  <motion.button
                    key={entry.userId}
                    type="button"
                    onClick={() => setSelectedEntry(entry)}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.05, duration: 0.2 }}
                    className={`group text-left p-5 rounded-xl border flex items-center justify-between gap-4 transition-all press-scale ${
                      isFirst
                        ? "bg-[linear-gradient(145deg,#181F15_0%,#0F131A_100%)] border-[#D9FF3F]/70 shadow-[0_12px_32px_rgba(217,255,63,0.1)]"
                        : !entry.isBot
                          ? "bg-[linear-gradient(145deg,#0F1C1A_0%,#0E121B_100%)] border-emerald-500/45"
                          : "bg-[#0F131D] border-[#22293B] hover:border-[#3A4664]"
                    }`}
                  >
                    <div className="min-w-0 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className={`font-fc text-xl ${isFirst ? "text-[#D9FF3F]" : "text-[#8B94A7]"}`}>
                          #{idx + 1}
                        </span>
                        {isFirst && <Crown className="w-4 h-4 text-[#D9FF3F] shrink-0" />}
                        <span className="font-fc text-lg text-white truncate">{entry.displayName}</span>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {entry.isBot ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#181D2B] border border-[#283044] text-[10px] font-fc tracking-wider text-[#9AA3B5]">
                            <Bot className="w-3 h-3" />
                            <span>BOT</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-fc tracking-wider text-emerald-300">
                            <User className="w-3 h-3" />
                            <span>{isMe ? "YOU" : "PLAYER"}</span>
                          </span>
                        )}
                        <span className="text-xs text-[#C4CBD9] whitespace-nowrap">
                          {formatRankDisplay(rank)}
                        </span>
                      </div>

                      <div className="flex items-baseline gap-3 font-mono-num">
                        <span className="text-lg font-bold text-white">{mmr} MMR</span>
                        <span className="text-xs text-[#8B94A7]">
                          {entry.wins}W–{entry.losses}L{total > 0 ? ` (${wr}%)` : ""}
                        </span>
                      </div>
                    </div>
                    <RankEmblem rank={rank} size="md" />
                  </motion.button>
                );
              })}
            </div>
          )}

          {/* Clean, Scannable Standings Table */}
          <div className="rounded-xl border border-[#1E222E] bg-[#0E1015] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E222E] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7D8599] bg-[#0B0C10]">
                  <th className="py-3.5 px-5 w-16">Rank</th>
                  <th className="py-3.5 px-4">Player</th>
                  <th className="py-3.5 px-4">Rank Tier</th>
                  <th className="py-3.5 px-4 text-right">MMR</th>
                  <th className="py-3.5 px-4 text-right">Win / Loss</th>
                  <th className="py-3.5 px-4 text-right">Consistency</th>
                  <th className="py-3.5 px-5 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#181C27] text-xs">
                {sorted.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-14 text-center text-[#7D8599]">
                      No players match your search.
                    </td>
                  </tr>
                ) : (
                  sorted.map((entry, idx) => {
                    const mmr = getSortMmr(entry);
                    const rank = getRankFromMmr(mmr);
                    const total = entry.wins + entry.losses;
                    const winRate = total > 0 ? Math.round((entry.wins / total) * 100) : 0;
                    // 100% REAL consistency for human players (null -> "—" when 0 matches; NEVER fake MMR guess!)
                    const consistency: number | null = entry.isBot
                      ? (entry.consistency ?? getHumanConsistencyForMmr(mmr))
                      : total > 0 && typeof entry.consistency === "number" && entry.consistency > 0
                        ? entry.consistency
                        : null;
                    const modeMatches =
                      sortBy === "1v1"
                        ? entry.matches1v1
                        : sortBy === "2v2"
                          ? entry.matches2v2
                          : sortBy === "3v3"
                            ? entry.matches3v3
                            : undefined;
                    const isUnrankedInMode =
                      !entry.isBot &&
                      typeof modeMatches === "number" &&
                      isPlacementPlaylist(modeMatches, false);
                    const isMe = entry.userId === profile?.userId;
                    return (
                      <tr
                        key={entry.userId}
                        onClick={() => setSelectedEntry(entry)}
                        className={`cursor-pointer transition-colors ${
                          isMe
                            ? "bg-[#D9FF3F]/10 border-l-2 border-l-[#D9FF3F] hover:bg-[#D9FF3F]/15"
                            : !entry.isBot
                              ? "bg-emerald-500/[0.04] border-l-2 border-l-emerald-400/70 hover:bg-emerald-500/[0.1]"
                              : "hover:bg-[#141926]"
                        }`}
                      >
                        <td className="py-3.5 px-5 font-fc text-sm text-white tabular-nums">
                          #{idx + 1}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                entry.isBot
                                  ? "bg-[#4A5568]"
                                  : entry.online
                                    ? "bg-emerald-400"
                                    : "bg-[#3A4154]"
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-sm text-white">
                                  {entry.displayName}
                                </span>
                                {isMe && (
                                  <span className="text-[9px] font-fc px-1.5 py-0.5 rounded bg-[#D9FF3F] text-[#090A0D]">
                                    YOU
                                  </span>
                                )}
                                {!entry.isBot && !isMe && (
                                  <span className="text-[9px] font-fc px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300">
                                    PLAYER
                                  </span>
                                )}
                                {!entry.isBot && entry.platform && (
                                  <span
                                    className={`text-[9px] font-fc px-1.5 py-0.5 rounded border ${
                                      entry.platform === "steam"
                                        ? "bg-sky-500/15 border-sky-400/40 text-sky-300"
                                        : "bg-indigo-500/15 border-indigo-400/40 text-indigo-300"
                                    }`}
                                  >
                                    {entry.platform === "steam" ? "STEAM" : "EPIC"}
                                  </span>
                                )}
                                {entry.isBot && (
                                  <span className="text-[9px] font-fc px-1.5 py-0.5 rounded bg-[#181D2B] border border-[#262E42] text-[#8B94A7]">
                                    BOT
                                  </span>
                                )}
                              </div>
                              {entry.role && (
                                <div className="text-[11px] text-[#7D8599] mt-0.5">
                                  {entry.role}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <RankEmblem rank={rank} size="sm" />
                            <span className="text-xs font-medium text-[#D7DCE7] whitespace-nowrap">
                              {isUnrankedInMode
                                ? `Unranked (${modeMatches}/${PLACEMENT_MATCHES_REQUIRED})`
                                : formatRankDisplay(rank)}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono-num text-sm font-bold text-white tabular-nums">
                          {mmr}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono-num">
                          <div className="inline-flex flex-col items-end gap-1">
                            <div className="text-xs text-[#C4CBD9] whitespace-nowrap">
                              {entry.wins}W – {entry.losses}L
                              {total > 0 && (
                                <span className="ml-1.5 text-[#8B94A7]">({winRate}%)</span>
                              )}
                              {entry.tournamentWins > 0 && (
                                <span className="ml-1.5 text-[#D9FF3F] inline-flex items-center gap-0.5">
                                  <Trophy className="w-3 h-3" />
                                  {entry.tournamentWins}
                                </span>
                              )}
                            </div>
                            {total > 0 && (
                              <div className="w-20 h-1 rounded-full bg-[#1C2232] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-400"
                                  style={{ width: `${winRate}%` }}
                                />
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono-num">
                          {consistency === null ? (
                            <span className="text-xs text-[#64748B]" title="Play matches to measure real consistency">
                              —
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-2 justify-end">
                              <div className="w-12 h-1.5 rounded-full bg-[#1C2232] overflow-hidden hidden sm:block">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${consistency}%`,
                                    backgroundColor:
                                      consistency >= 95 ? "#D9FF3F" : consistency >= 80 ? "#34D399" : "#64748B",
                                  }}
                                />
                              </div>
                              <span className="text-xs font-semibold text-[#C4CBD9] tabular-nums w-9 text-right">
                                {consistency}%
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {!entry.isBot && !isMe && !friendIdSet.has(entry.userId) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  sendFriendRequestToUser(entry.userId);
                                }}
                                title="Send Friend Request"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/15 hover:bg-sky-500/30 border border-sky-400/35 text-sky-300 font-fc text-[10px] tracking-wider transition-colors"
                              >
                                <UserPlus className="w-3 h-3" />
                                <span>ADD</span>
                              </button>
                            )}
                            {!entry.isBot && !isMe && entry.online && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  inviteFriend(entry.userId);
                                }}
                                title="Invite to Squad"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#D9FF3F]/15 hover:bg-[#D9FF3F] border border-[#D9FF3F]/40 text-[#D9FF3F] hover:text-[#090A0D] font-fc text-[10px] tracking-wider transition-colors"
                              >
                                <Send className="w-3 h-3" />
                                <span>INVITE</span>
                              </button>
                            )}
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#161C2A] hover:bg-[#D9FF3F] text-[#C4CBD9] hover:text-[#090A0D] font-fc text-[10px] tracking-wider transition-colors">
                              <Radar className="w-3 h-3" />
                              <span>STATS</span>
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <CompetitorTrackerModal
        entry={selectedEntry}
        isMe={Boolean(selectedEntry && selectedEntry.userId === profile?.userId)}
        onClose={() => setSelectedEntry(null)}
      />
    </div>
  );
}
