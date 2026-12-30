import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeMediaTimeMs,
  findFrameIndexAtTime,
  type PlaybackSpeed,
} from '../core/playback-clock';
import type { MotionSequence } from '../types';

export interface UseMotionPlaybackResult {
  frameIdx: number;
  mediaTimeMs: number;
  isPlaying: boolean;
  playbackRate: PlaybackSpeed;
  loop: boolean;
  actualFps: number;
  togglePlay: () => void;
  pause: () => void;
  restart: () => void;
  seekToFrame: (index: number) => void;
  seekToTimeMs: (timeMs: number) => void;
  stepFrame: (delta: -1 | 1) => void;
  setPlaybackRate: (rate: PlaybackSpeed) => void;
  toggleLoop: () => void;
}

/**
 * Timestamp-driven, drift-free playback controller anchored against performance.now().
 * Automatically resets when `sequence` changes.
 */
export function useMotionPlayback(sequence: MotionSequence | null): UseMotionPlaybackResult {
  const [frameIdx, setFrameIdx] = useState(0);
  const [mediaTimeMs, setMediaTimeMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRateState] = useState<PlaybackSpeed>(1);
  const [loop, setLoop] = useState(false);
  const [actualFps, setActualFps] = useState(0);

  const anchorPerfRef = useRef(0);
  const anchorMediaRef = useRef(0);
  const mediaTimeRef = useRef(0);
  const frameIdxRef = useRef(0);
  const rateRef = useRef<PlaybackSpeed>(1);
  const loopRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const fpsWindowRef = useRef<{ startPerf: number; frames: number }>({ startPerf: 0, frames: 0 });

  useEffect(() => {
    rateRef.current = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  // Reset cleanly whenever a new sequence is loaded
  useEffect(() => {
    stopLoop();
    const startTs = sequence?.startTimestampMs ?? 0;
    frameIdxRef.current = 0;
    mediaTimeRef.current = startTs;
    anchorMediaRef.current = startTs;
    setFrameIdx(0);
    setMediaTimeMs(startTs);
    setIsPlaying(false);
    setActualFps(sequence?.fps ?? 0);
  }, [sequence, stopLoop]);

  useEffect(() => {
    if (!isPlaying || !sequence || sequence.frameCount <= 1) {
      stopLoop();
      return;
    }

    const startMs = sequence.startTimestampMs;
    const endMs = sequence.timestampsMs[sequence.frameCount - 1];
    anchorPerfRef.current = performance.now();
    anchorMediaRef.current = mediaTimeRef.current >= endMs ? startMs : mediaTimeRef.current;
    fpsWindowRef.current = { startPerf: performance.now(), frames: 0 };

    const tick = (now: number) => {
      const step = computeMediaTimeMs(
        anchorPerfRef.current,
        anchorMediaRef.current,
        now,
        rateRef.current,
        startMs,
        endMs,
        loopRef.current,
      );

      if (step.wrapped) {
        anchorPerfRef.current = now;
        anchorMediaRef.current = step.mediaTimeMs;
      }

      mediaTimeRef.current = step.mediaTimeMs;
      const nextIdx = findFrameIndexAtTime(sequence.timestampsMs, step.mediaTimeMs);
      if (nextIdx !== frameIdxRef.current) {
        frameIdxRef.current = nextIdx;
        setFrameIdx(nextIdx);
        fpsWindowRef.current.frames++;
      }
      setMediaTimeMs(step.mediaTimeMs);

      const elapsedFpsMs = now - fpsWindowRef.current.startPerf;
      if (elapsedFpsMs >= 500) {
        const measured = Math.round((fpsWindowRef.current.frames * 1000) / elapsedFpsMs);
        setActualFps(measured);
        fpsWindowRef.current = { startPerf: now, frames: 0 };
      }

      if (step.ended) {
        setIsPlaying(false);
        rafRef.current = null;
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return stopLoop;
  }, [isPlaying, sequence, stopLoop]);

  const pause = useCallback(() => {
    setIsPlaying(false);
  }, []);

  const seekToFrame = useCallback(
    (index: number) => {
      if (!sequence || sequence.frameCount === 0) return;
      const clamped = Math.max(0, Math.min(sequence.frameCount - 1, Math.round(index)));
      const ts = sequence.timestampsMs[clamped];
      frameIdxRef.current = clamped;
      mediaTimeRef.current = ts;
      anchorMediaRef.current = ts;
      anchorPerfRef.current = performance.now();
      setFrameIdx(clamped);
      setMediaTimeMs(ts);
    },
    [sequence],
  );

  const seekToTimeMs = useCallback(
    (timeMs: number) => {
      if (!sequence || sequence.frameCount === 0) return;
      const startMs = sequence.startTimestampMs;
      const endMs = sequence.timestampsMs[sequence.frameCount - 1];
      const clamped = Math.max(startMs, Math.min(endMs, timeMs));
      const idx = findFrameIndexAtTime(sequence.timestampsMs, clamped);
      frameIdxRef.current = idx;
      mediaTimeRef.current = clamped;
      anchorMediaRef.current = clamped;
      anchorPerfRef.current = performance.now();
      setFrameIdx(idx);
      setMediaTimeMs(clamped);
    },
    [sequence],
  );

  const togglePlay = useCallback(() => {
    if (!sequence || sequence.frameCount <= 1) return;
    setIsPlaying((prev) => {
      if (prev) return false;
      const endMs = sequence.timestampsMs[sequence.frameCount - 1];
      if (mediaTimeRef.current >= endMs) {
        const startMs = sequence.startTimestampMs;
        frameIdxRef.current = 0;
        mediaTimeRef.current = startMs;
        anchorMediaRef.current = startMs;
        setFrameIdx(0);
        setMediaTimeMs(startMs);
      }
      anchorPerfRef.current = performance.now();
      return true;
    });
  }, [sequence]);

  const restart = useCallback(() => {
    if (!sequence) return;
    seekToFrame(0);
    setIsPlaying(false);
  }, [seekToFrame, sequence]);

  const stepFrame = useCallback(
    (delta: -1 | 1) => {
      if (!sequence) return;
      setIsPlaying(false);
      seekToFrame(frameIdxRef.current + delta);
    },
    [seekToFrame, sequence],
  );

  const setPlaybackRate = useCallback((rate: PlaybackSpeed) => {
    // Re-anchor immediately so changing speed never jumps the timeline
    anchorPerfRef.current = performance.now();
    anchorMediaRef.current = mediaTimeRef.current;
    rateRef.current = rate;
    setPlaybackRateState(rate);
  }, []);

  const toggleLoop = useCallback(() => {
    setLoop((prev) => !prev);
  }, []);

  // Keyboard shortcuts (ignored while typing in form controls)
  useEffect(() => {
    if (!sequence) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepFrame(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepFrame(1);
      } else if (e.key === 'Home' || e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        restart();
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        toggleLoop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [restart, sequence, stepFrame, toggleLoop, togglePlay]);

  return {
    frameIdx,
    mediaTimeMs,
    isPlaying,
    playbackRate,
    loop,
    actualFps,
    togglePlay,
    pause,
    restart,
    seekToFrame,
    seekToTimeMs,
    stepFrame,
    setPlaybackRate,
    toggleLoop,
  };
}
