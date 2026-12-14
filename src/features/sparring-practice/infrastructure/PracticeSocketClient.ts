import { envConfig } from '@/config/env.config';
import type { PracticeCommand, PracticeEvent } from '../domain/practice.types';

/**
 * Tạo URL WebSocket cho phòng luyện tập đối kháng (sparring practice).
 * Loại bỏ hậu tố `/api/v1` ở `javaApiUrl`, đổi giao thức `http(s)` -> `ws(s)`,
 * và đính kèm `ticket` xác thực qua query string.
 */
const urlFor = (ticket: string) =>
  `${envConfig.javaApiUrl.replace(/\/api\/v1\/?$/, '').replace(/^http/, 'ws')}/ws/sparring-practice?ticket=${encodeURIComponent(ticket)}`;

/**
 * WebSocket client quản lý kết nối real-time cho phòng luyện tập đối kháng.
 * Không xếp hàng phiếu điểm khi offline: phiếu cũ không được gửi sau khi room đã pause.
 */
export class PracticeSocketClient {
  /** Instance WebSocket hiện tại (null nếu chưa kết nối hoặc đã ngắt). */
  private socket: WebSocket | null = null;
  /** Danh sách các listener đang đăng ký nhận sự kiện từ server. */
  private handlers = new Set<(event: PracticeEvent) => void>();
  /** Timer gửi gói tin heartbeat định kỳ giữ kết nối sống. */
  private heartbeat: ReturnType<typeof setInterval> | null = null;

  /**
   * Mở kết nối WebSocket mới bằng `ticket` được cấp từ API.
   * Tự động đóng kết nối cũ (nếu có) trước khi tạo kết nối mới.
   */
  connect(ticket: string) {
    this.disconnect();
    this.socket = new WebSocket(urlFor(ticket));

    // Lắng nghe dữ liệu JSON từ server và phát tới tất cả subscriber
    this.socket.onmessage = ({ data }) => {
      try {
        this.handlers.forEach((h) => h(JSON.parse(String(data)) as PracticeEvent));
      } catch {
        this.error('Dữ liệu phòng luyện tập không hợp lệ');
      }
    };

    // Báo lỗi khi kết nối WebSocket gặp sự cố
    this.socket.onerror = () => this.error('Mất kết nối phòng luyện tập');

    // Khi kết nối mở thành công, gửi heartbeat ngay lập tức và lặp lại mỗi 5 giây
    this.socket.onopen = () => {
      this.send({ type: 'heartbeat' });
      this.heartbeat = setInterval(() => this.send({ type: 'heartbeat' }), 5_000);
    };
  }

  /**
   * Gửi lệnh điều khiển / chấm điểm lên server.
   * Chỉ gửi khi socket đang ở trạng thái OPEN (bỏ qua nếu offline).
   */
  send(command: PracticeCommand) {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(command));
    }
  }

  /**
   * Đăng ký hàm xử lý sự kiện từ server.
   * Trả về hàm cleanup để hủy đăng ký khi component unmount.
   */
  subscribe(handler: (event: PracticeEvent) => void) {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  /**
   * Dừng heartbeat và đóng kết nối WebSocket hiện tại.
   */
  disconnect() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    this.socket?.close();
    this.socket = null;
  }

  /** Phát sự kiện lỗi nội bộ tới tất cả subscriber. */
  private error(message: string) {
    this.handlers.forEach((h) => h({ type: 'error', data: { message } }));
  }
}
