import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '@/features/auth/services/auth.service';
import { supabaseAuthService } from '@/features/auth/services/supabase-auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useGameStore } from '../state/useGameStore';
import { GameBottomSheet } from '../ui/GameBottomSheet';

type Action = 'tutorial' | 'reset' | 'logout';
const ACTIONS: Record<Action, { label: string; description: string; confirmation: string }> = {
  tutorial: {
    label: 'Chạy lại hướng dẫn',
    description: 'Tập lại từ bước đầu, giữ tiến trình và tài sản hiện có.',
    confirmation: 'Bắt đầu một lượt hướng dẫn riêng. Tiến trình hiện tại được lưu lại và khôi phục khi bạn hoàn tất hoặc thoát hướng dẫn. Quà trong lượt tập không cộng vào tài sản hiện có.',
  },
  reset: {
    label: 'Làm mới tiến trình từ đầu',
    description: 'Xóa tiến trình game trên trình duyệt này và bắt đầu lại hướng dẫn.',
    confirmation: 'Toàn bộ cấp độ, tiền, thẻ, đồng hành, trang bị và tiến trình vượt ải đã lưu trên trình duyệt này sẽ được đặt lại về ban đầu. Thao tác không thể hoàn tác. Tài khoản đăng nhập và thiết lập phụ huynh được giữ nguyên.',
  },
  logout: {
    label: 'Đăng xuất',
    description: 'Rời tài khoản đăng nhập, giữ tiến trình game trên trình duyệt này.',
    confirmation: 'Đăng xuất khỏi tài khoản và trở về trang đăng nhập? Tiến trình game trên trình duyệt này vẫn được giữ lại.',
  },
};

export function GameAccountActions() {
  const navigate = useNavigate();
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const replaying = useGameStore(s => Boolean(s.tutorialReplayBackup));
  const close = () => { if (!busy) { setAction(null); setAcknowledged(false); setError(null); } };

  const confirm = async () => {
    if (!action || busy || (action === 'reset' && !acknowledged)) return;
    setBusy(true);
    setError(null);
    try {
      if (action === 'logout') {
        await authService.logout();
        // A legacy login and Google session can coexist; sign out both.
        if (useAuthStore.getState().supabaseUser) await supabaseAuthService.logout();
        navigate('/login', { replace: true });
      } else if (action === 'reset') {
        useGameStore.getState().resetGameProgress();
      } else {
        useGameStore.getState().restartTutorial();
      }
      setAction(null);
      setAcknowledged(false);
    } catch {
      setError('Chưa thể đăng xuất. Vui lòng kiểm tra kết nối và thử lại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="min-w-0 space-y-3 rounded-2xl border border-slate-700 bg-slate-900/90 p-3 text-xs" aria-label="Tài khoản và tiến trình">
      <h3 className="text-sm font-extrabold text-amber-200">Tài khoản &amp; tiến trình</h3>
      {(Object.keys(ACTIONS) as Action[]).map(key => (
        <div key={key} className="min-w-0 space-y-1.5">
          <button type="button" disabled={key === 'tutorial' && replaying}
            data-testid={`game-${key}-open`}
            onClick={() => { setAction(key); setAcknowledged(false); setError(null); }}
            className={`min-h-[44px] w-full whitespace-normal break-words rounded-xl border px-3 py-2 text-left font-bold disabled:opacity-50 ${key === 'reset' ? 'border-rose-500/50 bg-rose-950/40 text-rose-200' : 'border-slate-600 bg-slate-800 text-slate-100'}`}>
            {ACTIONS[key].label}
          </button>
          <p className="break-words leading-relaxed text-slate-300">{ACTIONS[key].description}</p>
        </div>
      ))}
      <GameBottomSheet open={action !== null} onClose={close} title="Xác nhận" variant="dialog"
        footer={<div className="grid min-w-0 grid-cols-1 gap-2">
          <button type="button" onClick={close} disabled={busy} className="rpg-btn-secondary min-h-[44px] w-full px-3 py-2">Hủy</button>
          <button type="button" data-testid="game-account-confirm" onClick={() => void confirm()}
            disabled={busy || (action === 'reset' && !acknowledged)}
            className={`min-h-[44px] w-full whitespace-normal break-words rounded-xl px-3 py-2 font-bold disabled:opacity-50 ${action === 'reset' ? 'bg-rose-600 text-white' : 'bg-amber-500 text-slate-950'}`}>
            {busy ? 'Đang xử lý…' : action ? ACTIONS[action].label : 'Xác nhận'}
          </button>
        </div>}>
        {action && <div className="min-w-0 space-y-3 break-words text-sm leading-relaxed text-slate-200">
          <h4 className="font-bold text-slate-100">{ACTIONS[action].label}?</h4>
          <p>{ACTIONS[action].confirmation}</p>
          {action === 'reset' && <label className="flex min-h-[44px] items-start gap-2">
            <input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
            <span className="min-w-0">Tôi hiểu tiến trình hiện tại sẽ bị xóa.</span>
          </label>}
          {error && <p role="alert" className="text-rose-300">{error}</p>}
        </div>}
      </GameBottomSheet>
    </section>
  );
}
