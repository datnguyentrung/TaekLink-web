import { _SKINS, useGameStore } from '../../state/useGameStore';

/** Wardrobe: cosmetic skins only. Skins never change climbing physics or hazards. */
export function CollectionScreen() {
  const {
    wallet,
    adventureProgress,
    adventureActiveSkinId,
    adventureOwnedSkinIds,
    adventureEquipSkin,
    adventureUnlockSkin,
  } = useGameStore();

  const goldBalance = adventureProgress.coins ?? wallet.goldG ?? 0;
  const diamondBalance = adventureProgress.diamonds ?? 0;

  return (
    <div className="space-y-3" data-testid="collection-screen">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs">
        <span className="font-extrabold uppercase tracking-wider text-slate-300">
          Trang phục ({adventureOwnedSkinIds.length}/{_SKINS.length})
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

      <div className="space-y-2.5">
        <p className="text-[11px] text-slate-300">
          Ngoại hình TBot chỉ thay đổi hiển thị. Thắng tháp bằng kỹ năng, không bằng chỉ số.
        </p>
        {_SKINS.map((skin) => {
          const owned = adventureOwnedSkinIds.includes(skin.id);
          const equipped = adventureActiveSkinId === skin.id;
          return (
            <div
              key={skin.id}
              className={`flex min-w-0 items-center gap-2.5 overflow-hidden rounded-2xl border p-2.5 ${
                equipped ? 'border-amber-400 bg-amber-500/15' : 'border-slate-700 bg-slate-900/85'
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
                        equipped ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500 text-slate-950'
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
    </div>
  );
}
