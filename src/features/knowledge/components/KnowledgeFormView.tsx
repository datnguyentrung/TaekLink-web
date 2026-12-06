import { Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { ROUTES, tenantRoutes } from '@/constants/route.constants';
import { selectCurrentTenantId, useAuthStore } from '@/features/auth';
import { normalizeHttpError } from '@/services/http/http.error';
import { knowledgeApi } from '../api/knowledge.api';
import { KNOWLEDGE_FORM_BY_ID } from '../constants/knowledge.constants';
import {
  clearLocalFormData,
  getFormDraftBucket,
  resolveLocalFallback,
  saveEditingDraft,
  saveLastSubmitted,
  saveRemotePublishedSnapshot,
  type KnowledgeFormRecoverySource,
} from '../stores/knowledge-form-draft.store';
import { markKnowledgeFormCompleted } from '../stores/knowledge-progress.store';
import type { KnowledgeFormType, KnowledgeItemStatus } from '../types/knowledge.types';
import {
  BeltRankForm,
  CenterProfileForm,
  ClassSuitabilityForm,
  DiscountRuleForm,
  EnrollmentStepForm,
  FacilityItemForm,
  PolicyRuleForm,
  PoomsaeForm,
  TaekwondoConceptForm,
} from './forms';
import { KnowledgeFormListPanel } from './KnowledgeFormListPanel';
import { KnowledgeSubmitToastCard } from './KnowledgeSubmitToast';
import styles from './knowledge.module.scss';

const RECOVERY_STATUS_LABELS: Record<KnowledgeFormRecoverySource, string | null> = {
  loading: 'Đang khôi phục...',
  remote_published: 'Đã nạp bản đã công bố',
  local_draft: 'Đang dùng bản lưu trên thiết bị này',
  local_submitted: 'Đang dùng bản lưu trên thiết bị này',
  empty: null,
};

export function KnowledgeFormView({ formType }: { formType: string }) {
  const navigate = useNavigate();
  const { tenantPath = '' } = useParams<{ tenantPath: string }>();
  const catalogPath = tenantPath ? tenantRoutes.knowledgeCatalog(tenantPath) : ROUTES.LOGIN;
  const formPath = tenantPath ? tenantRoutes.knowledgeForm(tenantPath, formType) : ROUTES.LOGIN;
  const workbenchPath = tenantPath ? tenantRoutes.knowledgeWorkbench(tenantPath) : ROUTES.LOGIN;
  const [searchParams] = useSearchParams();
  const editingItemId = searchParams.get('itemId')?.trim() || null;
  const isCreateMode = searchParams.get('mode') === 'create';
  const tenantId = useAuthStore(selectCurrentTenantId);
  const meta = KNOWLEDGE_FORM_BY_ID[formType as KnowledgeFormType];

  const submitRef = useRef<(() => void) | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const [canSubmit, setCanSubmit] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editingStatus, setEditingStatus] = useState<KnowledgeItemStatus | null>(null);
  const [initialValues, setInitialValues] = useState<Record<string, unknown> | undefined>(
    undefined,
  );
  const [recoverySource, setRecoverySource] =
    useState<KnowledgeFormRecoverySource>('loading');
  const [hydrationVersion, setHydrationVersion] = useState(0);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  useEffect(() => {
    if (!meta) return;
    let cancelled = false;

    const localFallback = resolveLocalFallback(tenantId, meta.id);

    if (editingItemId) {
      queueMicrotask(() => {
        if (cancelled) return;
        setRecoverySource('loading');
        setHasUnsavedChanges(false);
      });
      knowledgeApi
        .getItem(editingItemId)
        .then((item) => {
          if (cancelled) return;
          if (item.structured_payload) {
            setInitialValues(item.structured_payload);
            setRecoverySource('empty');
            setHasUnsavedChanges(false);
            setHydrationVersion((v) => v + 1);
            return;
          }
          setInitialValues(localFallback.values);
          setRecoverySource(localFallback.source);
          setHydrationVersion((v) => v + 1);
        })
        .catch(() => {
          if (cancelled) return;
          toast.error('Không thể tải dữ liệu bản ghi để sửa.');
          setInitialValues(localFallback.values);
          setRecoverySource(localFallback.source);
          setHydrationVersion((v) => v + 1);
        });
      return () => {
        cancelled = true;
      };
    }

    queueMicrotask(() => {
      if (cancelled) return;
      setInitialValues(localFallback.values);
      setRecoverySource('loading');
      setHasUnsavedChanges(localFallback.source === 'local_draft');
      setHydrationVersion((v) => v + 1);
    });

    knowledgeApi
      .getPublishedForm(meta.id)
      .then((published) => {
        if (cancelled) return;
        if (published?.structured_payload) {
          saveRemotePublishedSnapshot(
            tenantId,
            meta.id,
            published.structured_payload,
            published.published_at ?? published.updated_at,
          );
          setInitialValues(published.structured_payload);
          setRecoverySource('remote_published');
          setEditingStatus(published.status);
          setHasUnsavedChanges(false);
          setHydrationVersion((v) => v + 1);
          return;
        }
        setRecoverySource(localFallback.source);
      })
      .catch(() => {
        if (cancelled) return;
        setRecoverySource(localFallback.source);
      });

    return () => {
      cancelled = true;
    };
  }, [editingItemId, meta, tenantId]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnsavedChanges]);

  const handleValuesChange = useCallback(
    (payload: unknown) => {
      if (!meta || !payload || typeof payload !== 'object') return;
      setHasUnsavedChanges(true);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        saveEditingDraft(tenantId, meta.id, payload as Record<string, unknown>);
      }, 350);
    },
    [meta, tenantId],
  );

  const handleSafeNavigateBack = () => {
    if (
      hasUnsavedChanges &&
      !window.confirm('Bạn có thay đổi chưa gửi. Bạn có chắc chắn muốn rời trang?')
    ) {
      return;
    }
    navigate(catalogPath);
  };

  const handleClearLocal = () => {
    if (!meta) return;
    if (
      !window.confirm(
        'Xóa dữ liệu đã lưu trên thiết bị này? Bản đã công bố trên máy chủ (nếu có) sẽ không bị ảnh hưởng.',
      )
    ) {
      return;
    }
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    clearLocalFormData(tenantId, meta.id);
    const bucket = getFormDraftBucket(tenantId, meta.id);
    if (bucket.remotePublished) {
      setInitialValues(bucket.remotePublished);
      setRecoverySource('remote_published');
    } else {
      setInitialValues(undefined);
      setRecoverySource('empty');
    }
    setHasUnsavedChanges(false);
    setHydrationVersion((v) => v + 1);
    toast.success('Đã xóa dữ liệu đã lưu trên thiết bị này.');
  };

  if (!meta) {
    return (
      <div className={styles.formPageContainer}>
        <EmptyState
          title="Không tìm thấy biểu mẫu tri thức"
          description="Loại biểu mẫu bạn truy cập không nằm trong 9 biểu mẫu chuẩn của TaekLink."
          action={
            <Button onClick={() => navigate(catalogPath)}>
              Quay lại Danh mục 9 Form
            </Button>
          }
        />
      </div>
    );
  }

  if (meta.entryMode === 'collection' && !editingItemId && !isCreateMode) {
    return (
      <KnowledgeFormListPanel
        formType={meta.id}
        onAddNew={() => navigate(`${formPath}?mode=create`)}
        onSelectItem={(id) =>
          navigate(`${formPath}?itemId=${encodeURIComponent(id)}`)
        }
        onBack={() => navigate(catalogPath)}
      />
    );
  }

  const handleSubmitted = async (payload: unknown) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    const normalizedPayload = (
      payload && typeof payload === 'object' ? payload : {}
    ) as Record<string, unknown>;
    try {
      const record = editingItemId
        ? await knowledgeApi.updateFormItem(editingItemId, normalizedPayload)
        : await knowledgeApi.submitForm(meta.id, normalizedPayload);

      if (record.status === 'REJECTED' || record.status === 'QUARANTINED') {
        const outcomes = record.validator_outcomes ?? [];
        const firstMsg =
          record.rejection_reason ??
          outcomes.find((o) => o.severity !== 'PASS')?.message ??
          outcomes[0]?.message ??
          'Nội dung không đạt kiểm tra quản trị tri thức.';
        toast.error(firstMsg);
        return;
      }

      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      saveLastSubmitted(tenantId, meta.id, normalizedPayload);
      markKnowledgeFormCompleted(meta.id);
      setHasUnsavedChanges(false);
      toast.custom(
        (toastId) => (
          <KnowledgeSubmitToastCard
            toastId={toastId}
            title={meta.title}
            status={record.status}
            clickable={meta.entryMode === 'collection'}
            onOpenWorkbench={() => navigate(workbenchPath)}
          />
        ),
        { duration: Infinity },
      );
      if (meta.entryMode === 'singleton') {
        navigate(catalogPath);
      } else {
        navigate(formPath);
      }
    } catch (error) {
      toast.error(
        normalizeHttpError(error, `Không thể gửi "${meta.title}" lên máy chủ.`),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const formKey = `${tenantId}:${meta.id}:${hydrationVersion}`;
  const formProps = {
    tenantId,
    initialValues,
    onValuesChange: handleValuesChange,
    onSubmit: handleSubmitted,
    submitRef,
    onValidChange: setCanSubmit,
  };

  const recoveryLabel = editingItemId
    ? 'Đang chỉnh sửa bản ghi'
    : RECOVERY_STATUS_LABELS[recoverySource];

  return (
    <div style={{ height: '100%', overflowY: 'auto' }}>
      <div className={styles.formPageContainer}>
        <PageHeader
          title={meta.title}
          subtitle={`Mã trung tâm: ${tenantId}`}
          onBack={handleSafeNavigateBack}
          actions={
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {recoveryLabel ? <Badge tone="neutral">{recoveryLabel}</Badge> : null}
              {/* <Badge tone="brand">Java Backend · /knowledge/forms/{meta.id}</Badge> */}
            </div>
          }
        />

        <div className={styles.introBanner}>{meta.description}</div>

        {editingItemId && (editingStatus === 'PUBLISHED' || editingStatus === 'PROCESSING') ? (
          <div
            className={styles.sectionCard}
            style={{
              marginBottom: 16,
              padding: '12px 16px',
              borderLeft: '3px solid var(--brand-primary, #d71113)',
              fontSize: 13,
            }}
          >
            <strong>Trạng thái hiện tại: {editingStatus}.</strong>{' '}
            {editingStatus === 'PUBLISHED'
              ? 'Lưu bản đã xuất bản sẽ đưa nó vào xử lý và công bố lại; bản cũ vẫn hoạt động cho đến khi bản mới công bố thành công.'
              : 'Lưu thay đổi sẽ tăng phiên bản và đưa bản ghi vào xử lý lại.'}
          </div>
        ) : null}
        {meta.id === 'center-profile' ? <CenterProfileForm key={formKey} {...formProps} /> : null}
        {meta.id === 'facility-item' ? <FacilityItemForm key={formKey} {...formProps} /> : null}
        {meta.id === 'policy-rule' ? <PolicyRuleForm key={formKey} {...formProps} /> : null}
        {meta.id === 'class-suitability' ? <ClassSuitabilityForm key={formKey} {...formProps} /> : null}
        {meta.id === 'enrollment-step' ? <EnrollmentStepForm key={formKey} {...formProps} /> : null}
        {meta.id === 'taekwondo-concept' ? <TaekwondoConceptForm key={formKey} {...formProps} /> : null}
        {meta.id === 'poomsae' ? <PoomsaeForm key={formKey} {...formProps} /> : null}
        {meta.id === 'belt-rank' ? <BeltRankForm key={formKey} {...formProps} /> : null}
        {meta.id === 'discount-rule' ? <DiscountRuleForm key={formKey} {...formProps} /> : null}

        <div className={styles.floatingActionBar}>
          <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
            {canSubmit
              ? 'Biểu mẫu đã hợp lệ, sẵn sàng gửi kiểm tra ngữ nghĩa.'
              : 'Vui lòng điền đầy đủ các trường bắt buộc có dấu (*).'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Button
              variant="secondary"
              leftIcon={<Trash2 size={15} />}
              onClick={handleClearLocal}
            >
              Xóa dữ liệu đã lưu
            </Button>
            <Button variant="secondary" onClick={handleSafeNavigateBack}>
              Hủy
            </Button>
            <Button
              variant="primary"
              disabled={!canSubmit || isSubmitting}
              leftIcon={isSubmitting ? <Spinner size={16} /> : <Save size={16} />}
              onClick={() => submitRef.current?.()}
            >
              {isSubmitting ? 'Đang gửi...' : `Lưu ${meta.title}`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
