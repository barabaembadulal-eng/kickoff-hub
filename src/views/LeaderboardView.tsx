import { useMemo, useState } from "react";
import { Bot, Crown, Trophy, User } from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { getRankFromMmr } from "../lib/mmrEngine";
import { RankEmblem } from "../components/RankEmblem";

type BoardSort = "peak" | "1v1" | "2v2" | "3v3" | "tournaments";
type BoardFilter = "all" | "players" | "bots";

export function LeaderboardView() {
  const { leaderboard, profile } = useHubStore();
  const [sortBy, setSortBy] = useState<BoardSort>("peak");
  const [filterBy, setFilterBy] = useState<BoardFilter>("all");

  const counts = useMemo(() => {
    const players = leaderboard.filter((e) => !e.isBot).length;
    const bots = leaderboard.filter((e) => e.isBot).length;
    return { all: leaderboard.length, players, bots };
  }, [leaderboard]);

  const sorted = useMemo(() => {
    const filtered = leaderboard.filter((e) => {
      if (filterBy === "players") return !e.isBot;
      if (filterBy === "bots") return e.isBot;
      return true;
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
  }, [leaderboard, sortBy, filterBy]);

  const getSortMmr = (e: (typeof sorted)[number]) =>
    sortBy === "1v1" ? e.mmr1v1 : sortBy === "2v2" ? e.mmr2v2 : sortBy === "3v3" ? e.mmr3v3 : e.peakMmr;

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-[#090A0D]">
      <div className="px-8 py-5 border-b border-[#1E222E] bg-[#0B0C10] flex items-center justify-between gap-4 flex-wrap shrink-0">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#7D8599]">
            LIVE GLOBAL STANDINGS · PLAYERS &amp; PERSISTENT BOTS
          </div>
          <h1 className="font-fc text-3xl text-white tracking-[-0.03em]">LEADERBOARD</h1>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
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
        <div className="max-w-5xl mx-auto space-y-5">
          {/* Top 3 Podium Cards */}
          {sorted.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {sorted.slice(0, 3).map((entry, idx) => {
                const mmr = getSortMmr(entry);
                const rank = getRankFromMmr(mmr);
                const isFirst = idx === 0;
                const isMe = entry.userId === profile?.userId;
                return (
                  <div
                    key={entry.userId}
                    className={`p-5 rounded-lg border flex items-center justify-between gap-3 ${
                      isFirst
                        ? "bg-[#151A13] border-[#D9FF3F]/70"
                        : !entry.isBot
                          ? "bg-[#0F1818] border-emerald-500/40"
                          : "bg-[#10131C] border-[#222736]"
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
                        <span className="font-fc text-lg text-white truncate">
                          {entry.displayName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        {entry.isBot ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1B2030] border border-[#2A3248] text-[9px] font-fc tracking-wider text-[#9AA3B5]">
                            <Bot className="w-2.5 h-2.5" />
                            <span>BOT{entry.botEngine ? ` · ${entry.botEngine}` : ""}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-fc tracking-wider text-emerald-300">
                            <User className="w-2.5 h-2.5" />
                            <span>{isMe ? "YOU · REAL PLAYER" : "REAL PLAYER"}</span>
                          </span>
                        )}
                      </div>
                      <div className="font-mono-num text-xs text-[#9AA3B5] mt-1.5">
                        {mmr} MMR · {rank.tierName} {rank.divisionRoman}
                      </div>
                      <div className="text-[11px] font-mono-num text-[#6D7588] mt-1 flex items-center gap-3">
                        <span>
                          {entry.wins}W – {entry.losses}L
                        </span>
                        {entry.tournamentWins > 0 && (
                          <span className="text-[#D9FF3F] flex items-center gap-1">
                            <Trophy className="w-3 h-3" />
                            <span>{entry.tournamentWins}</span>
                          </span>
                        )}
                      </div>
                    </div>
                    <RankEmblem rank={rank} size="md" />
                  </div>
                );
              })}
            </div>
          )}

          {/* Full Standings Table */}
          <div className="rounded-lg border border-[#1E222E] bg-[#0E1015] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E222E] text-[10px] font-semibold uppercase tracking-[0.15em] text-[#6D7588] bg-[#0B0C10]">
                  <th className="py-3 px-4 w-16">Rank</th>
                  <th className="py-3 px-4">Competitor</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Tier</th>
                  <th className="py-3 px-4 text-right">MMR</th>
                  <th className="py-3 px-4 text-right">Record</th>
                  <th className="py-3 px-4 text-right">Win %</th>
                  <th className="py-3 px-4 text-right">Trophies</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#181C27] text-xs">
                {sorted.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[#7D8599]">
                      Play a Ranked or Tournament match to appear on the live Global Leaderboard.
                    </td>
                  </tr>
                ) : (
                  sorted.map((entry, idx) => {
                    const mmr = getSortMmr(entry);
                    const rank = getRankFromMmr(mmr);
                    const total = entry.wins + entry.losses;
                    const winPct = total > 0 ? Math.round((entry.wins / total) * 100) : 0;
                    const isMe = entry.userId === profile?.userId;
                    return (
                      <tr
                        key={entry.userId}
                        className={
                          isMe
                            ? "bg-[#D9FF3F]/10 border-l-2 border-l-[#D9FF3F]"
                            : !entry.isBot
                              ? "bg-emerald-500/[0.04] border-l-2 border-l-emerald-400/70 hover:bg-emerald-500/[0.08]"
                              : "hover:bg-[#131722]"
                        }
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
                            {isMe && (
                              <span className="text-[9px] font-fc px-1.5 py-0.5 rounded bg-[#D9FF3F] text-[#090A0D]">
                                YOU
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4">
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
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <RankEmblem rank={rank} size="sm" />
                            <span className="text-[#C4CBD9]">
                              {rank.tierName} {rank.divisionRoman}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-white">
                          {mmr}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-[#9AA3B5]">
                          {entry.wins}W – {entry.losses}L
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-[#C4CBD9]">
                          {total > 0 ? `${winPct}%` : "–"}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-[#D9FF3F]">
                          {entry.tournamentWins}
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
    </div>
  );
}
