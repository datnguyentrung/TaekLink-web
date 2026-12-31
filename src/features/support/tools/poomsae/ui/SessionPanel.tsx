import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, Play } from 'lucide-react';
import type { SessionPhase, SessionState } from '../pipeline/session';
import type { ScoreReport } from '../core/scoring';
import { stanceName } from '../core/names';
import { FAULTS, FAULT_BY_ID, IMPLEMENTED_FAULT_IDS } from '../core/rules';
import { PHASE_LABEL, fmt1, mmss } from './format';
import { findForm } from '../core/forms';
import { findTemplate } from '../core/model/template';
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

const fmtM = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v.toFixed(3)} m`);
const fmtPct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${Math.round(v * 100)}%`);
const STATUS_COLOR = { PASS: '#22c55e', FAIL: '#f59e0b', UNOBSERVABLE: '#94a3b8', NOT_APPLICABLE: '#64748b' } as const;

/**
 * Collapsible stance measurement engine diagnostics (closed by default so scoring UI stays clean).
 * Supports clip-level Foot Unit / Ground Plane / Coverage metrics and per-stance inspection synced
 * with replay playback time.
 */
export function MeasurementDiagnostics({
  report,
  time = -1,
  seek,
}: {
  report: ScoreReport;
  time?: number;
  seek?: (t: number) => void;
}) {
  const [manualIdx, setManualIdx] = useState<number | null>(null);
  const detail = report.detail;
  const foot = detail?.footUnitInfo;
  const gp = detail?.groundPlane;
  const holds = detail?.holds ?? [];
  if (!detail || (!foot && !gp && !holds.length)) return null;

  const activeHoldIdx = holds.findIndex((h) => time >= h.t0 && time <= h.t1);
  const rawIdx = manualIdx !== null ? manualIdx : activeHoldIdx >= 0 ? activeHoldIdx : 0;
  const selectedIdx = Math.min(Math.max(0, rawIdx), Math.max(0, holds.length - 1));
  const hold = holds[selectedIdx];
  const dbg = hold?.stance.debug;
  const criteria = hold?.stance.criteria ?? [];
  const cov = report.measurementCoverage;

  return (
    <details className={styles.diag}>
      <summary>
        <ChevronRight size={14} aria-hidden="true" /> Chẩn đoán đo lường thế tấn
      </summary>
      {cov !== undefined && cov < 0.5 && (
        <p className={styles.integrity} data-ok={false}>
          <AlertTriangle size={14} aria-hidden="true" />
          Độ phủ đo lường thấp ({fmtPct(cov)}): một số tiêu chí không thể quan sát chắc chắn.
        </p>
      )}
      <dl>
        {foot && (
          <>
            <Row label="Raw Foot Length" value={fmtM(foot.rawFootLength)} />
            <Row label="Calibrated Foot Unit" value={fmtM(foot.calibratedFootUnit)} />
            <Row label="Estimated Foot Unit" value={fmtM(foot.estimatedFootUnit)} />
            <Row label="Foot Unit Source" value={foot.source} />
            <Row label="Foot Unit Confidence" value={fmtPct(foot.confidence)} warn={foot.confidence < 0.55} />
            <Row label="Valid Sample Count" value={foot.validSampleCount} />
            {foot.fallbackReason && <Row label="Fallback Reason" value={foot.fallbackReason} warn />}
          </>
        )}
        {gp && (
          <>
            <Row label="Ground Plane Source" value={gp.source} />
            <Row label="Ground Plane Confidence" value={fmtPct(gp.confidence)} warn={gp.confidence < 0.55} />
            <Row label="Ground Pitch / Roll" value={`${gp.pitchDeg}° / ${gp.rollDeg}°`} />
          </>
        )}
        {cov !== undefined && (
          <Row label="Measurement Coverage" value={fmtPct(cov)} warn={cov < 0.5} />
        )}
        <Row label="Implementation Coverage" value={`${IMPLEMENTED_FAULT_IDS.size} / ${FAULTS.length} (${Math.round((IMPLEMENTED_FAULT_IDS.size / FAULTS.length) * 100)}%)`} />
      </dl>

      {hold && dbg && (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              margin: '10px 0 6px',
              fontSize: 12,
              fontWeight: 600,
              color: 'inherit',
            }}
          >
            <select
              aria-label="Chọn thế tấn để xem chẩn đoán"
              value={selectedIdx}
              onChange={(e) => setManualIdx(Number(e.target.value))}
              style={{
                flex: '1 1 auto',
                minWidth: 0,
                padding: '2px 6px',
                fontSize: 12,
                borderRadius: 6,
                border: '1px solid rgba(148,163,184,0.35)',
                background: 'rgba(15,23,42,0.75)',
                color: '#f8fafc',
              }}
            >
              {holds.map((h, i) => (
                <option key={`${h.t0}-${i}`} value={i}>
                  #{i + 1} {stanceName(h.stance)} · {mmss(h.tJudge ?? h.t0)}
                </option>
              ))}
            </select>
            {manualIdx !== null && activeHoldIdx >= 0 && (
              <button
                type="button"
                onClick={() => setManualIdx(null)}
                style={{
                  padding: '2px 6px',
                  fontSize: 11,
                  borderRadius: 6,
                  border: '1px solid rgba(148,163,184,0.35)',
                  background: 'transparent',
                  color: 'inherit',
                  cursor: 'pointer',
                }}
              >
                Theo video
              </button>
            )}
            {seek && (
              <button
                type="button"
                onClick={() => seek(hold.tJudge ?? hold.t0)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '2px 8px',
                  fontSize: 11,
                  borderRadius: 6,
                  border: '1px solid currentColor',
                  background: 'transparent',
                  color: 'inherit',
                  cursor: 'pointer',
                }}
              >
                <Play size={10} aria-hidden="true" /> Xem khung
              </button>
            )}
          </div>
          <dl>
            <Row label="Raw 2D Ankle Distance" value={fmtM(dbg.raw2DAnkleDistance)} />
            <Row label="Raw 3D Ankle Distance" value={fmtM(dbg.raw3DAnkleDistance)} />
            <Row label="Projected Stance Length" value={fmtM(dbg.projectedStanceLength)} />
            <Row label="Projected Stance Width" value={fmtM(dbg.projectedStanceWidth)} />
            <Row label="Vertical Difference" value={fmtM(dbg.verticalDifference)} />
            <Row label="Camera View Angle" value={`${dbg.cameraViewAngle}°`} />
            <Row label="Length Confidence" value={fmtPct(dbg.lengthConfidence)} warn={dbg.lengthConfidence < 0.5} />
            <Row label="Width Confidence" value={fmtPct(dbg.widthConfidence)} warn={dbg.widthConfidence < 0.5} />
            <Row label="Measurement Confidence" value={fmtPct(dbg.measurementConfidence)} warn={dbg.measurementConfidence < 0.5} />
            <Row label="2D/3D Fusion Weight" value={fmtPct(dbg.fusionWeight2D)} />
            <Row label="2D/3D Disagreement" value={fmtM(dbg.disagreement2D3D)} warn={(dbg.disagreement2D3D ?? 0) > 0.25} />
            <Row label="Measurement Source" value={dbg.measurementSource} warn={dbg.measurementSource === 'low_confidence'} />
            <Row label="Final Normalized (L)" value={`${dbg.finalNormalizedValue.lengthL}L / ${dbg.finalNormalizedValue.widthL}L`} />
          </dl>
          {criteria.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }}>
              {criteria.map((c) => {
                const spec = FAULT_BY_ID.get(c.key);
                const label = spec ? `${spec.label} (${spec.group} · −${(spec.level / 10).toFixed(1)})` : c.key;
                const sideStr = c.side ? `chân ${c.side === 'L' ? 'trái' : 'phải'}` : '';
                const valStr =
                  c.value !== undefined
                    ? `${c.key === 'd01_07' && c.value > 0 ? '+' : ''}${c.value}${c.unit === 'foot' ? 'L' : c.unit === 'deg' ? '°' : c.unit === 'pct' ? '%' : c.unit === 'cm' ? ' cm' : ''}`
                    : '';
                const rawStr = c.rawM !== undefined ? `${c.rawM > 0 ? '+' : ''}${Math.round(c.rawM * 1000) / 10} cm` : '';
                const idealStr = c.ideal ? `chuẩn ${c.ideal[0]}–${c.ideal[1]}` : '';
                const confStr = c.confidence !== undefined ? `${Math.round(c.confidence * 100)}%` : '';
                const meta = [sideStr, valStr, rawStr, idealStr, confStr, c.reason].filter(Boolean).join(' · ');
                return (
                  <div
                    key={c.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      fontSize: 11,
                      padding: '4px 6px',
                      borderRadius: 4,
                      border: '1px solid rgba(148,163,184,0.22)',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: '1 1 auto' }}>
                      <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.key} · {label}
                      </div>
                      {meta && <div style={{ color: '#94a3b8', fontSize: 10 }}>{meta}</div>}
                    </div>
                    <span
                      style={{
                        flexShrink: 0,
                        fontSize: 10,
                        padding: '1px 5px',
                        borderRadius: 4,
                        border: `1px solid ${STATUS_COLOR[c.status]}`,
                        color: STATUS_COLOR[c.status],
                        fontWeight: 700,
                      }}
                    >
                      {c.status}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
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
    { label: 'Nhận diện động tác', phases: ['recognizing'] },
    { label: 'Tổng hợp điểm', phases: ['scoring'] },
  ],
  live: [
    { label: 'Mở camera', phases: ['loading-model', 'preparing-camera'] },
    { label: 'Thực hiện bài quyền', phases: ['ready', 'recording'] },
    { label: 'Xử lý khung hình còn lại', phases: ['draining'] },
    { label: 'Nhận diện động tác', phases: ['recognizing'] },
    { label: 'Tổng hợp điểm', phases: ['scoring'] },
  ],
};

const STEPS_LIVE_RECORD_FIRST: Step[] = [
  { label: 'Mở camera', phases: ['preparing-camera'] },
  { label: 'Ghi hình bài quyền', phases: ['ready', 'recording'] },
  { label: 'Tải mô hình & phân tích khung hình', phases: ['loading-model', 'analyzing', 'draining'] },
  { label: 'Nhận diện động tác', phases: ['recognizing'] },
  { label: 'Tổng hợp điểm', phases: ['scoring'] },
];

/** What is happening during a run: where it is, the provisional score, anything the athlete should know. */
export function RunPanel({ state }: { state: SessionState }) {
  const { phase, mode, metrics: m, estimate } = state;
  const isRecordFirst = mode === 'live' && state.liveStrategy === 'record-first-offline';
  // the action model only runs for a form it has a template of
  const steps = (isRecordFirst ? STEPS_LIVE_RECORD_FIRST : STEPS[mode ?? 'upload']).filter((s) => findTemplate(state.formId) || !s.phases.includes('recognizing'));
  const current = steps.findIndex((s) => s.phases.includes(phase));
  const scoring = (phase === 'analyzing' && mode === 'upload') || (phase === 'recording' && !isRecordFirst);
  const showProgressHud = phase === 'analyzing' || phase === 'draining' || (phase === 'recognizing' && !state.modelError);
  const percent = showProgressHud && state.progress !== null ? Math.round(Math.max(0, Math.min(1, state.progress)) * 100) : null;
  const etaText = formatEta(state.etaSeconds);
  return (
    <>
      <section className={styles.section}>
        <h2 aria-live="polite">
          {isRecordFirst && phase === 'recording' ? 'Đang ghi hình' : PHASE_LABEL[phase]}
        </h2>
        <p className={styles.note}>{findForm(state.formId) ? `Chấm theo bài ${findForm(state.formId)?.name}` : 'Tập tự do, không chấm theo bài'}</p>
        {state.modelError && (
          <p className={styles.note} role="alert">
            Không nhận diện được động tác: {state.modelError} Video đã phân tích vẫn được giữ, bạn có thể thử lại.
          </p>
        )}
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
