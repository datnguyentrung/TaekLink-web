import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '@/features/auth/services/auth.service';
import { supabaseAuthService } from '@/features/auth/services/supabase-auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { GameBottomSheet } from '../ui/GameBottomSheet';

export function GameAccountActions() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const logout = async () => {
    setBusy(true);
    setError(null);
    try {
      await authService.logout();
      if (useAuthStore.getState().supabaseUser) await supabaseAuthService.logout();
      navigate('/login', { replace: true });
    } catch {
      setError('Chưa thể đăng xuất. Vui lòng kiểm tra kết nối và thử lại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="min-w-0 space-y-3 rounded-2xl border border-slate-700 bg-slate-900/90 p-3 text-xs" aria-label="Tài khoản">
      <button type="button" data-testid="game-logout-open" className="rpg-btn-secondary min-h-[44px] w-full px-3 py-2" onClick={() => { setError(null); setOpen(true); }}>
        Đăng xuất
      </button>
      <GameBottomSheet open={open} onClose={() => { if (!busy) setOpen(false); }} title="Đăng xuất" variant="dialog"
        footer={<div className="grid min-w-0 gap-2">
          <button type="button" disabled={busy} className="rpg-btn-secondary min-h-[44px] px-3 py-2" onClick={() => setOpen(false)}>Hủy</button>
          <button type="button" data-testid="game-account-confirm" disabled={busy} className="rpg-btn-primary min-h-[44px] px-3 py-2" onClick={() => void logout()}>{busy ? 'Đang xử lý…' : 'Đăng xuất'}</button>
        </div>}>
        <p className="break-words text-sm text-slate-200">Đăng xuất khỏi tài khoản và trở về trang đăng nhập?</p>
        {error && <p role="alert" className="text-rose-300">{error}</p>}
      </GameBottomSheet>
    </section>
  );
}
