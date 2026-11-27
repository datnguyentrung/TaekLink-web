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
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Spinner } from '@/components/ui/Spinner';
import { ROUTES } from '@/constants/route.constants';
import { normalizeHttpError } from '@/services/http/http.error';
import { useLoginMutation } from '../queries/auth.mutations';
import { validateLoginInput, type LoginValidationErrors } from '../schemas/auth.schema';
import { authService } from '../services/auth.service';
import { routeAfterAuthResponse } from '../utils/auth.utils';
import styles from './auth.module.scss';

export function LoginForm() {
  const navigate = useNavigate();
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<LoginValidationErrors>({});
  const loginMutation = useLoginMutation();

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (loginMutation.isPending) return;

    const validation = validateLoginInput(phoneNumber, password);
    setErrors(validation);
    if (validation.phoneNumber || validation.password) {
      return;
    }

    try {
      const response = await loginMutation.mutateAsync({
        phoneNumber: phoneNumber.trim(),
        password,
      });
      toast.success('Đăng nhập thành công!');
      navigate(routeAfterAuthResponse(response));
    } catch (error) {
      toast.error(normalizeHttpError(error, 'Đăng nhập thất bại.'));
    }
  };

  const handleDevDemoLogin = () => {
    const response = authService.loginDemoAccount('0900000001');
    toast.success('Đã kích hoạt phiên trải nghiệm.');
    navigate(routeAfterAuthResponse(response));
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
              onClick={() => navigate(ROUTES.CHAT)}
              className={styles.guestOutlineBtn}
            >
              <UserRound size={20} color="var(--brand-primary)" />
              <span>Tiếp tục với tư cách khách</span>
            </button>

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
