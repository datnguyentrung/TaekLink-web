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

function formatEta(sec: number | null): string | null {
  if (sec === null || !Number.isFinite(sec)) return null;
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `~${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `~${m}m ${String(rem).padStart(2, '0')}s`;
}

const CONFIDENCE_LABEL = {
  high: 'Cao',
  medium: 'Trung bình',
  low: 'Thấp',
} as const;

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
        {state.storageBackend && <Row label="Lưu trữ tạm" value={state.storageBackend.toUpperCase()} />}
        {s && <Row label="Khung không thấy người" value={s.noPoseFrames} />}
        {s?.expectedFrames != null && <Row label="Số khung dự kiến" value={s.expectedFrames} />}
        {s?.integrity.confidenceTier && <Row label="Độ tin cậy" value={CONFIDENCE_LABEL[s.integrity.confidenceTier]} warn={s.integrity.confidenceTier === 'low'} />}
        {s?.integrity.gaps && s.integrity.gaps.length > 0 && (
          <Row label="Khoảng trống (>0.25s)" value={s.integrity.gaps.length} warn />
        )}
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

const STEPS_LIVE_RECORD_FIRST: Step[] = [
  { label: 'Mở camera', phases: ['preparing-camera'] },
  { label: 'Ghi hình bài quyền', phases: ['ready', 'recording'] },
  { label: 'Tải mô hình & phân tích khung hình', phases: ['loading-model', 'analyzing', 'draining'] },
  { label: 'Tổng hợp điểm', phases: ['scoring'] },
];

/** What is happening during a run: where it is, the provisional score, anything the athlete should know. */
export function RunPanel({ state }: { state: SessionState }) {
  const { phase, mode, metrics: m, estimate } = state;
  const isRecordFirst = mode === 'live' && state.liveStrategy === 'record-first-offline';
  const steps = isRecordFirst ? STEPS_LIVE_RECORD_FIRST : STEPS[mode ?? 'upload'];
  const current = steps.findIndex((s) => s.phases.includes(phase));
  const scoring = (phase === 'analyzing' && mode === 'upload') || (phase === 'recording' && !isRecordFirst);
  const showProgressHud = phase === 'analyzing' || phase === 'draining';
  const percent = showProgressHud && state.progress !== null ? Math.round(Math.max(0, Math.min(1, state.progress)) * 100) : null;
  const etaText = formatEta(state.etaSeconds);
  return (
    <>
      <section className={styles.section}>
        <h2 aria-live="polite">
          {isRecordFirst && phase === 'recording' ? 'Đang ghi hình' : PHASE_LABEL[phase]}
        </h2>
        <p className={styles.note}>{findForm(state.formId) ? `Chấm theo bài ${findForm(state.formId)?.name}` : 'Tập tự do, không chấm theo bài'}</p>
        {isRecordFirst && phase === 'recording' && (
          <div className={styles.recordCard} role="status" aria-live="polite">
            <span className={styles.recordBadge}>
              <i aria-hidden="true" />
              Đang ghi hình (ưu tiên bảo toàn toàn bộ khung hình)
            </span>
            <p className={styles.note}>
              Hệ thống ưu tiên ghi trọn vẹn từng khung hình vào bộ nhớ{state.storageBackend ? ` (${state.storageBackend.toUpperCase()})` : ''} và sẽ phân tích đầy đủ ngay sau khi bạn dừng ghi.
            </p>
          </div>
        )}
        {showProgressHud && (
          <div
            className={styles.progressHud}
            role="progressbar"
            aria-label="Tiến độ phân tích"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent ?? 0}
          >
            {percent !== null && (
              <p className={styles.big}>
                <strong>{percent}</strong>
                <span>%</span>
              </p>
            )}
            <div className={styles.progressTrack} aria-hidden="true">
              <span style={{ transform: `scaleX(${Math.max(0, Math.min(1, state.progress ?? 0))})` }} />
            </div>
            <div className={styles.progressMeta}>
              <span>
                {state.totalFrames !== null
                  ? `${state.processedFrames} / ${state.totalFrames} khung hình`
                  : `${state.processedFrames} khung hình đã xử lý`}
              </span>
              {state.remainingFrames !== null && <span>Còn {state.remainingFrames} khung</span>}
              {etaText && <span>ETA {etaText}</span>}
            </div>
          </div>
        )}
        {mode === 'live' && !isRecordFirst && (phase === 'recording' || phase === 'draining') && m && (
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
