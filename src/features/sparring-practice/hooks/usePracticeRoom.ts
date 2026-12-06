import { useCallback, useEffect, useRef, useState } from 'react';
import { practiceApi } from '../data/practiceApi';
import {
  EMPTY_PRACTICE,
  type PracticeCommand,
  type PracticeSnapshot,
} from '../domain/practice.types';
import { PracticeSocketClient } from '../infrastructure/PracticeSocketClient';

export function usePracticeRoom(roomCode: string, role: 'judge' | 'operator' = 'judge') {
  const client = useRef(new PracticeSocketClient());
  // Giữ snapshot cùng thời điểm nhận để client ngoại suy vị trí video giữa hai snapshot.
  const [synced, setSynced] = useState<{ snapshot: PracticeSnapshot; receivedAt: number }>({
    snapshot: EMPTY_PRACTICE,
    receivedAt: 0,
  });
  const [operator, setOperator] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(true);

  useEffect(() => {
    let mounted = true;
    const socketClient = client.current;
    const unsubscribe = socketClient.subscribe((event) => {
      if (event.type === 'snapshot') {
        setSynced(previous => {
          const next = event.data.snapshot;
          if ((next.timelineVersion ?? 0) < (previous.snapshot.timelineVersion ?? 0)) return previous;
          return { snapshot: next, receivedAt: performance.now() };
        });
        setError(null);
        setConnecting(false);
      } else {
        setError(event.data.message);
      }
    });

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
    send: useCallback((command: PracticeCommand) => client.current.send(command), []),
  };
}
