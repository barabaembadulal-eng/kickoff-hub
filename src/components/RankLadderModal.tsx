import { useState } from "react";
import { Award, Check, X } from "lucide-react";
import { useHubStore } from "../store/hubStore";
import {
  RANK_BANDS,
  getHumanConsistencyForMmr,
  getRankDivisions,
  getRankFromMmr,
  type PlaylistId,
} from "../lib/mmrEngine";
import { RankEmblem } from "./RankEmblem";

const PLAYLIST_TABS: Array<{ id: PlaylistId; label: string }> = [
  { id: "ranked_1v1", label: "1V1 DUEL" },
  { id: "ranked_2v2", label: "2V2 DOUBLES" },
  { id: "ranked_3v3", label: "3V3 STANDARD" },
];

export function RankLadderModal() {
  const { rankLadderOpen, setRankLadderOpen, career } = useHubStore();
  const [selectedPlaylist, setSelectedPlaylist] = useState<PlaylistId>("ranked_2v2");

  if (!rankLadderOpen) return null;

  const currentMmr = career?.playlists?.[selectedPlaylist]?.mmr ?? 600;
  const currentRank = getRankFromMmr(currentMmr);
  const bandsTopDown = [...RANK_BANDS].reverse();

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setRankLadderOpen(false)}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] rounded-xl bg-[#0B0E16] border border-[#252D40] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#1E2434] bg-[#090B11] flex items-center justify-between gap-4 flex-wrap shrink-0">
          <div className="flex items-center gap-3">
            <Award className="w-5 h-5 text-[#D9FF3F]" />
            <div>
              <h2 className="font-fc text-xl text-white tracking-wide">
                RANK LADDER &amp; DIVISION MMR THRESHOLDS
              </h2>
              <p className="text-[11px] text-[#8B94A7]">
                Exact MMR needed for every Rank &amp; Division (Div I – IV) from Bronze I to Supersonic Legend
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex p-0.5 rounded bg-[#121622] border border-[#232A3C]">
              {PLAYLIST_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedPlaylist(t.id)}
                  className={`h-7 px-3 rounded font-fc text-[11px] tracking-wider transition-colors ${
                    selectedPlaylist === t.id
                      ? "bg-[#D9FF3F] text-[#090A0D]"
                      : "text-[#8B94A7] hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setRankLadderOpen(false)}
              aria-label="Close Rank Ladder"
              className="w-8 h-8 rounded bg-[#141824] hover:bg-[#1E2436] flex items-center justify-center text-[#8B94A7] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Current Player Rank & Exact Division Progress Banner */}
        <div className="px-6 py-3.5 border-b border-[#1E2434] bg-[#101522] flex items-center justify-between gap-4 flex-wrap shrink-0">
          <div className="flex items-center gap-3.5">
            <RankEmblem rank={currentRank} size="md" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-fc text-lg text-white">
                  YOUR CURRENT RANK: {currentRank.tierName.toUpperCase()} · DIV {currentRank.divisionRoman}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#D9FF3F]/15 border border-[#D9FF3F]/40 font-mono-num text-xs font-bold text-[#D9FF3F]">
                  {currentRank.mmr} MMR
                </span>
              </div>
              <div className="text-xs text-[#9AA3B5] mt-0.5 font-mono-num">
                {currentRank.nextDivisionLabel ? (
                  <>
                    <span className="text-white font-semibold">+{currentRank.mmrToNextDivision} MMR</span>{" "}
                    needed for <span className="text-[#D9FF3F]">{currentRank.nextDivisionLabel}</span>
                    {currentRank.nextTierName && (
                      <>
                        {" "}·{" "}
                        <span className="text-white font-semibold">+{currentRank.mmrToNextRank} MMR</span>{" "}
                        to promote to <span className="text-sky-300">{currentRank.nextTierName}</span>
                      </>
                    )}
                  </>
                ) : (
                  <span className="text-[#D9FF3F]">MAX TIER REACHED — SUPERSONIC LEGEND</span>
                )}
              </div>
            </div>
          </div>

          <div className="w-56 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono-num text-[#8B94A7]">
              <span>DIV {currentRank.divisionRoman} ({currentRank.divisionMinMmr}–{currentRank.divisionMaxMmr})</span>
              <span>{currentRank.divisionProgressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-black/55 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(6, currentRank.divisionProgressPct)}%`,
                  backgroundColor: currentRank.colorHex,
                }}
              />
            </div>
          </div>
        </div>

        {/* Full 22-Rank Table with Exact Div I–IV MMR Ranges */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4">
          <div className="rounded-lg border border-[#1E2434] bg-[#0E1119] overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E2434] bg-[#0A0D14] text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7D8599]">
                  <th className="py-2.5 px-4">Rank Tier</th>
                  <th className="py-2.5 px-3">Total MMR</th>
                  <th className="py-2.5 px-3">Div I</th>
                  <th className="py-2.5 px-3">Div II</th>
                  <th className="py-2.5 px-3">Div III</th>
                  <th className="py-2.5 px-3">Div IV</th>
                  <th className="py-2.5 px-4 text-right">Bot Cons.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#181D2B]">
                {bandsTopDown.map((band) => {
                  const sampleRank = getRankFromMmr(band.minMmr + 1);
                  const divs = getRankDivisions(band);
                  const isCurrentTier = currentRank.tierName === band.tierName;
                  const cons = getHumanConsistencyForMmr(Math.round((band.minMmr + band.maxMmr) / 2));
                  return (
                    <tr
                      key={band.tierName}
                      className={
                        isCurrentTier
                          ? "bg-[#D9FF3F]/10 border-l-2 border-l-[#D9FF3F]"
                          : "hover:bg-[#131826]"
                      }
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <RankEmblem rank={sampleRank} size="sm" />
                          <span className="font-fc text-sm text-white tracking-wide">
                            {band.tierName}
                          </span>
                          {isCurrentTier && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#D9FF3F] text-[#090A0D] font-fc text-[9px]">
                              <Check className="w-2.5 h-2.5" />
                              <span>YOU · DIV {currentRank.divisionRoman}</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num font-bold text-white">
                        {band.family === "Supersonic Legend"
                          ? `${band.minMmr}+`
                          : `${band.minMmr}–${band.maxMmr - 1}`}
                      </td>
                      {band.family === "Supersonic Legend" ? (
                        <td colSpan={4} className="py-2.5 px-3 font-mono-num text-[#D9FF3F]">
                          1860+ MMR (Apex Division — No Sub-Divisions)
                        </td>
                      ) : (
                        divs.map((d) => {
                          const isCurrentDiv = isCurrentTier && currentRank.division === d.division;
                          return (
                            <td
                              key={d.division}
                              className={`py-2.5 px-3 font-mono-num ${
                                isCurrentDiv
                                  ? "text-[#D9FF3F] font-bold bg-[#D9FF3F]/10 rounded"
                                  : "text-[#9AA3B5]"
                              }`}
                            >
                              {d.minMmr}–{d.maxMmr - 1}
                            </td>
                          );
                        })
                      )}
                      <td className="py-2.5 px-4 text-right font-mono-num text-[#9AA3B5]">
                        ~{cons}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
