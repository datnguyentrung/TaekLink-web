import styles from './MainLayout.module.scss';

export function GuestPrompt({ onLogin }: { onLogin: () => void }) {
  return (
    <div className={styles.guestPrompt}>
      <strong>Nhận phản hồi phù hợp với nhu cầu của bạn</strong>
      <p>
        Đăng nhập để nhận câu trả lời dựa trên các đoạn chat đã lưu, cũng như tạo hình ảnh và tải
        lên tệp.
      </p>
      <button type="button" onClick={onLogin}>
        Đăng nhập
      </button>
    </div>
  );
}
