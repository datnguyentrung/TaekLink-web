import {
  Award,
  Calendar,
  ChevronRight,
  Coins,
  FileText,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './ChatStarters.module.scss';

const HERO_PROMPT_CARDS = [
  {
    id: 'schedule',
    title: 'Lịch học',
    prompt: 'Cho mình hỏi về lịch học tại trung tâm',
    icon: Calendar,
    iconBg: 'rgba(215, 17, 19, 0.12)',
    iconColor: '#D71113',
  },
  {
    id: 'tuition',
    title: 'Học phí',
    prompt: 'Cho mình hỏi về học phí tại trung tâm',
    icon: Coins,
    iconBg: 'rgba(245, 158, 11, 0.14)',
    iconColor: '#D97706',
  },
  {
    id: 'belt-exam',
    title: 'Thi lên đai',
    prompt: 'Cho mình tìm hiểu về việc thi lên đai',
    icon: Award,
    iconBg: 'rgba(139, 92, 246, 0.14)',
    iconColor: '#7C3AED',
  },
  {
    id: 'class-advice',
    title: 'Tư vấn lớp học',
    prompt: 'Mình muốn được tư vấn về các lớp học',
    icon: Users,
    iconBg: 'rgba(59, 130, 246, 0.14)',
    iconColor: '#2563EB',
  },
  {
    id: 'policy',
    title: 'Chính sách & quy định',
    prompt: 'Cho mình tìm hiểu về các chính sách và quy định của trung tâm',
    icon: ShieldCheck,
    iconBg: 'rgba(22, 163, 74, 0.14)',
    iconColor: '#16A34A',
  },
  {
    id: 'trial',
    title: 'Đăng ký tập thử',
    prompt: 'Mình muốn đăng ký tập thử',
    icon: FileText,
    iconBg: 'rgba(236, 72, 153, 0.14)',
    iconColor: '#DB2777',
  },
] as const;

/** The empty conversation: greeting, suggested questions and the composer. */
export function ChatStarters({
  isGuest,
  onPrompt,
  composer,
}: {
  isGuest: boolean;
  onPrompt: (prompt: string) => void;
  composer: ReactNode;
}) {
  return (
    <div className={styles.emptyCenterStage}>
      <div className={styles.emptyCenterInner}>
        <div className={styles.emptyScroll}>
          <div className={styles.heroRow}>
            <img src="/images/chibi/chibi-2.webp" alt="TBot Mascot" className={styles.heroMascot} />
            <div className={styles.heroCopy}>
              <div className={styles.heroHello}>Xin chào!</div>
              <h1 className={styles.heroHeading}>
                Tôi là TBot – Trợ lý AI của
                <br />{' '}
                {isGuest ? 'trung tâm Taekwondo này.' : <>Hệ thống <span>Taekwondo Văn Quán.</span></>}
              </h1>
              <p className={styles.heroDesc}>
                Tôi có thể tư vấn lớp học, học phí, lịch tập, thi lên đai, chính sách và hỗ trợ
                đăng ký cho bạn.
              </p>
            </div>
          </div>

          <div className={styles.starterSection}>
            <div className={styles.starterTitle}>
              <Zap size={16} color="#F59E0B" fill="#F59E0B" />
              <span>Bạn có thể bắt đầu với một số câu hỏi:</span>
            </div>
            <div className={styles.starterGrid}>
              {HERO_PROMPT_CARDS.map((card) => {
                const IconComponent = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => onPrompt(card.prompt)}
                    className={styles.starterCard}
                  >
                    <span
                      className={styles.starterCardIcon}
                      style={{ backgroundColor: card.iconBg, color: card.iconColor }}
                    >
                      <IconComponent size={18} />
                    </span>
                    <span className={styles.starterCardTitle}>{card.title}</span>
                    <ChevronRight size={16} className={styles.starterCardArrow} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className={styles.centeredComposerWrap}>{composer}</div>
      </div>
    </div>
  );
}
