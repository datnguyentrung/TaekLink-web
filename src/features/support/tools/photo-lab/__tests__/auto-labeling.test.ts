import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { computeAdaptiveSegments, isValidCutBoundary, buildCombinationGroups } from '../auto/adaptive-cutter';
import { autoLabelVideo, getSameAgentBounds, resolveSameAgentOverlaps } from '../auto/alignment-labeler';
import { buildAutoDatasetRows, buildAutoDatasetZip, serializeExtendedDatasetFramesCsv } from '../auto/auto-export';
import { computeDatasetCoverageStats } from '../auto/coverage-stats';
import { segmentMotionFrames } from '../auto/motion-segmentation';
import { parsePoomsaeTemplatesCsv } from '../auto/template-loader';
import type { AutoVideoSession, ExtractedPoseFrame, PosePoint3D, TechniqueEvent } from '../auto/types';
import { DATASET_FRAMES_HEADER, POSE_LANDMARKS_HEADER } from '../core/csv-builder';

function makeLandmarks(overrides: Partial<Record<number, Partial<PosePoint3D>>> = {}, vis = 0.95): PosePoint3D[] {
  const arr: PosePoint3D[] = Array.from({ length: 33 }, (_, idx) => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    worldX: idx % 2 === 1 ? 0.15 : -0.15,
    worldY: 0,
    worldZ: 0,
    visibility: vis,
  }));
  // Sensible neutral standing torso
  arr[11] = { ...arr[11], worldX: 0.18, worldY: -0.45, worldZ: 0 };
  arr[12] = { ...arr[12], worldX: -0.18, worldY: -0.45, worldZ: 0 };
  arr[13] = { ...arr[13], worldX: 0.22, worldY: -0.2, worldZ: 0.05 };
  arr[14] = { ...arr[14], worldX: -0.22, worldY: -0.2, worldZ: 0.05 };
  arr[15] = { ...arr[15], worldX: 0.22, worldY: -0.05, worldZ: 0.1 };
  arr[16] = { ...arr[16], worldX: -0.22, worldY: -0.05, worldZ: 0.1 };
  arr[23] = { ...arr[23], worldX: 0.12, worldY: 0, worldZ: 0 };
  arr[24] = { ...arr[24], worldX: -0.12, worldY: 0, worldZ: 0 };
  arr[25] = { ...arr[25], worldX: 0.12, worldY: 0.42, worldZ: 0 };
  arr[26] = { ...arr[26], worldX: -0.12, worldY: 0.42, worldZ: 0 };
  arr[27] = { ...arr[27], worldX: 0.12, worldY: 0.85, worldZ: 0 };
  arr[28] = { ...arr[28], worldX: -0.12, worldY: 0.85, worldZ: 0 };

  for (const [k, v] of Object.entries(overrides)) {
    const idx = Number(k);
    arr[idx] = { ...arr[idx], ...v };
  }
  return arr;
}

function makeFrames(count: number, dtMs = 33.333): ExtractedPoseFrame[] {
  return Array.from({ length: count }, (_, i) => ({
    frameIndex: i,
    timestampMs: Math.round(i * dtMs * 1000) / 1000,
    poseDetected: true,
    landmarks: makeLandmarks(),
  }));
}

describe('Phase 2 — Poomsae Template Loader', () => {
  it('parses data/poomsae_templates.csv cleanly with 9 columns and 8 Taegeuk forms', () => {
    const csvPath = resolve(process.cwd(), 'data/poomsae_templates.csv');
    const csv = readFileSync(csvPath, 'utf-8');
    const report = parsePoomsaeTemplatesCsv(csv);

    expect(report.poomsaeIds).toEqual([
      'TAEGEUK_1',
      'TAEGEUK_2',
      'TAEGEUK_3',
      'TAEGEUK_4',
      'TAEGEUK_5',
      'TAEGEUK_6',
      'TAEGEUK_7',
      'TAEGEUK_8',
    ]);
    expect(report.totalRows).toBe(239);
    expect(report.valid).toBe(true);
    expect(report.issues.filter((i) => i.severity === 'error')).toHaveLength(0);
  });

  it('flags unsupported labels and step_index gaps without coercing them', () => {
    const badCsv = [
      'poomsae_id,step_index,stance_label,stance_side,arm_label,arm_side,kick_label,kick_side,direction',
      'TAEGEUK_1,1,AP_SEOGI,LEFT,FUTURE_CUSTOM_BLOCK,LEFT,NONE,NONE,LEFT',
      'TAEGEUK_1,3,AP_SEOGI,RIGHT,ARAE_MAKKI,RIGHT,NONE,NONE,RIGHT',
    ].join('\n');

    const report = parsePoomsaeTemplatesCsv(badCsv);
    expect(report.valid).toBe(false);
    expect(report.unsupportedLabels.arm).toContain('FUTURE_CUSTOM_BLOCK');
    expect(report.templatesById.TAEGEUK_1[0].armLabel).toBe('FUTURE_CUSTOM_BLOCK');
    expect(report.templatesById.TAEGEUK_1[0].armSupported).toBe(false);
    expect(report.issues.some((i) => i.field === 'step_index')).toBe(true);
  });
});

describe('Phase 3 — Motion Segmentation Engine', () => {
  it('separates upper body motion from lower body & root, and detects two consecutive punches', () => {
    const frames = makeFrames(90, 33.333); // 3 seconds
    // Punch 1 (LEFT wrist) around frames 15..25
    for (let i = 15; i <= 25; i++) {
      const phase = (i - 15) / 10;
      const z = 0.1 + 0.55 * Math.sin(phase * Math.PI);
      frames[i].landmarks = makeLandmarks({ 15: { worldZ: z, worldY: -0.35 } });
    }
    // Punch 2 (LEFT wrist) around frames 50..60 (same technique twice!)
    for (let i = 50; i <= 60; i++) {
      const phase = (i - 50) / 10;
      const z = 0.1 + 0.55 * Math.sin(phase * Math.PI);
      frames[i].landmarks = makeLandmarks({ 15: { worldZ: z, worldY: -0.35 } });
    }

    const seg = segmentMotionFrames(frames);
    expect(seg.upperSpans.length).toBeGreaterThanOrEqual(2);
    expect(seg.lowerSpans.length).toBe(0);
    // Side comes strictly from anatomical landmark index 15 -> LEFT
    expect(seg.upperSpans[0].side).toBe('LEFT');
    // Peak is distinct from END (completionFrame >= peakFrame)
    expect(seg.upperSpans[0].completionFrame).toBeGreaterThanOrEqual(seg.upperSpans[0].peakFrame);
  });

  it('handles variable FPS timestamps and missing/occluded frames safely', () => {
    const frames: ExtractedPoseFrame[] = [];
    let t = 0;
    for (let i = 0; i < 40; i++) {
      t += i % 2 === 0 ? 20 : 50; // variable FPS!
      frames.push({
        frameIndex: i,
        timestampMs: t,
        poseDetected: i !== 10 && i !== 11,
        landmarks: i === 10 || i === 11 ? makeLandmarks({}, 0) : makeLandmarks(),
      });
    }
    const seg = segmentMotionFrames(frames);
    expect(seg.frameCount).toBe(40);
    expect(seg.durationMs).toBe(t - frames[0].timestampMs);
    expect(seg.missingLandmarkRatio).toBeGreaterThan(0);
  });
});

describe('Phase 4 — Temporal Alignment & Auto Labeling', () => {
  it('assigns standard label & side directly from template step and flags side disagreement as NEEDS_REVIEW', () => {
    const frames = makeFrames(60, 33.333);
    for (let i = 15; i <= 25; i++) {
      const z = 0.1 + 0.55 * Math.sin(((i - 15) / 10) * Math.PI);
      frames[i].landmarks = makeLandmarks({ 16: { worldZ: z, worldY: -0.35 } }); // RIGHT arm
    }
    const seg = segmentMotionFrames(frames);
    const events = autoLabelVideo({
      frames,
      segmentation: seg,
      templateSteps: [
        {
          poomsaeId: 'TAEGEUK_1',
          stepIndex: 1,
          stanceLabel: 'AP_SEOGI',
          stanceSide: 'LEFT',
          armLabel: 'MOMTONG_JIREUGI',
          armSide: 'LEFT', // Standard template step is LEFT; video moved RIGHT
          kickLabel: 'NONE',
          kickSide: 'NONE',
          direction: 'LEFT',
          stanceSupported: true,
          armSupported: true,
          kickSupported: true,
          sideSupported: { stance: true, arm: true, kick: true },
          directionSupported: true,
        },
      ],
    });

    const armEvent = events.find((e) => e.agentType === 'ARM' && e.matchedTemplateStep === 1);
    expect(armEvent).toBeDefined();
    expect(armEvent?.label).toBe('MOMTONG_JIREUGI');
    expect(armEvent?.side).toBe('LEFT');
    expect(armEvent?.matchedTemplateStep).toBe(1);
    expect(armEvent?.reviewStatus).toBe('NEEDS_REVIEW');
    expect(armEvent?.mismatchType).toBe('WRONG_SIDE');

    // Standard stance from the same template step is also attached automatically
    const stanceEvent = events.find((e) => e.agentType === 'STANCE' && e.matchedTemplateStep === 1);
    expect(stanceEvent?.label).toBe('AP_SEOGI');
    expect(stanceEvent?.side).toBe('LEFT');
  });

  it('prevents same-agent events (STANCE/ARM/KICK) from ever overlapping', () => {
    const raw: TechniqueEvent[] = [
      {
        eventId: 'AR1',
        agentType: 'ARM',
        label: 'ARAE_MAKKI',
        side: 'LEFT',
        startFrame: 10,
        completionFrame: 20,
        endFrame: 30,
        confidence: 0.9,
        matchedTemplateStep: 1,
        reviewStatus: 'AUTO_PROPOSED',
      },
      {
        eventId: 'AR2',
        agentType: 'ARM',
        label: 'MOMTONG_JIREUGI',
        side: 'RIGHT',
        startFrame: 25, // Overlaps AR1 (end=30)!
        completionFrame: 35,
        endFrame: 40,
        confidence: 0.9,
        matchedTemplateStep: 2,
        reviewStatus: 'AUTO_PROPOSED',
      },
      {
        eventId: 'ST1',
        agentType: 'STANCE',
        label: 'AP_SEOGI',
        side: 'LEFT',
        startFrame: 10,
        completionFrame: 20,
        endFrame: 45, // Allowed to overlap ARM (different agent!)
        confidence: 0.9,
        matchedTemplateStep: 1,
        reviewStatus: 'AUTO_PROPOSED',
      },
    ];

    const resolved = resolveSameAgentOverlaps(raw);
    const ar1 = resolved.find((e) => e.eventId === 'AR1')!;
    const ar2 = resolved.find((e) => e.eventId === 'AR2')!;
    expect(ar1.endFrame).toBeLessThan(ar2.startFrame);
    expect(ar1.endFrame).toBe(24);

    const bounds = getSameAgentBounds(resolved, ar2, 100);
    expect(bounds.minFrame).toBe(25);
    expect(bounds.maxFrame).toBe(100);

    // Different agent (STANCE) keeps full overlap with ARM
    const st1 = resolved.find((e) => e.eventId === 'ST1')!;
    expect(st1.endFrame).toBe(45);
  });
});

describe('Phase 5 — Adaptive Video Cutting', () => {
  it('forbids cutting inside active ARM, KICK retraction, and STANCE transition, but allows stable STANCE hold', () => {
    const frames = makeFrames(200, 100); // 20s @ 10fps
    const events: TechniqueEvent[] = [
      {
        eventId: 'ST1',
        agentType: 'STANCE',
        label: 'AP_KUBI',
        side: 'LEFT',
        startFrame: 5,
        completionFrame: 15,
        endFrame: 80, // Long stable hold from f15..f80
        confidence: 0.9,
        matchedTemplateStep: 1,
        reviewStatus: 'VERIFIED',
      },
      {
        eventId: 'KK1',
        agentType: 'KICK',
        label: 'AP_CHAGI',
        side: 'RIGHT',
        startFrame: 90,
        completionFrame: 100,
        endFrame: 105,
        retractionEndFrame: 120, // Still retracting until f120!
        confidence: 0.9,
        matchedTemplateStep: 2,
        reviewStatus: 'VERIFIED',
      },
      {
        eventId: 'AR1',
        agentType: 'ARM',
        label: 'MOMTONG_JIREUGI',
        side: 'RIGHT',
        startFrame: 125,
        completionFrame: 132,
        endFrame: 140,
        confidence: 0.9,
        matchedTemplateStep: 2,
        reviewStatus: 'VERIFIED',
      },
    ];

    const combos = buildCombinationGroups(events, frames);

    // Cannot cut during stance transition
    expect(isValidCutBoundary(10, events, combos).valid).toBe(false);
    // Allowed to cut during stable stance hold, preserving original stance eventId
    const holdCut = isValidCutBoundary(50, events, combos);
    expect(holdCut.valid).toBe(true);
    expect(holdCut.continuedStanceEventId).toBe('ST1');
    // Cannot cut during kick retraction (f106..f119)
    expect(isValidCutBoundary(112, events, combos).valid).toBe(false);
    // Cannot cut inside active arm event
    expect(isValidCutBoundary(130, events, combos).valid).toBe(false);

    // Run full adaptive cutter: must cover [0..199] with zero lost/duplicated frames
    const { segments } = computeAdaptiveSegments({ videoId: 'VTEST1', frames, events });
    expect(segments.length).toBeGreaterThanOrEqual(1);
    expect(segments[0].startFrame).toBe(0);
    expect(segments[segments.length - 1].endFrame).toBe(199);
    for (let i = 1; i < segments.length; i++) {
      expect(segments[i].startFrame).toBe(segments[i - 1].endFrame + 1);
      expect(segments[i].videoId).toBe('VTEST1');
    }
  });

  it('allows segment longer than 15s when no valid cut exists near 10s', () => {
    const frames = makeFrames(180, 100); // 18s
    const events: TechniqueEvent[] = [
      {
        eventId: 'AR_LONG',
        agentType: 'ARM',
        label: 'MOMTONG_JIREUGI',
        side: 'LEFT',
        startFrame: 10,
        completionFrame: 90,
        endFrame: 170,
        confidence: 0.85,
        matchedTemplateStep: 1,
        reviewStatus: 'VERIFIED',
      },
    ];
    const { segments } = computeAdaptiveSegments({ videoId: 'VLONG', frames, events });
    expect(segments).toHaveLength(1);
    expect(segments[0].exceedsPreferredMax).toBe(true);
  });
});

describe('Phase 7 & 8 — Dataset Export (19+9 columns) & Coverage Stats', () => {
  it('exports exact 19-col dataset_frames.csv and 9-col pose_landmarks.csv, masking unverified events in verified mode', () => {
    const frames = makeFrames(10, 100);
    const events: TechniqueEvent[] = [
      {
        eventId: 'AR_VERIFIED',
        agentType: 'ARM',
        label: 'ARAE_MAKKI',
        side: 'LEFT',
        startFrame: 1,
        completionFrame: 3,
        endFrame: 4,
        confidence: 0.9,
        matchedTemplateStep: 1,
        reviewStatus: 'VERIFIED',
      },
      {
        eventId: 'AR_DRAFT',
        agentType: 'ARM',
        label: 'MOMTONG_JIREUGI',
        side: 'RIGHT',
        startFrame: 6,
        completionFrame: 8,
        endFrame: 8,
        confidence: 0.55,
        matchedTemplateStep: 2,
        reviewStatus: 'NEEDS_REVIEW',
      },
    ];

    const seg = segmentMotionFrames(frames);
    const { combinations, segments } = computeAdaptiveSegments({ videoId: 'VEXP1', frames, events });
    const session: AutoVideoSession = {
      id: 'S1',
      fileName: 't1.mp4',
      videoUrl: 'blob:test',
      videoId: 'VEXP1',
      subjectId: 'PSUB1',
      poomsaeId: 'TAEGEUK_1',
      durationSec: 1,
      fps: 10,
      frames,
      segmentation: seg,
      events,
      combinations,
      segments,
      cutConfig: {
        targetDurationMs: 10000,
        preferredMinDurationMs: 5000,
        preferredMaxDurationMs: 15000,
        minCombinations: 3,
        maxCombinations: 5,
      },
      templateSteps: [],
      status: 'ready',
    };

    const verifiedRows = buildAutoDatasetRows([session], 'verified');
    expect(verifiedRows.frameRows).toHaveLength(10);
    expect(verifiedRows.landmarkRows).toHaveLength(330); // 10 frames * 33 pose landmarks (no hand landmarks)

    // Frame 1 = verified START, Frame 3 = verified END
    expect(verifiedRows.frameRows[1].arm_label).toBe('ARAE_MAKKI');
    expect(verifiedRows.frameRows[1].arm_phase).toBe('START');
    expect(verifiedRows.frameRows[3].arm_phase).toBe('END');
    // Frame 0 = true background -> NONE
    expect(verifiedRows.frameRows[0].arm_label).toBe('NONE');
    // Frame 6 = unverified NEEDS_REVIEW -> masked to null in verified mode (never coerced to NONE!)
    expect(verifiedRows.frameRows[6].arm_label).toBeNull();

    const csv = serializeExtendedDatasetFramesCsv(verifiedRows.frameRows);
    const lines = csv.split('\n');
    expect(lines[0]).toBe(DATASET_FRAMES_HEADER);
    expect(lines[0].split(',')).toHaveLength(19);
    expect(lines[1].split(',')).toHaveLength(19);

    const zipBundle = buildAutoDatasetZip({ sessions: [session], mode: 'draft' });
    expect(zipBundle.byteLength).toBeGreaterThan(0);

    // Coverage stats count by unique event_id (2 events, NOT 10 frames)
    const stats = computeDatasetCoverageStats([session], verifiedRows.frameRows);
    expect(stats.eventCount).toBe(2);
    expect(stats.verifiedEventCount).toBe(1);
    expect(stats.needsReviewEventCount).toBe(1);
    expect(stats.videoCount).toBe(1);
    expect(stats.subjectCount).toBe(1);
    expect(POSE_LANDMARKS_HEADER.split(',')).toHaveLength(9);
  });

  it('ZIP contains dataset_frames.csv, pose_landmarks.csv and auto_metadata.json', async () => {
    const frames = makeFrames(3, 100);
    const seg = segmentMotionFrames(frames);
    const { combinations, segments } = computeAdaptiveSegments({ videoId: 'VZIP', frames, events: [] });
    const session: AutoVideoSession = {
      id: 'SZ',
      fileName: 'zip.mp4',
      videoUrl: 'blob:zip',
      videoId: 'VZIP',
      subjectId: 'PSUBZ',
      poomsaeId: 'TAEGEUK_1',
      durationSec: 0.3,
      fps: 10,
      frames,
      segmentation: seg,
      events: [],
      combinations,
      segments,
      cutConfig: {
        targetDurationMs: 10000,
        preferredMinDurationMs: 5000,
        preferredMaxDurationMs: 15000,
        minCombinations: 3,
        maxCombinations: 5,
      },
      templateSteps: [],
      status: 'ready',
    };

    const bundle = buildAutoDatasetZip({ sessions: [session], mode: 'verified' });
    const raw = new Uint8Array(await bundle.blob.arrayBuffer());
    const unzipped = unzipSync(raw);
    expect(Object.keys(unzipped).sort()).toEqual([
      'auto_metadata.json',
      'dataset_frames.csv',
      'pose_landmarks.csv',
    ]);
    const meta = JSON.parse(strFromU8(unzipped['auto_metadata.json']));
    expect(meta.exportMode).toBe('verified');
    expect(meta.groundTruthEligible).toBe(true);
  });
});
