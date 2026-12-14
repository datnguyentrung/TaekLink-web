import { useCallback, useEffect, useRef, useState } from 'react';
import { practiceApi } from '../data/practiceApi';
import {
  EMPTY_PRACTICE,
  type PracticeCommand,
  type PracticeSnapshot,
} from '../domain/practice.types';
import { PracticeSocketClient } from '../infrastructure/PracticeSocketClient';

/**
 * Hook quản lý kết nối và trạng thái real-time của phòng luyện tập đối kháng.
 * @param roomCode Mã phòng luyện tập.
 * @param role Vai trò tham gia (`'judge'` chấm điểm hoặc `'operator'` điều hành).
 */
export function usePracticeRoom(roomCode: string, role: 'judge' | 'operator' = 'judge') {
  // Giữ nguyên một instance PracticeSocketClient xuyên suốt vòng đời hook
  const client = useRef(new PracticeSocketClient());
  // Giữ snapshot cùng thời điểm nhận (performance.now) để client ngoại suy vị trí video giữa hai snapshot.
  const [synced, setSynced] = useState<{ snapshot: PracticeSnapshot; receivedAt: number }>({
    snapshot: EMPTY_PRACTICE,
    receivedAt: 0,
  });
  /** Cờ xác định người dùng hiện tại có quyền điều hành (operator) hay không. */
  const [operator, setOperator] = useState(false);
  /** Thông báo lỗi kết nối hoặc dữ liệu (null nếu bình thường). */
  const [error, setError] = useState<string | null>(null);
  /** Trạng thái đang xin ticket / thiết lập kết nối ban đầu. */
  const [connecting, setConnecting] = useState(true);

  useEffect(() => {
    let mounted = true;
    const socketClient = client.current;

    // Lắng nghe sự kiện từ WebSocket
    const unsubscribe = socketClient.subscribe((event) => {
      if (event.type === 'snapshot') {
        setSynced(previous => {
          const next = event.data.snapshot;
          // Bỏ qua snapshot cũ hơn (timelineVersion nhỏ hơn) để tránh giật lùi trạng thái
          if ((next.timelineVersion ?? 0) < (previous.snapshot.timelineVersion ?? 0)) return previous;
          return { snapshot: next, receivedAt: performance.now() };
        });
        setError(null);
        setConnecting(false);
      } else {
        setError(event.data.message);
      }
    });

    // Xin socket-ticket từ REST API rồi mới mở kết nối WebSocket
    void practiceApi
      .ticket(roomCode, role)
      .then((ticket) => {
        if (!mounted) return;
        setOperator(ticket.operator);
        socketClient.connect(ticket.ticket);
      })
      .catch(() => {
        if (mounted) {
          setError('Không thể vào phòng luyện tập');
          setConnecting(false);
        }
      });

    // Dọn dẹp listener và đóng socket khi đổi phòng/vai trò hoặc unmount
    return () => {
      mounted = false;
      unsubscribe();
      socketClient.disconnect();
    };
  }, [role, roomCode]);

  return {
    snapshot: synced.snapshot,
    receivedAt: synced.receivedAt,
    operator,
    error,
    connecting,
    /** Gửi lệnh lên server qua WebSocket. */
    send: useCallback((command: PracticeCommand) => client.current.send(command), []),
  };
}
