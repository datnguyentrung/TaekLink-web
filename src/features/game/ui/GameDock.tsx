import type { ComponentType } from 'react';
import { useGameStore, type GameScreenId } from '../state/useGameStore';
import { IconDobok, IconDojo, IconScroll, IconSpark, IconTrophy } from './GameIcons';

const DOCK_TABS: Array<{ id: GameScreenId; label: string; Icon: ComponentType<{ size?: number }> }> = [
  { id: 'U04_HUB', label: 'Võ đường', Icon: IconDojo },
  { id: 'U05_MISSIONS', label: 'Nhiệm vụ', Icon: IconScroll },
  { id: 'U12_COMMANDER', label: 'Thể chất', Icon: IconDobok },
  { id: 'V7_COLLECTION', label: 'Tuyệt kỹ', Icon: IconSpark },
  { id: 'U39_ACHIEVEMENTS', label: 'Thành tựu', Icon: IconTrophy },
];

export function GameDock() {
  const { screen, navigate } = useGameStore();

  return (
    <div className="rpg-dock-wrap z-20 shrink-0">
      <nav className="rpg-dock grid grid-cols-5" aria-label="Điều hướng chính">
        {DOCK_TABS.map(({ id, label, Icon }) => {
          const active = screen === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id)}
              className={`rpg-dock-item flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
                active ? 'rpg-dock-item--active' : 'text-slate-300'
              }`}
            >
              <span className="rpg-dock-icon">
                <Icon size={20} />
              </span>
              <span className="truncate leading-none">{label}</span>
              {active && <span className="rpg-dock-bar" />}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
