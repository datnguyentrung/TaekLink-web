import clsx from 'clsx';
import {
  ArrowRight,
  BellRing,
  CalendarDays,
  Eye,
  EyeOff,
  HeartHandshake,
  LockKeyhole,
  Phone,
  ShieldAlert,
  UserRound,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Spinner } from '@/components/ui/Spinner';
import { ROUTES } from '@/constants/route.constants';
import { STORAGE_KEYS } from '@/constants/storage.constants';
import { sessionStorageService } from '@/services/storage/session-storage.service';
import { normalizeHttpError } from '@/services/http/http.error';
import { useLoginMutation } from '../queries/auth.mutations';
import { validateLoginInput, type LoginValidationErrors } from '../schemas/auth.schema';
import { authService } from '../services/auth.service';
import { supabaseAuthService } from '../services/supabase-auth.service';
import { useAuthStore } from '../stores/auth.store';
import styles from './auth.module.scss';

export function LoginForm() {
  const navigate = useNavigate();
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<LoginValidationErrors>({});
  const loginMutation = useLoginMutation();
  const supabaseUser = useAuthStore((state) => state.supabaseUser);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  useEffect(() => {
    // OAuth opens another origin. When the browser restores this page through
    // Back (often from bfcache), React state is preserved rather than remounted.
    const resetGoogleLoading = () => setIsGoogleLoading(false);
    const resetWhenVisible = () => {
      if (document.visibilityState === 'visible') resetGoogleLoading();
    };

    window.addEventListener('pageshow', resetGoogleLoading);
    window.addEventListener('focus', resetGoogleLoading);
    document.addEventListener('visibilitychange', resetWhenVisible);
    return () => {
      window.removeEventListener('pageshow', resetGoogleLoading);
      window.removeEventListener('focus', resetGoogleLoading);
      document.removeEventListener('visibilitychange', resetWhenVisible);
    };
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (loginMutation.isPending) return;

    const validation = validateLoginInput(phoneNumber, password);
    setErrors(validation);
    if (validation.phoneNumber || validation.password) {
      return;
    }

    try {
      await loginMutation.mutateAsync({
        phoneNumber: phoneNumber.trim(),
        password,
      });
      toast.success('Đăng nhập thành công!');
      navigate(ROUTES.ROOT, { replace: true });
    } catch (error) {
      toast.error(normalizeHttpError(error, 'Đăng nhập thất bại.'));
    }
  };

  const handleDevDemoLogin = () => {
    authService.loginDemoAccount('0900000001');
    toast.success('Đã kích hoạt phiên trải nghiệm.');
    navigate(ROUTES.ROOT, { replace: true });
  };

  const handleGoogleLogin = async () => {
    if (isGoogleLoading) return;
    setIsGoogleLoading(true);
    try {
      const tenantPath = useAuthStore.getState().activeTenant?.path;
      if (tenantPath && !sessionStorageService.get(STORAGE_KEYS.AUTH_TENANT_PATH, null)) {
        sessionStorageService.set(STORAGE_KEYS.AUTH_TENANT_PATH, tenantPath);
      }
      // A Google session must never leave Java access/refresh tokens active.
      authService.clearLocalSession();
      await supabaseAuthService.signInWithGoogle();
    } catch (error) {
      setIsGoogleLoading(false);
      toast.error(
        error instanceof Error && error.message === 'SUPABASE_NOT_CONFIGURED'
          ? 'Đăng nhập Google hiện chưa được cấu hình. Vui lòng thử lại sau.'
          : 'Không thể đăng nhập bằng Google. Vui lòng thử lại.',
      );
    }
  };

  const handleGoogleLogout = async () => {
    if (isGoogleLoading) return;
    setIsGoogleLoading(true);
    try {
      await authService.logout();
      toast.success('Đã đăng xuất tài khoản Google.');
    } catch {
      toast.error('Không thể đăng xuất. Vui lòng thử lại.');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const requestError = loginMutation.error
    ? normalizeHttpError(loginMutation.error, 'Đăng nhập thất bại. Vui lòng thử lại.')
    : null;
  const canSubmit = phoneNumber.trim().length > 0 && password.length > 0;

  return (
    <div className={styles.loginSplitContainer}>
      <div className={styles.loginHeroCol}>
        <div className={styles.brandHorizontalRow}>
          <img
            src="/images/logo/taeklink-logo.png"
            alt="TaekLink Logo"
            className={styles.heroLogoImg}
          />
          <div className={styles.heroWordmark}>
            Taek<span>Link</span>
          </div>
        </div>

        <p className={styles.heroTagline}>
          Nền tảng quản lý và kết nối
          <br />
          <span>Trung tâm võ thuật</span>
        </p>

        <div className={styles.heroFeaturesGrid}>
          <div className={styles.heroFeatureItem}>
            <span className={styles.heroFeatureIcon}>
              <CalendarDays size={28} />
            </span>
            <span className={styles.heroFeatureLabel}>Theo dõi lịch học</span>
          </div>
          <div className={styles.heroFeatureItem}>
            <span className={styles.heroFeatureIcon}>
              <BellRing size={28} />
            </span>
            <span className={styles.heroFeatureLabel}>Nhận thông báo nhanh chóng</span>
          </div>
          <div className={styles.heroFeatureItem}>
            <span className={styles.heroFeatureIcon}>
              <HeartHandshake size={28} />
            </span>
            <span className={styles.heroFeatureLabel}>Đồng hành cùng con</span>
          </div>
        </div>
      </div>

      <div className={styles.loginFormCol}>
        <div
          className={styles.loginCard}
          style={{ backgroundImage: 'url(/images/auth/background-2.png)' }}
        >
          <div className={styles.loginCardHeader}>
            <div className={styles.loginLogoFrame}>
              <img
                src="/images/logo/taeklink-logo.png"
                alt="TaekLink"
                className={styles.loginLogoImg}
              />
            </div>
            <h1 className={styles.loginCardTitle}>
              Đăng nhập vào <span>TaekLink</span>
            </h1>
            <p className={styles.loginCardSub}>
              Quản lý lịch học, nhận thông báo và theo dõi hành trình rèn luyện tại Trung tâm.
            </p>
          </div>

          <form className={styles.loginFormStack} onSubmit={(e) => void handleSubmit(e)} noValidate>
            <div className={styles.fieldGroup}>
              <label htmlFor="login-phone" className={styles.srOnly}>
                Số điện thoại
              </label>
              <div className={clsx(styles.loginInputShell, errors.phoneNumber && styles.inputError)}>
                <Phone size={21} strokeWidth={2.2} aria-hidden="true" />
                <input
                  id="login-phone"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => {
                    setPhoneNumber(e.target.value.replace(/\D/g, '').slice(0, 11));
                    if (errors.phoneNumber) {
                      setErrors((prev) => ({ ...prev, phoneNumber: undefined }));
                    }
                  }}
                  placeholder="Nhập số điện thoại"
                  autoComplete="tel"
                  className={styles.loginTextInput}
                />
              </div>
              {errors.phoneNumber ? (
                <span className={styles.errorMessage} role="alert">
                  {errors.phoneNumber}
                </span>
              ) : null}
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="login-password" className={styles.srOnly}>
                Mật khẩu
              </label>
              <div className={clsx(styles.loginInputShell, errors.password && styles.inputError)}>
                <LockKeyhole size={21} strokeWidth={2.2} aria-hidden="true" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password) {
                      setErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  placeholder="Nhập mật khẩu"
                  autoComplete="current-password"
                  className={styles.loginTextInput}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className={styles.eyeToggleBtn}
                >
                  {showPassword ? <EyeOff size={21} /> : <Eye size={21} />}
                </button>
              </div>
              {errors.password ? (
                <span className={styles.errorMessage} role="alert">
                  {errors.password}
                </span>
              ) : null}
              <div className={styles.forgotRow}>
                <button
                  type="button"
                  className={styles.forgotLink}
                  onClick={() =>
                    toast.info('Vui lòng liên hệ quản trị viên trung tâm để cấp lại mật khẩu.')
                  }
                >
                  Quên mật khẩu?
                </button>
              </div>
            </div>

            {requestError ? (
              <div className={styles.alertBanner} role="alert">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontWeight: 700,
                    marginBottom: 4,
                  }}
                >
                  <ShieldAlert size={16} color="var(--brand-primary)" />
                  <span>Đăng nhập không thành công</span>
                </div>
                <div>{requestError}</div>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={!canSubmit || loginMutation.isPending}
              className={styles.loginSubmitBtn}
            >
              {loginMutation.isPending ? (
                <Spinner size={18} />
              ) : (
                <>
                  <span>Đăng nhập</span>
                  <ArrowRight size={22} />
                </>
              )}
            </button>

            <div className={styles.orDivider}>
              <span>Hoặc</span>
            </div>

            <button
              type="button"
              onClick={() => void handleGoogleLogin()}
              disabled={isGoogleLoading}
              className={styles.googleSignInBtn}
            >
              {isGoogleLoading ? <Spinner size={18} /> : <GoogleLogo />}
              <span>{isGoogleLoading ? 'Đang chuyển đến Google...' : 'Tiếp tục với Google'}</span>
            </button>

            {supabaseUser ? (
              <div className={styles.googleAccountHint} role="status">
                <span>
                  Bạn đang đăng nhập Google với {supabaseUser.fullName ?? supabaseUser.email ?? 'tài khoản này'}.
                </span>
                <button type="button" onClick={() => void handleGoogleLogout()} disabled={isGoogleLoading}>
                  Đăng xuất Google
                </button>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => navigate(ROUTES.ROOT)}
              className={styles.guestOutlineBtn}
            >
              <UserRound size={20} color="var(--brand-primary)" />
              <span>Tiếp tục với tư cách khách</span>
            </button>

            {__PRIVACY_VISIBLE__ ? (
              <Link to={ROUTES.PRIVACY} className={styles.privacyLink}>
                Chính sách quyền riêng tư
              </Link>
            ) : null}

            {import.meta.env.DEV ? (
              <div className={styles.demoLoginWrap}>
                <button
                  type="button"
                  onClick={handleDevDemoLogin}
                  className={styles.demoInlineBtn}
                >
                  [Dev] Đăng nhập nhanh
                </button>
              </div>
            ) : null}
          </form>
        </div>
      </div>
    </div>
  );
}

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.5a4.7 4.7 0 0 1-2 3.1v2.5h3.2c1.9-1.7 3.1-4.3 3.1-7.4Z" />
      <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.7-2.4l-3.2-2.5c-.9.6-2 .9-3.5.9-2.6 0-4.8-1.7-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.4 13.9A6 6 0 0 1 6.1 12c0-.7.1-1.3.3-1.9.5H3.1A10 10 0 0 0 2 12c0 1.6.4 3.1 1.1 4.5l3.3-2.6Z" />
      <path fill="#EA4335" d="M12 6c1.5 0 2.9.5 3.9 1.5l2.9-2.9C17 2.9 14.7 2 12 2a10 10 0 0 0-8.9 5.5l3.3 2.6C7.2 7.7 9.4 6 12 6Z" />
    </svg>
  );
}
