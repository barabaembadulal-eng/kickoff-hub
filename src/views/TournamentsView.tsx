import { useState } from "react";
import { Check, Crown, Play, Plus, Trophy, UserCheck, Users } from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { getRankFromMmr } from "../lib/mmrEngine";
import { RankEmblem } from "../components/RankEmblem";

export function TournamentsView() {
  const {
    tournaments,
    profile,
    launching,
    launchPercent,
    createTournament,
    registerTournament,
    leaveTournament,
    startTournament,
    launchTournamentMatch,
  } = useHubStore();

  const [newName, setNewName] = useState("");
  const [newMode, setNewMode] = useState<"1v1" | "2v2" | "3v3">("2v2");
  const [newMaxTeams, setNewMaxTeams] = useState<4 | 8>(4);
  const [selectedId, setSelectedId] = useState<string>("");

  const activeTournament =
    tournaments.find((t) => t.tournamentId === selectedId) || tournaments[0] || null;

  const myUserId = profile?.userId || "";

  const handleCreate = () => {
    createTournament({
      name: newName.trim() || `${newMode.toUpperCase()} Private Cup`,
      mode: newMode,
      maxTeams: newMaxTeams,
    });
    setNewName("");
  };

  return (
    <div className="h-full w-full grid grid-cols-1 lg:grid-cols-[360px_1fr] overflow-hidden bg-[#090A0D]">
      {/* LEFT RAIL: Create Tournament + Open/Live Brackets */}
      <aside className="h-full border-r border-[#1E222E] bg-[#0E1015] flex flex-col overflow-hidden">
        <div className="p-5 border-b border-[#1A1E29] space-y-3 shrink-0">
          <div className="flex items-center justify-between">
            <span className="font-fc text-sm text-white tracking-wide flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#D9FF3F]" />
              <span>CREATE TOURNAMENT</span>
            </span>
            <span className="text-[10px] font-mono-num text-emerald-400">REAL PLAYERS</span>
          </div>

          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Friday Night 2v2 Cup"
            className="w-full h-9 px-3 rounded bg-[#151821] border border-[#242937] text-xs text-white placeholder:text-[#586073] focus:outline-none focus:border-[#D9FF3F]"
          />

          <div className="grid grid-cols-2 gap-2">
            <div className="grid grid-cols-3 gap-1">
              {(["1v1", "2v2", "3v3"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setNewMode(m)}
                  className={`h-8 rounded font-fc text-[11px] transition-colors ${
                    newMode === m
                      ? "bg-[#D9FF3F] text-[#090A0D]"
                      : "bg-[#151821] text-[#9AA3B5] hover:text-white"
                  }`}
                >
                  {m.toUpperCase()}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1">
              {([4, 8] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setNewMaxTeams(sz)}
                  className={`h-8 rounded font-fc text-[11px] transition-colors ${
                    newMaxTeams === sz
                      ? "bg-white text-[#090A0D]"
                      : "bg-[#151821] text-[#9AA3B5] hover:text-white"
                  }`}
                >
                  {sz} TEAMS
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleCreate}
            className="w-full h-10 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-xs tracking-wide flex items-center justify-center gap-1.5 press-scale"
          >
            <Plus className="w-4 h-4" />
            <span>HOST TOURNAMENT BRACKET</span>
          </button>
        </div>

        {/* Tournament List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6D7588] px-1">
            Live &amp; Open Tournaments ({tournaments.length})
          </div>

          {tournaments.length === 0 ? (
            <div className="p-6 rounded bg-[#12151D] border border-[#1E222E] text-center space-y-1.5">
              <div className="font-fc text-xs text-white">NO ACTIVE TOURNAMENTS</div>
              <p className="text-[11px] text-[#7D8599]">
                Create a 1v1, 2v2, or 3v3 bracket above so friends &amp; real players can sign in.
              </p>
            </div>
          ) : (
            tournaments.map((t) => {
              const selected = activeTournament?.tournamentId === t.tournamentId;
              const signedIn = t.teams.some((tm) => tm.memberIds.includes(myUserId));
              const realTeams = t.teams.filter((tm) => !tm.isBotTeam).length;
              return (
                <button
                  key={t.tournamentId}
                  type="button"
                  onClick={() => setSelectedId(t.tournamentId)}
                  className={`w-full text-left p-3.5 rounded border transition-colors ${
                    selected
                      ? "bg-[#171C28] border-[#D9FF3F]/70"
                      : "bg-[#12151D] border-[#1F2432] hover:border-[#2E3548]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-fc text-sm text-white truncate">{t.name}</div>
                      <div className="text-[11px] text-[#7D8599] mt-0.5">
                        {t.mode.toUpperCase()} · Hosted by {t.hostName}
                      </div>
                    </div>
                    <span
                      className={`text-[9px] font-fc px-1.5 py-0.5 rounded uppercase shrink-0 ${
                        t.status === "registration"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : t.status === "in_progress"
                            ? "bg-[#D9FF3F]/20 text-[#D9FF3F]"
                            : "bg-[#222736] text-[#9AA3B5]"
                      }`}
                    >
                      {t.status === "registration"
                        ? "SIGN IN"
                        : t.status === "in_progress"
                          ? "LIVE"
                          : "DONE"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono-num text-[#8B94A7] mt-2">
                    <span>
                      {realTeams}/{t.maxTeams} Real Teams
                    </span>
                    {signedIn && (
                      <span className="text-emerald-400 flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        <span>Joined</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* RIGHT MAIN STAGE: Bracket & Signed-In Players */}
      <section className="h-full flex flex-col overflow-hidden">
        {!activeTournament ? (
          <div className="h-full flex flex-col items-center justify-center p-10 text-center">
            <Trophy className="w-10 h-10 text-[#D9FF3F] mb-3" />
            <h2 className="font-fc text-2xl text-white">KNOCKOUT TOURNAMENTS</h2>
            <p className="text-xs text-[#8B94A7] max-w-md mt-2">
              Host a private 1v1, 2v2, or 3v3 bracket. Every signed-in real player faces off over
              Kickoff Hub&apos;s encrypted P2P tunnel, and winners advance straight to the Finals &amp; Global Leaderboard.
            </p>
          </div>
        ) : (
          <>
            {/* Tournament Banner Header */}
            <div className="px-6 py-4 border-b border-[#1E222E] bg-[#0B0C10] flex items-center justify-between gap-4 flex-wrap shrink-0">
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="font-fc text-2xl text-white tracking-tight">
                    {activeTournament.name}
                  </h1>
                  <span className="px-2 py-0.5 rounded bg-[#181C27] text-[#D9FF3F] font-fc text-xs">
                    {activeTournament.mode.toUpperCase()}
                  </span>
                </div>
                <div className="text-xs text-[#8B94A7] mt-0.5">
                  {activeTournament.teams.filter((t) => !t.isBotTeam).length} real signed-in team(s) ·{" "}
                  {activeTournament.maxTeams}-team Single Elimination Bracket
                </div>
              </div>

              <div className="flex items-center gap-2">
                {activeTournament.status === "registration" && (
                  <>
                    {activeTournament.teams.some((tm) => tm.memberIds.includes(myUserId)) ? (
                      <button
                        type="button"
                        onClick={() => leaveTournament(activeTournament.tournamentId)}
                        className="h-9 px-3.5 rounded bg-[#171B26] hover:bg-rose-600/20 border border-[#2A3042] text-xs font-semibold text-[#D7DCE7]"
                      >
                        Withdraw
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => registerTournament(activeTournament.tournamentId)}
                        className="h-9 px-4 rounded bg-emerald-500 hover:bg-emerald-400 text-[#090A0D] font-fc text-xs tracking-wide flex items-center gap-1.5 press-scale"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>SIGN IN TO TOURNAMENT</span>
                      </button>
                    )}

                    {activeTournament.hostUserId === myUserId && (
                      <button
                        type="button"
                        onClick={() => startTournament(activeTournament.tournamentId)}
                        className="h-9 px-4 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-xs tracking-wide flex items-center gap-1.5 press-scale"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>START BRACKET</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-6">
              {activeTournament.winnerTeam && (
                <div className="p-5 rounded-lg bg-[#161B12] border border-[#D9FF3F]/60 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Trophy className="w-8 h-8 text-[#D9FF3F]" />
                    <div>
                      <div className="text-[10px] font-fc tracking-[0.18em] text-[#D9FF3F]">
                        TOURNAMENT CHAMPION
                      </div>
                      <div className="font-fc text-2xl text-white">
                        {activeTournament.winnerTeam.name}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-num text-xs text-emerald-300">
                    +1 Trophy recorded on Global Leaderboard
                  </span>
                </div>
              )}

              {activeTournament.status === "registration" ? (
                <div className="space-y-3">
                  <div className="text-xs font-fc tracking-wider text-[#8B94A7] flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#D9FF3F]" />
                    <span>
                      SIGNED-IN PARTICIPANTS ({activeTournament.teams.length}/{activeTournament.maxTeams})
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {activeTournament.teams.map((tm, idx) => {
                      const rk = getRankFromMmr(tm.avgMmr);
                      return (
                        <div
                          key={tm.teamId}
                          className="p-3.5 rounded bg-[#11141D] border border-[#222736] flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="font-mono-num text-xs text-[#6D7588] w-5">#{idx + 1}</span>
                            <RankEmblem rank={rk} size="sm" />
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-white truncate flex items-center gap-1.5">
                                <span>{tm.name}</span>
                                {tm.captainUserId === activeTournament.hostUserId && (
                                  <Crown className="w-3.5 h-3.5 text-[#D9FF3F]" />
                                )}
                              </div>
                              <div className="text-[11px] text-[#7D8599] font-mono-num">
                                {rk.tierName} · {tm.avgMmr} MMR
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] font-fc px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                            REAL PLAYER
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs text-[#7D8599]">
                    When the organizer clicks <span className="text-white font-semibold">START BRACKET</span>, all signed-in real players are paired first; any remaining empty slots are seeded with MMR-matched challengers.
                  </p>
                </div>
              ) : (
                /* Knockout Bracket Columns */
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {[1, 2, 3].map((roundNum) => {
                    const roundMatches = activeTournament.matches.filter((m) => m.round === roundNum);
                    if (roundMatches.length === 0) return null;
                    const maxRound = Math.max(...activeTournament.matches.map((m) => m.round));
                    const roundTitle =
                      roundNum === maxRound
                        ? "GRAND FINAL"
                        : roundNum === maxRound - 1
                          ? "SEMIFINALS"
                          : "QUARTERFINALS";

                    return (
                      <div key={roundNum} className="space-y-3">
                        <div className="font-fc text-xs tracking-[0.14em] text-[#D9FF3F]">
                          {roundTitle}
                        </div>
                        <div className="space-y-3">
                          {roundMatches.map((m) => {
                            const isMyMatch =
                              m.teamA?.memberIds.includes(myUserId) ||
                              m.teamB?.memberIds.includes(myUserId);
                            return (
                              <div
                                key={m.matchId}
                                className={`p-3.5 rounded-lg border space-y-2.5 ${
                                  isMyMatch && m.status === "ready"
                                    ? "bg-[#151B28] border-[#D9FF3F]/75"
                                    : "bg-[#10131C] border-[#202636]"
                                }`}
                              >
                                {[
                                  { team: m.teamA, score: m.scoreA, side: "BLUE" },
                                  { team: m.teamB, score: m.scoreB, side: "ORANGE" },
                                ].map((row, idx) => {
                                  const isWinner =
                                    Boolean(m.winnerTeamId) && m.winnerTeamId === row.team?.teamId;
                                  return (
                                    <div
                                      key={idx}
                                      className={`flex items-center justify-between px-2.5 py-2 rounded ${
                                        isWinner
                                          ? "bg-emerald-500/15 border border-emerald-500/40"
                                          : "bg-[#151924]"
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <div className="text-xs font-semibold text-white truncate">
                                          {row.team ? row.team.name : "TBD"}
                                        </div>
                                        {row.team && (
                                          <div className="text-[10px] font-mono-num text-[#7D8599]">
                                            {row.team.avgMmr} MMR ·{" "}
                                            {row.team.isBotTeam ? "CHALLENGER" : "REAL PLAYER"}
                                          </div>
                                        )}
                                      </div>
                                      <span className="font-fc text-base text-white tabular-nums pl-2">
                                        {m.status === "completed" ? row.score : "–"}
                                      </span>
                                    </div>
                                  );
                                })}

                                {isMyMatch && m.status === "ready" && (
                                  <button
                                    type="button"
                                    disabled={launching}
                                    onClick={() => launchTournamentMatch(activeTournament, m)}
                                    className="w-full h-9 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] disabled:opacity-40 text-[#090A0D] font-fc text-xs tracking-wide flex items-center justify-center gap-1.5 press-scale"
                                  >
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                    <span>
                                      {launching ? `LOADING ${launchPercent}%...` : "PLAY BRACKET MATCH"}
                                    </span>
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
