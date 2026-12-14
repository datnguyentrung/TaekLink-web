import { useEffect, useRef, useState } from 'react';
import { gameAudio } from '../audio/GameAudioDirector';
import { GAME_CATALOG } from '../catalog';
import { JOURNEY_MODULES_V62, TRAINING_LABS_V62 } from '../guide/GuideDirector';
import { useGameStore } from '../state/useGameStore';
import { GameBottomSheet } from '../ui/GameBottomSheet';
import {
  IconBoss,
  IconCards,
  IconCrown,
  IconDeck,
  IconEquip,
  IconMail,
  IconShop,
  IconSpark,
  IconSwords,
  IconTower,
  IconTrophy,
} from '../ui/GameIcons';

export function WelcomeScreen() {
  const {
    profile,
    guide,
    setVisualId,
    acceptWelcomeNoCamera,
    openStarterGift,
    skipCoreTutorial,
    navigate,
  } = useGameStore();

  const isGiftStep = guide.coreState === 'ACTIVE' && guide.coreStepId === 'F62.02';

  if (isGiftStep) {
    return (
      <div className="space-y-4 py-3" data-testid="starter-gift-panel">
        <div className="rounded-2xl border border-amber-400/60 bg-gradient-to-br from-slate-800 to-slate-950 p-4 text-center shadow-xl">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/50 bg-amber-500/20 text-lg font-extrabold text-amber-300">
            🎁
          </div>
          <h1 className="text-lg font-extrabold text-amber-300">Quà khởi đầu</h1>
          <p className="mt-1 text-xs text-slate-200">
            Quà của bạn: Thiết Sơn, Minh Phong, 3 kỹ năng, 500 xu, 100 thể lực và 2 mảnh thẻ.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-left text-xs">
            <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-2.5">
              <div className="font-bold text-amber-200">2 Đồng hành</div>
              <div className="text-[11px] text-slate-300">Thiết Sơn (Hộ vệ) · Minh Phong (Tấn công)</div>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-2.5">
              <div className="font-bold text-sky-200">3 Kỹ năng</div>
              <div className="text-[11px] text-slate-300">Đá trước · Thủ thế · Hồi sức</div>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-2.5">
              <div className="font-bold text-emerald-300">500 Xu · 100 ST</div>
              <div className="text-[11px] text-slate-300">Tài nguyên thật trong game</div>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-2.5">
              <div className="font-bold text-purple-300">2 Mảnh thẻ</div>
              <div className="text-[11px] text-slate-300">Dùng để nâng cấp kỹ năng</div>
            </div>
          </div>
        </div>
        <button
          type="button"
          data-tutorial-anchor="starter.gift"
          data-testid="open-starter-gift-btn"
          onClick={openStarterGift}
          className="min-h-[48px] w-full rounded-xl bg-amber-500 font-extrabold text-slate-950"
        >
          Mở quà &amp; lập đội
        </button>
        <button
          type="button"
          onClick={skipCoreTutorial}
          className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-300"
        >
          Bỏ qua hướng dẫn
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 py-2" data-testid="welcome-screen">
      <div className="rounded-2xl border border-amber-500/40 bg-gradient-to-br from-slate-800 to-slate-900 p-4 text-center">
        <h1 className="text-xl font-extrabold text-amber-300">Chào mừng Chỉ huy!</h1>
        <p className="mt-1 text-xs text-slate-200">
          Bạn là Chỉ huy! Cùng TBot lập đội và thử một trận nhé.
        </p>
        <p className="mt-0.5 text-[11px] text-slate-400">Chọn ngoại hình (cùng sức mạnh chiến đấu):</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {(['P01', 'P02'] as const).map((vid) => (
            <button
              key={vid}
              type="button"
              onClick={() => setVisualId(vid)}
              className={`flex min-h-[110px] flex-col items-center justify-center rounded-xl border p-3 ${
                profile.visualId === vid ? 'border-amber-400 bg-amber-500/20' : 'border-slate-700 bg-slate-800/60'
              }`}
            >
              <img
                src={`/character/${vid === 'P01' ? 'p01_commander_male' : 'p02_commander_female'}/character.png`}
                alt={vid}
                className="h-14 w-14 object-contain"
              />
              <span className="mt-1.5 text-xs font-bold">{vid === 'P01' ? 'Chỉ huy Nam' : 'Chỉ huy Nữ'}</span>
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        data-tutorial-anchor="welcome.start"
        data-testid="welcome-start-btn"
        onClick={acceptWelcomeNoCamera}
        className="min-h-[48px] w-full rounded-xl bg-amber-500 font-extrabold text-slate-950"
      >
        Chơi không camera
      </button>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => navigate('U02_CONSENT')}
          className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-200"
        >
          Quyền phụ huynh
        </button>
        <button
          type="button"
          onClick={skipCoreTutorial}
          className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-300"
        >
          Bỏ qua hướng dẫn
        </button>
      </div>
    </div>
  );
}

export function ConsentScreen() {
  const { policy, updateParentPolicy, navigate } = useGameStore();
  return (
    <div className="space-y-4 py-2">
      <h2 className="text-lg font-extrabold">Quyền riêng tư &amp; Phụ huynh</h2>
      <div className="space-y-3 rounded-2xl border border-slate-700 bg-slate-800/70 p-4 text-xs text-slate-200">
        <p>• Game hoàn toàn miễn phí, không nạp tiền thật, không quảng cáo.</p>
        <p>• AI Camera mặc định <strong>TẮT</strong>. Khi chưa bật, em làm Quiz kiến thức để nhận đủ thưởng ngày.</p>
        <label className="flex min-h-[44px] items-center justify-between rounded-xl bg-slate-900 px-3 py-2">
          <span>Cho phép Camera AI vận động (Phụ huynh duyệt)</span>
          <input
            type="checkbox"
            checked={policy.cameraConsentGranted}
            onChange={(e) => updateParentPolicy({ cameraConsentGranted: e.target.checked })}
            className="h-5 w-5 accent-amber-500"
          />
        </label>
      </div>
      <button type="button" onClick={() => navigate('U03_TUTORIAL')} className="min-h-[48px] w-full rounded-xl bg-emerald-500 font-bold text-slate-950">
        Vào Hướng dẫn
      </button>
      <button type="button" onClick={() => navigate('U04_HUB')} className="min-h-[44px] w-full rounded-xl bg-slate-800 text-xs font-semibold">
        Bỏ qua vào Trang chủ
      </button>
    </div>
  );
}

export function TutorialScreen() {
  const { startBattle, completeTutorial } = useGameStore();
  return (
    <div className="space-y-4 py-4 text-center">
      <h2 className="text-lg font-extrabold text-amber-300">Hướng dẫn chiến đấu 4v1</h2>
      <p className="text-xs text-slate-300">Mỗi vòng có 3 NL và 3 thẻ bài. Chọn thẻ → gán vào võ sĩ → Khóa lượt! Không tốn ST.</p>
      <button
        type="button"
        onClick={() => startBattle('TUTORIAL', '1', 'STANDARD')}
        className="min-h-[48px] w-full rounded-xl bg-amber-500 font-bold text-slate-950"
      >
        Thử trận mẫu (300 HP)
      </button>
      <button type="button" onClick={completeTutorial} className="min-h-[44px] w-full rounded-xl bg-slate-800 text-xs font-semibold">
        Hoàn tất &amp; Mở Ải 1
      </button>
    </div>
  );
}

const LOBBY_SHOWCASE_CLIPS = [
  { prefix: 'front_kick', count: 5, cue: 'HIT_LIGHT', line: 'Hây da!' },
  { prefix: 'round_kick', count: 5, cue: 'SLASH', line: 'Sẵn sàng ra trận!' },
  { prefix: 'power_up', count: 4, cue: 'ACHIEVEMENT', line: 'Khí thế dâng trào!' },
  { prefix: 'cheer', count: 4, cue: 'UI_SELECT', line: 'Tập luyện mỗi ngày!' },
  { prefix: 'victory', count: 4, cue: 'ACHIEVEMENT', line: 'Quyết thắng!' },
  { prefix: 'combo', count: 5, cue: 'HIT_LIGHT', line: 'Liên hoàn cước!' },
] as const;

const LOBBY_IDLE_FLOURISHES = [
  { prefix: 'enter_guard', count: 4 },
  { prefix: 'cheer', count: 4 },
] as const;

const DOJO_EMBERS = [
  { left: '16%', delay: '0s', duration: '4.6s' },
  { left: '30%', delay: '1.1s', duration: '5.2s' },
  { left: '52%', delay: '0.5s', duration: '4.2s' },
  { left: '68%', delay: '1.8s', duration: '5.0s' },
  { left: '84%', delay: '0.8s', duration: '4.4s' },
];

export function GameHubScreen() {
  const {
    profile,
    dailyPoints,
    reducedMotion,
    qualityTier,
    guide,
    navigate,
    resumeCoreTutorial,
    dismissUnlockNotice,
    completeJourneyDemo,
    startLabBattle,
  } = useGameStore();
  const [journeyOpen, setJourneyOpen] = useState(false);
  const [journeyTab, setJourneyTab] = useState<'JOURNEY' | 'LAB'>('JOURNEY');

  const journeyDoneCount = Object.values(guide.journeyModules).filter(
    (st) => st === 'DONE' || st === 'DEMO_DONE',
  ).length;
  const activeNotice = guide.pendingUnlockNotices[0] ?? null;
  const nextStage = Math.min(30, profile.highestStageCleared + 1);
  const stInfo = GAME_CATALOG.campaign.stages.find((s) => s.stageNumber === nextStage);
  const charDir = profile.visualId === 'P02' ? 'p02_commander_female' : 'p01_commander_male';
  const fallbackImg = `/character/${charDir}/character.png`;

  const animateEnabled = !reducedMotion && qualityTier !== 'STATIC';
  const [activeClip, setActiveClip] = useState<{ prefix: string; count: number; isIdle: boolean }>({
    prefix: 'rowle',
    count: 4,
    isIdle: true,
  });
  const [frameIdx, setFrameIdx] = useState(1);
  const [imgFallback, setImgFallback] = useState(false);
  const [speechLine, setSpeechLine] = useState<string | null>(null);
  const speechTimerRef = useRef<number>(0);

  // Reset fallback when character changes
  useEffect(() => {
    setImgFallback(false);
    setActiveClip({ prefix: 'rowle', count: 4, isIdle: true });
    setFrameIdx(1);
  }, [charDir]);

  // Frame stepper for idle (240ms) and action showcase (110ms)
  useEffect(() => {
    if (!animateEnabled || imgFallback) return;
    const intervalMs = activeClip.isIdle ? 240 : 110;
    const timer = window.setInterval(() => {
      setFrameIdx((prev) => {
        if (prev >= activeClip.count) {
          if (!activeClip.isIdle) {
            setActiveClip({ prefix: 'rowle', count: 4, isIdle: true });
          }
          return 1;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [animateEnabled, imgFallback, activeClip]);

  // Autonomous periodic flourish every ~8s when idle
  useEffect(() => {
    if (!animateEnabled || imgFallback) return;
    const flourishTimer = window.setInterval(() => {
      setActiveClip((cur) => {
        if (!cur.isIdle) return cur;
        const pick = LOBBY_IDLE_FLOURISHES[Math.floor(Math.random() * LOBBY_IDLE_FLOURISHES.length)];
        setFrameIdx(1);
        return { prefix: pick.prefix, count: pick.count, isIdle: false };
      });
    }, 8000);
    return () => window.clearInterval(flourishTimer);
  }, [animateEnabled, imgFallback]);

  useEffect(() => {
    return () => window.clearTimeout(speechTimerRef.current);
  }, []);

  const handleCommanderTap = () => {
    gameAudio.unlockOnGesture();
    const pick = LOBBY_SHOWCASE_CLIPS[Math.floor(Math.random() * LOBBY_SHOWCASE_CLIPS.length)];
    gameAudio.playCue(pick.cue);
    setSpeechLine(pick.line);
    window.clearTimeout(speechTimerRef.current);
    speechTimerRef.current = window.setTimeout(() => setSpeechLine(null), 1900);
    if (animateEnabled && !imgFallback) {
      setFrameIdx(1);
      setActiveClip({ prefix: pick.prefix, count: pick.count, isIdle: false });
    }
  };

  const cmdImg =
    !animateEnabled || imgFallback
      ? fallbackImg
      : `/character/${charDir}/actions/${activeClip.prefix}(${Math.min(frameIdx, activeClip.count)}).svg`;

  return (
    <div className="rpg-hub-shell flex h-full flex-col justify-between px-2.5 pb-1.5 pt-1" data-testid="game-hub">
      {/* Open Dojo Scene Stage (flex-1, zero scroll) */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-between py-1">
        <div className="rpg-pill z-10 px-5 py-1 text-xs font-extrabold tracking-wider text-amber-200">
          VÕ ĐƯỜNG
        </div>

        {/* Compact 320x500 Horizontal Quick-Access Strip (hidden on normal height) */}
        <div className="rpg-hub-compact-strip z-20 w-full grid-cols-6 gap-1 pt-1">
          {[
            { id: 'U45_INBOX', label: 'Hộp thư', Icon: IconMail },
            { id: 'U42_WEEKLY', label: 'Sự kiện', Icon: IconSpark },
            { id: 'U38_MONTHLY_BOSS', label: 'Boss', Icon: IconBoss },
            { id: 'U39_ACHIEVEMENTS', label: 'Thành tựu', Icon: IconTrophy },
            { id: 'U40_LEADERBOARD', label: 'Xếp hạng', Icon: IconCrown },
            { id: 'U41_TOWER', label: 'Tháp', Icon: IconTower },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id as Parameters<typeof navigate>[0])}
              className="rpg-side-btn flex min-h-[44px] flex-col items-center justify-center p-1 text-[9px] font-bold text-amber-100"
              aria-label={label}
            >
              <span className="text-amber-300"><Icon size={16} /></span>
              <span className="mt-0.5 truncate">{label}</span>
            </button>
          ))}
        </div>

        {/* Left Floating Rail (3 items, hidden on compact 320x500) */}
        <div className="rpg-hub-side-rail pointer-events-auto absolute z-20 flex flex-col gap-2" style={{ left: 2, top: 38 }}>
          {[
            { id: 'U45_INBOX', label: 'Hộp thư', Icon: IconMail },
            { id: 'U42_WEEKLY', label: 'Sự kiện', Icon: IconSpark },
            { id: 'U38_MONTHLY_BOSS', label: 'Boss tháng', Icon: IconBoss },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id as Parameters<typeof navigate>[0])}
              className="rpg-side-btn flex flex-col items-center justify-center p-1 text-[10px] font-bold text-amber-100"
              style={{ width: 62, minHeight: 54 }}
            >
              <span className="text-amber-300"><Icon size={20} /></span>
              <span className="mt-0.5 truncate">{label}</span>
            </button>
          ))}
        </div>

        {/* Right Floating Rail (3 items, hidden on compact 320x500) */}
        <div className="rpg-hub-side-rail pointer-events-auto absolute z-20 flex flex-col gap-2" style={{ right: 2, top: 38 }}>
          {[
            { id: 'U39_ACHIEVEMENTS', label: 'Thành tựu', Icon: IconTrophy },
            { id: 'U40_LEADERBOARD', label: 'Xếp hạng', Icon: IconCrown },
            { id: 'U41_TOWER', label: 'Leo tháp', Icon: IconTower },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id as Parameters<typeof navigate>[0])}
              className="rpg-side-btn flex flex-col items-center justify-center p-1 text-[10px] font-bold text-amber-100"
              style={{ width: 62, minHeight: 54 }}
            >
              <span className="text-amber-300"><Icon size={20} /></span>
              <span className="mt-0.5 truncate">{label}</span>
            </button>
          ))}
        </div>

        {/* Ambient Dojo Spirit Embers */}
        {animateEnabled && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            {DOJO_EMBERS.map((e, i) => (
              <span
                key={i}
                className="rpg-dojo-ember"
                style={{ left: e.left, animationDelay: e.delay, animationDuration: e.duration }}
              />
            ))}
          </div>
        )}

        {/* Commander Standing Directly in Dojo Space (Tap to Emote) */}
        <div className="relative mt-auto flex min-h-0 w-full flex-1 flex-col items-center justify-end pb-1">
          <div className="relative flex min-h-0 w-full flex-1 flex-col items-center justify-end">
            {speechLine && (
              <div className="rpg-hero-bubble pointer-events-none z-20 mb-1" role="status">
                {speechLine}
              </div>
            )}
            <div
              aria-hidden="true"
              className={animateEnabled ? 'rpg-dojo-aura' : ''}
              style={{
                width: 132,
                height: 22,
                borderRadius: '9999px',
                background: 'radial-gradient(ellipse at center, rgba(251,191,36,0.34) 0%, rgba(2,6,23,0.78) 55%, rgba(2,6,23,0) 78%)',
                position: 'absolute',
                bottom: 2,
              }}
            />
            <button
              type="button"
              onClick={handleCommanderTap}
              aria-label="Chạm Chỉ huy để tương tác"
              className="pointer-events-auto relative z-10 flex h-full w-full items-end justify-center bg-transparent"
              style={{ maxWidth: '64%' }}
            >
              <img
                src={cmdImg}
                alt="Chỉ huy"
                onError={() => setImgFallback(true)}
                className="object-contain"
                style={{
                  height: 'clamp(110px, 24dvh, 190px)',
                  maxHeight: 'calc(100% - 12px)',
                  width: 'auto',
                  filter: 'drop-shadow(0 10px 18px rgba(2, 6, 23, 0.72))',
                }}
              />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="rpg-pill pointer-events-none relative z-10 mt-1 shrink-0 px-3 py-0.5 text-[11px] font-extrabold text-amber-200">
              Võ sinh · Lv.{profile.accountLevel}
            </div>
            <button
              type="button"
              data-testid="hub-journey-btn"
              onClick={() => setJourneyOpen(true)}
              className="rpg-pill pointer-events-auto relative z-10 mt-1 shrink-0 border-emerald-400/50 bg-emerald-950/80 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200"
            >
              Tân thủ {journeyDoneCount}/6
            </button>
          </div>
          {guide.coreState === 'PAUSED' && (
            <button
              type="button"
              onClick={resumeCoreTutorial}
              className="pointer-events-auto relative z-10 mt-1 rounded-full border border-amber-400/60 bg-amber-500/20 px-3 py-0.5 text-[10px] font-bold text-amber-200"
            >
              Tiếp tục hướng dẫn ({guide.coreStepId})
            </button>
          )}
        </div>
      </div>

      {/* Bottom Action & Inventory Dock */}
      <div className="z-10 shrink-0 space-y-2">
        {/* 4 Compact Inventory Buttons */}
        <div className="grid grid-cols-4 gap-1.5 text-xs">
          {[
            { id: 'U18_CARDS', label: 'Kho thẻ', Icon: IconCards },
            { id: 'U20_DECK_BUILDER', label: 'Bộ bài', Icon: IconDeck },
            { id: 'U21_EQUIPMENT', label: 'Trang bị', Icon: IconEquip },
            { id: 'U35_SHOP', label: 'Cửa hàng', Icon: IconShop },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id as Parameters<typeof navigate>[0])}
              className="rpg-btn-secondary flex min-h-[54px] flex-col items-center justify-center gap-1 p-1 text-[11px] font-bold text-slate-100"
            >
              <span className="text-amber-300"><Icon size={18} /></span>
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {/* Next Journey Card */}
        <div className="rpg-hud-bar p-2.5">
          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-300">
            <span className="font-extrabold uppercase tracking-wider text-amber-300">Hành trình tiếp theo</span>
            <span className="truncate">{stInfo?.tacticalHint}</span>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-extrabold text-white">
                Ải {nextStage} · {stInfo?.enemyName ?? 'Hoàn tất'}
              </h1>
              <button
                type="button"
                onClick={() => navigate('U27_BATTLE_PREP', { stageNumber: nextStage })}
                className={`rpg-btn-primary mt-1.5 flex min-h-[44px] w-full items-center justify-center gap-1.5 px-3 text-sm ${animateEnabled ? 'rpg-cta-shimmer' : ''}`}
              >
                <IconSwords size={16} />
                <span>CHIẾN ĐẤU</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => navigate('U05_MISSIONS')}
              className="rpg-btn-secondary flex min-h-[58px] shrink-0 flex-col items-center justify-center px-3 text-xs"
            >
              <span className="font-extrabold text-emerald-300">{dailyPoints}/100</span>
              <span className="text-[10px] text-slate-200">Nhiệm vụ</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hành trình tân thủ (J01–J06) & Phòng tập (LAB) Sheet */}
      <GameBottomSheet
        open={journeyOpen}
        onClose={() => setJourneyOpen(false)}
        title="Hành trình tân thủ & Phòng tập"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setJourneyTab('JOURNEY')}
              className={`min-h-[40px] rounded-xl text-xs font-bold ${
                journeyTab === 'JOURNEY' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-200'
              }`}
            >
              Hành trình ({journeyDoneCount}/6)
            </button>
            <button
              type="button"
              onClick={() => setJourneyTab('LAB')}
              className={`min-h-[40px] rounded-xl text-xs font-bold ${
                journeyTab === 'LAB' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-200'
              }`}
            >
              Phòng tập ({TRAINING_LABS_V62.length})
            </button>
          </div>

          {journeyTab === 'JOURNEY' ? (
            <div className="space-y-2">
              {journeyDoneCount >= 6 && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-2.5 text-xs font-bold text-emerald-200">
                  Bạn đã khám phá các cơ chế cơ bản!
                </div>
              )}
              {JOURNEY_MODULES_V62.map((mod) => {
                const st = guide.journeyModules[mod.id];
                return (
                  <div key={mod.id} className="rounded-xl border border-slate-700 bg-slate-900/90 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-amber-200">{mod.id} · {mod.title}</span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        st === 'DONE'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : st === 'DEMO_DONE'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-slate-800 text-slate-400'
                      }`}>
                        {st === 'DONE' ? 'Đã thực hiện' : st === 'DEMO_DONE' ? 'Đã tập mẫu' : 'Chưa xong'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-300">{mod.desc}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setJourneyOpen(false);
                          navigate(mod.screenId as Parameters<typeof navigate>[0]);
                        }}
                        className="min-h-[36px] rounded-lg bg-amber-500 px-3 text-[11px] font-bold text-slate-950"
                      >
                        {mod.ctaLabel}
                      </button>
                      {mod.demoAvailable && mod.id !== 'J01' && mod.id !== 'J02' && (
                        <button
                          type="button"
                          onClick={() => completeJourneyDemo(mod.id as 'J03' | 'J04' | 'J05' | 'J06')}
                          className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-800 px-3 text-[11px] font-semibold text-slate-200"
                        >
                          Tập mẫu (0 G)
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-400">
                Phòng tập miễn phí: 0 ST, không đổi vật phẩm thật, thực hành 1 hành động cốt lõi.
              </p>
              {TRAINING_LABS_V62.map((lab) => {
                const done = guide.mastery[lab.id] === 'DEMO_PRACTICED' || guide.mastery[lab.id] === 'PRACTICED';
                return (
                  <div key={lab.id} className="rounded-xl border border-slate-700 bg-slate-900/90 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-sky-200">{lab.title}</span>
                      {done && <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">Đã tập</span>}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-300">{lab.desc}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setJourneyOpen(false);
                        startLabBattle(lab.id);
                      }}
                      className="mt-2 min-h-[36px] rounded-lg bg-sky-500 px-3 text-[11px] font-bold text-slate-950"
                    >
                      Tập thử miễn phí
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </GameBottomSheet>

      {/* Batched Unlock Notice Sheet */}
      <GameBottomSheet
        open={Boolean(activeNotice)}
        onClose={() => activeNotice && dismissUnlockNotice(activeNotice.noticeId)}
        title="Tính năng mới đã mở"
      >
        {activeNotice && (
          <div className="space-y-3">
            <h3 className="text-sm font-extrabold text-amber-300">{activeNotice.title}</h3>
            <p className="text-xs text-slate-200">{activeNotice.description}</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  dismissUnlockNotice(activeNotice.noticeId);
                  navigate(activeNotice.ctaScreen as Parameters<typeof navigate>[0]);
                }}
                className="min-h-[44px] flex-1 rounded-xl bg-amber-500 text-xs font-extrabold text-slate-950"
              >
                {activeNotice.ctaLabel}
              </button>
              <button
                type="button"
                onClick={() => dismissUnlockNotice(activeNotice.noticeId)}
                className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 px-4 text-xs font-semibold text-slate-200"
              >
                Để sau
              </button>
            </div>
          </div>
        )}
      </GameBottomSheet>
    </div>
  );
}
