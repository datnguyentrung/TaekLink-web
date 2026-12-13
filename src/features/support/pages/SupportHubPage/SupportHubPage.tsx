import { EmptyState } from '@/components/feedback/EmptyState';
import { SupportToolCard } from '../../components/SupportToolCard/SupportToolCard';
import { getRegisteredSupportTools } from '../../registry/support-tool.registry';
import styles from './SupportHubPage.module.scss';

export default function SupportHubPage() {
  const tools = getRegisteredSupportTools();

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Support Tools</h1>
        <p className={styles.subtitle}>
          Tập hợp các công cụ chuyên biệt chạy hoàn toàn trên trình duyệt (client-side, chỉ lưu trong RAM) phục vụ xử lý game asset và quy trình kỹ thuật.
        </p>
      </header>

      {tools.length === 0 ? (
        <EmptyState
          title="Chưa có công cụ hỗ trợ nào"
          description="Danh sách công cụ hiện đang trống. Vui lòng đăng ký công cụ trong Support Tool Registry."
        />
      ) : (
        <section className={styles.grid} aria-label="Support tools list">
          {tools.map((tool) => (
            <SupportToolCard key={tool.id} tool={tool} />
          ))}
        </section>
      )}
    </div>
  );
}
