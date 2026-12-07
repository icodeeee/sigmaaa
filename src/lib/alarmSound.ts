let sharedAudioCtx: AudioContext | null = null;
let lastPlayedAt = 0;

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedAudioCtx) sharedAudioCtx = new Ctor();
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => undefined);
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playNotes(notes: Array<{ freq: number; delay: number; duration: number; gain?: number }>) {
  const ctx = audioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + 0.02;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      const peak = note.gain ?? 0.22;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, start + note.delay);
      amp.gain.setValueAtTime(0.0001, start + note.delay);
      amp.gain.exponentialRampToValueAtTime(peak, start + note.delay + 0.02);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + note.delay + note.duration);
      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(start + note.delay);
      osc.stop(start + note.delay + note.duration + 0.02);
    }
  } catch {
    // Web Audio requires prior user gesture in restricted browsers.
  }
}

/** Play an unmistakable double alarm ring for pre-due/anytime/assigned alerts. */
export function playAlarmRing() {
  const now = Date.now();
  if (now - lastPlayedAt < 1500) return;
  lastPlayedAt = now;
  playNotes([
    { freq: 880, delay: 0, duration: 0.18, gain: 0.28 },
    { freq: 1174.66, delay: 0.16, duration: 0.22, gain: 0.28 },
    { freq: 1318.51, delay: 0.36, duration: 0.28, gain: 0.3 },
    { freq: 880, delay: 0.78, duration: 0.18, gain: 0.28 },
    { freq: 1174.66, delay: 0.94, duration: 0.22, gain: 0.28 },
    { freq: 1318.51, delay: 1.14, duration: 0.34, gain: 0.3 },
  ]);
}

/** Play a subtle two-note chime when another user completes an assigned task. */
export function playCompletionChime() {
  const now = Date.now();
  if (now - lastPlayedAt < 1500) return;
  lastPlayedAt = now;
  playNotes([
    { freq: 659.25, delay: 0, duration: 0.16, gain: 0.18 },
    { freq: 987.77, delay: 0.14, duration: 0.26, gain: 0.2 },
  ]);
}
