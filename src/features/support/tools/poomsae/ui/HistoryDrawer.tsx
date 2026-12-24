import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { History, Play, X } from 'lucide-react';
import type { HistoryEntry } from '../storage/history';
import { fmt1, formatDate } from './format';
import controls from '../../../workbench/styles/controls.module.scss';
import styles from './styles/history.module.scss';

interface Props {
  items: HistoryEntry[];
  onClear: () => void;
  /** Ids that still have a saved recording on this device. */
  recordingIds: ReadonlySet<string>;
  onOpen: (id: string) => void;
  disabled: boolean;
}

/** Past results, out of the way until asked for. */
export function HistoryDrawer({ items, onClear, recordingIds, onOpen, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (!items.length) return null;
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setConfirming(false);
      }}
    >
      <Dialog.Trigger className={controls.barButton} disabled={disabled} aria-label="Lịch sử chấm điểm">
        <History size={16} aria-hidden="true" />
        <span>Lịch sử</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.backdrop} />
        <Dialog.Content className={styles.drawer} aria-describedby={undefined}>
          <div className={styles.head}>
            <Dialog.Title asChild>
              <h2>Lần chấm gần đây</h2>
            </Dialog.Title>
            <Dialog.Close aria-label="Đóng lịch sử">
              <X size={19} aria-hidden="true" />
            </Dialog.Close>
          </div>

          <ul className={styles.list}>
            {items.map((h) => (
              <li key={h.id}>
                <strong>{fmt1(h.total)}</strong>
                <div>
                  <b title={h.label}>{h.label}</b>
                  <small>
                    {formatDate(h.createdAt)} · {h.mode === 'live' ? 'Trực tiếp' : 'Video'}
                    {!h.reliable ? ' · tham khảo' : ''}
                    {h.lostFrames > 0 ? ` · mất ${h.lostFrames} khung` : ''}{h.ruleSet ? ` · ${h.ruleSet}` : ''}
                  </small>
                </div>
                {recordingIds.has(h.id) && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onOpen(h.id);
                    }}
                    aria-label={`Xem lại ${h.label}, ${formatDate(h.createdAt)}`}
                  >
                    <Play size={13} aria-hidden="true" /> Xem lại
                  </button>
                )}
              </li>
            ))}
          </ul>

          <div className={styles.foot}>
            {confirming ? (
              <>
                <span>Xóa mọi điểm và bản ghi trên máy này?</span>
                <button
                  type="button"
                  className={controls.textButton}
                  onClick={() => {
                    setOpen(false);
                    onClear();
                  }}
                >
                  Xóa tất cả
                </button>
                <button type="button" className={controls.textButton} autoFocus onClick={() => setConfirming(false)}>
                  Giữ lại
                </button>
              </>
            ) : (
              <button type="button" className={controls.textButton} onClick={() => setConfirming(true)}>
                Xóa lịch sử
              </button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
