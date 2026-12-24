import { CalendarDays, FilePenLine, Phone, UserRound, X } from 'lucide-react';
import type { FormEvent } from 'react';
import chibiRegistration from '@/assets/images/chibi/chibi-4.webp';
import { Modal } from '@/components/ui/Modal';
import styles from './TrialRegistration.module.scss';

type FormProps = {
  isPending: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
};

function RegistrationForm({ isPending, onSubmit, onClose }: FormProps) {
  return (
    <form className={styles.registrationForm} onSubmit={onSubmit}>
      <label className={styles.registrationField}>
        <span>Họ tên con <b>*</b></span>
        <span className={styles.registrationInputWrap}>
          <UserRound size={17} aria-hidden="true" />
          <input name="childName" maxLength={100} required autoComplete="name" placeholder="Nhập họ tên học viên" />
        </span>
      </label>
      <label className={styles.registrationField}>
        <span>Số điện thoại <b>*</b></span>
        <span className={styles.registrationInputWrap}>
          <Phone size={17} aria-hidden="true" />
          <input name="phone" maxLength={20} required type="tel" autoComplete="tel" placeholder="Nhập số điện thoại" />
        </span>
      </label>
      <label className={styles.registrationField}>
        <span>Ngày sinh <b>*</b></span>
        <span className={styles.registrationInputWrap}>
          <CalendarDays size={17} aria-hidden="true" />
          <input name="birthDate" required type="date" aria-label="Ngày sinh" />
        </span>
      </label>
      <label className={styles.registrationField}>
        <span>Yêu cầu / ghi chú <em>(không bắt buộc)</em></span>
        <span className={`${styles.registrationInputWrap} ${styles.registrationTextareaWrap}`}>
          <FilePenLine size={17} aria-hidden="true" />
          <textarea name="note" maxLength={1000} rows={3} placeholder="Ví dụ: mong muốn lớp, khung giờ, cơ sở..." />
        </span>
      </label>
      <div className={styles.registrationActions}>
        <button type="submit" disabled={isPending} className={styles.registrationSubmit}>Gửi đăng ký</button>
        <button type="button" className={styles.registrationCancel} onClick={onClose}>Đóng</button>
      </div>
    </form>
  );
}

/**
 * Trial class sign-up. Desktop shows a floating mascot with a panel; phones open
 * a bottom sheet from the chat header so nothing covers the conversation.
 */
export function TrialRegistration({
  asSheet,
  isOpen,
  onOpenChange,
  isPending,
  onSubmit,
}: {
  asSheet: boolean;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  isPending: boolean;
  onSubmit: FormProps['onSubmit'];
}) {
  const close = () => onOpenChange(false);
  const form = <RegistrationForm isPending={isPending} onSubmit={onSubmit} onClose={close} />;

  if (asSheet) {
    return (
      <Modal isOpen={isOpen} title="Đăng ký học thử" onClose={close}>
        <p className={styles.sheetIntro}>Điền thông tin để gửi yêu cầu đăng ký.</p>
        {form}
      </Modal>
    );
  }

  return (
    <div className={styles.registrationWidget}>
      {isOpen ? (
        <section className={styles.registrationPanel} aria-labelledby="registration-title">
          <button
            type="button"
            className={styles.registrationClose}
            onClick={close}
            aria-label="Đóng form đăng ký"
          >
            <X size={20} />
          </button>
          <div className={styles.registrationHeading}>
            <span className={styles.registrationHeadingIcon}><CalendarDays size={20} /></span>
            <div>
              <h2 id="registration-title">Đăng ký học thử</h2>
              <p>Điền thông tin để gửi yêu cầu đăng ký.</p>
            </div>
          </div>
          {form}
        </section>
      ) : null}

      <button
        type="button"
        className={styles.registrationLauncher}
        onClick={() => onOpenChange(!isOpen)}
        aria-expanded={isOpen}
        aria-controls="registration-title"
        aria-label={isOpen ? 'Đóng đăng ký học thử' : 'Mở đăng ký học thử'}
        data-open={isOpen}
      >
        <span className={styles.registrationMotion}>
          <img className={styles.registrationMascot} src={chibiRegistration} alt="" />
        </span>
      </button>
    </div>
  );
}
