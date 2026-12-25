import {
  cameraErrorMessage,
  openCamera,
  type CameraHandle,
} from '@/features/support/tools/poomsae/pipeline/frame-source-camera';

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

export interface FramingCheckResult {
  bodyOutOfFrame: boolean;
  feetOutOfFrame: boolean;
  message: string | null;
}

/** Enumerate available video input devices after permission has been granted. */
export async function listCameraDevices(): Promise<CameraDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'videoinput')
    .map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label || `Camera ${idx + 1}`,
    }));
}

export async function startPhotoLabCamera(options: {
  deviceId?: string;
  facingMode: 'user' | 'environment';
  width?: number;
  height?: number;
  frameRate?: number;
}): Promise<{ ok: true; handle: CameraHandle } | { ok: false; message: string }> {
  try {
    const handle = await openCamera({
      deviceId: options.deviceId,
      facingMode: options.facingMode,
      width: options.width ?? 1920,
      height: options.height ?? 1080,
      frameRate: options.frameRate ?? 30,
    });
    return { ok: true, handle };
  } catch (err) {
    return { ok: false, message: cameraErrorMessage(err) };
  }
}

export interface ZoomCapability {
  supported: boolean;
  min: number;
  max: number;
  step: number;
}

export function getTrackZoomCapability(handle: CameraHandle | null): ZoomCapability {
  const track = handle?.stream.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== 'function') {
    return { supported: false, min: 1, max: 3, step: 0.1 };
  }
  const caps = track.getCapabilities() as { zoom?: { min?: number; max?: number; step?: number } };
  if (!caps.zoom) {
    return { supported: false, min: 1, max: 3, step: 0.1 };
  }
  return {
    supported: true,
    min: caps.zoom.min ?? 1,
    max: caps.zoom.max ?? 3,
    step: caps.zoom.step ?? 0.1,
  };
}

export async function applyHardwareZoom(handle: CameraHandle | null, zoom: number): Promise<boolean> {
  const track = handle?.stream.getVideoTracks()[0];
  if (!track || typeof track.applyConstraints !== 'function') return false;
  const caps = getTrackZoomCapability(handle);
  if (!caps.supported) return false;
  try {
    const clamped = Math.max(caps.min, Math.min(caps.max, zoom));
    await track.applyConstraints({
      advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
    });
    return true;
  } catch {
    return false;
  }
}

/** Freeze the camera frame so inference and the saved photo use the same pixels. */
export function snapshotVideoFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): boolean {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return false;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.drawImage(video, 0, 0, width, height);
  return true;
}

export async function captureVideoFrameBlob(
  source: HTMLVideoElement | HTMLCanvasElement,
  options: { quality?: number; mimeType?: 'image/jpeg' | 'image/png' | 'image/webp' } = {},
): Promise<{ blob: Blob; width: number; height: number } | null> {
  const canvas = source instanceof HTMLCanvasElement ? source : document.createElement('canvas');
  if (source instanceof HTMLVideoElement && !snapshotVideoFrame(source, canvas)) return null;
  const { width, height } = canvas;
  if (!width || !height) return null;
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), options.mimeType ?? 'image/jpeg', options.quality ?? 0.94),
  );
  return blob ? { blob, width, height } : null;
}

/** Sample average luminance (0..255) on a tiny canvas to warn about low light. */
export function estimateVideoLuminance(video: HTMLVideoElement): number | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  const w = 16;
  const h = 16;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  let sum = 0;
  const count = w * h;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return sum / count;
}

/** Check if essential body or foot landmarks are clipped near frame borders. */
export function checkFraming(
  landmarks: readonly { x: number; y: number; visibility?: number }[] | null,
  requireFeet: boolean,
): FramingCheckResult {
  if (!landmarks || landmarks.length < 33) {
    return { bodyOutOfFrame: false, feetOutOfFrame: false, message: null };
  }
  const margin = 0.02;
  const checkIdx = (idx: number) => {
    const p = landmarks[idx];
    if (!p || (p.visibility ?? 1) < 0.35) return false;
    return p.x < margin || p.x > 1 - margin || p.y < margin || p.y > 1 - margin;
  };
  const bodyOut = [0, 11, 12, 23, 24].some(checkIdx);
  const feetOut = [27, 28, 31, 32].some(checkIdx);

  if (requireFeet && feetOut) {
    return {
      bodyOutOfFrame: bodyOut,
      feetOutOfFrame: true,
      message: 'Bàn chân ra khỏi khung hình — hãy lùi xa thêm.',
    };
  }
  if (bodyOut) {
    return {
      bodyOutOfFrame: true,
      feetOutOfFrame: feetOut,
      message: 'Cơ thể chạm sát mép khung hình.',
    };
  }
  return { bodyOutOfFrame: false, feetOutOfFrame: false, message: null };
}
