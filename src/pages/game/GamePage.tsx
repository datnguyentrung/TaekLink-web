import { Suspense, lazy } from 'react';

const GameApp = lazy(() => import('@/features/game/app/GameApp').then((m) => ({ default: m.GameApp })));

export default function GamePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[100dvh] items-center justify-center bg-slate-950 text-sm font-bold text-amber-300">
          Đang tải TaekLink Võ Đường...
        </div>
      }
    >
      <GameApp />
    </Suspense>
  );
}
