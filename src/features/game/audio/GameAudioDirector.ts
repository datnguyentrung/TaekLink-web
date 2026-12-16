import { Howl, Howler } from 'howler';
import { ProceduralBgm, type BgmSceneId } from './ProceduralBgm';
import bgmDojoUrl from '@/assets/music/corporate/mixkit-what-about-action-474.mp3';
import bgmCampaignUrl from '@/assets/music/cinematic/mixkit-the-journey-79.mp3';
import bgmTowerUrl from '@/assets/music/cinematic/mixkit-a-new-life-543.mp3';
import bgmBossUrl from '@/assets/music/cinematic/mixkit-epical-drums-01-676.mp3';
import bgmVictoryUrl from '@/assets/music/cinematic/mixkit-i-wont-surrender-846.mp3';

const BGM_TRACKS: Record<BgmSceneId, string> = {
  BGM_DOJO: bgmDojoUrl,
  BGM_CAMPAIGN_MAP: bgmCampaignUrl,
  BGM_TOWER: bgmTowerUrl,
  BGM_MONTHLY_BOSS: bgmBossUrl,
  BGM_VICTORY: bgmVictoryUrl,
};

export interface AudioSettings {
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
}

const STORAGE_KEY = 'taeklink_game_audio_v1';

export class GameAudioDirector {
  private cues: Record<string, { uris: string[]; bus: string }> = {};
  private pools = new Map<string, Howl[]>();
  private lastPlayedAt = new Map<string, number>();
  private activeVoices = 0;
  private maxConcurrentVoices = 4;
  private unlocked = false;
  private pendingBgm: BgmSceneId | null = 'BGM_DOJO';
  private bgm = new ProceduralBgm();
  private bgmHowl: Howl | null = null;
  private activeBgmScene: BgmSceneId | null = null;
  private sfxCtx: AudioContext | null = null;
  private settings: AudioSettings = { masterVolume: 0.8, bgmVolume: 0.6, sfxVolume: 0.85, muted: false };

  constructor() {
    this.loadSettings();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          Howler.mute(true);
          this.bgm.setVolume(0, true);
        } else {
          Howler.mute(this.settings.muted);
          this.bgm.setVolume(this.settings.masterVolume * this.settings.bgmVolume, this.settings.muted);
        }
      });
    }
  }

  async init(): Promise<void> {
    try {
      const res = await fetch('/game/manifests/audio-cues.json');
      if (res.ok) {
        this.cues = (await res.json()) as Record<string, { uris: string[]; bus: string }>;
      }
    } catch {
      // Silent fallback
    }
  }

  unlockOnGesture(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    this.bgm.unlock();
    if (!this.sfxCtx && typeof window !== 'undefined' && window.AudioContext) {
      this.sfxCtx = new window.AudioContext();
    }
    if (this.sfxCtx?.state === 'suspended') {
      void this.sfxCtx.resume();
    }
    this.applySettings();
    if (this.pendingBgm) {
      this.startBgmTrack(this.pendingBgm);
    }
  }

  setQualityCap(lowTier: boolean): void {
    this.maxConcurrentVoices = lowTier ? 2 : 4;
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  updateSettings(next: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...next };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore storage errors
    }
    this.applySettings();
  }

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) this.settings = { ...this.settings, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
  }

  private applySettings(): void {
    Howler.volume(this.settings.masterVolume);
    Howler.mute(this.settings.muted);
    const vol = this.settings.muted ? 0 : this.settings.masterVolume * this.settings.bgmVolume;
    this.bgm.setVolume(vol, this.settings.muted);
    if (this.bgmHowl) {
      this.bgmHowl.volume(vol);
    }
  }

  playBgm(scene: BgmSceneId): void {
    this.pendingBgm = scene;
    if (!this.unlocked) return;
    if (this.activeBgmScene === scene && this.bgmHowl?.playing()) return;
    this.startBgmTrack(scene);
  }

  private startBgmTrack(scene: BgmSceneId): void {
    this.activeBgmScene = scene;
    this.bgm.stop();
    if (this.bgmHowl) {
      this.bgmHowl.stop();
      this.bgmHowl.unload();
      this.bgmHowl = null;
    }
    const src = BGM_TRACKS[scene];
    const vol = this.settings.muted ? 0 : this.settings.masterVolume * this.settings.bgmVolume;
    this.bgmHowl = new Howl({
      src: [src],
      loop: true,
      html5: true,
      volume: vol,
      onloaderror: () => {
        if (this.activeBgmScene === scene) {
          this.bgm.playScene(scene);
        }
      },
    });
    this.bgmHowl.play();
  }

  stopBgm(): void {
    this.pendingBgm = null;
    this.activeBgmScene = null;
    this.bgm.stop();
    if (this.bgmHowl) {
      this.bgmHowl.stop();
      this.bgmHowl.unload();
      this.bgmHowl = null;
    }
  }

  playCue(cueId: string): void {
    if (!this.unlocked || this.settings.muted) return;
    const now = performance.now();
    const last = this.lastPlayedAt.get(cueId) ?? 0;
    if (now - last < 80) return; // 80ms coalesce
    if (this.activeVoices >= this.maxConcurrentVoices) return;

    const entry = this.cues[cueId];
    if (!entry || entry.uris.length === 0) {
      this.playFallbackSynth(cueId);
      return;
    }

    this.lastPlayedAt.set(cueId, now);
    let list = this.pools.get(cueId);
    if (!list) {
      list = entry.uris.map(
        (src) =>
          new Howl({
            src: [src],
            volume: this.settings.sfxVolume,
            onend: () => {
              this.activeVoices = Math.max(0, this.activeVoices - 1);
            },
            onloaderror: () => {
              this.activeVoices = Math.max(0, this.activeVoices - 1);
              this.playFallbackSynth(cueId);
            },
            onplayerror: () => {
              this.activeVoices = Math.max(0, this.activeVoices - 1);
              this.playFallbackSynth(cueId);
            },
          })
      );
      this.pools.set(cueId, list);
    }
    const howl = list[Math.floor(Math.random() * list.length)];
    howl.volume(this.settings.sfxVolume);
    this.activeVoices++;
    howl.play();
  }

  /** Lightweight Web Audio SFX fallback for browsers without OGG Vorbis (e.g. iOS Safari). */
  private playFallbackSynth(cueId: string): void {
    if (!this.sfxCtx || this.settings.muted || this.sfxCtx.state !== 'running') return;
    const osc = this.sfxCtx.createOscillator();
    const env = this.sfxCtx.createGain();
    const now = this.sfxCtx.currentTime;
    const isHit = cueId.includes('HIT') || cueId === 'CRITICAL' || cueId === 'SHIELD_BREAK';
    const isPositive = cueId === 'HEAL' || cueId === 'BUFF' || cueId === 'WIN' || cueId === 'REWARD' || cueId === 'ACHIEVEMENT';
    osc.type = isHit ? 'sawtooth' : isPositive ? 'sine' : 'triangle';
    const baseFreq = isHit ? 140 : isPositive ? 520 : 340;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(isHit ? 65 : isPositive ? 760 : 240, now + 0.12);
    const vol = Math.max(0.01, this.settings.masterVolume * this.settings.sfxVolume * 0.14);
    env.gain.setValueAtTime(vol, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(env);
    env.connect(this.sfxCtx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }
}

export const gameAudio = new GameAudioDirector();
