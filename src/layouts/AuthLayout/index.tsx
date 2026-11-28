import { Outlet } from 'react-router-dom';
import styles from '@/features/auth/components/auth.module.scss';

export function AuthLayout() {
  return (
    <div className={styles.authViewport}>
      <Outlet />
    </div>
  );
}
