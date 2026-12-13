import { useState } from 'react';
import { PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer } from 'recharts';
import { FRIENDLY_PASSIVE_BY_KEY, ROLE_META } from '../assets/scene-registry';
import { GAME_CATALOG } from '../catalog';
import { SubScreenHeader } from '../components/SubScreenHeader';
import { XP_SOURCES, resolveAccountProgression } from '../progression/account-level';
import { useGameStore } from '../state/useGameStore';
import type { AxisKey } from '../contracts/game.types';
import { GameBottomSheet } from '../ui/GameBottomSheet';
import { IconCheck, IconLock } from '../ui/GameIcons';

const AXIS_LABELS: Record<AxisKey, string> = {
  STRENGTH: 'Sức mạnh',
  SPEED: 'Tốc độ',
  FLEXIBILITY: 'Độ dẻo',
  ENDURANCE: 'Sức bền',
  TECHNIQUE: 'Kỹ thuật',
  DISCIPLINE: 'Kỷ luật',
};

export function CommanderScreen() {
  const { profile, radarScores, navigate } = useGameStore();
  const prog = resolveAccountProgression(profile.accountXp);
  const data = (Object.keys(AXIS_LABELS) as AxisKey[]).map((k) => ({
    axis: AXIS_LABELS[k],
    value: radarScores[k].confirmedScoreB ?? 20,
    isMeasured: radarScores[k].confirmedScoreB !== null,
  }));

  return (
    <div className="space-y-3" data-testid="commander-screen">
      <div className="rounded-2xl border border-slate-700 bg-slate-800/70 p-3 space-y-2.5">
        <div className="flex items-center gap-3">
          <img
            src={`/character/${profile.visualId === 'P01' ? 'p01_commander_male' : 'p02_commander_female'}/character.png`}
            alt={profile.visualId}
            className="h-16 w-16 shrink-0 rounded-xl bg-slate-900 object-contain"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-base font-extrabold">Chỉ huy Võ đường</h2>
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
              {prog.nextTitleMilestone && (
                <span className="text-amber-300">
                  Mốc kế tiếp: Lv.{prog.nextTitleMilestone.level} · {prog.nextTitleMilestone.title}
                </span>
              )}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-amber-300">Biểu đồ phản ánh năng lực thật (các mục chưa đo dùng mức cơ bản 20).</p>
      </div>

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

      <div className="h-56 w-full rounded-2xl border border-slate-800 bg-slate-900/80 p-2">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data}>
            <PolarGrid stroke="#334155" />
            <PolarAngleAxis dataKey="axis" tick={{ fill: '#cbd5e1', fontSize: 11 }} />
            <Radar dataKey="value" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.35} />
          </RadarChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        {(Object.keys(AXIS_LABELS) as AxisKey[]).map((k) => {
          const sc = radarScores[k].confirmedScoreB;
          return (
            <div key={k} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-800/60 px-3 py-2">
              <span>{AXIS_LABELS[k]}</span>
              <span className={sc === null ? 'text-slate-400' : 'font-bold text-emerald-300'}>
                {sc === null ? 'Chưa đánh giá' : `${sc}/100`}
              </span>
            </div>
          );
        })}
      </div>

      <button type="button" onClick={() => navigate('U13_ASSESSMENTS')} className="min-h-[44px] w-full rounded-xl bg-slate-800 text-xs font-bold">
        Lịch sử đánh giá &amp; Bằng chứng
      </button>
    </div>
  );
}

export function AssessmentHistoryScreen() {
  const { assessmentHistory } = useGameStore();
  return (
    <div className="space-y-3">
      <SubScreenHeader title="Lịch sử đánh giá" fallback="U12_COMMANDER" />
      {assessmentHistory.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-center text-xs text-slate-400">
          Chưa có phép đo xác nhận từ HLV. Các mục hiện hiển thị “Chưa đánh giá” (mức cơ bản 20).
        </div>
      ) : (
        assessmentHistory.map((ev) => (
          <div key={ev.id} className="rounded-xl border border-slate-800 bg-slate-800/60 p-3 text-xs">
            <div className="font-bold">{ev.axis} · Nguồn {ev.source} · {ev.score}/100</div>
            <div className="text-slate-400">{ev.protocol} · {ev.date}</div>
          </div>
        ))
      )}
    </div>
  );
}

export function FormationScreen() {
  const { formation, ownedHeroes, profile, setFormationSlot, upgradeCompanion, navigate } = useGameStore();
  const ownedIds = Object.keys(ownedHeroes);
  const cmdImg = `/character/${profile.visualId === 'P02' ? 'p02_commander_female' : 'p01_commander_male'}/character.png`;
  const [activeSlot, setActiveSlot] = useState<number | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const selectedSlotObj = activeSlot !== null ? formation.find((f) => f.slot === activeSlot) ?? null : null;
  const selectedHero =
    selectedSlotObj && selectedSlotObj.unitId !== 'CH'
      ? GAME_CATALOG.companions.companions.find((h) => h.id === selectedSlotObj.unitId) ?? null
      : null;

  const frontSlots = formation.filter((s) => s.row === 'FRONT');
  const backSlots = formation.filter((s) => s.row === 'BACK');

  const swapWithSlot = (targetSlotNum: number) => {
    if (activeSlot === null || activeSlot === targetSlotNum) return;
    const a = formation.find((f) => f.slot === activeSlot);
    const b = formation.find((f) => f.slot === targetSlotNum);
    if (!a || !b || a.unitId === 'CH' || b.unitId === 'CH') return;
    setFormationSlot(a.slot, b.unitId, a.row);
    setFormationSlot(b.slot, a.unitId, b.row);
    setActiveSlot(null);
  };

  const renderUnitTile = (sl: (typeof formation)[number]) => {
    const isCmd = sl.unitId === 'CH';
    const hero = isCmd ? null : GAME_CATALOG.companions.companions.find((h) => h.id === sl.unitId);
    const portrait = isCmd ? cmdImg : hero ? `/character/${hero.assetDir}/character.png` : cmdImg;
    const roleInfo = isCmd
      ? { label: 'Chỉ huy', color: '#fbbf24', ringBg: 'rgba(251, 191, 36, 0.22)' }
      : ROLE_META[hero?.role ?? 'ATTACKER'] ?? ROLE_META.ATTACKER;
    const lvl = isCmd ? profile.accountLevel : ownedHeroes[sl.unitId]?.level ?? 1;

    return (
      <button
        key={sl.slot}
        type="button"
        onClick={() => setActiveSlot(sl.slot)}
        className="flex flex-col items-center justify-end p-1 text-center transition"
      >
        <div className="relative flex flex-col items-center">
          <img src={portrait} alt={isCmd ? 'Chỉ huy' : hero?.name ?? sl.unitId} className="h-16 w-16 object-contain" />
          <div
            aria-hidden="true"
            style={{
              width: 68,
              height: 14,
              borderRadius: '9999px',
              border: `2px solid ${roleInfo.color}`,
              background: roleInfo.ringBg,
              marginTop: -6,
            }}
          />
          {isCmd && (
            <span
              className="absolute flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-amber-300"
              style={{ top: 0, right: 0 }}
              title="Vị trí Chỉ huy"
            >
              <IconLock size={11} />
            </span>
          )}
        </div>
        <div
          className="mt-1 w-full rounded-xl border bg-slate-950/90 px-2 py-1"
          style={{ borderColor: roleInfo.color }}
        >
          <div className="truncate text-xs font-extrabold text-white">{isCmd ? 'Chỉ huy' : hero?.name}</div>
          <div className="truncate text-[10px] font-bold" style={{ color: roleInfo.color }}>
            {roleInfo.label} · Lv.{lvl}
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="flex h-full flex-col justify-between gap-2 px-2.5 pb-1.5 pt-2" data-testid="formation-screen">
      {/* Top Bar */}
      <div className="rpg-topbar flex shrink-0 items-center justify-between px-3.5 py-2">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-amber-100">ĐỘI HÌNH</h2>
        <span className="text-xs font-bold text-emerald-300">{formation.length}/4 thành viên</span>
      </div>

      {/* Tactical Perspective Mat */}
      <div className="flex min-h-0 flex-1 flex-col justify-center">
        <div className="mb-1 text-center text-[11px] font-extrabold tracking-wider text-amber-200">
          ▲▲ HƯỚNG ĐỐI THỦ
        </div>

        <div className="rpg-formation-mat flex flex-col justify-between gap-2 p-3">
          {/* Front Row */}
          <div className="flex items-center gap-2">
            <div className="shrink-0 rounded-lg border border-amber-500/40 bg-slate-950/80 px-1.5 py-2 text-[9px] font-extrabold uppercase tracking-wider text-amber-200" style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
              HÀNG TRƯỚC
            </div>
            <div className="grid flex-1 grid-cols-2 gap-2.5">
              {frontSlots.map(renderUnitTile)}
            </div>
          </div>

          <div className="border-t border-slate-600/50" />

          {/* Back Row */}
          <div className="flex items-center gap-2">
            <div className="shrink-0 rounded-lg border border-cyan-500/40 bg-slate-950/80 px-1.5 py-2 text-[9px] font-extrabold uppercase tracking-wider text-cyan-200" style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
              HÀNG SAU
            </div>
            <div className="grid flex-1 grid-cols-2 gap-2.5">
              {backSlots.map(renderUnitTile)}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="shrink-0 space-y-1.5">
        <div className="rpg-hud-bar px-3 py-1.5 text-center text-[11px] font-semibold text-slate-200">
          Chạm nhân vật để đổi vị trí hoặc thay thế
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigate('U15_COMPANIONS')}
            className="rpg-btn-primary min-h-[44px] flex-1 px-3 text-xs uppercase tracking-wider"
          >
            ĐỒNG HÀNH ({ownedIds.length}/9)
          </button>
          <button
            type="button"
            onClick={() => setInfoOpen(true)}
            className="rpg-btn-secondary min-h-[44px] px-4 text-xs"
          >
            Thông tin
          </button>
        </div>
      </div>

      {/* Slot Detail / Swap / Replace Bottom Sheet */}
      <GameBottomSheet
        open={selectedSlotObj !== null}
        onClose={() => setActiveSlot(null)}
        title={selectedSlotObj?.unitId === 'CH' ? 'Chỉ huy Võ đường' : selectedHero?.name ?? 'Vị trí đội hình'}
      >
        {selectedSlotObj && (
          <div className="space-y-3 text-xs">
            {selectedSlotObj.unitId === 'CH' ? (
              <div className="space-y-2">
                <div className="flex items-center gap-3 rounded-xl bg-slate-900/80 p-3">
                  <img src={cmdImg} alt="Chỉ huy" className="h-16 w-16 rounded-xl bg-slate-950 object-contain" />
                  <div>
                    <div className="text-sm font-extrabold text-amber-300">Chỉ huy (Cố định)</div>
                    <div className="text-slate-300">Cấp {profile.accountLevel} · Luôn ra trận ở Hàng trước để dẫn dắt đồng đội.</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSlot(null);
                    navigate('U12_COMMANDER');
                  }}
                  className="rpg-btn-primary min-h-[44px] w-full text-xs"
                >
                  Xem Hồ sơ Chỉ huy
                </button>
              </div>
            ) : selectedHero ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3 rounded-xl bg-slate-900/80 p-3">
                  <img src={`/character/${selectedHero.assetDir}/character.png`} alt={selectedHero.name} className="h-16 w-16 rounded-xl bg-slate-950 object-contain" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-extrabold text-white">
                      {selectedHero.name} · Lv.{ownedHeroes[selectedHero.id]?.level ?? 1}
                    </div>
                    <div className="text-[11px] font-bold text-amber-300">
                      {ROLE_META[selectedHero.role]?.label ?? selectedHero.role} · {selectedSlotObj.row === 'FRONT' ? 'Hàng trước' : 'Hàng sau'}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300">
                      {FRIENDLY_PASSIVE_BY_KEY[selectedHero.passiveKey] ?? selectedHero.passiveDesc}
                    </p>
                  </div>
                </div>

                {/* Swap with another non-Commander slot */}
                <div>
                  <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-300">Đổi vị trí với</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {formation
                      .filter((f) => f.unitId !== 'CH' && f.slot !== selectedSlotObj.slot)
                      .map((f) => {
                        const h = GAME_CATALOG.companions.companions.find((x) => x.id === f.unitId);
                        return (
                          <button
                            key={f.slot}
                            type="button"
                            onClick={() => swapWithSlot(f.slot)}
                            className="rpg-btn-secondary flex min-h-[44px] flex-col items-center justify-center p-1.5 text-[11px]"
                          >
                            <span className="truncate font-bold">{h?.name}</span>
                            <span className="text-[10px] text-slate-400">{f.row === 'FRONT' ? 'Trước' : 'Sau'}</span>
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Replace with another owned companion */}
                <div>
                  <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-300">Thay thế võ sĩ</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ownedIds.map((hid) => {
                      const h = GAME_CATALOG.companions.companions.find((x) => x.id === hid);
                      if (!h) return null;
                      const isCurrent = hid === selectedSlotObj.unitId;
                      return (
                        <button
                          key={hid}
                          type="button"
                          disabled={isCurrent}
                          onClick={() => {
                            setFormationSlot(selectedSlotObj.slot, hid, selectedSlotObj.row);
                            setActiveSlot(null);
                          }}
                          className={`flex min-h-[56px] flex-col items-center justify-center rounded-xl border p-1.5 ${
                            isCurrent ? 'border-amber-400 bg-amber-500/20' : 'border-slate-700 bg-slate-900'
                          }`}
                        >
                          <img src={`/character/${h.assetDir}/character.png`} alt={h.name} className="h-9 w-9 object-contain" />
                          <span className="truncate text-[10px] font-bold text-slate-100">{h.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => upgradeCompanion(selectedHero.id)}
                  className="rpg-btn-primary min-h-[44px] w-full text-xs"
                >
                  Nâng cấp {selectedHero.name}
                </button>
              </div>
            ) : null}
          </div>
        )}
      </GameBottomSheet>

      {/* Formation Info Sheet */}
      <GameBottomSheet open={infoOpen} onClose={() => setInfoOpen(false)} title="Quy tắc Đội hình">
        <div className="space-y-2 text-xs text-slate-200">
          <p>• Đội hình gồm <strong>2 Hàng trước</strong> và <strong>2 Hàng sau</strong>.</p>
          <p>• <strong>Hàng trước</strong> ưu tiên võ sĩ Phòng thủ và Chỉ huy để che chắn cho đồng đội.</p>
          <p>• <strong>Hàng sau</strong> phù hợp cho võ sĩ Tấn công, Tốc độ và Hỗ trợ.</p>
        </div>
      </GameBottomSheet>
    </div>
  );
}

export function CompanionsScreen() {
  const { ownedHeroes, wallet, profile, upgradeCompanion, recruitCompanion } = useGameStore();
  const [filter, setFilter] = useState<'ALL' | 'OWNED' | 'LOCKED'>('ALL');
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const ownedCount = Object.keys(ownedHeroes).length;
  const levelCap = GAME_CATALOG.companions.levelCapsByStage.reduce(
    (acc, t) => (profile.highestStageCleared >= t.minStageCleared ? t.maxLevel : acc),
    3
  );

  const list = GAME_CATALOG.companions.companions.filter((h) => {
    const owned = Boolean(ownedHeroes[h.id]);
    if (filter === 'OWNED') return owned;
    if (filter === 'LOCKED') return !owned;
    return true;
  });

  const detailHero = selectedHeroId ? GAME_CATALOG.companions.companions.find((h) => h.id === selectedHeroId) ?? null : null;
  const detailOwned = detailHero ? ownedHeroes[detailHero.id] : undefined;

  return (
    <div className="space-y-3 pb-4">
      <SubScreenHeader
        title="ĐỒNG HÀNH"
        fallback="U14_FORMATION"
        rightSlot={<span className="text-xs font-extrabold text-amber-300">{ownedCount}/9</span>}
      />

      {/* Filter Pills */}
      <div className="grid grid-cols-3 gap-1.5 text-xs">
        {[
          { key: 'ALL', label: 'Tất cả' },
          { key: 'OWNED', label: 'Đã sở hữu' },
          { key: 'LOCKED', label: 'Chưa sở hữu' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key as typeof filter)}
            className={`min-h-[38px] rounded-xl font-bold ${
              filter === tab.key ? 'rpg-btn-primary' : 'rpg-btn-secondary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 3-Column Character Collection Grid */}
      <div className="grid grid-cols-3 gap-2">
        {list.map((h) => {
          const owned = ownedHeroes[h.id];
          const roleInfo = ROLE_META[h.role] ?? ROLE_META.ATTACKER;
          return (
            <button
              key={h.id}
              type="button"
              onClick={() => setSelectedHeroId(h.id)}
              className="relative flex flex-col items-center justify-between rounded-2xl border bg-slate-900/95 p-2 text-center"
              style={{ borderColor: owned ? roleInfo.color : '#475569', minHeight: 136 }}
            >
              {/* Top Badges */}
              <div className="flex w-full items-center justify-between text-[10px] font-extrabold">
                {owned ? (
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-amber-200">Lv.{owned.level}</span>
                ) : (
                  <span className="text-slate-400">Khóa</span>
                )}
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full ${
                    owned ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {owned ? <IconCheck size={12} /> : <IconLock size={11} />}
                </span>
              </div>

              <img
                src={`/character/${h.assetDir}/character.png`}
                alt={h.name}
                className={`my-1 h-16 w-16 object-contain ${owned ? '' : 'opacity-75'}`}
              />

              <div className="w-full">
                <div className="truncate text-xs font-extrabold text-white">{h.name}</div>
                <div className="truncate text-[10px] font-bold" style={{ color: owned ? roleInfo.color : '#fcd34d' }}>
                  {owned ? roleInfo.label : h.unlockStage > profile.highestStageCleared ? `Mở ải ${h.unlockStage} · ${h.costG}G` : `${h.costG} G`}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Character Detail Bottom Sheet */}
      <GameBottomSheet
        open={detailHero !== null}
        onClose={() => setSelectedHeroId(null)}
        title={detailHero?.name ?? 'Thông tin võ sĩ'}
      >
        {detailHero && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-3 rounded-xl bg-slate-900/85 p-3">
              <img
                src={`/character/${detailHero.assetDir}/character.png`}
                alt={detailHero.name}
                className="h-20 w-20 shrink-0 rounded-xl bg-slate-950 object-contain"
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-extrabold text-white">
                  {detailHero.name} {detailOwned ? `· Lv.${detailOwned.level}` : ''}
                </div>
                <div className="mt-0.5 text-xs font-bold" style={{ color: ROLE_META[detailHero.role]?.color ?? '#fbbf24' }}>
                  Vai trò: {ROLE_META[detailHero.role]?.label ?? detailHero.role}
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1 text-center text-[10px]">
                  <div className="rounded bg-slate-800 px-1.5 py-1">HP {detailHero.baseHp}</div>
                  <div className="rounded bg-slate-800 px-1.5 py-1">DEF {detailHero.baseDef}</div>
                  <div className="rounded bg-slate-800 px-1.5 py-1">SPD {detailHero.baseSpd}</div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-700 bg-slate-900/70 p-3">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">Kỹ năng nội tại</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-200">
                {FRIENDLY_PASSIVE_BY_KEY[detailHero.passiveKey] ?? detailHero.passiveDesc}
              </p>
            </div>

            {detailOwned ? (() => {
              const upgradeCost = 140 + 60 * (detailOwned.level - 1);
              const atCap = detailOwned.level >= levelCap;
              const canUpgrade = !atCap && wallet.goldG >= upgradeCost;
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between rounded-xl bg-slate-900/90 px-3 py-2 text-[11px]">
                    <span className="text-slate-300">
                      {atCap ? `Đã đạt giới hạn Lv.${levelCap} (Vượt thêm ải để mở)` : `Nâng Lv.${detailOwned.level} → Lv.${detailOwned.level + 1}`}
                    </span>
                    <span className="font-extrabold text-amber-300">Số dư: {wallet.goldG} G</span>
                  </div>
                  <button
                    type="button"
                    disabled={!canUpgrade}
                    onClick={() => upgradeCompanion(detailHero.id)}
                    className="rpg-btn-primary min-h-[46px] w-full text-xs disabled:opacity-45"
                  >
                    {atCap ? `Đã đạt cấp tối đa (${levelCap})` : `Nâng cấp (${upgradeCost} G)`}
                  </button>
                </div>
              );
            })() : (() => {
              const stageOk = profile.highestStageCleared >= detailHero.unlockStage;
              const goldOk = wallet.goldG >= detailHero.costG;
              const canRecruit = stageOk && goldOk;
              return (
                <div className="space-y-2">
                  <div className="space-y-1 rounded-xl bg-slate-900/90 p-2.5 text-[11px]">
                    <div className={stageOk ? 'text-emerald-300' : 'text-rose-300'}>
                      {stageOk ? '✓' : '✗'} Vượt Ải {detailHero.unlockStage} (Hiện tại: Ải {profile.highestStageCleared})
                    </div>
                    <div className={goldOk ? 'text-emerald-300' : 'text-rose-300'}>
                      {goldOk ? '✓' : '✗'} Chi phí: {detailHero.costG} G (Hiện có: {wallet.goldG} G)
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canRecruit}
                    onClick={() => recruitCompanion(detailHero.id)}
                    className={canRecruit ? 'rpg-btn-primary min-h-[46px] w-full text-xs' : 'rpg-btn-locked min-h-[46px] w-full text-xs font-bold opacity-75'}
                  >
                    {canRecruit ? `Chiêu mộ (${detailHero.costG} G)` : !stageOk ? `Chưa mở (Cần Ải ${detailHero.unlockStage})` : `Thiếu Vàng (${detailHero.costG} G)`}
                  </button>
                </div>
              );
            })()}
          </div>
        )}
      </GameBottomSheet>
    </div>
  );
}
