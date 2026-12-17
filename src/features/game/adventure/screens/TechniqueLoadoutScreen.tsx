import { useState } from 'react';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useGameStore } from '../../state/useGameStore';
import { getChapterDefinition } from '../catalog/chapters';
import {
  TECHNIQUE_CATALOG,
  normalizeTechniqueId,
} from '../catalog/skills';
import { TECHNIQUE_VISUALS, ULTIMATE_VISUALS } from '../catalog/technique-visuals';
import { TechniqueIcon } from '../components/TechniqueIcon';
import type { TechniqueCastMode, TechniqueId } from '../contracts/adventure.types';

const CAST_MODE_LABEL: Record<TechniqueCastMode, string> = {
  AUTO_TARGET: 'Tự ngắm',
  DIRECTIONAL: 'Chọn hướng',
  GROUND_TARGET: 'Chọn vị trí',
};

export function TechniqueLoadoutScreen() {
  const {
    adventureProgress,
    adventureSelectedChapterId,
    adventureEquipLoadout,
    adventureStartRun,
    adventureSyncing,
    navigate,
  } = useGameStore();

  const chapter = getChapterDefinition(adventureSelectedChapterId);
  const ownedTechniques: TechniqueId[] = Array.from(
    new Set<TechniqueId>([
      'tolo',
      'bande',
      ...(adventureProgress.ownedTechniqueIds ?? []).map(normalizeTechniqueId),
      ...(adventureProgress.equippedLoadout ?? []).map(normalizeTechniqueId),
    ])
  );

  const initialEquipped: TechniqueId[] = Array.from(
    new Set<TechniqueId>(
      (adventureProgress.equippedLoadout?.length
        ? adventureProgress.equippedLoadout
        : ['tolo', 'bande']
      )
        .map(normalizeTechniqueId)
        .filter((id) => ownedTechniques.includes(id))
    )
  ).slice(0, 2);

  const [slot1, setSlot1] = useState<TechniqueId | null>(initialEquipped[0] ?? ownedTechniques[0] ?? null);
  const [slot2, setSlot2] = useState<TechniqueId | null>(
    initialEquipped[1] ?? ownedTechniques.find((id) => id !== (initialEquipped[0] ?? ownedTechniques[0])) ?? null
  );
  const [activeSlot, setActiveSlot] = useState<1 | 2>(1);

  const hasEnoughOwned = ownedTechniques.length >= 2;
  const canStart = Boolean(slot1 && slot2 && slot1 !== slot2 && !adventureSyncing);

  const handleSelectTechnique = (tid: TechniqueId) => {
    if (!ownedTechniques.includes(tid)) return;
    if (activeSlot === 1) {
      if (slot2 === tid) {
        setSlot2(slot1);
      }
      setSlot1(tid);
      setActiveSlot(2);
    } else {
      if (slot1 === tid) {
        setSlot1(slot2);
      }
      setSlot2(tid);
      setActiveSlot(1);
    }
  };

  const handleConfirmStart = async () => {
    if (!slot1 || !slot2 || slot1 === slot2) return;
    const nextLoadout: TechniqueId[] = [slot1, slot2];
    await adventureEquipLoadout(nextLoadout);
    await adventureStartRun(chapter.id);
  };

  const spec1 = slot1 ? TECHNIQUE_CATALOG[slot1] : null;
  const spec2 = slot2 ? TECHNIQUE_CATALOG[slot2] : null;

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-slate-950/95 px-3 py-2 text-slate-100"
      data-testid="technique-loadout-screen"
    >
      <SubScreenHeader
        title={`Chuẩn Bị Chiến Đấu · Chương ${chapter.order}`}
        fallback="U04_HUB"
      />

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto py-2">
        {/* 3 Active Slots: Chiêu 1, Chiêu 2, Chiêu 3 (Cuốn 360 cố định) */}
        <div className="grid grid-cols-3 gap-2">
          {/* Slot 1 */}
          <button
            type="button"
            data-testid="loadout-slot-1"
            onClick={() => setActiveSlot(1)}
            className={`flex min-w-0 flex-col items-center rounded-2xl border p-2.5 text-center transition ${
              activeSlot === 1
                ? 'border-amber-400 bg-amber-500/15 shadow-[0_0_16px_rgba(245,158,11,0.2)]'
                : 'border-slate-700 bg-slate-900/90'
            }`}
          >
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Chiêu 1
            </span>
            <div className="my-2 flex h-12 w-12 items-center justify-center rounded-full bg-slate-800/90">
              {slot1 ? <TechniqueIcon id={slot1} size={32} /> : <span className="text-slate-500">—</span>}
            </div>
            <div className="w-full truncate text-xs font-extrabold text-white">
              {spec1?.name ?? 'Chưa chọn'}
            </div>
            <div className="mt-0.5 text-[10px] font-semibold text-amber-300">
              {activeSlot === 1 ? 'Đang chỉnh' : 'Đã trang bị'}
            </div>
          </button>

          {/* Slot 2 */}
          <button
            type="button"
            data-testid="loadout-slot-2"
            onClick={() => setActiveSlot(2)}
            className={`flex min-w-0 flex-col items-center rounded-2xl border p-2.5 text-center transition ${
              activeSlot === 2
                ? 'border-sky-400 bg-sky-500/15 shadow-[0_0_16px_rgba(56,189,248,0.2)]'
                : 'border-slate-700 bg-slate-900/90'
            }`}
          >
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Chiêu 2
            </span>
            <div className="my-2 flex h-12 w-12 items-center justify-center rounded-full bg-slate-800/90">
              {slot2 ? <TechniqueIcon id={slot2} size={32} /> : <span className="text-slate-500">—</span>}
            </div>
            <div className="w-full truncate text-xs font-extrabold text-white">
              {spec2?.name ?? 'Chưa chọn'}
            </div>
            <div className="mt-0.5 text-[10px] font-semibold text-sky-300">
              {activeSlot === 2 ? 'Đang chỉnh' : 'Đã trang bị'}
            </div>
          </button>

          {/* Slot 3: Ultimate cố định */}
          <div
            data-testid="loadout-slot-ultimate"
            className="flex min-w-0 flex-col items-center rounded-2xl border border-amber-500/50 bg-amber-950/35 p-2.5 text-center"
          >
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              Chiêu 3
            </span>
            <div className="my-2 flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/20">
              <TechniqueIcon id="cuon360" size={32} />
            </div>
            <div className="w-full truncate text-xs font-extrabold text-amber-100">
              {ULTIMATE_VISUALS.cuon360?.displayName ?? 'Cuốn 360'}
            </div>
            <div className="mt-0.5 text-[10px] font-semibold text-amber-400/90">
              Cố định
            </div>
          </div>
        </div>

        {/* Selected 2 techniques summary */}
        {(spec1 || spec2) && (
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'Chiêu 1', spec: spec1 },
              { label: 'Chiêu 2', spec: spec2 },
            ].map(({ label, spec }) => (
              <div
                key={label}
                className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-extrabold text-white truncate">{spec?.name ?? '—'}</span>
                  {spec && (
                    <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                      {CAST_MODE_LABEL[spec.castMode]}
                    </span>
                  )}
                </div>
                {spec && (
                  <>
                    <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-slate-300">
                      <span>DMG: <strong className="text-amber-300">{spec.damage}</strong></span>
                      <span>CD: <strong className="text-emerald-300">{spec.cooldown.toFixed(1)}s</strong></span>
                      <span>Tầm: <strong className="text-sky-300">{spec.range}</strong></span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-400">
                      {spec.description}
                    </p>
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Owned Techniques Grid */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
              Thẻ kỹ thuật sở hữu ({ownedTechniques.length})
            </span>
            <button
              type="button"
              onClick={() => navigate('_COLLECTION')}
              className="text-[11px] font-bold text-amber-300 underline"
            >
              Mở Kho Thẻ
            </button>
          </div>

          {!hasEnoughOwned ? (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-3 text-center text-xs text-rose-200">
              Bạn cần sở hữu ít nhất 2 thẻ kỹ thuật để bắt đầu leo tháp. Hãy vào Kho Thẻ để mở khóa thêm.
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {ownedTechniques.map((tid) => {
                const tech = TECHNIQUE_CATALOG[tid];
                if (!tech) return null;
                const isSlot1 = slot1 === tid;
                const isSlot2 = slot2 === tid;
                const visual = TECHNIQUE_VISUALS[tid];
                return (
                  <button
                    key={tid}
                    type="button"
                    data-testid={`loadout-card-${tid}`}
                    onClick={() => handleSelectTechnique(tid)}
                    className={`flex min-w-0 flex-col items-center rounded-2xl border p-2 text-center transition ${
                      isSlot1
                        ? 'border-amber-400 bg-amber-500/15'
                        : isSlot2
                          ? 'border-sky-400 bg-sky-500/15'
                          : 'border-slate-700/80 bg-slate-900/80 hover:border-slate-500'
                    }`}
                  >
                    <div
                      className="flex h-11 w-11 items-center justify-center rounded-full"
                      style={{ background: `${visual?.themeColor ?? tech.color}22` }}
                    >
                      <TechniqueIcon id={tid} size={28} />
                    </div>
                    <div className="mt-1.5 w-full truncate text-[11px] font-extrabold text-white">
                      {tech.shortName}
                    </div>
                    <div className="mt-0.5 text-[9px] text-slate-400">
                      {CAST_MODE_LABEL[tech.castMode]}
                    </div>
                    <div
                      className={`mt-1 text-[10px] font-bold ${
                        isSlot1 ? 'text-amber-300' : isSlot2 ? 'text-sky-300' : 'text-slate-400'
                      }`}
                    >
                      {isSlot1 ? 'Chiêu 1' : isSlot2 ? 'Chiêu 2' : 'Trang bị'}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Footer CTA */}
      <div className="shrink-0 border-t border-slate-800/80 pt-2">
        <button
          type="button"
          data-testid="start-climb-from-loadout-btn"
          disabled={!canStart}
          onClick={() => void handleConfirmStart()}
          className="flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 text-sm font-black uppercase tracking-wide text-slate-950 shadow-lg transition disabled:opacity-45"
        >
          {adventureSyncing ? 'Đang khởi tạo...' : 'BẮT ĐẦU LEO THÁP'}
        </button>
      </div>
    </div>
  );
}
