import type {
  AccountDeletionRequestSummary,
  AccountDeletionStatus,
  ExceptionOwnerScope,
  PageResponse,
} from '../types/account-deletion.types';

export const USER_PERMISSIONS = {
  READ: 'USER_READ',
  DELETE: 'USER_DELETE',
  PLATFORM_DELETION_MANAGE: 'PLATFORM_DELETION_MANAGE',
  PLATFORM_OWNER_MANAGE: 'PLATFORM_OWNER_MANAGE',
  TENANT_MANAGE: 'TENANT_MANAGE',
} as const;

export function hasPermission(
  permissions: readonly string[] | undefined | null,
  permission: string,
): boolean {
  if (!permissions || permissions.length === 0) return false;
  return permissions.includes(permission);
}

export function canViewDeletionRequests(
  permissions: readonly string[] | undefined | null,
): boolean {
  return hasPermission(permissions, USER_PERMISSIONS.READ);
}

export function canResolveDeletionExceptions(
  permissions: readonly string[] | undefined | null,
): boolean {
  return hasPermission(permissions, USER_PERMISSIONS.DELETE);
}

export function canAccessPlatformDeletionScope(
  permissions: readonly string[] | undefined | null,
): boolean {
  return (
    hasPermission(permissions, USER_PERMISSIONS.PLATFORM_DELETION_MANAGE) ||
    hasPermission(permissions, USER_PERMISSIONS.PLATFORM_OWNER_MANAGE) ||
    hasPermission(permissions, USER_PERMISSIONS.TENANT_MANAGE)
  );
}

/**
 * Completed requests MUST NEVER be flagged as overdue, even if completedAt > deadlineAt
 * or if the current clock is past deadlineAt.
 */
export function isDeletionRequestOverdue(
  item: Pick<AccountDeletionRequestSummary, 'status' | 'deadlineAt' | 'overdue'>,
  nowMs: number = Date.now(),
): boolean {
  if (item.status === 'COMPLETED') {
    return false;
  }
  if (typeof item.overdue === 'boolean') {
    return item.overdue;
  }
  const deadlineMs = Date.parse(item.deadlineAt);
  if (Number.isNaN(deadlineMs)) {
    return false;
  }
  return nowMs > deadlineMs;
}

export function getDeletionStatusLabel(status: AccountDeletionStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Chờ xử lý';
    case 'IN_PROGRESS':
      return 'Đang xử lý';
    case 'EXCEPTION_REQUIRED':
      return 'Cần xử lý ngoại lệ';
    case 'COMPLETED':
      return 'Hoàn tất';
    default:
      return status;
  }
}

export function getDeletionStatusTone(
  status: AccountDeletionStatus,
): 'brand' | 'success' | 'neutral' {
  switch (status) {
    case 'COMPLETED':
      return 'success';
    case 'EXCEPTION_REQUIRED':
      return 'brand';
    default:
      return 'neutral';
  }
}

export function getExceptionOwnerScopeLabel(scope: ExceptionOwnerScope): string {
  if (scope === 'PLATFORM_OWNER') return 'Chủ nền tảng';
  if (scope === 'TENANT_ADMIN') return 'Quản trị trung tâm';
  return '—';
}

export function formatDeletionTimestamp(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

type RawPagePayload<T> = {
  items?: T[];
  content?: T[];
  page?: number;
  number?: number;
  size?: number;
  totalElements?: number;
  totalPages?: number;
  data?: RawPagePayload<T>;
};

export function normalizePageResponse<T>(
  raw: RawPagePayload<T> | null | undefined,
  fallbackPage = 0,
  fallbackSize = 20,
): PageResponse<T> {
  const payload = raw?.data && !raw.items && !raw.content ? raw.data : raw;
  const items = Array.isArray(payload?.items)
    ? payload.items
    : Array.isArray(payload?.content)
      ? payload.content
      : [];
  const page = typeof payload?.page === 'number'
    ? payload.page
    : typeof payload?.number === 'number'
      ? payload.number
      : fallbackPage;
  const size = typeof payload?.size === 'number' ? payload.size : fallbackSize;
  const totalElements =
    typeof payload?.totalElements === 'number' ? payload.totalElements : items.length;
  const totalPages =
    typeof payload?.totalPages === 'number'
      ? payload.totalPages
      : Math.max(1, Math.ceil(totalElements / Math.max(1, size)));

  return {
    items,
    page,
    size,
    totalElements,
    totalPages,
  };
}
