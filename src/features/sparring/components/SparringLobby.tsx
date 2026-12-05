import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { sparringApi } from '../data/sparringApi';
import { isSparringRoomCode } from '../domain/sparringRoom';
import styles from './sparring.module.scss';

export function SparringLobby() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canJoin = isSparringRoomCode(code) && !busy;

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const room = await sparringApi.createRoom();
      navigate(ROUTES.TKD_ROOM(room.roomCode));
    } catch {
      setError('Không thể tạo sàn đấu. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  const join = async () => {
    if (!isSparringRoomCode(code)) {
      setError('Nhập đúng 4 chữ số.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await sparringApi.getRoom(code);
      navigate(ROUTES.TKD_ROOM(code));
    } catch {
      setError('Không tìm thấy sàn đấu.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.lobbyPage}>
      <header className={styles.lobbyHeader}>
        <div className={styles.lobbyHeaderLeft}>
          <button
            type="button"
            className={styles.backBtn}
            aria-label="Quay lại"
            onClick={() => navigate(ROUTES.ROOT)}
          >
            <ArrowLeft size={20} />
          </button>
          <span className={styles.lobbyHeaderTitle}>ĐỐI KHÁNG</span>
        </div>
      </header>

      <main className={styles.lobbyBody}>
        {error ? <div className={styles.lobbyError}>{error}</div> : null}

        <div className={styles.lobbyMain}>
          <section className={styles.lobbyColumn}>
            <h2 className={styles.lobbyTitle}>REFEREE PRACTICE</h2>
            <button
              type="button"
              onClick={() => navigate(ROUTES.TKD_PRACTICE)}
              className={styles.lobbyBtn}
            >
              TẬP LÀM TRỌNG TÀI
            </button>
          </section>

          <section className={styles.lobbyColumn}>
            <h2 className={styles.lobbyTitle}>START A NEW RING</h2>
            <button
              type="button"
              disabled={busy}
              onClick={() => void create()}
              className={styles.lobbyBtn}
            >
              {busy ? 'CREATING...' : 'CREATE'}
            </button>
          </section>

          <div className={styles.lobbyDivider} />

          <section className={styles.lobbyColumn}>
            <h2 className={styles.lobbyTitle}>JOIN A RING</h2>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canJoin) void join();
              }}
              placeholder="0000"
              aria-label="Mã sàn đấu"
              className={styles.lobbyInput}
            />
            <button
              type="button"
              aria-label="Vào sàn đấu"
              disabled={!canJoin}
              onClick={() => void join()}
              className={styles.lobbyJoinBtn}
            >
              {busy ? 'ĐANG VÀO…' : 'JOIN'}
            </button>
          </section>
        </div>
      </main>
    </div>
  );
}
