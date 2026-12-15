import { useState } from 'react';
import { gameAudio } from '../../audio/GameAudioDirector';
import { V7_SKINS, useGameStore } from '../../state/useGameStore';
import { CHAPTER_LIST } from '../catalog/chapters';
import { getUltimateSpec } from '../catalog/ultimates';

const TBOT_LINES = [
  'Sẵn sàng leo Võ Đạo Tháp!',
  'Nhảy chuẩn xác, hạ gục Boss đỉnh tháp!',
  'Tập luyện mỗi ngày để mạnh mẽ hơn!',
  'Giữ nút Nhảy để tích KI thật chuẩn!',
];

export function V7LobbyScreen() {
  const {
    dailyPoints,
    v7Progress,
    v7SelectedChapterId,
    v7ActiveSkinId,
    v7SelectChapter,
    v7StartOrContinueRun,
    navigate,
  } = useGameStore();

  const [speechLine, setSpeechLine] = useState<string | null>(null);
  const activeSkin = V7_SKINS.find((s) => s.id === v7ActiveSkinId) ?? V7_SKINS[0];
  const equippedUlt = getUltimateSpec(v7Progress.equippedUltimateId);
  const activeRun = v7Progress.activeRun;
  const hasResumeForSelected = Boolean(activeRun && activeRun.chapterId === v7SelectedChapterId);

  const ctaLabel = hasResumeForSelected
    ? activeRun?.scene === 'BOSS_GATE' || activeRun?.scene === 'ULTIMATE_EQUIP'
      ? 'VÀO CỔNG BOSS'
      : activeRun?.scene === 'BOSS_COMBAT' || activeRun?.scene === 'BOSS_PRACTICE'
        ? 'TIẾP TỤC ĐẤU BOSS'
        : 'TIẾP TỤC LEO THÁP'
    : 'LEO THÁP NGAY';

  const handleMascotTap = () => {
    gameAudio.unlockOnGesture();
    gameAudio.playCue('UI_SELECT');
    const line = TBOT_LINES[Math.floor(Math.random() * TBOT_LINES.length)];
    setSpeechLine(line);
  };

  return (
    <div
      className="flex h-full min-h-0 flex-col justify-between px-2.5 pb-1.5 pt-1"
      data-testid="v7-lobby"
    >
      {/* Top Dojo Title & Mascot Stage */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-between gap-1 overflow-hidden py-0.5">
        <div className="relative z-20 flex w-full shrink-0 items-center justify-between gap-2">
          <div className="rpg-pill whitespace-nowrap px-3 py-1 text-[11px] font-extrabold tracking-wider text-amber-200">
            VÕ ĐẠO THÁP
          </div>
          <button
            type="button"
            data-testid="v7-lobby-collection-btn"
            onClick={() => navigate('V7_COLLECTION')}
            className="rpg-pill min-h-[40px] max-w-[60%] truncate border-sky-400/50 bg-sky-950/75 px-3 py-1 text-[11px] font-bold text-sky-200"
          >
            Tuyệt kỹ: {equippedUlt.name}
          </button>
        </div>

        {/* Mascot TBot */}
        <div className="relative flex min-h-0 w-full flex-1 flex-col items-center justify-center overflow-hidden">
          {speechLine && (
            <div className="rpg-hero-bubble pointer-events-none z-20 mb-0.5 shrink-0" role="status">
              {speechLine}
            </div>
          )}
          <button
            type="button"
            onClick={handleMascotTap}
            aria-label="Chạm TBot để tương tác"
            className="relative z-10 flex min-h-0 w-full flex-1 items-center justify-center bg-transparent"
          >
            <img
              src="/game/v7/tbot.webp"
              alt="TBot"
              onError={(e) => {
                e.currentTarget.src = '/images/chibi/goat-chatbot.png';
              }}
              className="object-contain"
              style={{
                height: 'clamp(48px, 13dvh, 150px)',
                maxHeight: 'calc(100% - 22px)',
                width: 'auto',
                filter: `${activeSkin.filter === 'none' ? '' : `${activeSkin.filter} `}drop-shadow(0 8px 14px rgba(2, 6, 23, 0.75))`,
              }}
            />
          </button>
          <div className="rpg-pill shrink-0 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
            {activeSkin.name}
          </div>
        </div>
      </div>

      {/* Bottom Control Deck: Chapters, Primary CTA, Missions & Physical Profile */}
      <div className="z-10 shrink-0 space-y-2">
        {/* 3 Chapters Progress Strip */}
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Chọn chương">
          {CHAPTER_LIST.map((ch) => {
            const unlocked = v7Progress.unlockedChapterIds.includes(ch.id);
            const completed = v7Progress.completedChapterIds.includes(ch.id);
            const selected = v7SelectedChapterId === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                disabled={!unlocked}
                data-testid={`v7-chapter-${ch.id}`}
                onClick={() => v7SelectChapter(ch.id)}
                className={`flex min-h-[52px] flex-col items-center justify-center rounded-xl border px-1.5 py-1 text-center transition ${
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

        {/* Big Play / Continue CTA */}
        <button
          type="button"
          data-testid="v7-play-cta"
          onClick={() => v7StartOrContinueRun(v7SelectedChapterId)}
          className="rpg-btn-primary rpg-cta-shimmer flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-base font-extrabold tracking-wide shadow-lg"
        >
          <span>{ctaLabel}</span>
        </button>

        {/* Prominent Daily Missions & Physical Profile Cards */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="v7-lobby-missions-btn"
            onClick={() => navigate('U05_MISSIONS')}
            className="rpg-hud-bar flex min-h-[54px] min-w-0 flex-col justify-center px-2.5 py-1.5 text-left"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-extrabold text-emerald-300">Nhiệm vụ</span>
              <span className="shrink-0 whitespace-nowrap text-xs font-extrabold text-white">{dailyPoints}/100</span>
            </div>
            <span className="mt-0.5 truncate text-[10px] text-slate-300">
              Vận động &amp; Quiz võ đạo
            </span>
          </button>

          <button
            type="button"
            data-testid="v7-lobby-profile-btn"
            onClick={() => navigate('U12_COMMANDER')}
            className="rpg-hud-bar flex min-h-[54px] min-w-0 flex-col justify-center px-2.5 py-1.5 text-left"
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
