import { useGameImmersive } from '../immersive/useGameImmersive';
import { resolveAccountProgression } from '../progression/account-level';
import { useGameStore } from '../state/useGameStore';
import { IconClock, IconGear } from './GameIcons';

interface PlayerHUDProps {
  showPlaytimePill?: boolean;
}

export function PlayerHUD({ showPlaytimePill = false }: PlayerHUDProps) {
  const { profile, wallet, stamina, staminaMax, policy, gameplayUsedSec, navigate } = useGameStore();
  const { capabilities, isFullscreen, toggleFullscreen } = useGameImmersive();
  const remainMin = Math.max(0, Math.floor((policy.dailyGameplayLimitSec - gameplayUsedSec) / 60));
  const avatarSrc = `/character/${profile.visualId === 'P02' ? 'p02_commander_female' : 'p01_commander_male'}/character.png`;
  const stPct = Math.min(100, Math.max(0, (stamina / Math.max(1, staminaMax)) * 100));
  const prog = resolveAccountProgression(profile.accountXp);
  const ringRadius = 21;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - prog.progressPct / 100);

  return (
    <header className="z-20 shrink-0 px-2.5">
      <div className="rpg-hud-bar flex items-center justify-between gap-2 px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => navigate('U12_COMMANDER')}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-label="Hồ sơ chỉ huy"
        >
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
            <svg
              className="rpg-xp-ring pointer-events-none absolute inset-0 h-12 w-12 -rotate-90"
              viewBox="0 0 48 48"
              aria-hidden="true"
            >
              <circle
                cx="24"
                cy="24"
                r={ringRadius}
                fill="none"
                stroke="rgba(148, 163, 184, 0.28)"
                strokeWidth="3"
              />
              <circle
                cx="24"
                cy="24"
                r={ringRadius}
                fill="none"
                stroke="#fbbf24"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-slate-900">
              <img src={avatarSrc} alt="Chỉ huy" className="h-9 w-9 object-contain" />
            </div>
            <span
              className="absolute left-1/2 -translate-x-1/2 rounded-full border border-amber-200 bg-amber-500 px-1.5 text-[9px] font-extrabold text-slate-950"
              style={{ bottom: -4, lineHeight: 1.3 }}
            >
              Lv.{prog.level}
            </span>
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-xs font-extrabold text-slate-100">Võ sinh</div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-900/90">
              <div className="h-full bg-emerald-400" style={{ width: `${stPct}%` }} />
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] font-bold">
              <span className="text-emerald-300">{stamina}/{staminaMax} ST</span>
              <span className="text-amber-300">
                {prog.isMaxLevel ? 'XP MAX' : `XP ${prog.xpInLevel}/${prog.xpForNextLevel}`}
              </span>
            </div>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => navigate('U35_SHOP')}
            className="rpg-pill flex min-h-[44px] items-center gap-1 px-2 py-1 text-xs font-extrabold text-amber-200"
            aria-label={`Vàng ${wallet.goldG}`}
          >
            <img src="/items/G_COIN.png" alt="" className="h-4 w-4 shrink-0 object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            <span>{wallet.goldG}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('U35_SHOP')}
            className="rpg-pill flex min-h-[44px] items-center gap-1 px-2 py-1 text-xs font-extrabold text-cyan-200"
            aria-label={`Điểm chuyên cần ${wallet.attendanceJ}`}
          >
            <img src="/items/J_TOKEN.png" alt="" className="h-4 w-4 shrink-0 object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            <span>{wallet.attendanceJ}</span>
          </button>
          {capabilities.strategy === 'FULLSCREEN_WITH_SCROLL_FALLBACK' && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="rpg-desktop-fullscreen-toggle flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-600 bg-slate-900/90 text-slate-200"
              aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              aria-pressed={isFullscreen}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {isFullscreen ? (
                  <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                ) : (
                  <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                )}
              </svg>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('U43_SETTINGS')}
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-600 bg-slate-900/90 text-slate-200"
            aria-label="Cài đặt"
          >
            <IconGear size={18} />
          </button>
        </div>
      </div>

      {showPlaytimePill && (
        <div className="mt-1.5 flex justify-center">
          <div className="rpg-playtime-pill inline-flex items-center gap-1.5 px-3 py-0.5 text-[10px] font-bold text-amber-200">
            <IconClock size={12} />
            <span>Còn {remainMin} phút chơi</span>
          </div>
        </div>
      )}
    </header>
  );
}
