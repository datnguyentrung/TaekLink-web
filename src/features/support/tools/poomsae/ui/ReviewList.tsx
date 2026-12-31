import { Play } from 'lucide-react';
import { faultText, KIND_LABEL, subjectLabel } from '../core/deductions';
import { isCharged, reviewable, reviewId } from '../core/review';
import type { Decision, Decisions } from '../core/review';
import type { ScoreReport } from '../core/scoring';
import { mmss } from './format';
import styles from './styles/inspector.module.scss';

export interface Review {
  /** The report as scored, before any decision. */
  base: ScoreReport;
  decisions: Decisions;
  decide: (id: string, decision: Decision) => void;
}

/** Suggested faults to rule on, and charged 0.3 faults that can be set aside. */
export function ReviewList({ review, seek }: { review: Review; seek?: (t: number) => void }) {
  const items = reviewable(review.base);
  if (!items.length) return <p className={styles.note}>Không có lỗi nào cần duyệt.</p>;
  return (
    <ol className={styles.rows}>
      {items.map((d) => {
        const id = reviewId(d), decided = review.decisions[id] !== undefined || d.status !== 'pending', charged = isCharged(d, review.decisions);
        return (
          <li key={id}>
            <div>
              {seek ? (
                <button type="button" className={styles.time} onClick={() => seek(d.t)} aria-label={`Xem lại lúc ${mmss(d.t)}`}>
                  <Play size={10} aria-hidden="true" />
                  {mmss(d.t)}
                </button>
              ) : (
                <span className={styles.time}>{mmss(d.t)}</span>
              )}
              <span className={styles.text}>
                <b>
                  {KIND_LABEL[d.kind]}
                  {subjectLabel(d) ? `: ${subjectLabel(d)}` : ''}
                </b>
                {d.issues.map((i) => (
                  <span key={i.key}>{faultText(i)}</span>
                ))}
                {d.reason && <span>Lý do: {d.reason}</span>}
                <span className={styles.decide} role="group" aria-label="Quyết định">
                  <button type="button" className={styles.chip} data-major aria-pressed={decided && charged} onClick={() => review.decide(id, 'charge')}>
                    Trừ {d.points.toFixed(1)}
                  </button>
                  <button type="button" className={styles.chip} aria-pressed={decided && !charged} onClick={() => review.decide(id, 'skip')}>
                    Bỏ qua
                  </button>
                </span>
              </span>
              <em data-major={(decided && charged) || undefined}>{decided ? (charged ? `−${d.points.toFixed(1)}` : '0') : 'chờ'}</em>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
