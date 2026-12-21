import { useEffect } from 'react';
import { PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer } from 'recharts';
import { SubScreenHeader } from '../components/SubScreenHeader';
import { XP_SOURCES, resolveAccountProgression } from '../progression/account-level';
import { useGameStore } from '../state/useGameStore';
import type { StatAxis } from '../adventure/contracts/mission.contracts';

const STAT_AXIS_META: Record<
  StatAxis,
  { label: string; short: string; combatImpact: string }
> = {
  STR: { label: 'Sức mạnh', short: 'STR', combatImpact: 'Ghi nhận thể chất thật — dùng cho danh hiệu và thành tích' },
  END: { label: 'Sức bền', short: 'END', combatImpact: 'Ghi nhận sức bền thật — dùng cho danh hiệu và thành tích' },
  SPD: { label: 'Tốc độ', short: 'SPD', combatImpact: 'Ghi nhận tốc độ thật — dùng cho danh hiệu và thành tích' },
  REF: { label: 'Phản xạ', short: 'REF', combatImpact: 'Ghi nhận phản xạ thật — dùng cho danh hiệu và thành tích' },
  ACC: { label: 'Chính xác', short: 'ACC', combatImpact: 'Ghi nhận độ chính xác thật — dùng cho danh hiệu và thành tích' },
  INT: { label: 'Trí tuệ', short: 'INT', combatImpact: 'Ghi nhận kiến thức võ đạo — dùng cho danh hiệu và thành tích' },
};

const STAT_AXES: StatAxis[] = ['STR', 'END', 'SPD', 'REF', 'ACC', 'INT'];

export function CommanderScreen() {
  const {
    profile,
    adventureCharacterStats,
    adventureActiveForm,
    adventureRecentClaims,
    adventureFetchCharacterStats,
    navigate,
  } = useGameStore();

  useEffect(() => {
    void adventureFetchCharacterStats();
  }, [adventureFetchCharacterStats]);

  const prog = resolveAccountProgression(profile.accountXp);
  const axes = adventureCharacterStats?.axes ?? {
    STR: 0,
    END: 0,
    SPD: 0,
    REF: 0,
    ACC: 0,
    INT: 0,
  };
  const unifiedForm = adventureActiveForm?.unifiedForm ?? 50;
  const multipliers = adventureActiveForm?.effectiveCombatMultipliers;

  const data = STAT_AXES.map((axis) => ({
    axis: `${STAT_AXIS_META[axis].short}`,
    value: Math.max(0, Math.min(100, Math.round(axes[axis] ?? 0))),
  }));

  return (
    <div className="min-w-0 space-y-3 pb-24" data-testid="commander-screen">
      <div className="rounded-2xl border border-slate-700 bg-slate-800/70 p-3 space-y-2.5">
        <div className="flex items-center gap-3">
          <img
            src={`/character/${profile.visualId === 'P01' ? 'p01_commander_male' : 'p02_commander_female'}/character.png`}
            alt={profile.visualId}
            className="h-16 w-16 shrink-0 rounded-xl bg-slate-900 object-contain"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-base font-extrabold">Hồ sơ Võ sinh </h2>
              {prog.activeTitle && (
                <span className="rounded-full border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                  {prog.activeTitle}
                </span>
              )}
            </div>
            <p className="text-xs font-bold text-amber-200">
              {prog.isMaxLevel
                ? `Lv.${prog.level} · Đạt cấp tối đa (MAX)`
                : `Lv.${prog.level} · ${prog.xpInLevel}/${prog.xpForNextLevel} XP`}
            </p>
            <div className="rpg-xp-bar-track">
              <div className="rpg-xp-bar-fill" style={{ width: `${prog.progressPct}%` }} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-300">
              <span>Tổng tích lũy: {prog.totalXp} XP</span>
              {adventureCharacterStats && (
                <span className="text-emerald-300">
                  Điểm hôm nay: {adventureCharacterStats.dailyStatPointsUsed}/
                  {adventureCharacterStats.dailyStatPointsCap}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Single Unified Form Bar ([CHỐT]) */}
      <div
        data-testid="unified-form-card"
        className="rounded-2xl border border-cyan-500/40 bg-slate-900/85 p-3 space-y-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
          <span className="text-cyan-200">Phong độ hiện tại (Unified Form)</span>
          <span data-testid="unified-form-value" className="text-amber-300">
            {Math.round(unifiedForm)}/100
          </span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-slate-950">
          <div
            className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all"
            style={{ width: `${Math.max(0, Math.min(100, unifiedForm))}%` }}
          />
        </div>
        <p className="text-[11px] text-slate-300 leading-relaxed">
          Tập luyện đều đặn giúp giữ Phong độ cao (tối đa +50% sức mạnh thực chiến). Nghỉ 2 ngày
          liên tiếp không bị trừ; từ ngày thứ 3 mới giảm dần phần thưởng phong độ (sàn 50/100) và{' '}
          <strong className="text-white">không bao giờ trừ điểm chỉ số tích lũy</strong>.
        </p>
        {adventureActiveForm && adventureActiveForm.restFreezeDates.length > 0 && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-1 text-[11px] text-emerald-200">
            Đang có ngày nghỉ phép/chấn thương được HLV xác nhận ({adventureActiveForm.restFreezeDates.length}{' '}
            ngày).
          </div>
        )}
      </div>

      {/* 6-Axis Radar Chart (STR, END, SPD, REF, ACC, INT) */}
      <div
        data-testid="stat-radar-chart"
        className="h-56 w-full min-w-0 rounded-2xl border border-slate-800 bg-slate-900/80 p-2"
      >
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data}>
            <PolarGrid stroke="#334155" />
            <PolarAngleAxis dataKey="axis" tick={{ fill: '#cbd5e1', fontSize: 11 }} />
            <Radar dataKey="value" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.35} />
          </RadarChart>
        </ResponsiveContainer>
      </div>

      {/* Accumulated Stat Points & Gameplay Impact */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
        {STAT_AXES.map((axis) => {
          const meta = STAT_AXIS_META[axis];
          const val = Math.round((axes[axis] ?? 0) * 10) / 10;
          const mult = multipliers?.[axis];
          return (
            <div
              key={axis}
              data-testid={`stat-axis-${axis}`}
              className="rounded-xl border border-slate-800 bg-slate-800/60 p-2.5 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-white">
                  {meta.short} · {meta.label}
                </span>
                <span className="font-extrabold text-emerald-300">{val}/100</span>
              </div>
              <div className="text-[11px] text-slate-300">{meta.combatImpact}</div>
              {mult !== undefined && (
                <div className="text-[10px] font-semibold text-cyan-300">
                  Hệ số thực chiến: ×{mult.toFixed(2)}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Growth History (Recent RewardClaims) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-amber-300">
            Lịch sử tăng trưởng gần đây
          </h3>
          <button
            type="button"
            onClick={() => navigate('U13_ASSESSMENTS')}
            className="text-[11px] font-bold text-cyan-300"
          >
            Xem tất cả →
          </button>
        </div>
        {adventureRecentClaims.length === 0 ? (
          <div className="text-xs text-slate-400">
            Chưa có lịch sử nhận thưởng . Hoàn thành nhiệm vụ ngày để tích lũy chỉ số!
          </div>
        ) : (
          <div className="space-y-1.5">
            {adventureRecentClaims.slice(0, 5).map((claim) => {
              const deltas = Object.entries(claim.statDeltas ?? {})
                .filter(([, v]) => (v ?? 0) > 0)
                .map(([k, v]) => `${k} +${v}`)
                .join(', ');
              return (
                <div
                  key={claim.claimId}
                  className="flex flex-wrap items-center justify-between gap-1 rounded-xl border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100">{claim.source}</div>
                    <div className="text-slate-400">
                      +{claim.coinsDelta} G · +{claim.expDelta} XP{deltas ? ` · ${deltas}` : ''}
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {new Date(claim.createdAt).toLocaleDateString('vi-VN')}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* XP Sources */}
      <div className="rounded-2xl border border-slate-700/80 bg-slate-900/80 p-3 space-y-2">
        <h3 className="text-xs font-extrabold uppercase tracking-wide text-amber-300">
          Cách tăng Kinh nghiệm (XP)
        </h3>
        <div className="space-y-2">
          {XP_SOURCES.map((src) => (
            <div
              key={src.id}
              className="flex flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-800/60 p-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-bold text-slate-100">{src.title}</span>
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-300">
                  {src.rewardLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-300">{src.description}</p>
              {src.targetScreen && src.actionLabel && (
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => navigate(src.targetScreen!)}
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    {src.actionLabel}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AssessmentHistoryScreen() {
  const { adventureRecentClaims } = useGameStore();
  return (
    <div className="min-w-0 space-y-3" data-testid="assessment-history-screen">
      <SubScreenHeader title="Lịch sử tăng trưởng" fallback="U12_COMMANDER" />
      {adventureRecentClaims.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-center text-xs text-slate-400">
          Chưa có lịch sử nhận thưởng .
        </div>
      ) : (
        adventureRecentClaims.map((claim) => {
          const deltas = Object.entries(claim.statDeltas ?? {})
            .filter(([, v]) => (v ?? 0) > 0)
            .map(([k, v]) => `${k} +${v}`)
            .join(', ');
          return (
            <div
              key={claim.claimId}
              className="rounded-xl border border-slate-800 bg-slate-800/60 p-3 text-xs space-y-1"
            >
              <div className="font-bold text-white">
                {claim.source} · +{claim.coinsDelta} G · +{claim.expDelta} XP
              </div>
              {deltas && <div className="text-emerald-300">Chỉ số: {deltas}</div>}
              <div className="text-[11px] text-slate-400">
                Phong độ +{claim.formDelta} · {new Date(claim.createdAt).toLocaleString('vi-VN')}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
