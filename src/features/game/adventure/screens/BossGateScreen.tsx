import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useGameStore } from '../../state/useGameStore';
import { getChapterDefinition } from '../catalog/chapters';
import { ENHANCEMENT_CATALOG, TECHNIQUE_CATALOG } from '../catalog/skills';
import { ULTIMATE_LIST } from '../catalog/ultimates';

export function BossGateScreen() {
  const {
    adventureProgress,
    adventureSelectedChapterId,
    adventureEquipUltimate,
    adventureStartBossAttempt,
    navigate,
  } = useGameStore();

  const activeRun = adventureProgress.activeRun;
  const chapter = getChapterDefinition(activeRun?.chapterId ?? adventureSelectedChapterId);
  const boss = chapter.boss;
  const build = activeRun?.climbingBuild;
  const equippedUltId = adventureProgress.equippedUltimateId;

  const enhancementEntries = build
    ? (Object.entries(build.enhancements) as Array<[keyof typeof ENHANCEMENT_CATALOG, number]>).filter(
        ([, count]) => count > 0
      )
    : [];

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-slate-950/95 px-3 py-2"
      data-testid="boss-gate-screen"
    >
      <SubScreenHeader
        title={`Cổng Boss · Chương ${chapter.order}`}
        fallback="U04_HUB"
      />

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto py-2">
        {/* Boss Preview Card */}
        <div
          className="rounded-2xl border p-3.5"
          style={{
            borderColor: `${boss.themeColor}66`,
            background: 'linear-gradient(180deg, rgba(24,47,62,0.92) 0%, rgba(12,24,36,0.96) 100%)',
          }}
        >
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
              <div className="font-extrabold text-sky-300">{boss.fanCountPhase1}–{boss.fanCountPhase2} tia</div>
            </div>
          </div>
        </div>

        {/* Current Climbing Build */}
        <div className="rounded-2xl border border-slate-700/80 bg-slate-900/85 p-3">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
            BỘ KỸ NĂNG ĐÃ NHẬN KHI LEO THÁP
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(build?.techniques ?? ['tolo', 'shot']).map((tid) => {
              const t = TECHNIQUE_CATALOG[tid];
              return (
                <span
                  key={tid}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-bold text-amber-100"
                >
                  {t?.name ?? tid}
                </span>
              );
            })}
          </div>
          {enhancementEntries.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {enhancementEntries.map(([eid, count]) => (
                <span
                  key={eid}
                  className="rounded-lg bg-emerald-950/70 px-2 py-0.5 text-[10px] font-semibold text-emerald-200"
                >
                  {ENHANCEMENT_CATALOG[eid]?.name ?? eid} ×{count}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Ultimate Selector (Equip 1 owned) */}
        <div className="rounded-2xl border border-slate-700/80 bg-slate-900/85 p-3">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
            CHỌN 1 TUYỆT KỸ (ULTIMATE)
          </div>
          <div className="mt-2 space-y-2">
            {ULTIMATE_LIST.map((ult) => {
              const owned = adventureProgress.ownedUltimateIds.includes(ult.id);
              const equipped = equippedUltId === ult.id;
              return (
                <button
                  key={ult.id}
                  type="button"
                  disabled={!owned}
                  data-testid={`gate-ult-${ult.id}`}
                  onClick={() => owned && adventureEquipUltimate(ult.id)}
                  className={`w-full rounded-xl border p-2.5 text-left ${
                    equipped
                      ? 'border-amber-400 bg-amber-500/20'
                      : owned
                        ? 'border-slate-700 bg-slate-800/80'
                        : 'border-slate-800 bg-slate-950/70 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-amber-200">{ult.name}</span>
                    <span className="text-[10px] font-bold text-emerald-300">
                      {equipped ? 'Đang trang bị ✓' : owned ? 'Chọn' : 'Chưa mở'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">
                    {owned ? ult.description : ult.unlockCondition}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Enter Arena CTAs */}
      <div className="shrink-0 space-y-2 border-t border-slate-800 pt-2 pb-1">
        <button
          type="button"
          data-testid="enter-arena-btn"
          onClick={() => adventureStartBossAttempt()}
          className="rpg-btn-primary min-h-[48px] w-full text-sm font-extrabold"
        >
          Vào Đấu Boss
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => adventureStartBossAttempt({ practice: true })}
            className="rpg-btn-secondary min-h-[40px] text-xs font-bold text-sky-200"
          >
            Tập kỹ thuật trước
          </button>
          <button
            type="button"
            onClick={() => navigate('_CLIMBING')}
            className="rpg-btn-secondary min-h-[40px] text-xs font-bold text-slate-200"
          >
            Quay lại leo tháp
          </button>
        </div>
      </div>
    </div>
  );
}
