import styles from './chat.module.scss';

export function ChatTypingIndicator({
  peerName,
  statusMessage,
}: {
  peerName: string;
  statusMessage?: string | null;
}) {
  return (
    <div className={styles.typingRow}>
      <img
        src="/images/chibi/avatar-chatbot.webp"
        alt={peerName}
        className={styles.peerAvatar}
        style={{ marginTop: 0 }}
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span className={styles.peerNameLabel}>{peerName}</span>
        <div className={styles.typingBubble}>
          <div className={styles.dotsRow}>
            <span className={styles.dot} />
            <span className={styles.dot} />
            <span className={styles.dot} />
          </div>
          {statusMessage ? (
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {statusMessage}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
