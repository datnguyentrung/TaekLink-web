import { isMobileDevice } from '@/utils/device.utils';

export default function GamePage() {
  if (!isMobileDevice()) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          textAlign: 'center',
        }}
      >
        <div>
          <h1>Không hỗ trợ trên máy tính</h1>
          <p>Xin lỗi, tính năng này chỉ hoạt động trên điện thoại.</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: 24, minHeight: '100vh' }}>
      <h1>Game</h1>
      <p>Màn hình game đang được phát triển.</p>
    </div>
  );
}
