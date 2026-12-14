import ftueData from './ftue.v62.json';
import { ENCOUNTERS_V62_BY_STAGE, EVENT_BOSSES_V62_BY_ID } from '../catalog/compiler.v62';
import type { BattleEventRecord, BattleSnapshot } from '../contracts/game.types';

export type CoreTutorialState = 'ACTIVE' | 'PAUSED' | 'SKIPPED' | 'DONE';
export type JourneyModuleStatus = 'NOT_STARTED' | 'ACTIVE' | 'DEFERRED' | 'DEMO_DONE' | 'DONE' | 'SKIPPED';
export type LessonMasteryStatus = 'UNSEEN' | 'SEEN' | 'PRACTICED' | 'DEMO_PRACTICED';

export interface FtueStepDef {
  id: string;
  screenId: string;
  anchorKey: string;
  mode: 'LOCK_ACTION' | 'LOCK_CHOICE' | 'SOFT_HINT';
  title: string;
  tbot: string;
  subtext?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
}

export interface JourneyModuleDef {
  id: 'J01' | 'J02' | 'J03' | 'J04' | 'J05' | 'J06';
  title: string;
  desc: string;
  ctaLabel: string;
  screenId: string;
  demoAvailable: boolean;
}

export interface TrainingLabDef {
  id: 'LAB-SHIELD' | 'LAB-HEAL' | 'LAB-BUFF' | 'LAB-TAUNT' | 'LAB-INTENT' | 'LAB-UPGRADE';
  title: string;
  desc: string;
}

export interface UnlockNoticeItem {
  noticeId: string;
  milestone: number;
  title: string;
  description: string;
  ctaLabel: string;
  ctaScreen: string;
}

export const FTUE_STEPS_V62 = ftueData.coreSteps as FtueStepDef[];
export const JOURNEY_MODULES_V62 = ftueData.journeyModules as JourneyModuleDef[];
export const TRAINING_LABS_V62 = ftueData.trainingLabs as TrainingLabDef[];

export const FTUE_STEPS_BY_ID = new Map(FTUE_STEPS_V62.map((s) => [s.id, s]));

export function getNextCoreStepId(currentStepId: string): string | null {
  const idx = FTUE_STEPS_V62.findIndex((s) => s.id === currentStepId);
  if (idx < 0 || idx >= FTUE_STEPS_V62.length - 1) return null;
  return FTUE_STEPS_V62[idx + 1].id;
}

export function getEncounterHintCopy(
  snap: BattleSnapshot,
): { key: string; title: string; tbot: string; loss: string } | null {
  if (snap.mode === 'BOSS_EVENT') {
    const boss = EVENT_BOSSES_V62_BY_ID.get(snap.encounterId);
    if (!boss) return null;
    return {
      key: boss.id,
      title: boss.mechanic,
      tbot: boss.tbot,
      loss: boss.loss,
    };
  }
  if (snap.mode === 'CAMPAIGN') {
    const stageNum = Number(snap.encounterId.replace(/^S/, ''));
    const st = ENCOUNTERS_V62_BY_STAGE.get(stageNum);
    if (!st) return null;
    const targetName =
      snap.units.find((u) => u.slot === snap.enemyIntent.targetSlot)?.name ??
      snap.enemyIntent.targetLabel ??
      'mục tiêu';
    return {
      key: st.lesson.key,
      title: st.lesson.title,
      tbot: st.lesson.tbot.replace('{target}', targetName),
      loss: st.lesson.loss,
    };
  }
  return null;
}

/**
 * Evaluate real battle events to upgrade progressive mastery to PRACTICED (never from WIN or tooltip alone).
 */
export function evaluateMasteryFromEvents(
  snap: BattleSnapshot,
  events: readonly BattleEventRecord[],
  currentMastery: Record<string, LessonMasteryStatus>,
): Record<string, LessonMasteryStatus> {
  const next = { ...currentMastery };
  const markPracticed = (key: string) => {
    if (next[key] !== 'PRACTICED') {
      next[key] = 'PRACTICED';
    }
  };

  for (const ev of events) {
    if (ev.type === 'SHIELD' && Number(ev.payload.actual ?? 0) > 0 && Number(ev.payload.actor ?? 99) !== 99) {
      markPracticed('S02');
      markPracticed('LAB-SHIELD');
    }
    if (ev.type === 'HEAL' && Number(ev.payload.actual ?? 0) > 0 && Number(ev.payload.actor ?? 99) !== 99) {
      // C05/C10 active heal (not passive H03)
      if (snap.usedCardIds.some((id) => id === 'C05' || id === 'C10' || id === 'C21' || id === 'C27' || id === 'C36')) {
        markPracticed('S03');
        markPracticed('LAB-HEAL');
      }
    }
    if (ev.type === 'TACTICAL_APPLIED') {
      markPracticed('S03_BUFF');
      markPracticed('LAB-BUFF');
    }
    if (ev.type === 'TARGET_REDIRECTED') {
      markPracticed('S05');
      markPracticed('LAB-TAUNT');
    }
    if (ev.type === 'INTERRUPTED') {
      markPracticed(snap.encounterId);
    }
    if (ev.type === 'SHELL_BROKEN') {
      markPracticed(snap.encounterId);
    }
  }
  return next;
}

export function buildUnlockNoticesForStage(
  stageCleared: number,
  featureFlags: { monthlyBossEnabled: boolean; towerEnabled: boolean },
): UnlockNoticeItem[] {
  const notices: UnlockNoticeItem[] = [];
  if (stageCleared === 1) {
    notices.push({
      noticeId: 'UNLOCK_S01',
      milestone: 1,
      title: 'Cửa hàng thẻ & Nâng cấp đã mở!',
      description: 'Bạn có thể mua thẻ Đấm thẳng (120 G), nâng cấp thẻ kỹ năng và đồng hành.',
      ctaLabel: 'Xem cửa hàng',
      ctaScreen: 'U35_SHOP',
    });
  } else if (stageCleared === 3) {
    notices.push({
      noticeId: 'UNLOCK_S03',
      milestone: 3,
      title: 'Bạn đã vượt ải 3!',
      description: 'Kho trang bị, cửa hàng đầy đủ và bộ bài bổ sung đã mở. Bạn có thể xem thẻ C13–C18 và bộ Khởi hành.',
      ctaLabel: 'Xem trang bị',
      ctaScreen: 'U21_EQUIPMENT',
    });
  } else if (stageCleared === 5) {
    notices.push({
      noticeId: 'UNLOCK_S05',
      milestone: 5,
      title: 'Bạn đã vượt ải 5!',
      description: 'Lam Vũ và Bạch Ngọc đã có thể chiêu mộ. Bạn cũng có thể xem mục tiêu tuần.',
      ctaLabel: 'Xem đồng hành',
      ctaScreen: 'U17_RECRUIT',
    });
  } else if (stageCleared === 10) {
    notices.push({
      noticeId: 'UNLOCK_S10',
      milestone: 10,
      title: 'Bạn đã vượt ải 10!',
      description: featureFlags.monthlyBossEnabled
        ? 'Chương 2 · Rừng Đá, Boss tháng, H06–H07 và thẻ C19–C24 đã mở!'
        : 'Chương 2 · Rừng Đá, H06–H07 và thẻ C19–C24 đã mở!',
      ctaLabel: 'Xem Chương 2',
      ctaScreen: 'U25_CHAPTER_MAP',
    });
  } else if (stageCleared === 15) {
    notices.push({
      noticeId: 'UNLOCK_S15',
      milestone: 15,
      title: 'Bạn đã vượt ải 15!',
      description: 'Thử thách tuần, Lôi Khang (H08) và Nguyệt Chi (H09) đã mở!',
      ctaLabel: 'Xem thử thách tuần',
      ctaScreen: 'U42_WEEKLY',
    });
  } else if (stageCleared === 20) {
    notices.push({
      noticeId: 'UNLOCK_S20',
      milestone: 20,
      title: 'Bạn đã vượt ải 20!',
      description: 'Chương 3 · Tháp Lửa và các thẻ C25–C32, trang bị mới đã mở!',
      ctaLabel: 'Xem Chương 3',
      ctaScreen: 'U25_CHAPTER_MAP',
    });
  } else if (stageCleared === 30) {
    notices.push({
      noticeId: 'UNLOCK_S30',
      milestone: 30,
      title: 'Bạn đã hoàn thành 30 ải!',
      description: featureFlags.towerEnabled
        ? 'Tháp thử thách 10 tầng và thẻ C33–C36 đã mở!'
        : 'Các thẻ C33–C36 đã mở!',
      ctaLabel: featureFlags.towerEnabled ? 'Xem Tháp' : 'Về trang chủ',
      ctaScreen: featureFlags.towerEnabled ? 'U41_TOWER' : 'U04_HUB',
    });
  }
  return notices;
}
