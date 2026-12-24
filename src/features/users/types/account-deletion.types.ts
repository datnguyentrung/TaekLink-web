export type AccountDeletionStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'EXCEPTION_REQUIRED'
  | 'COMPLETED';

export type DeletionRequestScope = 'TENANT' | 'PLATFORM';

export type ExceptionOwnerScope = 'TENANT_ADMIN' | 'PLATFORM_OWNER' | null;

export type ResolutionAction = 'RETRY_CLEANUP' | 'CONFIRM_ADMIN_HANDOVER';

export type AccountDeletionStep = {
  stepName: string;
  status: string;
  attemptCount: number;
  lastError: string | null;
  updatedAt: string;
};

export type AccountDeletionRequestSummary = {
  requestId: string;
  requestCode: string;
  status: AccountDeletionStatus;
  requestedAt: string;
  deadlineAt: string;
  completedAt: string | null;
  overdue: boolean;
  exceptionCode: string | null;
  exceptionOwnerScope: ExceptionOwnerScope;
  affectedTenantCount: number;
};

export type AccountDeletionRequestDetail = AccountDeletionRequestSummary & {
  steps: AccountDeletionStep[];
  exceptionDetail: string | null;
};

export type PageResponse<T> = {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

export type ListDeletionRequestsParams = {
  status?: AccountDeletionStatus | '';
  overdueOnly?: boolean;
  scope?: DeletionRequestScope;
  page?: number;
  size?: number;
};

export type ResolveDeletionExceptionPayload = {
  resolutionAction: ResolutionAction;
  note: string;
};
