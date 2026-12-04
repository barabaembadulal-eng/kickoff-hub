import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useHubStore } from "../store/hubStore";
import { SettingsView } from "../views/SettingsView";

export function SettingsModal() {
  const open = useHubStore((s) => s.settingsModalOpen);
  const setOpen = useHubStore((s) => s.setSettingsModalOpen);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-end"
          onClick={() => setOpen(false)}
        >
          <motion.div
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="h-full w-full max-w-4xl bg-[#090D16] border-l border-white/10 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between shrink-0">
              <div>
                <h2 className="font-fc text-lg text-white">SETTINGS & SAFETY</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Steam / Epic launcher, No-EAC offline guard, BakkesMod & profile
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-9 h-9 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white press-scale"
                aria-label="Close Settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              <SettingsView />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
