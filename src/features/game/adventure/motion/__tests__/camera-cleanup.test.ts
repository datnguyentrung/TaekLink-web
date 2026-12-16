import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaults, startMotionSession, type Frame, type PoseDetector } from '@/features/motion-core';
import { cleanupCameraRuntimeResources } from '../../../camera/AiCameraModule';
import {
  isDevOnlyPoseAssetUrl,
  POSE_ASSET_VERSION,
  resolveProductionPoseAssets,
} from '../production-pose-assets';

describe('production-pose-assets', () => {
  it('resolves versioned production-safe URLs and never uses DEV-only /__motion/pose.task', () => {
    const assets = resolveProductionPoseAssets({ baseUrl: '/' });
    expect(assets.version).toBe(POSE_ASSET_VERSION);
    expect(assets.modelAssetPath).toBe(`/game/adventure/motion/${POSE_ASSET_VERSION}/pose.task`);
    expect(assets.wasmRoot).toBe(`/game/adventure/motion/${POSE_ASSET_VERSION}/wasm`);
    expect(isDevOnlyPoseAssetUrl(assets.modelAssetPath)).toBe(false);
    expect(isDevOnlyPoseAssetUrl(assets.wasmRoot)).toBe(false);
    expect(assets.modelAssetPath).not.toContain('/__motion/');
    expect(assets.wasmRoot).not.toContain('/node_modules/');
  });

  it('respects deployment subpath baseUrl', () => {
    const assets = resolveProductionPoseAssets({ baseUrl: '/taeklink/' });
    expect(assets.modelAssetPath).toBe(`/taeklink/game/adventure/motion/${POSE_ASSET_VERSION}/pose.task`);
    expect(assets.wasmRoot).toBe(`/taeklink/game/adventure/motion/${POSE_ASSET_VERSION}/wasm`);
  });

  it('rejects DEV-only overrides for modelAssetPath or wasmRoot', () => {
    expect(() =>
      resolveProductionPoseAssets({ modelAssetPathOverride: '/__motion/pose.task' }),
    ).toThrow(/Unsafe DEV-only/);
    expect(() =>
      resolveProductionPoseAssets({ wasmRootOverride: '/node_modules/@mediapipe/tasks-vision/wasm' }),
    ).toThrow(/Unsafe DEV-only/);
  });
});

describe('camera runtime cleanup (unmount, cancel, visibilitychange)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('stops all MediaStreamTracks, closes PoseDetector, stops session, and clears video.srcObject idempotently', () => {
    const trackStopA = vi.fn();
    const trackStopB = vi.fn();
    const sessionStop = vi.fn();
    const poseClose = vi.fn();

    const sharedStream = {
      getTracks: () => [{ stop: trackStopA }, { stop: trackStopB }],
    } as unknown as MediaStream;

    const video = {
      srcObject: sharedStream,
    } as unknown as HTMLVideoElement;

    const refs = {
      session: { stop: sessionStop, finished: Promise.resolve() },
      pose: { detect: vi.fn(), close: poseClose } as unknown as PoseDetector,
      stream: sharedStream,
      video,
    };

    cleanupCameraRuntimeResources(refs);

    expect(sessionStop).toHaveBeenCalledTimes(1);
    expect(poseClose).toHaveBeenCalledTimes(1);
    expect(trackStopA).toHaveBeenCalledTimes(1);
    expect(trackStopB).toHaveBeenCalledTimes(1);
    expect(video.srcObject).toBeNull();
    expect(refs.session).toBeNull();
    expect(refs.pose).toBeNull();
    expect(refs.stream).toBeNull();

    // Idempotent on second call (e.g., unmount after visibilitychange or cancel)
    cleanupCameraRuntimeResources(refs);
    expect(sessionStop).toHaveBeenCalledTimes(1);
    expect(poseClose).toHaveBeenCalledTimes(1);
    expect(trackStopA).toHaveBeenCalledTimes(1);
    expect(trackStopB).toHaveBeenCalledTimes(1);
  });

  describe('integration with startMotionSession + visibilitychange', () => {
    let trackStop: ReturnType<typeof vi.fn>;
    let getUserMediaMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      trackStop = vi.fn();
      getUserMediaMock = vi.fn(async () => ({
        getTracks: () => [{ stop: trackStop }],
        getVideoTracks: () => [{ getSettings: () => ({ frameRate: 30 }), onended: null }],
      }));

      vi.stubGlobal('isSecureContext', true);
      vi.stubGlobal('navigator', {
        mediaDevices: {
          getUserMedia: getUserMediaMock,
        },
      });
      vi.stubGlobal('document', {
        hidden: false,
        createElement: () => ({
          width: 0,
          height: 0,
          getContext: () => ({ setTransform: vi.fn(), rotate: vi.fn(), drawImage: vi.fn() }),
        }),
      });
    });

    it('requests front camera (facingMode: user) and cleans up tracks + PoseDetector.close() on tab hidden', async () => {
      const poseClose = vi.fn();
      const pose: PoseDetector = {
        detect: (_src, tMs): Frame => ({ t: tMs, aspect: 0.75, people: [], latency: 1 }),
        close: poseClose,
      };

      const video = {
        srcObject: null as unknown,
        readyState: 2,
        videoWidth: 480,
        videoHeight: 640,
        currentTime: 0,
        play: vi.fn(async () => {}),
        requestVideoFrameCallback: vi.fn(() => 1),
        cancelVideoFrameCallback: vi.fn(),
      } as unknown as HTMLVideoElement;

      const session = startMotionSession({
        video,
        config: defaults('raise', 'front'),
        pose,
        facingMode: 'user',
        calibrationMs: 3000,
        onUpdate: () => {},
      });

      await new Promise((r) => setTimeout(r, 15));

      expect(getUserMediaMock).toHaveBeenCalledWith({
        video: { facingMode: 'user' },
        audio: false,
      });

      // Simulate visibilitychange -> document.hidden = true
      cleanupCameraRuntimeResources({
        session,
        pose,
        stream: video.srcObject as MediaStream | null,
        video,
      });
      await session.finished;

      expect(poseClose).toHaveBeenCalledTimes(1);
      expect(trackStop).toHaveBeenCalled();
      expect(video.srcObject).toBeNull();
    });
  });
});
