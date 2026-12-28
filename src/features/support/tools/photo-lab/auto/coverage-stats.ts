import { isSupportedArmLabel, isSupportedKickLabel, isSupportedStanceLabel } from './template-loader';
import type {
  AgentType,
  AutoVideoSession,
  DatasetCoverageStats,
  ExtendedDatasetFrameRow,
  LabelCoverageItem,
} from './types';

export const MIN_RECOMMENDED_EVENTS_PER_LABEL = 5;

function isSupported(agentType: AgentType, label: string): boolean {
  if (agentType === 'STANCE') return isSupportedStanceLabel(label);
  if (agentType === 'ARM') return isSupportedArmLabel(label);
  return isSupportedKickLabel(label);
}

/**
 * Computes dataset quality and coverage statistics.
 * IMPORTANT: Technique counts are computed strictly by unique `eventId`, never by frame count.
 */
export function computeDatasetCoverageStats(
  sessions: readonly AutoVideoSession[],
  exportedRows?: readonly ExtendedDatasetFrameRow[],
  minEventsPerLabel = MIN_RECOMMENDED_EVENTS_PER_LABEL,
): DatasetCoverageStats {
  const videoIds = new Set<string>();
  const subjectIds = new Set<string>();
  const sampleIds = new Set<string>();
  const seenEvents = new Set<string>();

  let frameCount = 0;
  let missingLandmarks = 0;
  let totalLandmarks = 0;
  let eventCount = 0;
  let verifiedEventCount = 0;
  let needsReviewEventCount = 0;
  let rejectedEventCount = 0;
  let unsupportedEventCount = 0;

  const sideDistribution = {
    LEFT: 0,
    RIGHT: 0,
    BOTH: 0,
    NONE: 0,
    UNKNOWN: 0,
  };

  const phaseDistribution = {
    START: 0,
    EXECUTING: 0,
    END: 0,
    HOLD: 0,
    NONE: 0,
  };

  const labelMap = new Map<string, LabelCoverageItem>();

  for (const s of sessions) {
    videoIds.add(s.videoId);
    subjectIds.add(s.subjectId);
    for (const seg of s.segments) {
      sampleIds.add(seg.sequenceId);
    }
    frameCount += s.frames.length;
    for (const f of s.frames) {
      for (const lm of f.landmarks) {
        totalLandmarks++;
        if (!f.poseDetected || lm.x === null || lm.y === null || (lm.visibility ?? 0) < 0.45) {
          missingLandmarks++;
        }
      }
    }

    for (const ev of s.events) {
      if (seenEvents.has(ev.eventId)) continue;
      seenEvents.add(ev.eventId);
      eventCount++;

      if (ev.reviewStatus === 'VERIFIED') verifiedEventCount++;
      else if (ev.reviewStatus === 'NEEDS_REVIEW') needsReviewEventCount++;
      else if (ev.reviewStatus === 'REJECTED') rejectedEventCount++;
      else if (ev.reviewStatus === 'UNSUPPORTED_LABEL') unsupportedEventCount++;

      if (ev.side === 'LEFT') sideDistribution.LEFT++;
      else if (ev.side === 'RIGHT') sideDistribution.RIGHT++;
      else if (ev.side === 'BOTH') sideDistribution.BOTH++;
      else if (ev.side === 'NONE') sideDistribution.NONE++;
      else sideDistribution.UNKNOWN++;

      const labelKey = ev.label ?? 'UNLABELED';
      const mapKey = `${ev.agentType}:${labelKey}`;
      let item = labelMap.get(mapKey);
      if (!item) {
        const supported = ev.label ? isSupported(ev.agentType, ev.label) : false;
        item = {
          agentType: ev.agentType,
          label: labelKey,
          eventCount: 0,
          verifiedCount: 0,
          leftCount: 0,
          rightCount: 0,
          bothCount: 0,
          noneCount: 0,
          insufficient: false,
          supported,
        };
        labelMap.set(mapKey, item);
      }

      if (ev.reviewStatus !== 'REJECTED') {
        item.eventCount++;
        if (ev.reviewStatus === 'VERIFIED') item.verifiedCount++;
        if (ev.side === 'LEFT') item.leftCount++;
        else if (ev.side === 'RIGHT') item.rightCount++;
        else if (ev.side === 'BOTH') item.bothCount++;
        else if (ev.side === 'NONE') item.noneCount++;
      }
    }
  }

  // Phase distribution from exported frame rows (if provided)
  if (exportedRows) {
    for (const row of exportedRows) {
      for (const phase of [row.stance_phase, row.arm_phase, row.kick_phase]) {
        if (phase === 'START') phaseDistribution.START++;
        else if (phase === 'EXECUTING') phaseDistribution.EXECUTING++;
        else if (phase === 'END') phaseDistribution.END++;
        else if (phase === 'HOLD') phaseDistribution.HOLD++;
        else phaseDistribution.NONE++;
      }
    }
  }

  const labels = [...labelMap.values()]
    .map((item) => ({
      ...item,
      insufficient: item.eventCount < minEventsPerLabel,
    }))
    .sort((a, b) => a.agentType.localeCompare(b.agentType) || a.label.localeCompare(b.label));

  const insufficientLabels = labels
    .filter((l) => l.supported && l.insufficient && l.label !== 'NONE')
    .map((l) => `${l.agentType}:${l.label}`);

  const unsupportedLabels = labels
    .filter((l) => !l.supported && l.label !== 'UNLABELED')
    .map((l) => `${l.agentType}:${l.label}`);

  return {
    videoCount: videoIds.size,
    subjectCount: subjectIds.size,
    sampleCount: sampleIds.size,
    frameCount,
    eventCount,
    verifiedEventCount,
    needsReviewEventCount,
    rejectedEventCount,
    unsupportedEventCount,
    verifiedRatio: eventCount > 0 ? verifiedEventCount / eventCount : 0,
    missingLandmarkRatio: totalLandmarks > 0 ? missingLandmarks / totalLandmarks : 0,
    sideDistribution,
    phaseDistribution,
    labels,
    insufficientLabels,
    unsupportedLabels,
  };
}
