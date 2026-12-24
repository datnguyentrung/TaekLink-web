import clsx from 'clsx';
import { MessageSquare, Pencil, Search, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import type { ChatThread } from '@/features/chat';
import type { useThreadHistory } from './useThreadHistory';
import styles from './MainLayout.module.scss';

export function ThreadList({
  history,
  activeThreadId,
  onSelect,
  onDeleted,
}: {
  history: ReturnType<typeof useThreadHistory>;
  /** Null when the chat is not the page being shown. */
  activeThreadId: string | null;
  onSelect: (threadId: string) => void;
  onDeleted: (threadId: string) => void;
}) {
  const { searchQuery, setSearchQuery, groups, isLoading, hasMore, loadMore, rename, remove } =
    history;
  const [renaming, setRenaming] = useState<ChatThread | null>(null);
  const [deleting, setDeleting] = useState<ChatThread | null>(null);

  const handleRename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const thread = renaming;
    const nextTitle = String(new FormData(event.currentTarget).get('title') ?? '').trim();
    setRenaming(null);
    if (!thread || !nextTitle || nextTitle === thread.title) return;
    void rename(thread, nextTitle);
  };

  const handleDelete = async () => {
    const thread = deleting;
    setDeleting(null);
    if (thread && (await remove(thread))) onDeleted(thread.id);
  };

  return (
    <>
      <div className={styles.searchWrap}>
        <div className={styles.searchBox}>
          <Search size={14} color="var(--text-muted)" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm lịch sử trò chuyện..."
            aria-label="Tìm lịch sử trò chuyện"
          />
        </div>
      </div>

      <div className={styles.historyListArea}>
        {groups.map(([label, items]) => (
          <div key={label}>
            <div className={styles.historyGroupLabel}>{label}</div>
            <ul className={styles.threadGroup}>
              {items.map((thread) => (
                <li
                  key={thread.id}
                  className={clsx(
                    styles.threadItem,
                    thread.id === activeThreadId && styles.threadItemActive,
                  )}
                >
                  <button
                    type="button"
                    className={styles.threadSelect}
                    aria-current={thread.id === activeThreadId ? 'page' : undefined}
                    onClick={() => onSelect(thread.id)}
                  >
                    <MessageSquare size={15} />
                    <span className={styles.threadTitle}>{thread.title}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Đổi tên ${thread.title}`}
                    onClick={() => setRenaming(thread)}
                    className={styles.threadAction}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa ${thread.title}`}
                    onClick={() => setDeleting(thread)}
                    className={clsx(styles.threadAction, styles.threadActionDanger)}
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {groups.length === 0 ? (
          <div className={styles.historyNote} role="status">
            {isLoading
              ? 'Đang tải lịch sử...'
              : searchQuery.trim()
                ? 'Không có cuộc trò chuyện nào khớp.'
                : 'Chưa có cuộc trò chuyện nào.'}
          </div>
        ) : null}
        {hasMore ? (
          <button type="button" onClick={() => void loadMore()} className={styles.loadMoreBtn}>
            Tải thêm...
          </button>
        ) : null}
      </div>

      <Modal isOpen={renaming !== null} title="Đổi tên cuộc trò chuyện" onClose={() => setRenaming(null)}>
        <form onSubmit={handleRename}>
          <Input
            name="title"
            aria-label="Tên cuộc trò chuyện"
            defaultValue={renaming?.title}
            autoComplete="off"
            required
            // The dialog would otherwise focus its close button.
            autoFocus
          />
          <div className={styles.dialogActions}>
            <Button variant="secondary" onClick={() => setRenaming(null)}>
              Hủy
            </Button>
            <Button type="submit">Lưu tên</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={deleting !== null}
        title="Xóa cuộc trò chuyện?"
        confirmLabel="Xóa"
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleting(null)}
      >
        “{deleting?.title}” sẽ bị xóa khỏi lịch sử của bạn.
      </ConfirmDialog>
    </>
  );
}
