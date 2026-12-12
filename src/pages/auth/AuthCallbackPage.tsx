import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Spinner } from '@/components/ui/Spinner';
import { ROUTES } from '@/constants/route.constants';
import { supabaseAuthService } from '@/features/auth/services/supabase-auth.service';
import { routeAfterGoogleLogin } from '@/features/auth/utils/auth.utils';
import styles from '@/features/auth/components/auth.module.scss';

function callbackError(): string | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('error') ?? params.get('error_code');
  if (!code) return null;
  return code === 'access_denied'
    ? 'Bạn đã hủy quá trình đăng nhập.'
    : 'Không thể đăng nhập bằng Google. Vui lòng thử lại.';
}

export default function AuthCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(callbackError);

  useEffect(() => {
    if (error) return;
    let active = true;
    void (async () => {
      try {
        // detectSessionInUrl performs the PKCE exchange during client initialization.
        const user = await supabaseAuthService.completeCallback();
        if (!active) return;
        if (!user) {
          setError('Không thể khôi phục phiên đăng nhập. Vui lòng thử lại.');
          return;
        }
        window.history.replaceState({}, document.title, window.location.pathname);
        toast.success('Đăng nhập Google thành công.');
        navigate(routeAfterGoogleLogin(), { replace: true });
      } catch {
        if (active) setError('Không thể đăng nhập bằng Google. Vui lòng thử lại.');
      }
    })();
    return () => {
      active = false;
    };
  }, [error, navigate]);

  return (
    <div className={styles.callbackCard} role="status" aria-live="polite">
      {error ? (
        <>
          <p className={styles.callbackError}>{error}</p>
          <button type="button" className={styles.loginSubmitBtn} onClick={() => navigate(ROUTES.LOGIN, { replace: true })}>
            Quay lại đăng nhập
          </button>
        </>
      ) : (
        <>
          <Spinner size={24} />
          <strong>Đang đăng nhập...</strong>
          <p>Vui lòng chờ trong giây lát.</p>
        </>
      )}
    </div>
  );
}
