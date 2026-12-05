import clsx from 'clsx';
import { ChevronRight, X } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import doiKhangIcon from '@/assets/explore/doi-khang.png';
import tapChamDiemIcon from '@/assets/explore/tap-cham-diem.png';
import { ROUTES } from '@/constants/route.constants';
import { useAppStore } from '@/stores/app.store';
import styles from './ExploreModal.module.scss';

type ExploreFeature = {
  id: 'doi-khang' | 'tap-cham-diem';
  title: string;
  description: string;
  icon: string;
  route: string;
  tone: 'red' | 'blue';
};

const EXPLORE_FEATURES: ExploreFeature[] = [
  {
    id: 'doi-khang',
    title: 'Đối kháng',
    description:
      'Luyện tập, mô phỏng tình huống và phân tích chiến thuật đối kháng Taekwondo.',
    icon: doiKhangIcon,
    route: ROUTES.TKD,
    tone: 'red',
  },
  {
    id: 'tap-cham-diem',
    title: 'Tập chấm điểm',
    description:
      'Thực hành chấm điểm bài quyền & đối kháng theo tiêu chuẩn trọng tài.',
    icon: tapChamDiemIcon,
    route: ROUTES.TKD_PRACTICE,
    tone: 'blue',
  },
];

function HeadgearWatermark() {
  return (
    <svg width="92" height="92" viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <path
        d="M48 14C29.2 14 16 27.6 16 46.2V62c0 6.2 4.6 11.4 10.6 12.2l5.4.7V54c0-7.2 5.8-13 13-13h6c7.2 0 13 5.8 13 13v20.9l5.4-.7C75.4 73.4 80 68.2 80 62V46.2C80 27.6 66.8 14 48 14Z"
        stroke="#F43F5E"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <circle cx="48" cy="27" r="4" fill="#F43F5E" />
      <circle cx="35" cy="31" r="3" fill="#F43F5E" />
      <circle cx="61" cy="31" r="3" fill="#F43F5E" />
      <path d="M27 52h8M61 52h8" stroke="#F43F5E" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

function ChecklistWatermark() {
  return (
    <svg width="88" height="88" viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <rect
        x="20"
        y="18"
        width="56"
        height="64"
        rx="10"
        stroke="#3B82F6"
        strokeWidth="5"
      />
      <rect x="35" y="11" width="26" height="12" rx="6" fill="#3B82F6" />
      <path
        d="M32 42l5 5 10-10M32 60l5 5 10-10"
        stroke="#3B82F6"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M54 42h13M54 60h13"
        stroke="#3B82F6"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ExploreModal() {
  const navigate = useNavigate();
  const isExploreOpen = useAppStore((state) => state.isExploreModalOpen);
  const setExploreOpen = useAppStore((state) => state.setExploreModalOpen);

  useEffect(() => {
    if (!isExploreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExploreOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExploreOpen, setExploreOpen]);

  if (!isExploreOpen) return null;

  const handleSelectFeature = (feature: ExploreFeature) => {
    setExploreOpen(false);
    navigate(feature.route);
  };

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Khám phá tính năng mở rộng"
      onClick={() => setExploreOpen(false)}
    >
      <div className={styles.panel} onClick={(e) => e.stopPropagation()}>
        {/* Decorative top-right Taekwondo silhouette + red/blue swoosh */}
        <div className={styles.heroDecor} aria-hidden="true">
          <svg width="280" height="150" viewBox="0 0 280 150" fill="none">
            <g opacity="0.22" fill="#3B82F6">
              <circle cx="155" cy="34" r="11" />
              <path d="M148 47l-14 26-48-16-5 10 52 24 14 40 12-4-10-37 16-24 18 14 7-8-22-21c-5-5-14-4-20-4Z" />
            </g>
            <path
              d="M120 142c58-6 112-26 160-66v24c-45 30-98 44-160 42Z"
              fill="#3B82F6"
              opacity="0.35"
            />
            <path
              d="M145 148c52-8 96-24 135-54v16c-38 24-82 36-135 38Z"
              fill="#EF4444"
              opacity="0.65"
            />
          </svg>
        </div>

        <button
          type="button"
          className={styles.closeBtn}
          aria-label="Đóng cửa sổ"
          onClick={() => setExploreOpen(false)}
        >
          <X size={18} />
        </button>

        <header className={styles.header}>
          <div className={styles.titleRow}>
            <span className={styles.sparkleIcon} aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" />
              </svg>
            </span>
            <h2 className={styles.title}>Khám phá tính năng</h2>
            <span className={styles.pillWrap}>
              <span className={styles.pill}>mở rộng</span>
              <svg
                className={styles.pillSparks}
                width="22"
                height="18"
                viewBox="0 0 22 18"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 11L7 3M11 13L17 7M12 16L20 14"
                  stroke="#F59E0B"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </div>
          <p className={styles.subtitle}>
            Trải nghiệm các công cụ huấn luyện và hỗ trợ chuyên sâu dành cho võ sinh và huấn luyện
            viên.
          </p>
        </header>

        <div className={styles.grid}>
          {EXPLORE_FEATURES.map((feature) => {
            const isRed = feature.tone === 'red';
            return (
              <button
                key={feature.id}
                type="button"
                onClick={() => handleSelectFeature(feature)}
                className={clsx(styles.card, isRed ? styles.cardRed : styles.cardBlue)}
              >
                <div className={styles.cardTop}>
                  <img src={feature.icon} alt={feature.title} className={styles.mascotImg} />
                  <div className={styles.watermark}>
                    {isRed ? <HeadgearWatermark /> : <ChecklistWatermark />}
                  </div>
                </div>

                <div className={styles.cardBottom}>
                  <div className={styles.cardText}>
                    <h3 className={styles.cardTitle}>{feature.title}</h3>
                    <p className={styles.cardDesc}>{feature.description}</p>
                  </div>
                  <span
                    className={clsx(
                      styles.arrowBtn,
                      isRed ? styles.arrowRed : styles.arrowBlue,
                    )}
                    aria-hidden="true"
                  >
                    <ChevronRight size={20} strokeWidth={2.75} />
                  </span>
                </div>

                <svg
                  className={styles.cardWave}
                  viewBox="0 0 210 54"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M36 54C98 54 156 36 210 4V54H36Z"
                    fill={isRed ? '#EF4444' : '#2563EB'}
                    opacity="0.85"
                  />
                  <path
                    d="M78 54C128 52 172 38 210 18V54H78Z"
                    fill={isRed ? '#DC2626' : '#1D4ED8'}
                    opacity="0.5"
                  />
                </svg>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
