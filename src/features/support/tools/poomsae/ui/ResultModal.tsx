import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ScoreReport } from '../core/scoring';
import type { SessionSummary } from '../pipeline/session';
import { ScoreCautions, ScoreHeadline, ScoreParts } from './ScoreSummary';
import controls from '../../../workbench/styles/controls.module.scss';
import styles from './styles/result.module.scss';

interface Props {
  open: boolean;
  report: ScoreReport | null;
  summary: SessionSummary | null;
  onClose: () => void;
  onDetail: () => void;
  onRetry: () => void;
}

export function ResultModal({ open, report, summary, onClose, onDetail, onRetry }: Props) {
  if (!report) return null;
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.backdrop} />
        <Dialog.Content className={styles.dialog} aria-describedby={undefined}>
          <div className={styles.head}>
            <Dialog.Title asChild>
              <h2>Kết quả chấm điểm</h2>
            </Dialog.Title>
            <Dialog.Close aria-label="Đóng cửa sổ">
              <X size={19} aria-hidden="true" />
            </Dialog.Close>
          </div>

          <ScoreHeadline report={report} />
          <ScoreParts report={report} />
          <ScoreCautions report={report} summary={summary} />

          <div className={styles.faults}>
            {report.topFaults.length > 0 ? (
              <>
                <h3>Cần cải thiện</h3>
                <ul>
                  {report.topFaults.map((f) => (
                    <li key={f.key}>
                      <span>{f.text}</span>
                      {f.count > 1 && <small>{f.count} lần</small>}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>Không phát hiện lỗi đáng kể.</p>
            )}
          </div>

          <div className={styles.actions}>
            <button type="button" className={controls.primary} onClick={onDetail}>
              Xem từng lỗi trên video
            </button>
            <button type="button" className={controls.secondary} onClick={onRetry}>
              Chấm lại
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
