import clsx from 'clsx';
import { LogOut, Maximize2, Minus, Monitor, Plus, Settings, SlidersHorizontal } from 'lucide-react';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { SparringCommand, SparringSide, SparringSnapshot } from '../domain/sparring.types';
import { formatSparringTime, stepAmount } from '../domain/sparringRoom';
import { EditableTeamName, StepValueInput } from './SparringFields';
import styles from './SparringCompact.module.scss';

type Step = [string, Dispatch<SetStateAction<string>>];

interface SparringCompactProps {
  roomCode: string;
  snapshot: SparringSnapshot;
  connecting: boolean;
  error: string | null;
  viewMode: 'operator' | 'display';
  canEditNames: boolean;
  roundsWon: Record<SparringSide, number>;
  steps: Record<'time' | 'redScore' | 'blueScore' | 'redPenalty' | 'bluePenalty', Step>;
  onCommand: (command: SparringCommand) => void;
  onToggleTimer: () => void;
  onAdjustTime: (deltaSeconds: number) => void;
  onViewModeChange: (mode: 'operator' | 'display') => void;
  onOpenSettings: () => void;
  onToggleFullscreen: () => void;
  onLeave: () => void;
}

const SIDE_LABEL: Record<SparringSide, string> = { red: 'đỏ', blue: 'xanh' };
const STEP_FIELDS = [
  { key: 'time', label: 'Thời gian (giây)', maximum: 60 },
  { key: 'redScore', label: 'Điểm đỏ', maximum: 99 },
  { key: 'blueScore', label: 'Điểm xanh', maximum: 99 },
  { key: 'redPenalty', label: 'Phạt đỏ', maximum: 20 },
  { key: 'bluePenalty', label: 'Phạt xanh', maximum: 20 },
] as const;

/** Phone layout of a sparring room: large thumb targets, no scaled canvas. */
export function SparringCompact({
  roomCode,
  snapshot,
  connecting,
  error,
  viewMode,
  canEditNames,
  roundsWon,
  steps,
  onCommand,
  onToggleTimer,
  onAdjustTime,
  onViewModeChange,
  onOpenSettings,
  onToggleFullscreen,
  onLeave,
}: SparringCompactProps) {
  const [showSteps, setShowSteps] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const isOp = viewMode === 'operator';
  // iOS Safari has no element fullscreen; hide the button instead of showing a dead one.
  const canFullscreen = Boolean(document.fullscreenEnabled);
  const timeStep = stepAmount(steps.time[0], 60);

  const renderSide = (side: SparringSide) => {
    const name = side === 'red' ? snapshot.redName : snapshot.blueName;
    const score = side === 'red' ? snapshot.redScore : snapshot.blueScore;
    const penalties = side === 'red' ? snapshot.redPenalties : snapshot.bluePenalties;
    const scoreStep = stepAmount(steps[`${side}Score`][0], 99);
    const penaltyStep = stepAmount(steps[`${side}Penalty`][0], 20);

    return (
      <section
        className={clsx(styles.side, styles[side])}
        aria-label={`Võ sĩ ${SIDE_LABEL[side]}`}
      >
        <div className={styles.card} data-testid={`${side}-card`}>
          <EditableTeamName
            editable={canEditNames && isOp}
            name={name}
            side={side}
            fontSize={18}
            marginBottom={0}
            className={styles.name}
            onCommit={(target, value) =>
              onCommand({ type: 'setCompetitorName', side: target, name: value })
            }
          />
          <span className={styles.score}>{score}</span>
          <span className={styles.penaltyCount}>Lỗi: {penalties}</span>
        </div>

        {isOp ? (
          <div className={styles.pad}>
            <button
              type="button"
              className={styles.scoreUp}
              aria-label={`Tăng điểm ${SIDE_LABEL[side]}`}
              onClick={() => onCommand({ type: 'operatorAdjustScore', side, delta: scoreStep })}
            >
              +{scoreStep}
            </button>
            <button
              type="button"
              className={styles.key}
              aria-label={`Giảm điểm ${SIDE_LABEL[side]}`}
              onClick={() => onCommand({ type: 'operatorAdjustScore', side, delta: -scoreStep })}
            >
              −{scoreStep}
            </button>
            <div className={styles.penaltyKeys}>
              <button
                type="button"
                className={styles.key}
                aria-label={`Giảm điểm phạt ${SIDE_LABEL[side]}`}
                onClick={() =>
                  onCommand({ type: 'operatorAdjustPenalty', side, delta: -penaltyStep })
                }
              >
                <Minus size={16} aria-hidden="true" /> Lỗi
              </button>
              <button
                type="button"
                className={styles.key}
                aria-label={`Tăng điểm phạt ${SIDE_LABEL[side]}`}
                onClick={() =>
                  onCommand({ type: 'operatorAdjustPenalty', side, delta: penaltyStep })
                }
              >
                <Plus size={16} aria-hidden="true" /> Lỗi
              </button>
            </div>
          </div>
        ) : null}
      </section>
    );
  };

  return (
    <div className={clsx(styles.page, !isOp && styles.display)}>
      <header className={styles.header} data-testid="sparring-header">
        {isOp ? (
          <button type="button" className={styles.icon} aria-label="Rời phòng" onClick={onLeave}>
            <LogOut size={20} aria-hidden="true" />
          </button>
        ) : null}
        <h1 className={styles.title}>
          Phòng {roomCode} · Hiệp {snapshot.round}
        </h1>
        <span className={styles.rounds} data-testid="match-score-badge" role="img" aria-label={`Số hiệp thắng: đỏ ${roundsWon.red}, xanh ${roundsWon.blue}`}>
          <b className={styles.redText}>{roundsWon.red}</b>-
          <b className={styles.blueText}>{roundsWon.blue}</b>
        </span>
        {isOp && canFullscreen ? (
          <button
            type="button"
            className={styles.icon}
            aria-label="Toàn màn hình"
            onClick={onToggleFullscreen}
          >
            <Maximize2 size={20} aria-hidden="true" />
          </button>
        ) : null}
        {isOp ? (
          <button type="button" className={styles.icon} aria-label="Cài đặt" onClick={onOpenSettings}>
            <Settings size={20} aria-hidden="true" />
          </button>
        ) : null}
      </header>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.board}>
        {renderSide('red')}

        <div className={styles.clock}>
          {isOp ? (
            <button
              type="button"
              className={styles.key}
              aria-label="Giảm thời gian"
              onClick={() => onAdjustTime(-timeStep)}
            >
              −{timeStep}s
            </button>
          ) : null}
          <button
            type="button"
            data-testid="timer-box"
            className={clsx(styles.timer, snapshot.running && styles.timerRunning)}
            aria-label="Bấm giờ thi đấu"
            onClick={onToggleTimer}
          >
            <span>{connecting ? '--:--' : formatSparringTime(snapshot.remainingSeconds)}</span>
            <small>{snapshot.running ? 'Chạm để dừng' : 'Chạm để chạy'}</small>
          </button>
          {isOp ? (
            <button
              type="button"
              className={styles.key}
              aria-label="Tăng thời gian"
              onClick={() => onAdjustTime(timeStep)}
            >
              +{timeStep}s
            </button>
          ) : null}
        </div>

        {renderSide('blue')}
      </div>

      {showSteps && isOp ? (
        <fieldset className={styles.steps}>
          <legend>Bước điều chỉnh</legend>
          {STEP_FIELDS.map(({ key, label, maximum }) => (
            <label key={key}>
              {label}
              <StepValueInput
                accessibilityLabel={`Bước điều chỉnh ${label.toLowerCase()}`}
                maximum={maximum}
                value={steps[key][0]}
                onChange={steps[key][1]}
                width={64}
                height={40}
                fontSize={18}
              />
            </label>
          ))}
        </fieldset>
      ) : null}

      <footer className={styles.footer}>
        <button
          type="button"
          data-testid="view-toggle-btn"
          className={styles.key}
          aria-label={isOp ? 'Chuyển chế độ hiển thị' : 'Quay lại chế độ điều khiển'}
          onClick={() => onViewModeChange(isOp ? 'display' : 'operator')}
        >
          <Monitor size={18} aria-hidden="true" /> {isOp ? 'Hiển thị' : 'Điều khiển'}
        </button>
        {isOp ? (
          <>
            <button
              type="button"
              className={styles.key}
              aria-expanded={showSteps}
              onClick={() => setShowSteps((v) => !v)}
            >
              <SlidersHorizontal size={18} aria-hidden="true" /> Bước
            </button>
            <button type="button" className={styles.end} onClick={() => setConfirmEnd(true)}>
              Kết thúc trận
            </button>
          </>
        ) : null}
      </footer>

      <ConfirmDialog
        isOpen={confirmEnd}
        title="Kết thúc trận đấu?"
        confirmLabel="Kết thúc"
        onClose={() => setConfirmEnd(false)}
        onConfirm={() => {
          onCommand({ type: 'end' });
          setConfirmEnd(false);
        }}
      >
        Trận đấu trong phòng {roomCode} sẽ dừng lại.
      </ConfirmDialog>
    </div>
  );
}
