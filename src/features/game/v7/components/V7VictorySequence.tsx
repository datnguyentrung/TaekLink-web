import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gameAudio } from '../../audio/GameAudioDirector';
import { resolveAccountProgression } from '../../progression/account-level';
import { getChapterDefinition } from '../catalog/chapters';
import type { ChapterDefinition } from '../contracts/v7.types';
import { prefersReducedMotion } from '../runtime/lifecycle';

export interface V7VictorySequenceProps {
  chapterName: string;
  bossName: string;
  coins: number;
  exp: number;
  accountXp: number;
  leveledUp?: boolean;
  nextChapterId: ChapterDefinition['id'] | null;
  onNextChapter: (chapterId: ChapterDefinition['id']) => void;
  onExitToLobby: () => void;
}

type VictoryStage = 'CELEBRATION' | 'REWARDS' | 'READY';

const CONFETTI_PIECES = [
  { left: '12%', delay: '0s', color: '#fbbf24' },
  { left: '24%', delay: '0.15s', color: '#34d399' },
  { left: '36%', delay: '0.08s', color: '#38bdf8' },
  { left: '48%', delay: '0.22s', color: '#f472b6' },
  { left: '60%', delay: '0.05s', color: '#fbbf24' },
  { left: '72%', delay: '0.18s', color: '#a78bfa' },
  { left: '84%', delay: '0.1s', color: '#34d399' },
];

export function V7VictorySequence({
  chapterName,
  bossName,
  coins,
  exp,
  accountXp,
  leveledUp: serverLeveledUp,
  nextChapterId,
  onNextChapter,
  onExitToLobby,
}: V7VictorySequenceProps) {
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const [stage, setStage] = useState<VictoryStage>(() =>
    reducedMotion ? 'READY' : 'CELEBRATION'
  );
  const [displayCoins, setDisplayCoins] = useState(() => (reducedMotion ? coins : 0));
  const [displayExp, setDisplayExp] = useState(() => (reducedMotion ? exp : 0));

  const rafRef = useRef<number | null>(null);
  const t1Ref = useRef<number | null>(null);
  const t2Ref = useRef<number | null>(null);

  const progAfter = useMemo(() => resolveAccountProgression(accountXp), [accountXp]);
  const progBefore = useMemo(
    () => resolveAccountProgression(Math.max(0, accountXp - exp)),
    [accountXp, exp]
  );
  const leveledUp =
    typeof serverLeveledUp === 'boolean'
      ? serverLeveledUp
      : exp > 0 && progAfter.level > progBefore.level;
  const nextChapterName = useMemo(
    () => (nextChapterId ? getChapterDefinition(nextChapterId).name : null),
    [nextChapterId]
  );

  const skipToReady = useCallback(() => {
    if (t1Ref.current !== null) window.clearTimeout(t1Ref.current);
    if (t2Ref.current !== null) window.clearTimeout(t2Ref.current);
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    t1Ref.current = null;
    t2Ref.current = null;
    rafRef.current = null;
    setDisplayCoins(coins);
    setDisplayExp(exp);
    setStage('READY');
  }, [coins, exp]);

  useEffect(() => {
    gameAudio.playCue('WIN');

    if (reducedMotion) {
      return;
    }

    t1Ref.current = window.setTimeout(() => {
      setStage('REWARDS');
      const startMs = performance.now();
      const durationMs = 680;
      const tick = (now: number) => {
        const t = Math.min(1, (now - startMs) / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        setDisplayCoins(Math.round(coins * eased));
        setDisplayExp(Math.round(exp * eased));
        if (t < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          rafRef.current = null;
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    }, 650);

    t2Ref.current = window.setTimeout(() => {
      setDisplayCoins(coins);
      setDisplayExp(exp);
      setStage('READY');
    }, 1550);

    return () => {
      if (t1Ref.current !== null) window.clearTimeout(t1Ref.current);
      if (t2Ref.current !== null) window.clearTimeout(t2Ref.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [coins, exp, reducedMotion]);

  const showRewards = stage === 'REWARDS' || stage === 'READY';
  const showActions = stage === 'READY';

  return (
    <div
      className="v7-victory-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Chiến thắng"
      data-testid="v7-victory-modal"
    >
      {/* Lightweight Confetti */}
      {!reducedMotion && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {CONFETTI_PIECES.map((c, idx) => (
            <span
              key={idx}
              className="v7-confetti-piece"
              style={{
                left: c.left,
                animationDelay: c.delay,
                backgroundColor: c.color,
              }}
            />
          ))}
        </div>
      )}

      {/* Skip button during Stages 2-3 */}
      {!showActions && (
        <button
          type="button"
          data-testid="v7-victory-skip-btn"
          onClick={skipToReady}
          style={{ position: 'absolute', top: 12, right: 12 }}
          className="z-20 min-h-[40px] rounded-xl border border-slate-600 bg-slate-900/90 px-3 text-xs font-bold text-amber-200"
        >
          Bỏ qua ›
        </button>
      )}

      <div className="v7-modal-panel relative z-10 space-y-3 text-center">
        {/* Stage 2: Celebration Banner & TBot Aura */}
        <div className="relative flex flex-col items-center">
          <div className="v7-victory-sunburst pointer-events-none" aria-hidden="true" />
          <div className="relative z-10 inline-flex items-center gap-1.5 rounded-full border border-amber-400/70 bg-amber-500/20 px-3 py-1 text-[11px] font-extrabold text-amber-200">
            <span>🏆</span>
            <span>VƯỢT ẢI ĐỈNH THÁP</span>
          </div>
          <h2 className="v7-victory-title relative z-10 mt-1.5 text-2xl font-black tracking-wide text-amber-300">
            CHIẾN THẮNG!
          </h2>
          <p className="relative z-10 mt-0.5 text-xs text-slate-200">
            Đã đánh bại <strong className="text-white">{bossName}</strong> · {chapterName}
          </p>
        </div>

        {/* Stage 3: Animated Rewards */}
        {showRewards && (
          <div className="space-y-2.5 pt-1">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-amber-400/40 bg-slate-900/90 p-2.5">
                <div className="flex items-center justify-center gap-1.5">
                  <img
                    src="/items/G_COIN.png"
                    alt="Xu"
                    className="h-5 w-5 object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                  <span className="text-base font-black text-amber-300">+{displayCoins}</span>
                </div>
                <div className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-300">
                  Xu Võ Đường
                </div>
              </div>

              <div className="rounded-xl border border-emerald-400/40 bg-slate-900/90 p-2.5">
                <div className="flex items-center justify-center gap-1.5">
                  <img
                    src="/items/XP.png"
                    alt="EXP"
                    className="h-5 w-5 object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                  <span className="text-base font-black text-emerald-300">+{displayExp}</span>
                </div>
                <div className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-300">
                  Kinh nghiệm
                </div>
              </div>
            </div>

            {/* EXP Progress Bar */}
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-left">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                <span className="text-amber-200">
                  Lv.{progAfter.level} {leveledUp ? '✦ LÊN CẤP!' : ''}
                </span>
                <span className="text-slate-300">
                  {progAfter.isMaxLevel
                    ? 'MAX'
                    : `${progAfter.xpInLevel}/${progAfter.xpForNextLevel} XP`}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-500"
                  style={{ width: `${progAfter.progressPct}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Stage 4: Next Actions */}
        {showActions && (
          <div className="space-y-2 pt-1">
            {nextChapterId && nextChapterName && (
              <>
                <div className="rounded-xl border border-sky-400/40 bg-sky-950/50 px-2.5 py-1.5 text-[11px] font-bold text-sky-200">
                  ✦ Đã mở khóa: {nextChapterName}
                </div>
                <button
                  type="button"
                  data-testid="v7-next-chapter-btn"
                  onClick={() => onNextChapter(nextChapterId)}
                  className="rpg-btn-primary min-h-[44px] w-full text-sm font-extrabold"
                >
                  Tiếp tục Chương kế
                </button>
              </>
            )}
            <button
              type="button"
              data-testid="v7-victory-lobby-btn"
              onClick={onExitToLobby}
              className="rpg-btn-secondary min-h-[44px] w-full text-xs font-bold text-slate-100"
            >
              Về Võ Đường
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
