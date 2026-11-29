import clsx from 'clsx';
import { BookOpenCheck, Check, MessageSquareText } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ROUTES, tenantRoutes } from '@/constants/route.constants';
import { knowledgeApi } from '../api/knowledge.api';
import { KNOWLEDGE_FORM_ITEMS } from '../constants/knowledge.constants';
import type { KnowledgeFormMeta, KnowledgeItemRecord } from '../types/knowledge.types';
import styles from './knowledge.module.scss';

export function KnowledgeCatalogView() {
  const navigate = useNavigate();
  const { tenantPath = '' } = useParams<{ tenantPath: string }>();
  const chatPath = tenantPath ? tenantRoutes.root(tenantPath) : ROUTES.ROOT;
  const workbenchPath = tenantPath ? tenantRoutes.knowledgeWorkbench(tenantPath) : ROUTES.LOGIN;
  const [formItems, setFormItems] = useState<KnowledgeItemRecord[]>([]);
  const [isLoadingForms, setIsLoadingForms] = useState(true);
  const [formLoadFailed, setFormLoadFailed] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    setIsLoadingForms(true);
    setFormLoadFailed(false);

    void knowledgeApi
      .listItems()
      .then((items) => {
        if (isCurrent) setFormItems(items);
      })
      .catch(() => {
        if (isCurrent) setFormLoadFailed(true);
      })
      .finally(() => {
        if (isCurrent) setIsLoadingForms(false);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  const completedMap = useMemo(() => {
    const knownFormTypes = new Set(KNOWLEDGE_FORM_ITEMS.map((item) => item.id));
    return formItems.reduce<Partial<Record<KnowledgeFormMeta['id'], true>>>((map, item) => {
      const formType = item.form_type as KnowledgeFormMeta['id'] | null | undefined;
      if (
        item.source_type === 'FORM'
        && formType
        && knownFormTypes.has(formType)
        && item.status !== 'REJECTED'
      ) {
        map[formType] = true;
      }
      return map;
    }, {});
  }, [formItems]);

  const sortedItems = useMemo(() => {
    const pending: KnowledgeFormMeta[] = [];
    const completed: KnowledgeFormMeta[] = [];
    for (const item of KNOWLEDGE_FORM_ITEMS) {
      if (completedMap[item.id]) {
        completed.push(item);
      } else {
        pending.push(item);
      }
    }
    return [...pending, ...completed];
  }, [completedMap]);

  const completedCount = Object.values(completedMap).filter(Boolean).length;
  const completionLabel = isLoadingForms
    ? 'Đang tải dữ liệu biểu mẫu…'
    : formLoadFailed
      ? 'Không tải được dữ liệu biểu mẫu'
      : `Đã có ${completedCount}/${KNOWLEDGE_FORM_ITEMS.length} biểu mẫu · ${formItems.length} mục tri thức`;

  return (
    <div style={{ height: '100%', overflowY: 'auto' }}>
      <div className={styles.catalogWrapper}>
        <PageHeader
          title="Bổ sung Tri thức Trung tâm (9 Biểu mẫu)"
          subtitle="Chọn 1 trong 9 biểu mẫu chuẩn hóa để nhập và đồng bộ tri thức cho TBot qua Java Backend."
          onBack={() => navigate(chatPath)}
          actions={
            <>
              <Badge tone="brand">
                {completionLabel}
              </Badge>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<BookOpenCheck size={16} />}
                onClick={() => navigate(workbenchPath)}
              >
                Quản trị & Duyệt Tri thức
              </Button>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<MessageSquareText size={16} />}
                onClick={() => navigate(chatPath)}
              >
                Về ChatBot
              </Button>
            </>
          }
        />

        <div className={styles.catalogGrid}>
          {sortedItems.map((item) => {
            const isCompleted = Boolean(completedMap[item.id]);
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => navigate(tenantRoutes.knowledgeForm(tenantPath, item.id))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(tenantRoutes.knowledgeForm(tenantPath, item.id));
                  }
                }}
                className={clsx(
                  styles.catalogCard,
                  isCompleted && styles.catalogCardCompleted,
                )}
              >
                <span
                  aria-label={isCompleted ? `${item.title} đã có dữ liệu` : `${item.title} chưa có dữ liệu`}
                  className={clsx(
                    styles.statusCheckBtn,
                    isCompleted && styles.statusCheckCompleted,
                  )}
                  title={isCompleted ? 'Đã có dữ liệu trong hệ thống' : 'Chưa có dữ liệu trong hệ thống'}
                >
                  {isCompleted ? <Check size={13} strokeWidth={3} /> : null}
                </span>

                <img
                  src={item.imageUrl}
                  alt={item.title}
                  className={styles.cardArtwork}
                />

                <div className={styles.cardContent}>
                  <div className={styles.cardTitle}>{item.title}</div>
                  <div className={styles.cardDesc}>{item.description}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
