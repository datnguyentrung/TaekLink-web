import { Building2, Moon, Server, Sun, UserCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { envConfig } from '@/config/env.config';
import { ROUTES } from '@/constants/route.constants';
import {
  contextRoleLabel,
  relationshipLabel,
  selectDisplayUserName,
  selectIsChatAuthenticated,
  useAuthStore,
} from '@/features/auth';
import { useAppStore } from '@/stores/app.store';
import { useThemeStore } from '@/stores/theme.store';
import { ExploreModal } from '@/features/explore/ExploreModal';

export function GlobalSettingsAndProfileModals() {
  const navigate = useNavigate();
  const isSettingsOpen = useAppStore((state) => state.isSettingsModalOpen);
  const setSettingsOpen = useAppStore((state) => state.setSettingsModalOpen);
  const isProfileOpen = useAppStore((state) => state.isProfileModalOpen);
  const setProfileOpen = useAppStore((state) => state.setProfileModalOpen);

  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);

  const isAuthenticated = useAuthStore(selectIsChatAuthenticated);
  const displayName = useAuthStore(selectDisplayUserName);
  const provider = useAuthStore((state) => state.provider);
  const supabaseUser = useAuthStore((state) => state.supabaseUser);
  const user = useAuthStore((state) => state.user);
  const activeTenant = useAuthStore((state) => state.activeTenant);
  const activeContext = useAuthStore((state) => state.activeContext);
  const isDemoSession = useAuthStore((state) => state.isDemoSession);

  return (
    <>
      <ExploreModal />
      <Modal
        isOpen={isSettingsOpen}
        title="Cài đặt hệ thống & Kết nối Backend"
        onClose={() => setSettingsOpen(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>
              Chế độ giao diện (Theme)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <Button
                variant={theme === 'dark' ? 'primary' : 'secondary'}
                size="sm"
                leftIcon={<Moon size={15} />}
                onClick={() => setTheme('dark')}
              >
                Giao diện Tối (Obsidian Dark)
              </Button>
              <Button
                variant={theme === 'light' ? 'primary' : 'secondary'}
                size="sm"
                leftIcon={<Sun size={15} />}
                onClick={() => setTheme('light')}
              >
                Giao diện Sáng (Dojang Light)
              </Button>
            </div>
          </div>

          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--bg-surface-elevated)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              fontSize: 13.5,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
              <Server size={16} color="var(--brand-primary)" />
              <span>Kiến trúc Dual-Backend</span>
            </div>
            <div>
              <strong>ChatBot (qua Java Gateway):</strong>{' '}
              <code>{envConfig.javaApiUrl}/ai/chat/stream</code>
            </div>
            <div>
              <strong>Nghiệp vụ, Đăng nhập & 9 Form Tri thức (Java Backend):</strong>{' '}
              <code>{envConfig.javaApiUrl}</code>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={isProfileOpen}
        title="Hồ sơ & Ngữ cảnh đang hoạt động"
        onClose={() => setProfileOpen(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: 17, fontWeight: 800 }}>{displayName}</div>
              <div style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
                {provider === 'supabase' ? `Email: ${supabaseUser?.email ?? 'Chưa cung cấp'}` : `SĐT: ${user?.phoneNumber ?? 'Chưa đăng nhập'}`}
              </div>
            </div>
            <Badge tone={isAuthenticated ? 'success' : 'neutral'}>
              {isDemoSession ? 'Phiên Demo' : isAuthenticated ? 'Đã xác thực' : 'Khách'}
            </Badge>
          </div>

          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--bg-surface-elevated)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Building2 size={16} color="var(--brand-primary)" />
              <span>
                <strong>Trung tâm (Tenant):</strong>{' '}
                {activeTenant ? `${activeTenant.name} (${activeTenant.code})` : 'Chưa chọn'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <UserCheck size={16} color="var(--brand-primary)" />
              <span>
                <strong>Vai trò hồ sơ:</strong> {provider === 'supabase' ? 'Tài khoản Google' : contextRoleLabel(activeContext)}
                {relationshipLabel(activeContext)
                  ? ` · ${relationshipLabel(activeContext)}`
                  : ''}
              </span>
            </div>
          </div>

          {isAuthenticated && provider === 'legacy' ? (
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setProfileOpen(false);
                  navigate(`${ROUTES.CONTEXT_SELECT}?mode=switch`);
                }}
              >
                Đổi Hồ sơ / Trung tâm
              </Button>
            </div>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
