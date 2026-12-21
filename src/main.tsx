import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '@/app/App';
import { authService } from '@/features/auth';
import '@/styles/global.scss';

function startApp(): void {
  // Khởi tạo auth ở background để web hiện giao diện ngay, không phải chờ API account/refresh timeout.
  // Khi dữ liệu về sau, Zustand store sẽ tự cập nhật lại giao diện.
  void authService.initialize();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void startApp();
