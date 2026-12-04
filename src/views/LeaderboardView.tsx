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
  computeCompetitorRating,
  getHumanConsistencyForMmr,
  getRankFromMmr,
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

  // Defensive client-side deduplication so a human player NEVER renders twice
  const dedupedBoard = useMemo(() => {
    const seen = new Set<string>();
    return leaderboard.filter((e) => {
      if (e.isBot) return true;
      const key =
        e.platform && e.platformId
          ? `acct:${e.platform}:${e.platformId.toLowerCase()}`
          : `name:${e.displayName.trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [leaderboard]);

  const counts = useMemo(() => {
    const players = dedupedBoard.filter((e) => !e.isBot).length;
    const bots = dedupedBoard.filter((e) => e.isBot).length;
    return { all: dedupedBoard.length, players, bots };
  }, [dedupedBoard]);

  const sorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = dedupedBoard.filter((e) => {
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
    const copy = [...filtered];
    copy.sort((a, b) => {
      if (sortBy === "1v1") return b.mmr1v1 - a.mmr1v1;
      if (sortBy === "2v2") return b.mmr2v2 - a.mmr2v2;
      if (sortBy === "3v3") return b.mmr3v3 - a.mmr3v3;
      if (sortBy === "tournaments") return b.tournamentWins - a.tournamentWins || b.peakMmr - a.peakMmr;
      return b.peakMmr - a.peakMmr || b.wins - a.wins;
    });
    return copy;
  }, [dedupedBoard, sortBy, filterBy, searchQuery]);

  const getSortMmr = (e: LeaderboardEntry) =>
    sortBy === "1v1" ? e.mmr1v1 : sortBy === "2v2" ? e.mmr2v2 : sortBy === "3v3" ? e.mmr3v3 : e.peakMmr;

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-[#090A0D]">
      <div className="px-8 py-5 border-b border-[#1E222E] bg-[#0B0C10] flex items-center justify-between gap-4 flex-wrap shrink-0">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#7D8599]">
            LIVE GLOBAL STANDINGS · CLICK ANY PLAYER OR BOT FOR PRO STAT CARD &amp; TRACKER
          </div>
          <h1 className="font-fc text-3xl text-white tracking-[-0.03em]">LEADERBOARD &amp; TRACKER</h1>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {!profile?.verified && (
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className="h-9 px-3 rounded bg-[#151A26] hover:bg-[#1E2536] border border-sky-400/45 text-sky-200 font-fc text-xs tracking-wider flex items-center gap-1.5 press-scale"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
              <span>LINK STEAM / EPIC</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setRankLadderOpen(true)}
            className="h-9 px-3 rounded bg-[#151A26] hover:bg-[#1E2536] border border-[#2A3348] text-[#D7DCE7] hover:text-white font-fc text-xs tracking-wider flex items-center gap-1.5 press-scale"
          >
            <Award className="w-3.5 h-3.5 text-[#D9FF3F]" />
            <span>RANK LADDER</span>
          </button>
          <button
            type="button"
            onClick={() => setMyStatsModalOpen(true)}
            className="h-9 px-3.5 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-xs tracking-wider flex items-center gap-1.5 press-scale"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>MY STATS CARD</span>
          </button>

          {/* Quick Tracker Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6D7588] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search player, bot, role, rank..."
              className="h-9 pl-8 pr-3 w-56 rounded bg-[#12151D] border border-[#222736] focus:border-[#D9FF3F]/70 focus:outline-none text-xs text-white placeholder:text-[#636C80]"
            />
          </div>

          {/* Real Players vs Bots Filter */}
          <div className="inline-flex p-1 rounded bg-[#12151D] border border-[#222736]">
            {(
              [
                ["all", `ALL (${counts.all})`],
                ["players", `REAL PLAYERS (${counts.players})`],
                ["bots", `BOTS (${counts.bots})`],
              ] as Array<[BoardFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilterBy(id)}
                className={`h-8 px-3 rounded font-fc text-xs tracking-wider transition-colors ${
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

          {/* Playlist / Metric Sort */}
          <div className="inline-flex p-1 rounded bg-[#12151D] border border-[#222736]">
            {(
              [
                ["peak", "OVERALL PEAK"],
                ["1v1", "1V1 DUEL"],
                ["2v2", "2V2 DOUBLES"],
                ["3v3", "3V3 STANDARD"],
                ["tournaments", "TROPHIES"],
              ] as Array<[BoardSort, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSortBy(id)}
                className={`h-8 px-3.5 rounded font-fc text-xs tracking-wider transition-colors ${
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
        <div className="max-w-6xl mx-auto space-y-5">
          {/* Animated Top 3 Podium Pro Cards */}
          {sorted.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {sorted.slice(0, 3).map((entry, idx) => {
                const mmr = getSortMmr(entry);
                const rank = getRankFromMmr(mmr);
                const isFirst = idx === 0;
                const isMe = entry.userId === profile?.userId;
                const consistency = entry.consistency ?? getHumanConsistencyForMmr(mmr);
                const rating = computeCompetitorRating({
                  wins: entry.wins,
                  losses: entry.losses,
                  consistency,
                  mmr,
                });
                return (
                  <motion.button
                    key={entry.userId}
                    type="button"
                    onClick={() => setSelectedEntry(entry)}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.06, type: "spring", stiffness: 320, damping: 26 }}
                    whileHover={{ y: -3, scale: 1.012 }}
                    whileTap={{ scale: 0.99 }}
                    className={`group text-left p-5 rounded-xl border flex items-center justify-between gap-3 transition-colors relative overflow-hidden ${
                      isFirst
                        ? "bg-[linear-gradient(145deg,#181F15_0%,#0F131A_100%)] border-[#D9FF3F]/75 shadow-[0_12px_36px_rgba(217,255,63,0.12)]"
                        : !entry.isBot
                          ? "bg-[linear-gradient(145deg,#0F1C1A_0%,#0E121B_100%)] border-emerald-500/45"
                          : "bg-[linear-gradient(145deg,#121623_0%,#0C0F17_100%)] border-[#22293B] hover:border-[#3A4664]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-fc text-xl ${
                            isFirst ? "text-[#D9FF3F]" : "text-[#8B94A7]"
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        {isFirst && <Crown className="w-4 h-4 text-[#D9FF3F]" />}
                        <span className="font-fc italic text-lg text-white truncate">
                          {entry.displayName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        {entry.isBot ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1B2030] border border-[#2A3248] text-[9px] font-fc tracking-wider text-[#9AA3B5]">
                            <Bot className="w-2.5 h-2.5" />
                            <span>BOT{entry.botEngine ? ` · ${entry.botEngine}` : ""}</span>
                          </span>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-fc tracking-wider text-emerald-300">
                              <User className="w-2.5 h-2.5" />
                              <span>{isMe ? "YOU · REAL PLAYER" : "REAL PLAYER"}</span>
                            </span>
                            {entry.platform && (
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-fc tracking-wider border ${
                                  entry.platform === "steam"
                                    ? "bg-sky-500/20 border-sky-400/40 text-sky-300"
                                    : "bg-indigo-500/20 border-indigo-400/40 text-indigo-300"
                                }`}
                              >
                                {entry.platform === "steam" ? "STEAM" : "EPIC"}
                                {entry.platformHandle ? `: ${entry.platformHandle}` : ""}
                              </span>
                            )}
                          </>
                        )}
                        <span className="text-[9px] font-mono-num px-1.5 py-0.5 rounded bg-white/6 text-[#C4CBD9]">
                          {consistency}% CONS · {rating.toFixed(2)} RTG
                        </span>
                      </div>
                      <div className="font-mono-num text-xs text-[#9AA3B5] mt-2">
                        {mmr} MMR · {rank.tierName} {rank.divisionRoman}
                      </div>
                      <div className="text-[11px] font-mono-num text-[#6D7588] mt-1 flex items-center gap-3">
                        <span>
                          {entry.wins}W – {entry.losses}L
                        </span>
                        <span className="text-[#D9FF3F] opacity-80 group-hover:opacity-100 flex items-center gap-1">
                          <Radar className="w-3 h-3" />
                          <span>OPEN CARD</span>
                        </span>
                      </div>
                    </div>
                    <RankEmblem rank={rank} size="md" />
                  </motion.button>
                );
              })}
            </div>
          )}

          {/* Full Standings Table */}
          <div className="rounded-xl border border-[#1E222E] bg-[#0E1015] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E222E] text-[10px] font-semibold uppercase tracking-[0.15em] text-[#6D7588] bg-[#0B0C10]">
                  <th className="py-3 px-4 w-14">Rank</th>
                  <th className="py-3 px-4">Competitor</th>
                  <th className="py-3 px-4">Type &amp; Role</th>
                  <th className="py-3 px-4">Tier</th>
                  <th className="py-3 px-4 text-right">Consistency</th>
                  <th className="py-3 px-4 text-right">MMR</th>
                  <th className="py-3 px-4 text-right">Record</th>
                  <th className="py-3 px-4 text-right">Tracker</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#181C27] text-xs">
                {sorted.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[#7D8599]">
                      No competitors match your filter. Play a Ranked match or clear the search filter.
                    </td>
                  </tr>
                ) : (
                  sorted.map((entry, idx) => {
                    const mmr = getSortMmr(entry);
                    const rank = getRankFromMmr(mmr);
                    const total = entry.wins + entry.losses;
                    const consistency = entry.consistency ?? getHumanConsistencyForMmr(mmr);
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
                        <td className="py-3 px-4 font-fc text-sm text-white tabular-nums">
                          #{idx + 1}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                entry.isBot
                                  ? "bg-[#4A5568]"
                                  : entry.online
                                    ? "bg-emerald-400"
                                    : "bg-[#3A4154]"
                              }`}
                            />
                            <span className="font-semibold text-white">{entry.displayName}</span>
                            {!entry.isBot && entry.platform && (
                              <span
                                className={`text-[9px] font-fc px-1.5 py-0.5 rounded border ${
                                  entry.platform === "steam"
                                    ? "bg-sky-500/15 border-sky-400/40 text-sky-300"
                                    : "bg-indigo-500/15 border-indigo-400/40 text-indigo-300"
                                }`}
                                title={`Verified ${entry.platform.toUpperCase()} account: ${entry.platformHandle || entry.displayName}`}
                              >
                                {entry.platform === "steam" ? "STEAM" : "EPIC"}
                                {entry.platformHandle &&
                                entry.platformHandle.toLowerCase() !== entry.displayName.toLowerCase()
                                  ? ` · ${entry.platformHandle}`
                                  : ""}
                              </span>
                            )}
                            {isMe && (
                              <span className="text-[9px] font-fc px-1.5 py-0.5 rounded bg-[#D9FF3F] text-[#090A0D]">
                                YOU
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {entry.isBot ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#161A26] border border-[#252C3F] text-[10px] font-fc tracking-wide text-[#8B94A7]">
                                <Bot className="w-3 h-3" />
                                <span>{entry.botEngine ? `BOT · ${entry.botEngine}` : "BOT"}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/45 text-[10px] font-fc tracking-wide text-emerald-300">
                                <User className="w-3 h-3" />
                                <span>REAL PLAYER</span>
                              </span>
                            )}
                            {entry.role && (
                              <span className="text-[10px] text-[#7D8599] font-medium">
                                {entry.role}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <RankEmblem rank={rank} size="sm" />
                            <span className="text-[#C4CBD9]">
                              {rank.tierName} {rank.divisionRoman}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                              consistency >= 95
                                ? "bg-[#D9FF3F]/15 text-[#D9FF3F]"
                                : consistency >= 80
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : "bg-[#1A2030] text-[#B6C0D4]"
                            }`}
                          >
                            {consistency}%
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-white">
                          {mmr}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-[#9AA3B5]">
                          {entry.wins}W – {entry.losses}L
                          {entry.tournamentWins > 0 && (
                            <span className="ml-2 text-[#D9FF3F] inline-flex items-center gap-0.5">
                              <Trophy className="w-3 h-3" />
                              {entry.tournamentWins}
                            </span>
                          )}
                          {total === 0 ? "" : ""}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {!entry.isBot && !isMe && !friendIdSet.has(entry.userId) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  sendFriendRequestToUser(entry.userId);
                                }}
                                title="Send Friend Request"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500/15 hover:bg-sky-500/30 border border-sky-400/35 text-sky-300 font-fc text-[10px] tracking-wider transition-colors"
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
                                title="Invite to Squad (no friend required)"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#D9FF3F]/15 hover:bg-[#D9FF3F] border border-[#D9FF3F]/40 text-[#D9FF3F] hover:text-[#090A0D] font-fc text-[10px] tracking-wider transition-colors"
                              >
                                <Send className="w-3 h-3" />
                                <span>INVITE</span>
                              </button>
                            )}
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#161C2A] hover:bg-[#D9FF3F] text-[#C4CBD9] hover:text-[#090A0D] font-fc text-[10px] tracking-wider transition-colors">
                              <Radar className="w-3 h-3" />
                              <span>CARD</span>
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

      {/* Animated HLTV x FC 27 Competitor Stat Card & Progress Tracker Modal */}
      <CompetitorTrackerModal
        entry={selectedEntry}
        isMe={Boolean(selectedEntry && selectedEntry.userId === profile?.userId)}
        onClose={() => setSelectedEntry(null)}
      />
    </div>
  );
}
