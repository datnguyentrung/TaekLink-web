/**
 * Original local Web Audio pentatonic ambient BGM synthesizer.
 * Zero external Mixkit tracks; zero licensing risk; supports crossfade & mute.
 */
export type BgmSceneId =
  | 'BGM_DOJO'
  | 'BGM_CAMPAIGN_MAP'
  | 'BGM_CH01'
  | 'BGM_CH02'
  | 'BGM_CH03'
  | 'BGM_MONTHLY_BOSS'
  | 'BGM_TOWER'
  | 'BGM_VICTORY'
  | 'BGM_DEFEAT';

const SCALES: Record<BgmSceneId, { notes: number[]; tempoMs: number }> = {
  BGM_DOJO: { notes: [261.63, 293.66, 329.63, 392.0, 440.0], tempoMs: 900 },
  BGM_CAMPAIGN_MAP: { notes: [293.66, 329.63, 392.0, 440.0, 523.25], tempoMs: 750 },
  BGM_CH01: { notes: [329.63, 392.0, 440.0, 523.25, 587.33], tempoMs: 600 },
  BGM_CH02: { notes: [220.0, 261.63, 293.66, 329.63, 392.0], tempoMs: 680 },
  BGM_CH03: { notes: [196.0, 233.08, 261.63, 293.66, 349.23], tempoMs: 520 },
  BGM_MONTHLY_BOSS: { notes: [174.61, 207.65, 233.08, 261.63, 311.13], tempoMs: 440 },
  BGM_TOWER: { notes: [246.94, 293.66, 329.63, 392.0, 493.88], tempoMs: 560 },
  BGM_VICTORY: { notes: [392.0, 440.0, 523.25, 587.33, 659.25], tempoMs: 420 },
  BGM_DEFEAT: { notes: [220.0, 207.65, 196.0, 174.61], tempoMs: 950 },
};

export class ProceduralBgm {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private timer: number | null = null;
  private currentScene: BgmSceneId | null = null;
  private stepIdx = 0;
  private volume = 0.25;
  private muted = false;

  unlock(): void {
    if (!this.ctx && typeof window !== 'undefined' && window.AudioContext) {
      this.ctx = new window.AudioContext();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : this.volume;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  setVolume(vol: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.muted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(this.muted ? 0 : this.volume * 0.25, this.ctx.currentTime, 0.08);
    }
  }

  playScene(scene: BgmSceneId): void {
    if (this.currentScene === scene) return;
    this.currentScene = scene;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (!this.ctx || !this.gainNode) return;
    const cfg = SCALES[scene];
    this.stepIdx = 0;
    // 300ms crossfade envelope
    this.gainNode.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
    window.setTimeout(() => {
      if (!this.ctx || !this.gainNode || this.currentScene !== scene) return;
      this.gainNode.gain.setTargetAtTime(this.muted ? 0 : this.volume * 0.25, this.ctx.currentTime, 0.15);
      this.timer = window.setInterval(() => this.triggerNote(cfg.notes), cfg.tempoMs);
    }, 180);
  }

  private triggerNote(notes: number[]): void {
    if (!this.ctx || !this.gainNode || this.muted || this.ctx.state !== 'running') return;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const freq = notes[this.stepIdx % notes.length];
    this.stepIdx++;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    env.gain.setValueAtTime(0.001, this.ctx.currentTime);
    env.gain.exponentialRampToValueAtTime(0.18, this.ctx.currentTime + 0.06);
    env.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.55);
    osc.connect(env);
    env.connect(this.gainNode);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.6);
  }

  stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.currentScene = null;
  }
}
