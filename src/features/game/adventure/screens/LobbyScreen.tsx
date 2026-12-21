import { CLIMB_MODIFIER_LIST } from '../catalog/climb-modifiers';
import { useCallback, useState } from 'react';
import { gameAudio } from '../../audio/GameAudioDirector';
import { _SKINS, useGameStore } from '../../state/useGameStore';
import { CHAPTER_LIST } from '../catalog/chapters';
import { CLIMB_MODE_LIST } from '../catalog/climb-modes';
import { LobbyMascotStage } from '../components/LobbyMascotStage';

const TBOT_LINES = [
  'Sẵn sàng leo Võ Đạo Tháp!',
  'Nhảy chuẩn xác, đừng để gai đuổi kịp!',
  'Tập luyện mỗi ngày để mạnh mẽ hơn!',
  'Giữ nút Nhảy lâu hơn để nhảy cao hơn!',
];

export function LobbyScreen() {
  const {
    adventureProgress,
    adventureSelectedChapterId,
    adventureActiveSkinId,
    adventureSyncing,
    adventureSyncNotice,
    adventureClimbMode,
    adventureBestHeightByMode,
    adventureSetClimbMode,
    adventureModifiers,
    adventureToggleModifier,
    adventurePendingRecoveryCount,
    adventureSelectChapter,
    adventureStartOrContinueRun,
    adventureRetryPendingSync,
    adventureDismissSyncNotice,
    navigate,
  } = useGameStore();

  const [speechLine, setSpeechLine] = useState<string | null>(null);
  const activeSkin = _SKINS.find((s) => s.id === adventureActiveSkinId) ?? _SKINS[0];
  const activeRun = adventureProgress.activeRun;
  const hasResumeForSelected = Boolean(activeRun && activeRun.chapterId === adventureSelectedChapterId);

  const ctaLabel = hasResumeForSelected ? 'TIẾP TỤC LEO THÁP' : 'LEO THÁP NGAY';

  const handleMascotTap = useCallback(() => {
    gameAudio.unlockOnGesture();
    gameAudio.playCue('UI_SELECT');
    const line = TBOT_LINES[Math.floor(Math.random() * TBOT_LINES.length)];
    setSpeechLine(line);
  }, []);

  return (
    <div
      className="flex h-full min-h-0 min-w-0 max-w-full flex-col justify-between overflow-hidden px-2.5 pb-1.5 pt-1"
      data-testid="lobby"
    >
      {/* Top Dojo Title & Mascot Stage */}
      <div className="relative flex min-h-0 min-w-0 w-full flex-1 flex-col items-center justify-between gap-1 overflow-hidden py-0.5">
        <div className="relative z-20 flex w-full min-w-0 shrink-0 items-center justify-between gap-2">
          <div className="rpg-pill whitespace-nowrap px-3 py-1 text-[11px] font-extrabold tracking-wider text-amber-200">
            VÕ ĐẠO THÁP
          </div>
          <button
            type="button"
            data-testid="lobby-collection-btn"
            onClick={() => navigate('_COLLECTION')}
            className="rpg-pill min-h-[40px] min-w-0 max-w-[60%] truncate border-sky-400/50 bg-sky-950/75 px-3 py-1 text-[11px] font-bold text-sky-200"
          >
            Trang phục: {activeSkin.name}
          </button>
        </div>

        {adventureSyncNotice && (
          <div
            role="status"
            data-testid="sync-notice"
            className="z-20 flex w-full min-w-0 shrink-0 flex-wrap items-center justify-between gap-1.5 rounded-xl border border-amber-400/40 bg-amber-950/85 px-2.5 py-1.5 text-[11px] text-amber-100"
          >
            <span className="min-w-0 flex-1 break-words">{adventureSyncNotice}</span>
            <div className="flex shrink-0 items-center gap-1">
              {adventurePendingRecoveryCount > 0 && (
                <button
                  type="button"
                  disabled={adventureSyncing}
                  onClick={() => void adventureRetryPendingSync()}
                  className="rounded-lg bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950"
                >
                  Đồng bộ
                </button>
              )}
              <button
                type="button"
                onClick={adventureDismissSyncNotice}
                className="rounded-lg border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-200"
              >
                Đóng
              </button>
            </div>
          </div>
        )}

        {/* Interactive Isometric Mascot Stage */}
        <div className="relative flex min-h-0 min-w-0 w-full flex-1 flex-col items-center justify-center overflow-hidden">
          {speechLine && (
            <div
              className="rpg-hero-bubble pointer-events-none absolute z-20 max-w-[92%] break-words text-center"
              style={{ top: 2, left: '50%', transform: 'translateX(-50%)' }}
              role="status"
            >
              {speechLine}
            </div>
          )}
          <LobbyMascotStage
            skinFilter={activeSkin.filter}
            onMascotTap={handleMascotTap}
          />
          <div
            className="rpg-pill pointer-events-none absolute z-20 max-w-[60%] truncate px-2.5 py-0.5 text-[10px] font-bold text-amber-200"
            style={{ bottom: 4, right: 4 }}
          >
            {activeSkin.name}
          </div>
        </div>
      </div>

      {/* Bottom Control Deck: Chapters, Primary CTA, Missions & Physical Profile */}
      <div className="z-10 shrink-0 space-y-1.5">
        {/* 3 Chapters Progress Strip */}
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Chọn chương">
          {CHAPTER_LIST.map((ch) => {
            const unlocked = adventureProgress.unlockedChapterIds.includes(ch.id);
            const completed = adventureProgress.completedChapterIds.includes(ch.id);
            const selected = adventureSelectedChapterId === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                disabled={!unlocked}
                data-testid={`chapter-${ch.id}`}
                onClick={() => adventureSelectChapter(ch.id)}
                className={`flex min-h-[46px] flex-col items-center justify-center rounded-xl border px-1.5 py-1 text-center transition ${
                  selected
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                    : unlocked
                      ? 'border-slate-700 bg-slate-900/85 text-slate-200'
                      : 'border-slate-800 bg-slate-950/70 text-slate-500 opacity-65'
                }`}
              >
                <span className="text-[10px] font-extrabold uppercase tracking-wide">
                  Chương {ch.order} {completed ? '✓' : !unlocked ? '🔒' : ''}
                </span>
                <span className="mt-0.5 w-full truncate text-[11px] font-bold">{ch.name}</span>
              </button>
            );
          })}
        </div>

        {/* Climb mode picker */}
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Chọn chế độ leo tháp">
          {CLIMB_MODE_LIST.map((m) => {
            const selected = adventureClimbMode === m.id;
            const best = adventureBestHeightByMode[m.id] ?? 0;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`mode-${m.id}`}
                onClick={() => adventureSetClimbMode(m.id)}
                className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border px-2.5 py-1 text-left transition ${
                  selected
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                    : 'border-slate-700 bg-slate-900/85 text-slate-200'
                }`}
              >
                <span className="text-[12px] font-extrabold">{m.name}</span>
                <span className="text-[10px] text-slate-300">{m.tagline}</span>
                <span className="text-[10px] font-bold text-emerald-300">Kỷ lục: {Math.round(best / 10)} m</span>
              </button>
            );
          })}
        </div>

        {/* Optional challenge modifiers (harder = more coins, never stat changes) */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Thử thách thêm">
          {CLIMB_MODIFIER_LIST.map((m) => {
            const on = adventureModifiers.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={on}
                title={m.description}
                data-testid={`modifier-${m.id}`}
                onClick={() => adventureToggleModifier(m.id)}
                className={`min-h-[32px] rounded-full border px-2.5 text-[11px] font-bold transition ${
                  on
                    ? 'border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-100'
                    : 'border-slate-700 bg-slate-900/85 text-slate-300'
                }`}
              >
                {m.name} +{Math.round(m.coinBonus * 100)}%
              </button>
            );
          })}
        </div>

        {/* Big Play / Continue CTA */}
        <button
          type="button"
          data-testid="play-cta"
          onClick={() => adventureStartOrContinueRun(adventureSelectedChapterId)}
          className="rpg-btn-primary rpg-cta-shimmer flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl text-base font-extrabold tracking-wide shadow-lg"
        >
          <span>{ctaLabel}</span>
        </button>

        {/* Prominent Daily Missions & Physical Profile Cards */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="lobby-missions-btn"
            onClick={() => navigate('U05_MISSIONS')}
            className="rpg-hud-bar flex min-h-[48px] min-w-0 flex-col justify-center px-2.5 py-1 text-left"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-extrabold text-emerald-300">Nhiệm vụ</span>
            </div>
            <span className="mt-0.5 truncate text-[10px] text-slate-300">
              Vận động &amp; Quiz võ đạo
            </span>
          </button>

          <button
            type="button"
            data-testid="lobby-profile-btn"
            onClick={() => navigate('U12_COMMANDER')}
            className="rpg-hud-bar flex min-h-[48px] min-w-0 flex-col justify-center px-2.5 py-1 text-left"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-extrabold text-amber-300">Hồ sơ</span>
              <span className="shrink-0 whitespace-nowrap text-xs font-extrabold text-white">Thể chất</span>
            </div>
            <span className="mt-0.5 truncate text-[10px] text-slate-300">
              Đồng bộ sức mạnh thực tế
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
