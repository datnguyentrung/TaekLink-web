import { useEffect, useMemo, useState } from 'react';
import { MotionSessionLauncher } from '../adventure/motion/MotionSessionLauncher';
import { SubScreenHeader } from '../components/SubScreenHeader';
import { useGameStore } from '../state/useGameStore';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { gameAudio } from '../audio/GameAudioDirector';
import { createIdempotencyKey } from '../adventure/api/game-mission.api';
import {
  MockMotionRunnerLauncher,
} from '../adventure/motion/MockMotionRunnerAdapter';
import type {
  DailyMissionSlot,
  EntitlementIndex,
  MissionDifficulty,
  QuizAnswerSubmission,
  QuizPurpose,
  RewardEntitlement,
} from '../adventure/contracts/mission.contracts';
import { IconBolt, IconCheck, IconScroll, IconSpark } from '../ui/GameIcons';

const COACH_ROLES = new Set([
  'ROLE_COACH',
  'ROLE_HEAD_COACH',
  'ROLE_ASSISTANT',
  'ROLE_MANAGER_SENIOR',
  'SYSTEM_ADMIN',
  'SUPER_ADMIN',
]);

const DIFFICULTY_LABEL: Record<MissionDifficulty, string> = {
  EASY: 'Dễ',
  MEDIUM: 'Trung bình',
  HARD: 'Khó',
};

const DIFFICULTY_ORDER: MissionDifficulty[] = ['EASY', 'MEDIUM', 'HARD'];

const SLOT_LABELS: Record<string, string> = {
  'FIT-01': 'Chạy nâng cao gối',
  'FIT-02': 'Nâng gối tại chỗ',
  'TEC-01': 'Đá lăng chân cao',
  'TEC-02': 'Đá bật chân',
  'TEC-03': 'Đá tống trước',
  'TEC-09': 'Đấm mục tiêu ảo',
  'ADV-FIT-01': 'Thử thách thể lực nâng cao',
  'ADV-TEC-01': 'Thử thách kỹ thuật nâng cao',
  'TKQ-01': 'Kiến thức Taekwondo',
  'CTQ-01': 'Kiến thức Võ đường',
  'ATT-01': 'Điểm danh lớp học',
};

function getSlotDisplayTitle(slot: DailyMissionSlot): string {
  return slot.title?.trim() || SLOT_LABELS[slot.templateId] || `${slot.templateId}`;
}

function getNextAvailableEntitlement(slot: DailyMissionSlot): RewardEntitlement | undefined {
  return slot.entitlements.find((e) => e.status === 'AVAILABLE');
}

function isCoachUser(): boolean {
  const auth = useAuthStore.getState();
  const roles = auth.user?.roles ?? [];
  const perms = auth.user?.permissions ?? [];
  return (
    roles.some((r) => COACH_ROLES.has(r)) ||
    perms.includes('attendance:confirm') ||
    perms.includes('game:attendance:confirm')
  );
}

function QuotaIndicator({ entitlements }: { entitlements: RewardEntitlement[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1" aria-label="Hạn mức lượt thưởng">
      {entitlements.map((ent) => {
        const isConsumed = ent.status === 'CONSUMED';
        const isReserved = ent.status === 'RESERVED';
        const isAvailable = ent.status === 'AVAILABLE';
        const isQuiz = ent.source === 'QUIZ';
        const badgeClass = isConsumed
          ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
          : isReserved
            ? 'border-cyan-400/60 bg-cyan-500/25 text-cyan-200'
            : isAvailable
              ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
              : 'border-slate-700 bg-slate-900 text-slate-500';
        const label = isConsumed
          ? '✓'
          : isReserved
            ? '⏳'
            : isAvailable
              ? isQuiz
                ? 'Q'
                : '●'
              : '🔒';
        return (
          <span
            key={ent.entitlementId || ent.entitlementIndex}
            title={`Lượt ${ent.entitlementIndex + 1} (${ent.source}): ${ent.status}`}
            className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-md border px-1 text-[10px] font-extrabold ${badgeClass}`}
          >
            {label}
          </span>
        );
      })}
    </div>
  );
}

export function MissionsListScreen() {
  const {
    adventureDailyMissions,
    adventureActiveAttempt,
    adventureMissionLoading,
    adventureMissionError,
    adventureLeaseConflict,
    adventureFetchDailyMissions,
    adventureRecoverActiveAttempt,
    adventureSwapDailySlot,
    adventureStartQuizSession,
    adventureClearLeaseConflict,
    navigate,
  } = useGameStore();

  const isCoach = isCoachUser();

  useEffect(() => {
    void adventureFetchDailyMissions();
    void adventureRecoverActiveAttempt();
  }, [adventureFetchDailyMissions, adventureRecoverActiveAttempt]);

  const assignment = adventureDailyMissions?.assignment;
  const quotasBySlot = adventureDailyMissions?.quotasBySlot ?? {};
  const slots = assignment?.slots ?? [];

  const standardSlots = slots.filter(
    (s) => s.slotType === 'STD_PHYSICAL' || s.slotType === 'STD_KNOWLEDGE'
  );
  const advancedSlots = slots.filter((s) => s.slotType === 'ADV_PHYSICAL');
  const attendanceSlot = slots.find((s) => s.slotType === 'ATTENDANCE');

  const standardCompleted = assignment?.standardCompletedCount ?? 0;
  const claimedMilestones = assignment?.milestonesClaimed ?? [];

  const handleOpenQuizForSlot = async (
    purpose: QuizPurpose,
    group: 'TKD_KNOWLEDGE' | 'CENTER_KNOWLEDGE',
    targetSlotId?: string,
    targetEntitlementIndex?: 3 | 4
  ) => {
    const session = await adventureStartQuizSession({
      purpose,
      mode: 'COUNT',
      group,
      dailyAssignmentId: targetSlotId
        ? slots.find((s) => s.slotId === targetSlotId)?.dailyAssignmentId
        : undefined,
      targetSlotId,
      targetEntitlementIndex,
    });
    if (session) {
      navigate('U10_QUIZ', {
        purpose,
        group,
        targetSlotId,
        targetEntitlementIndex,
      });
    }
  };

  const renderSlotCard = (slot: DailyMissionSlot) => {
    const isStandard = slot.slotType.startsWith('STD_');
    const isPhysical = slot.slotType === 'STD_PHYSICAL' || slot.slotType === 'ADV_PHYSICAL';
    const quota = quotasBySlot[slot.slotId];
    const nextAvailable = getNextAvailableEntitlement(slot);
    const hasConsumedAny = slot.entitlements.some((e) => e.status === 'CONSUMED');
    const canSwap =
      isStandard &&
      !assignment?.swapUsed &&
      slot.firstCompletedAt === null &&
      !hasConsumedAny &&
      !adventureMissionLoading;

    const canUnlockQuiz =
      slot.slotType === 'STD_PHYSICAL' &&
      !nextAvailable &&
      (quota?.nextUnlockEntitlementIndex === 3 || quota?.nextUnlockEntitlementIndex === 4);

    const completed = slot.firstCompletedAt !== null;

    return (
      <div
        key={slot.slotId}
        data-testid={`mission-slot-${slot.slotId}`}
        className="rpg-hud-bar min-w-0 space-y-2 p-2.5"
      >
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                completed
                  ? 'border-emerald-400/50 bg-emerald-950/60 text-emerald-300'
                  : slot.slotType === 'ADV_PHYSICAL'
                    ? 'border-rose-400/50 bg-rose-950/40 text-rose-300'
                    : 'border-amber-500/40 bg-slate-900 text-amber-300'
              }`}
            >
              {completed ? (
                <IconCheck size={18} />
              ) : slot.slotType === 'ADV_PHYSICAL' ? (
                <IconSpark size={18} />
              ) : isPhysical ? (
                <IconBolt size={18} />
              ) : (
                <IconScroll size={18} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="min-w-0 break-words text-sm font-extrabold text-white">
                  {getSlotDisplayTitle(slot)}
                </span>
                {slot.slotType === 'ADV_PHYSICAL' && (
                  <span className="rounded-full border border-rose-400/50 bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-rose-200">
                    Nâng cao 1.5–2×
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-slate-300">
                <span>Độ khó: {DIFFICULTY_LABEL[slot.playableDifficulty]}</span>
                {quota && (
                  <span className="text-amber-300">
                    Lượt thưởng: {quota.completedRewardedCount}/{quota.maxRewardedCompletions}
                  </span>
                )}
              </div>
            </div>
          </div>

          {slot.eligible ? (
            nextAvailable ? (
              <button
                type="button"
                aria-label={`Thực hiện ${getSlotDisplayTitle(slot)}`}
                onClick={() => {
                  if (isPhysical) {
                    navigate('U06_MISSION_DETAIL', { slotId: slot.slotId });
                  } else {
                    const grp =
                      slot.templateId.startsWith('CTQ') ? 'CENTER_KNOWLEDGE' : 'TKD_KNOWLEDGE';
                    void handleOpenQuizForSlot('DAILY', grp, slot.slotId);
                  }
                }}
                className="rpg-btn-primary min-h-[44px] shrink-0 px-3 text-xs"
              >
                {completed && isPhysical ? 'Tập thêm' : 'Thực hiện'}
              </button>
            ) : canUnlockQuiz && quota?.nextUnlockEntitlementIndex ? (
              <button
                type="button"
                data-testid={`quiz-unlock-btn-${slot.slotId}`}
                onClick={() =>
                  void handleOpenQuizForSlot(
                    'UNLOCK',
                    'TKD_KNOWLEDGE',
                    slot.slotId,
                    quota.nextUnlockEntitlementIndex!
                  )
                }
                className="min-h-[44px] shrink-0 rounded-xl border border-cyan-400/60 bg-cyan-500/20 px-3 text-xs font-extrabold text-cyan-200"
              >
                Mở khóa +1 (Quiz 3/3)
              </button>
            ) : (
              <span className="shrink-0 rounded-xl border border-emerald-500/40 bg-emerald-950/70 px-2.5 py-2 text-[11px] font-extrabold text-emerald-300">
                Đạt trần hôm nay
              </span>
            )
          ) : (
            <span className="shrink-0 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-[11px] font-semibold text-slate-400">
              Miễn trừ an toàn
            </span>
          )}
        </div>

        {/* 3+2 Entitlement Quota Bar + Swap CTA */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-1.5">
          {slot.slotType === 'STD_PHYSICAL' ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold text-slate-400">3+2 lượt:</span>
              <QuotaIndicator entitlements={slot.entitlements} />
            </div>
          ) : (
            <span className="text-[10px] font-semibold text-slate-400">
              {completed ? 'Đã hoàn thành lượt thưởng hôm nay' : '1 lượt thưởng/ngày'}
            </span>
          )}

          {canSwap && (
            <button
              type="button"
              data-testid={`swap-slot-btn-${slot.slotId}`}
              onClick={() => void adventureSwapDailySlot(slot.slotId)}
              className="min-h-[36px] rounded-lg border border-slate-600 bg-slate-800/90 px-2.5 text-[11px] font-bold text-slate-200 hover:border-amber-400"
            >
              Đổi nhiệm vụ (1/ngày)
            </button>
          )}
        </div>

        {!slot.eligible && slot.ineligibleReason && (
          <div className="rounded-lg bg-slate-900/80 px-2.5 py-1.5 text-[11px] text-slate-300">
            {slot.ineligibleReason}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-w-0 space-y-2.5 pb-24" data-testid="missions-screen">
      <div className="rpg-topbar flex items-center justify-between px-3 py-1.5">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-amber-100">
          NHIỆM VỤ VÕ ĐẠO 
        </h2>
        {assignment && (
          <span className="text-[11px] font-bold text-amber-300">{assignment.businessDate}</span>
        )}
      </div>

      {assignment && slots.length < 8 && (
        <p role="status" className="min-w-0 break-words rounded-xl bg-slate-900 p-3 text-xs text-amber-200">
          Chưa đủ nội dung cho hôm nay. Bạn có thể tập các bài đang hiển thị.
        </p>
      )}

      {/* Active Attempt Resume Banner */}
      {adventureActiveAttempt && (
        <div className="rounded-2xl border border-cyan-500/50 bg-cyan-950/60 p-3 text-xs">
          <div className="font-extrabold text-cyan-200">
            Đang có lượt tập chưa hoàn tất ({adventureActiveAttempt.attempt.slotId})
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                navigate('U07_CAMERA', { slotId: adventureActiveAttempt.attempt.slotId })
              }
              className="min-h-[40px] flex-1 rounded-xl bg-cyan-500 px-3 font-extrabold text-slate-950"
            >
              Tiếp tục lượt tập
            </button>
          </div>
        </div>
      )}

      {/* Multi-device Lease Conflict Banner */}
      {adventureLeaseConflict && (
        <div
          role="alert"
          data-testid="lease-conflict-alert"
          className="rounded-2xl border border-rose-500/50 bg-rose-950/80 p-3 text-xs text-rose-200 space-y-1.5"
        >
          <div className="font-extrabold">Xung đột thiết bị (409)</div>
          <p>
            Lượt tập đang chạy trên thiết bị khác ({adventureLeaseConflict.activeDeviceId || 'ẩn danh'}).
          </p>
          <button
            type="button"
            onClick={adventureClearLeaseConflict}
            className="min-h-[36px] rounded-lg border border-rose-400/50 px-3 text-[11px] font-bold"
          >
            Đóng thông báo
          </button>
        </div>
      )}

      {/* 2/5, 3/5, 5/5 Standard Milestone Progress */}
      <div className="rpg-hud-bar min-w-0 p-2.5">
        <div className="flex items-center justify-between text-xs font-extrabold">
          <span className="text-slate-100">Mốc Nhiệm vụ Chuẩn (2/5 · 3/5 · 5/5)</span>
          <span className="text-amber-300" data-testid="standard-completed-count">
            {standardCompleted}/5
          </span>
        </div>
        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all"
            style={{ width: `${Math.min(100, (standardCompleted / 5) * 100)}%` }}
          />
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
          {([2, 3, 5] as const).map((ms) => {
            const reached = standardCompleted >= ms;
            const claimed = claimedMilestones.includes(ms);
            const cardStateClass = claimed
              ? 'rpg-chest-card--claimed'
              : reached
                ? 'rpg-chest-card--ready'
                : 'rpg-chest-card--locked';
            return (
              <div
                key={ms}
                data-testid={`milestone-chest-${ms}`}
                className={`rpg-chest-card flex flex-col items-center justify-between p-2 ${cardStateClass}`}
              >
                <span className="text-xs font-extrabold text-amber-200">Mốc {ms}/5</span>
                <span
                  className={`mt-1 inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    claimed
                      ? 'rpg-chest-badge--claimed'
                      : reached
                        ? 'rpg-chest-badge--ready'
                        : 'text-slate-400'
                  }`}
                >
                  {claimed ? 'Đã nhận' : reached ? 'Đạt mốc' : 'Chưa đạt'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Practice Quiz (0G / 0EXP) & Coach Attendance Shortcut */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          data-testid="practice-quiz-btn"
          onClick={() => void handleOpenQuizForSlot('PRACTICE', 'TKD_KNOWLEDGE')}
          className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-800/90 px-3 text-xs font-bold text-slate-200"
        >
          Ôn tập Quiz tự do (0 G · 0 XP)
        </button>
        {isCoach && (
          <button
            type="button"
            data-testid="coach-attendance-nav-btn"
            onClick={() => navigate('_COACH_ATTENDANCE')}
            className="min-h-[44px] w-full rounded-xl border border-emerald-500/50 bg-emerald-950/60 px-3 text-xs font-extrabold text-emerald-200"
          >
            HLV: Xác nhận điểm danh
          </button>
        )}
      </div>

      {adventureMissionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/60 p-2.5 text-xs text-rose-200"
        >
          {adventureMissionError}
        </div>
      )}

      {adventureMissionLoading && !assignment && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-center text-xs text-slate-300">
          Đang tải nhiệm vụ ngày từ máy chủ...
        </div>
      )}

      {/* 5 Standard Missions */}
      {standardSlots.length > 0 && (
        <section className="space-y-2" aria-label="5 nhiệm vụ chuẩn">
          <div className="flex items-center justify-between px-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
            <span>Nhiệm vụ chuẩn ({standardSlots.length})</span>
            <span className="text-slate-400">
              {assignment?.swapUsed ? 'Đã dùng đổi 1/1' : 'Còn 1 lượt đổi'}
            </span>
          </div>
          <div className="space-y-2">{standardSlots.map(renderSlotCard)}</div>
        </section>
      )}

      {/* 2 Optional Advanced Missions */}
      {advancedSlots.length > 0 && (
        <section className="space-y-2" aria-label="Nhiệm vụ nâng cao">
          <div className="px-1 text-[11px] font-extrabold uppercase tracking-wider text-rose-300">
            Thử thách nâng cao (Tùy chọn · Không tính mốc 2/3/5)
          </div>
          <div className="space-y-2">{advancedSlots.map(renderSlotCard)}</div>
        </section>
      )}

      {/* Separate Daily Attendance Card */}
      {attendanceSlot && (
        <section className="space-y-2" aria-label="Điểm danh võ đường">
          <div className="px-1 text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
            Điểm danh lớp học (Riêng biệt)
          </div>
          <div
            data-testid="attendance-card"
            className="rpg-hud-bar flex min-w-0 items-center justify-between gap-2 p-3"
          >
            <div className="min-w-0 flex-1">
              <div className="text-sm font-extrabold text-white">
                {getSlotDisplayTitle(attendanceSlot)}
              </div>
              <div className="text-[11px] text-slate-300">
                Do Huấn luyện viên xác nhận trực tiếp theo buổi tập.
              </div>
            </div>
            <span
              className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold ${
                attendanceSlot.firstCompletedAt
                  ? 'border-emerald-500/40 bg-emerald-950/70 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              {attendanceSlot.firstCompletedAt ? 'Đã điểm danh' : 'Chờ HLV xác nhận'}
            </span>
          </div>
        </section>
      )}
    </div>
  );
}

export function MissionDetailScreen() {
  const {
    screenParams,
    adventureDailyMissions,
    adventureMissionLoading,
    adventureStartMissionAttempt,
    navigate,
  } = useGameStore();
  const slotId = String(screenParams.slotId ?? '');
  const slot = adventureDailyMissions?.assignment.slots.find((s) => s.slotId === slotId);

  const [selectedDifficulty, setSelectedDifficulty] = useState<MissionDifficulty>(
    slot?.playableDifficulty ?? 'EASY'
  );

  useEffect(() => {
    if (slot) {
      setSelectedDifficulty(slot.playableDifficulty);
    }
  }, [slot]);

  if (!slot) {
    return (
      <div className="space-y-3">
        <SubScreenHeader title="Chi tiết nhiệm vụ" fallback="U05_MISSIONS" />
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-xs text-slate-300">
          Không tìm thấy nhiệm vụ. Vui lòng quay lại danh sách.
        </div>
      </div>
    );
  }

  const nextAvailable = getNextAvailableEntitlement(slot);
  const quota = adventureDailyMissions?.quotasBySlot[slot.slotId];
  const maxDiffIdx = DIFFICULTY_ORDER.indexOf(slot.unlockedDifficultyMax);

  const handleStart = async () => {
    if (!nextAvailable) return;
    const res = await adventureStartMissionAttempt(
      slot.slotId,
      nextAvailable.entitlementIndex as EntitlementIndex,
      selectedDifficulty
    );
    if (res) {
      navigate('U07_CAMERA', { slotId: slot.slotId });
    }
  };

  return (
    <div className="min-w-0 space-y-3.5" data-testid="mission-detail-screen">
      <SubScreenHeader title="Chi tiết nhiệm vụ" fallback="U05_MISSIONS" />

      <div className="rounded-2xl border border-slate-700 bg-slate-800/70 p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-amber-300">{getSlotDisplayTitle(slot)}</h3>
          <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
            {slot.slotType}
          </span>
        </div>
        {slot.body && (
          <p className="text-xs leading-relaxed text-slate-200">{slot.body}</p>
        )}
        {slot.difficultyProfiles?.[selectedDifficulty] && (
          <div className="flex flex-wrap gap-3 pt-1 text-xs font-bold text-emerald-300">
            {slot.difficultyProfiles[selectedDifficulty].targetCount != null && (
              <span>Mục tiêu: {slot.difficultyProfiles[selectedDifficulty].targetCount} lần</span>
            )}
            {slot.difficultyProfiles[selectedDifficulty].timeLimitSec != null && (
              <span>Thời gian: {slot.difficultyProfiles[selectedDifficulty].timeLimitSec} giây</span>
            )}
          </div>
        )}
        {quota && (
          <p className="text-xs text-slate-300">
            Đã hoàn thành có thưởng hôm nay: {quota.completedRewardedCount}/
            {quota.maxRewardedCompletions} · Thời lượng đã dùng: {quota.dailyDurationUsedSec}s /{' '}
            {quota.dailyDurationCapSec}s
          </p>
        )}
      </div>

      {/* Difficulty Selector clamped to unlockedDifficultyMax */}
      <div className="rounded-2xl border border-slate-700 bg-slate-900/80 p-3 space-y-2">
        <div className="text-xs font-extrabold text-slate-200">
          Chọn độ khó (Mở khóa tối đa: {DIFFICULTY_LABEL[slot.unlockedDifficultyMax]})
        </div>
        <div className="grid grid-cols-3 gap-2">
          {DIFFICULTY_ORDER.map((diff, idx) => {
            const unlocked = idx <= maxDiffIdx;
            const active = selectedDifficulty === diff;
            return (
              <button
                key={diff}
                type="button"
                disabled={!unlocked}
                onClick={() => setSelectedDifficulty(diff)}
                className={`min-h-[44px] rounded-xl border px-2 text-xs font-bold ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : unlocked
                      ? 'border-slate-700 bg-slate-800 text-slate-200'
                      : 'border-slate-800 bg-slate-950 text-slate-500 opacity-60'
                }`}
              >
                {DIFFICULTY_LABEL[diff]} {!unlocked && '🔒'}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-700 bg-slate-900/80 p-3.5 text-xs text-slate-200 space-y-1.5">
        <div className="font-extrabold uppercase tracking-wider text-emerald-300">
          Hướng dẫn tập an toàn
        </div>
        <p>• Đứng ở nơi thoáng đãng, cách vật cản ít nhất 1,5m.</p>
        <p>• Dùng camera trước chính diện; hệ thống chỉ chấm điểm thời gian thực, không lưu video.</p>
        <p>• Mất tín hiệu camera có thể thử lại mà không mất lượt thưởng.</p>
      </div>

      <button
        type="button"
        disabled={!nextAvailable || !slot.eligible || adventureMissionLoading}
        data-testid="start-motion-attempt-btn"
        onClick={() => void handleStart()}
        className="min-h-[48px] w-full rounded-xl bg-emerald-500 font-extrabold text-slate-950 disabled:opacity-50"
      >
        {adventureMissionLoading
          ? 'Đang khởi tạo lượt tập...'
          : nextAvailable
            ? `Bắt đầu lượt #${nextAvailable.entitlementIndex + 1}`
            : 'Đã hết lượt thưởng khả dụng'}
      </button>
    </div>
  );
}

export function CameraScreen() {
  const {
    screen,
    adventureActiveAttempt,
    adventureDailyMissions,
    adventureLastMissionResult,
    adventureHeartbeatMissionAttempt,
    adventureFinishMissionAttempt,
    adventureRetryMissionAttempt,
    adventureCancelMissionAttempt,
    adventureStartQuizSession,
    navigate,
  } = useGameStore();

  if (screen === 'U09_MOVE_RESULT' && adventureLastMissionResult) {
    const { result } = adventureLastMissionResult;
    const reward = result.rewards;
    return (
      <div className="min-w-0 space-y-3" data-testid="move-result-screen">
        <SubScreenHeader title="Kết quả tập luyện" fallback="U05_MISSIONS" />
        <div
          className={`rounded-2xl border p-4 text-center space-y-2 ${
            result.passed
              ? 'border-emerald-500/50 bg-emerald-950/40'
              : 'border-amber-500/50 bg-amber-950/40'
          }`}
        >
          <h2 className="text-lg font-extrabold">
            {result.passed ? 'Hoàn thành xuất sắc!' : 'Chưa đạt yêu cầu'}
          </h2>
          <p className="text-xs text-slate-200">
            Hợp lệ: <strong>{result.validCount}</strong> · Lỗi: <strong>{result.missCount}</strong>{' '}
            · Combo tối đa: <strong>{result.maxCombo}</strong> · Chất lượng:{' '}
            <strong>{Math.round(result.qualityFactor * 100)}%</strong>
          </p>
          <div className="text-[11px] text-slate-300">
            Mã xác thực máy chủ: {result.verificationReason}
          </div>
          {result.passed && (
            <div className="rounded-xl bg-slate-900/70 p-2.5 text-xs font-bold text-amber-300">
              +{reward.coins} G · +{reward.exp} XP · Phong độ +{reward.formDelta}
            </div>
          )}
          {result.milestonesTriggered.length > 0 && (
            <div className="text-xs font-extrabold text-emerald-300">
              Đạt mốc ngày: {result.milestonesTriggered.map((m) => `${m}/5`).join(', ')}!
            </div>
          )}
          {result.nextUnlockedDifficulty && (
            <div className="text-xs font-bold text-cyan-300">
              Đã mở khóa độ khó mới: {DIFFICULTY_LABEL[result.nextUnlockedDifficulty]}!
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => navigate('U05_MISSIONS')}
          className="min-h-[48px] w-full rounded-xl bg-amber-500 font-extrabold text-slate-950"
        >
          Về Nhiệm vụ ngày
        </button>
      </div>
    );
  }

  if (!adventureActiveAttempt) {
    return (
      <div className="space-y-3">
        <SubScreenHeader title="Camera AI" fallback="U05_MISSIONS" />
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-xs text-slate-300">
          Chưa có phiên tập nào đang hoạt động.
        </div>
      </div>
    );
  }

  const { attempt, challengeConfig } = adventureActiveAttempt;
  const flags = adventureDailyMissions?.flags ?? {
    aiCameraEnabled: false,
    pilotConservativeCapsEnabled: true,
    experimentalParams: {},
  };

  const Launcher = import.meta.env.DEV && import.meta.env.MODE === 'test'
    ? MockMotionRunnerLauncher
    : MotionSessionLauncher;
  const { attemptId, lease } = attempt;
  const fallbackQuiz = async () => {
    try {
      await adventureCancelMissionAttempt(attemptId, {
        leaseToken: lease.leaseToken,
        deviceId: lease.deviceId,
        clientElapsedMs: attempt.accountedElapsedMs,
        reason: 'USER_EXIT',
      });
    } catch {
      navigate('U05_MISSIONS');
      return;
    }
    const session = await adventureStartQuizSession({
      purpose: 'PRACTICE', group: 'TKD_KNOWLEDGE', mode: 'COUNT',
    });
    navigate(session ? 'U10_QUIZ' : 'U05_MISSIONS');
  };

  return (
    <div className="min-w-0 space-y-3" data-testid="camera-screen">
      <Launcher
        key={attemptId}
        attempt={attempt}
        challengeConfig={challengeConfig}
        flags={flags}
        onHeartbeat={(payload) => adventureHeartbeatMissionAttempt(attemptId, payload)}
        onComplete={async (payload) => {
          const res = await adventureFinishMissionAttempt(attemptId, payload);
          if (!res) throw new Error(useGameStore.getState().adventureMissionError ?? 'Hãy gửi lại kết quả.');
          if (useGameStore.getState().screen === 'U07_CAMERA') navigate('U09_MOVE_RESULT');
        }}
        onRetry={(payload) => adventureRetryMissionAttempt(attemptId, payload)}
        onCancel={async (payload) => {
          try {
            await adventureCancelMissionAttempt(attemptId, payload);
          } finally {
            navigate('U05_MISSIONS');
          }
        }}
        onFallbackQuiz={() => void fallbackQuiz()}
      />
    </div>
  );
}

export function QuizScreen() {
  const {
    screenParams,
    adventureQuizSession,
    adventureMissionLoading,
    adventureStartQuizSession,
    adventureSubmitQuizSession,
    navigate,
  } = useGameStore();

  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, QuizAnswerSubmission>>({});
  const [submitWarning, setSubmitWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!adventureQuizSession) {
      const purpose = (screenParams.purpose as QuizPurpose) ?? 'PRACTICE';
      const group =
        (screenParams.group as 'TKD_KNOWLEDGE' | 'CENTER_KNOWLEDGE') ?? 'TKD_KNOWLEDGE';
      void adventureStartQuizSession({
        purpose,
        mode: 'COUNT',
        group,
        targetSlotId: screenParams.targetSlotId as string | undefined,
        targetEntitlementIndex: screenParams.targetEntitlementIndex as 3 | 4 | undefined,
      });
    }
  }, [adventureQuizSession, screenParams, adventureStartQuizSession]);

  const questions = adventureQuizSession?.questions ?? [];
  const total = questions.length;
  const safeIdx = Math.min(currentIdx, Math.max(0, total - 1));
  const activeQ = questions[safeIdx];
  const answeredCount = questions.filter((q) => {
    const a = answers[q.questionId];
    if (!a) return false;
    if (q.questionType === 'MATCHING') {
      return (a.matchingSelections?.length ?? 0) >= (q.matchingPairs?.length ?? 1);
    }
    return Boolean(a.selectedOptionId);
  }).length;

  const progressPct = total > 0 ? Math.round(((safeIdx + 1) / total) * 100) : 0;

  const handleSelectOption = (questionId: string, optionId: string) => {
    gameAudio.playCue('UI_TAP');
    setSubmitWarning(null);
    setAnswers((prev) => ({
      ...prev,
      [questionId]: { questionId, selectedOptionId: optionId },
    }));
  };

  const handleSelectMatching = (questionId: string, leftId: string, rightId: string) => {
    gameAudio.playCue('UI_TAP');
    setSubmitWarning(null);
    setAnswers((prev) => {
      const existing = prev[questionId]?.matchingSelections ?? [];
      const filtered = existing.filter((m) => m.leftId !== leftId);
      return {
        ...prev,
        [questionId]: {
          questionId,
          matchingSelections: [...filtered, { leftId, rightId }],
        },
      };
    });
  };

  const handleSubmit = async () => {
    if (!adventureQuizSession) return;
    if (answeredCount < total) {
      setSubmitWarning(`Em còn ${total - answeredCount} câu chưa hoàn thành.`);
      return;
    }
    const res = await adventureSubmitQuizSession(adventureQuizSession.quizSessionId, {
      answers: Object.values(answers),
      clientElapsedMs: 15000,
      idempotencyKey: createIdempotencyKey(`quiz:${adventureQuizSession.quizSessionId}`),
    });
    if (res) {
      navigate('U11_QUIZ_RESULT');
    }
  };

  return (
    <div className="min-w-0 space-y-3" data-testid="quiz-screen">
      <SubScreenHeader
        title={
          adventureQuizSession?.purpose === 'UNLOCK'
            ? 'Quiz Mở Khóa (Cần 3/3)'
            : adventureQuizSession?.purpose === 'PRACTICE'
              ? 'Ôn Tập Quiz (0 G)'
              : 'Nhiệm Vụ Kiến Thức'
        }
        fallback="U05_MISSIONS"
        rightSlot={
          <span className="text-xs font-extrabold text-amber-300">
            {answeredCount}/{total}
          </span>
        }
      />

      {/* Progress Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
          <span>
            Câu {total > 0 ? safeIdx + 1 : 0}/{total}
          </span>
          <span>{progressPct}%</span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
          <div
            className="h-full bg-gradient-to-r from-cyan-400 to-amber-400 transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {!activeQ ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-center text-xs text-slate-300">
          Đang tải câu hỏi từ máy chủ...
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-700 bg-slate-800/70 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-cyan-300">
            <span>
              Câu {safeIdx + 1} · {activeQ.questionType}
            </span>
            <span className="text-slate-400">{adventureQuizSession?.group}</span>
          </div>
          <p className="text-sm font-bold text-white leading-snug">{activeQ.prompt}</p>

          {activeQ.questionType === 'MATCHING' && activeQ.matchingPairs ? (
            <div className="space-y-2">
              {activeQ.matchingPairs.map((pair) => {
                const chosen = answers[activeQ.questionId]?.matchingSelections?.find(
                  (m) => m.leftId === pair.leftId
                )?.rightId;
                return (
                  <div
                    key={pair.leftId}
                    className="rounded-xl border border-slate-700 bg-slate-900/70 p-2.5 space-y-1.5"
                  >
                    <div className="text-xs font-bold text-amber-200">{pair.leftLabel}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeQ.matchingPairs!.map((opt) => (
                        <button
                          key={opt.rightId}
                          type="button"
                          onClick={() =>
                            handleSelectMatching(activeQ.questionId, pair.leftId, opt.rightId)
                          }
                          className={`min-h-[36px] rounded-lg border px-2.5 text-[11px] font-semibold ${
                            chosen === opt.rightId
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-slate-700 bg-slate-950 text-slate-300'
                          }`}
                        >
                          {opt.rightLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className="space-y-2"
              role="radiogroup"
              aria-label={`Câu ${safeIdx + 1}`}
            >
              {activeQ.options.map((opt) => {
                const selected = answers[activeQ.questionId]?.selectedOptionId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => handleSelectOption(activeQ.questionId, opt.id)}
                    className={`min-h-[44px] w-full rounded-xl border px-3 py-2 text-left text-xs ${
                      selected
                        ? 'border-amber-400 bg-amber-500/20 font-bold text-amber-200'
                        : 'border-slate-700 bg-slate-900/70 text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Step navigation */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={safeIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-200 disabled:opacity-40"
            >
              ← Câu trước
            </button>
            {safeIdx < total - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => Math.min(total - 1, i + 1))}
                className="min-h-[40px] rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 text-xs font-bold text-amber-200"
              >
                Câu tiếp →
              </button>
            ) : null}
          </div>
        </div>
      )}

      {submitWarning && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/50 bg-rose-950/80 p-3 text-center text-xs font-semibold text-rose-200"
        >
          {submitWarning}
        </div>
      )}

      <button
        type="button"
        disabled={adventureMissionLoading || total === 0}
        onClick={() => void handleSubmit()}
        data-testid="quiz-submit-btn"
        className="min-h-[48px] w-full rounded-xl bg-emerald-500 font-extrabold text-slate-950 disabled:opacity-50"
      >
        {adventureMissionLoading ? 'Đang chấm điểm...' : `Nộp bài (${answeredCount}/${total})`}
      </button>
    </div>
  );
}

export function QuizResultScreen() {
  const { adventureQuizResult, navigate } = useGameStore();

  const session = adventureQuizResult?.session;
  const feedback = adventureQuizResult?.feedback ?? [];
  const passed = session?.status === 'PASSED';
  const isUnlock = session?.purpose === 'UNLOCK';
  const unlocked = Boolean(adventureQuizResult?.unlockedEntitlement);

  const maxCombo = useMemo(() => {
    let best = 0;
    let streak = 0;
    for (const item of feedback) {
      if (item.correct) {
        streak++;
        if (streak > best) best = streak;
      } else {
        streak = 0;
      }
    }
    return best;
  }, [feedback]);

  return (
    <div className="min-w-0 space-y-3" data-testid="quiz-result-screen">
      <div
        className={`rounded-2xl border p-4 text-center space-y-1.5 ${
          passed
            ? 'border-emerald-500/50 bg-emerald-950/40'
            : 'border-amber-500/50 bg-amber-950/40'
        }`}
      >
        <h2 className="text-lg font-extrabold">
          {unlocked
            ? 'Mở khóa thành công (3/3)!'
            : passed
              ? 'Hoàn thành Quiz!'
              : 'Chưa đạt mốc'}
        </h2>
        <p className="text-xs text-slate-200">
          Điểm số: <strong>{session?.score ?? 0}/{session?.totalQuestions ?? 0}</strong> · Combo
          tối đa: <strong data-testid="quiz-combo-count">{maxCombo}x</strong>
        </p>
        {unlocked && adventureQuizResult?.unlockedEntitlement && (
          <div
            data-testid="quiz-unlock-celebration"
            className="rounded-xl border border-cyan-400/50 bg-cyan-950/60 p-2 text-xs font-bold text-cyan-200"
          >
            Đã mở khóa lượt thưởng #{adventureQuizResult.unlockedEntitlement.entitlementIndex + 1} cho
            nhiệm vụ {adventureQuizResult.unlockedEntitlement.slotId}!
          </div>
        )}
        {isUnlock && !unlocked && (
          <div className="text-[11px] text-amber-200">
            Cần đúng 3/3 câu để mở khóa lượt thưởng thêm.
          </div>
        )}
        {adventureQuizResult?.rewardClaim && (
          <div className="text-xs font-extrabold text-amber-300">
            +{adventureQuizResult.rewardClaim.coinsDelta} G · +{adventureQuizResult.rewardClaim.expDelta} XP
          </div>
        )}
      </div>

      {/* Wrong/Right Explanations */}
      <div className="space-y-2">
        {feedback.map((item, idx) => (
          <div
            key={item.questionId}
            className="rounded-xl border border-slate-800 bg-slate-800/60 p-3 text-xs space-y-1"
          >
            <div className={item.correct ? 'font-bold text-emerald-300' : 'font-bold text-rose-300'}>
              {item.correct ? `✓ Câu ${idx + 1}: Chính xác` : `✗ Câu ${idx + 1}: Chưa đúng`}
            </div>
            <div className="text-slate-300">{item.explanation}</div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => navigate('U05_MISSIONS')}
        className="min-h-[48px] w-full rounded-xl bg-amber-500 font-extrabold text-slate-950"
      >
        Về Nhiệm vụ ngày
      </button>
    </div>
  );
}
