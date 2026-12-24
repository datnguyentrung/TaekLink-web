import clsx from 'clsx';
import {
  ArrowLeft,
  BriefcaseBusiness,
  Building2,
  GraduationCap,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { ROUTES, tenantRoutes } from '@/constants/route.constants';
import { normalizeHttpError } from '@/services/http/http.error';
import {
  useSelectTenantMutation,
  useSwitchContextMutation,
  useLogoutMutation,
} from '../queries/auth.mutations';
import { useAuthStore } from '../stores/auth.store';
import type { TenantInfo, UserContext } from '../types/auth.types';
import {
  contextRoleLabel,
  relationshipLabel,
  routeAfterAuthResponse,
} from '../utils/auth.utils';
import styles from './auth.module.scss';

function ContextGlyph({ context }: { context: UserContext }) {
  if (context.personCode?.startsWith('VQ_')) {
    return <GraduationCap size={22} />;
  }
  if (context.personCode?.startsWith('VQT_')) {
    return <ShieldCheck size={22} />;
  }
  if (context.relationshipType === 'MANAGER') {
    return <BriefcaseBusiness size={22} />;
  }
  return <UserRound size={22} />;
}

export function ContextSelector() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isSwitchMode = searchParams.get('mode') === 'switch';
  const [forceTenantList, setForceTenantList] = useState(false);

  const availableTenants = useAuthStore((state) => state.availableTenants);
  const activeTenant = useAuthStore((state) => state.activeTenant);
  const requiresTenantSelection = useAuthStore((state) => state.requiresTenantSelection);
  const availableContexts = useAuthStore((state) => state.availableContexts);
  const activeContext = useAuthStore((state) => state.activeContext);

  const selectTenantMutation = useSelectTenantMutation();

  const logoutMutation = useLogoutMutation();
  const switchContextMutation = useSwitchContextMutation();

  const showTenantList = requiresTenantSelection || !activeTenant || forceTenantList;

  const handleSelectTenant = async (tenant: TenantInfo) => {
    try {
      const res = await selectTenantMutation.mutateAsync({ tenantId: tenant.tenantId });
      setForceTenantList(false);
      toast.success(`Đã chọn trung tâm: ${tenant.name}`);
      if (!res.requiresContextSelection && res.activeContext) {
        navigate(routeAfterAuthResponse(res));
      }
    } catch (error) {
      toast.error(normalizeHttpError(error, 'Không thể chọn trung tâm.'));
    }
  };

  const handleSelectContext = async (context: UserContext) => {
    try {
      const res = await switchContextMutation.mutateAsync({
        userPersonId: context.userPersonId,
      });
      toast.success(`Đã chuyển sang hồ sơ: ${context.displayName}`);
      navigate(routeAfterAuthResponse(res));
    } catch (error) {
      toast.error(normalizeHttpError(error, 'Không thể chuyển đổi hồ sơ.'));
    }
  };

  if (showTenantList) {
    return (
      <div className={styles.authCard} style={{ maxWidth: 540 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <Badge tone="brand">BƯỚC 1 · CHỌN TRUNG TÂM</Badge>
          {activeTenant ? (
            <Button variant="ghost" size="sm" onClick={() => setForceTenantList(false)}>
              Giữ nguyên trung tâm
            </Button>
          ) : null}
        </div>
        <h1 className={styles.brandTitle} style={{ textAlign: 'left', marginBottom: 6 }}>
          Bạn muốn làm việc với trung tâm nào?
        </h1>
        <p className={styles.brandSubtitle} style={{ textAlign: 'left', maxWidth: '100%' }}>
          Dữ liệu tri thức, vai trò và hồ sơ sẽ được cô lập theo trung tâm (Tenant) bạn chọn.
        </p>

        <div className={styles.contextList}>
          {availableTenants.map((tenant) => {
            const isSelected = activeTenant?.tenantId === tenant.tenantId;
            return (
              <button
                key={tenant.tenantId}
                type="button"
                disabled={selectTenantMutation.isPending}
                onClick={() => void handleSelectTenant(tenant)}
                className={clsx(styles.contextRow, isSelected && styles.contextRowSelected)}
              >
                <div className={styles.contextIconBox}>
                  <Building2 size={22} />
                </div>
                <div className={styles.contextInfo}>
                  <div className={styles.contextName}>{tenant.name}</div>
                  <div className={styles.contextMeta}>Mã cơ sở: {tenant.code}</div>
                </div>
                {selectTenantMutation.isPending ? <Spinner size={18} /> : null}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.authCard} style={{ maxWidth: 540 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {isSwitchMode ? (
            <button
              type="button"
              onClick={() =>
                navigate(activeTenant?.path ? tenantRoutes.root(activeTenant.path) : ROUTES.ROOT)
              }
              aria-label="Quay lại"
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                border: '1px solid var(--border-subtle)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ArrowLeft size={16} />
            </button>
          ) : null}
          <Badge tone="brand">{activeTenant?.name ?? 'CHỌN NGỮ CẢNH'}</Badge>
        </div>

        {availableTenants.length > 1 ? (
          <Button variant="ghost" size="sm" onClick={() => setForceTenantList(true)}>
            Đổi trung tâm
          </Button>
        ) : null}
      </div>

      <h1 className={styles.brandTitle} style={{ textAlign: 'left', marginBottom: 6 }}>
        Bạn muốn thao tác với hồ sơ nào?
      </h1>
      <p className={styles.brandSubtitle} style={{ textAlign: 'left', maxWidth: '100%' }}>
        Quyền hạn bổ sung tri thức, lịch tập và phiên trò chuyện với TBot sẽ đồng bộ theo hồ sơ bạn chọn.
      </p>

      <div className={styles.contextList}>
        {availableContexts.length === 0 ? (
          <div className={styles.alertBanner}>
            Chưa có ngữ cảnh khả dụng cho tài khoản này. Vui lòng liên hệ quản trị viên CLB.
            <div style={{ marginTop: 12 }}>
              <Button
                variant="secondary"
                disabled={logoutMutation.isPending}
                onClick={() =>
                  logoutMutation.mutate(undefined, {
                    onSuccess: () => navigate(ROUTES.LOGIN),
                    onError: (error) => toast.error(normalizeHttpError(error, 'Không thể đăng xuất.')),
                  })
                }
              >
                Đăng xuất
              </Button>
            </div>
          </div>
        ) : (
          availableContexts.map((ctx) => {
            const rel = relationshipLabel(ctx);
            const role = contextRoleLabel(ctx);
            const isSelected = activeContext?.userPersonId === ctx.userPersonId;

            return (
              <button
                key={ctx.userPersonId}
                type="button"
                disabled={switchContextMutation.isPending}
                onClick={() => void handleSelectContext(ctx)}
                className={clsx(styles.contextRow, isSelected && styles.contextRowSelected)}
              >
                <div className={styles.contextIconBox}>
                  <ContextGlyph context={ctx} />
                </div>
                <div className={styles.contextInfo}>
                  <div className={styles.contextName}>{ctx.displayName}</div>
                  <div className={styles.contextMeta}>
                    {rel ? `${role} · ${rel}` : role}
                    {ctx.personCode ? ` (${ctx.personCode})` : ''}
                  </div>
                </div>
                {isSelected ? <Badge tone="success">Đang dùng</Badge> : null}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
