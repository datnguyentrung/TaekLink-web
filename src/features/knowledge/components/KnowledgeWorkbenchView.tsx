import * as Dialog from '@radix-ui/react-dialog';
import clsx from 'clsx';
import { ExternalLink, FileUp, Pencil, RotateCcw, Search, Send, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { ROUTES, tenantRoutes } from '@/constants/route.constants';
import { normalizeHttpError } from '@/services/http/http.error';
import { knowledgeApi } from '../api/knowledge.api';
import { KNOWLEDGE_FORM_BY_ID } from '../constants/knowledge.constants';
import type {
  KnowledgeFormType,
  KnowledgeItemRecord,
  KnowledgeItemStatus,
} from '../types/knowledge.types';
import { FormField, KnowledgeSectionCard } from './KnowledgeFormControls';
import styles from './knowledge.module.scss';

type StatusVisualMeta = {
  label: string;
  percent: number;
  color: string;
  bgColor: string;
  animated?: boolean;
};

const STATUS_META: Record<KnowledgeItemStatus, StatusVisualMeta> = {
  DRAFT: {
    label: 'Bản nháp (DRAFT)',
    percent: 20,
    color: '#ca8a04',
    bgColor: 'rgba(202, 138, 4, 0.14)',
  },
  PROCESSING: {
    label: 'Đang xử lý (PROCESSING)',
    percent: 50,
    color: '#2563eb',
    bgColor: 'rgba(37, 99, 235, 0.14)',
    animated: true,
  },
  PENDING_REVIEW: {
    label: 'Chờ duyệt (PENDING_REVIEW)',
    percent: 75,
    color: '#ea580c',
    bgColor: 'rgba(234, 88, 12, 0.14)',
  },
  PUBLISHED: {
    label: 'Đã công bố (PUBLISHED)',
    percent: 100,
    color: '#16a34a',
    bgColor: 'rgba(22, 163, 74, 0.14)',
  },
  REJECTED: {
    label: 'Từ chối (REJECTED)',
    percent: 100,
    color: '#dc2626',
    bgColor: 'rgba(220, 38, 38, 0.14)',
  },
  QUARANTINED: {
    label: 'Cách ly (QUARANTINED)',
    percent: 100,
    color: '#9333ea',
    bgColor: 'rgba(147, 51, 234, 0.14)',
  },
};

const SCOPES = [
  { key: 'center_overview', label: 'Giới thiệu' },
  { key: 'admission_onboarding', label: 'Tuyển sinh' },
  { key: 'training_knowledge', label: 'Chuyên môn' },
  { key: 'belt_and_exam', label: 'Cấp đai & Thi' },
  { key: 'tuition_and_discount', label: 'Học phí & Ưu đãi' },
];

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN');
}

function getSourceLabel(item: KnowledgeItemRecord): string {
  if (item.source_type === 'FORM' && item.form_type) {
    const formMeta = KNOWLEDGE_FORM_BY_ID[item.form_type as KnowledgeFormType];
    return formMeta ? `FORM · ${formMeta.shortTitle}` : `FORM · ${item.form_type}`;
  }
  return `${item.source_type} · ${item.scope_key}`;
}

function isValidFormItem(item: KnowledgeItemRecord): boolean {
  return (
    item.source_type === 'FORM' &&
    Boolean(item.form_type && KNOWLEDGE_FORM_BY_ID[item.form_type as KnowledgeFormType])
  );
}

function hasRetryablePublishError(item: KnowledgeItemRecord): boolean {
  return (
    item.source_type === 'FORM' &&
    item.status === 'DRAFT' &&
    Boolean(item.last_error_code || item.last_error_message)
  );
}

export function KnowledgeWorkbenchView() {
  const navigate = useNavigate();
  const { tenantPath = '' } = useParams<{ tenantPath: string }>();
  const catalogPath = tenantPath ? tenantRoutes.knowledgeCatalog(tenantPath) : ROUTES.LOGIN;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<KnowledgeItemRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<KnowledgeItemRecord | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const [composeMode, setComposeMode] = useState<'RICH_TEXT' | 'FAQ'>('RICH_TEXT');
  const [scopeKey, setScopeKey] = useState('center_overview');
  const [titleOrQuestion, setTitleOrQuestion] = useState('');
  const [contentOrAnswer, setContentOrAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadItems = useCallback(
    async (silent = false, query = searchQuery) => {
      if (!silent) setInitialLoading(true);
      try {
        const trimmed = query.trim();
        const data = trimmed
          ? await knowledgeApi.searchItems(trimmed)
          : await knowledgeApi.listItems();
        const sorted = [...data].sort(
          (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
        );
        setItems(sorted);
        setLoadError(null);
        setSelectedItem((prev) =>
          prev ? (sorted.find((it) => it.item_id === prev.item_id) ?? null) : null,
        );
      } catch (err) {
        const message = normalizeHttpError(err, 'Không tải được danh sách tri thức.');
        setLoadError(message);
        if (!silent) {
          toast.error(message);
        }
      } finally {
        if (!silent) setInitialLoading(false);
      }
    },
    [searchQuery],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void loadItems(false, searchQuery), 250);
    return () => window.clearTimeout(timer);
  }, [loadItems, searchQuery]);

  const hasProcessing = items.some((it) => it.status === 'PROCESSING');

  useEffect(() => {
    if (!hasProcessing) return;
    const timer = window.setInterval(() => {
      void loadItems(true);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [hasProcessing, loadItems]);

  const handleComposeSubmit = async () => {
    if (!titleOrQuestion.trim() || !contentOrAnswer.trim() || submitting) return;
    setSubmitting(true);
    try {
      const created =
        composeMode === 'RICH_TEXT'
          ? await knowledgeApi.submitRichText({
              scope_key: scopeKey,
              title: titleOrQuestion.trim(),
              content: contentOrAnswer.trim(),
            })
          : await knowledgeApi.submitFaq({
              scope_key: scopeKey,
              question: titleOrQuestion.trim(),
              answer: contentOrAnswer.trim(),
            });

      toast.success(
        `Đã tạo (${created.status}) · ${created.accepted_facts.length} fact hợp lệ.`,
      );
      setTitleOrQuestion('');
      setContentOrAnswer('');
      await loadItems(true);
    } catch (err) {
      toast.error(normalizeHttpError(err, 'Gửi tri thức thất bại.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = async (file: File) => {
    setSubmitting(true);
    try {
      const created = await knowledgeApi.uploadDocument(
        scopeKey,
        titleOrQuestion.trim() || file.name,
        file,
      );
      toast.success(
        `Đã tải "${file.name}" (${created.status}) · ${created.accepted_facts.length} fact hợp lệ.`,
      );
      await loadItems(true);
    } catch (err) {
      toast.error(normalizeHttpError(err, 'Tải tài liệu thất bại.'));
    } finally {
      setSubmitting(false);
    }
  };

  const runAction = async (
    fn: () => Promise<unknown>,
    successMessage: string,
    closeModal = true,
  ) => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await fn();
      toast.success(successMessage);
      if (closeModal) setSelectedItem(null);
      await loadItems(true);
    } catch (err) {
      toast.error(normalizeHttpError(err, 'Thao tác không thành công.'));
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div style={{ height: '100%', overflowY: 'auto' }}>
      <div className={styles.catalogWrapper}>
        <PageHeader
          title="Quản trị & Duyệt Tri thức"
          subtitle="Soạn thảo tự do, thêm FAQ, tải tài liệu (.docx, .md) và theo dõi tiến trình công bố lên Neo4j GraphRAG."
          onBack={() => navigate(catalogPath)}
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate(catalogPath)}
            >
              Về 9 Form chuẩn
            </Button>
          }
        />

        <div className={styles.formStack}>
          <KnowledgeSectionCard
            title="Soạn nhanh Tri thức / FAQ / Tài liệu"
            subtitle="Gửi qua cổng kiểm duyệt ngữ nghĩa (Semantic Governance Gate)"
          >
            <div className={styles.chipWrap}>
              {(['RICH_TEXT', 'FAQ'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setComposeMode(mode)}
                  className={clsx(
                    styles.selectChip,
                    composeMode === mode && styles.selectChipActive,
                  )}
                >
                  {mode === 'RICH_TEXT'
                    ? 'Soạn tự do (Rich Text)'
                    : 'Thêm Câu hỏi thường gặp (FAQ)'}
                </button>
              ))}
            </div>

            <div className={styles.chipWrap}>
              {SCOPES.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setScopeKey(s.key)}
                  className={clsx(
                    styles.selectChip,
                    scopeKey === s.key && styles.selectChipActive,
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <FormField
              label={
                composeMode === 'RICH_TEXT'
                  ? 'Tiêu đề nội dung *'
                  : 'Câu hỏi thường gặp *'
              }
              placeholder={
                composeMode === 'RICH_TEXT'
                  ? 'VD: Hướng dẫn chuẩn bị trước kỳ thi lên đai'
                  : 'VD: Học phí lớp Taekwondo trẻ em bao nhiêu?'
              }
              value={titleOrQuestion}
              onChangeText={setTitleOrQuestion}
            />
            <FormField
              label={
                composeMode === 'RICH_TEXT' ? 'Nội dung tri thức *' : 'Câu trả lời *'
              }
              placeholder="Nhập nội dung chi tiết..."
              value={contentOrAnswer}
              onChangeText={setContentOrAnswer}
              multiline
            />

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <Button
                variant="primary"
                disabled={submitting || !titleOrQuestion.trim() || !contentOrAnswer.trim()}
                leftIcon={submitting ? <Spinner size={16} /> : <Send size={16} />}
                onClick={() => void handleComposeSubmit()}
              >
                Gửi kiểm tra quản trị
              </Button>
              <Button
                variant="secondary"
                disabled={submitting}
                leftIcon={<FileUp size={16} />}
                onClick={() => fileInputRef.current?.click()}
              >
                Tải lên tài liệu (.docx, .md, .txt)
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".docx,.md,.txt"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileChange(file);
                  e.target.value = '';
                }}
              />
            </div>
          </KnowledgeSectionCard>

          <KnowledgeSectionCard
            title="Danh sách Tri thức"
            subtitle="Nhấn vào từng dòng để xem chi tiết và thực hiện thao tác theo trạng thái"
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 14,
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid var(--border-color, #e2e8f0)',
                backgroundColor: 'var(--surface-color, #ffffff)',
              }}
            >
              <Search size={16} style={{ opacity: 0.6, flexShrink: 0 }} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kiếm theo tiêu đề, nội dung, phạm vi..."
                aria-label="Tìm kiếm tri thức"
                style={{
                  flex: 1,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  fontSize: 14,
                  color: 'inherit',
                }}
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    padding: 2,
                    opacity: 0.65,
                  }}
                >
                  <X size={15} />
                </button>
              ) : null}
            </div>

            {initialLoading ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 36 }}>
                <Spinner size={28} />
              </div>
            ) : loadError ? (
              <EmptyState
                title="Không tải được danh sách tri thức"
                description={loadError}
                action={
                  <Button variant="secondary" size="sm" onClick={() => void loadItems(false)}>
                    Thử tải lại
                  </Button>
                }
              />
            ) : items.length === 0 ? (
              searchQuery.trim() ? (
                <EmptyState
                  title="Không tìm thấy mục tri thức phù hợp"
                  description={`Không có kết quả nào khớp với "${searchQuery.trim()}".`}
                  action={
                    <Button variant="secondary" size="sm" onClick={() => setSearchQuery('')}>
                      Xóa tìm kiếm
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  title="Chưa có mục tri thức nào"
                  description="Khi bạn gửi bất kỳ form nào trong 9 biểu mẫu Tri thức hoặc soạn nhanh ở trên, bản ghi sẽ xuất hiện tại đây."
                />
              )
            ) : (
              <div className={styles.workbenchList}>
                {items.map((item) => {
                  const meta = STATUS_META[item.status] ?? STATUS_META.DRAFT;
                  return (
                    <button
                      key={item.item_id}
                      type="button"
                      className={styles.workbenchRow}
                      onClick={() => setSelectedItem(item)}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className={styles.workbenchRowTitle}>{item.title}</div>
                        <div className={styles.workbenchRowMeta}>
                          v{item.version} · {item.scope_key}
                        </div>
                      </div>

                      <div className={styles.workbenchRowMeta}>{getSourceLabel(item)}</div>

                      <div className={styles.workbenchRowMeta}>
                        {formatDateTime(item.updated_at)}
                      </div>

                      <div className={styles.progressWrap}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span
                            className={styles.statusPill}
                            style={{ color: meta.color, backgroundColor: meta.bgColor }}
                          >
                            {meta.label}
                          </span>
                          <span style={{ fontSize: 11.5, fontWeight: 700, color: meta.color }}>
                            {meta.percent}%
                          </span>
                        </div>
                        <div className={styles.progressTrack}>
                          <div
                            className={clsx(
                              styles.progressFill,
                              meta.animated && styles.progressFillProcessing,
                            )}
                            style={{
                              width: `${meta.percent}%`,
                              backgroundColor: meta.color,
                            }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </KnowledgeSectionCard>
        </div>
      </div>

      <Dialog.Root
        open={Boolean(selectedItem)}
        onOpenChange={(open) => {
          if (!open && !busyAction) setSelectedItem(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className={styles.modalOverlay} />
          {selectedItem ? (
            <Dialog.Content className={styles.modalContent}>
              <div className={styles.modalHeader}>
                <div>
                  <Dialog.Title className={styles.modalTitle}>
                    {selectedItem.title}
                  </Dialog.Title>
                  <div style={{ marginTop: 6 }}>
                    <span
                      className={styles.statusPill}
                      style={{
                        color: (STATUS_META[selectedItem.status] ?? STATUS_META.DRAFT).color,
                        backgroundColor: (STATUS_META[selectedItem.status] ?? STATUS_META.DRAFT)
                          .bgColor,
                      }}
                    >
                      {(STATUS_META[selectedItem.status] ?? STATUS_META.DRAFT).label}
                    </span>
                  </div>
                </div>
                <Dialog.Close asChild>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label="Đóng"
                    disabled={busyAction}
                  >
                    <X size={16} />
                  </Button>
                </Dialog.Close>
              </div>

              <div className={styles.modalGrid}>
                <div>
                  <div className={styles.modalFieldLabel}>Loại nguồn</div>
                  <div className={styles.modalFieldValue}>{selectedItem.source_type}</div>
                </div>
                <div>
                  <div className={styles.modalFieldLabel}>Form / Scope</div>
                  <div className={styles.modalFieldValue}>
                    {selectedItem.form_type
                      ? `${selectedItem.form_type} (${selectedItem.scope_key})`
                      : selectedItem.scope_key}
                  </div>
                </div>
                <div>
                  <div className={styles.modalFieldLabel}>Phiên bản</div>
                  <div className={styles.modalFieldValue}>v{selectedItem.version}</div>
                </div>
                <div>
                  <div className={styles.modalFieldLabel}>Thống kê Fact</div>
                  <div className={styles.modalFieldValue}>
                    Hợp lệ: {selectedItem.accepted_facts.length} · Bị loại:{' '}
                    {selectedItem.rejected_facts.length} · Mâu thuẫn:{' '}
                    {selectedItem.conflicts.length}
                  </div>
                </div>
                <div>
                  <div className={styles.modalFieldLabel}>Tạo lúc</div>
                  <div className={styles.modalFieldValue}>
                    {formatDateTime(selectedItem.created_at)}
                  </div>
                </div>
                <div>
                  <div className={styles.modalFieldLabel}>Cập nhật lúc</div>
                  <div className={styles.modalFieldValue}>
                    {formatDateTime(selectedItem.updated_at)}
                  </div>
                </div>
              </div>

              <div>
                <div className={styles.modalFieldLabel}>Nội dung tóm tắt</div>
                <p
                  style={{
                    fontSize: 13.5,
                    color: 'var(--text-primary)',
                    lineHeight: 1.55,
                    marginTop: 4,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {selectedItem.raw_text}
                </p>
              </div>

              {selectedItem.rejection_reason || selectedItem.last_error_message ? (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    backgroundColor: 'rgba(220, 38, 38, 0.08)',
                    border: '1px solid rgba(220, 38, 38, 0.25)',
                    fontSize: 13,
                    color: '#b91c1c',
                  }}
                >
                  <strong>Lý do / Lỗi: </strong>
                  {selectedItem.last_error_message || selectedItem.rejection_reason}
                </div>
              ) : null}

              <div className={styles.modalActions}>
                {isValidFormItem(selectedItem) ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyAction}
                    leftIcon={<ExternalLink size={15} />}
                    onClick={() => {
                      const formType = selectedItem.form_type as string;
                      setSelectedItem(null);
                      navigate(tenantPath ? tenantRoutes.knowledgeForm(tenantPath, formType) : ROUTES.LOGIN);
                    }}
                  >
                    Chi tiết
                  </Button>
                ) : null}

                {isValidFormItem(selectedItem) ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busyAction}
                    leftIcon={<Pencil size={15} />}
                    onClick={() => {
                      const formType = selectedItem.form_type as string;
                      const id = selectedItem.item_id;
                      setSelectedItem(null);
                      navigate(tenantPath
                        ? `${tenantRoutes.knowledgeForm(tenantPath, formType)}?itemId=${encodeURIComponent(id)}`
                        : ROUTES.LOGIN);
                    }}
                  >
                    Sửa
                  </Button>
                ) : null}

                {hasRetryablePublishError(selectedItem) ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busyAction}
                    leftIcon={busyAction ? <Spinner size={14} /> : <RotateCcw size={15} />}
                    onClick={() =>
                      void runAction(
                        () => knowledgeApi.retryFormItem(selectedItem.item_id),
                        'Đã đưa bản ghi vào hàng đợi công bố lại lên Neo4j.',
                      )
                    }
                  >
                    Thử lại
                  </Button>
                ) : null}

                {selectedItem.source_type !== 'FORM' && selectedItem.status === 'DRAFT' ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busyAction}
                    onClick={() =>
                      void runAction(
                        () =>
                          knowledgeApi.transitionLocalOrRemote(
                            selectedItem.item_id,
                            'submit',
                            'PENDING_REVIEW',
                          ),
                        'Đã chuyển sang Chờ duyệt.',
                      )
                    }
                  >
                    Gửi duyệt
                  </Button>
                ) : null}

                {selectedItem.status === 'PENDING_REVIEW' ? (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busyAction}
                      onClick={() =>
                        void runAction(
                          () =>
                            knowledgeApi.transitionLocalOrRemote(
                              selectedItem.item_id,
                              'publish',
                              'PUBLISHED',
                            ),
                          'Đã duyệt và công bố tri thức lên Neo4j.',
                        )
                      }
                    >
                      Duyệt & Công bố
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busyAction}
                      onClick={() =>
                        void runAction(
                          () =>
                            knowledgeApi.transitionLocalOrRemote(
                              selectedItem.item_id,
                              'reject',
                              'REJECTED',
                              { reason: 'Không đạt yêu cầu kiểm duyệt' },
                            ),
                          'Đã từ chối mục tri thức.',
                        )
                      }
                    >
                      Từ chối
                    </Button>
                  </>
                ) : null}

                {selectedItem.status === 'PROCESSING' ? (
                  <span style={{ fontSize: 13, color: '#2563eb', fontWeight: 600 }}>
                    Đang kiểm tra và công bố lên Neo4j…
                  </span>
                ) : null}

                {selectedItem.status !== 'PROCESSING' ? (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={busyAction}
                    leftIcon={<Trash2 size={15} />}
                    onClick={() => {
                      if (
                        !window.confirm(
                          'Bạn có chắc chắn muốn xóa mục tri thức này khỏi hệ thống và Neo4j?',
                        )
                      ) {
                        return;
                      }
                      void runAction(
                        () => knowledgeApi.deleteItem(selectedItem.item_id),
                        'Đã xóa mục tri thức khỏi hệ thống.',
                      );
                    }}
                  >
                    Xóa
                  </Button>
                ) : null}
              </div>
            </Dialog.Content>
          ) : null}
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
