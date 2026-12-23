import { useEffect, useRef } from 'react';
import { Play } from 'lucide-react';
import type { ScoreReport } from '../core/scoring';
import { KIND_LABEL, deductionColor, faultText, subjectLabel } from '../core/deductions';
import type { SkeletonTrack } from '../pipeline/session';
import { drawSkeleton, frameIndexAt } from './draw';
import { fmt1, mmss } from './format';
import styles from './styles/fix.module.scss';

/** Small still of the athlete at the moment of a fault. */
function Thumb({ track, t }: { track: SkeletonTrack; t: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = '#080a0f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const i = frameIndexAt(track.t, t);
    const f = i >= 0 ? track.frames[i] : null;
    if (!f) return;
    const pts = Array.from({ length: 33 }, (_, k) => ({ x: f[k * 3], y: f[k * 3 + 1], visibility: f[k * 3 + 2] }));
    drawSkeleton(canvas, pts, canvas.width, canvas.height);
  }, [track, t]);
  return <canvas ref={ref} width={72} height={96} aria-hidden="true" />;
}

/** "Fix these first": the three costliest deductions, in time order. */
export function FixList({ report, track, onSeek }: { report: ScoreReport; track: SkeletonTrack; onSeek: (t: number) => void }) {
  const d = report.detail;
  if (!d) return null;
  const top = [...d.deductions]
    .sort((a, b) => b.points - a.points || a.t - b.t)
    .slice(0, 3)
    .sort((a, b) => a.t - b.t);
  const now = d.accuracy + d.presentation.total;
  const gain = Math.min(4 - d.accuracy, top.reduce((s, x) => s + x.points, 0));
  return (
    <section className={styles.fix}>
      <h2>{top.length ? `Sửa ${top.length} lỗi này trước` : 'Không có điểm trừ'}</h2>
      <p>{top.length ? `Từ ${fmt1(now)} lên khoảng ${fmt1(now + gain)} điểm khi hết các lỗi này.` : 'Trong những gì camera nhìn thấy.'}</p>
      <ul>
        {top.map((x, i) => (
          <li key={`${x.t}-${i}`}>
            <button type="button" className={styles.fixItem} onClick={() => onSeek(x.t - 0.5)}>
              <Thumb track={track} t={x.t} />
              <span>
                <strong>{subjectLabel(x) || KIND_LABEL[x.kind]}</strong>
                <small>{faultText(x.issues[0])}</small>
                <em>
                  <Play size={11} aria-hidden="true" /> Xem tại {mmss(x.t)}
                </em>
              </span>
              <b style={{ ['--tone' as string]: deductionColor(x.points) === '#ff5a5a' ? 'var(--brand-danger)' : 'var(--pm-warn)' }}>−{x.points.toFixed(1)}</b>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
