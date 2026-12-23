// Is there a graphics processor the browser can really use for the pose model?

export type GpuProbe = { ok: true; name: string } | { ok: false; reason: string; detail?: string };

/** The model could not run on the GPU. `message` is a sentence for the user, `detail` the technical cause. */
export class GpuUnavailableError extends Error {
  readonly detail: string | undefined;
  constructor(reason: string, detail?: string) {
    super(reason);
    this.name = 'GpuUnavailableError';
    this.detail = detail;
  }
}

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render/i;

export function probeGpu(): GpuProbe {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) {
    return { ok: false, reason: 'Không tìm thấy GPU dùng được: trình duyệt không mở được WebGL2. Có thể tăng tốc phần cứng đang tắt hoặc trình điều khiển đồ họa bị chặn.' };
  }
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (SOFTWARE_RENDERER.test(name)) {
    return { ok: false, reason: 'Không tìm thấy GPU thật: trình duyệt đang dựng đồ họa bằng phần mềm (chạy trên CPU).', detail: name };
  }
  return { ok: true, name };
}
