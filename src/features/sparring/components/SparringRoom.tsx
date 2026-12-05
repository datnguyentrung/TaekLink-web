import clsx from 'clsx';
import {
  Check,
  Edit3,
  HelpCircle,
  LogOut,
  Maximize2,
  MessageSquarePlus,
  Minus,
  Monitor,
  Plus,
  Settings,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import titleLogo from '@/assets/sparring/title.png';
import { ROUTES } from '@/constants/route.constants';
import type { SparringCommand, SparringSide } from '../domain/sparring.types';
import { formatSparringTime, isSparringRoomCode } from '../domain/sparringRoom';
import { useSparringRoom } from '../hooks/useSparringRoom';
import styles from './sparring.module.scss';

export const BASE_CANVAS = {
  width: 1920,
  height: 1080,
} as const;

export const OPERATOR_LAYOUT = {
  headerHeight: 68,
  logoWidth: 288,
  logoHeight: 49,
  headerIconSize: 32,
  roomCodeFontSize: 20,

  matchBadgeTop: 78,
  matchBadgeRight: 20,
  matchBadgeFontSize: 44,
  matchBadgePaddingH: 20,
  matchBadgePaddingV: 6,

  roundFontSize: 54,
  roundMarginTop: 8,

  timerWidth: 576,
  timerHeight: 194.4,
  timerFontSize: 162,
  timerBorderRadius: 21.6,
  timerMarginTop: 2,
  timerMarginBottom: 10,

  cardWidth: 576,
  cardHeight: 434,
  cardBorderRadius: 21.6,
  nameFontSize: 54,
  nameMarginBottom: 6,
  scoreFontSize: 378,

  penaltyBarWidth: 288,
  penaltyBarHeight: 32.4,
  penaltyBarRadius: 16.2,
  penaltyFontSize: 32.4,
  penaltyContainerHeight: 48,
  penaltyMarginTop: 8,

  controllerWidth: 477,
  controllerGap: 14,
  timeInputWidth: 142,
  timeInputHeight: 60,
  pointInputWidth: 104,
  pointInputHeight: 60,
  inputFontSize: 43.2,
  circleBtnSize: 43,
  controlHeaderFontSize: 16,

  footerHeight: 60,
  footerIconSize: 36,
  toggleWidth: 44,
  toggleHeight: 24,
  toggleThumbSize: 20,
} as const;

export const DISPLAY_LAYOUT = {
  headerHeight: 0,

  matchBadgeTop: 14,
  matchBadgeRight: 20,
  matchBadgeFontSize: 46,
  matchBadgePaddingH: 22,
  matchBadgePaddingV: 6,

  roundFontSize: 54,
  roundMarginTop: 12,

  timerWidth: 576,
  timerHeight: 194.4,
  timerFontSize: 162,
  timerBorderRadius: 21.6,
  timerMarginTop: 4,
  timerMarginBottom: 16,

  cardWidth: 748.8,
  cardHeight: 564.2,
  cardBorderRadius: 28,
  redStartX: 161,
  blueStartX: 1010,
  nameFontSize: 54,
  nameMarginBottom: 8,
  scoreFontSize: 378,

  penaltyBarWidth: 374.4,
  penaltyBarHeight: 42.1,
  penaltyBarRadius: 21,
  penaltyFontSize: 32.4,
  penaltyContainerHeight: 48,
  penaltyMarginTop: 10,

  bottomToggleHeight: 40,
  toggleIconSize: 28,
  toggleWidth: 36,
  toggleHeight: 20,
  toggleThumbSize: 16,
} as const;

const MAX_COMPETITOR_NAME_LENGTH = 30;

function normalizeStep(value: string, maximum: number): string {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return '1';
  return String(Math.min(maximum, Math.max(1, parsed)));
}

function stepAmount(value: string, maximum: number): number {
  return Number(normalizeStep(value, maximum));
}

function StepValueInput({
  accessibilityLabel,
  maximum,
  value,
  onChange,
  width,
  height,
  fontSize,
}: {
  accessibilityLabel: string;
  maximum: number;
  value: string;
  onChange: (value: string) => void;
  width: number;
  height: number;
  fontSize: number;
}) {
  const commit = () => onChange(normalizeStep(value, maximum));
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={accessibilityLabel}
      value={value}
      maxLength={String(maximum).length}
      onChange={(e) =>
        onChange(e.target.value.replace(/\D/g, '').slice(0, String(maximum).length))
      }
      onBlur={commit}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          e.currentTarget.blur();
        }
      }}
      className={styles.valueBox}
      style={{
        width,
        height,
        fontSize,
        lineHeight: `${fontSize}px`,
      }}
    />
  );
}

function EditableTeamName({
  editable,
  name,
  side,
  fontSize,
  marginBottom,
  className,
  onCommit,
}: {
  editable: boolean;
  name: string;
  side: SparringSide;
  fontSize: number;
  marginBottom: number;
  className: string;
  onCommit: (side: SparringSide, name: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const committingRef = useRef(false);

  const finishEditing = () => {
    if (committingRef.current) return;
    committingRef.current = true;
    const normalized = draft.trim();
    if (normalized && normalized !== name) onCommit(side, normalized);
    setEditing(false);
  };

  if (editing && editable) {
    return (
      <input
        type="text"
        aria-label={`Tên võ sĩ ${side === 'red' ? 'đỏ' : 'xanh'}`}
        autoFocus
        maxLength={MAX_COMPETITOR_NAME_LENGTH}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={finishEditing}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            committingRef.current = true;
            setDraft(name);
            setEditing(false);
          } else if (e.key === 'Enter') {
            finishEditing();
          }
        }}
        className={clsx(styles.teamNameInput, className)}
        style={{
          fontSize,
          lineHeight: `${fontSize}px`,
          minHeight: fontSize * 1.2,
          marginBottom,
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className={styles.teamLabelBtn}
      aria-label={editable ? `Sửa tên ${name}` : name}
      disabled={!editable}
      onClick={() => {
        committingRef.current = false;
        setDraft(name);
        setEditing(true);
      }}
    >
      <div
        className={clsx(styles.teamLabel, className)}
        style={{
          fontSize,
          lineHeight: `${fontSize}px`,
          marginBottom,
        }}
      >
        {name}
      </div>
    </button>
  );
}

export function SparringRoom() {
  const navigate = useNavigate();
  const { roomCode = '' } = useParams<{ roomCode: string }>();
  const [searchParams] = useSearchParams();
  const queryMode = searchParams.get('mode');

  const { snapshot, operator, error, connecting, send } = useSparringRoom(roomCode);

  const [windowSize, setWindowSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : BASE_CANVAS.width,
    height: typeof window !== 'undefined' ? window.innerHeight : BASE_CANVAS.height,
  }));

  useEffect(() => {
    const onResize = () => {
      setWindowSize({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const initialMode = queryMode === 'display' ? 'display' : 'operator';
  const [viewMode, setViewMode] = useState<'operator' | 'display'>(initialMode);
  const [showSettings, setShowSettings] = useState(false);

  // Settings form states
  const [maxJudges, setMaxJudges] = useState(3);
  const [judgesToScore, setJudgesToScore] = useState(2);
  const [secondScoringWindow, setSecondScoringWindow] = useState(2.0);
  const [roundsPerMatch, setRoundsPerMatch] = useState(3);
  const [roundTimeSeconds, setRoundTimeSeconds] = useState(120);
  const [breakTimeSeconds, setBreakTimeSeconds] = useState(30);

  const [resetScoreBetweenRounds, setResetScoreBetweenRounds] = useState(true);
  const [resetPenaltiesBetweenRounds, setResetPenaltiesBetweenRounds] = useState(true);
  const [trackRoundWinners, setTrackRoundWinners] = useState(true);

  const [enableDisqualify, setEnableDisqualify] = useState(true);
  const [penaltiesToDisqualify, setPenaltiesToDisqualify] = useState(10);
  const [enablePointDiff, setEnablePointDiff] = useState(true);
  const [pointDiff, setPointDiff] = useState(20);
  const [enablePointWin, setEnablePointWin] = useState(true);
  const [pointsToWin, setPointsToWin] = useState(99);

  // Step amounts for middle controller
  const [timeStep, setTimeStep] = useState('1');
  const [redScoreStep, setRedScoreStep] = useState('1');
  const [blueScoreStep, setBlueScoreStep] = useState('1');
  const [redPenaltyStep, setRedPenaltyStep] = useState('1');
  const [bluePenaltyStep, setBluePenaltyStep] = useState('1');

  const [redRoundsWon] = useState(0);
  const [blueRoundsWon] = useState(0);

  const scale = Math.min(
    (windowSize.width || BASE_CANVAS.width) / BASE_CANVAS.width,
    (windowSize.height || BASE_CANVAS.height) / BASE_CANVAS.height,
  );

  const action = useCallback(
    (command: SparringCommand) => {
      send(command);
    },
    [send],
  );

  const toggleTimer = useCallback(() => {
    action(snapshot.running ? { type: 'pause' } : { type: 'start' });
  }, [action, snapshot.running]);

  const adjustScore = useCallback(
    (side: SparringSide, delta: number) => {
      action({ type: 'operatorAdjustScore', side, delta });
    },
    [action],
  );

  const adjustPenalty = useCallback(
    (side: SparringSide, delta: number) => {
      action({ type: 'operatorAdjustPenalty', side, delta });
    },
    [action],
  );

  const adjustTime = useCallback(
    (deltaSeconds: number) => {
      const nextSeconds = Math.max(0, snapshot.remainingSeconds + deltaSeconds);
      action({ type: 'setDuration', seconds: nextSeconds });
    },
    [action, snapshot.remainingSeconds],
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        toggleTimer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleTimer]);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  if (!isSparringRoomCode(roomCode)) return null;

  const isOp = viewMode === 'operator';
  const layout = isOp ? OPERATOR_LAYOUT : DISPLAY_LAYOUT;

  return (
    <div className={styles.roomPage}>
      {isOp ? (
        <header
          data-testid="sparring-header"
          className={styles.roomHeader}
          style={{
            height: OPERATOR_LAYOUT.headerHeight * scale,
            paddingLeft: 20 * scale,
            paddingRight: 20 * scale,
          }}
        >
          <div className={styles.roomHeaderLeft} style={{ gap: 14 * scale }}>
            <img
              src={titleLogo}
              alt="Taekwondo Sparring"
              style={{
                width: OPERATOR_LAYOUT.logoWidth * scale,
                height: OPERATOR_LAYOUT.logoHeight * scale,
                objectFit: 'contain',
              }}
            />
            <button
              type="button"
              aria-label="Góp ý"
              className={styles.roomHeaderIconBtn}
              style={{ padding: 4 * scale }}
            >
              <MessageSquarePlus size={OPERATOR_LAYOUT.headerIconSize * scale} />
            </button>
          </div>

          <div className={styles.roomHeaderRight} style={{ gap: 16 * scale }}>
            <button
              type="button"
              aria-label="Rời phòng"
              onClick={() => navigate(ROUTES.TKD)}
              className={styles.roomHeaderIconBtn}
              style={{ padding: 4 * scale }}
            >
              <LogOut size={OPERATOR_LAYOUT.headerIconSize * scale} />
            </button>
            <div
              className={styles.roomCodeBadge}
              style={{
                paddingLeft: 10 * scale,
                paddingRight: 10 * scale,
                paddingTop: 3 * scale,
                paddingBottom: 3 * scale,
                borderRadius: 4 * scale,
                borderWidth: 1.5 * scale,
              }}
            >
              <span
                className={styles.roomCodeText}
                style={{
                  fontSize: OPERATOR_LAYOUT.roomCodeFontSize * scale,
                  lineHeight: `${OPERATOR_LAYOUT.roomCodeFontSize * scale}px`,
                }}
              >
                {roomCode}
              </span>
            </div>
          </div>
        </header>
      ) : null}

      <div
        data-testid="match-score-badge"
        className={styles.matchScoreBadge}
        style={{
          top: layout.matchBadgeTop * scale,
          right: layout.matchBadgeRight * scale,
          paddingLeft: layout.matchBadgePaddingH * scale,
          paddingRight: layout.matchBadgePaddingH * scale,
          paddingTop: layout.matchBadgePaddingV * scale,
          paddingBottom: layout.matchBadgePaddingV * scale,
          borderRadius: 4 * scale,
        }}
      >
        <span
          className={styles.matchScoreRed}
          style={{
            fontSize: layout.matchBadgeFontSize * scale,
            lineHeight: `${layout.matchBadgeFontSize * scale}px`,
          }}
        >
          {redRoundsWon}
        </span>
        <span
          className={styles.matchScoreDash}
          style={{
            fontSize: layout.matchBadgeFontSize * scale,
            lineHeight: `${layout.matchBadgeFontSize * scale}px`,
          }}
        >
          {'\u00A0-\u00A0'}
        </span>
        <span
          className={styles.matchScoreBlue}
          style={{
            fontSize: layout.matchBadgeFontSize * scale,
            lineHeight: `${layout.matchBadgeFontSize * scale}px`,
          }}
        >
          {blueRoundsWon}
        </span>
      </div>

      <div
        data-testid="canvas-container"
        className={styles.canvasContainer}
        style={{
          width: BASE_CANVAS.width * scale,
          height: (BASE_CANVAS.height - (isOp ? OPERATOR_LAYOUT.headerHeight : 0)) * scale,
        }}
      >
        <div
          className={styles.roundHeader}
          style={{ marginTop: layout.roundMarginTop * scale }}
        >
          <span
            className={styles.roundText}
            style={{
              fontSize: layout.roundFontSize * scale,
              lineHeight: `${layout.roundFontSize * scale}px`,
            }}
          >
            ROUND {snapshot.round}
          </span>
        </div>

        <button
          type="button"
          data-testid="timer-box"
          onClick={toggleTimer}
          aria-label="Bấm giờ thi đấu"
          className={clsx(
            styles.clockBox,
            snapshot.running ? styles.clockRunning : styles.clockPaused,
          )}
          style={{
            width: layout.timerWidth * scale,
            height: layout.timerHeight * scale,
            borderRadius: layout.timerBorderRadius * scale,
            marginTop: layout.timerMarginTop * scale,
            marginBottom: layout.timerMarginBottom * scale,
          }}
        >
          <span
            className={clsx(
              styles.clockText,
              snapshot.running ? styles.clockTextRunning : styles.clockTextPaused,
            )}
            style={{
              fontSize: layout.timerFontSize * scale,
              lineHeight: `${layout.timerFontSize * scale}px`,
            }}
          >
            {connecting ? '--:--' : formatSparringTime(snapshot.remainingSeconds)}
          </span>
        </button>

        <div
          className={styles.arenaContainer}
          style={
            isOp
              ? {
                  justifyContent: 'center',
                  gap: 60 * scale,
                }
              : {
                  justifyContent: 'center',
                  paddingLeft: DISPLAY_LAYOUT.redStartX * scale,
                  paddingRight:
                    (BASE_CANVAS.width - DISPLAY_LAYOUT.blueStartX - DISPLAY_LAYOUT.cardWidth) *
                    scale,
                  gap:
                    (DISPLAY_LAYOUT.blueStartX -
                      DISPLAY_LAYOUT.redStartX -
                      DISPLAY_LAYOUT.cardWidth) *
                    scale,
                }
          }
        >
          {/* RED SIDE */}
          <div className={styles.teamColumn} style={{ width: layout.cardWidth * scale }}>
            <EditableTeamName
              editable={operator && isOp}
              name={snapshot.redName}
              side="red"
              fontSize={layout.nameFontSize * scale}
              marginBottom={layout.nameMarginBottom * scale}
              className={styles.redLabel}
              onCommit={(side, name) => action({ type: 'setCompetitorName', side, name })}
            />

            <div
              data-testid="red-card"
              className={clsx(styles.scoreCard, styles.redScoreCard)}
              style={{
                width: layout.cardWidth * scale,
                height: layout.cardHeight * scale,
                borderRadius: layout.cardBorderRadius * scale,
              }}
            >
              <span
                className={styles.scoreNumber}
                style={{
                  fontSize: layout.scoreFontSize * scale,
                  lineHeight: `${layout.scoreFontSize * scale}px`,
                }}
              >
                {snapshot.redScore}
              </span>
            </div>

            <div
              className={styles.penaltyContainer}
              style={{ marginTop: layout.penaltyMarginTop * scale }}
            >
              <div
                data-testid="red-penalty-bar"
                className={styles.penaltyBar}
                style={{
                  width: layout.penaltyBarWidth * scale,
                  height: layout.penaltyBarHeight * scale,
                  borderRadius: layout.penaltyBarRadius * scale,
                }}
              />
              <div
                className={styles.penaltyCountBox}
                style={{ height: layout.penaltyContainerHeight * scale }}
              >
                <span
                  className={styles.penaltyCountText}
                  style={{
                    fontSize: layout.penaltyFontSize * scale,
                    lineHeight: `${layout.penaltyFontSize * scale}px`,
                  }}
                >
                  {snapshot.redPenalties}
                </span>
              </div>
            </div>
          </div>

          {/* MIDDLE CONTROLS */}
          {isOp ? (
            <div
              data-testid="middle-controller"
              className={styles.middleController}
              style={{
                width: OPERATOR_LAYOUT.controllerWidth * scale,
                gap: OPERATOR_LAYOUT.controllerGap * scale,
              }}
            >
              <div className={styles.controlSection} style={{ gap: 6 * scale }}>
                <span
                  className={styles.controlHeader}
                  style={{ fontSize: OPERATOR_LAYOUT.controlHeaderFontSize * scale }}
                >
                  TIME (SEC)
                </span>
                <div className={styles.controlRow} style={{ gap: 8 * scale }}>
                  <button
                    type="button"
                    aria-label="Giảm thời gian"
                    onClick={() => adjustTime(-stepAmount(timeStep, 60))}
                    className={styles.circleBtn}
                    style={{
                      width: OPERATOR_LAYOUT.circleBtnSize * scale,
                      height: OPERATOR_LAYOUT.circleBtnSize * scale,
                      borderRadius: (OPERATOR_LAYOUT.circleBtnSize / 2) * scale,
                    }}
                  >
                    <Minus size={24 * scale} color="#000000" />
                  </button>
                  <StepValueInput
                    accessibilityLabel="Bước điều chỉnh thời gian"
                    maximum={60}
                    value={timeStep}
                    onChange={setTimeStep}
                    width={OPERATOR_LAYOUT.timeInputWidth * scale}
                    height={OPERATOR_LAYOUT.timeInputHeight * scale}
                    fontSize={OPERATOR_LAYOUT.inputFontSize * scale}
                  />
                  <button
                    type="button"
                    aria-label="Tăng thời gian"
                    onClick={() => adjustTime(stepAmount(timeStep, 60))}
                    className={styles.circleBtn}
                    style={{
                      width: OPERATOR_LAYOUT.circleBtnSize * scale,
                      height: OPERATOR_LAYOUT.circleBtnSize * scale,
                      borderRadius: (OPERATOR_LAYOUT.circleBtnSize / 2) * scale,
                    }}
                  >
                    <Plus size={24 * scale} color="#000000" />
                  </button>
                </div>
              </div>

              <div className={styles.dualControlSection} style={{ gap: 14 * scale }}>
                <div className={styles.halfControl} style={{ gap: 6 * scale }}>
                  <span
                    className={styles.controlHeader}
                    style={{ fontSize: OPERATOR_LAYOUT.controlHeaderFontSize * scale }}
                  >
                    POINTS
                  </span>
                  <div className={styles.controlRow} style={{ gap: 6 * scale }}>
                    <button
                      type="button"
                      aria-label="Giảm điểm đỏ"
                      onClick={() => adjustScore('red', -stepAmount(redScoreStep, 99))}
                      className={styles.circleBtn}
                      style={{
                        width: OPERATOR_LAYOUT.circleBtnSize * scale,
                        height: OPERATOR_LAYOUT.circleBtnSize * scale,
                        borderRadius: (OPERATOR_LAYOUT.circleBtnSize / 2) * scale,
                      }}
                    >
                      <Minus size={24 * scale} color="#000000" />
                    </button>
                    <StepValueInput
                      accessibilityLabel="Bước điều chỉnh điểm đỏ"
                      maximum={99}
                      value={redScoreStep}
                      onChange={setRedScoreStep}
                      width={OPERATOR_LAYOUT.pointInputWidth * scale}
                      height={OPERATOR_LAYOUT.pointInputHeight * scale}
                      fontSize={OPERATOR_LAYOUT.inputFontSize * scale}
                    />
                    <button
                      type="button"
                      aria-label="Tăng điểm đỏ"
                      onClick={() => adjustScore('red', stepAmount(redScoreStep, 99))}
                      className={styles.circleBtn}
                      style={{
                        width: OPERATOR_LAYOUT.circleBtnSize * scale,
                        height: OPERATOR_LAYOUT.circleBtnSize * scale,
                        borderRadius: (OPERATOR_LAYOUT.circleBtnSize / 2) * scale,
                      }}
                    >
                      <Plus size={24 * scale} color="#000000" />
                    </button>
                  </div>
                </div>

                <div className={styles.halfControl} style={{ gap: 6 * scale }}>
                  <span
                    className={styles.controlHeader}
                    style={{ fontSize: OPERATOR_LAYOUT.controlHeaderFontSize * scale }}
                  >
                    POINTS
                  </span>
                  <div className={styles.controlRow} style={{ gap: 6 * scale }}>
                    <button
                      type="button"
                      aria-label="Giảm điểm xanh"
                      onClick={() => adjustScore('blue', -stepAmount(blueScoreStep, 99))}
                      className={styles.circleBtn}
                      style={{
                        width: OPERATOR_LAYOUT.circleBtnSize * scale,
                        height: OPERATOR_LAYOUT.circleBtnSize * scale,
                        borderRadius: (OPERATOR_LAYOUT.circleBtnSize / 2) * scale,
                      }}
                    >
                      <Minus size={24 * scale} color="#000000" />
                    </button>
                    <StepValueInput
                      accessibilityLabel="Bước điều chỉnh điểm xanh"
                      maximum={99}
                      value={blueScoreStep}
                      onChange={setBlueScoreStep}
                      width={OPERATOR_LAYOUT.pointInputWidth * scale}
                      height={OPERATOR_LAYOUT.pointInputHeight * scale}
                      fontSize={OPERATOR_LAYOUT.inputFontSize * scale}
                    />
                    <button
                      type="button"
                      aria-label="Tăng điểm xanh"
                      onClick={() => adjustScore('blue', stepAmount(blueScoreStep, 99))}
                      className={styles.circleBtn}
                      style={{
                        width: OPERATOR_LAYOUT.circleBtnSize * scale,
                        height: OPERATOR_LAYOUT.circleBtnSize * scale,
                        borderRadius: (OPERATOR_LAYOUT.circleBtnSize / 2) * scale,
                      }}
                    >
                      <Plus size={24 * scale} color="#000000" />
                    </button>
                  </div>
                </div>
              </div>

              <div className={styles.dualControlSection} style={{ gap: 14 * scale }}>
                <div className={styles.halfControl} style={{ gap: 6 * scale }}>
                  <span
                    className={styles.controlHeader}
                    style={{ fontSize: OPERATOR_LAYOUT.controlHeaderFontSize * scale }}
                  >
                    PENALTY
                  </span>
                  <div className={styles.controlRow} style={{ gap: 6 * scale }}>
                    <button
                      type="button"
                      aria-label="Giảm điểm phạt đỏ"
                      onClick={() => adjustPenalty('red', -stepAmount(redPenaltyStep, 20))}
                      className={styles.circleBtn}
                      style={{
                        width: OPERATOR_LAYOUT.circleBtnSize * scale,
                        height: OPERATOR_LAYOUT.circleBtnSize * scale,
                        borderRadius: (OPERATOR_LAYOUT.circleBtnSize / 2) * scale,
                      }}
                    >
                      <Minus size={24 * scale} color="#000000" />
                    </button>
                    <StepValueInput
                      accessibilityLabel="Bước điều chỉnh điểm phạt đỏ"
                      maximum={20}
                      value={redPenaltyStep}
                      onChange={setRedPenaltyStep}
                      width={OPERATOR_LAYOUT.pointInputWidth * scale}
                      height={OPERATOR_LAYOUT.pointInputHeight * scale}
                      fontSize={OPERATOR_LAYOUT.inputFontSize * scale}
                    />
                    <button
                      type="button"
                      aria-label="Tăng điểm phạt đỏ"
                      onClick={() => adjustPenalty('red', stepAmount(redPenaltyStep, 20))}
                      className={styles.circleBtn}
                      style={{
                        width: OPERATOR_LAYOUT.circleBtnSize * scale,
                        height: OPERATOR_LAYOUT.circleBtnSize * scale,
                        borderRadius: (OPERATOR_LAYOUT.circleBtnSize / 2) * scale,
                      }}
                    >
                      <Plus size={24 * scale} color="#000000" />
                    </button>
                  </div>
                </div>

                <div className={styles.halfControl} style={{ gap: 6 * scale }}>
                  <span
                    className={styles.controlHeader}
                    style={{ fontSize: OPERATOR_LAYOUT.controlHeaderFontSize * scale }}
                  >
                    PENALTY
                  </span>
                  <div className={styles.controlRow} style={{ gap: 6 * scale }}>
                    <button
                      type="button"
                      aria-label="Giảm điểm phạt xanh"
                      onClick={() => adjustPenalty('blue', -stepAmount(bluePenaltyStep, 20))}
                      className={styles.circleBtn}
                      style={{
                        width: OPERATOR_LAYOUT.circleBtnSize * scale,
                        height: OPERATOR_LAYOUT.circleBtnSize * scale,
                        borderRadius: (OPERATOR_LAYOUT.circleBtnSize / 2) * scale,
                      }}
                    >
                      <Minus size={24 * scale} color="#000000" />
                    </button>
                    <StepValueInput
                      accessibilityLabel="Bước điều chỉnh điểm phạt xanh"
                      maximum={20}
                      value={bluePenaltyStep}
                      onChange={setBluePenaltyStep}
                      width={OPERATOR_LAYOUT.pointInputWidth * scale}
                      height={OPERATOR_LAYOUT.pointInputHeight * scale}
                      fontSize={OPERATOR_LAYOUT.inputFontSize * scale}
                    />
                    <button
                      type="button"
                      aria-label="Tăng điểm phạt xanh"
                      onClick={() => adjustPenalty('blue', stepAmount(bluePenaltyStep, 20))}
                      className={styles.circleBtn}
                      style={{
                        width: OPERATOR_LAYOUT.circleBtnSize * scale,
                        height: OPERATOR_LAYOUT.circleBtnSize * scale,
                        borderRadius: (OPERATOR_LAYOUT.circleBtnSize / 2) * scale,
                      }}
                    >
                      <Plus size={24 * scale} color="#000000" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* BLUE SIDE */}
          <div className={styles.teamColumn} style={{ width: layout.cardWidth * scale }}>
            <EditableTeamName
              editable={operator && isOp}
              name={snapshot.blueName}
              side="blue"
              fontSize={layout.nameFontSize * scale}
              marginBottom={layout.nameMarginBottom * scale}
              className={styles.blueLabel}
              onCommit={(side, name) => action({ type: 'setCompetitorName', side, name })}
            />

            <div
              data-testid="blue-card"
              className={clsx(styles.scoreCard, styles.blueScoreCard)}
              style={{
                width: layout.cardWidth * scale,
                height: layout.cardHeight * scale,
                borderRadius: layout.cardBorderRadius * scale,
              }}
            >
              <span
                className={styles.scoreNumber}
                style={{
                  fontSize: layout.scoreFontSize * scale,
                  lineHeight: `${layout.scoreFontSize * scale}px`,
                }}
              >
                {snapshot.blueScore}
              </span>
            </div>

            <div
              className={styles.penaltyContainer}
              style={{ marginTop: layout.penaltyMarginTop * scale }}
            >
              <div
                data-testid="blue-penalty-bar"
                className={styles.penaltyBar}
                style={{
                  width: layout.penaltyBarWidth * scale,
                  height: layout.penaltyBarHeight * scale,
                  borderRadius: layout.penaltyBarRadius * scale,
                }}
              />
              <div
                className={styles.penaltyCountBox}
                style={{ height: layout.penaltyContainerHeight * scale }}
              >
                <span
                  className={styles.penaltyCountText}
                  style={{
                    fontSize: layout.penaltyFontSize * scale,
                    lineHeight: `${layout.penaltyFontSize * scale}px`,
                  }}
                >
                  {snapshot.bluePenalties}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* FOOTER BOTTOM BAR */}
        {isOp ? (
          <footer
            className={styles.footer}
            style={{
              height: OPERATOR_LAYOUT.footerHeight * scale,
              paddingLeft: 24 * scale,
              paddingRight: 24 * scale,
            }}
          >
            <div className={styles.footerLeft} style={{ gap: 16 * scale }}>
              <button
                type="button"
                aria-label="Trợ giúp"
                className={styles.footerIconBtn}
                style={{ padding: 4 * scale }}
              >
                <HelpCircle size={OPERATOR_LAYOUT.footerIconSize * scale} color="#000000" />
              </button>
              <button
                type="button"
                aria-label="Cài đặt"
                onClick={() => setShowSettings(true)}
                className={styles.footerIconBtn}
                style={{ padding: 4 * scale }}
              >
                <Settings size={OPERATOR_LAYOUT.footerIconSize * scale} color="#000000" />
              </button>
              <button
                type="button"
                aria-label="Toàn màn hình"
                onClick={toggleFullscreen}
                className={styles.footerIconBtn}
                style={{ padding: 4 * scale }}
              >
                <Maximize2 size={OPERATOR_LAYOUT.footerIconSize * scale} color="#000000" />
              </button>
            </div>

            <div className={styles.footerCenter}>
              <button
                type="button"
                data-testid="view-toggle-btn"
                aria-label="Chuyển chế độ hiển thị"
                onClick={() => setViewMode('display')}
                className={styles.viewToggleBtn}
                style={{ gap: 8 * scale }}
              >
                <Edit3 size={OPERATOR_LAYOUT.footerIconSize * scale} color="#000000" />
                <div
                  className={styles.toggleTrack}
                  style={{
                    width: OPERATOR_LAYOUT.toggleWidth * scale,
                    height: OPERATOR_LAYOUT.toggleHeight * scale,
                    borderRadius: (OPERATOR_LAYOUT.toggleHeight / 2) * scale,
                    backgroundColor: '#22C55E',
                    paddingLeft: 2 * scale,
                    paddingRight: 2 * scale,
                    justifyContent: 'flex-end',
                  }}
                >
                  <span
                    className={styles.toggleThumb}
                    style={{
                      width: OPERATOR_LAYOUT.toggleThumbSize * scale,
                      height: OPERATOR_LAYOUT.toggleThumbSize * scale,
                      borderRadius: (OPERATOR_LAYOUT.toggleThumbSize / 2) * scale,
                      backgroundColor: '#FFFFFF',
                    }}
                  />
                </div>
              </button>
            </div>

            <div className={styles.footerRight} style={{ gap: 10 * scale }}>
              <button
                type="button"
                aria-label="Kết thúc trận đấu"
                onClick={() => action({ type: 'end' })}
                className={styles.footerActionBtn}
                style={{
                  paddingLeft: 16 * scale,
                  paddingRight: 16 * scale,
                  paddingTop: 8 * scale,
                  paddingBottom: 8 * scale,
                  borderRadius: 8 * scale,
                  fontSize: 14 * scale,
                }}
              >
                End Match
              </button>
              <button
                type="button"
                aria-label="Debug"
                className={styles.footerActionBtn}
                style={{
                  paddingLeft: 16 * scale,
                  paddingRight: 16 * scale,
                  paddingTop: 8 * scale,
                  paddingBottom: 8 * scale,
                  borderRadius: 8 * scale,
                  fontSize: 14 * scale,
                }}
              >
                Debug
              </button>
            </div>
          </footer>
        ) : (
          <div className={styles.displayBottomCenter} style={{ bottom: 10 * scale }}>
            <button
              type="button"
              data-testid="view-toggle-btn"
              aria-label="Quay lại chế độ điều khiển"
              onClick={() => setViewMode('operator')}
              className={styles.viewToggleBtn}
              style={{ gap: 6 * scale }}
            >
              <Monitor size={DISPLAY_LAYOUT.toggleIconSize * scale} color="#000000" />
              <div
                className={styles.toggleTrack}
                style={{
                  width: DISPLAY_LAYOUT.toggleWidth * scale,
                  height: DISPLAY_LAYOUT.toggleHeight * scale,
                  borderRadius: (DISPLAY_LAYOUT.toggleHeight / 2) * scale,
                  backgroundColor: '#D1D5DB',
                  paddingLeft: 2 * scale,
                  paddingRight: 2 * scale,
                  justifyContent: 'flex-start',
                }}
              >
                <span
                  className={styles.toggleThumb}
                  style={{
                    width: DISPLAY_LAYOUT.toggleThumbSize * scale,
                    height: DISPLAY_LAYOUT.toggleThumbSize * scale,
                    borderRadius: (DISPLAY_LAYOUT.toggleThumbSize / 2) * scale,
                    backgroundColor: '#FFFFFF',
                  }}
                />
              </div>
            </button>
          </div>
        )}
      </div>

      {error ? <div className={styles.errorToast}>{error}</div> : null}

      {showSettings ? (
        <div
          className={styles.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-label="Cài đặt"
          onClick={() => setShowSettings(false)}
        >
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <h2 className={styles.modalTitle}>CÀI ĐẶT</h2>

            <div className={styles.settingSection}>
              <div className={styles.sectionHeader}>TRỌNG TÀI</div>

              <div className={styles.settingRow}>
                <div className={styles.stepControls}>
                  <button
                    type="button"
                    onClick={() => setMaxJudges((v) => Math.max(1, v - 1))}
                    className={styles.stepBtn}
                  >
                    −
                  </button>
                  <span className={styles.stepVal}>{maxJudges}</span>
                  <button
                    type="button"
                    onClick={() => setMaxJudges((v) => v + 1)}
                    className={styles.stepBtn}
                  >
                    +
                  </button>
                </div>
                <span className={styles.settingLabel}>Số lượng giám định tối đa</span>
              </div>

              <div className={styles.settingRow}>
                <div className={styles.stepControls}>
                  <button
                    type="button"
                    onClick={() => setJudgesToScore((v) => Math.max(1, v - 1))}
                    className={styles.stepBtn}
                  >
                    −
                  </button>
                  <span className={styles.stepVal}>{judgesToScore}</span>
                  <button
                    type="button"
                    onClick={() => setJudgesToScore((v) => v + 1)}
                    className={styles.stepBtn}
                  >
                    +
                  </button>
                </div>
                <span className={styles.settingLabel}>Số giám định đồng thuận để tính điểm</span>
              </div>

              <div className={styles.settingRow}>
                <div className={styles.stepControls}>
                  <button
                    type="button"
                    onClick={() =>
                      setSecondScoringWindow((v) => Math.max(0.5, +(v - 0.25).toFixed(2)))
                    }
                    className={styles.stepBtn}
                  >
                    −
                  </button>
                  <span className={styles.stepVal}>{secondScoringWindow.toFixed(2)}</span>
                  <button
                    type="button"
                    onClick={() => setSecondScoringWindow((v) => +(v + 0.25).toFixed(2))}
                    className={styles.stepBtn}
                  >
                    +
                  </button>
                </div>
                <span className={styles.settingLabel}>
                  Độ trễ tính điểm đồng thuận (giây)
                </span>
              </div>
            </div>

            <div className={styles.settingSection}>
              <div className={styles.sectionHeader}>HIỆP ĐẤU</div>

              <div className={styles.settingRow}>
                <div className={styles.stepControls}>
                  <button
                    type="button"
                    onClick={() => setRoundsPerMatch((v) => Math.max(1, v - 1))}
                    className={styles.stepBtn}
                  >
                    −
                  </button>
                  <span className={styles.stepVal}>{roundsPerMatch}</span>
                  <button
                    type="button"
                    onClick={() => setRoundsPerMatch((v) => v + 1)}
                    className={styles.stepBtn}
                  >
                    +
                  </button>
                </div>
                <span className={styles.settingLabel}>Số hiệp mỗi trận đấu</span>
              </div>

              <div className={styles.settingRow}>
                <div className={styles.stepControls}>
                  <button
                    type="button"
                    onClick={() => setRoundTimeSeconds((v) => Math.max(10, v - 10))}
                    className={styles.stepBtn}
                  >
                    −
                  </button>
                  <span className={styles.stepVal}>{roundTimeSeconds}</span>
                  <button
                    type="button"
                    onClick={() => setRoundTimeSeconds((v) => v + 10)}
                    className={styles.stepBtn}
                  >
                    +
                  </button>
                </div>
                <span className={styles.settingLabel}>Thời gian mỗi hiệp (giây)</span>
              </div>

              <div className={styles.settingRow}>
                <div className={styles.stepControls}>
                  <button
                    type="button"
                    onClick={() => setBreakTimeSeconds((v) => Math.max(5, v - 5))}
                    className={styles.stepBtn}
                  >
                    −
                  </button>
                  <span className={styles.stepVal}>{breakTimeSeconds}</span>
                  <button
                    type="button"
                    onClick={() => setBreakTimeSeconds((v) => v + 5)}
                    className={styles.stepBtn}
                  >
                    +
                  </button>
                </div>
                <span className={styles.settingLabel}>Thời gian nghỉ giữa hiệp (giây)</span>
              </div>

              <button
                type="button"
                onClick={() => setResetScoreBetweenRounds((v) => !v)}
                className={styles.checkboxRow}
              >
                <span
                  className={clsx(
                    styles.checkbox,
                    resetScoreBetweenRounds && styles.checkboxActive,
                  )}
                >
                  {resetScoreBetweenRounds ? <Check size={14} color="#fff" /> : null}
                </span>
                <span className={styles.settingLabel}>Reset điểm số khi chuyển hiệp</span>
              </button>

              <button
                type="button"
                onClick={() => setResetPenaltiesBetweenRounds((v) => !v)}
                className={styles.checkboxRow}
              >
                <span
                  className={clsx(
                    styles.checkbox,
                    resetPenaltiesBetweenRounds && styles.checkboxActive,
                  )}
                >
                  {resetPenaltiesBetweenRounds ? <Check size={14} color="#fff" /> : null}
                </span>
                <span className={styles.settingLabel}>Reset điểm phạt khi chuyển hiệp</span>
              </button>

              <button
                type="button"
                onClick={() => setTrackRoundWinners((v) => !v)}
                className={styles.checkboxRow}
              >
                <span
                  className={clsx(styles.checkbox, trackRoundWinners && styles.checkboxActive)}
                >
                  {trackRoundWinners ? <Check size={14} color="#fff" /> : null}
                </span>
                <span className={styles.settingLabel}>
                  Ghi nhận người thắng theo hiệp (Round Winners)
                </span>
              </button>
            </div>

            <div className={styles.settingSection}>
              <div className={styles.sectionHeader}>ĐIỀU KIỆN KẾT THÚC</div>

              <div className={styles.checkboxWithStepRow}>
                <button
                  type="button"
                  onClick={() => setEnableDisqualify((v) => !v)}
                  className={clsx(styles.checkbox, enableDisqualify && styles.checkboxActive)}
                >
                  {enableDisqualify ? <Check size={14} color="#fff" /> : null}
                </button>
                <div className={styles.stepControls}>
                  <button
                    type="button"
                    onClick={() => setPenaltiesToDisqualify((v) => Math.max(1, v - 1))}
                    className={styles.stepBtn}
                  >
                    −
                  </button>
                  <span className={styles.stepVal}>{penaltiesToDisqualify}</span>
                  <button
                    type="button"
                    onClick={() => setPenaltiesToDisqualify((v) => v + 1)}
                    className={styles.stepBtn}
                  >
                    +
                  </button>
                </div>
                <span className={styles.settingLabel}>
                  Bật truất quyền thi đấu theo số lỗi (Disqualification)
                </span>
              </div>

              <div className={styles.checkboxWithStepRow}>
                <button
                  type="button"
                  onClick={() => setEnablePointDiff((v) => !v)}
                  className={clsx(styles.checkbox, enablePointDiff && styles.checkboxActive)}
                >
                  {enablePointDiff ? <Check size={14} color="#fff" /> : null}
                </button>
                <div className={styles.stepControls}>
                  <button
                    type="button"
                    onClick={() => setPointDiff((v) => Math.max(1, v - 1))}
                    className={styles.stepBtn}
                  >
                    −
                  </button>
                  <span className={styles.stepVal}>{pointDiff}</span>
                  <button
                    type="button"
                    onClick={() => setPointDiff((v) => v + 1)}
                    className={styles.stepBtn}
                  >
                    +
                  </button>
                </div>
                <span className={styles.settingLabel}>
                  Cách biệt điểm số để thắng hiệp (Point Gap)
                </span>
              </div>

              <div className={styles.checkboxWithStepRow}>
                <button
                  type="button"
                  onClick={() => setEnablePointWin((v) => !v)}
                  className={clsx(styles.checkbox, enablePointWin && styles.checkboxActive)}
                >
                  {enablePointWin ? <Check size={14} color="#fff" /> : null}
                </button>
                <div className={styles.stepControls}>
                  <button
                    type="button"
                    onClick={() => setPointsToWin((v) => Math.max(1, v - 1))}
                    className={styles.stepBtn}
                  >
                    −
                  </button>
                  <span className={styles.stepVal}>{pointsToWin}</span>
                  <button
                    type="button"
                    onClick={() => setPointsToWin((v) => v + 1)}
                    className={styles.stepBtn}
                  >
                    +
                  </button>
                </div>
                <span className={styles.settingLabel}>Điểm số tối đa để thắng ngay</span>
              </div>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className={styles.cancelBtn}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  action({ type: 'setDuration', seconds: roundTimeSeconds });
                  setShowSettings(false);
                }}
                className={styles.saveBtn}
              >
                Lưu và bắt đầu trận mới
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
