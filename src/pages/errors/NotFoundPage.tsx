import { useNavigate } from 'react-router-dom';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/constants/route.constants';

export default function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <div style={{ padding: 48, maxWidth: 600, margin: '0 auto' }}>
      <EmptyState
        title="404 - Không tìm thấy trang"
        description="Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển."
        action={<Button onClick={() => navigate(ROUTES.CHAT)}>Về trang ChatBot</Button>}
      />
    </div>
  );
}
