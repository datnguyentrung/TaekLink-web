import {
  LOW_CONFIDENCE_LABEL,
  type HeadPredictionPair,
  type HeadSmoothingConfig,
  type ModelHeadMetadata,
  type PredictionResultPayload,
  type SmoothedHeadPrediction,
  type SmoothingConfig,
} from './types';

function round6(v: number): number {
  return Math.round(v * 1_000_000) / 1_000_000;
}

function getHeadConfig(cfg: SmoothingConfig, headName: string): HeadSmoothingConfig {
  return cfg.heads[headName] ?? cfg.default;
}

interface HeadSmootherState {
  emaProbs: Float32Array | null;
  committedClassId: number | null;
  committedLabel: string | null;
  committedIsLowConf: boolean;
  pendingClassId: number | null;
  pendingCount: number;
  lowConfStreak: number;
}

function createHeadState(): HeadSmootherState {
  return {
    emaProbs: null,
    committedClassId: null,
    committedLabel: null,
    committedIsLowConf: false,
    pendingClassId: null,
    pendingCount: 0,
    lowConfStreak: 0,
  };
}

/**
 * 1:1 port of Backend Python `TemporalPredictionSmoother.process_head_probs`.
 * Strictly causal EMA over full probability vector + threshold + bounded stale hold + hysteresis + debounce.
 * Never mutates the raw prediction or converts LOW_CONFIDENCE into NONE.
 */
export function stepHeadSmoother(
  state: HeadSmootherState,
  classes: readonly string[],
  rawProbs: readonly number[],
  cfg: HeadSmoothingConfig,
): SmoothedHeadPrediction {
  const n = rawProbs.length;
  let ema: Float32Array;

  if (cfg.emaEnabled) {
    const alpha = Math.min(1, Math.max(0.01, cfg.emaAlpha));
    if (state.emaProbs === null || state.emaProbs.length !== n) {
      state.emaProbs = Float32Array.from(rawProbs);
    } else {
      const next = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        next[i] = alpha * rawProbs[i] + (1 - alpha) * state.emaProbs[i];
      }
      state.emaProbs = next;
    }
    ema = state.emaProbs;
  } else {
    state.emaProbs = Float32Array.from(rawProbs);
    ema = state.emaProbs;
  }

  let candId = 0;
  let candConf = ema[0] ?? 0;
  for (let i = 1; i < n; i++) {
    if (ema[i] > candConf) {
      candConf = ema[i];
      candId = i;
    }
  }
  const candLabel = classes[candId] ?? String(candId);

  let outId: number | null = candId;
  let outLabel = candLabel;
  let outConf = candConf;
  let isLowConf = false;
  let isStale = false;

  if (cfg.thresholdEnabled && candConf < cfg.lowConfThreshold) {
    state.lowConfStreak += 1;
    state.pendingClassId = null;
    state.pendingCount = 0;

    const maxHold = Math.max(1, Math.floor(cfg.maxLowConfHold));
    if (
      state.committedClassId !== null &&
      !state.committedIsLowConf &&
      state.lowConfStreak < maxHold
    ) {
      outId = state.committedClassId;
      outLabel = state.committedLabel ?? classes[outId] ?? String(outId);
      outConf = ema[outId] ?? 0;
      isLowConf = false;
      isStale = true;
    } else {
      state.committedClassId = null;
      state.committedLabel = LOW_CONFIDENCE_LABEL;
      state.committedIsLowConf = true;
      outId = null;
      outLabel = LOW_CONFIDENCE_LABEL;
      outConf = candConf;
      isLowConf = true;
      isStale = false;
    }
  } else {
    state.lowConfStreak = 0;

    if (state.committedClassId === null || state.committedIsLowConf) {
      state.committedClassId = candId;
      state.committedLabel = candLabel;
      state.committedIsLowConf = false;
      state.pendingClassId = null;
      state.pendingCount = 0;
      outId = candId;
      outLabel = candLabel;
      outConf = candConf;
    } else if (candId === state.committedClassId) {
      state.pendingClassId = null;
      state.pendingCount = 0;
      outId = candId;
      outLabel = candLabel;
      outConf = candConf;
    } else {
      const committedProb = ema[state.committedClassId] ?? 0;
      const passesHysteresis =
        !cfg.hysteresisEnabled || candConf - committedProb >= cfg.hysteresisMargin;
      if (!passesHysteresis) {
        state.pendingClassId = null;
        state.pendingCount = 0;
        outId = state.committedClassId;
        outLabel = state.committedLabel ?? classes[outId] ?? String(outId);
        outConf = committedProb;
      } else {
        const requiredSteps = cfg.debounceEnabled
          ? Math.max(1, Math.floor(cfg.debounceSteps))
          : 1;
        if (state.pendingClassId === candId) {
          state.pendingCount += 1;
        } else {
          state.pendingClassId = candId;
          state.pendingCount = 1;
        }
        if (state.pendingCount >= requiredSteps) {
          state.committedClassId = candId;
          state.committedLabel = candLabel;
          state.committedIsLowConf = false;
          state.pendingClassId = null;
          state.pendingCount = 0;
          outId = candId;
          outLabel = candLabel;
          outConf = candConf;
        } else {
          outId = state.committedClassId;
          outLabel = state.committedLabel ?? classes[outId] ?? String(outId);
          outConf = committedProb;
        }
      }
    }
  }

  return {
    class_id: outId,
    label: outLabel,
    confidence: round6(outConf),
    is_low_confidence: isLowConf,
    is_stale: isStale,
  };
}

/**
 * Recompute smoothed predictions across a stored prediction timeline without re-running inference.
 * Skips warmup items and preserves raw predictions verbatim.
 */
export function recomputeSmoothedTimeline(
  predictions: readonly PredictionResultPayload[],
  headsMeta: Record<string, ModelHeadMetadata>,
  config: SmoothingConfig,
): PredictionResultPayload[] {
  const states: Record<string, HeadSmootherState> = {};
  for (const headName of Object.keys(headsMeta)) {
    states[headName] = createHeadState();
  }

  return predictions.map((pred) => {
    if (pred.status !== 'ok' || !pred.heads) {
      return pred;
    }

    const nextHeads: Record<string, HeadPredictionPair> = {};
    for (const [headName, pair] of Object.entries(pred.heads)) {
      const meta = headsMeta[headName];
      const probs = pair.raw.probs;
      if (!meta || !probs || probs.length === 0) {
        nextHeads[headName] = pair;
        continue;
      }
      if (!states[headName]) {
        states[headName] = createHeadState();
      }
      const smoothed = stepHeadSmoother(
        states[headName],
        meta.classes,
        probs,
        getHeadConfig(config, headName),
      );
      nextHeads[headName] = {
        raw: pair.raw,
        smoothed,
      };
    }

    return {
      ...pred,
      heads: nextHeads,
    };
  });
}

export function recomputeSingleHeadSequence(
  classes: readonly string[],
  rawProbSequence: readonly (readonly number[])[],
  cfg: HeadSmoothingConfig,
): SmoothedHeadPrediction[] {
  const state = createHeadState();
  return rawProbSequence.map((probs) => stepHeadSmoother(state, classes, probs, cfg));
}
