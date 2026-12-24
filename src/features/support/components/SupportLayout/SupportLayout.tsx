import { Link, Outlet, useLocation } from 'react-router-dom';
import { ChevronRight, Moon, Sun, Wrench } from 'lucide-react';
import { ROUTES } from '@/constants/route.constants';
import { Button } from '@/components/ui/Button';
import { useThemeStore } from '@/stores/theme.store';
import { getSupportToolByRoute } from '../../registry/support-tool.registry';
import styles from './SupportLayout.module.scss';

export function SupportLayout() {
  const location = useLocation();
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const activeTool = getSupportToolByRoute(location.pathname);

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
          <Link to={ROUTES.SUPPORT} className={styles.brandLink} aria-label="TaekLink">
            <span className={styles.brandMark} aria-hidden="true">
              TL
            </span>
            <span className={styles.brandName}>TaekLink</span>
          </Link>
          <ChevronRight size={14} className={styles.sep} aria-hidden="true" />
          {activeTool ? (
            <>
              <Link to={ROUTES.SUPPORT} className={styles.crumbLink}>
                Công cụ hỗ trợ
              </Link>
              <ChevronRight size={14} className={styles.sep} aria-hidden="true" />
              <span className={styles.crumbCurrent}>{activeTool.title}</span>
            </>
          ) : (
            <span className={styles.crumbCurrent}>
              <Wrench size={13} style={{ display: 'inline', marginRight: 5, verticalAlign: '-2px' }} />
              Công cụ hỗ trợ
            </span>
          )}
        </nav>

        <div className={styles.actions}>
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            leftIcon={theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          >
            {theme === 'dark' ? 'Sáng' : 'Tối'}
          </Button>
        </div>
      </header>

      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
