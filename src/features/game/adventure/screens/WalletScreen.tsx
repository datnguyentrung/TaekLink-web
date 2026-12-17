import { useGameStore } from '../../state/useGameStore';

/** Resource details for the current game; U35_SHOP also restores old saved links. */
export function WalletScreen() {
  const { wallet, navigate, goBack } = useGameStore();

  return (
    <section className="min-w-0 space-y-4 break-words" data-testid="wallet-screen">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button type="button" onClick={() => goBack('U04_HUB')}
          className="min-h-[44px] rounded-xl border border-slate-600 bg-slate-900 px-3 text-sm font-bold">
          ← Quay lại
        </button>
        <h1 className="min-w-0 text-lg font-extrabold text-amber-100">Túi tài nguyên</h1>
      </div>

      <div className="min-w-0 space-y-3 rounded-2xl border border-slate-700 bg-slate-900/95 p-4">
        <div className="flex min-w-0 items-center gap-3">
          <img src="/items/G_COIN.png" alt="" className="h-10 w-10 shrink-0 object-contain" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-200">Vàng</h2>
            <p className="text-2xl font-extrabold text-amber-200" style={{ overflowWrap: 'anywhere' }} data-testid="wallet-balance">
              {wallet.goldG} G
            </p>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-slate-300">
          Nhận vàng khi leo tháp, thắng Boss và hoàn thành nhiệm vụ hằng ngày. Dùng vàng để mở khóa ngoại hình TBot trong Bộ sưu tập.
        </p>
          <button type="button" onClick={() => navigate('_COLLECTION', { tab: 'SKIN' })}
            className="min-h-[44px] w-full rounded-xl bg-amber-500 px-3 py-2 text-sm font-extrabold text-slate-950">
            Xem ngoại hình TBot
          </button>

      </div>

      <button type="button" onClick={() => navigate('U05_MISSIONS')}
        className="min-h-[44px] w-full rounded-xl border border-emerald-500/40 bg-emerald-950/80 px-3 py-2 text-sm font-bold text-emerald-200">
        Làm nhiệm vụ nhận vàng
      </button>
    </section>
  );
}
