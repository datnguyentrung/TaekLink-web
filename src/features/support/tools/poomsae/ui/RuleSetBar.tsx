import * as Dialog from '@radix-ui/react-dialog';
import { useRef, useState } from 'react';
import { Copy, Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { DEFAULT_RULES } from '../core/rules';
import type { RuleLibrary } from '../hooks/useRuleLibrary';
import { BUILT_IN_ID, activeSet, addSet, allSets, editActive, exportSets, importSets, removeActive, renameActive, selectSet } from '../storage/rule-sets';
import controls from '../../../workbench/styles/controls.module.scss';
import gpu from './styles/gpu.module.scss';
import styles from './styles/rules.module.scss';

const PAGES = [
  { to: ROUTES.SUPPORT_POOMSAE_LIMITS, label: 'Ngưỡng' },
  { to: ROUTES.SUPPORT_POOMSAE_LEVELS, label: 'Điểm trừ' },
];

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Header of both rule pages: which page, which set, and what can be done with it. */
export function RuleSetBar({ page, rules }: { page: string; rules: RuleLibrary }) {
  const { library, update, saveFailed } = rules;
  const set = activeSet(library);
  const builtIn = set.id === BUILT_IN_ID;
  const file = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState<'remove' | 'restore' | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

  const load = async (picked: File) => {
    try {
      const result = importSets(library, await picked.text());
      update(() => result.library, true);
      setMessage({ text: `Đã nhập ${result.added} bộ thông số.` });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Không nhập được tệp.', bad: true });
    }
  };

  return (
    <div className={styles.head}>
      <div className={styles.titleRow}>
        <h1>Thông số chấm điểm</h1>
        <nav className={controls.segmented} aria-label="Trang thông số">
          {PAGES.map((p) => (
            <Link key={p.to} to={p.to} aria-current={p.to === page ? 'page' : undefined}>
              {p.label}
            </Link>
          ))}
        </nav>
        <Link to={ROUTES.SUPPORT_POOMSAE} className={controls.textButton}>
          Về trang chấm điểm
        </Link>
      </div>

      <div className={styles.setRow}>
        <label>
          <span>Bộ đang dùng</span>
          <select value={set.id} onChange={(e) => update((l) => selectSet(l, e.target.value), true)}>
            {allSets(library).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {!builtIn && (
          <label>
            <span>Tên bộ</span>
            <input
              key={`${set.id}:${set.name}`}
              defaultValue={set.name}
              maxLength={40}
              onBlur={(e) => update((l) => renameActive(l, e.target.value))}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          </label>
        )}
        <div className={styles.setActions}>
          <button type="button" className={controls.barButton} onClick={() => update((l) => addSet(l, `${set.name} - bản sao`, set.rules), true)}>
            <Copy size={15} aria-hidden="true" /> Nhân bản
          </button>
          <button type="button" className={controls.barButton} disabled={builtIn} onClick={() => setConfirm('restore')}>
            <RotateCcw size={15} aria-hidden="true" /> Khôi phục gốc
          </button>
          <button type="button" className={controls.barButton} onClick={() => download(`poomsae-${set.name.replace(/[^\p{L}\p{N}]+/gu, '-')}.json`, exportSets([set]))}>
            <Download size={15} aria-hidden="true" /> Xuất tệp
          </button>
          <button type="button" className={controls.barButton} onClick={() => file.current?.click()}>
            <Upload size={15} aria-hidden="true" /> Nhập tệp
          </button>
          <button type="button" className={controls.barButton} disabled={builtIn} onClick={() => setConfirm('remove')}>
            <Trash2 size={15} aria-hidden="true" /> Xoá bộ
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = '';
              if (picked) void load(picked);
            }}
          />
        </div>
      </div>

      <p className={styles.hint}>
        {builtIn ? 'Bộ "Mặc định" không sửa được: thay đổi đầu tiên của bạn sẽ tạo một bản sao. ' : ''}
        Thay đổi được lưu ngay và áp dụng từ lần chấm tiếp theo.
      </p>
      {saveFailed && (
        <p className={styles.bad} role="alert">
          Trình duyệt không cho lưu trên máy này. Thay đổi sẽ mất khi đóng tab.
        </p>
      )}
      {message && (
        <p className={message.bad ? styles.bad : styles.hint} role={message.bad ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}

      <Dialog.Root open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className={gpu.backdrop} />
          <Dialog.Content className={gpu.dialog} role="alertdialog">
            <Dialog.Title asChild>
              <h2>{confirm === 'remove' ? `Xoá bộ "${set.name}"?` : `Khôi phục gốc bộ "${set.name}"?`}</h2>
            </Dialog.Title>
            <Dialog.Description className={gpu.body}>
              {confirm === 'remove'
                ? 'Bộ thông số này bị xoá hẳn khỏi máy. Nếu còn cần, hãy xuất tệp trước.'
                : 'Mọi ngưỡng và mức trừ của bộ này trở về mặc định. Không hoàn tác được.'}
            </Dialog.Description>
            <div className={gpu.actions}>
              <button
                type="button"
                className={controls.primary}
                onClick={() => {
                  if (confirm === 'remove') update(removeActive, true);
                  else update((l) => editActive(l, () => DEFAULT_RULES), true);
                  setConfirm(null);
                }}
              >
                {confirm === 'remove' ? 'Xoá bộ' : 'Khôi phục gốc'}
              </button>
              <Dialog.Close className={controls.secondary}>Hủy</Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
