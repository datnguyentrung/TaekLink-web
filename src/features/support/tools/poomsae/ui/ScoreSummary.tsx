import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { ScoreReport } from '../core/scoring';
import type { SessionSummary } from '../pipeline/session';
import { fmt1 } from './format';
import { scoreParts } from './score-parts';
import styles from './styles/score.module.scss';

export function ScoreBar({ report }: { report: ScoreReport }) {
  const parts = scoreParts(report);
  return (
    <div className={styles.scoreBar} role="img" aria-label={parts.map((p) => `${p.label} ${fmt1(p.value)} trên ${p.max}`).join(', ')}>
      {parts.map((p) => (
        <span key={p.label}>
          <i style={{ width: `${Math.min(100, (p.value / p.max) * 100)}%` }} />
        </span>
      ))}
    </div>
  );
}

/** Counts up to the final score once; shows it immediately when motion is reduced. */
function useCountUp(target: number): number {
  const [value, setValue] = useState(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? target : 0));
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = (now: number) => {
      const k = reduced ? 1 : Math.min(1, (now - start) / 900);
      setValue(target * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    // Background tabs pause animation frames; never leave a half-counted score on screen.
    const settle = setTimeout(() => setValue(target), 1100);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settle);
    };
  }, [target]);
  return value;
}

export function ScoreHeadline({ report }: { report: ScoreReport }) {
  const shown = useCountUp(report.total);
  return (
    <div className={styles.summary}>
      <p className={styles.total} aria-label={`${fmt1(report.total)} trên 10 điểm`}>
        <strong aria-hidden="true">{fmt1(shown)}</strong>
        <span aria-hidden="true">/ 10</span>
      </p>
      <ScoreBar report={report} />
    </div>
  );
}

export function ScoreParts({ report }: { report: ScoreReport }) {
  return (
    <dl className={styles.parts}>
      {scoreParts(report).map((p) => (
        <div key={p.label}>
          <dt>{p.label}</dt>
          <dd>
            {fmt1(p.value)}
            <small>/{p.max}</small>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Below this share of steps read, the score is likely higher than the performance deserves. */
const LOW_COVERAGE = 0.7;
/** Matches MIN_AGREEMENT of the grading: below it nothing is faulted against the form. */
const NOT_THIS_FORM = 0.5;

function ModelCautions({ report }: { report: ScoreReport }) {
  const d = report.detail!;
  const { read, total } = d.formCoverage!;
  const low = read < LOW_COVERAGE * total, other = (d.formAgreement ?? 0) < NOT_THIS_FORM;
  return (
    <>
      <p className={styles.caution}>
        {low && <AlertTriangle size={15} aria-hidden="true" />}
        Theo bài {d.formName}: đọc được {read}/{total} nhịp.{low ? ' Phần không đọc được không bị trừ, nên điểm có thể cao hơn thực tế.' : ''}
      </p>
      {(other || d.formWarning) && (
        <p className={styles.caution}>
          <AlertTriangle size={15} aria-hidden="true" />
          {d.formWarning
            ? `Động tác khớp ${d.formWarning.name}${d.formWarning.mirrored ? ' (video soi gương)' : ''} hơn bài đã chọn, nên không tự trừ lỗi theo bài.`
            : `Video không khớp bài ${d.formName} nên không chấm lỗi theo bài.`}
        </p>
      )}
      {Boolean(d.pending?.length) && <p className={styles.caution}>{d.pending!.length} lỗi chờ duyệt, chưa tính vào điểm.</p>}
    </>
  );
}

/** Anything that makes the number less trustworthy. */
export function ScoreCautions({ report, summary }: { report: ScoreReport; summary?: SessionSummary | null }) {
  const lost = summary && !summary.integrity.intact ? summary.integrity.lost : 0;
  const form = report.detail?.form;
  const formName = report.detail?.formName;
  return (
    <>
      {report.detail && !form && (
        <p className={styles.caution}>
          {formName && <AlertTriangle size={15} aria-hidden="true" />}
          {formName
            ? `Đã chọn bài ${formName} nhưng video không đủ để ghép từng nhịp, nên không chấm lỗi theo bài.`
            : 'Chấm ở chế độ tập tự do: chưa chọn bài quyền nên không chấm lỗi theo bài.'}
        </p>
      )}
      {form && report.detail?.formCoverage && <ModelCautions report={report} />}
      {form && !report.detail?.formCoverage && (
        <p className={styles.caution}>
          {form.share < 0.5 && <AlertTriangle size={15} aria-hidden="true" />}
          {form.share < 0.5
            ? `Video không khớp bài ${form.name} nên không chấm lỗi theo bài.`
            : `Theo bài ${form.name}: ghép được ${form.counts.length}/${form.total} nhịp, ${Math.round(form.share * 100)}% đúng hoặc gần đúng.`}
        </p>
      )}
      {report.detail?.ruleSet && <p className={styles.caution}>Chấm theo bộ thông số "{report.detail.ruleSet}".</p>}
      {!report.reliable && (
        <p className={styles.caution}>
          <AlertTriangle size={15} aria-hidden="true" /> Chỉ nhận diện được {report.techniqueCount} đòn nên điểm mang tính tham khảo.
        </p>
      )}
      {lost > 0 && (
        <p className={styles.caution}>
          <AlertTriangle size={15} aria-hidden="true" /> {lost} khung hình bị mất trong lúc ghi; điểm có thể chưa đầy đủ.
        </p>
      )}
    </>
  );
}
