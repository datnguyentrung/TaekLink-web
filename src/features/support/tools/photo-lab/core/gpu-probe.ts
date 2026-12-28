export interface GpuInfo {
  available: boolean;
  renderer: string;
  vendor: string | null;
  reason?: string;
}

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render/i;

export function probeBrowserGpu(): GpuInfo {
  if (typeof document === 'undefined') {
    return {
      available: false,
      renderer: 'Không khả dụng',
      vendor: null,
      reason: 'Không có môi trường trình duyệt để kiểm tra GPU.',
    };
  }

  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl) {
    return {
      available: false,
      renderer: 'Không hỗ trợ WebGL2',
      vendor: null,
      reason: 'Trình duyệt chưa bật WebGL2 hoặc tăng tốc phần cứng.',
    };
  }

  const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(
    gl.getParameter(debugInfo ? debugInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || 'Unknown GPU',
  );
  const vendorParam = gl.getParameter(debugInfo ? debugInfo.UNMASKED_VENDOR_WEBGL : gl.VENDOR);
  const vendor = vendorParam ? String(vendorParam) : null;

  gl.getExtension('WEBGL_lose_context')?.loseContext();

  if (SOFTWARE_RENDERER.test(renderer)) {
    return {
      available: false,
      renderer,
      vendor,
      reason: 'Trình duyệt đang dựng đồ họa bằng phần mềm (CPU).',
    };
  }

  return {
    available: true,
    renderer,
    vendor,
  };
}
