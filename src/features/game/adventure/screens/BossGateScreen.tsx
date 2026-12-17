import { getUltimateSpec } from '../catalog/ultimates';
import { BOSS_FLOOR_URLS, BOSS_SPRITE_URLS } from '../boss/BossRenderer';
import { useEffect, useState } from 'react';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useGameStore } from '../../state/useGameStore';
import { getChapterDefinition } from '../catalog/chapters';
import {
  ENHANCEMENT_CATALOG,
  TECHNIQUE_CATALOG,
  normalizeTechniqueId,
} from '../catalog/skills';
import { TechniqueIcon } from '../components/TechniqueIcon';
import type { TechniqueId } from '../contracts/adventure.types';

function isViewportLandscape(): boolean {
  if (typeof window === 'undefined') return true;
  return window.innerWidth >= window.innerHeight;
}

export function BossGateScreen() {
  const {
    adventureProgress,
    adventureSelectedChapterId,
    adventureStartBossAttempt,
    adventureSyncing,
  } = useGameStore();

  const [isLandscape, setIsLandscape] = useState<boolean>(isViewportLandscape);
  const [entering, setEntering] = useState(false);

  useEffect(() => {
    const onResize = () => setIsLandscape(isViewportLandscape());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const activeRun = adventureProgress.activeRun;
  const chapter = getChapterDefinition(activeRun?.chapterId ?? adventureSelectedChapterId);
  const boss = chapter.boss;
  const ultimate = getUltimateSpec(adventureProgress.equippedUltimateId || activeRun?.equippedUltimateId || 'cuon360');
  const build = activeRun?.climbingBuild;

  const equippedLoadout: TechniqueId[] = Array.from(
    new Set<TechniqueId>(
      (adventureProgress.equippedLoadout?.length
        ? adventureProgress.equippedLoadout
        : ['tolo', 'bande']
      ).map(normalizeTechniqueId)
    )
  ).slice(0, 2);

  const enhancementEntries = build
    ? (Object.entries(build.enhancements) as Array<[keyof typeof ENHANCEMENT_CATALOG, number]>).filter(
        ([, count]) => count > 0
      )
    : [];

  const handleEnterBoss = async () => {
    if (entering || adventureSyncing) return;
    setEntering(true);
    try {
      // Best-effort fullscreen + landscape lock (gracefully ignored on iOS Safari / unsupported browsers)
      const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
      }
      if (!isLandscape && orient?.lock) {
        await orient.lock('landscape').catch(() => undefined);
      }
    } catch {
      // BossArenaScreen rotates its playfield if the viewport stays in portrait.
    }
    try {
      await adventureStartBossAttempt();
    } finally {
      setEntering(false);
    }
  };

  return (
    <div
      className="boss-gate flex h-full min-h-0 flex-col px-3 py-2 text-slate-100"
      style={{ backgroundImage: `linear-gradient(180deg, #02061777, #020617ed), url("${BOSS_FLOOR_URLS[boss.id]}")` }}
      data-testid="boss-gate-screen"
    >
      <SubScreenHeader
        title={`Cổng Boss · Chương ${chapter.order}`}
        fallback="U04_HUB"
      />

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto py-2">
        {/* Orientation Prompt Card (SVG 04) */}
        <div
          className={`rounded-2xl border p-3.5 text-center ${
            isLandscape
              ? 'border-emerald-500/50 bg-emerald-950/30'
              : 'border-amber-400/60 bg-amber-950/30'
          }`}
          data-testid="boss-orientation-prompt"
        >
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
            BOSS ARENA · LANDSCAPE
          </div>
          <p className="mt-1 text-xs font-semibold text-slate-200">
            {isLandscape
              ? 'Thiết bị đã ở chế độ ngang — Sẵn sàng chiến đấu!'
              : 'Đấu trường sẽ tự chuyển sang bố cục ngang khi vào trận.'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Boss chỉ bắt đầu tấn công sau khi bạn đã sẵn sàng.
          </p>
        </div>

        {/* Boss Preview Card */}
        <div
          className="boss-gate-preview rounded-2xl border p-3.5"
          style={{
            borderColor: `${boss.themeColor}66`,
            background: 'linear-gradient(180deg, rgba(24,47,62,0.92) 0%, rgba(12,24,36,0.96) 100%)',
          }}
        >
          <div className="boss-gate-portrait">
            <img src={BOSS_SPRITE_URLS[boss.id]} alt="" />
          </div>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
            ĐỐI THỦ ĐỈNH THÁP
          </div>
          <h2 className="mt-0.5 text-lg font-extrabold text-white">{boss.name}</h2>
          <p className="text-xs text-slate-300">{boss.title}</p>
          <div className="mt-2.5 grid grid-cols-3 gap-2 text-center text-[11px]">
            <div className="rounded-xl bg-slate-900/80 p-2">
              <div className="text-slate-400">Sinh lực</div>
              <div className="font-extrabold text-rose-300">{boss.maxHp} HP</div>
            </div>
            <div className="rounded-xl bg-slate-900/80 p-2">
              <div className="text-slate-400">Đòn vùng</div>
              <div className="font-extrabold text-amber-300">{boss.circleDamage} DMG</div>
            </div>
            <div className="rounded-xl bg-slate-900/80 p-2">
              <div className="text-slate-400">Đạn</div>
              <div className="font-extrabold text-sky-300">
                {boss.fanCountPhase1}–{boss.fanCountPhase2} tia
              </div>
            </div>
          </div>
        </div>

        {/* Locked Run Loadout Snapshot */}
        <div className="rounded-2xl border border-slate-700/80 bg-slate-900/85 p-3">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
            BỘ KỸ THUẬT TRONG LƯỢT CHƠI (ĐÃ KHÓA)
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {equippedLoadout.map((tid, idx) => {
              const t = TECHNIQUE_CATALOG[tid];
              return (
                <div
                  key={tid}
                  className="flex min-w-0 flex-col items-center rounded-xl border border-slate-700 bg-slate-800/80 p-2 text-center"
                >
                  <span className="text-[9px] font-bold uppercase text-slate-400">
                    Chiêu {idx + 1}
                  </span>
                  <div className="my-1">
                    <TechniqueIcon id={tid} size={26} />
                  </div>
                  <span className="w-full break-words text-[11px] font-extrabold text-white">
                    {t?.shortName ?? tid}
                  </span>
                </div>
              );
            })}
            <div className="flex min-w-0 flex-col items-center rounded-xl border border-amber-500/40 bg-amber-950/30 p-2 text-center">
              <span className="text-[9px] font-bold uppercase text-amber-300">Chiêu 3</span>
              <div className="my-1">
                <TechniqueIcon id={ultimate.id} size={26} />
              </div>
              <span className="w-full break-words text-[11px] font-extrabold text-amber-100">
                {ultimate.name}
              </span>
            </div>
          </div>
        </div>

        {/* Climbing Skill Buffs Carried Over */}
        <div className="rounded-2xl border border-slate-700/80 bg-slate-900/85 p-3">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
            THẺ KỸ NĂNG (BUFF) MANG TỪ LEO THÁP ({enhancementEntries.length})
          </div>
          {enhancementEntries.length === 0 ? (
            <p className="mt-1.5 text-xs text-slate-400">
              Chưa nhặt thẻ kỹ năng nào khi leo tháp. Bạn vẫn có thể nhặt buff rơi trong Boss Arena!
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {enhancementEntries.map(([eid, stacks]) => {
                const spec = ENHANCEMENT_CATALOG[eid];
                return (
                  <span
                    key={eid}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-2 py-1 text-[11px] font-bold text-emerald-200"
                  >
                    {spec?.name ?? eid} ×{stacks}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Footer Enter Boss CTA */}
      <div className="shrink-0 border-t border-slate-800/80 pt-2">
        <button
          type="button"
          data-testid="enter-boss-arena-btn"
          disabled={entering || adventureSyncing}
          onClick={() => void handleEnterBoss()}
          className="flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-gradient-to-r from-rose-500 to-amber-500 px-4 text-sm font-black uppercase tracking-wide text-slate-950 shadow-lg transition disabled:opacity-50"
        >
          {entering || adventureSyncing ? 'Đang vào đấu trường...' : 'VÀO BOSS ARENA'}
        </button>
      </div>
    </div>
  );
}
