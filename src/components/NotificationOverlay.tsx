import { AnimatePresence, motion } from "motion/react";
import { BellRing, Check, UserPlus, Users, X } from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { ControllerGlyph } from "./ControllerGlyph";

export function NotificationOverlay() {
  const {
    incomingInvite,
    incomingFriendRequests,
    acceptSquadInvite,
    declineSquadInvite,
    respondToFriendRequest,
    connectedController,
  } = useHubStore();

  const latestFriendReq = incomingFriendRequests[0] || null;
  if (!incomingInvite && !latestFriendReq) return null;

  return (
    <div className="fixed top-16 right-5 z-40 w-[340px] space-y-2.5 pointer-events-none">
      <AnimatePresence>
        {incomingInvite && (
          <motion.div
            key={`sq-${incomingInvite.squadId}`}
            initial={{ opacity: 0, x: 40, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="pointer-events-auto rounded-xl p-4 bg-[#0D1322]/96 border border-[#D9FF3F]/65 shadow-[0_18px_50px_rgba(0,0,0,0.75)] backdrop-blur-md space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-[#D9FF3F]/15 border border-[#D9FF3F]/40 flex items-center justify-center text-[#D9FF3F]">
                  <Users className="w-4 h-4" />
                </span>
                <div>
                  <div className="font-fc text-xs text-[#D9FF3F] tracking-wider flex items-center gap-1.5">
                    <BellRing className="w-3 h-3 animate-pulse" />
                    <span>SQUAD INVITE</span>
                  </div>
                  <div className="text-xs text-white font-semibold truncate max-w-[210px]">
                    {incomingInvite.fromDisplayName}
                    {incomingInvite.fromPlatform && (
                      <span className="ml-1.5 text-[9px] font-fc px-1 py-0.5 rounded bg-sky-500/20 text-sky-300">
                        {incomingInvite.fromPlatform.toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={declineSquadInvite}
                className="text-[#7D8599] hover:text-white"
                aria-label="Decline Squad Invite"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-[11px] text-[#9AA3B5]">
              Invited you to Private Squad{" "}
              <span className="font-mono-num text-[#D9FF3F]">{incomingInvite.inviteCode}</span> (
              {incomingInvite.memberCount}/6)
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={acceptSquadInvite}
                className="h-8 rounded-lg bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D] font-fc text-xs tracking-wider flex items-center justify-center gap-1.5 press-scale"
              >
                {connectedController ? (
                  <ControllerGlyph family={connectedController.family} action="alt" size="xs" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>ACCEPT</span>
              </button>
              <button
                type="button"
                onClick={declineSquadInvite}
                className="h-8 rounded-lg bg-[#1A2030] hover:bg-rose-600/80 border border-[#29324A] text-[#C4CBD9] hover:text-white font-fc text-xs tracking-wider flex items-center justify-center gap-1.5 press-scale"
              >
                {connectedController ? (
                  <ControllerGlyph family={connectedController.family} action="back" size="xs" />
                ) : (
                  <X className="w-3.5 h-3.5" />
                )}
                <span>DECLINE</span>
              </button>
            </div>
          </motion.div>
        )}

        {latestFriendReq && (
          <motion.div
            key={`fr-${latestFriendReq.requestId}`}
            initial={{ opacity: 0, x: 40, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="pointer-events-auto rounded-xl p-4 bg-[#0D1322]/96 border border-sky-400/55 shadow-[0_18px_50px_rgba(0,0,0,0.75)] backdrop-blur-md space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/40 flex items-center justify-center text-sky-300">
                  <UserPlus className="w-4 h-4" />
                </span>
                <div>
                  <div className="font-fc text-xs text-sky-300 tracking-wider flex items-center gap-1.5">
                    <BellRing className="w-3 h-3 animate-pulse" />
                    <span>FRIEND REQUEST</span>
                    {incomingFriendRequests.length > 1 && (
                      <span className="text-[10px] text-[#9AA3B5]">
                        (+{incomingFriendRequests.length - 1})
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-white font-semibold truncate max-w-[210px]">
                    {latestFriendReq.fromDisplayName}
                    {latestFriendReq.fromPlatform && (
                      <span className="ml-1.5 text-[9px] font-fc px-1 py-0.5 rounded bg-sky-500/20 text-sky-300">
                        {latestFriendReq.fromPlatform.toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => respondToFriendRequest(latestFriendReq.requestId, false)}
                className="text-[#7D8599] hover:text-white"
                aria-label="Decline Friend Request"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-[11px] font-mono-num text-[#9AA3B5]">
              {latestFriendReq.fromFriendCode} wants to add you as a friend
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => respondToFriendRequest(latestFriendReq.requestId, true)}
                className="h-8 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-[#090A0D] font-fc text-xs tracking-wider flex items-center justify-center gap-1.5 press-scale"
              >
                {connectedController ? (
                  <ControllerGlyph family={connectedController.family} action="alt" size="xs" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>ACCEPT</span>
              </button>
              <button
                type="button"
                onClick={() => respondToFriendRequest(latestFriendReq.requestId, false)}
                className="h-8 rounded-lg bg-[#1A2030] hover:bg-rose-600/80 border border-[#29324A] text-[#C4CBD9] hover:text-white font-fc text-xs tracking-wider flex items-center justify-center gap-1.5 press-scale"
              >
                {connectedController ? (
                  <ControllerGlyph family={connectedController.family} action="back" size="xs" />
                ) : (
                  <X className="w-3.5 h-3.5" />
                )}
                <span>DECLINE</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
