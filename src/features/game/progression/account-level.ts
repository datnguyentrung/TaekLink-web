export const ACCOUNT_LEVEL_CAP = 50;

export interface AccountTitleMilestone {
  level: number;
  title: string;
}

export const ACCOUNT_TITLE_MILESTONES: readonly AccountTitleMilestone[] = [
  { level: 5, title: 'Võ sinh Chăm chỉ' },
  { level: 10, title: 'Học trò Kiên trì' },
  { level: 20, title: 'Đai xanh Tinh nhuệ' },
  { level: 35, title: 'Đai đỏ Bản lĩnh' },
  { level: 50, title: 'Cao thủ Võ đường' },
];

export interface XpSourceInfo {
  id: 'DAILY_MISSIONS' | 'CAMPAIGN_FIRST_CLEAR' | 'ATTENDANCE';
  title: string;
  rewardLabel: string;
  description: string;
  targetScreen?: 'U05_MISSIONS' | 'U25_CHAPTER_MAP';
  actionLabel?: string;
}

export const XP_SOURCES: readonly XpSourceInfo[] = [
  {
    id: 'DAILY_MISSIONS',
    title: 'Nhiệm vụ hằng ngày',
    rewardLabel: 'Tối đa 100 XP/ngày',
    description: 'Hoàn thành đăng nhập, tập luyện đòn thế và câu hỏi lý thuyết mỗi ngày.',
    targetScreen: 'U05_MISSIONS',
    actionLabel: 'Đi làm nhiệm vụ ›',
  },
  {
    id: 'CAMPAIGN_FIRST_CLEAR',
    title: 'Vượt ải Chiến dịch lần đầu',
    rewardLabel: '+10 / +30 XP',
    description: 'Thắng lần đầu mỗi ải thường nhận +10 XP, ải Boss cuối chương nhận +30 XP.',
    targetScreen: 'U25_CHAPTER_MAP',
    actionLabel: 'Đi vượt ải ›',
  },
  {
    id: 'ATTENDANCE',
    title: 'Điểm danh buổi tập',
    rewardLabel: '+20 XP / buổi',
    description: 'Điểm danh chuyên cần tại võ đường cùng Huấn luyện viên.',
  },
];

export function xpRequiredForNextLevel(level: number): number {
  const normalized = Math.max(1, Math.trunc(level));
  if (normalized >= ACCOUNT_LEVEL_CAP) return 0;
  return 100 + 25 * (normalized - 1);
}

export function cumulativeXpForLevel(level: number): number {
  const target = Math.min(ACCOUNT_LEVEL_CAP, Math.max(1, Math.trunc(level)));
  const steps = target - 1;
  if (steps <= 0) return 0;
  return steps * 100 + (25 * steps * (steps - 1)) / 2;
}

export interface AccountProgression {
  level: number;
  totalXp: number;
  xpInLevel: number;
  xpForNextLevel: number;
  progressPct: number;
  isMaxLevel: boolean;
  activeTitle: string | null;
  nextTitleMilestone: AccountTitleMilestone | null;
  unlockedTitles: AccountTitleMilestone[];
}

export function resolveAccountProgression(totalXp: number): AccountProgression {
  const safeTotalXp = Number.isFinite(totalXp) ? Math.max(0, Math.trunc(totalXp)) : 0;

  let level = 1;
  while (level < ACCOUNT_LEVEL_CAP && safeTotalXp >= cumulativeXpForLevel(level + 1)) {
    level += 1;
  }

  const isMaxLevel = level >= ACCOUNT_LEVEL_CAP;
  const levelStartXp = cumulativeXpForLevel(level);
  const xpForNextLevel = xpRequiredForNextLevel(level);
  const xpInLevel = Math.max(0, safeTotalXp - levelStartXp);
  const progressPct = isMaxLevel
    ? 100
    : xpForNextLevel > 0
      ? Math.min(100, Math.max(0, (xpInLevel / xpForNextLevel) * 100))
      : 100;

  const unlockedTitles = ACCOUNT_TITLE_MILESTONES.filter((m) => level >= m.level);
  const activeTitle = unlockedTitles.length > 0 ? unlockedTitles[unlockedTitles.length - 1].title : null;
  const nextTitleMilestone = ACCOUNT_TITLE_MILESTONES.find((m) => level < m.level) ?? null;

  return {
    level,
    totalXp: safeTotalXp,
    xpInLevel,
    xpForNextLevel,
    progressPct,
    isMaxLevel,
    activeTitle,
    nextTitleMilestone,
    unlockedTitles,
  };
}
