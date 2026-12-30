import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { formatTimestampMs, PLAYBACK_SPEEDS, type PlaybackSpeed } from '../core/playback-clock';
import styles from '../styles/motionReplay.module.scss';

interface PlaybackTransportBarProps {
  frameIdx: number;
  frameCount: number;
  mediaTimeMs: number;
  startTimestampMs: number;
  durationMs: number;
  isPlaying: boolean;
  playbackRate: PlaybackSpeed;
  loop: boolean;
  onTogglePlay: () => void;
  onRestart: () => void;
  onStepFrame: (delta: -1 | 1) => void;
  onSeekFrame: (index: number) => void;
  onSetSpeed: (rate: PlaybackSpeed) => void;
  onToggleLoop: () => void;
}

export function PlaybackTransportBar({
  frameIdx,
  frameCount,
  mediaTimeMs,
  startTimestampMs,
  durationMs,
  isPlaying,
  playbackRate,
  loop,
  onTogglePlay,
  onRestart,
  onStepFrame,
  onSeekFrame,
  onSetSpeed,
  onToggleLoop,
}: PlaybackTransportBarProps) {
  const maxIndex = Math.max(0, frameCount - 1);
  const relMs = Math.max(0, mediaTimeMs - startTimestampMs);

  return (
    <section className={styles.transportCard} aria-label="Điều khiển phát lại">
      <div className={styles.transportMain}>
        <Button
          variant="primary"
          size="sm"
          onClick={onTogglePlay}
          leftIcon={isPlaying ? <Pause size={14} /> : <Play size={14} />}
          data-testid="play-pause-btn"
        >
          {isPlaying ? 'Dừng' : 'Phát'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={onRestart}
          aria-label="Phát lại từ đầu"
          title="Phát lại từ đầu (R)"
          data-testid="restart-btn"
        >
          <RotateCcw size={14} />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onStepFrame(-1)}
          disabled={frameIdx <= 0}
          aria-label="Lùi 1 frame"
          title="Lùi 1 frame (←)"
          data-testid="step-prev-btn"
        >
          <ChevronLeft size={15} />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onStepFrame(1)}
          disabled={frameIdx >= maxIndex}
          aria-label="Tiến 1 frame"
          title="Tiến 1 frame (→)"
          data-testid="step-next-btn"
        >
          <ChevronRight size={15} />
        </Button>
        <button
          type="button"
          className={`${styles.loopBtn} ${loop ? styles.loopBtnActive : ''}`}
          onClick={onToggleLoop}
          aria-pressed={loop}
          title="Lặp lại (L)"
          data-testid="loop-btn"
        >
          <Repeat size={13} />
          <span>Loop</span>
        </button>
      </div>

      <div className={styles.timelineInline}>
        <span className={styles.timelineTime}>{formatTimestampMs(relMs)}</span>
        <input
          type="range"
          min={0}
          max={maxIndex}
          step={1}
          value={frameIdx}
          onChange={(e) => onSeekFrame(Number(e.target.value))}
          className={styles.timelineSlider}
          aria-label="Tua khung hình"
          data-testid="timeline-slider"
        />
        <span className={styles.timelineTime}>{formatTimestampMs(durationMs)}</span>
      </div>

      <div className={styles.speedRow} role="group" aria-label="Tốc độ phát">
        {PLAYBACK_SPEEDS.map((speed) => (
          <button
            key={speed}
            type="button"
            className={`${styles.speedBtn} ${playbackRate === speed ? styles.speedBtnActive : ''}`}
            onClick={() => onSetSpeed(speed)}
            data-testid={`speed-${speed}`}
          >
            {speed}x
          </button>
        ))}
      </div>
    </section>
  );
}
