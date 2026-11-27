import styles from './chat.module.scss';

export function ChatHeroBanner({
  peerName,
  peerSubtitle,
}: {
  peerName: string;
  peerSubtitle: string;
}) {
  return (
    <div className={styles.heroWrap}>
      <div
        className={styles.bannerCard}
        style={{ backgroundImage: 'url(/images/chibi/background.png)' }}
      >
        <img
          src="/images/chibi/chibi-2.png"
          alt="TBot Mascot"
          className={styles.mascotImg}
        />
        <div className={styles.brandBlock}>
          <div className={styles.wordmark}>
            T<span>Bot</span>
          </div>
          <div className={styles.subtitlePill}>{peerSubtitle}</div>
        </div>
      </div>

      <div className={styles.introCard}>
        <div className={styles.introAccent} />
        <div className={styles.introBody}>
          <div className={styles.introTitle}>
            Xin chào! Em là <span>{peerName}</span> — Lễ tân AI Taekwondo Văn Quán
          </div>
          <div className={styles.introText}>
            Em sẵn sàng hỗ trợ anh/chị và các bạn học viên về tư vấn lớp học theo độ tuổi, bảng học phí & ưu đãi, lịch tập, quy trình đăng ký học thử và hệ thống cấp đai/bài quyền tại CLB.
          </div>
        </div>
      </div>
    </div>
  );
}
