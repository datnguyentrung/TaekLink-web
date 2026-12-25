import { resolveProductionPoseAssets } from '@/features/game/adventure/motion/production-pose-assets';
import type { PhotoAnalysisRecord } from '../../types';

export type DetectedPhotoPose = Pick<PhotoAnalysisRecord, 'landmarks' | 'worldLandmarks' | 'aspect'>;

export async function detectPhotoPose(blob: Blob): Promise<DetectedPhotoPose | null> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const bitmap = await createImageBitmap(blob);
  try {
    const { wasmRoot, modelAssetPath } = resolveProductionPoseAssets();
    const files = await FilesetResolver.forVisionTasks(wasmRoot);
    const detector = await PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numPoses: 1,
    });
    try {
      const result = detector.detect(bitmap);
      try {
        const landmarks = result.landmarks[0];
        if (!landmarks || landmarks.length < 33) return null;
        return { landmarks, worldLandmarks: result.worldLandmarks[0] ?? null, aspect: bitmap.width / bitmap.height };
      } finally {
        result.close();
      }
    } finally {
      detector.close();
    }
  } finally {
    bitmap.close();
  }
}
