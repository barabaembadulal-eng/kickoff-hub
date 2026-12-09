import { useState } from "react";
import {
  Check,
  Copy,
  Crown,
  Eye,
  Globe,
  Lock,
  LogOut,
  Plus,
  Send,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useHubStore } from "../store/hubStore";
import type { SquadPrivacy } from "../types/hub";

export function FriendsDrawer() {
  const {
    friendsDrawerOpen,
    setFriendsDrawerOpen,
    profile,
    friends,
    incomingFriendRequests,
    outgoingFriendRequests,
    squad,
    incomingInvite,
    acceptSquadInvite,
    declineSquadInvite,
    signalingConnected,
    addFriendByCode,
    respondToFriendRequest,
    createSquad,
    joinSquad,
    leaveSquad,
    inviteFriend,
    inviteByFriendCode,
    transferLeader,
    kickSquadMember,
    setSquadPrivacy,
    spectateFriend,
  } = useHubStore();

  const [friendCodeInput, setFriendCodeInput] = useState("");
  const [directInviteInput, setDirectInviteInput] = useState("");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [copied, setCopied] = useState(false);

  if (!friendsDrawerOpen) return null;

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    toast.success(`Copied ${label}`);
    setTimeout(() => setCopied(false), 1600);
  };

  const onlineFriends = friends.filter((f) => f.status !== "offline");
  const offlineFriends = friends.filter((f) => f.status === "offline");

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close Friends Drawer"
        onClick={() => setFriendsDrawerOpen(false)}
        className="flex-1 bg-black/55 backdrop-blur-xs cursor-default"
      />

      {/* Drawer Panel */}
      <aside className="w-full max-w-md h-full bg-[#0C121F] border-l border-white/12 flex flex-col shadow-2xl">
        <div className="px-6 py-4 border-b border-white/8 flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase tracking-wide text-white">
              Friends & Squad
            </h2>
            <p className="text-xs text-slate-400">
              {signalingConnected
                ? "Friends with Kickoff Hub installed appear live here."
                : "Offline mode — start or connect Signaling Server in Settings."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFriendsDrawerOpen(false)}
            className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/12 flex items-center justify-center text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Your Friend Code Card */}
          <div className="rounded-xl p-4 bg-white/[0.04] border border-white/10 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                Your Hub Friend Code
              </div>
              <div className="font-mono-num text-base font-semibold text-white truncate">
                {profile?.friendCode || "Connecting..."}
              </div>
            </div>
            {profile?.friendCode && (
              <button
                type="button"
                onClick={() => copyText(profile.friendCode, "your Friend Code")}
                className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium text-white flex items-center gap-1.5 press-scale shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy</span>
              </button>
            )}
          </div>

          {/* Incoming Squad Invite Banner (Accept / Decline) */}
          {incomingInvite && (
            <div className="rounded-xl p-4 bg-[#D9FF3F]/10 border border-[#D9FF3F]/45 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#D9FF3F]">
                  Squad Invite
                </span>
                <button
                  type="button"
                  onClick={declineSquadInvite}
                  className="text-slate-400 hover:text-white"
                  aria-label="Decline Invite"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-sm text-white">
                <span className="font-semibold">{incomingInvite.fromDisplayName}</span> invited you
                to squad <span className="font-mono-num text-[#D9FF3F]">{incomingInvite.inviteCode}</span>.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={acceptSquadInvite}
                  className="py-2 rounded-lg bg-[#D9FF3F] text-[#070A11] font-semibold text-xs uppercase tracking-wider hover:bg-[#e5ff70] press-scale"
                >
                  Accept &amp; Join
                </button>
                <button
                  type="button"
                  onClick={declineSquadInvite}
                  className="py-2 rounded-lg bg-white/8 hover:bg-rose-600/80 text-slate-200 hover:text-white font-semibold text-xs uppercase tracking-wider press-scale"
                >
                  Decline
                </button>
              </div>
            </div>
          )}

          {/* Pending Incoming & Outgoing Friend Requests (Accept / Decline) */}
          {(incomingFriendRequests.length > 0 || outgoingFriendRequests.length > 0) && (
            <div className="rounded-xl p-4 bg-sky-500/8 border border-sky-400/35 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                Friend Requests ({incomingFriendRequests.length} incoming)
              </div>
              {incomingFriendRequests.map((req) => (
                <div
                  key={req.requestId}
                  className="p-2.5 rounded-lg bg-[#0A101C] border border-white/10 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {req.fromDisplayName}
                        {req.fromPlatform && (
                          <span className="ml-1.5 text-[9px] font-fc px-1 py-0.5 rounded bg-sky-500/20 text-sky-300">
                            {req.fromPlatform.toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono-num text-slate-400">{req.fromFriendCode}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => respondToFriendRequest(req.requestId, true)}
                      className="h-7 rounded bg-emerald-400 hover:bg-emerald-300 text-[#070A11] font-fc text-[11px] tracking-wider flex items-center justify-center gap-1 press-scale"
                    >
                      <Check className="w-3 h-3" />
                      <span>ACCEPT</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => respondToFriendRequest(req.requestId, false)}
                      className="h-7 rounded bg-white/8 hover:bg-rose-600/80 text-slate-200 hover:text-white font-fc text-[11px] tracking-wider flex items-center justify-center gap-1 press-scale"
                    >
                      <X className="w-3 h-3" />
                      <span>DECLINE</span>
                    </button>
                  </div>
                </div>
              ))}
              {outgoingFriendRequests.map((req) => (
                <div
                  key={req.requestId}
                  className="px-2.5 py-2 rounded-lg bg-white/[0.03] border border-white/8 flex items-center justify-between text-xs"
                >
                  <span className="text-slate-200 truncate">{req.toDisplayName} ({req.toFriendCode})</span>
                  <span className="text-[10px] font-mono-num text-amber-300 shrink-0">Pending...</span>
                </div>
              ))}
            </div>
          )}

          {/* Active Squad Panel */}
          <div className="rounded-xl p-4 bg-white/[0.04] border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-400" />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  {squad ? `Active Squad (${squad.members.length}/6)` : "Squad Lobby"}
                </span>
              </div>
              {squad ? (
                <button
                  type="button"
                  onClick={leaveSquad}
                  className="text-xs text-rose-300 hover:text-rose-200 flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Leave
                </button>
              ) : (
                <button
                  type="button"
                  onClick={createSquad}
                  className="px-3 py-1 rounded-lg bg-[#D9FF3F] text-[#070A11] text-xs font-bold flex items-center gap-1 press-scale"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Squad
                </button>
              )}
            </div>

            {squad ? (
              <>
                {(() => {
                  const isLeader = Boolean(profile?.userId && squad.hostUserId === profile.userId);
                  const privacy: SquadPrivacy = squad.privacy || "invite_only";
                  return (
                    <>
                      <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#070A11]/70 border border-white/8">
                        <div className="flex items-center gap-1.5 text-xs text-slate-400">
                          <Lock className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Private Code</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(squad.inviteCode, "Squad Invite Code")}
                          className="font-mono-num text-xs font-bold text-[#D9FF3F] flex items-center gap-1.5 hover:underline"
                        >
                          <span>{squad.inviteCode}</span>
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Party Privacy Selector (Invite Only / Friends Only / Open) */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#8A94A8]">
                          <span>Party Privacy</span>
                          <span className="text-[#D9FF3F]">
                            {privacy === "invite_only"
                              ? "Invite Only (Locked)"
                              : privacy === "code_join"
                                ? "Invite Code"
                                : "Open (Friends Can Join)"}
                          </span>
                        </div>
                        {isLeader && (
                          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#0A0C12] border border-white/[0.08]">
                            {(
                              [
                                { id: "invite_only" as SquadPrivacy, label: "Invite Only", Icon: Lock },
                                { id: "open" as SquadPrivacy, label: "Open (Friends)", Icon: Users },
                                { id: "code_join" as SquadPrivacy, label: "Code Join", Icon: Globe },
                              ] as const
                            ).map(({ id, label, Icon }) => {
                              const active =
                                privacy === id || (id === "open" && privacy === "friends_only");
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  onClick={() => setSquadPrivacy(id)}
                                  className={`py-1.5 px-1.5 rounded-md text-[10px] font-bold flex flex-col items-center justify-center gap-1 transition-colors ${
                                    active
                                      ? "bg-[#D9FF3F]/15 border border-[#D9FF3F]/50 text-[#D9FF3F]"
                                      : "border border-transparent text-[#8A94A8] hover:text-white hover:bg-white/[0.05]"
                                  }`}
                                >
                                  <Icon className="w-3.5 h-3.5" />
                                  <span className="leading-none whitespace-nowrap">{label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        {squad.members.map((m) => {
                          const memberIsLeader = m.userId === squad.hostUserId;
                          return (
                            <div
                              key={m.userId}
                              className="flex items-center justify-between px-3 py-2 rounded-lg bg-white/[0.03] gap-2"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-[#070A11] shrink-0"
                                  style={{ backgroundColor: m.avatarColor }}
                                >
                                  {m.displayName.slice(0, 2).toUpperCase()}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-white truncate flex items-center gap-1.5">
                                    <span className="truncate">{m.displayName}</span>
                                    {memberIsLeader && (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/35 shrink-0">
                                        <Crown className="w-2.5 h-2.5" />
                                        Leader
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-400 uppercase">
                                    Team {m.team} {m.vote ? `• Voted ${m.vote.mode} ${m.vote.difficulty}` : ""}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {isLeader && !memberIsLeader && (
                                  <>
                                    <button
                                      type="button"
                                      title="Make Party Leader"
                                      onClick={() => transferLeader(m.userId)}
                                      className="p-1.5 rounded bg-white/6 hover:bg-amber-400/25 text-amber-300"
                                    >
                                      <Crown className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Kick from squad"
                                      onClick={() => kickSquadMember(m.userId)}
                                      className="p-1.5 rounded bg-white/6 hover:bg-rose-500/25 text-rose-300"
                                    >
                                      <UserMinus className="w-3 h-3" />
                                    </button>
                                  </>
                                )}
                                <span
                                  className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                                    m.ready || memberIsLeader
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : "bg-white/8 text-slate-400"
                                  }`}
                                >
                                  {memberIsLeader ? "Leader" : m.ready ? "Ready" : "Lobby"}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  );
                })()}
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (joinCodeInput.trim()) {
                    joinSquad(joinCodeInput);
                    setJoinCodeInput("");
                  }
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value)}
                  placeholder="Enter Squad Code (e.g. KICK-7X2A)"
                  className="flex-1 h-9 px-3 rounded-lg bg-[#070A11] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  className="px-3.5 h-9 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-semibold text-white press-scale"
                >
                  Join
                </button>
              </form>
            )}
          </div>

          {/* Invite Any Player Directly to Squad (No Friend Required!) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (directInviteInput.trim()) {
                inviteByFriendCode(directInviteInput);
                setDirectInviteInput("");
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={directInviteInput}
              onChange={(e) => setDirectInviteInput(e.target.value)}
              placeholder="Invite anyone by Code (e.g. ALEX#4821)"
              className="flex-1 h-10 px-3 rounded-lg bg-[#070A11] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              className="px-3.5 h-10 rounded-lg bg-[#D9FF3F]/15 hover:bg-[#D9FF3F]/25 border border-[#D9FF3F]/40 text-xs font-semibold text-[#D9FF3F] flex items-center gap-1.5 press-scale"
            >
              <Send className="w-3.5 h-3.5" />
              Invite
            </button>
          </form>

          {/* Send Friend Request Form (Requires Accept/Decline) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (friendCodeInput.trim()) {
                addFriendByCode(friendCodeInput);
                setFriendCodeInput("");
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={friendCodeInput}
              onChange={(e) => setFriendCodeInput(e.target.value)}
              placeholder="Send Friend Request (e.g. ALEX#4821)"
              className="flex-1 h-10 px-3 rounded-lg bg-[#070A11] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D9FF3F]"
            />
            <button
              type="submit"
              className="px-3.5 h-10 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-semibold text-white flex items-center gap-1.5 press-scale"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Request
            </button>
          </form>

          {/* Friends List (Strict Zero-Placeholder Empty State) */}
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Online Friends ({onlineFriends.length})
            </div>

            {friends.length === 0 ? (
              <div className="rounded-xl p-6 text-center bg-white/[0.02] border border-dashed border-white/10 space-y-2">
                <p className="text-sm font-medium text-slate-200">No friends added yet</p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Share your Friend Code above with friends who install Kickoff Hub. Once added,
                  you will see them online here and can invite them in one click.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {[...onlineFriends, ...offlineFriends].map((f) => {
                  const isOnline = f.status !== "offline";
                  const lm = f.liveMatch;
                  const fmtClock = (sec: number, ot: boolean) => {
                    const s = Math.max(0, Math.floor(sec || 0));
                    const m = Math.floor(s / 60);
                    const r = String(s % 60).padStart(2, "0");
                    return ot ? `OT +${m}:${r}` : `${m}:${r}`;
                  };
                  return (
                    <div
                      key={f.userId}
                      className={`px-3.5 py-2.5 rounded-xl border flex flex-col gap-2 ${
                        lm
                          ? "bg-sky-500/[0.06] border-sky-400/30"
                          : "bg-white/[0.04] border-white/8"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative shrink-0">
                            <span
                              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-[#070A11]"
                              style={{ backgroundColor: isOnline ? f.avatarColor : "#334155" }}
                            >
                              {f.displayName.slice(0, 2).toUpperCase()}
                            </span>
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0C121F] ${
                                lm ? "bg-sky-400" : isOnline ? "bg-emerald-400" : "bg-slate-600"
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-white truncate">{f.displayName}</div>
                            {!lm && (
                              <div className="text-[11px] text-slate-400 truncate">{f.activitySummary}</div>
                            )}
                          </div>
                        </div>

                        {isOnline && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            {lm && lm.spectatable && (
                              <button
                                type="button"
                                onClick={() => spectateFriend(f.userId, f.displayName)}
                                title="Force Spectate Live Match"
                                className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-400 border border-sky-400/45 text-sky-200 hover:text-[#070A11] text-xs font-bold flex items-center gap-1 transition-colors press-scale"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Spectate</span>
                              </button>
                            )}
                            {f.inviteCode && f.squadId !== squad?.squadId ? (
                              <button
                                type="button"
                                onClick={() => joinSquad(f.inviteCode!)}
                                className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-200 text-xs font-semibold press-scale"
                              >
                                Join
                              </button>
                            ) : (
                              !lm && (
                                <button
                                  type="button"
                                  onClick={() => inviteFriend(f.userId)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#D9FF3F]/15 hover:bg-[#D9FF3F]/25 border border-[#D9FF3F]/35 text-[#D9FF3F] text-xs font-semibold flex items-center gap-1 press-scale"
                                >
                                  <Send className="w-3 h-3" />
                                  Invite
                                </button>
                              )
                            )}
                          </div>
                        )}
                      </div>

                      {lm && (
                        <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#070A11]/85 border border-white/10 font-mono-num text-[11px]">
                          <span className="text-[10px] font-fc tracking-wider text-sky-300 uppercase truncate">
                            {lm.playlist.replace("_", " ")}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-bold text-white">
                              <span className="text-sky-400">{lm.blueScore}</span>
                              <span className="mx-1 text-slate-500">–</span>
                              <span className="text-orange-400">{lm.orangeScore}</span>
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                lm.isOvertime
                                  ? "bg-amber-400/20 text-amber-300"
                                  : "bg-white/8 text-slate-200"
                              }`}
                            >
                              {fmtClock(lm.gameTimeRemaining, lm.isOvertime)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
