import { isAxiosError } from 'axios';
import type { ApiErrorPayload } from '@/types/api.types';

function extractErrorsList(errors: ApiErrorPayload['errors']): string | null {
  if (!errors) return null;
  if (Array.isArray(errors)) {
    const msgs = errors
      .map((item) => (typeof item === 'string' ? item : item?.message))
      .filter((m): m is string => Boolean(m));
    return msgs.length > 0 ? msgs.join('\n') : null;
  }
  if (typeof errors === 'object') {
    const msgs = Object.values(errors)
      .flatMap((v) => (Array.isArray(v) ? v : [v]))
      .filter((v): v is string => typeof v === 'string');
    return msgs.length > 0 ? msgs.join('\n') : null;
  }
  return null;
}

function extractDetail(detail: unknown): string | null {
  if (typeof detail === 'string' && detail.trim()) return detail.trim();
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((item) =>
        typeof item === 'string'
          ? item
          : item && typeof item === 'object' && 'msg' in item
            ? String((item as { msg: unknown }).msg)
            : null,
      )
      .filter((m): m is string => Boolean(m && m.trim()));
    return msgs.length > 0 ? msgs.join('\n') : null;
  }
  return null;
}

function parseErrorPayload(raw: unknown): (ApiErrorPayload & { detail?: unknown }) | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (parsed && typeof parsed === 'object') {
          return parsed as ApiErrorPayload & { detail?: unknown };
        }
      } catch {
        // Not valid JSON; fall through to raw string handling.
      }
    }
    return null;
  }
  if (typeof raw === 'object') {
    return raw as ApiErrorPayload & { detail?: unknown };
  }
  return null;
}

export function normalizeHttpError(
  error: unknown,
  fallbackMessage = 'Đã có lỗi xảy ra. Vui lòng thử lại.',
): string {
  if (isAxiosError(error)) {
    if (!error.response) {
      return 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng hoặc cấu hình API.';
    }
    const rawData = error.response.data as unknown;
    const data = parseErrorPayload(rawData);
    if (data) {
      const detailMsg = extractDetail(data.detail);
      if (detailMsg) return detailMsg;
      const validationMsg = extractErrorsList(data.errors);
      if (validationMsg) return validationMsg;
      if (typeof data.message === 'string' && data.message.trim()) return data.message;
      if (typeof data.error === 'string' && data.error.trim()) return data.error;
    }
    if (typeof rawData === 'string' && rawData.trim()) return rawData;
    if (error.response.status === 401) {
      return 'Thông tin đăng nhập không chính xác hoặc phiên đã hết hạn.';
    }
    if (error.response.status === 403) {
      return 'Tài khoản không có quyền thực hiện thao tác này.';
    }
    return fallbackMessage;
  }
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  return fallbackMessage;
}
