import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Ban, RotateCcw, Scissors, X } from 'lucide-react';
import type { CutSegment } from '../types';
import { formatTimecode } from '../core/segments';
import styles from '../styles/photoLab.module.scss';

interface VideoCutTimelineProps {
  durationSec: number;
  currentTimeSec: number;
  markers: readonly number[];
  segments: readonly CutSegment[];
  activeSegmentId: string | null;
  disabled?: boolean;
  onSeek: (timeSec: number) => void;
  onMoveMarker: (markerIndex: number, newTimeSec: number) => void;
  onRemoveMarker: (markerIndex: number) => void;
  onToggleSegment: (segmentId: string) => void;
}

const SEGMENT_COLORS = ['#EFF6FF', '#F0FDF4', '#FEFCE8', '#FDF2F8', '#F0FDFA', '#F5F3FF'];

export function VideoCutTimeline({
  durationSec,
  currentTimeSec,
  markers,
  segments,
  activeSegmentId,
  disabled = false,
  onSeek,
  onMoveMarker,
  onRemoveMarker,
  onToggleSegment,
}: VideoCutTimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [draggingMarkerIdx, setDraggingMarkerIdx] = useState<number | null>(null);
  const [scrubbing, setScrubbing] = useState(false);

  const clientXToTime = (clientX: number): number => {
    const el = trackRef.current;
    if (!el || durationSec <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * durationSec;
  };

  const handleTrackPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || durationSec <= 0) return;
    if ((event.target as HTMLElement).closest('[data-marker-control="true"]')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setScrubbing(true);
    onSeek(clientXToTime(event.clientX));
  };

  const handleTrackPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (draggingMarkerIdx !== null) {
      onMoveMarker(draggingMarkerIdx, clientXToTime(event.clientX));
      return;
    }
    if (scrubbing) {
      onSeek(clientXToTime(event.clientX));
    }
  };

  const handleTrackPointerUp = () => {
    setDraggingMarkerIdx(null);
    setScrubbing(false);
  };

  const playheadPct = durationSec > 0 ? Math.min(100, Math.max(0, (currentTimeSec / durationSec) * 100)) : 0;

  return (
    <div className={styles.timelineBlock}>
      <div className={styles.timelineHeader}>
        <span className={styles.timelineLabel}>
          <Scissors size={14} aria-hidden="true" />
          Dòng thời gian cắt ({segments.length} đoạn)
        </span>
        <span className={styles.timelineHint}>
          Nhấn/kéo để tua · kéo dấu cắt để chỉnh · nhấn biểu tượng trên đoạn để bỏ/giữ
        </span>
      </div>

      <div
        ref={trackRef}
        className={styles.timelineTrack}
        onPointerDown={handleTrackPointerDown}
        onPointerMove={handleTrackPointerMove}
        onPointerUp={handleTrackPointerUp}
        onPointerCancel={handleTrackPointerUp}
        role="slider"
        aria-label="Vị trí thời gian video"
        aria-valuemin={0}
        aria-valuemax={Math.round(durationSec * 1000)}
        aria-valuenow={Math.round(currentTimeSec * 1000)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSeek(Math.max(0, currentTimeSec - 0.5));
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSeek(Math.min(durationSec, currentTimeSec + 0.5));
          }
        }}
      >
        {segments.map((seg) => {
          const leftPct = durationSec > 0 ? (seg.startSec / durationSec) * 100 : 0;
          const widthPct = durationSec > 0 ? ((seg.endSec - seg.startSec) / durationSec) * 100 : 100;
          const bg = seg.enabled ? SEGMENT_COLORS[seg.index % SEGMENT_COLORS.length] : '#F3F4F6';
          const isActive = activeSegmentId === seg.id;

          return (
            <div
              key={seg.id}
              className={`${styles.timelineSegment} ${isActive ? styles.timelineSegmentActive : ''} ${
                !seg.enabled ? styles.timelineSegmentDisabled : ''
              }`}
              style={{ left: `${leftPct}%`, width: `${widthPct}%`, backgroundColor: bg }}
            >
              <span className={styles.timelineSegmentTag}>
                Đoạn {seg.index + 1}
                {!seg.enabled ? ' (Bỏ)' : ''}
              </span>
              <button
                type="button"
                data-marker-control="true"
                className={styles.timelineSegmentToggle}
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSegment(seg.id);
                }}
                aria-label={seg.enabled ? `Bỏ đoạn ${seg.index + 1}` : `Giữ lại đoạn ${seg.index + 1}`}
                title={seg.enabled ? 'Bỏ đoạn này' : 'Giữ lại đoạn này'}
              >
                {seg.enabled ? <Ban size={11} aria-hidden="true" /> : <RotateCcw size={11} aria-hidden="true" />}
              </button>
            </div>
          );
        })}

        <div className={styles.playhead} style={{ left: `${playheadPct}%` }} aria-hidden="true" />

        {markers.map((markerSec, idx) => {
          const leftPct = durationSec > 0 ? (markerSec / durationSec) * 100 : 0;
          return (
            <div
              key={`${idx}-${markerSec}`}
              data-marker-control="true"
              className={`${styles.markerPin} ${draggingMarkerIdx === idx ? styles.markerPinDragging : ''}`}
              style={{ left: `${leftPct}%` }}
              onPointerDown={(e) => {
                if (disabled) return;
                if ((e.target as HTMLElement).closest('button')) return;
                e.stopPropagation();
                trackRef.current?.setPointerCapture(e.pointerId);
                setDraggingMarkerIdx(idx);
              }}
            >
              <span className={styles.markerTooltip}>{formatTimecode(markerSec)}</span>
              <span className={styles.markerLine} aria-hidden="true" />
              <button
                type="button"
                className={styles.markerDeleteBtn}
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveMarker(idx);
                }}
                aria-label={`Xóa dấu cắt ${idx + 1} tại ${formatTimecode(markerSec)}`}
              >
                <X size={11} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      {markers.length > 0 ? (
        <div className={styles.markerChips} aria-label="Danh sách dấu cắt">
          {markers.map((m, idx) => (
            <span key={`${idx}-${m}`} className={styles.markerChip}>
              <button
                type="button"
                className={styles.markerChipJump}
                onClick={() => onSeek(m)}
                disabled={disabled}
                title="Tua tới dấu cắt này"
              >
                Dấu {idx + 1}: {formatTimecode(m)}
              </button>
              <button
                type="button"
                className={styles.markerChipRemove}
                onClick={() => onRemoveMarker(idx)}
                disabled={disabled}
                aria-label={`Xóa dấu cắt ${idx + 1}`}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
