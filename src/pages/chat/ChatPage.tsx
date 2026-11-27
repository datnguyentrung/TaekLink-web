import { useParams } from 'react-router-dom';
import { ChatWorkspace } from '@/features/chat';

export default function ChatPage() {
  return <ChatWorkspace />;
}

export function GuestChatPage() {
  const { tenantId = '' } = useParams<{ tenantId: string }>();
  return <ChatWorkspace guestTenantId={tenantId} />;
}
