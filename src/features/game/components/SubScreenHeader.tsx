import type { ReactNode } from 'react';
import { useGameStore, type GameScreenId } from '../state/useGameStore';
import { IconBack } from '../ui/GameIcons';

interface SubScreenHeaderProps {
  title: string;
  fallback?: GameScreenId;
  rightSlot?: ReactNode;
  backLabel?: string;
}

export function SubScreenHeader({
  title,
  fallback = 'U04_HUB',
  rightSlot,
}: SubScreenHeaderProps) {
  const goBack = useGameStore((s) => s.goBack);

  return (
    <div className="rpg-topbar flex items-center justify-between gap-2 px-2 py-1">
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => goBack(fallback)}
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-amber-200"
          aria-label="Quay lại"
        >
          <IconBack size={20} />
        </button>
        <h2 className="truncate text-sm font-extrabold uppercase tracking-wider text-amber-100">{title}</h2>
      </div>
      {rightSlot && <div className="shrink-0 pr-1.5">{rightSlot}</div>}
    </div>
  );
}
