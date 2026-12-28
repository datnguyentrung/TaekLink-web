import { describe, expect, it } from 'vitest';
import { buildSessionFromDatasetCsv, parseCsvRows } from '../auto/dataset-importer';
import { DATASET_FRAMES_HEADER, POSE_LANDMARKS_HEADER } from '../core/csv-builder';

function buildLandmarksCsv(frameIds: string[]): string {
  const lines = [POSE_LANDMARKS_HEADER];
  for (let f = 0; f < frameIds.length; f++) {
    const fid = frameIds[f];
    const shift = f * 0.01;
    for (let idx = 0; idx < 33; idx++) {
      lines.push(
        [
          fid,
          idx,
          (0.5 + shift).toFixed(4),
          (0.4 + (idx % 3) * 0.05).toFixed(4),
          '0.0000',
          (0.1 + shift).toFixed(4),
          (-0.2 + (idx % 3) * 0.1).toFixed(4),
          '0.0000',
          '0.9500',
        ].join(','),
      );
    }
  }
  return lines.join('\n');
}

describe('dataset-importer (reverse CSV + video mode)', () => {
  it('parses RFC-4180 CSV rows with quoted values and CRLF', () => {
    const rows = parseCsvRows('a,b,c\r\n"hello, world","say ""hi""",123\r\n\r\n');
    expect(rows).toEqual([
      ['a', 'b', 'c'],
      ['hello, world', 'say "hi"', '123'],
    ]);
  });

  it('reconstructs exact STANCE/ARM/KICK milestones from dataset_frames.csv and leaves segments/template empty', () => {
    const frameIds = ['V1_0000', 'V1_0001', 'V1_0002', 'V1_0003', 'V1_0004', 'V1_0005'];
    const datasetFramesCsv = [
      DATASET_FRAMES_HEADER,
      // f0: STANCE start, ARM start, KICK NONE
      'V1_0000,V1,S1,P1,0,0,true,AP_SEOGI,LEFT,START,ST_1,ARAE_MAKGI,LEFT,START,AR_1,NONE,NONE,NONE,NONE',
      // f1: STANCE executing, ARM executing
      'V1_0001,V1,S1,P1,1,33.333,true,AP_SEOGI,LEFT,EXECUTING,ST_1,ARAE_MAKGI,LEFT,EXECUTING,AR_1,NONE,NONE,NONE,NONE',
      // f2: STANCE end, ARM end
      'V1_0002,V1,S1,P1,2,66.666,true,AP_SEOGI,LEFT,END,ST_1,ARAE_MAKGI,LEFT,END,AR_1,NONE,NONE,NONE,NONE',
      // f3: STANCE hold, ARM NONE, KICK start
      'V1_0003,V1,S1,P1,3,100,true,AP_SEOGI,LEFT,HOLD,ST_1,NONE,NONE,NONE,NONE,AP_CHAGI,RIGHT,START,KK_1',
      // f4: STANCE hold, KICK end
      'V1_0004,V1,S1,P1,4,133.333,true,AP_SEOGI,LEFT,HOLD,ST_1,NONE,NONE,NONE,NONE,AP_CHAGI,RIGHT,END,KK_1',
      // f5: pose not detected -> all null
      'V1_0005,V1,S1,P1,5,166.666,false,null,null,null,null,null,null,null,null,null,null,null,null',
    ].join('\n');

    const poseLandmarksCsv = buildLandmarksCsv(frameIds);

    const { session, summary } = buildSessionFromDatasetCsv({
      datasetFramesCsv,
      poseLandmarksCsv,
      videoUrl: 'blob:test-video',
      fileName: 'sample.mp4',
    });

    expect(summary).toEqual({
      frameCount: 6,
      poseDetectedCount: 5,
      matchedLandmarkFrames: 6,
      stanceEventCount: 1,
      armEventCount: 1,
      kickEventCount: 1,
      videoIds: ['V1'],
      subjectIds: ['P1'],
    });

    expect(session.segments).toEqual([]);
    expect(session.templateSteps).toEqual([]);
    expect(session.segmentation.metrics).toHaveLength(6);

    const st = session.events.find((e) => e.agentType === 'STANCE');
    expect(st).toMatchObject({
      eventId: 'ST_1',
      label: 'AP_SEOGI',
      side: 'LEFT',
      startFrame: 0,
      completionFrame: 2,
      endFrame: 4,
    });

    const ar = session.events.find((e) => e.agentType === 'ARM');
    expect(ar).toMatchObject({
      eventId: 'AR_1',
      label: 'ARAE_MAKGI',
      side: 'LEFT',
      startFrame: 0,
      completionFrame: 2,
      endFrame: 2,
    });

    const kk = session.events.find((e) => e.agentType === 'KICK');
    expect(kk).toMatchObject({
      eventId: 'KK_1',
      label: 'AP_CHAGI',
      side: 'RIGHT',
      startFrame: 3,
      completionFrame: 4,
      endFrame: 4,
    });
  });

  it('preserves exact per-frame CSV phases (START, PREPARING, CHAMBER, EXECUTING, END, IDK, NONE)', () => {
    const frameIds = ['F0', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6'];
    const datasetFramesCsv = [
      DATASET_FRAMES_HEADER,
      'F0,V1,S1,P1,0,0,true,NONE,NONE,NONE,NONE,NONE,NONE,NONE,NONE,NONE,NONE,NONE,NONE',
      'F1,V1,S1,P1,1,33,true,AP_SEOGI,LEFT,START,ST_1,ARAE_MAKKI,LEFT,START,AR_1,NONE,NONE,NONE,NONE',
      'F2,V1,S1,P1,2,66,true,AP_SEOGI,LEFT,PREPARING,ST_1,ARAE_MAKKI,LEFT,PREPARING,AR_1,NONE,NONE,NONE,NONE',
      'F3,V1,S1,P1,3,100,true,AP_SEOGI,LEFT,CHAMBER,ST_1,ARAE_MAKKI,LEFT,CHAMBER,AR_1,NONE,NONE,NONE,NONE',
      'F4,V1,S1,P1,4,133,true,AP_SEOGI,LEFT,EXECUTING,ST_1,ARAE_MAKKI,LEFT,EXECUTING,AR_1,NONE,NONE,NONE,NONE',
      'F5,V1,S1,P1,5,166,true,AP_SEOGI,LEFT,END,ST_1,ARAE_MAKKI,LEFT,END,AR_1,NONE,NONE,NONE,NONE',
      'F6,V1,S1,P1,6,200,true,IDK,NONE,IDK,ST_2,IDK,NONE,IDK,AR_2,NONE,NONE,NONE,NONE',
    ].join('\n');

    const { session } = buildSessionFromDatasetCsv({
      datasetFramesCsv,
      poseLandmarksCsv: buildLandmarksCsv(frameIds),
      videoUrl: 'blob:test',
      fileName: 'phases.mp4',
    });

    expect(session.frames.map((f) => f.framePhases?.ARM)).toEqual([
      'NONE',
      'START',
      'PREPARING',
      'CHAMBER',
      'EXECUTING',
      'END',
      'IDK',
    ]);
  });

  it('throws a clear error when required CSV columns are missing', () => {
    expect(() =>
      buildSessionFromDatasetCsv({
        datasetFramesCsv: 'bad_col\n1',
        poseLandmarksCsv: POSE_LANDMARKS_HEADER + '\nF1,0,0,0,0,0,0,0,1',
        videoUrl: 'blob:test',
        fileName: 'test.mp4',
      }),
    ).toThrow(/dataset_frames\.csv/);
  });
});
