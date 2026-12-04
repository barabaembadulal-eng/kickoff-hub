import { useEffect, useState } from "react";
import { CheckCircle2, KeyRound, Laptop, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useHubStore } from "../store/hubStore";
import type { AccountPlatform, DetectedPlatformAccount } from "../types/hub";

export function AccountVerifyModal() {
  const {
    accountModalOpen,
    setAccountModalOpen,
    profile,
    detectedAccounts,
    refreshDetectedAccounts,
    verifyPlatformAccount,
    accountAuthPending,
    accountAuthError,
    signalingConnected,
  } = useHubStore();

  const [manualPlatform, setManualPlatform] = useState<AccountPlatform>("steam");
  const [manualHandle, setManualHandle] = useState("");
  const [manualId, setManualId] = useState("");
  const [pin, setPin] = useState("");
  const [detectedPin, setDetectedPin] = useState("");

  useEffect(() => {
    if (accountModalOpen) {
      refreshDetectedAccounts();
      if (profile?.platform) setManualPlatform(profile.platform);
      if (profile?.platformHandle) setManualHandle(profile.platformHandle);
      if (profile?.platformId) setManualId(profile.platformId);
    }
  }, [accountModalOpen, profile?.platform, profile?.platformHandle, profile?.platformId, refreshDetectedAccounts]);

  if (!accountModalOpen) return null;

  const handleQuickVerify = (acct: DetectedPlatformAccount) => {
    verifyPlatformAccount({
      platform: acct.platform,
      platformId: acct.platformId,
      platformHandle: acct.platformHandle,
      displayName: acct.platformHandle,
      pin: detectedPin.trim(),
      localVerified: true,
    });
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const handle = manualHandle.trim();
    const id = manualId.trim() || handle.toLowerCase().replace(/\s+/g, "_");
    if (!handle && !id) return;
    verifyPlatformAccount({
      platform: manualPlatform,
      platformId: id,
      platformHandle: handle || id,
      displayName: handle || id,
      pin: pin.trim(),
      localVerified: false,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-xl bg-[#0D1017] border border-[#252C3D] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#1E2331] flex items-center justify-between bg-[#0A0C12]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#D9FF3F]" />
            <div>
              <h2 className="font-fc text-lg text-white tracking-wide">
                STEAM / EPIC ACCOUNT VERIFICATION
              </h2>
              <p className="text-[11px] text-[#8B94A7]">
                Verify once to show your Steam/Epic tag on the Leaderboard &amp; sign in across devices
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAccountModalOpen(false)}
            className="w-8 h-8 rounded hover:bg-[#1A1F2C] flex items-center justify-center text-[#8B94A7] hover:text-white"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Current Verified Status */}
          {profile?.verified && profile.platform && (
            <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    Verified {profile.platform === "steam" ? "Steam" : "Epic Games"} Account:{" "}
                    <span className="text-[#D9FF3F]">{profile.platformHandle || profile.displayName}</span>
                  </div>
                  <div className="text-[10px] font-mono-num text-emerald-300/80 truncate">
                    ID: {profile.platformId} · Friend Code: {profile.friendCode}
                  </div>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-fc text-[10px] shrink-0">
                {profile.platform.toUpperCase()} LINKED
              </span>
            </div>
          )}

          {/* Section 1: Auto-Detected Accounts on This PC */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9AA3B5]">
                <Laptop className="w-3.5 h-3.5 text-sky-400" />
                <span>Detected On This PC (1-Click Verify)</span>
              </div>
              <button
                type="button"
                onClick={() => refreshDetectedAccounts()}
                className="text-[11px] text-[#8B94A7] hover:text-white flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Rescan</span>
              </button>
            </div>

            {detectedAccounts.length === 0 ? (
              <div className="p-3 rounded bg-[#121620] border border-[#1E2434] text-xs text-[#8B94A7]">
                No local Steam/Epic session detected automatically — use manual Steam / Epic Sign-In below.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-3.5 h-3.5 text-[#7D8599] shrink-0" />
                  <input
                    type="password"
                    value={detectedPin}
                    onChange={(e) => setDetectedPin(e.target.value)}
                    placeholder="Optional Sync PIN (for logging into this account on other devices)"
                    className="flex-1 h-8 px-2.5 rounded bg-[#121620] border border-[#242B3C] text-xs text-white placeholder:text-[#636C80] focus:outline-none focus:border-[#D9FF3F]"
                  />
                </div>
                {detectedAccounts.map((acct) => {
                  const isCurrent =
                    profile?.verified &&
                    profile.platform === acct.platform &&
                    profile.platformId?.toLowerCase() === acct.platformId.toLowerCase();
                  return (
                    <div
                      key={`${acct.platform}:${acct.platformId}`}
                      className="p-3 rounded-lg bg-[#121620] border border-[#22293B] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-1.5 py-0.5 rounded font-fc text-[10px] tracking-wider ${
                              acct.platform === "steam"
                                ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                                : "bg-indigo-500/20 text-indigo-300 border border-indigo-500/40"
                            }`}
                          >
                            {acct.platform === "steam" ? "STEAM" : "EPIC GAMES"}
                          </span>
                          <span className="font-semibold text-sm text-white truncate">
                            {acct.platformHandle}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono-num text-[#7D8599] mt-0.5 truncate">
                          ID: {acct.platformId} · {acct.source}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={accountAuthPending || !signalingConnected}
                        onClick={() => handleQuickVerify(acct)}
                        className={`h-8 px-3.5 rounded font-fc text-xs tracking-wider shrink-0 press-scale disabled:opacity-40 ${
                          isCurrent
                            ? "bg-emerald-500/20 border border-emerald-500/40 text-emerald-300"
                            : "bg-[#D9FF3F] hover:bg-[#e5ff70] text-[#090A0D]"
                        }`}
                      >
                        {isCurrent ? "VERIFIED ✓" : accountAuthPending ? "VERIFYING..." : "USE THIS ACCOUNT"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 2: Cross-Device Manual Sign-In / Link */}
          <form onSubmit={handleManualSubmit} className="space-y-3 pt-4 border-t border-[#1E2331]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9AA3B5]">
              Sign In On Another Device / Manual Steam or Epic Link
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(["steam", "epic"] as const).map((plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => setManualPlatform(plat)}
                  className={`h-9 rounded font-fc text-xs tracking-wider border transition-colors ${
                    manualPlatform === plat
                      ? plat === "steam"
                        ? "bg-sky-500/20 border-sky-400 text-sky-200"
                        : "bg-indigo-500/20 border-indigo-400 text-indigo-200"
                      : "bg-[#121620] border-[#22293B] text-[#8B94A7] hover:text-white"
                  }`}
                >
                  {plat === "steam" ? "STEAM ACCOUNT" : "EPIC GAMES ACCOUNT"}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] uppercase tracking-wider text-[#7D8599] block mb-1">
                  {manualPlatform === "steam" ? "Steam Display Name" : "Epic Games Display Name"}
                </label>
                <input
                  type="text"
                  required
                  value={manualHandle}
                  onChange={(e) => setManualHandle(e.target.value)}
                  placeholder={manualPlatform === "steam" ? "e.g. Dreccan" : "e.g. CharloRL"}
                  className="w-full h-9 px-3 rounded bg-[#121620] border border-[#242B3C] text-xs text-white placeholder:text-[#5E677B] focus:outline-none focus:border-[#D9FF3F]"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-[#7D8599] block mb-1">
                  {manualPlatform === "steam" ? "SteamID64 (Optional)" : "Epic Account ID (Optional)"}
                </label>
                <input
                  type="text"
                  value={manualId}
                  onChange={(e) => setManualId(e.target.value)}
                  placeholder={manualPlatform === "steam" ? "76561198..." : "Auto from display name"}
                  className="w-full h-9 px-3 rounded bg-[#121620] border border-[#242B3C] text-xs text-white font-mono-num placeholder:text-[#5E677B] focus:outline-none focus:border-[#D9FF3F]"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] uppercase tracking-wider text-[#7D8599] block mb-1">
                Cross-Device Sync PIN (Set once, enter on any other PC to restore MMR &amp; Stats)
              </label>
              <input
                type="password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="e.g. 4–12 digit PIN"
                className="w-full h-9 px-3 rounded bg-[#121620] border border-[#242B3C] text-xs text-white placeholder:text-[#5E677B] focus:outline-none focus:border-[#D9FF3F]"
              />
            </div>

            {accountAuthError && (
              <div className="p-2.5 rounded bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
                {accountAuthError}
              </div>
            )}

            <button
              type="submit"
              disabled={accountAuthPending || !signalingConnected}
              className="w-full h-10 rounded bg-[#D9FF3F] hover:bg-[#e5ff70] disabled:opacity-40 text-[#090A0D] font-fc text-xs tracking-wider press-scale"
            >
              {accountAuthPending
                ? "VERIFYING & SYNCING ACCOUNT..."
                : `VERIFY / SIGN IN WITH ${manualPlatform === "steam" ? "STEAM" : "EPIC GAMES"}`}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
