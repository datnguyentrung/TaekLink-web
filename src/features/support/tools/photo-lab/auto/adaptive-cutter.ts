import { generateSequenceId } from '../core/id-generator';
import {
  DEFAULT_ADAPTIVE_CUT_CONFIG,
  type AdaptiveCutConfig,
  type AdaptiveSegment,
  type CombinationGroup,
  type ExtractedPoseFrame,
  type TechniqueEvent,
} from './types';

const KICK_PUNCH_PAIR_MAX_GAP_MS = 1_200;
const STANCE_ARM_PAIR_MAX_GAP_MS = 600;

function msAt(frames: readonly ExtractedPoseFrame[], frameIndex: number): number {
  if (frames.length === 0) return 0;
  const clamped = Math.max(0, Math.min(frames.length - 1, frameIndex));
  return frames[clamped].timestampMs;
}

/**
 * Returns the latest frame that belongs to an event's active execution or retraction.
 * Kicks must NEVER be cut during foot retraction.
 */
function activeEndFrame(ev: TechniqueEvent): number {
  if (ev.agentType === 'KICK') {
    return Math.max(ev.endFrame, ev.retractionEndFrame ?? ev.endFrame);
  }
  return ev.endFrame;
}

/**
 * Groups related TechniqueEvents into logical combinations:
 * - Paired stance + arm events that overlap or sit within a tight tempo window.
 * - Kick + immediate follow-up punch/block on the same beat (must NOT be split across samples).
 */
export function buildCombinationGroups(
  events: readonly TechniqueEvent[],
  frames: readonly ExtractedPoseFrame[],
): CombinationGroup[] {
  const activeEvents = events
    .filter((e) => e.reviewStatus !== 'REJECTED')
    .slice()
    .sort((a, b) => a.startFrame - b.startFrame);

  if (activeEvents.length === 0) return [];

  const groups: {
    startFrame: number;
    endFrame: number;
    eventIds: string[];
    templateSteps: Set<number>;
    hasKick: boolean;
    lastKickEndMs: number | null;
  }[] = [];

  for (const ev of activeEvents) {
    const evStart = ev.startFrame;
    const evEnd = activeEndFrame(ev);
    const evStartMs = msAt(frames, evStart);
    const evEndMs = msAt(frames, evEnd);

    const prev = groups[groups.length - 1];
    let shouldMerge = false;

    if (prev) {
      const prevEndMs = msAt(frames, prev.endFrame);
      const sameTemplateStep =
        ev.matchedTemplateStep !== null && prev.templateSteps.has(ev.matchedTemplateStep);
      const overlaps = evStart <= prev.endFrame;
      const closeToStance = ev.agentType === 'ARM' && evStartMs - prevEndMs <= STANCE_ARM_PAIR_MAX_GAP_MS && prev.hasKick === false && overlaps;
      const kickThenArm =
        prev.hasKick &&
        ev.agentType === 'ARM' &&
        prev.lastKickEndMs !== null &&
        evStartMs - prev.lastKickEndMs <= KICK_PUNCH_PAIR_MAX_GAP_MS;

      if (sameTemplateStep || overlaps || closeToStance || kickThenArm) {
        shouldMerge = true;
      }
    }

    if (shouldMerge && prev) {
      prev.startFrame = Math.min(prev.startFrame, evStart);
      prev.endFrame = Math.max(prev.endFrame, evEnd);
      prev.eventIds.push(ev.eventId);
      if (ev.matchedTemplateStep !== null) prev.templateSteps.add(ev.matchedTemplateStep);
      if (ev.agentType === 'KICK') {
        prev.hasKick = true;
        prev.lastKickEndMs = Math.max(prev.lastKickEndMs ?? 0, evEndMs);
      }
    } else {
      groups.push({
        startFrame: evStart,
        endFrame: evEnd,
        eventIds: [ev.eventId],
        templateSteps: new Set(ev.matchedTemplateStep !== null ? [ev.matchedTemplateStep] : []),
        hasKick: ev.agentType === 'KICK',
        lastKickEndMs: ev.agentType === 'KICK' ? evEndMs : null,
      });
    }
  }

  return groups.map((g, index) => ({
    id: `CMB_${index + 1}`,
    index,
    startFrame: g.startFrame,
    endFrame: g.endFrame,
    startMs: msAt(frames, g.startFrame),
    endMs: msAt(frames, g.endFrame),
    eventIds: g.eventIds,
    templateSteps: [...g.templateSteps].sort((a, b) => a - b),
    hasKick: g.hasKick,
  }));
}

/**
 * Checks whether a candidate cut right AFTER `cutFrame` (splitting [segStart, cutFrame] and [cutFrame+1, segEnd])
 * violates any mandatory biomechanical constraint:
 * - Must NOT cut inside an active ARM event.
 * - Must NOT cut inside a KICK event or its retraction.
 * - Must NOT cut inside a STANCE transition (before completionFrame).
 * - Cutting during a stable STANCE hold (after completionFrame) IS allowed, preserving original eventId.
 */
export function isValidCutBoundary(
  cutFrame: number,
  events: readonly TechniqueEvent[],
  combinations: readonly CombinationGroup[],
): { valid: boolean; reason: string; continuedStanceEventId: string | null } {
  let continuedStanceEventId: string | null = null;

  for (const ev of events) {
    if (ev.reviewStatus === 'REJECTED') continue;
    const isStrictlyInside = cutFrame >= ev.startFrame && cutFrame < activeEndFrame(ev);
    if (!isStrictlyInside) continue;

    if (ev.agentType === 'ARM') {
      return { valid: false, reason: `Không cắt ngang đòn tay ${ev.eventId}`, continuedStanceEventId: null };
    }
    if (ev.agentType === 'KICK') {
      return { valid: false, reason: `Không cắt ngang đòn đá / thu chân ${ev.eventId}`, continuedStanceEventId: null };
    }
    if (ev.agentType === 'STANCE') {
      // Transition before stance settles is forbidden; hold after completionFrame is allowed!
      if (cutFrame < ev.completionFrame) {
        return { valid: false, reason: `Không cắt ngang quá trình chuyển tấn ${ev.eventId}`, continuedStanceEventId: null };
      }
      continuedStanceEventId = ev.eventId;
    }
  }

  for (const cmb of combinations) {
    if (cmb.hasKick && cutFrame >= cmb.startFrame && cutFrame < cmb.endFrame) {
      return { valid: false, reason: `Không chia đôi tổ hợp đá-đấm ${cmb.id}`, continuedStanceEventId: null };
    }
  }

  return {
    valid: true,
    reason: continuedStanceEventId ? `Cắt trong giai đoạn giữ tấn ổn định (${continuedStanceEventId})` : 'Giữa hai tổ hợp động tác',
    continuedStanceEventId,
  };
}

/**
 * Motion-aware Adaptive Video Cutting (replaces rigid 10s cuts in Mode Auto).
 * - Guarantees zero lost or duplicated frames and preserves original `videoId` and timestamps.
 * - Allows segments > preferredMaxDurationMs when no valid cut exists.
 * - Does not force the final segment to contain minCombinations.
 */
export function computeAdaptiveSegments(params: {
  videoId: string;
  frames: readonly ExtractedPoseFrame[];
  events: readonly TechniqueEvent[];
  config?: Partial<AdaptiveCutConfig>;
}): { combinations: CombinationGroup[]; segments: AdaptiveSegment[] } {
  const { videoId, frames, events } = params;
  const cfg: AdaptiveCutConfig = {
    ...DEFAULT_ADAPTIVE_CUT_CONFIG,
    ...params.config,
  };

  if (frames.length === 0) {
    return { combinations: [], segments: [] };
  }

  const lastFrame = frames.length - 1;
  const combinations = buildCombinationGroups(events, frames);

  if (combinations.length === 0) {
    const startMs = msAt(frames, 0);
    const endMs = msAt(frames, lastFrame);
    const durationMs = Math.max(0, endMs - startMs);
    return {
      combinations: [],
      segments: [
        {
          id: `${videoId}_S1`,
          index: 0,
          videoId,
          sequenceId: generateSequenceId(),
          startFrame: 0,
          endFrame: lastFrame,
          startMs,
          endMs,
          durationMs,
          combinationCount: 0,
          combinationIds: [],
          eventIds: [],
          continuedStanceEventId: null,
          exceedsPreferredMax: durationMs > cfg.preferredMaxDurationMs,
          isFinalPartial: true,
          cutReason: 'Toàn bộ video (không phát hiện tổ hợp động tác)',
        },
      ],
    };
  }

  // Collect all valid candidate cut points right after each combination (plus mid-hold points if needed)
  interface CutCandidate {
    frame: number;
    timeMs: number;
    reason: string;
    continuedStanceEventId: string | null;
  }

  const candidates: CutCandidate[] = [];
  for (let i = 0; i < combinations.length - 1; i++) {
    const cmb = combinations[i];
    const nextCmb = combinations[i + 1];
    const midpoint = Math.floor((cmb.endFrame + nextCmb.startFrame) / 2);
    const tryFrame = Math.max(cmb.endFrame, Math.min(nextCmb.startFrame - 1, midpoint));
    if (tryFrame <= 0 || tryFrame >= lastFrame) continue;

    const check = isValidCutBoundary(tryFrame, events, combinations);
    if (check.valid) {
      candidates.push({
        frame: tryFrame,
        timeMs: msAt(frames, tryFrame),
        reason: check.reason,
        continuedStanceEventId: check.continuedStanceEventId,
      });
    }
  }

  // Deduplicate candidates by frame
  const uniqueCandidates = candidates.filter(
    (c, idx, arr) => idx === 0 || c.frame > arr[idx - 1].frame,
  );

  // Greedy lookahead scoring toward targetDurationMs & preferred min/max combinations
  const chosenCuts: CutCandidate[] = [];
  let segStartFrame = 0;
  let segStartMs = msAt(frames, 0);

  while (true) {
    const remaining = uniqueCandidates.filter((c) => c.frame > segStartFrame && c.frame < lastFrame);
    if (remaining.length === 0) break;

    const totalRemainingDur = msAt(frames, lastFrame) - segStartMs;
    if (totalRemainingDur <= cfg.preferredMaxDurationMs) {
      const remCombos = combinations.filter((cb) => cb.endFrame >= segStartFrame).length;
      if (remCombos <= cfg.maxCombinations) break;
    }

    let best: CutCandidate | null = null;
    let bestScore = Infinity;

    for (const cand of remaining) {
      const dur = cand.timeMs - segStartMs;
      const comboCount = combinations.filter(
        (cb) => cb.startFrame >= segStartFrame && cb.startFrame <= cand.frame,
      ).length;

      // Primary penalty: distance from target duration
      let score = Math.abs(dur - cfg.targetDurationMs) / 1000;

      // Penalties for falling outside preferred bounds
      if (dur < cfg.preferredMinDurationMs) score += 6 + (cfg.preferredMinDurationMs - dur) / 1000;
      if (dur > cfg.preferredMaxDurationMs) score += 4 + (dur - cfg.preferredMaxDurationMs) / 1000;
      if (comboCount < cfg.minCombinations) score += 3.5 * (cfg.minCombinations - comboCount);
      if (comboCount > cfg.maxCombinations) score += 3.0 * (comboCount - cfg.maxCombinations);

      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    if (!best) break;
    chosenCuts.push(best);
    segStartFrame = best.frame + 1;
    segStartMs = msAt(frames, segStartFrame);
  }

  // Materialize contiguous segments covering [0, lastFrame] with zero gaps & zero duplicates
  const boundaries: { startFrame: number; endFrame: number; reason: string; continuedStanceEventId: string | null }[] = [];
  let cursor = 0;
  let pendingContinuedStance: string | null = null;

  for (const cut of chosenCuts) {
    boundaries.push({
      startFrame: cursor,
      endFrame: cut.frame,
      reason: cut.reason,
      continuedStanceEventId: pendingContinuedStance,
    });
    cursor = cut.frame + 1;
    pendingContinuedStance = cut.continuedStanceEventId;
  }

  boundaries.push({
    startFrame: cursor,
    endFrame: lastFrame,
    reason: chosenCuts.length === 0 ? 'Không có điểm cắt hợp lệ gần 10s — giữ nguyên đoạn' : 'Đoạn cuối video',
    continuedStanceEventId: pendingContinuedStance,
  });

  const segments: AdaptiveSegment[] = boundaries.map((b, idx) => {
    const startMs = msAt(frames, b.startFrame);
    const endMs = msAt(frames, b.endFrame);
    const durationMs = Math.max(0, endMs - startMs);
    const segCombos = combinations.filter(
      (c) => c.startFrame <= b.endFrame && c.endFrame >= b.startFrame,
    );
    const segEvents = events.filter(
      (e) => e.reviewStatus !== 'REJECTED' && e.startFrame <= b.endFrame && activeEndFrame(e) >= b.startFrame,
    );
    const isLast = idx === boundaries.length - 1;

    return {
      id: `${videoId}_S${idx + 1}`,
      index: idx,
      videoId,
      sequenceId: generateSequenceId(),
      startFrame: b.startFrame,
      endFrame: b.endFrame,
      startMs,
      endMs,
      durationMs,
      combinationCount: segCombos.length,
      combinationIds: segCombos.map((c) => c.id),
      eventIds: segEvents.map((e) => e.eventId),
      continuedStanceEventId: b.continuedStanceEventId,
      exceedsPreferredMax: durationMs > cfg.preferredMaxDurationMs,
      isFinalPartial: isLast && segCombos.length < cfg.minCombinations,
      cutReason: b.reason,
    };
  });

  return { combinations, segments };
}
