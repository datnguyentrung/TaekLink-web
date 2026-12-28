import { useState, type FormEvent } from 'react';
import { Check, FolderPlus, Pencil, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { normalizePoomsaeId } from '../core/template-store';
import type { PoomsaeGroup } from '../types';
import styles from '../styles/poomsaeTemplates.module.scss';

interface PoomsaeSidebarProps {
  groups: readonly PoomsaeGroup[];
  totalRows: number;
  selectedPoomsaeId: string;
  onSelectPoomsae: (poomsaeId: string) => void;
  onCreatePoomsae: (poomsaeId: string) => void;
  onRenamePoomsae: (oldId: string, newId: string) => void;
  onDeletePoomsae: (poomsaeId: string) => void;
}

export function PoomsaeSidebar({
  groups,
  totalRows,
  selectedPoomsaeId,
  onSelectPoomsae,
  onCreatePoomsae,
  onRenamePoomsae,
  onDeletePoomsae,
}: PoomsaeSidebarProps) {
  const [newName, setNewName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');

  const handleCreate = (event: FormEvent) => {
    event.preventDefault();
    const normalized = normalizePoomsaeId(newName);
    if (!normalized) {
      setCreateError('Nhập mã bài quyền hợp lệ (VD: TAEGEUK_2).');
      return;
    }
    if (groups.some((g) => g.poomsae_id === normalized)) {
      setCreateError(`Bài quyền ${normalized} đã tồn tại.`);
      return;
    }
    setCreateError(null);
    setNewName('');
    onCreatePoomsae(normalized);
  };

  const commitRename = (oldId: string) => {
    const normalized = normalizePoomsaeId(editingDraft);
    if (!normalized || normalized === oldId) {
      setEditingId(null);
      return;
    }
    if (groups.some((g) => g.poomsae_id === normalized)) {
      return;
    }
    onRenamePoomsae(oldId, normalized);
    setEditingId(null);
  };

  return (
    <aside className={styles.sidebarCard} aria-label="Danh sách bài quyền">
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>Bài quyền ({groups.length})</h2>
      </div>

      <form className={styles.createPoomsaeForm} onSubmit={handleCreate}>
        <label htmlFor="new-poomsae-id" className={styles.srOnly}>
          Mã bài quyền mới
        </label>
        <Input
          id="new-poomsae-id"
          value={newName}
          onChange={(e) => {
            setNewName(e.target.value);
            if (createError) setCreateError(null);
          }}
          placeholder="VD: TAEGEUK_2"
        />
        <Button type="submit" variant="primary" size="sm" leftIcon={<FolderPlus size={14} aria-hidden="true" />}>
          Tạo mới
        </Button>
      </form>
      {createError ? (
        <p className={styles.inlineError} role="alert">
          {createError}
        </p>
      ) : null}

      <ul className={styles.poomsaeList}>
        <li>
          <button
            type="button"
            className={`${styles.poomsaeItemBtn} ${selectedPoomsaeId === '' ? styles.poomsaeItemActive : ''}`}
            onClick={() => onSelectPoomsae('')}
          >
            <span className={styles.poomsaeItemName}>Tất cả bài quyền</span>
            <span className={styles.countPill}>{totalRows}</span>
          </button>
        </li>

        {groups.map((group) => {
          const isSelected = selectedPoomsaeId === group.poomsae_id;
          const isEditing = editingId === group.poomsae_id;

          return (
            <li key={group.poomsae_id} className={styles.poomsaeRow}>
              {isEditing ? (
                <div className={styles.poomsaeRenameBox}>
                  <Input
                    value={editingDraft}
                    onChange={(e) => setEditingDraft(e.target.value)}
                    aria-label={`Đổi tên ${group.poomsae_id}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitRename(group.poomsae_id);
                      } else if (e.key === 'Escape') {
                        setEditingId(null);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className={styles.iconActionBtn}
                    onClick={() => commitRename(group.poomsae_id)}
                    aria-label="Lưu tên mới"
                  >
                    <Check size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={styles.iconActionBtn}
                    onClick={() => setEditingId(null)}
                    aria-label="Hủy đổi tên"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className={`${styles.poomsaeItemWrap} ${isSelected ? styles.poomsaeItemActive : ''}`}>
                  <button
                    type="button"
                    className={styles.poomsaeItemMain}
                    onClick={() => onSelectPoomsae(group.poomsae_id)}
                  >
                    <span className={styles.poomsaeItemCode}>{group.poomsae_id}</span>
                    <span className={styles.countPill}>{group.rows.length}</span>
                  </button>

                  <div className={styles.poomsaeRowActions}>
                    <button
                      type="button"
                      className={styles.iconActionBtn}
                      onClick={() => {
                        setEditingId(group.poomsae_id);
                        setEditingDraft(group.poomsae_id);
                      }}
                      aria-label={`Đổi tên bài quyền ${group.poomsae_id}`}
                      title="Đổi tên"
                    >
                      <Pencil size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={styles.iconActionBtnDanger}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Xóa toàn bộ bài quyền ${group.poomsae_id} (${group.rows.length} động tác)?`,
                          )
                        ) {
                          onDeletePoomsae(group.poomsae_id);
                        }
                      }}
                      aria-label={`Xóa bài quyền ${group.poomsae_id}`}
                      title="Xóa bài quyền"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
