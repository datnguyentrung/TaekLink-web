import clsx from 'clsx';
import { BookOpenCheck, Check, MessageSquareText } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/constants/route.constants';
import { KNOWLEDGE_FORM_ITEMS } from '../constants/knowledge.constants';
import {
  toggleKnowledgeFormCompleted,
  useCompletedKnowledgeForms,
} from '../stores/knowledge-progress.store';
import type { KnowledgeFormMeta } from '../types/knowledge.types';
import styles from './knowledge.module.scss';

export function KnowledgeCatalogView() {
  const navigate = useNavigate();
  const completedMap = useCompletedKnowledgeForms();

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

  return (
    <div style={{ height: '100%', overflowY: 'auto' }}>
      <div className={styles.catalogWrapper}>
        <PageHeader
          title="Bổ sung Tri thức Trung tâm (9 Biểu mẫu)"
          subtitle="Chọn 1 trong 9 biểu mẫu chuẩn hóa để nhập và đồng bộ tri thức cho TBot qua Java Backend."
          onBack={() => navigate(ROUTES.CHAT)}
          actions={
            <>
              <Badge tone="brand">
                Đã hoàn tất {completedCount}/{KNOWLEDGE_FORM_ITEMS.length} form
              </Badge>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<BookOpenCheck size={16} />}
                onClick={() => navigate(ROUTES.KNOWLEDGE_WORKBENCH)}
              >
                Quản trị & Duyệt Tri thức
              </Button>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<MessageSquareText size={16} />}
                onClick={() => navigate(ROUTES.CHAT)}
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
                onClick={() => navigate(`/knowledge/forms/${item.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(`/knowledge/forms/${item.id}`);
                  }
                }}
                className={clsx(
                  styles.catalogCard,
                  isCompleted && styles.catalogCardCompleted,
                )}
              >
                <button
                  type="button"
                  aria-label={`Đánh dấu hoàn thành ${item.title}`}
                  aria-pressed={isCompleted}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleKnowledgeFormCompleted(item.id);
                  }}
                  className={clsx(
                    styles.statusCheckBtn,
                    isCompleted && styles.statusCheckCompleted,
                  )}
                  title={isCompleted ? 'Bỏ đánh dấu hoàn thành' : 'Đánh dấu đã hoàn thành'}
                >
                  {isCompleted ? <Check size={13} strokeWidth={3} /> : null}
                </button>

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
