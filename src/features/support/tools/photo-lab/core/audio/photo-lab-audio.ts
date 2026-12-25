let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => undefined);
  }
  return sharedCtx;
}

function beep(freq: number, durationSec: number, gainValue = 0.12, type: OscillatorType = 'sine', delaySec = 0): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // Ignore autoplay or audio device restrictions.
  }
}

export const photoLabAudio = {
  unlock(): void {
    getAudioContext();
  },
  countdownTick(isFinal = false): void {
    beep(isFinal ? 980 : 660, isFinal ? 0.16 : 0.09, 0.14, 'sine');
  },
  phase1Complete(): void {
    beep(587, 0.11, 0.12, 'triangle', 0);
    beep(880, 0.14, 0.12, 'triangle', 0.11);
  },
  kickModeArmed(): void {
    beep(523, 0.1, 0.13, 'triangle', 0);
    beep(659, 0.1, 0.13, 'triangle', 0.1);
    beep(1046, 0.22, 0.15, 'triangle', 0.2);
  },
  shutter(): void {
    const ctx = getAudioContext();
    if (!ctx) return;
    try {
      const len = Math.floor(ctx.sampleRate * 0.06);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = 0.22;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    } catch {
      // Ignore audio errors.
    }
  },
};
