import { Plus, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { knowledgeApi } from '../api/knowledge.api';
import { KNOWLEDGE_FORM_BY_ID } from '../constants/knowledge.constants';
import type { KnowledgeFormType, KnowledgeItemRecord } from '../types/knowledge.types';
import styles from './knowledge.module.scss';

type KnowledgeFormListPanelProps = {
  formType: KnowledgeFormType;
  onAddNew: () => void;
  onSelectItem: (itemId: string) => void;
  onBack: () => void;
};

function getStatusTone(status: KnowledgeItemRecord['status']): 'success' | 'brand' | 'neutral' {
  if (status === 'PUBLISHED') return 'success';
  if (status === 'REJECTED') return 'neutral';
  return 'brand';
}

export function KnowledgeFormListPanel({
  formType,
  onAddNew,
  onSelectItem,
  onBack,
}: KnowledgeFormListPanelProps) {
  const meta = KNOWLEDGE_FORM_BY_ID[formType];
  const [items, setItems] = useState<KnowledgeItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    knowledgeApi
      .listItems()
      .then((all) => {
        if (!cancelled) {
          setItems(all.filter((item) => item.form_type === formType));
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Không thể tải danh sách.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [formType, reloadTick]);

  const stats = useMemo(() => {
    let published = 0;
    let pending = 0;
    let draftOrRejected = 0;
    for (const item of items) {
      if (item.status === 'PUBLISHED') published += 1;
      else if (item.status === 'PENDING_REVIEW' || item.status === 'PROCESSING') pending += 1;
      else draftOrRejected += 1;
    }
    return {
      total: items.length,
      published,
      pending,
      draftOrRejected,
    };
  }, [items]);

  return (
    <div style={{ height: '100%', overflowY: 'auto' }}>
      <div className={styles.formPageContainer} style={{ padding: '24px 28px 40px' }}>
      <PageHeader
        title={meta.title}
        subtitle={meta.description}
        onBack={onBack}
        actions={
          <div style={{ display: 'flex', gap: 10 }}>
            <Button type="button" variant="secondary" onClick={reload} disabled={loading}>
              <RefreshCw size={15} />
              Tải lại
            </Button>
            <Button type="button" variant="primary" leftIcon={<Plus size={16} />} onClick={onAddNew}>
              Thêm mới
            </Button>
          </div>
        }
      />

      {!loading && !error ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 12,
            marginTop: 16,
            marginBottom: 20,
          }}
        >
          <div className={styles.sectionCard} style={{ padding: '14px 16px' }}>
            <div className={styles.fieldHint}>Tổng số mục</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{stats.total}</div>
          </div>
          <div className={styles.sectionCard} style={{ padding: '14px 16px' }}>
            <div className={styles.fieldHint}>Đã công bố</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--success, #16a34a)' }}>
              {stats.published}
            </div>
          </div>
          <div className={styles.sectionCard} style={{ padding: '14px 16px' }}>
            <div className={styles.fieldHint}>Chờ duyệt / Xử lý</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{stats.pending}</div>
          </div>
          <div className={styles.sectionCard} style={{ padding: '14px 16px' }}>
            <div className={styles.fieldHint}>Nháp / Từ chối</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{stats.draftOrRejected}</div>
          </div>
        </div>
      ) : null}

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '32px 0' }}>
          <Spinner size={18} />
          <span className={styles.fieldHint}>Đang tải danh sách...</span>
        </div>
      ) : error ? (
        <div className={styles.sectionCard} style={{ padding: 20, marginTop: 16 }}>
          <p style={{ color: 'var(--danger, #dc2626)', marginBottom: 12 }}>{error}</p>
          <Button type="button" variant="secondary" onClick={reload}>
            Thử lại
          </Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title={`Chưa có mục ${meta.shortTitle} nào`}
          description="Nhấn Thêm mới để tạo bản ghi đầu tiên cho trung tâm."
          action={
            <Button type="button" variant="primary" leftIcon={<Plus size={16} />} onClick={onAddNew}>
              Thêm mới
            </Button>
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {items.map((item) => (
            <div
              key={item.item_id}
              className={styles.sectionCard}
              style={{
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 15 }}>{item.title}</strong>
                  <Badge tone={getStatusTone(item.status)}>{item.status}</Badge>
                </div>
                {item.raw_text ? (
                  <p
                    className={styles.fieldHint}
                    style={{
                      margin: 0,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      lineHeight: 1.5,
                    }}
                  >
                    {item.raw_text}
                  </p>
                ) : null}
                <span className={styles.fieldHint} style={{ fontSize: 12 }}>
                  Cập nhật: {new Date(item.updated_at).toLocaleString('vi-VN')}
                </span>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onSelectItem(item.item_id)}
              >
                Chỉnh sửa
              </Button>
            </div>
          ))}
        </div>
      )}
      </div>
    </div>
  );
}
