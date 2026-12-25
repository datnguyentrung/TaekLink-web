import type { ReactNode } from 'react';
import { Lightbulb, PersonStanding, Ruler, Smartphone } from 'lucide-react';
import styles from './styles/panel.module.scss';

const TIPS = [
  { icon: PersonStanding, text: 'Thấy trọn người từ đầu đến chân trong suốt bài quyền, kể cả khi di chuyển.' },
  { icon: Ruler, text: 'Đặt máy cách khoảng 2–3 m, ngang tầm hông.' },
  { icon: Smartphone, text: 'Giữ máy cố định, không cầm tay đi theo.' },
  { icon: Lightbulb, text: 'Đủ sáng, chỉ một người trong khung hình.' },
];

/** Before a run: setup controls (form, rules, scoring mode) and filming tips. */
export function IdlePanel({ setup }: { setup?: ReactNode }) {
  return (
    <>
      {setup && (
        <section className={styles.section}>
          <h2>Thiết lập chấm điểm</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{setup}</div>
        </section>
      )}
      <section className={styles.section}>
        <h2>Quay thế nào để chấm chính xác</h2>
        <ul className={styles.tips}>
          {TIPS.map(({ icon: Icon, text }) => (
            <li key={text}>
              <Icon size={18} aria-hidden="true" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
        <p className={styles.note}>Điểm tối đa 10: kỹ thuật 4.0 và trình diễn 6.0.</p>
      </section>
    </>
  );
}
