import { useState } from 'react';
import { _SKINS, useGameStore } from '../../state/useGameStore';
import { ULTIMATE_LIST } from '../catalog/ultimates';

export function CollectionScreen() {
  const {
    wallet,
    screenParams,
    adventureProgress,
    adventureActiveSkinId,
    adventureOwnedSkinIds,
    adventureEquipUltimate,
    adventureEquipSkin,
    adventureUnlockSkin,
  } = useGameStore();

  const [tab, setTab] = useState<'ULTIMATE' | 'SKIN'>(screenParams.tab === 'SKIN' ? 'SKIN' : 'ULTIMATE');

  return (
    <div className="space-y-3" data-testid="collection-screen">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          data-testid="tab-ultimates"
          onClick={() => setTab('ULTIMATE')}
          className={`min-h-[42px] rounded-xl text-xs font-extrabold ${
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
          className={`min-h-[42px] rounded-xl text-xs font-extrabold ${
            tab === 'SKIN'
              ? 'bg-amber-500 text-slate-950'
              : 'border border-slate-700 bg-slate-900 text-slate-200'
          }`}
        >
          Ngoại hình ({adventureOwnedSkinIds.length}/{_SKINS.length})
        </button>
      </div>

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
