import { clamp01 } from '../../poomsae/core/geometry';
import { generateUniqueToken } from '../core/id-generator';
import type { Side } from '../../poomsae-templates/types';
import {
  isSupportedArmLabel,
  isSupportedKickLabel,
  isSupportedStanceLabel,
} from './template-loader';
import type {
  AgentType,
  ExtractedPoseFrame,
  MotionSegmentationResult,
  MotionSpan,
  ReviewStatus,
  TechniqueEvent,
  TemplateStep,
} from './types';

/**
 * Rule: Events of the SAME agent type (`STANCE`, `ARM`, or `KICK`) must NEVER overlap.
 * Clamps/trims endFrame of earlier events before the next event's startFrame.
 */
export function resolveSameAgentOverlaps(events: readonly TechniqueEvent[]): TechniqueEvent[] {
  const byAgent: Record<AgentType, TechniqueEvent[]> = {
    STANCE: [],
    ARM: [],
    KICK: [],
  };

  for (const ev of events) {
    byAgent[ev.agentType].push({ ...ev });
  }

  const out: TechniqueEvent[] = [];
  for (const agent of ['STANCE', 'ARM', 'KICK'] as const) {
    const list = byAgent[agent].sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame);
    for (let i = 0; i < list.length; i++) {
      const cur = list[i];
      if (i > 0) {
        const prev = list[i - 1];
        if (cur.startFrame <= prev.endFrame) {
          // Prefer trimming previous hold/end cleanly if there is room
          if (prev.startFrame < cur.startFrame) {
            prev.endFrame = cur.startFrame - 1;
            prev.completionFrame = Math.min(prev.completionFrame, prev.endFrame);
            if (prev.retractionEndFrame !== undefined) {
              prev.retractionEndFrame = Math.min(prev.retractionEndFrame, prev.endFrame);
            }
          } else {
            // Same start frame: push current event strictly after previous
            const dur = Math.max(1, cur.endFrame - cur.startFrame);
            const compOff = Math.max(0, cur.completionFrame - cur.startFrame);
            cur.startFrame = prev.endFrame + 1;
            cur.endFrame = cur.startFrame + dur;
            cur.completionFrame = Math.min(cur.endFrame, cur.startFrame + compOff);
            if (cur.retractionEndFrame !== undefined) {
              cur.retractionEndFrame = Math.max(cur.endFrame, cur.retractionEndFrame);
            }
          }
        }
      }
      out.push(cur);
    }
  }

  return out.sort((a, b) => {
    if (a.startFrame !== b.startFrame) return a.startFrame - b.startFrame;
    return a.agentType.localeCompare(b.agentType);
  });
}

/**
 * Returns valid `[minStart, maxEnd]` frame bounds for an event so it cannot overlap
 * adjacent events of the same `agentType`.
 */
export function getSameAgentBounds(
  events: readonly TechniqueEvent[],
  targetEvent: TechniqueEvent,
  maxFrameIndex: number,
): { minFrame: number; maxFrame: number } {
  const sameAgent = events
    .filter((e) => e.agentType === targetEvent.agentType && e.eventId !== targetEvent.eventId && e.reviewStatus !== 'REJECTED')
    .sort((a, b) => a.startFrame - b.startFrame);

  let minFrame = 0;
  let maxFrame = maxFrameIndex;

  for (const other of sameAgent) {
    if (other.endFrame < targetEvent.startFrame || other.startFrame < targetEvent.startFrame) {
      minFrame = Math.max(minFrame, other.endFrame + 1);
    } else if (other.startFrame > targetEvent.startFrame) {
      maxFrame = Math.min(maxFrame, other.startFrame - 1);
      break;
    }
  }

  return {
    minFrame: Math.max(0, Math.min(maxFrameIndex, minFrame)),
    maxFrame: Math.max(minFrame, Math.min(maxFrameIndex, maxFrame)),
  };
}

export function generateTechniqueEventId(agentType: AgentType): string {
  const prefix = agentType === 'STANCE' ? 'ST' : agentType === 'ARM' ? 'AR' : 'KK';
  return `${prefix}${generateUniqueToken()}`;
}

function isSupportedLabel(agentType: AgentType, label: string | null): boolean {
  if (!label) return false;
  if (agentType === 'STANCE') return isSupportedStanceLabel(label);
  if (agentType === 'ARM') return isSupportedArmLabel(label);
  return isSupportedKickLabel(label);
}

/**
 * A single detected physical beat/rhythm in the video, built STRICTLY from
 * Upper / Lower / Root motion segmentation (NO Poomsae scoring engine predictions).
 */
interface MotionBeat {
  startFrame: number;
  completionFrame: number;
  endFrame: number;
  upperSpan: MotionSpan | null;
  lowerSpan: MotionSpan | null;
  rootSpan: MotionSpan | null;
  observedArmSide: Side | null;
  observedLegSide: Side | null;
  /** High lower-body energy with clear peak indicates a kick-like beat (timing alignment cue only). */
  kickLike: boolean;
  confidence: number;
  occludedRatio: number;
}

/**
 * Merges independent Upper/Lower/Root motion spans into chronological beats.
 * Two spans occurring simultaneously (e.g. stepping into AP_SEOGI while executing ARAE_MAKKI)
 * form ONE beat while preserving each body group's own start/completion/end frames.
 */
function buildMotionBeats(
  frames: readonly ExtractedPoseFrame[],
  segmentation: MotionSegmentationResult,
): MotionBeat[] {
  const allSpans: MotionSpan[] = [
    ...segmentation.upperSpans,
    ...segmentation.lowerSpans,
    ...segmentation.rootSpans,
  ].sort((a, b) => a.startFrame - b.startFrame);

  if (allSpans.length === 0) return [];

  const MERGE_GAP_MS = 220;
  const msAt = (idx: number) => frames[Math.max(0, Math.min(frames.length - 1, idx))]?.timestampMs ?? 0;

  const rawGroups: {
    startFrame: number;
    endFrame: number;
    upperSpan: MotionSpan | null;
    lowerSpan: MotionSpan | null;
    rootSpan: MotionSpan | null;
  }[] = [];

  for (const sp of allSpans) {
    const prev = rawGroups[rawGroups.length - 1];
    const shouldMerge =
      prev &&
      (sp.startFrame <= prev.endFrame || msAt(sp.startFrame) - msAt(prev.endFrame) <= MERGE_GAP_MS) &&
      // Do NOT merge two separate upper-body strikes into one beat!
      !(sp.group === 'upper' && prev.upperSpan !== null);

    if (shouldMerge && prev) {
      prev.startFrame = Math.min(prev.startFrame, sp.startFrame);
      prev.endFrame = Math.max(prev.endFrame, sp.endFrame);
      if (sp.group === 'upper') prev.upperSpan = sp;
      else if (sp.group === 'lower' && (!prev.lowerSpan || sp.peakEnergy > prev.lowerSpan.peakEnergy)) {
        prev.lowerSpan = sp;
      } else if (sp.group === 'root' && (!prev.rootSpan || sp.peakEnergy > prev.rootSpan.peakEnergy)) {
        prev.rootSpan = sp;
      }
    } else {
      rawGroups.push({
        startFrame: sp.startFrame,
        endFrame: sp.endFrame,
        upperSpan: sp.group === 'upper' ? sp : null,
        lowerSpan: sp.group === 'lower' ? sp : null,
        rootSpan: sp.group === 'root' ? sp : null,
      });
    }
  }

  return rawGroups.map((g) => {
    const completionFrame =
      g.upperSpan?.completionFrame ?? g.lowerSpan?.completionFrame ?? g.rootSpan?.completionFrame ?? g.endFrame;
    const occFrames = segmentation.metrics.slice(g.startFrame, g.endFrame + 1);
    const occludedRatio =
      occFrames.length > 0
        ? occFrames.filter((m) => m.occludedUpper || m.occludedLower).length / occFrames.length
        : 0;

    const confParts = [g.upperSpan?.confidence, g.lowerSpan?.confidence, g.rootSpan?.confidence].filter(
      (v): v is number => v !== undefined,
    );
    const confidence =
      confParts.length > 0 ? clamp01(confParts.reduce((a, b) => a + b, 0) / confParts.length) : 0.5;

    // Pure motion-energy cue (no scoring engine): strong lower-body peak relative to threshold
    const kickLike = Boolean(
      g.lowerSpan &&
        g.lowerSpan.peakEnergy >= segmentation.thresholds.lowerHigh * 1.45 &&
        (!g.upperSpan || g.lowerSpan.peakEnergy >= g.upperSpan.peakEnergy * 0.85),
    );

    return {
      startFrame: g.startFrame,
      completionFrame,
      endFrame: g.endFrame,
      upperSpan: g.upperSpan,
      lowerSpan: g.lowerSpan,
      rootSpan: g.rootSpan,
      observedArmSide: g.upperSpan && g.upperSpan.side !== 'NONE' ? g.upperSpan.side : null,
      observedLegSide: g.lowerSpan && g.lowerSpan.side !== 'NONE' ? g.lowerSpan.side : null,
      kickLike,
      confidence,
      occludedRatio,
    };
  });
}

/**
 * Emits standard events directly from a `TemplateStep` in `data/poomsae_templates.csv`,
 * anchored to the exact timing of the aligned `MotionBeat` (and `nextBeatStart - 1` for stance hold).
 * - Zero Poomsae scoring engine calls.
 * - Zero guessed/predicted labels overriding the template.
 */
function materializeStepEvents(
  step: TemplateStep,
  beat: MotionBeat,
  stanceHoldEndFrame: number,
): TechniqueEvent[] {
  const events: TechniqueEvent[] = [];

  const pushEvent = (params: {
    agentType: AgentType;
    label: string;
    side: string;
    startFrame: number;
    completionFrame: number;
    endFrame: number;
    retractionEndFrame?: number;
    observedSide: Side | null;
    supported: boolean;
  }) => {
    const {
      agentType,
      label,
      side,
      startFrame,
      completionFrame,
      endFrame,
      retractionEndFrame,
      observedSide,
      supported,
    } = params;

    const sideMismatch = Boolean(
      side && side !== 'NONE' && observedSide && observedSide !== 'BOTH' && observedSide !== side,
    );
    let reviewStatus: ReviewStatus = 'AUTO_PROPOSED';
    let mismatchType: TechniqueEvent['mismatchType'] = 'NONE';
    let note: string | undefined;

    if (!supported || !isSupportedLabel(agentType, label)) {
      reviewStatus = 'UNSUPPORTED_LABEL';
      mismatchType = 'UNSUPPORTED_LABEL';
      note = `Nhãn "${label}" từ template chưa có trong enum hỗ trợ (giữ nguyên, không tự đổi nhãn).`;
    } else if (beat.occludedRatio > 0.35) {
      reviewStatus = 'NEEDS_REVIEW';
      mismatchType = 'OCCLUDED';
      note = `Template bước ${step.stepIndex}: landmark bị che khuất (${Math.round(beat.occludedRatio * 100)}%).`;
    } else if (sideMismatch) {
      reviewStatus = 'NEEDS_REVIEW';
      mismatchType = 'WRONG_SIDE';
      note = `Gắn theo template bước ${step.stepIndex} (${side}), nhưng chuyển động quan sát nghi bên ${observedSide}.`;
    } else if (beat.confidence < 0.45) {
      reviewStatus = 'NEEDS_REVIEW';
      mismatchType = 'LOW_CONFIDENCE';
      note = `Tín hiệu chuyển động yếu tại bước ${step.stepIndex}, cần kiểm duyệt mốc frame.`;
    }

    events.push({
      eventId: generateTechniqueEventId(agentType),
      agentType,
      label,
      side: (side || 'NONE') as Side,
      startFrame,
      completionFrame: Math.max(startFrame, Math.min(endFrame, completionFrame)),
      endFrame: Math.max(startFrame, endFrame),
      ...(retractionEndFrame !== undefined ? { retractionEndFrame } : {}),
      confidence: beat.confidence,
      matchedTemplateStep: step.stepIndex,
      reviewStatus,
      expectedLabel: label,
      expectedSide: side,
      expectedDirection: step.direction,
      mismatchType,
      ...(note ? { note } : {}),
    });
  };

  if (step.stanceLabel && step.stanceLabel !== 'NONE') {
    const startFrame = beat.lowerSpan?.startFrame ?? beat.rootSpan?.startFrame ?? beat.startFrame;
    const completionFrame = beat.lowerSpan?.completionFrame ?? beat.rootSpan?.completionFrame ?? beat.completionFrame;
    const endFrame = Math.max(completionFrame, stanceHoldEndFrame);
    pushEvent({
      agentType: 'STANCE',
      label: step.stanceLabel,
      side: step.stanceSide,
      startFrame,
      completionFrame,
      endFrame,
      observedSide: beat.observedLegSide,
      supported: step.stanceSupported,
    });
  }

  if (step.armLabel && step.armLabel !== 'NONE') {
    const startFrame = beat.upperSpan?.startFrame ?? beat.startFrame;
    const completionFrame = beat.upperSpan?.completionFrame ?? beat.completionFrame;
    const endFrame = beat.upperSpan?.endFrame ?? beat.endFrame;
    pushEvent({
      agentType: 'ARM',
      label: step.armLabel,
      side: step.armSide,
      startFrame,
      completionFrame,
      endFrame,
      observedSide: beat.observedArmSide,
      supported: step.armSupported,
    });
  }

  if (step.kickLabel && step.kickLabel !== 'NONE') {
    const startFrame = beat.lowerSpan?.startFrame ?? beat.startFrame;
    // Peak of lower-body span = apex/completion; endFrame = foot settled after retraction
    const completionFrame = beat.lowerSpan?.peakFrame ?? beat.completionFrame;
    const endFrame = beat.lowerSpan?.endFrame ?? beat.endFrame;
    pushEvent({
      agentType: 'KICK',
      label: step.kickLabel,
      side: step.kickSide,
      startFrame,
      completionFrame,
      endFrame,
      retractionEndFrame: endFrame,
      observedSide: beat.observedLegSide,
      supported: step.kickSupported,
    });
  }

  return events;
}

/**
 * Pure Beat-to-Template Sequence Aligner.
 * - Strictly NO Poomsae scoring engine calls or heuristic label guessing.
 * - Labels and sides come 100% from `data/poomsae_templates.csv`.
 * - Start / Completion / End / Retraction timings come 100% from real Upper / Lower / Root motion segmentation.
 */
export function autoLabelVideo(params: {
  frames: readonly ExtractedPoseFrame[];
  segmentation: MotionSegmentationResult;
  templateSteps: readonly TemplateStep[];
}): TechniqueEvent[] {
  const { frames, segmentation, templateSteps } = params;
  if (frames.length === 0) return [];

  const beats = buildMotionBeats(frames, segmentation);
  if (beats.length === 0) return [];

  if (templateSteps.length === 0) {
    return beats.map((b) => ({
      eventId: generateTechniqueEventId(b.kickLike ? 'KICK' : b.upperSpan ? 'ARM' : 'STANCE'),
      agentType: b.kickLike ? 'KICK' : b.upperSpan ? 'ARM' : 'STANCE',
      label: null,
      side: b.observedArmSide ?? b.observedLegSide ?? 'NONE',
      startFrame: b.startFrame,
      completionFrame: b.completionFrame,
      endFrame: b.endFrame,
      confidence: b.confidence,
      matchedTemplateStep: null,
      reviewStatus: 'NEEDS_REVIEW',
      mismatchType: 'LOW_CONFIDENCE',
      note: 'Chưa chọn bài quyền chuẩn — cần gán nhãn thủ công.',
    }));
  }

  const orderedSteps = [...templateSteps].sort((a, b) => a.stepIndex - b.stepIndex);
  const events: TechniqueEvent[] = [];
  const m = beats.length;
  const n = orderedSteps.length;

  let assignments: { beatIdx: number; stepIdx: number | null }[];

  if (m === n) {
    assignments = beats.map((_, i) => ({ beatIdx: i, stepIdx: i }));
  } else {
    // Monotonic DP aligning detected motion beats to template steps 1..N.
    const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(-Infinity));
    const bt = Array.from({ length: m + 1 }, () => new Array<'match' | 'skip' | 'insert'>(n + 1).fill('insert'));

    dp[0][0] = 0;
    for (let i = 1; i <= m; i++) {
      dp[i][0] = dp[i - 1][0] - 0.6;
      bt[i][0] = 'insert';
    }
    for (let j = 1; j <= n; j++) {
      dp[0][j] = dp[0][j - 1] - 0.6;
      bt[0][j] = 'skip';
    }

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const beat = beats[i - 1];
        const step = orderedSteps[j - 1];
        let compat = 1.0;

        const expectsKick = step.kickLabel !== 'NONE';
        const expectsArm = step.armLabel !== 'NONE';
        const expectsStance = step.stanceLabel !== 'NONE';

        if (expectsKick && beat.kickLike) compat += 1.0;
        else if (expectsKick && !beat.kickLike) compat -= 0.4;
        else if (!expectsKick && beat.kickLike) compat -= 0.35;

        if (expectsArm && beat.upperSpan) compat += 0.5;
        if (expectsStance && (beat.lowerSpan || beat.rootSpan)) compat += 0.4;

        // Chronological order preference
        const posDiff = Math.abs(i / m - j / n);
        compat -= posDiff * 0.7;

        const sMatch = dp[i - 1][j - 1] + compat;
        const sInsert = dp[i - 1][j] - 0.65;
        const sSkip = dp[i][j - 1] - 0.65;

        if (sMatch >= sInsert && sMatch >= sSkip) {
          dp[i][j] = sMatch;
          bt[i][j] = 'match';
        } else if (sInsert >= sSkip) {
          dp[i][j] = sInsert;
          bt[i][j] = 'insert';
        } else {
          dp[i][j] = sSkip;
          bt[i][j] = 'skip';
        }
      }
    }

    assignments = [];
    let i = m;
    let j = n;
    while (i > 0 || j > 0) {
      const move = bt[i][j];
      if (i > 0 && j > 0 && move === 'match') {
        assignments.push({ beatIdx: i - 1, stepIdx: j - 1 });
        i--;
        j--;
      } else if (i > 0 && (j === 0 || move === 'insert')) {
        assignments.push({ beatIdx: i - 1, stepIdx: null });
        i--;
      } else {
        j--;
      }
    }
    assignments.reverse();
  }

  for (let idx = 0; idx < assignments.length; idx++) {
    const { beatIdx, stepIdx } = assignments[idx];
    const beat = beats[beatIdx];
    const nextBeatStart = idx + 1 < assignments.length ? beats[assignments[idx + 1].beatIdx].startFrame : frames.length - 1;
    const stanceHoldEnd = Math.max(beat.endFrame, nextBeatStart - 1);

    if (stepIdx === null) {
      events.push({
        eventId: generateTechniqueEventId(beat.kickLike ? 'KICK' : beat.upperSpan ? 'ARM' : 'STANCE'),
        agentType: beat.kickLike ? 'KICK' : beat.upperSpan ? 'ARM' : 'STANCE',
        label: null,
        side: beat.observedArmSide ?? beat.observedLegSide ?? 'NONE',
        startFrame: beat.startFrame,
        completionFrame: beat.completionFrame,
        endFrame: beat.endFrame,
        confidence: clamp01(beat.confidence * 0.6),
        matchedTemplateStep: null,
        reviewStatus: 'NEEDS_REVIEW',
        expectedLabel: null,
        expectedSide: null,
        mismatchType: 'EXTRA_EVENT',
        note: 'Phát hiện thêm 1 nhịp chuyển động không khớp số bước template.',
      });
      continue;
    }

    const step = orderedSteps[stepIdx];
    events.push(...materializeStepEvents(step, beat, stanceHoldEnd));
  }

  return resolveSameAgentOverlaps(events);
}
