import { useMemo, useState } from 'react';
import { GAME_CATALOG } from '../catalog';
import { AiCameraModule } from '../camera/AiCameraModule';
import { SubScreenHeader } from '../components/SubScreenHeader';
import { useGameStore } from '../state/useGameStore';
import type { MissionGroup } from '../contracts/game.types';
import { IconBolt, IconCheck, IconScroll, IconSpark } from '../ui/GameIcons';

export function MissionsListScreen() {
  const { missions, dailyPoints, claimedMilestones, completeJourneyDemo, navigate } = useGameStore();

  const renderGroupIcon = (group: MissionGroup, done: boolean) => {
    if (done) return <IconCheck size={18} />;
    if (group === 'MOVE_L' || group === 'MOVE_M') return <IconBolt size={18} />;
    if (group === 'MOVE_H') return <IconSpark size={18} />;
    return <IconScroll size={18} />;
  };

  return (
    <div className="space-y-2 pb-24" data-testid="missions-screen">
      <div className="rpg-topbar flex items-center justify-center px-3 py-1.5">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-amber-100">NHIỆM VỤ VÕ ĐẠO</h2>
      </div>

      {/* Daily Progress + Treasure Chest Milestones */}
      <div className="rpg-hud-bar p-2.5">
        <div className="flex items-center justify-between text-xs font-extrabold">
          <span className="text-slate-100">Hoạt động hôm nay</span>
          <span className="text-amber-300">{dailyPoints}/100</span>
        </div>

        <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
          <div className="h-full bg-gradient-to-r from-amber-500 to-emerald-400" style={{ width: `${Math.min(100, dailyPoints)}%` }} />
        </div>

        <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
          {GAME_CATALOG.missions.milestones.map((m) => {
            const reached = dailyPoints >= m.points;
            const claimed = claimedMilestones.includes(m.points);
            const canClaim = reached && !claimed;
            const chestImg = m.points >= 100 ? '/items/CHEST_SILVER.png' : '/items/CHEST_BRONZE.png';
            const cardStateClass = canClaim
              ? 'rpg-chest-card--ready'
              : claimed
                ? 'rpg-chest-card--claimed'
                : 'rpg-chest-card--locked';
            const rewardLabel = `+${m.rewardG}G${
              m.item === 'ST_POTION_SMALL'
                ? ' +10ST'
                : m.item === 'CARD_FRAGMENT'
                  ? ` +${m.qty ?? 2} mảnh`
                  : ''
            }`;
            const ariaLabel = claimed
              ? `Mốc ${m.points}đ đã tự động nhận`
              : `Mốc ${m.points}đ chưa mở khóa`;

            return (
              <div
                key={m.points}
                data-testid={`milestone-chest-${m.points}`}
                aria-label={ariaLabel}
                className={`rpg-chest-card flex flex-col items-center justify-between p-1.5 ${cardStateClass}`}
              >
                <img
                  src={chestImg}
                  alt=""
                  className={`h-10 w-10 object-contain ${claimed ? 'opacity-55' : ''}`}
                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                />
                <span className={`mt-0.5 text-[10px] font-extrabold ${claimed ? 'text-emerald-300' : 'text-amber-200'}`}>
                  {m.points}đ
                </span>
                <span className="text-[9px] font-semibold text-slate-300 leading-tight">
                  {rewardLabel}
                </span>
                <span
                  className={`mt-1 inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[9px] font-extrabold ${
                    canClaim
                      ? 'rpg-chest-badge--ready'
                      : claimed
                        ? 'rpg-chest-badge--claimed'
                        : 'text-slate-400'
                  }`}
                >
                  {claimed ? 'Đã tự nhận' : 'Chưa đạt'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={() => completeJourneyDemo('J03')}
        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-200"
      >
        Tập thử Quiz mẫu (0 G · J03)
      </button>

      {/* Mission List */}
      <div className="space-y-1.5">
        {missions.map((m) => {
          const cfg = GAME_CATALOG.missions.groups.find((g) => g.group === m.group)!;
          const done = m.status === 'PASS';
          return (
            <div key={m.group} className="rpg-hud-bar flex items-center justify-between gap-2 p-2">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                    done
                      ? 'border-emerald-400/50 bg-emerald-950/60 text-emerald-300'
                      : 'border-amber-500/40 bg-slate-900 text-amber-300'
                  }`}
                >
                  {renderGroupIcon(m.group, done)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-extrabold text-white">{cfg.name}</div>
                  <div className="text-[11px] font-semibold text-slate-300">
                    +{cfg.points}đ · +{cfg.rewardG}G · +{cfg.rewardXp}XP
                  </div>
                </div>
              </div>

              {done ? (
                <span className="rounded-xl border border-emerald-500/40 bg-emerald-950/70 px-3 py-2 text-xs font-extrabold text-emerald-300">
                  Đã xong
                </span>
              ) : (
                <button
                  type="button"
                  aria-label={`Thực hiện ${cfg.name}`}
                  onClick={() =>
                    navigate(m.group.startsWith('QUIZ_') ? 'U10_QUIZ' : 'U06_MISSION_DETAIL', { group: m.group })
                  }
                  className="rpg-btn-primary min-h-[44px] shrink-0 px-3.5 text-xs"
                >
                  Thực hiện
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MissionDetailScreen() {
  const { screenParams, navigate, replaceMissionWithQuiz } = useGameStore();
  const group = (screenParams.group as MissionGroup) ?? 'MOVE_L';
  const tpl = GAME_CATALOG.missions.movementTemplates.find((t) => t.group === group) ?? GAME_CATALOG.missions.movementTemplates[0];
  return (
    <div className="space-y-4">
      <SubScreenHeader title="Chi tiết nhiệm vụ" fallback="U05_MISSIONS" />
      <div className="rounded-2xl border border-slate-700 bg-slate-800/70 p-4">
        <h3 className="text-lg font-extrabold text-amber-300">{tpl.name}</h3>
        <p className="mt-1 text-xs text-slate-300">Mục tiêu: {tpl.targetReps} lần hợp lệ trong {tpl.durationSec} giây.</p>
      </div>
      <div className="rounded-2xl border border-slate-700 bg-slate-900/80 p-3.5 text-xs text-slate-200 space-y-1.5">
        <div className="font-extrabold uppercase tracking-wider text-emerald-300">Hướng dẫn tập an toàn</div>
        <p>• Đứng ở nơi thoáng đãng, cách vật cản ít nhất 1,5m.</p>
        <p>• Khởi động nhẹ cổ tay, cổ chân và khớp gối trước khi thực hiện.</p>
        <p>• Nếu không tiện bật Camera AI, em có thể đổi sang Quiz kiến thức với phần thưởng tương đương.</p>
      </div>
      <button type="button" onClick={() => navigate('U07_CAMERA', { group })} className="min-h-[48px] w-full rounded-xl bg-emerald-500 font-bold text-slate-950">
        Mở Camera AI
      </button>
      <button
        type="button"
        onClick={() => {
          replaceMissionWithQuiz(group);
          navigate('U10_QUIZ', { group });
        }}
        className="min-h-[44px] w-full rounded-xl border border-slate-600 bg-slate-800 text-xs font-bold"
      >
        Đổi sang Quiz thay thế (Không giảm thưởng)
      </button>
    </div>
  );
}

export function CameraScreen() {
  const { screenParams, completeMissionPass, navigate } = useGameStore();
  const group = (screenParams.group as MissionGroup) ?? 'MOVE_L';
  const tpl = GAME_CATALOG.missions.movementTemplates.find((t) => t.group === group) ?? GAME_CATALOG.missions.movementTemplates[0];
  return (
    <div className="space-y-3">
      <SubScreenHeader title={tpl.name} fallback="U06_MISSION_DETAIL" />
      <AiCameraModule
        targetReps={tpl.targetReps}
        durationSec={tpl.durationSec}
        onComplete={(reps, outcome) => {
          if (outcome === 'PASS') completeMissionPass(group);
          navigate(outcome === 'INCONCLUSIVE' ? 'U08_CAMERA_ERROR' : 'U09_MOVE_RESULT', { reps, outcome, group });
        }}
        onFallbackQuiz={() => navigate('U10_QUIZ', { group })}
      />
    </div>
  );
}

export function QuizScreen() {
  const { screenParams, completeMissionPass, navigate } = useGameStore();
  const group = (screenParams.group as MissionGroup) ?? 'QUIZ_BASIC';
  const count = group === 'QUIZ_ADV' || group === 'MOVE_M' ? 4 : group === 'MOVE_H' ? 5 : 3;
  const required = count - 1;

  const questions = useMemo(() => {
    const pool = GAME_CATALOG.questions.questions;
    const seenTopics = new Set<string>();
    const diverse = [];
    for (const q of pool) {
      if (!seenTopics.has(q.topic)) {
        seenTopics.add(q.topic);
        diverse.push(q);
      }
      if (diverse.length >= count) break;
    }
    const picked = diverse.length >= count ? diverse : pool.slice(0, count);
    return picked.map((q) => {
      const opts = [q.correct, ...q.distractors].slice(0, 3);
      return { ...q, options: opts };
    });
  }, [count]);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitWarning, setSubmitWarning] = useState<string | null>(null);
  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;

  const submit = () => {
    if (answeredCount < questions.length) {
      const missing = questions.length - answeredCount;
      setSubmitWarning(`Em còn ${missing} câu chưa chọn đáp án. Hãy chọn đầy đủ trước khi nộp bài nhé!`);
      return;
    }
    setSubmitWarning(null);
    let correct = 0;
    const details = questions.map((q) => {
      const ok = answers[q.id] === q.correct;
      if (ok) correct++;
      return { id: q.id, prompt: q.prompt, chosen: answers[q.id] ?? '', correctAns: q.correct, ok, explanation: q.explanation };
    });
    const passed = correct >= required;
    if (passed) completeMissionPass(group);
    navigate('U11_QUIZ_RESULT', { passed, correct, required, details });
  };

  return (
    <div className="space-y-4" data-testid="quiz-screen">
      <SubScreenHeader
        title="Trả lời Quiz"
        fallback="U05_MISSIONS"
        rightSlot={<span className="text-xs font-bold text-amber-300">Đã chọn {answeredCount}/{count}</span>}
      />

      {questions.map((q, idx) => (
        <div key={q.id} className="rounded-2xl border border-slate-700 bg-slate-800/70 p-3">
          <div className="text-xs font-bold text-cyan-300">Câu {idx + 1} · {q.topic}</div>
          <p className="mt-1 text-sm font-semibold">{q.prompt}</p>
          <div className="mt-2 space-y-1.5" role="radiogroup" aria-label={`Câu ${idx + 1}`}>
            {q.options.map((opt) => {
              const selected = answers[q.id] === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setSubmitWarning(null);
                    setAnswers((prev) => ({ ...prev, [q.id]: opt }));
                  }}
                  className={`min-h-[44px] w-full rounded-xl border px-3 py-2 text-left text-xs ${
                    selected ? 'border-amber-400 bg-amber-500/20 font-bold text-amber-200' : 'border-slate-700 bg-slate-900/70'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {submitWarning && (
        <div role="alert" className="rounded-xl border border-rose-500/50 bg-rose-950/80 p-3 text-center text-xs font-semibold text-rose-200">
          {submitWarning}
        </div>
      )}

      <button type="button" onClick={submit} data-testid="quiz-submit-btn" className="min-h-[48px] w-full rounded-xl bg-emerald-500 font-bold text-slate-950">
        Nộp bài ({answeredCount}/{count})
      </button>
    </div>
  );
}

export function QuizResultScreen() {
  const { screenParams, navigate } = useGameStore();
  const passed = Boolean(screenParams.passed);
  const correct = Number(screenParams.correct ?? 0);
  const required = Number(screenParams.required ?? 2);
  const details = (screenParams.details as Array<{ id: string; prompt: string; correctAns: string; ok: boolean; explanation: string }>) ?? [];

  return (
    <div className="space-y-3" data-testid="quiz-result-screen">
      <div className={`rounded-2xl border p-4 text-center ${passed ? 'border-emerald-500/50 bg-emerald-950/40' : 'border-amber-500/50 bg-amber-950/40'}`}>
        <h2 className="text-lg font-extrabold">{passed ? 'Hoàn thành Quiz!' : 'Chưa đạt mốc'}</h2>
        <p className="text-xs text-slate-200">Đúng {correct} câu (Yêu cầu: {required}). Kiến thức không làm thay đổi radar thể chất.</p>
      </div>
      {details.map((d) => (
        <div key={d.id} className="rounded-xl border border-slate-800 bg-slate-800/60 p-3 text-xs">
          <div className={d.ok ? 'font-bold text-emerald-300' : 'font-bold text-rose-300'}>{d.ok ? '✓ Đúng' : '✗ Chưa đúng'}: {d.prompt}</div>
          <div className="mt-1 text-slate-300">{d.explanation}</div>
        </div>
      ))}
      <button type="button" onClick={() => navigate('U05_MISSIONS')} className="min-h-[48px] w-full rounded-xl bg-amber-500 font-bold text-slate-950">
        Về Nhiệm vụ ngày
      </button>
    </div>
  );
}
