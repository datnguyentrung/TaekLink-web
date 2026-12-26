import { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Scissors, Upload } from 'lucide-react';
import { formatClock } from './format';
import controls from '../../../workbench/styles/controls.module.scss';

interface Props {
  file: File;
  url: string;
  disabled?: boolean;
  onCancel: () => void;
  onConfirm: (range?: { startSec: number; endSec: number }) => void;
}

const MIN_SPAN_SEC = 0.5;

/** Preview an uploaded video and let the user pick a `[startSec, endSec]` range before running analysis. */
export function VideoTrimCard({ file, url, disabled, onCancel, onConfirm }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(0);

  useEffect(() => {
    setDuration(0);
    setCurrent(0);
    setStartSec(0);
    setEndSec(0);
  }, [url]);

  const onMeta = () => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    setDuration(v.duration);
    setStartSec(0);
    setEndSec(v.duration);
  };

  const setStart = (next: number) => {
    const clamped = Math.max(0, Math.min(Math.max(0, endSec - MIN_SPAN_SEC), next));
    setStartSec(clamped);
    if (videoRef.current) videoRef.current.currentTime = clamped;
  };

  const setEnd = (next: number) => {
    const max = duration || next;
    const clamped = Math.min(max, Math.max(startSec + MIN_SPAN_SEC, next));
    setEndSec(clamped);
    if (videoRef.current) videoRef.current.currentTime = clamped;
  };

  const isTrimmed = duration > 0 && (startSec > 0.05 || endSec < duration - 0.05);
  const spanSec = Math.max(0, endSec - startSec);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        width: '100%',
        maxWidth: 680,
        padding: 16,
        margin: '0 auto',
        color: '#f1f5f9',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <Scissors size={16} aria-hidden="true" style={{ color: '#ffc21a', flexShrink: 0 }} />
          <strong style={{ fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            Chọn đoạn cần chấm
          </strong>
        </div>
        <span style={{ fontSize: 12, color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 }}>
          {file.name}
        </span>
      </div>

      <video
        ref={videoRef}
        src={url}
        controls
        playsInline
        preload="metadata"
        onLoadedMetadata={onMeta}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        style={{
          width: '100%',
          maxHeight: 340,
          borderRadius: 10,
          background: '#000',
          objectFit: 'contain',
        }}
      />

      {duration > 0 && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: 12,
            borderRadius: 10,
            background: 'rgba(15, 23, 42, 0.72)',
            border: '1px solid rgba(148, 163, 184, 0.2)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 13 }}>
            <span>
              Khoảng phân tích:{' '}
              <strong style={{ color: '#ffc21a' }}>
                {formatClock(startSec)} – {formatClock(endSec)}
              </strong>{' '}
              <span style={{ color: '#94a3b8' }}>({spanSec.toFixed(1)}s / {duration.toFixed(1)}s)</span>
            </span>
            {isTrimmed && (
              <button
                type="button"
                className={controls.quiet}
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => {
                  setStartSec(0);
                  setEndSec(duration);
                }}
              >
                <RotateCcw size={13} aria-hidden="true" /> Cả video
              </button>
            )}
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: '#cbd5e1' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span>Bắt đầu: {formatClock(startSec)}</span>
              <button
                type="button"
                className={controls.quiet}
                style={{ padding: '2px 8px', fontSize: 11 }}
                onClick={() => setStart(current)}
              >
                Lấy mốc đang xem ({formatClock(current)})
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={duration}
              step={0.1}
              value={startSec}
              aria-label="Thời điểm bắt đầu"
              onChange={(e) => setStart(Number(e.target.value))}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: '#cbd5e1' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span>Kết thúc: {formatClock(endSec)}</span>
              <button
                type="button"
                className={controls.quiet}
                style={{ padding: '2px 8px', fontSize: 11 }}
                onClick={() => setEnd(current)}
              >
                Lấy mốc đang xem ({formatClock(current)})
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={duration}
              step={0.1}
              value={endSec}
              aria-label="Thời điểm kết thúc"
              onChange={(e) => setEnd(Number(e.target.value))}
            />
          </label>
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        <button type="button" className={controls.quiet} disabled={disabled} onClick={onCancel}>
          <Upload size={15} aria-hidden="true" /> Đổi video
        </button>
        <button
          type="button"
          className={controls.primary}
          disabled={disabled}
          onClick={() => onConfirm(isTrimmed ? { startSec, endSec } : undefined)}
        >
          <Play size={15} fill="currentColor" aria-hidden="true" /> {isTrimmed ? 'Chấm đoạn đã chọn' : 'Chấm toàn bộ video'}
        </button>
      </div>
    </div>
  );
}
