import { ShieldAlert, X } from "lucide-react";
import { useHubStore } from "../store/hubStore";

export function EacBlockModal() {
  const { eacModalOpen, setEacModalOpen, safety, closeOnlineRl } = useHubStore();

  if (!eacModalOpen || safety.safeToLaunchOffline) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl bg-[#110D16] border border-rose-500/45 shadow-2xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-rose-500/20 border border-rose-400/40 flex items-center justify-center text-rose-400">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                Zero-EAC Safety Gatekeeper
              </div>
              <h2 className="font-display text-2xl font-bold uppercase text-white">
                Online Rocket League Detected
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEacModalOpen(false)}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          Kickoff Hub refuses to attach RLBot or BakkesMod while Easy Anti-Cheat or online Rocket
          League is running. Close the active online instance first so we can safely launch the
          strictly offline <code className="text-emerald-300">RocketLeague.exe -noeac -rlbot</code>{" "}
          build.
        </p>

        <div className="rounded-xl p-3 bg-black/40 border border-white/10 space-y-1.5">
          {safety.blockingProcesses.map((p) => (
            <div key={p.pid} className="flex items-center justify-between text-xs font-mono-num">
              <span className="text-rose-300 font-semibold">
                {p.name} (PID {p.pid})
              </span>
              <span className="text-slate-400">{p.reason}</span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={() => setEacModalOpen(false)}
            className="px-4 py-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-semibold text-slate-200"
          >
            Keep Online Open
          </button>
          <button
            type="button"
            onClick={closeOnlineRl}
            className="px-4 py-2.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white press-scale"
          >
            Close Online RL Safely
          </button>
        </div>
      </div>
    </div>
  );
}
