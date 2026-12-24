import { AlertTriangle, CheckCircle2, ChevronRight } from 'lucide-react';
import type { SessionPhase, SessionState } from '../pipeline/session';
import { PHASE_LABEL, fmt1 } from './format';
import { findForm } from '../core/forms';
import styles from './styles/panel.module.scss';

function Row({ label, value, warn }: { label: string; value: string | number; warn?: boolean }) {
  return (
    <div className={styles.diagRow} data-warn={warn || undefined}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function Diagnostics({ state }: { state: SessionState }) {
  const m = state.metrics;
  const s = state.summary;
  if (!m) return null;
  const lost = m.overflowRejected + m.failed + m.sourceDropped;
  return (
    <details className={styles.diag}>
      <summary>
        <ChevronRight size={14} aria-hidden="true" /> Chẩn đoán xử lý khung hình
      </summary>
      <dl>
        <Row label="Khung hình nhận" value={m.captured} />
        <Row label="Đã xử lý" value={m.processed} />
        <Row label="Đang chờ / sức chứa" value={`${m.backlog} / ${state.backlogCap}`} />
        <Row label="Tồn đọng lớn nhất" value={m.maxBacklog} />
        <Row label="Độ trễ hiện tại" value={`${Math.round(m.lastLatencyMs)} ms`} />
        <Row label="Độ trễ lớn nhất" value={`${Math.round(m.maxLatencyMs)} ms`} />
        <Row label="Mất từ camera/nguồn" value={m.sourceDropped} warn={m.sourceDropped > 0} />
        <Row label="Bị từ chối (đầy bộ đệm)" value={m.overflowRejected} warn={m.overflowRejected > 0} />
        <Row label="Lỗi xử lý" value={m.failed} warn={m.failed > 0} />
        <Row label="Trùng thời điểm" value={m.duplicates} warn={m.duplicates > 0} />
        <Row label="Sai thứ tự thời gian" value={m.outOfOrder} warn={m.outOfOrder > 0} />
        {state.engine && <Row label="Mô hình" value={`${state.engine.variant} · ${state.engine.delegate} · ${state.engine.mode === 'worker' ? 'worker' : 'luồng chính'}`} />}
        {s && <Row label="Khung không thấy người" value={s.noPoseFrames} />}
        {s?.expectedFrames != null && <Row label="Số khung dự kiến" value={s.expectedFrames} />}
      </dl>
      {s && (
        <p className={styles.integrity} data-ok={s.integrity.intact}>
          {s.integrity.intact ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
          {s.integrity.intact ? 'Toàn vẹn: không mất, không trùng khung hình.' : `Phát hiện ${lost} khung hình bị mất hoặc dữ liệu bất thường.`}
        </p>
      )}
      {s && !s.integrity.intact && (
        <ul className={styles.problems}>
          {s.integrity.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </details>
  );
}

export function Notices({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className={styles.notices} aria-live="polite">
      {items.map((n) => (
        <li key={n}>
          <AlertTriangle size={14} aria-hidden="true" />
          <span>{n}</span>
        </li>
      ))}
    </ul>
  );
}

interface Step {
  label: string;
  phases: SessionPhase[];
}
const STEPS: Record<'upload' | 'live', Step[]> = {
  upload: [
    { label: 'Tải mô hình nhận diện', phases: ['loading-model'] },
    { label: 'Phân tích khung hình', phases: ['analyzing', 'draining'] },
    { label: 'Tổng hợp điểm', phases: ['scoring'] },
  ],
  live: [
    { label: 'Mở camera', phases: ['loading-model', 'preparing-camera'] },
    { label: 'Thực hiện bài quyền', phases: ['ready', 'recording'] },
    { label: 'Xử lý khung hình còn lại', phases: ['draining'] },
    { label: 'Tổng hợp điểm', phases: ['scoring'] },
  ],
};

/** What is happening during a run: where it is, the provisional score, anything the athlete should know. */
export function RunPanel({ state }: { state: SessionState }) {
  const { phase, mode, metrics: m, estimate } = state;
  const steps = STEPS[mode ?? 'upload'];
  const current = steps.findIndex((s) => s.phases.includes(phase));
  const scoring = phase === 'analyzing' || phase === 'recording';
  const percent = mode === 'upload' && phase === 'analyzing' && state.progress !== null ? Math.round(state.progress * 100) : null;
  return (
    <>
      <section className={styles.section}>
        <h2 aria-live="polite">{PHASE_LABEL[phase]}</h2>
        <p className={styles.note}>{findForm(state.formId) ? `Chấm theo bài ${findForm(state.formId)?.name}` : 'Tập tự do, không chấm theo bài'}</p>
        {percent !== null && (
          <div role="progressbar" aria-label="Tiến độ phân tích" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <p className={styles.big}>
              <strong>{percent}</strong>
              <span>%</span>
            </p>
            {m && <p className={styles.note}>{m.processed} khung hình đã xử lý</p>}
          </div>
        )}
        {mode === 'live' && (phase === 'recording' || phase === 'draining') && m && (
          <p className={styles.note}>
            Độ trễ {Math.round(m.lastLatencyMs)} ms, đang chờ {m.backlog} khung hình
          </p>
        )}
      </section>

      {scoring && (
        <section className={styles.section}>
          <h2>Điểm tạm tính</h2>
          {estimate && !estimate.failure ? (
            <p className={styles.big}>
              <strong>{fmt1(estimate.total)}</strong>
              <span>/ 10</span>
            </p>
          ) : (
            <p className={styles.note}>Cần thêm vài giây dữ liệu…</p>
          )}
          <p className={styles.note}>
            {findForm(state.formId) ? 'Lỗi so với bài quyền chỉ chấm khi đã xem hết bài. ' : ''}
            Điểm cuối được tính lại sau khi xử lý hết khung hình.
          </p>
        </section>
      )}

      <Notices items={state.notices} />

      <ol className={styles.steps}>
        {steps.map((s, i) => (
          <li key={s.label} data-state={i < current ? 'done' : i === current ? 'current' : 'todo'} aria-current={i === current ? 'step' : undefined}>
            <i aria-hidden="true" />
            {s.label}
          </li>
        ))}
      </ol>

      <Diagnostics state={state} />
    </>
  );
}
