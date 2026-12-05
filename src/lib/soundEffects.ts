/**
 * Crisp zero-dependency Web Audio API notification pings for Kickoff Hub
 * (Squad Invites, Friend Requests, Accept/Decline, Match Found, Division Up/Down).
 */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const muted = localStorage.getItem("kickoffhub:soundMuted") === "true";
    if (muted) return null;
  } catch {}
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctor();
    }
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playToneSequence(
  notes: Array<{ freq: number; start: number; duration: number; gain: number; type?: OscillatorType }>
) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + 0.01;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = n.type || "sine";
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gainNode.gain.setValueAtTime(0.0001, now + n.start);
      gainNode.gain.exponentialRampToValueAtTime(Math.max(0.001, n.gain), now + n.start + 0.018);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.duration + 0.03);
    }
  } catch {
    // Ignore autoplay/context errors safely
  }
}

/** Bright 2-note crystalline ping when a Friend Request arrives */
export function playFriendRequestPing() {
  playToneSequence([
    { freq: 659.25, start: 0, duration: 0.16, gain: 0.16, type: "triangle" }, // E5
    { freq: 987.77, start: 0.11, duration: 0.28, gain: 0.18, type: "sine" }, // B5
  ]);
}

/** Signature 3-note esports chime when a Squad Invite arrives */
export function playSquadInvitePing() {
  playToneSequence([
    { freq: 587.33, start: 0, duration: 0.14, gain: 0.16, type: "triangle" }, // D5
    { freq: 880.0, start: 0.1, duration: 0.15, gain: 0.17, type: "triangle" }, // A5
    { freq: 1174.66, start: 0.21, duration: 0.34, gain: 0.2, type: "sine" }, // D6
  ]);
}

/** Warm ascending confirmation chord when accepting a Friend Request or Squad Invite */
export function playAcceptChime() {
  playToneSequence([
    { freq: 523.25, start: 0, duration: 0.18, gain: 0.13, type: "sine" }, // C5
    { freq: 659.25, start: 0.07, duration: 0.2, gain: 0.14, type: "sine" }, // E5
    { freq: 783.99, start: 0.14, duration: 0.28, gain: 0.15, type: "sine" }, // G5
  ]);
}

/** Subtle muted low tone when declining an invite or request */
export function playDeclineTone() {
  playToneSequence([
    { freq: 349.23, start: 0, duration: 0.12, gain: 0.1, type: "sine" }, // F4
    { freq: 261.63, start: 0.09, duration: 0.18, gain: 0.09, type: "sine" }, // C4
  ]);
}

/** Energetic broadcast match-found fanfare */
export function playMatchFoundPing() {
  playToneSequence([
    { freq: 523.25, start: 0, duration: 0.14, gain: 0.16, type: "triangle" },
    { freq: 659.25, start: 0.11, duration: 0.14, gain: 0.16, type: "triangle" },
    { freq: 1046.5, start: 0.22, duration: 0.38, gain: 0.2, type: "sine" },
  ]);
}

/** Ultra-subtle Rocket-League-style tactile click when moving controller focus */
export function playNavTick() {
  playToneSequence([{ freq: 760, start: 0, duration: 0.032, gain: 0.048, type: "triangle" }]);
}

/** Crisp RL-style confirm chime on A / Cross press */
export function playUiConfirm() {
  playToneSequence([
    { freq: 620, start: 0, duration: 0.045, gain: 0.065, type: "triangle" },
    { freq: 930, start: 0.032, duration: 0.07, gain: 0.07, type: "sine" },
  ]);
}

/** Subtle descending RL-style back swoosh on B / Circle press */
export function playUiBack() {
  playToneSequence([
    { freq: 520, start: 0, duration: 0.045, gain: 0.055, type: "triangle" },
    { freq: 340, start: 0.035, duration: 0.065, gain: 0.05, type: "sine" },
  ]);
}

/** Triumphant chord for Division Up / Rank Up, subtle descending tone for Division Down */
export function playDivisionChangeChime(promoted: boolean) {
  if (promoted) {
    playToneSequence([
      { freq: 523.25, start: 0, duration: 0.15, gain: 0.14, type: "triangle" },
      { freq: 659.25, start: 0.09, duration: 0.15, gain: 0.15, type: "triangle" },
      { freq: 783.99, start: 0.18, duration: 0.18, gain: 0.16, type: "triangle" },
      { freq: 1046.5, start: 0.28, duration: 0.42, gain: 0.2, type: "sine" },
    ]);
  } else {
    playToneSequence([
      { freq: 440.0, start: 0, duration: 0.16, gain: 0.11, type: "sine" },
      { freq: 349.23, start: 0.14, duration: 0.24, gain: 0.11, type: "sine" },
    ]);
  }
}
