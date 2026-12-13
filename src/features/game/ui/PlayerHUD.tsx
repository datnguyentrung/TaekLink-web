import { useGameStore } from '../state/useGameStore';
import { IconClock, IconGear } from './GameIcons';

interface PlayerHUDProps {
  showPlaytimePill?: boolean;
}

export function PlayerHUD({ showPlaytimePill = false }: PlayerHUDProps) {
  const { profile, wallet, stamina, staminaMax, policy, gameplayUsedSec, navigate } = useGameStore();
  const remainMin = Math.max(0, Math.floor((policy.dailyGameplayLimitSec - gameplayUsedSec) / 60));
  const avatarSrc = `/character/${profile.visualId === 'P02' ? 'p02_commander_female' : 'p01_commander_male'}/character.png`;
  const stPct = Math.min(100, Math.max(0, (stamina / Math.max(1, staminaMax)) * 100));

  return (
    <header className="z-20 shrink-0 px-2.5 pt-2">
      <div className="rpg-hud-bar flex items-center justify-between gap-2 px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => navigate('U12_COMMANDER')}
          className="flex min-w-0 items-center gap-2 text-left"
          aria-label="Hồ sơ chỉ huy"
        >
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
            <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border-2 border-amber-400 bg-slate-900">
              <img src={avatarSrc} alt="Chỉ huy" className="h-10 w-10 object-contain" />
            </div>
            <span
              className="absolute rounded-full border border-amber-200 bg-amber-500 px-1.5 text-[9px] font-extrabold text-slate-950"
              style={{ bottom: -4, lineHeight: 1.3 }}
            >
              Lv.{profile.accountLevel}
            </span>
          </div>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-xs font-extrabold text-slate-100">Võ sinh</div>
            <div className="mt-1 h-2 w-20 overflow-hidden rounded-full bg-slate-900/90">
              <div className="h-full bg-emerald-400" style={{ width: `${stPct}%` }} />
            </div>
            <div className="mt-0.5 text-[10px] font-bold text-emerald-300">
              {stamina}/{staminaMax} ST
            </div>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => navigate('U35_SHOP')}
            className="rpg-pill flex min-h-[44px] items-center gap-1 px-2.5 py-1 text-xs font-extrabold text-amber-200"
            aria-label={`Vàng ${wallet.goldG}`}
          >
            <img src="/items/G_COIN.png" alt="" className="h-4 w-4 shrink-0 object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            <span>{wallet.goldG}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('U35_SHOP')}
            className="rpg-pill flex min-h-[44px] items-center gap-1 px-2.5 py-1 text-xs font-extrabold text-cyan-200"
            aria-label={`Điểm chuyên cần ${wallet.attendanceJ}`}
          >
            <img src="/items/J_TOKEN.png" alt="" className="h-4 w-4 shrink-0 object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            <span>{wallet.attendanceJ}</span>
          </button>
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
