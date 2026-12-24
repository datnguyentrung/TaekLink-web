import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Clock,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { useAuthStore } from '@/features/auth';
import { accountDeletionApi } from '../api/account-deletion.api';
import type {
  AccountDeletionRequestSummary,
  AccountDeletionStatus,
  DeletionRequestScope,
  ResolutionAction,
} from '../types/account-deletion.types';
import {
  canAccessPlatformDeletionScope,
  canResolveDeletionExceptions,
  canViewDeletionRequests,
  formatDeletionTimestamp,
  getDeletionStatusLabel,
  getDeletionStatusTone,
  getExceptionOwnerScopeLabel,
  isDeletionRequestOverdue,
} from '../utils/account-deletion.utils';
import styles from './AccountDeletionRequests.module.scss';

const STATUS_OPTIONS: Array<{ value: AccountDeletionStatus | ''; label: string }> = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'PENDING', label: 'Chờ xử lý' },
  { value: 'IN_PROGRESS', label: 'Đang xử lý' },
  { value: 'EXCEPTION_REQUIRED', label: 'Cần xử lý ngoại lệ' },
  { value: 'COMPLETED', label: 'Hoàn tất' },
];

const RESOLUTION_ACTIONS: Array<{ value: ResolutionAction; label: string }> = [
  { value: 'RETRY_CLEANUP', label: 'Thử lại dọn dữ liệu (RETRY_CLEANUP)' },
  {
    value: 'CONFIRM_ADMIN_HANDOVER',
    label: 'Xác nhận bàn giao quản trị (CONFIRM_ADMIN_HANDOVER)',
  },
];

const PAGE_SIZE = 20;

export function AccountDeletionRequestsView() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeTenant = useAuthStore((state) => state.activeTenant);

  const permissions = user?.permissions ?? [];
  const canView = canViewDeletionRequests(permissions);
  const canResolve = canResolveDeletionExceptions(permissions);
  const canUsePlatformScope = canAccessPlatformDeletionScope(permissions);

  const [scope, setScope] = useState<DeletionRequestScope>('TENANT');
  const [statusFilter, setStatusFilter] = useState<AccountDeletionStatus | ''>('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [resolutionAction, setResolutionAction] =
    useState<ResolutionAction>('RETRY_CLEANUP');
  const [resolutionNote, setResolutionNote] = useState('');

  const effectiveScope: DeletionRequestScope = canUsePlatformScope ? scope : 'TENANT';

  const listQuery = useQuery({
    queryKey: [
      'account-deletion-requests',
      activeTenant?.tenantId ?? 'none',
      effectiveScope,
      statusFilter,
      overdueOnly,
      page,
    ],
    queryFn: () =>
      accountDeletionApi.list({
        scope: effectiveScope,
        status: statusFilter,
        overdueOnly,
        page,
        size: PAGE_SIZE,
      }),
    enabled: canView,
  });

  const detailQuery = useQuery({
    queryKey: ['account-deletion-request-detail', selectedRequestId],
    queryFn: () => accountDeletionApi.getDetail(selectedRequestId!),
    enabled: canView && Boolean(selectedRequestId),
  });

  const resolveMutation = useMutation({
    mutationFn: (payload: {
      requestId: string;
      resolutionAction: ResolutionAction;
      note: string;
    }) =>
      accountDeletionApi.resolveException(payload.requestId, {
        resolutionAction: payload.resolutionAction,
        note: payload.note,
      }),
    onSuccess: () => {
      toast.success('Đã gửi xử lý ngoại lệ yêu cầu xoá tài khoản.');
      setResolutionNote('');
      void queryClient.invalidateQueries({ queryKey: ['account-deletion-requests'] });
      if (selectedRequestId) {
        void queryClient.invalidateQueries({
          queryKey: ['account-deletion-request-detail', selectedRequestId],
        });
      }
    },
    onError: (err: unknown) => {
      const message =
        err instanceof Error ? err.message : 'Không thể xử lý ngoại lệ. Vui lòng thử lại.';
      toast.error(message);
    },
  });

  if (!canView) {
    return (
      <div className={styles.page}>
        <div className={styles.tableCard}>
          <div className={styles.stateBox}>
            <ShieldAlert size={36} color="var(--brand-primary)" />
            <strong>Không có quyền truy cập</strong>
            <span>
              Tài khoản của bạn cần quyền <code>USER_READ</code> để xem danh sách yêu cầu xoá
              tài khoản.
            </span>
          </div>
        </div>
      </div>
    );
  }

  const pageData = listQuery.data;
  const items = pageData?.items ?? [];

  const handleOpenDetail = (item: AccountDeletionRequestSummary) => {
    setSelectedRequestId(item.requestId);
    setResolutionAction('RETRY_CLEANUP');
    setResolutionNote('');
  };

  const handleResolveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequestId) return;
    resolveMutation.mutate({
      requestId: selectedRequestId,
      resolutionAction,
      note: resolutionNote.trim(),
    });
  };

  const detail = detailQuery.data;
  const detailOverdue = detail ? isDeletionRequestOverdue(detail) : false;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>
            <Users size={22} color="var(--brand-primary)" />
            <span>Quản lý người dùng · Yêu cầu xoá tài khoản</span>
          </h1>
          <p className={styles.subtitle}>
            Theo dõi yêu cầu xoá tài khoản (SLA tối đa 7 ngày lịch) và xử lý các ngoại lệ kỹ thuật
            hoặc bàn giao quản trị.
          </p>
        </div>

        <div className={styles.headerActions}>
          {canUsePlatformScope ? (
            <div className={styles.scopeSwitch} role="tablist" aria-label="Phạm vi xem yêu cầu">
              <button
                type="button"
                role="tab"
                aria-selected={effectiveScope === 'TENANT'}
                className={`${styles.scopeBtn} ${effectiveScope === 'TENANT' ? styles.scopeBtnActive : ''}`}
                onClick={() => {
                  setScope('TENANT');
                  setPage(0);
                }}
              >
                Trung tâm hiện tại
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveScope === 'PLATFORM'}
                className={`${styles.scopeBtn} ${effectiveScope === 'PLATFORM' ? styles.scopeBtnActive : ''}`}
                onClick={() => {
                  setScope('PLATFORM');
                  setPage(0);
                }}
              >
                Toàn nền tảng
              </button>
            </div>
          ) : null}

          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw size={14} />}
            onClick={() => void listQuery.refetch()}
            disabled={listQuery.isFetching}
          >
            Làm mới
          </Button>
        </div>
      </header>

      <section className={styles.toolbar} aria-label="Bộ lọc yêu cầu xoá tài khoản">
        <div className={styles.filterGroup}>
          <select
            className={styles.select}
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as AccountDeletionStatus | '');
              setPage(0);
            }}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value || 'ALL'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => {
                setOverdueOnly(e.target.checked);
                setPage(0);
              }}
            />
            <span>Chỉ hiện quá hạn (chưa hoàn tất)</span>
          </label>
        </div>

        <div className={styles.metaCount}>
          Tổng cộng: <strong>{pageData?.totalElements ?? 0}</strong> yêu cầu
        </div>
      </section>

      <section className={styles.tableCard}>
        {listQuery.isLoading ? (
          <div className={styles.stateBox}>
            <Spinner />
            <span>Đang tải danh sách yêu cầu xoá tài khoản...</span>
          </div>
        ) : listQuery.isError ? (
          <div className={styles.stateBox}>
            <AlertTriangle size={32} color="#dc2626" />
            <strong>Không tải được danh sách yêu cầu</strong>
            <span>
              {listQuery.error instanceof Error
                ? listQuery.error.message
                : 'Đã có lỗi xảy ra khi kết nối máy chủ.'}
            </span>
            <Button variant="secondary" size="sm" onClick={() => void listQuery.refetch()}>
              Thử lại
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className={styles.stateBox}>
            <Users size={32} />
            <strong>Chưa có yêu cầu xoá tài khoản nào</strong>
            <span>Không có yêu cầu nào khớp với bộ lọc hiện tại.</span>
          </div>
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Mã yêu cầu</th>
                    <th>Thời điểm tiếp nhận</th>
                    <th>Hạn xử lý (tối đa 7 ngày)</th>
                    <th>Trạng thái</th>
                    <th>Ngoại lệ</th>
                    <th>Số trung tâm</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const overdue = isDeletionRequestOverdue(item);
                    return (
                      <tr key={item.requestId}>
                        <td data-label="Mã yêu cầu">
                          <div className={styles.codeCell}>
                            <span className={styles.requestCode}>{item.requestCode}</span>
                            <span className={styles.requestId}>{item.requestId}</span>
                          </div>
                        </td>
                        <td data-label="Tiếp nhận">{formatDeletionTimestamp(item.requestedAt)}</td>
                        <td data-label="Hạn xử lý">{formatDeletionTimestamp(item.deadlineAt)}</td>
                        <td data-label="Trạng thái">
                          <div className={styles.statusCell}>
                            <Badge tone={getDeletionStatusTone(item.status)}>
                              {getDeletionStatusLabel(item.status)}
                            </Badge>
                            {overdue ? (
                              <span className={styles.overdueTag}>
                                <Clock size={12} />
                                Quá hạn
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td data-label="Ngoại lệ">
                          {item.exceptionCode ? (
                            <div className={styles.exceptionCell}>
                              <span className={styles.exceptionCode}>{item.exceptionCode}</span>
                              <span className={styles.exceptionOwner}>
                                {getExceptionOwnerScopeLabel(item.exceptionOwnerScope)}
                              </span>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td data-label="Số trung tâm">{item.affectedTenantCount}</td>
                        <td>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleOpenDetail(item)}
                          >
                            Chi tiết
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className={styles.pagination}>
              <span>
                Trang {(pageData?.page ?? 0) + 1} / {Math.max(1, pageData?.totalPages ?? 1)}
              </span>
              <div className={styles.paginationButtons}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  Trước
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!pageData || page + 1 >= pageData.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Sau
                </Button>
              </div>
            </div>
          </>
        )}
      </section>

      <Modal
        isOpen={Boolean(selectedRequestId)}
        title={
          detail
            ? `Chi tiết yêu cầu xoá · ${detail.requestCode}`
            : 'Chi tiết yêu cầu xoá tài khoản'
        }
        onClose={() => setSelectedRequestId(null)}
        size="lg"
      >
        {detailQuery.isLoading ? (
          <div className={styles.stateBox}>
            <Spinner />
            <span>Đang tải chi tiết yêu cầu...</span>
          </div>
        ) : detailQuery.isError || !detail ? (
          <div className={styles.stateBox}>
            <AlertTriangle size={28} color="#dc2626" />
            <span>Không thể tải chi tiết yêu cầu xoá tài khoản.</span>
            <Button variant="secondary" size="sm" onClick={() => void detailQuery.refetch()}>
              Thử lại
            </Button>
          </div>
        ) : (
          <div className={styles.detailStack}>
            <div className={styles.detailGrid}>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Mã yêu cầu</span>
                <span className={styles.detailValue}>{detail.requestCode}</span>
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>ID hệ thống</span>
                <span className={styles.detailValue}>{detail.requestId}</span>
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Trạng thái</span>
                <div className={styles.statusCell}>
                  <Badge tone={getDeletionStatusTone(detail.status)}>
                    {getDeletionStatusLabel(detail.status)}
                  </Badge>
                  {detailOverdue ? (
                    <span className={styles.overdueTag}>
                      <Clock size={12} />
                      Quá hạn
                    </span>
                  ) : null}
                </div>
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Tiếp nhận lúc</span>
                <span className={styles.detailValue}>
                  {formatDeletionTimestamp(detail.requestedAt)}
                </span>
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Hạn xử lý (≤ 7 ngày)</span>
                <span className={styles.detailValue}>
                  {formatDeletionTimestamp(detail.deadlineAt)}
                </span>
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Hoàn tất lúc</span>
                <span className={styles.detailValue}>
                  {formatDeletionTimestamp(detail.completedAt)}
                </span>
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Số trung tâm ảnh hưởng</span>
                <span className={styles.detailValue}>{detail.affectedTenantCount}</span>
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Phạm vi xử lý ngoại lệ</span>
                <span className={styles.detailValue}>
                  {getExceptionOwnerScopeLabel(detail.exceptionOwnerScope)}
                </span>
              </div>
            </div>

            {detail.exceptionCode || detail.exceptionDetail ? (
              <div className={styles.exceptionBox}>
                <div className={styles.exceptionTitle}>
                  <AlertTriangle size={16} />
                  <span>Ngoại lệ: {detail.exceptionCode ?? 'EXCEPTION_REQUIRED'}</span>
                </div>
                <div>{detail.exceptionDetail ?? 'Không có mô tả chi tiết bổ sung.'}</div>
              </div>
            ) : null}

            <div>
              <h3 style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 700 }}>
                Tiến trình thực thi ({detail.steps?.length ?? 0} bước)
              </h3>
              {detail.steps && detail.steps.length > 0 ? (
                <div className={styles.stepsList}>
                  {detail.steps.map((step) => (
                    <div key={step.stepName} className={styles.stepRow}>
                      <div>
                        <strong>{step.stepName}</strong> · Lần thử: {step.attemptCount}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Badge
                          tone={
                            step.status === 'COMPLETED'
                              ? 'success'
                              : step.status === 'FAILED'
                                ? 'brand'
                                : 'neutral'
                          }
                        >
                          {step.status}
                        </Badge>
                        <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          {formatDeletionTimestamp(step.updatedAt)}
                        </span>
                      </div>
                      {step.lastError ? (
                        <div className={styles.stepError}>{step.lastError}</div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  Chưa có bước thực thi nào được ghi nhận.
                </div>
              )}
            </div>

            {detail.status === 'EXCEPTION_REQUIRED' && canResolve ? (
              <form className={styles.resolveForm} onSubmit={handleResolveSubmit}>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Xử lý ngoại lệ</h3>
                <label className={styles.formLabel}>
                  Hành động xử lý
                  <select
                    className={styles.select}
                    value={resolutionAction}
                    onChange={(e) => setResolutionAction(e.target.value as ResolutionAction)}
                  >
                    {RESOLUTION_ACTIONS.map((action) => (
                      <option key={action.value} value={action.value}>
                        {action.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.formLabel}>
                  Ghi chú xử lý
                  <textarea
                    className={styles.textarea}
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Nhập ghi chú xác nhận bàn giao hoặc lý do thử lại..."
                    required
                  />
                </label>

                <div className={styles.resolveActions}>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedRequestId(null)}
                  >
                    Đóng
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={resolveMutation.isPending || !resolutionNote.trim()}
                  >
                    {resolveMutation.isPending ? 'Đang gửi...' : 'Xác nhận xử lý ngoại lệ'}
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        )}
      </Modal>
    </div>
  );
}
