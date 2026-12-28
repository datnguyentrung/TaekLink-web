import { Ban, Play, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { CutSegment } from '../types';
import { estimateFrameCount, formatTimecode } from '../core/segments';
import styles from '../styles/photoLab.module.scss';

interface SegmentListPanelProps {
  segments: readonly CutSegment[];
  fps: number;
  activeSegmentId: string | null;
  disabled?: boolean;
  onToggleSegment: (segmentId: string) => void;
  onPreviewSegment: (segment: CutSegment) => void;
  onRemoveMarker: (markerIndex: number) => void;
  onClearAllMarkers: () => void;
}

export function SegmentListPanel({
  segments,
  fps,
  activeSegmentId,
  disabled = false,
  onToggleSegment,
  onPreviewSegment,
  onRemoveMarker,
  onClearAllMarkers,
}: SegmentListPanelProps) {
  const enabledSegments = segments.filter((s) => s.enabled);
  const totalEstimatedFrames = enabledSegments.reduce(
    (sum, s) => sum + estimateFrameCount(s.endSec - s.startSec, fps),
    0,
  );
  const totalEstimatedLandmarks = totalEstimatedFrames * 33;

  return (
    <section className={styles.panelCard} aria-label="Danh sách đoạn video đã cắt">
      <div className={styles.panelHeader}>
        <div>
          <h2 className={styles.panelTitle}>Các đoạn video ({segments.length})</h2>
          <p className={styles.panelSubtitle}>
            Mỗi đoạn được gán một mã video_id và sequence_id riêng biệt khi xuất CSV.
          </p>
        </div>
        {segments.length > 1 ? (
          <Button variant="ghost" size="sm" onClick={onClearAllMarkers} disabled={disabled}>
            Xóa hết dấu
          </Button>
        ) : null}
      </div>

      <ul className={styles.segmentList}>
        {segments.map((seg) => {
          const duration = Math.max(0, seg.endSec - seg.startSec);
          const frames = estimateFrameCount(duration, fps);
          const isActive = activeSegmentId === seg.id;

          return (
            <li
              key={seg.id}
              className={`${styles.segmentItem} ${isActive ? styles.segmentItemActive : ''} ${
                !seg.enabled ? styles.segmentItemMuted : ''
              }`}
            >
              <div className={styles.segmentTopRow}>
                <label className={styles.segmentCheckLabel}>
                  <input
                    type="checkbox"
                    checked={seg.enabled}
                    disabled={disabled}
                    onChange={() => onToggleSegment(seg.id)}
                  />
                  <span className={styles.segmentName}>Đoạn {seg.index + 1}</span>
                  {!seg.enabled ? <span className={styles.discardedBadge}>Đã bỏ</span> : null}
                </label>

                <span className={styles.segmentTime}>
                  {formatTimecode(seg.startSec)} – {formatTimecode(seg.endSec)}
                </span>
              </div>

              <div className={styles.segmentMetaRow}>
                <span>{duration.toFixed(2)}s</span>
                <span>~{frames} khung hình</span>
                <code className={styles.codeBadge} title="video_id">
                  {seg.videoId}
                </code>
                <code className={styles.codeBadge} title="sequence_id">
                  {seg.sequenceId}
                </code>
              </div>

              <div className={styles.segmentActions}>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Play size={13} aria-hidden="true" />}
                  onClick={() => onPreviewSegment(seg)}
                  disabled={disabled}
                >
                  Phát đoạn
                </Button>

                <Button
                  variant={seg.enabled ? 'ghost' : 'secondary'}
                  size="sm"
                  leftIcon={seg.enabled ? <Ban size={13} aria-hidden="true" /> : <RotateCcw size={13} aria-hidden="true" />}
                  onClick={() => onToggleSegment(seg.id)}
                  disabled={disabled}
                >
                  {seg.enabled ? 'Bỏ đoạn' : 'Giữ lại'}
                </Button>

                {seg.index < segments.length - 1 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Trash2 size={13} aria-hidden="true" />}
                    onClick={() => onRemoveMarker(seg.index)}
                    disabled={disabled}
                    aria-label={`Gộp đoạn ${seg.index + 1} và đoạn ${seg.index + 2}`}
                  >
                    Gộp với đoạn sau
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      <div className={styles.totalsBar}>
        <div>
          <span>Trạng thái đoạn</span>
          <strong>
            Giữ {enabledSegments.length} · Bỏ {segments.length - enabledSegments.length}
          </strong>
        </div>
        <div>
          <span>Ước tính frame</span>
          <strong>{totalEstimatedFrames.toLocaleString('vi-VN')}</strong>
        </div>
        <div>
          <span>Dòng landmark</span>
          <strong>{totalEstimatedLandmarks.toLocaleString('vi-VN')}</strong>
        </div>
      </div>
    </section>
  );
}
