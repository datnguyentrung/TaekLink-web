import { useEffect, useState } from 'react';
import { getChapterBgUri, getEnemySkills } from '../assets/scene-registry';
import { GAME_CATALOG } from '../catalog';
import { gameAudio } from '../audio/GameAudioDirector';
import { SubScreenHeader } from '../components/SubScreenHeader';
import { GameAccountActions } from '../components/GameAccountActions';
import { useGameStore } from '../state/useGameStore';
import { currentWeeklyChallenge, eligibleFragmentAchievements, rewardPeriods, towerProgress } from '../state/fragment-rewards';
import { GameBottomSheet } from '../ui/GameBottomSheet';
import { IconLock, IconStar } from '../ui/GameIcons';
import { useGameImmersive } from '../immersive/useGameImmersive';

const LIMIT_LABELS: Record<string, string> = {
  '1/DAY': '1 lần/ngày',
  '1/WEEK': '1 lần/tuần',
  'ONCE': 'Mua 1 lần',
  'ACHIEVEMENT_ONLY': 'Mở bằng thành tựu',
  'UNOWNED_UNLOCKED': 'Mở khóa khi chưa sở hữu',
};

export function ChapterMapScreen() {
  const { profile, stageStars, navigate } = useGameStore();
  const totalStars = Object.values(stageStars).reduce((a, b) => a + b, 0);
  const chaptersReversed = [...GAME_CATALOG.campaign.chapters].reverse();

  return (
    <div className="relative flex h-full flex-col justify-between px-2.5 pb-2 pt-2" data-testid="campaign-map">
      {/* Top World Map Bar */}
      <div className="rpg-topbar z-10 flex items-center justify-between px-3.5 py-2">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-amber-100">CHIẾN DỊCH</h2>
        <span className="flex items-center gap-1 text-xs font-extrabold text-amber-300">
          <IconStar size={14} /> {totalStars}/90
        </span>
      </div>

      {/* Scenic World Map with Winding Trail */}
      <div className="relative my-2 flex flex-1 flex-col justify-between overflow-hidden rounded-2xl border border-amber-500/40 p-3">
        {/* Stacked Biome Bands */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col">
          {chaptersReversed.map((ch) => (
            <div
              key={ch.id}
              className="flex-1 bg-cover bg-center"
              style={{
                backgroundImage: `linear-gradient(180deg, rgba(6,16,22,0.45), rgba(6,16,22,0.55)), url('${getChapterBgUri(ch.id)}')`,
              }}
            />
          ))}
        </div>

        {/* Dashed World Map Route SVG */}
        <svg
          aria-hidden="true"
          viewBox="0 0 320 420"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <path
            d="M 120 355 C 120 290, 235 280, 220 215 C 205 150, 120 140, 145 75"
            fill="none"
            stroke="#fde68a"
            strokeWidth="4"
            strokeDasharray="9 9"
            strokeLinecap="round"
            opacity="0.72"
          />
        </svg>

        {/* Chapter Nodes (03 Top -> 01 Bottom) */}
        <div className="relative z-10 flex flex-1 flex-col justify-between py-2">
          {chaptersReversed.map((ch) => {
            const idx = GAME_CATALOG.campaign.chapters.findIndex((c) => c.id === ch.id);
            const minStage = idx * 10 + 1;
            const unlocked = profile.highestStageCleared >= minStage - 1;
            const chStages = GAME_CATALOG.campaign.stages.filter((s) => s.chapterId === ch.id);
            const clearedCount = chStages.filter((s) => (stageStars[s.stageNumber] ?? 0) > 0).length;
            const chStars = chStages.reduce((sum, s) => sum + (stageStars[s.stageNumber] ?? 0), 0);
            const alignClass = idx === 0 ? 'self-start' : idx === 1 ? 'self-end' : 'self-center';

            return (
              <button
                key={ch.id}
                type="button"
                disabled={!unlocked}
                onClick={() => navigate('U26_STAGE_LIST', { chapterId: ch.id })}
                className={`${alignClass} w-[76%] rounded-2xl p-3 text-left transition ${
                  unlocked ? 'rpg-hud-bar' : 'rpg-btn-locked border border-slate-600'
                }`}
                style={{ minHeight: 82 }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-extrabold uppercase tracking-wider ${unlocked ? 'text-amber-300' : 'text-slate-200'}`}>
                    0{idx + 1} · {ch.name.replace(/^Chương \d+ · /, '')}
                  </span>
                  {!unlocked && (
                    <span className="text-slate-300">
                      <IconLock size={14} />
                    </span>
                  )}
                </div>
                {unlocked ? (
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-200">
                    <span>{clearedCount}/10 ải · ★ {chStars}/30</span>
                    <span className="font-bold text-amber-300">Khám phá ›</span>
                  </div>
                ) : (
                  <div className="mt-1 text-xs font-medium text-slate-300">
                    Vượt ải {minStage - 1} để mở
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Summary Pill */}
      <div className="rpg-hud-bar z-10 px-3 py-1.5 text-center text-xs font-semibold text-slate-200">
        Hành trình võ đạo · 30 ải
      </div>
    </div>
  );
}

export function StageListScreen() {
  const { screenParams, profile, stageStars, navigate } = useGameStore();
  const chapterId = String(screenParams.chapterId ?? 'CH01');
  const chapter = GAME_CATALOG.campaign.chapters.find((c) => c.id === chapterId);
  const stages = GAME_CATALOG.campaign.stages.filter((s) => s.chapterId === chapterId);
  const chStars = stages.reduce((sum, s) => sum + (stageStars[s.stageNumber] ?? 0), 0);
  const nextStage = Math.min(stages[stages.length - 1]?.stageNumber ?? 10, profile.highestStageCleared + 1);

  const offsets = [20, 48, 74, 50, 24, 52, 76, 48, 24, 50];

  return (
    <div className="space-y-3 pb-4">
      <SubScreenHeader
        title={chapter?.name.replace(/^Chương \d+ · /, '') ?? 'Danh sách ải'}
        fallback="U25_CHAPTER_MAP"
        rightSlot={
          <span className="flex items-center gap-1 text-xs font-extrabold text-amber-300">
            <IconStar size={14} /> {chStars}/30
          </span>
        }
      />

      {/* Winding Stage Node Trail (Top = Boss 10, Bottom = Stage 1) */}
      <div className="relative flex flex-col-reverse gap-5 px-2 py-3">
        {stages.map((st, idx) => {
          const unlocked = profile.highestStageCleared >= st.stageNumber - 1;
          const cleared = (stageStars[st.stageNumber] ?? 0) > 0;
          const isCurrent = unlocked && st.stageNumber === profile.highestStageCleared + 1;
          const stars = stageStars[st.stageNumber] ?? 0;
          const leftPct = offsets[idx % offsets.length];

          return (
            <div
              key={st.stageNumber}
              className="relative flex items-center"
              style={{ paddingLeft: `${Math.max(4, leftPct - 14)}%` }}
            >
              <button
                type="button"
                disabled={!unlocked}
                aria-label={`Ải ${st.stageNumber} · ${st.enemyName}`}
                onClick={() => navigate('U27_BATTLE_PREP', { stageNumber: st.stageNumber })}
                className="flex items-center gap-2.5 text-left"
              >
                <div
                  className={`rpg-stage-node relative shrink-0 ${
                    st.isChapterBoss
                      ? 'rpg-stage-node--boss'
                      : isCurrent
                        ? 'rpg-stage-node--active'
                        : cleared
                          ? 'rpg-stage-node--cleared'
                          : ''
                  }`}
                >
                  <span className="text-sm">{st.stageNumber}</span>
                  {!unlocked && (
                    <span
                      className="absolute flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-slate-200"
                      style={{ top: -4, right: -4 }}
                    >
                      <IconLock size={11} />
                    </span>
                  )}
                </div>

                <div className="min-w-0 rounded-xl bg-slate-950/75 px-2.5 py-1">
                  <div className={`text-xs font-extrabold ${unlocked ? 'text-white' : 'text-slate-300'}`}>
                    {st.enemyName}
                  </div>
                  {st.isChapterBoss ? (
                    <span className="inline-block rounded bg-rose-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                      BOSS CHƯƠNG
                    </span>
                  ) : (
                    <div className="mt-0.5 flex items-center gap-0.5">
                      {[0, 1, 2].map((i) => (
                        <span key={i} className={i < stars ? 'text-amber-400' : 'text-slate-500'}>
                          <IconStar size={12} filled={i < stars} />
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </button>
            </div>
          );
        })}
      </div>

      <div className="rpg-hud-bar px-3 py-2 text-center text-xs font-semibold text-slate-200">
        Hoàn thành Ải {nextStage} để mở khóa Ải {Math.min(30, nextStage + 1)}
      </div>
    </div>
  );
}

export function ShopScreen() {
  const { wallet, stamina, staminaMax, profile, ownedCards, buyShopSku, consumePotion, completeJourneyDemo } = useGameStore();
  return (
    <div className="space-y-3 pb-4" data-testid="shop-screen">
      <SubScreenHeader
        title="Cửa hàng Võ đường"
        fallback="U04_HUB"
        rightSlot={
          <span className="text-xs font-extrabold text-amber-300">
            {wallet.goldG} G · {wallet.attendanceJ} J
          </span>
        }
      />
      <p className="text-[11px] text-slate-300">Vật phẩm mua bằng Vàng (G) hoặc Điểm chuyên cần (J), hoàn toàn không nạp tiền thật.</p>
      <div className="space-y-2">
        {GAME_CATALOG.shop.skus.map((sku) => {
          const isStarterC03 = sku.sku === 'STARTER_C03';
          const alreadyOwnedC03 = isStarterC03 && Boolean(ownedCards.C03);
          const stageLocked = profile.highestStageCleared < sku.unlockStage;
          const iconSrc = sku.sku.includes('FRAGMENT') || sku.sku === 'S01' || sku.sku === 'S02'
            ? '/items/CARD_FRAGMENT.png'
            : sku.sku.includes('ST')
              ? '/items/POTION_MEDIUM.png'
              : isStarterC03
                ? '/cards/C03_dam_thang.png'
                : '/items/CHEST_SILVER.png';
          return (
            <div key={sku.sku} className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-700 bg-slate-900/90 p-3 text-xs">
              <img src={iconSrc} alt="" className="h-10 w-10 shrink-0 rounded-lg bg-slate-950 object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
              <div className="min-w-0 flex-1">
                <div className="font-bold text-white">{sku.name}</div>
                <div className="text-[11px] text-slate-300">
                  {sku.desc} · {stageLocked ? `Mở sau Ải ${sku.unlockStage}` : (LIMIT_LABELS[sku.limit] ?? sku.limit)}
                </div>
              </div>
              <div className="flex shrink-0 gap-1.5">
                {alreadyOwnedC03 ? (
                  <span className="rounded-lg bg-emerald-500/20 px-2.5 py-2 text-[11px] font-bold text-emerald-300">Đã sở hữu</span>
                ) : (
                  <>
                    {sku.costG > 0 && (
                      <button
                        type="button"
                        data-testid={`shop-buy-${sku.sku}`}
                        disabled={stageLocked || wallet.goldG < sku.costG}
                        onClick={() => buyShopSku(sku.sku, false)}
                        className="min-h-[44px] rounded-xl bg-amber-500 px-3 font-bold text-slate-950 disabled:opacity-40"
                      >
                        {sku.costG} G
                      </button>
                    )}
                    {sku.costJ > 0 && (
                      <button
                        type="button"
                        disabled={stageLocked || wallet.attendanceJ < sku.costJ}
                        onClick={() => buyShopSku(sku.sku, true)}
                        className="min-h-[44px] rounded-xl bg-cyan-500 px-3 font-bold text-slate-950 disabled:opacity-40"
                      >
                        {sku.costJ} J
                      </button>
                    )}
                    {sku.costG === 0 && sku.costJ === 0 && (
                      <span className="rounded-lg bg-slate-800 px-2.5 py-2 text-[11px] font-semibold text-slate-300">Nhận qua Thành tựu</span>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => completeJourneyDemo('J04')}
        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-200"
      >
        Tập thử mua sắm mẫu (0 G · J04)
      </button>
      <div className="rounded-xl border border-slate-700 bg-slate-900/95 p-3 text-xs">
        <div className="flex items-center justify-between font-bold">
          <span>Dùng bình Thể lực</span>
          <span className="text-emerald-300">Hiện có: {stamina}/{staminaMax} ST</span>
        </div>
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={() => consumePotion(10)} className="min-h-[44px] flex-1 rounded-lg bg-slate-800 font-bold">+10 ST</button>
          <button type="button" onClick={() => consumePotion(30)} className="min-h-[44px] flex-1 rounded-lg bg-slate-800 font-bold">+30 ST</button>
          <button type="button" onClick={() => consumePotion(50)} className="min-h-[44px] flex-1 rounded-lg bg-slate-800 font-bold">+50 ST</button>
        </div>
      </div>
    </div>
  );
}

const BOSS_DIR_BY_ID: Record<string, string> = {
  B01: 'B01_hac_long',
  B02: 'B02_bang_long',
  B03: 'B03_hoa_phuong',
  B04: 'B04_than_ho_ve',
  B05: 'B05_loi_ho',
  B06: 'B06_van_ung',
  B07: 'B07_nguyet_ho',
  B08: 'B08_thach_quy',
  B09: 'B09_kim_su',
  B10: 'B10_moc_linh',
  B11: 'B11_tinh_long',
  B12: 'B12_thien_phuong',
};

export function MonthlyBossScreen() {
  const { startBattle, profile, reducedMotion } = useGameStore();
  const [diff, setDiff] = useState<'D1' | 'D2' | 'D3'>('D1');
  const [infoOpen, setInfoOpen] = useState(false);
  const [idleFrame, setIdleFrame] = useState(1);
  const [idleFallback, setIdleFallback] = useState(false);

  const currentMonth = new Date().getMonth() + 1;
  const boss = GAME_CATALOG.monthlyBosses.bosses[currentMonth - 1] ?? GAME_CATALOG.monthlyBosses.bosses[0];
  const bossDir = BOSS_DIR_BY_ID[boss.id] ?? 'B01_hac_long';
  const diffCfg = GAME_CATALOG.monthlyBosses.difficulties[diff];
  const bossUnlocked = profile.highestStageCleared >= 10;
  const skills = getEnemySkills(boss.id, true, boss.counterHint);

  useEffect(() => {
    setIdleFallback(false);
    if (reducedMotion) {
      setIdleFrame(1);
      return;
    }
    const timer = window.setInterval(() => {
      setIdleFrame((f) => (f % 4) + 1);
    }, 280);
    return () => window.clearInterval(timer);
  }, [reducedMotion, boss.id]);

  const bossSpriteSrc = idleFallback
    ? `/monthly_bosses/${bossDir}/character.png`
    : `/monthly_bosses/${bossDir}/actions/idle(${idleFrame}).png`;

  return (
    <div className="space-y-3 pb-4" data-testid="boss-screen">
      <SubScreenHeader title={`Boss Tháng ${boss.month}`} fallback="U04_HUB" />

      {/* Animated Boss Showcase Pedestal */}
      <div className="rpg-panel flex flex-col items-center p-3 text-center">
        <div className="relative flex flex-col items-center">
          <div
            aria-hidden="true"
            style={{
              width: 148,
              height: 32,
              borderRadius: '9999px',
              border: '2px solid rgba(244, 63, 94, 0.5)',
              background: 'radial-gradient(ellipse at center, rgba(136,19,55,0.55) 0%, rgba(15,23,42,0.4) 75%)',
              position: 'absolute',
              bottom: 4,
            }}
          />
          <img
            src={bossSpriteSrc}
            alt={boss.name}
            onError={() => setIdleFallback(true)}
            className="relative z-10 h-32 w-32 object-contain"
          />
        </div>
        <h3 className="mt-1 text-lg font-extrabold text-amber-300">{boss.name}</h3>
        <p className="mt-0.5 text-xs text-slate-300">Gợi ý phản chế: {boss.counterHint}</p>
        <button
          type="button"
          onClick={() => setInfoOpen(true)}
          className="rpg-btn-secondary mt-2.5 min-h-[44px] w-full text-xs"
        >
          Kỹ năng &amp; Thông tin Boss
        </button>
      </div>

      {!bossUnlocked && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/50 p-3 text-xs text-amber-200">
          🔒 Cần vượt <strong>Ải 5</strong> trong Chiến dịch để mở khóa Boss Tháng (Hiện tại: Ải {profile.highestStageCleared}/5).
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        {(['D1', 'D2', 'D3'] as const).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDiff(d)}
            className={`min-h-[44px] rounded-xl border text-xs font-bold ${diff === d ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-slate-800 bg-slate-900'}`}
          >
            {d === 'D1' ? 'Dễ' : d === 'D2' ? 'Vừa' : 'Khó'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-700 bg-slate-900/90 p-2.5 text-center text-xs">
        <div><div className="text-[10px] text-slate-400">Sinh lực Boss</div><div className="font-extrabold text-rose-300">{Math.round(diffCfg.hp * boss.hpMult)}</div></div>
        <div><div className="text-[10px] text-slate-400">Tấn công</div><div className="font-extrabold text-amber-300">{Math.round(diffCfg.atk * boss.atkMult)}</div></div>
        <div><div className="text-[10px] text-slate-400">Thưởng thắng</div><div className="font-extrabold text-emerald-300">+{diffCfg.rewardG} G · +{diffCfg.rewardFragments} mảnh</div></div>
      </div>
      <button
        type="button"
        disabled={!bossUnlocked}
        onClick={() => startBattle('BOSS_EVENT', boss.id, diff)}
        className="min-h-[48px] w-full rounded-xl bg-rose-500 font-bold text-white disabled:opacity-40"
      >
        {bossUnlocked ? 'Khiêu chiến Boss (0 ST)' : 'Chưa mở khóa (Cần vượt Ải 5)'}
      </button>

      <GameBottomSheet open={infoOpen} onClose={() => setInfoOpen(false)} title={`Boss Tháng ${boss.month} · ${boss.name}`}>
        <div className="space-y-3 text-xs">
          <div className="flex items-center gap-3 rounded-xl bg-slate-900/90 p-3">
            <img src={`/monthly_bosses/${bossDir}/character.png`} alt={boss.name} className="h-16 w-16 shrink-0 rounded-xl bg-slate-950 object-contain" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-extrabold text-amber-300">{boss.name} ({diffCfg.name})</div>
              <div className="mt-1 grid grid-cols-2 gap-1 text-[11px] text-slate-200">
                <span>HP: <strong>{Math.round(diffCfg.hp * boss.hpMult)}</strong></span>
                <span>ATK: <strong>{Math.round(diffCfg.atk * boss.atkMult)}</strong></span>
                <span>DEF: <strong>{diffCfg.def}</strong></span>
                <span>Giới hạn: <strong>{diffCfg.maxRounds} vòng</strong></span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">Kỹ năng Boss</div>
            {skills.map((sk) => (
              <div key={sk.name} className="rounded-xl border border-slate-700 bg-slate-900/80 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-white">{sk.name}</span>
                  <span className="shrink-0 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">{sk.tag}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-300">{sk.desc}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-2.5 text-[11px] text-amber-200">
            <strong>Phần thưởng ({diffCfg.name}):</strong> +{diffCfg.rewardG} G · +{diffCfg.rewardFragments} mảnh thẻ
            {diff === 'D3' && ` · Danh hiệu "${boss.hardTitle}"`}
          </div>
        </div>
      </GameBottomSheet>
    </div>
  );
}

export function AchievementsScreen() {
  const state = useGameStore();
  const { unlockedAchievements, claimFragmentAchievement } = state;
  const eligible = eligibleFragmentAchievements(state);
  return (
    <div className="space-y-2 pb-4">
      <SubScreenHeader title={`Thành tựu (${unlockedAchievements.length}/28)`} fallback="U04_HUB" />
      {GAME_CATALOG.achievements.achievements.map((a) => {
        const done = unlockedAchievements.includes(a.id);
        return (
          <div key={a.id} className={`flex items-center gap-3 rounded-xl border p-2.5 text-xs ${done ? 'border-amber-500/50 bg-amber-950/30' : 'border-slate-700 bg-slate-900/90'}`}>
            <img src={a.iconPath} alt={a.id} className="h-10 w-10 shrink-0 rounded-lg bg-slate-950 object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            <div className="min-w-0 flex-1">
              <div className="font-bold text-slate-100">{a.condition}</div>
              <div className="text-[11px] text-amber-300">
                {a.rewardG > 0 ? `+${a.rewardG} G ` : ''}{a.rewardFragments > 0 ? `+${a.rewardFragments} mảnh ` : ''}{a.title ? `· Danh hiệu: ${a.title}` : ''}
              </div>
            </div>
            {!done && eligible.includes(a.id) ? <button type="button" className="rpg-btn-primary min-h-[44px] shrink-0 px-3 text-xs" onClick={() => claimFragmentAchievement(a.id)}>Nhận</button> : <span className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold ${done ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-300'}`}>
              {done ? 'Đạt' : 'Chưa đạt'}
            </span>}
          </div>
        );
      })}
    </div>
  );
}

export function EndgameScreen({ mode }: { mode: 'TOWER' | 'WEEKLY' | 'LEADERBOARD' | 'INBOX' }) {
  const { rewardClaimIds, stageStars, startBattle, inboxItems, claimInboxItem, profile } = useGameStore();
  if (mode === 'TOWER') {
    const nextFloor = Math.min(10, towerProgress(rewardClaimIds) + 1);
    const towerUnlocked = profile.highestStageCleared >= 30;
    return (
      <div className="space-y-3">
        <SubScreenHeader title="Tháp Thử Thách (10 Tầng)" fallback="U04_HUB" />
        {!towerUnlocked && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-3 text-xs text-amber-200">
            🔒 Mở khóa sau khi hoàn thành <strong>Ải 30</strong> trong Chiến dịch (Hiện tại: Ải {profile.highestStageCleared}/30).
          </div>
        )}
        {GAME_CATALOG.endgame.tower.floors.map((fl) => (
          <div key={fl.floor} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-800/60 p-3 text-xs">
            <div>
              <div className="font-bold">Tầng {fl.floor} · Chiến thuật {fl.aiPattern}</div>
              <div className="text-slate-400">HP {fl.hp} · {rewardClaimIds.includes(`tower:${rewardPeriods().month}:${fl.floor}`) ? 'Đã nhận thưởng tháng này' : `Thưởng ${fl.rewardG} G${fl.rewardFragments ? ` + ${fl.rewardFragments} mảnh` : ''}`}</div>
            </div>
            <button type="button" disabled={fl.floor > nextFloor || !towerUnlocked} onClick={() => startBattle('TOWER', String(fl.floor), 'STANDARD')} className="min-h-[40px] rounded-xl bg-amber-500 px-3 font-bold text-slate-950 disabled:opacity-40">
              Đánh (10 ST)
            </button>
          </div>
        ))}
      </div>
    );
  }
  if (mode === 'WEEKLY') {
    return (
      <div className="space-y-3 pb-4">
        <SubScreenHeader title="Thử thách Tuần" fallback="U04_HUB" />
        <p className="text-[11px] text-slate-300">Mở sau Ải 15. Thắng lần đầu tuần: 150 G + 3 mảnh. Đánh lại không có thưởng. 10 ST/lượt.</p>
        {[currentWeeklyChallenge()].filter((w) => profile.highestStageCleared >= 15 && w.suggestedStages.some((stage) => stageStars[stage] !== undefined)).map((w) => (
          <div key={w.id} className="rounded-xl border border-slate-700 bg-slate-900/90 p-3 text-xs">
            <div className="font-extrabold text-amber-300">Luật tuần này · {w.name}</div>
            <div className="mt-1 text-slate-200">{w.rule.replace(/Shield/g, 'Khiên').replace(/NL/g, 'Năng lượng').replace(/random/g, 'ngẫu nhiên')}</div>
            <button type="button" onClick={() => startBattle('WEEKLY', w.id, 'STANDARD')} className="mt-2.5 min-h-[44px] w-full rounded-xl bg-emerald-500 px-3 font-bold text-slate-950">
              {rewardClaimIds.includes(`weekly:${rewardPeriods().week}`) ? 'Đã nhận thưởng · Đánh lại (10 ST)' : 'Tham gia (10 ST)'}
            </button>
          </div>
        ))}
        {(profile.highestStageCleared < 15 || !currentWeeklyChallenge().suggestedStages.some((stage) => stageStars[stage] !== undefined)) && <p className="text-xs text-amber-200">Cần vượt Ải 15 và ít nhất một ải gợi ý: {currentWeeklyChallenge().suggestedStages.join(', ')}.</p>}
      </div>
    );
  }
  if (mode === 'INBOX') {
    const { navigate } = useGameStore.getState();
    return (
      <div className="space-y-3">
        <SubScreenHeader title="Hộp nhận thưởng" fallback="U04_HUB" />
        {inboxItems.length === 0 ? (
          <div className="rpg-hud-bar space-y-2.5 p-5 text-center text-xs">
            <div className="text-3xl">✉️</div>
            <div className="text-sm font-extrabold text-amber-200">Hộp thư hiện đang trống</div>
            <p className="text-slate-300">
              Thưởng sự kiện, quà từ huấn luyện viên hoặc phần thưởng vượt giới hạn túi sẽ được gửi vào đây (lưu giữ 30 ngày).
            </p>
            <button type="button" onClick={() => navigate('U04_HUB')} className="rpg-btn-primary min-h-[44px] w-full text-xs">
              Về Võ đường
            </button>
          </div>
        ) : inboxItems.map((it) => (
          <div key={it.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-800/60 p-3 text-xs">
            <span>{it.itemId} × {it.quantity}</span>
            <button type="button" disabled={it.claimed} onClick={() => claimInboxItem(it.id)} className="min-h-[44px] rounded-lg bg-amber-500 px-3 font-bold text-slate-950 disabled:opacity-40">
              {it.claimed ? 'Đã nhận' : 'Nhận'}
            </button>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <SubScreenHeader title="Bảng xếp hạng" fallback="U04_HUB" />
      <p className="text-xs text-slate-400">Chỉ hiển thị ải đã vượt và tổng sao (tùy chọn tham gia). Không công khai điểm năng lực thật.</p>
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs">
        Bạn: Ải {profile.highestStageCleared} · {profile.leaderboardOptIn ? 'Đang tham gia' : 'Đang ẩn danh'}
      </div>
    </div>
  );
}

export function SettingsParentAdminScreen({ mode }: { mode: 'SETTINGS' | 'PLAYTIME' | 'PARENT' | 'ADMIN' }) {
  const { qualityTier, setQualityTier, reducedMotion, setReducedMotion, policy, gameplayUsedSec, screenUsedSec, updateParentPolicy, featureFlags, toggleFeatureFlag, navigate } = useGameStore();
  const [audioMuted, setAudioMuted] = useState(gameAudio.getSettings().muted);
  const [savedNotice, setSavedNotice] = useState(false);

  if (mode === 'PLAYTIME') {
    const playLimitMin = Math.floor(policy.dailyGameplayLimitSec / 60);
    const screenLimitMin = Math.floor(policy.dailyScreenLimitSec / 60);
    const playUsedMin = Math.floor(gameplayUsedSec / 60);
    const screenUsedMin = Math.floor(screenUsedSec / 60);
    const playRemain = Math.max(0, playLimitMin - playUsedMin);
    const screenRemain = Math.max(0, screenLimitMin - screenUsedMin);

    return (
      <div className="space-y-3" data-testid="playtime-screen">
        <SubScreenHeader title="Giới hạn thời gian chơi" fallback="U43_SETTINGS" />
        <div className="rpg-hud-bar space-y-3 p-3.5 text-xs">
          <div>
            <div className="flex justify-between font-bold">
              <span>Thời gian chơi trận hôm nay</span>
              <span className="text-emerald-300">Còn {playRemain}/{playLimitMin} phút</span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
              <div className="h-full bg-emerald-400" style={{ width: `${Math.min(100, (playRemain / Math.max(1, playLimitMin)) * 100)}%` }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between font-bold">
              <span>Tổng thời gian mở màn hình game</span>
              <span className="text-amber-300">Còn {screenRemain}/{screenLimitMin} phút</span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
              <div className="h-full bg-amber-400" style={{ width: `${Math.min(100, (screenRemain / Math.max(1, screenLimitMin)) * 100)}%` }} />
            </div>
          </div>
          <p className="text-[11px] text-slate-300">
            Thời lượng được đặt lại lúc 00:00 mỗi ngày. Phụ huynh có thể điều chỉnh trong mục Bảng điều khiển Phụ huynh.
          </p>
        </div>
      </div>
    );
  }

  if (mode === 'SETTINGS') {
    const { capabilities, isFullscreen, toolbarState, toggleFullscreen } = useGameImmersive();
    const TIER_LABELS: Record<'HIGH' | 'NORMAL' | 'LOW' | 'STATIC', string> = {
      HIGH: 'Cao',
      NORMAL: 'Chuẩn',
      LOW: 'Nhẹ',
      STATIC: 'Tĩnh',
    };
    return (
      <div className="space-y-3" data-testid="settings-screen">
        <SubScreenHeader title="Cài đặt & Trợ năng" fallback="U04_HUB" />
        <div className="space-y-2 rounded-2xl border border-slate-700 bg-slate-900/90 p-3 text-xs">
          <label className="flex min-h-[44px] items-center justify-between">
            <span>Tắt âm thanh</span>
            <input type="checkbox" checked={audioMuted} onChange={(e) => { setAudioMuted(e.target.checked); gameAudio.updateSettings({ muted: e.target.checked }); }} className="h-5 w-5" />
          </label>
          <label className="flex min-h-[44px] items-center justify-between">
            <span>Giảm chuyển động</span>
            <input type="checkbox" checked={reducedMotion} onChange={(e) => setReducedMotion(e.target.checked)} className="h-5 w-5" />
          </label>
          <div className="pt-1">
            <div className="mb-1 font-bold">Chất lượng đồ họa</div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['HIGH', 'NORMAL', 'LOW', 'STATIC'] as const).map((t) => (
                <button key={t} type="button" onClick={() => setQualityTier(t)} className={`min-h-[44px] rounded-lg border font-bold ${qualityTier === t ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-slate-700 bg-slate-900'}`}>
                  {TIER_LABELS[t]}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Chọn &ldquo;Nhẹ&rdquo; hoặc &ldquo;Tĩnh&rdquo; để tiết kiệm pin và mượt hơn trên máy cấu hình thấp.
            </p>
          </div>
          <div className="border-t border-slate-800 pt-2">
            <div className="flex min-w-0 flex-col items-stretch gap-2">
              <div className="min-w-0">
                <div className="font-bold text-slate-100">Thanh trình duyệt</div>
                <div className="text-[11px] text-slate-400">
                  {capabilities.supportsFullscreen && capabilities.strategy !== 'SAFE_VIEWPORT_ONLY'
                    ? isFullscreen
                      ? 'Đang ẩn thanh trình duyệt. Bạn có thể hiện lại bằng nút bên dưới.'
                      : 'Ẩn thanh trình duyệt bằng chế độ toàn màn hình để có thêm không gian chơi.'
                    : capabilities.isIOSWebKit
                      ? `Vuốt nhẹ màn hình để thu gọn thanh Safari (${toolbarState === 'COLLAPSED' ? 'đã thu gọn' : 'tự động thích ứng'}).`
                      : 'Tự động thích ứng theo khung nhìn trình duyệt.'}
                </div>
              </div>
              {capabilities.supportsFullscreen && capabilities.strategy !== 'SAFE_VIEWPORT_ONLY' && (
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label={isFullscreen ? 'Hiện thanh trình duyệt' : 'Ẩn thanh trình duyệt'}
                  aria-pressed={isFullscreen}
                  className="rpg-btn-secondary min-h-[44px] w-full whitespace-normal break-words px-3 py-2 text-xs"
                >
                  {isFullscreen ? 'Hiện thanh trình duyệt' : 'Ẩn thanh trình duyệt'}
                </button>
              )}
            </div>
          </div>
        </div>
        <button type="button" onClick={() => navigate('U44_PLAYTIME_LIMIT')} className="min-h-[44px] w-full rounded-xl bg-slate-800 text-xs font-bold">
          Xem giới hạn thời gian chơi ({Math.floor(policy.dailyGameplayLimitSec / 60)}/{Math.floor(policy.dailyScreenLimitSec / 60)} phút)
        </button>
        <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
          <button type="button" onClick={() => navigate('U46_PARENT_DASHBOARD')} className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 font-semibold text-slate-200">
            🛡️ Phụ huynh
          </button>
          <button type="button" onClick={() => navigate('U48_ADMIN')} className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 font-semibold text-slate-200">
            ⚙️ Quản trị
          </button>
        </div>
        <GameAccountActions />
      </div>
    );
  }

  if (mode === 'PARENT') {
    const playLimitMin = Math.floor(policy.dailyGameplayLimitSec / 60);
    const screenLimitMin = Math.floor(policy.dailyScreenLimitSec / 60);
    return (
      <div className="space-y-3" data-testid="parent-dashboard">
        <SubScreenHeader title="Bảng điều khiển Phụ huynh" fallback="U43_SETTINGS" />
        <div className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900/90 p-3 text-xs">
          <label className="flex min-h-[44px] items-center justify-between">
            <span>Cho phép chơi Game</span>
            <input type="checkbox" checked={policy.gameEnabled} onChange={(e) => { updateParentPolicy({ gameEnabled: e.target.checked }); setSavedNotice(true); }} className="h-5 w-5" />
          </label>
          <label className="flex min-h-[44px] items-center justify-between">
            <span>Đồng ý Camera AI (Vận động tại nhà)</span>
            <input type="checkbox" checked={policy.cameraConsentGranted} onChange={(e) => { updateParentPolicy({ cameraConsentGranted: e.target.checked }); setSavedNotice(true); }} className="h-5 w-5" />
          </label>
          <div>
            <div className="flex justify-between font-semibold">
              <span>Giới hạn gameplay/ngày (tối đa 20 phút)</span>
              <strong className="text-amber-300">{playLimitMin} phút</strong>
            </div>
            <input
              type="range"
              min={5}
              max={20}
              step={5}
              value={playLimitMin}
              onChange={(e) => { updateParentPolicy({ dailyGameplayLimitSec: Number(e.target.value) * 60 }); setSavedNotice(true); }}
              className="mt-1 w-full accent-amber-500"
            />
          </div>
          <div>
            <div className="flex justify-between font-semibold">
              <span>Giới hạn màn hình/ngày (tối đa 30 phút)</span>
              <strong className="text-amber-300">{screenLimitMin} phút</strong>
            </div>
            <input
              type="range"
              min={10}
              max={30}
              step={5}
              value={screenLimitMin}
              onChange={(e) => { updateParentPolicy({ dailyScreenLimitSec: Number(e.target.value) * 60 }); setSavedNotice(true); }}
              className="mt-1 w-full accent-amber-500"
            />
          </div>
          {savedNotice && (
            <div className="rounded-lg bg-emerald-950/70 px-3 py-1.5 text-center font-semibold text-emerald-300">
              ✓ Đã lưu thiết lập phụ huynh
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="admin-console">
      <SubScreenHeader title="Quản trị hệ thống" fallback="U43_SETTINGS" />
      <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-800/60 p-3 text-xs">
        <div className="text-slate-400">Dữ liệu phiên bản 6.0 · 36 thẻ · 30 ải · 12 Boss · 312 câu hỏi (Chờ duyệt)</div>
        {(['aiCameraEnabled', 'monthlyBossEnabled', 'towerEnabled', 'pvpP2Enabled'] as const).map((k) => (
          <label key={k} className="flex min-h-[44px] items-center justify-between">
            <span>{k}</span>
            <input type="checkbox" checked={featureFlags[k]} onChange={(e) => toggleFeatureFlag(k, e.target.checked)} className="h-5 w-5" />
          </label>
        ))}
      </div>
    </div>
  );
}
