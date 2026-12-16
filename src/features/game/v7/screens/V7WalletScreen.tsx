import { useGameStore } from '../../state/useGameStore';

/** Resource details for the current game; U35_SHOP also restores old saved links. */
export function V7WalletScreen() {
  const { wallet, screenParams, navigate, goBack } = useGameStore();
  const isGold = screenParams.currency !== 'ATTENDANCE';
  const title = isGold ? 'Vàng' : 'Điểm chuyên cần';

  return (
    <section className="min-w-0 space-y-4 break-words" data-testid="v7-wallet-screen">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button type="button" onClick={() => goBack('U04_HUB')}
          className="min-h-[44px] rounded-xl border border-slate-600 bg-slate-900 px-3 text-sm font-bold">
          ← Quay lại
        </button>
        <h1 className="min-w-0 text-lg font-extrabold text-amber-100">Túi tài nguyên</h1>
      </div>

      <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2" aria-label="Loại tài nguyên">
        {(['GOLD', 'ATTENDANCE'] as const).map((currency) => (
          <button key={currency} type="button" aria-pressed={isGold === (currency === 'GOLD')}
            onClick={() => navigate('U35_SHOP', { currency })}
            className={`min-h-[44px] min-w-0 rounded-xl border px-2 py-2 text-sm font-bold ${
              isGold === (currency === 'GOLD')
                ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}>
            {currency === 'GOLD' ? 'Vàng' : 'Điểm chuyên cần'}
          </button>
        ))}
      </div>

      <div className="min-w-0 space-y-3 rounded-2xl border border-slate-700 bg-slate-900/95 p-4">
        <div className="flex min-w-0 items-center gap-3">
          <img src={isGold ? '/items/G_COIN.png' : '/items/J_TOKEN.png'} alt="" className="h-10 w-10 shrink-0 object-contain" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-200">{title}</h2>
            <p className="text-2xl font-extrabold text-amber-200" style={{ overflowWrap: 'anywhere' }} data-testid="wallet-balance">
              {isGold ? wallet.goldG : wallet.attendanceJ} {isGold ? 'G' : 'J'}
            </p>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-slate-300">
          {isGold
            ? 'Nhận vàng khi leo tháp, thắng Boss và hoàn thành nhiệm vụ hằng ngày. Dùng vàng để mở khóa ngoại hình TBot trong Bộ sưu tập.'
            : 'Biểu tượng tinh thể là Điểm chuyên cần (J). Số dư được giữ trong túi tài nguyên. Phiên bản leo tháp hiện chưa có tính năng sử dụng điểm này.'}
        </p>
        {isGold && (
          <button type="button" onClick={() => navigate('V7_COLLECTION', { tab: 'SKIN' })}
            className="min-h-[44px] w-full rounded-xl bg-amber-500 px-3 py-2 text-sm font-extrabold text-slate-950">
            Xem ngoại hình TBot
          </button>
        )}
      </div>

      <button type="button" onClick={() => navigate('U05_MISSIONS')}
        className="min-h-[44px] w-full rounded-xl border border-emerald-500/40 bg-emerald-950/80 px-3 py-2 text-sm font-bold text-emerald-200">
        {isGold ? 'Làm nhiệm vụ nhận vàng' : 'Xem nhiệm vụ hằng ngày'}
      </button>
    </section>
  );
}
