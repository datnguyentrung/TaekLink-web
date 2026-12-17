import { useState } from 'react';
import { _SKINS, useGameStore } from '../../state/useGameStore';
import { TECHNIQUE_CATALOG, normalizeTechniqueId } from '../catalog/skills';
import { ULTIMATE_LIST } from '../catalog/ultimates';
import { TechniqueIcon } from '../components/TechniqueIcon';
import type { TechniqueId } from '../contracts/adventure.types';

const ALL_TECHNIQUES = Object.values(TECHNIQUE_CATALOG);

export function CollectionScreen() {
  const {
    wallet,
    screenParams,
    adventureProgress,
    adventureActiveSkinId,
    adventureOwnedSkinIds,
    adventureSyncing,
    adventureEquipUltimate,
    adventureEquipSkin,
    adventureUnlockSkin,
    adventurePurchaseTechnique,
  } = useGameStore();

  const [tab, setTab] = useState<'TECHNIQUE' | 'ULTIMATE' | 'SKIN'>(
    screenParams.tab === 'SKIN'
      ? 'SKIN'
      : screenParams.tab === 'ULTIMATE'
        ? 'ULTIMATE'
        : 'TECHNIQUE'
  );
  const [techFilter, setTechFilter] = useState<'ALL' | 'OWNED' | 'EVENT'>('ALL');

  const ownedTechSet = new Set<TechniqueId>([
    'tolo',
    'bande',
    ...(adventureProgress.ownedTechniqueIds ?? []).map(normalizeTechniqueId),
    ...(adventureProgress.equippedLoadout ?? []).map(normalizeTechniqueId),
  ]);
  const equippedTechSet = new Set<TechniqueId>(
    (adventureProgress.equippedLoadout ?? ['tolo', 'bande']).map(normalizeTechniqueId)
  );
  const goldBalance = adventureProgress.coins ?? wallet.goldG ?? 0;
  const diamondBalance = adventureProgress.diamonds ?? 0;

  const filteredTechniques = ALL_TECHNIQUES.filter((t) => {
    if (techFilter === 'OWNED') return ownedTechSet.has(t.id);
    if (techFilter === 'EVENT') return t.availability === 'EVENT';
    return true;
  });

  return (
    <div className="space-y-3" data-testid="collection-screen">
      {/* Wallet Strip (Gold & Diamonds) */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs">
        <span className="font-extrabold uppercase tracking-wider text-slate-300">
          Kho Thẻ &amp; Cửa Hàng
        </span>
        <div className="flex items-center gap-3 font-extrabold">
          <span className="text-amber-300" data-testid="collection-gold-balance">
            {goldBalance.toLocaleString()} G
          </span>
          <span className="text-sky-300" data-testid="collection-diamond-balance">
            {diamondBalance.toLocaleString()} KC
          </span>
        </div>
      </div>

      {/* 3-column tab strip (no horizontal scroll) */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          data-testid="tab-techniques"
          onClick={() => setTab('TECHNIQUE')}
          className={`min-h-[42px] rounded-xl px-1 text-[11px] font-extrabold ${
            tab === 'TECHNIQUE'
              ? 'bg-amber-500 text-slate-950'
              : 'border border-slate-700 bg-slate-900 text-slate-200'
          }`}
        >
          Kỹ thuật ({ownedTechSet.size}/{ALL_TECHNIQUES.length})
        </button>
        <button
          type="button"
          data-testid="tab-ultimates"
          onClick={() => setTab('ULTIMATE')}
          className={`min-h-[42px] rounded-xl px-1 text-[11px] font-extrabold ${
            tab === 'ULTIMATE'
              ? 'bg-amber-500 text-slate-950'
              : 'border border-slate-700 bg-slate-900 text-slate-200'
          }`}
        >
          Tuyệt kỹ ({adventureProgress.ownedUltimateIds.length}/{ULTIMATE_LIST.length})
        </button>
        <button
          type="button"
          data-testid="tab-skins"
          onClick={() => setTab('SKIN')}
          className={`min-h-[42px] rounded-xl px-1 text-[11px] font-extrabold ${
            tab === 'SKIN'
              ? 'bg-amber-500 text-slate-950'
              : 'border border-slate-700 bg-slate-900 text-slate-200'
          }`}
        >
          Ngoại hình ({adventureOwnedSkinIds.length}/{_SKINS.length})
        </button>
      </div>

      {tab === 'TECHNIQUE' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['ALL', 'Tất cả'],
                ['OWNED', 'Đã sở hữu'],
                ['EVENT', 'Sự kiện'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTechFilter(key)}
                className={`min-h-[34px] rounded-lg text-[11px] font-bold ${
                  techFilter === key
                    ? 'bg-slate-700 text-amber-200'
                    : 'bg-slate-900/80 text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {filteredTechniques.map((tech) => {
              const owned = ownedTechSet.has(tech.id);
              const equipped = equippedTechSet.has(tech.id);
              const isEvent = tech.availability === 'EVENT';
              const isDiamond = tech.purchaseCurrency === 'DIAMOND';
              const canAfford = isDiamond
                ? diamondBalance >= tech.purchasePrice
                : goldBalance >= tech.purchasePrice;

              return (
                <div
                  key={tech.id}
                  data-testid={`tech-card-${tech.id}`}
                  className={`flex min-w-0 flex-col justify-between rounded-2xl border p-3 text-center ${
                    equipped
                      ? 'border-amber-400/70 bg-amber-950/20'
                      : owned
                        ? 'border-emerald-500/40 bg-slate-900/90'
                        : 'border-slate-800 bg-slate-900/70'
                  }`}
                >
                  <div className="flex flex-col items-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800/90">
                      <TechniqueIcon id={tech.id} size={30} />
                    </div>
                    <div className="mt-2 w-full truncate text-xs font-extrabold text-white">
                      {tech.name}
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-400">
                      DMG {tech.damage} · CD {tech.cooldown.toFixed(1)}s · Tầm {tech.range}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-400">
                      {tech.description}
                    </p>
                  </div>

                  <div className="mt-2.5">
                    {owned ? (
                      <div
                        className={`rounded-xl py-1.5 text-[11px] font-extrabold ${
                          equipped
                            ? 'bg-amber-500/20 text-amber-200'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {equipped ? 'Đang trang bị' : 'Đã mở khóa'}
                      </div>
                    ) : isEvent ? (
                      <div className="rounded-xl bg-indigo-950/60 py-1.5 text-[11px] font-bold text-indigo-300">
                        Nhận từ sự kiện
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-testid={`buy-tech-${tech.id}`}
                        disabled={!canAfford || adventureSyncing}
                        onClick={() => void adventurePurchaseTechnique(tech.id)}
                        className={`min-h-[36px] w-full rounded-xl text-[11px] font-extrabold transition ${
                          canAfford
                            ? isDiamond
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        {tech.purchasePrice.toLocaleString()} {isDiamond ? 'KC' : 'G'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'ULTIMATE' ? (
        <div className="space-y-2.5">
          <p className="text-[11px] text-slate-300">
            Mỗi trận đấu Boss được trang bị 1 Tuyệt kỹ (Ultimate). Tuyệt kỹ mới mở khóa qua thành tựu, kiểm tra kiến thức và xác nhận HLV.
          </p>
          {ULTIMATE_LIST.map((ult) => {
            const owned = adventureProgress.ownedUltimateIds.includes(ult.id);
            const equipped = adventureProgress.equippedUltimateId === ult.id;
            return (
              <div
                key={ult.id}
                className={`rounded-2xl border p-3 ${
                  equipped
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-slate-700 bg-slate-900/85'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-amber-200">{ult.name}</span>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                    Tầm {ult.gapMin}–{ult.gapMax} · {ult.kiCost} KI
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-300">{ult.description}</p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">
                    {owned ? 'Đã sở hữu' : ult.unlockCondition}
                  </span>
                  {owned && (
                    <button
                      type="button"
                      disabled={equipped}
                      onClick={() => adventureEquipUltimate(ult.id)}
                      className={`min-h-[36px] shrink-0 rounded-xl px-3 text-xs font-extrabold ${
                        equipped
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500 text-slate-950'
                      }`}
                    >
                      {equipped ? 'Đang dùng ✓' : 'Trang bị'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="text-[11px] text-slate-300">
            Ngoại hình TBot chỉ thay đổi hiển thị, không tăng chỉ số chiến đấu.
          </p>
          {_SKINS.map((skin) => {
            const owned = adventureOwnedSkinIds.includes(skin.id);
            const equipped = adventureActiveSkinId === skin.id;
            return (
              <div
                key={skin.id}
                className={`flex min-w-0 items-center gap-2.5 overflow-hidden rounded-2xl border p-2.5 ${
                  equipped
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-slate-700 bg-slate-900/85'
                }`}
              >
                <img
                  src="/game/adventure/tbot.webp"
                  alt={skin.name}
                  className="h-12 w-12 shrink-0 rounded-xl bg-slate-950 object-contain p-1"
                  style={{ filter: skin.filter }}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-extrabold text-white">{skin.name}</div>
                  <p className="mt-0.5 text-[11px] text-slate-300">{skin.desc}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {owned ? (
                      <button
                        type="button"
                        disabled={equipped}
                        onClick={() => adventureEquipSkin(skin.id)}
                        className={`min-h-[34px] max-w-full rounded-xl px-2.5 text-xs font-extrabold ${
                          equipped
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500 text-slate-950'
                        }`}
                      >
                        {equipped ? 'Đang mặc ✓' : 'Sử dụng'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={wallet.goldG < skin.costG}
                        onClick={() => adventureUnlockSkin(skin.id)}
                        className="min-h-[34px] max-w-full rounded-xl bg-amber-500 px-2.5 text-xs font-extrabold text-slate-950 disabled:opacity-50"
                      >
                        Mở khóa · {skin.costG} G
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
