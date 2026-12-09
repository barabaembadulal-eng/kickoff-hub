import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

interface UpdateStatusPayload {
  phase?: "downloading" | "installing" | "restarting" | "error";
  badge?: string;
  title?: string;
  sub?: string;
  status?: string;
  ver?: string;
  percent?: number;
}

export function UpdateOverlay() {
  const [state, setState] = useState<UpdateStatusPayload | null>(null);

  useEffect(() => {
    const bridge = (
      window as unknown as {
        kickoffNative?: {
          onUpdateStatus?: (cb: (p: UpdateStatusPayload) => void) => () => void;
        };
      }
    ).kickoffNative;
    if (!bridge?.onUpdateStatus) return;
    return bridge.onUpdateStatus((payload) => {
      if (!payload || payload.phase === "error") {
        setState(null);
        return;
      }
      setState((prev) => ({ ...prev, ...payload }));
    });
  }, []);

  const pct = Math.max(0, Math.min(100, Math.round(state?.percent ?? 0)));

  return (
    <AnimatePresence>
      {state && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            className="w-full max-w-[460px] rounded-2xl bg-[#0B0C10] border border-[#D9FF3F]/35 shadow-2xl p-6 space-y-5"
          >
            <div className="flex items-center gap-4">
              <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
                <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-[#D9FF3F] border-r-[#38BDF8] animate-spin" />
                <svg
                  className="w-13 h-13 animate-spin"
                  style={{ animationDuration: "2.2s" }}
                  viewBox="0 0 64 64"
                  fill="none"
                >
                  <defs>
                    <radialGradient id="khOverlayBall" cx="38%" cy="32%" r="68%">
                      <stop offset="0%" stopColor="#F8FAFC" />
                      <stop offset="55%" stopColor="#94A3B8" />
                      <stop offset="100%" stopColor="#1E293B" />
                    </radialGradient>
                  </defs>
                  <circle cx="32" cy="32" r="29" fill="url(#khOverlayBall)" stroke="#38BDF8" strokeWidth="2" />
                  <polygon points="32,19 42,26 38,38 26,38 22,26" fill="#0F172A" stroke="#D9FF3F" strokeWidth="1.6" />
                  <path
                    d="M32 3 L32 19 M58 22 L42 26 M50 54 L38 38 M14 54 L26 38 M6 22 L22 26"
                    stroke="#0F172A"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-extrabold tracking-[0.14em] uppercase text-[#D9FF3F]">
                  {state.badge || "RESTARTING · UPDATE REQUIRED"}
                </div>
                <div className="text-lg font-black text-white leading-tight mt-0.5">
                  {state.title || "Updating Kickoff Hub"}
                </div>
                {state.sub && <div className="text-xs text-[#9CA5B8] truncate mt-0.5">{state.sub}</div>}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-baseline justify-between text-xs font-semibold">
                <span className="text-[#CBD5E1]">{state.status || "Downloading update..."}</span>
                <span className="text-sm font-black text-[#D9FF3F] tabular-nums">{pct}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#D9FF3F] to-[#38BDF8] transition-all duration-150"
                  style={{ width: `${Math.max(4, pct)}%` }}
                />
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
