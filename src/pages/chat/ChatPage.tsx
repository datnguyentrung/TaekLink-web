import { useOutletContext, useParams } from 'react-router-dom';
import { selectIsChatAuthenticated, useAuthStore } from '@/features/auth';
import { ChatWorkspace } from '@/features/chat';

type TenantOutletContext = {
  publicTenant?: {
    tenantId: string;
    path: string;
    name?: string;
  };
};

export default function ChatPage() {
  const outletContext = useOutletContext<TenantOutletContext | null>();
  const isAuthenticated = useAuthStore(selectIsChatAuthenticated);
  const publicTenant = outletContext?.publicTenant;

  return (
    <ChatWorkspace
      guestTenantId={!isAuthenticated ? publicTenant?.tenantId : undefined}
      tenantId={publicTenant?.tenantId}
      tenantPath={publicTenant?.path}
    />
  );
}

export function GuestChatPage() {
  const { tenantId = '' } = useParams<{ tenantId: string }>();
  return <ChatWorkspace guestTenantId={tenantId} />;
}
