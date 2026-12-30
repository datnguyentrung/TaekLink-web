import { AlertTriangle } from 'lucide-react';
import { formatTimecode } from '../../core/segments';
import {
  estimateSmoothingDelayFrames,
  findPredictionAtTime,
} from '../../inference/timeline-reconciler';
import type {
  ModelRunState,
  PredictionViewMode,
  SmoothingConfig,
} from '../../inference/types';
import styles from '../../styles/photoLab.module.scss';

interface ModelPredictionSidebarProps {
  model: ModelRunState;
  currentTimeSec: number;
  currentFrameIndex: number;
  maxFrameIndex: number;
  viewMode: PredictionViewMode;
  compensateDelay: boolean;
  stride: 4 | 8;
  smoothingConfig: SmoothingConfig;
}

const HEAD_DISPLAY: Record<string, { vi: string; accent: string }> = {
  stance: { vi: 'TẤN · STANCE', accent: 'playheadStateStance' },
  arm: { vi: 'TAY · ARM', accent: 'playheadStateArm' },
  kick: { vi: 'CHÂN · KICK', accent: 'playheadStateKick' },
};

const ORDERED_HEADS = ['stance', 'arm', 'kick'];

function pctText(v: number): string {
  return `${Math.round(v * 100)}%`;
}

export function ModelPredictionSidebar({
  model,
  currentTimeSec,
  currentFrameIndex,
  maxFrameIndex,
  viewMode,
  compensateDelay,
  stride,
  smoothingConfig,
}: ModelPredictionSidebarProps) {
  const headKeys = Object.keys(model.metadata.heads).sort((a, b) => {
    const ia = ORDERED_HEADS.indexOf(a);
    const ib = ORDERED_HEADS.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const targetMs = currentTimeSec * 1000;
  const rawPred = findPredictionAtTime(model.predictions, targetMs, {
    compensateDelay,
    smoothingExtraDelayFrames: 0,
  });

  const isWarmup = rawPred?.status === 'warmup';
  const warmupPct = isWarmup ? Math.round((rawPred.warmup_progress ?? 0) * 100) : 100;

  const progressPct = (() => {
    if (model.wsStatus === 'completed') return 100;
    if (model.progress && model.progress.percent > 0) {
      return Math.min(100, Math.round(model.progress.percent));
    }
    const processed = model.progress?.processed_frames ?? 0;
    const total = Math.max(1, maxFrameIndex + 1);
    return processed > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;
  })();

  return (
    <>
      <div className={styles.editorHeader}>
        <span className={styles.sectionTitle}>Trạng thái tại thanh tiến độ</span>
        <span className={styles.pillInfo}>
          Frame {currentFrameIndex}/{maxFrameIndex} · {formatTimecode(currentTimeSec)}
        </span>
      </div>

      {model.error ? (
        <div className={styles.inferErrorBanner} role="alert" data-testid="model-error-banner">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{model.error}</span>
        </div>
      ) : null}

      {isWarmup ? (
        <div className={styles.inferWarmupBanner} data-testid="model-warmup-banner">
          <span>
            Đang Warm-up cửa sổ trượt (
            {Math.round((rawPred.warmup_progress ?? 0) * model.metadata.window_size)}/
            {model.metadata.window_size} frames) — chưa phát nhãn dự đoán.
          </span>
          <div className={styles.inferProgressTrack}>
            <div className={styles.inferProgressFill} style={{ width: `${warmupPct}%` }} />
          </div>
        </div>
      ) : null}

      <div className={styles.playheadStateBar} role="status" aria-live="polite">
        {headKeys.map((headName) => {
          const info = HEAD_DISPLAY[headName] ?? {
            vi: headName.toUpperCase(),
            accent: 'playheadStateStance',
          };
          const accentClass = styles[info.accent as keyof typeof styles] ?? '';
          const smoothDelay = estimateSmoothingDelayFrames(smoothingConfig, headName, stride);
          const smoothedPred = findPredictionAtTime(model.predictions, targetMs, {
            compensateDelay,
            smoothingExtraDelayFrames: smoothDelay,
          });

          const rawPair = rawPred?.status === 'ok' && rawPred.heads ? rawPred.heads[headName] : null;
          const smoothPair =
            smoothedPred?.status === 'ok' && smoothedPred.heads ? smoothedPred.heads[headName] : null;

          const raw = rawPair?.raw ?? null;
          const smoothed = smoothPair?.smoothed ?? null;
          const primary = viewMode === 'raw' ? raw : smoothed;
          const hasData = Boolean(raw || smoothed);
          const isLowConf = viewMode !== 'raw' && Boolean(smoothed?.is_low_confidence);
          const isStale = viewMode !== 'raw' && Boolean(smoothed?.is_stale);
          const differs = Boolean(raw && smoothed && raw.label !== smoothed.label);

          return (
            <div
              key={headName}
              className={`${styles.playheadStateCard} ${accentClass} ${hasData ? styles.playheadStateCardActive : ''}`}
            >
              <div className={styles.inferCardHeadRow}>
                <span className={styles.playheadStateLabel}>{info.vi}</span>
                {hasData && viewMode === 'compare' && differs ? (
                  <span className={styles.inferDiffBadge}>Khác Raw</span>
                ) : null}
                {isLowConf ? (
                  <span className={styles.inferLowConfBadge}>LOW_CONF</span>
                ) : isStale ? (
                  <span className={styles.inferStaleBadge}>STALE HOLD</span>
                ) : null}
              </div>

              {!hasData ? (
                <span className={styles.playheadStateEmpty}>
                  {isWarmup ? 'WARM-UP' : 'Chưa có dự đoán'}
                </span>
              ) : viewMode === 'compare' && raw && smoothed ? (
                <div className={styles.inferCompareGrid}>
                  <div className={styles.inferCompareCell}>
                    <span className={styles.inferMiniLabel}>RAW</span>
                    <strong className={styles.inferTechLabel}>{raw.label}</strong>
                    <div className={styles.inferConfRow}>
                      <div className={styles.inferConfBar}>
                        <div
                          className={styles.inferConfFillRaw}
                          style={{ width: pctText(raw.confidence) }}
                        />
                      </div>
                      <span className={styles.inferConfVal}>{pctText(raw.confidence)}</span>
                    </div>
                  </div>
                  <div className={styles.inferCompareCell}>
                    <span className={styles.inferMiniLabel}>SMOOTHED</span>
                    <strong className={styles.inferTechLabel}>{smoothed.label}</strong>
                    <div className={styles.inferConfRow}>
                      <div className={styles.inferConfBar}>
                        <div
                          className={
                            isLowConf ? styles.inferConfFillLow : styles.inferConfFillSmooth
                          }
                          style={{ width: pctText(smoothed.confidence) }}
                        />
                      </div>
                      <span className={styles.inferConfVal}>{pctText(smoothed.confidence)}</span>
                    </div>
                  </div>
                </div>
              ) : primary ? (
                <div className={styles.inferSinglePred}>
                  <strong className={styles.playheadStateTech}>{primary.label}</strong>
                  <div className={styles.inferConfRow}>
                    <div className={styles.inferConfBar}>
                      <div
                        className={
                          isLowConf
                            ? styles.inferConfFillLow
                            : viewMode === 'raw'
                              ? styles.inferConfFillRaw
                              : styles.inferConfFillSmooth
                        }
                        style={{ width: pctText(primary.confidence) }}
                      />
                    </div>
                    <span className={styles.inferConfVal}>{pctText(primary.confidence)}</span>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Model Telemetry Strip */}
      <div className={styles.inferTelemetryGrid} data-testid="model-telemetry">
        <div className={styles.inferTelemetryItem}>
          <span className={styles.inferMiniLabel}>WS</span>
          <strong>{model.wsStatus.toUpperCase()}</strong>
        </div>
        <div className={styles.inferTelemetryItem}>
          <span className={styles.inferMiniLabel}>Tiến độ</span>
          <strong>{progressPct}%</strong>
        </div>
        <div className={styles.inferTelemetryItem}>
          <span className={styles.inferMiniLabel}>Infer p95</span>
          <strong>
            {(model.summary?.p95_infer_ms ?? model.progress?.p95_infer_ms ?? 0).toFixed(2)} ms
          </strong>
        </div>
        <div className={styles.inferTelemetryItem}>
          <span className={styles.inferMiniLabel}>E2E TB</span>
          <strong>{model.avgE2eMs.toFixed(1)} ms</strong>
        </div>
        <div className={styles.inferTelemetryItem}>
          <span className={styles.inferMiniLabel}>Throughput</span>
          <strong>
            {(model.summary?.avg_throughput_fps ?? model.progress?.throughput_fps ?? 0).toFixed(1)}{' '}
            FPS
          </strong>
        </div>
        <div className={styles.inferTelemetryItem}>
          <span className={styles.inferMiniLabel}>Missing LM</span>
          <strong>{rawPred ? pctText(rawPred.missing_ratio) : '0%'}</strong>
        </div>
      </div>
    </>
  );
}
