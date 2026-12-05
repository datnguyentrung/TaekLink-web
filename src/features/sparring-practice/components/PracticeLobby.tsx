import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { practiceApi } from '../data/practiceApi';
import styles from './practice.module.scss';

export function PracticeLobby() {
  const navigate = useNavigate();
  const [max, setMax] = useState('3');
  const [consensus, setConsensus] = useState('2');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setError(null);
    try {
      const room = await practiceApi.create(Number(max), Number(consensus));
      navigate(ROUTES.TKD_PRACTICE_ROOM(room.roomCode));
    } catch {
      setError('Không thể tạo phòng. Kiểm tra quyền và cấu hình.');
    }
  };

  const join = async () => {
    setError(null);
    try {
      await practiceApi.get(code);
      navigate(ROUTES.TKD_PRACTICE_ROOM(code));
    } catch {
      setError('Không tìm thấy phòng.');
    }
  };

  return (
    <div className={styles.lobbyPage}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <button
            type="button"
            className={styles.backBtn}
            aria-label="Quay lại"
            onClick={() => navigate(ROUTES.TKD)}
          >
            <ArrowLeft size={20} />
          </button>
          <span className={styles.headerTitle}>TẬP LÀM TRỌNG TÀI</span>
        </div>
      </header>

      <main className={styles.lobbyCenter}>
        <div className={styles.lobbyCard}>
          <label className={styles.label} htmlFor="practice-max-judges">
            Số lượng giám định tối đa (1–6)
          </label>
          <input
            id="practice-max-judges"
            type="text"
            inputMode="numeric"
            value={max}
            onChange={(e) => setMax(e.target.value)}
            className={styles.input}
          />

          <label className={styles.label} htmlFor="practice-consensus">
            Số giám định đồng thuận
          </label>
          <input
            id="practice-consensus"
            type="text"
            inputMode="numeric"
            value={consensus}
            onChange={(e) => setConsensus(e.target.value)}
            className={styles.input}
          />

          <button
            type="button"
            onClick={() => void create()}
            className={styles.createBtn}
          >
            TẠO PHÒNG VÀ TẢI VIDEO
          </button>

          <label className={styles.label} htmlFor="practice-room-code">
            hoặc nhập mã phòng để xem lại
          </label>
          <input
            id="practice-room-code"
            type="text"
            inputMode="numeric"
            maxLength={4}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && code.length === 4) void join();
            }}
            placeholder="0000"
            className={styles.input}
          />

          <button
            type="button"
            onClick={() => void join()}
            className={styles.joinBtn}
          >
            VÀO PHÒNG
          </button>

          {error ? <div className={styles.error}>{error}</div> : null}
        </div>
      </main>
    </div>
  );
}
