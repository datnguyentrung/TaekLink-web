import { RewardCeremony } from '../components/RewardCeremony';
import { getTutorialPlan } from '../guide/TutorialEngine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getEnemyBaseDir, getEnemySkills, getVictoryBgUri } from '../assets/scene-registry';
import { CARDS_BY_ID, COMPANIONS_BY_ID, GAME_CATALOG } from '../catalog';
import { summarizeCardEffects } from '../catalog/card-effects';
import { BattleCardDetailSheet } from '../components/BattleCardDetailSheet';
import { SubScreenHeader } from '../components/SubScreenHeader';
import type { HandSlot } from '../contracts/game.types';
import { getEncounterHintCopy } from '../guide/GuideDirector';
import { validateDeckV62 } from '../progression/deck-rules.v62';
import { PixiBattleArena, type ActorScreenLayout, type ActorSelectionState } from '../rendering/PixiBattleArena';
import { useGameStore } from '../state/useGameStore';
import { GameBottomSheet } from '../ui/GameBottomSheet';
import { IconStar, IconSwords } from '../ui/GameIcons';

export function BattlePrepScreen() {
  const {
    screenParams,
    stamina,
    stageStars,
    reducedMotion,
    decks,
    activeDeckIndex,
    ownedCards,
    profile,
    startVersion,
    startBattle,
    navigate,
  } = useGameStore();
  const activeDeck = decks.find((d) => d.presetIndex === activeDeckIndex) ?? decks[0];
  const deckCheck = validateDeckV62(activeDeck.cardIds, ownedCards, profile.highestStageCleared, startVersion === 'V60');
  const stageNum = Number(screenParams.stageNumber ?? 1);
  const stage = GAME_CATALOG.campaign.stages.find((s) => s.stageNumber === stageNum) ?? GAME_CATALOG.campaign.stages[0];
  const chapter = GAME_CATALOG.campaign.chapters.find((c) => c.id === stage.chapterId);
  const [difficulty, setDifficulty] = useState<'STANDARD' | 'FRIENDLY'>('STANDARD');
  const [infoOpen, setInfoOpen] = useState(false);
  const [idleFrame, setIdleFrame] = useState(1);
  const [idleFallback, setIdleFallback] = useState(false);

  const enemyDir = getEnemyBaseDir(stage.enemyId);
  const stars = stageStars[stage.stageNumber] ?? 0;

  useEffect(() => {
    setIdleFallback(false);
    if (reducedMotion) {
      setIdleFrame(1);
      return;
    }
    const timer = window.setInterval(() => {
      setIdleFrame((f) => (f % 4) + 1);
    }, 260);
    return () => window.clearInterval(timer);
  }, [reducedMotion, stage.enemyId]);

  const enemySpriteSrc = idleFallback
    ? `${enemyDir}/character.png`
    : `${enemyDir}/actions/idle(${idleFrame}).png`;
  const skills = getEnemySkills(stage.aiPattern, stage.isChapterBoss, stage.tacticalHint);

  return (
    <div className="flex h-full flex-col justify-between gap-2.5 pb-2">
      <SubScreenHeader
        title={`Ải ${stage.stageNumber} · ${chapter?.name.replace(/^Chương \d+ · /, '') ?? ''}`}
        fallback="U26_STAGE_LIST"
        rightSlot={<span className="text-xs font-extrabold text-emerald-300">{stamina}/100 ST</span>}
      />

      {/* Enemy Showcase Pedestal */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center text-center">
        <h2 className="text-xl font-extrabold uppercase tracking-wider text-amber-200">{stage.enemyName}</h2>
        <div className="mt-0.5 text-sm font-bold text-amber-400">
          {'★'.repeat(stars)}{'☆'.repeat(3 - stars)}
        </div>

        <div className="relative mt-2 flex flex-col items-center">
          <div
            aria-hidden="true"
            style={{
              width: 150,
              maxWidth: '100%',
              height: 36,
              borderRadius: '9999px',
              border: '2px solid rgba(212, 175, 55, 0.5)',
              background: 'radial-gradient(ellipse at center, rgba(16,40,44,0.85) 0%, rgba(6,16,22,0.5) 75%)',
              position: 'absolute',
              bottom: 6,
            }}
          />
          <img
            src={enemySpriteSrc}
            alt={stage.enemyName}
            onError={() => setIdleFallback(true)}
            className="relative z-10 object-contain"
            style={{ height: 'clamp(112px, 22dvh, 160px)', width: 'auto' }}
          />
        </div>

        <div className="relative z-10 mt-1 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setInfoOpen(true)}
            className="rpg-pill px-4 py-1 text-[11px] font-extrabold text-amber-200"
          >
            {stage.isChapterBoss ? 'BOSS' : 'ĐỐI THỦ'} · {stage.enemyName}
          </button>
          <button
            type="button"
            onClick={() => setInfoOpen(true)}
            className="rpg-btn-secondary min-h-[36px] px-3 text-[11px]"
          >
            Kỹ năng &amp; Thông tin
          </button>
        </div>
      </div>

      {/* Tactical Stats & Start CTA */}
      <div className="rpg-hud-bar shrink-0 space-y-2.5 p-3">
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-xl bg-slate-900/85 p-2">
            <div className="text-[10px] text-slate-400">Sinh lực</div>
            <div className="text-sm font-extrabold text-rose-300">{difficulty === 'FRIENDLY' ? Math.floor(stage.hp * 0.82) : stage.hp}</div>
          </div>
          <div className="rounded-xl bg-slate-900/85 p-2">
            <div className="text-[10px] text-slate-400">Tấn công</div>
            <div className="text-sm font-extrabold text-amber-300">{difficulty === 'FRIENDLY' ? Math.floor(stage.atk * 0.85) : stage.atk}</div>
          </div>
          <div className="rounded-xl bg-slate-900/85 p-2">
            <div className="text-[10px] text-slate-400">Thể lực</div>
            <div className="text-sm font-extrabold text-cyan-300">{stage.stCost} ST</div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 px-3 py-2 text-xs">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">Gợi ý chiến thuật</div>
          <div className="mt-0.5 text-slate-200">{stage.tacticalHint}</div>
        </div>

        <div>
          <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-300">Chế độ chiến đấu</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-tutorial-anchor="prep.difficulty.STANDARD"
              onClick={() => setDifficulty('STANDARD')}
              className={`min-h-[44px] rounded-xl border px-2 text-xs font-bold ${
                difficulty === 'STANDARD'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              Chuẩn · 1–3 ★
            </button>
            <button
              type="button"
              data-tutorial-anchor="prep.difficulty.FRIENDLY"
              onClick={() => setDifficulty('FRIENDLY')}
              className={`min-h-[44px] rounded-xl border px-2 text-xs font-bold ${
                difficulty === 'FRIENDLY'
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              Trợ giúp (Dễ hơn)
            </button>
          </div>
          <div
            data-testid="stage-star-criteria"
            className="mt-2 rounded-xl border border-slate-700/70 bg-slate-900/75 px-3 py-2 text-[11px]"
          >
            {difficulty === 'STANDARD' ? (
              <div className="space-y-0.5 text-slate-200">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  Điều kiện đạt sao
                </div>
                <div>★1: Chiến thắng ải</div>
                <div>★2: Không có đồng đội bị hạ gục</div>
                <div>★3: Thắng trong ≤ {stage.isChapterBoss ? 10 : 8} vòng</div>
              </div>
            ) : (
              <div className="text-emerald-300">
                Chế độ Trợ giúp không chấm sao (chỉ mở khóa ải tiếp theo). Chọn chế độ Chuẩn để nhận 1–3 ★.
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => navigate('U14_FORMATION')} className="rpg-btn-secondary min-h-[40px] text-xs">
            Đổi đội hình
          </button>
          <button type="button" onClick={() => navigate('U20_DECK_BUILDER')} className="rpg-btn-secondary min-h-[40px] text-xs">
            Đổi bộ bài
          </button>
        </div>

        {!deckCheck.valid ? (
          <div className="space-y-2 rounded-xl border border-rose-500/50 bg-rose-950/60 p-2.5 text-xs">
            <div className="font-bold text-rose-200">{deckCheck.error}</div>
            <button
              type="button"
              onClick={() => navigate('U20_DECK_BUILDER')}
              className="min-h-[44px] w-full rounded-xl bg-amber-500 font-extrabold text-slate-950"
            >
              Bổ sung thẻ ({activeDeck.cardIds.length}/{deckCheck.rule.minCards})
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-tutorial-anchor="battlePrep.start"
            data-testid="battle-prep-start-btn"
            onClick={() => startBattle('CAMPAIGN', String(stage.stageNumber), difficulty)}
            className="rpg-btn-primary flex min-h-[48px] w-full flex-col items-center justify-center py-1"
          >
            <span className="flex items-center gap-1.5 text-sm font-extrabold">
              <IconSwords size={16} /> VÀO TRẬN
            </span>
            <span className="text-[10px] font-semibold">Tiêu hao {stage.stCost} ST</span>
          </button>
        )}
      </div>

      <GameBottomSheet
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        title={`Thông tin ${stage.isChapterBoss ? 'Boss' : 'đối thủ'} · ${stage.enemyName}`}
      >
        <div className="space-y-3 text-xs">
          <div className="flex items-center gap-3 rounded-xl bg-slate-900/90 p-3">
            <img src={`${enemyDir}/character.png`} alt={stage.enemyName} className="h-16 w-16 shrink-0 rounded-xl bg-slate-950 object-contain" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-extrabold text-amber-300">{stage.enemyName}</div>
              <div className="mt-1 grid grid-cols-2 gap-1 text-[11px] text-slate-200">
                <span>HP: <strong>{difficulty === 'FRIENDLY' ? Math.floor(stage.hp * 0.82) : stage.hp}</strong></span>
                <span>ATK: <strong>{difficulty === 'FRIENDLY' ? Math.floor(stage.atk * 0.85) : stage.atk}</strong></span>
                <span>DEF: <strong>{difficulty === 'FRIENDLY' ? Math.floor(stage.def * 0.9) : stage.def}</strong></span>
                <span>Giới hạn: <strong>{stage.maxRounds} vòng</strong></span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">Kỹ năng &amp; Hành vi</div>
            {skills.map((sk) => (
              <div key={sk.name} className="rounded-xl border border-slate-700 bg-slate-900/80 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-white">{sk.name}</span>
                  <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">{sk.tag}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-300">{sk.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </GameBottomSheet>
    </div>
  );
}

export function BattleScreen() {
  const {
    presentationBattle,
    authoritativeBattle,
    pendingEvents,
    isResolvingPresentation,
    selectedHandSlotId,
    playbackRate,
    qualityTier,
    reducedMotion,
    screenParams,
    guide,
    selectHandSlot,
    unassignCard,
    rerollHand,
    lockTurn,
    setPlaybackRate,
    finishPresentationDrain,
    pauseBattle,
    dismissBattleHint,
  } = useGameStore();

  const hostRef = useRef<HTMLDivElement | null>(null);
  const arenaRef = useRef<PixiBattleArena | null>(null);
  const [isArenaReady, setIsArenaReady] = useState(false);
  const [arenaAttempt, setArenaAttempt] = useState(0);
  const [arenaInitError, setArenaInitError] = useState(false);
  useEffect(() => {
    const retry = () => setArenaAttempt(n => n+1);
    window.addEventListener('game:retry-arena',retry);
    return () => window.removeEventListener('game:retry-arena',retry);
  }, []);
  const [actorLayouts, setActorLayouts] = useState<ActorScreenLayout[]>([]);
  const [arenaSize, setArenaSize] = useState({ w: 360, h: 240 });
  const [inspectedHandSlotId, setInspectedHandSlotId] = useState<string | null>(null);
  const [pressingHandSlotId, setPressingHandSlotId] = useState<string | null>(null);
  const [arenaHint, setArenaHint] = useState<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef<string | null>(null);

  const stageNum = Number(screenParams.stageNumber ?? 1);
  const chapterId =
    presentationBattle?.mode === 'BOSS_EVENT' || presentationBattle?.mode === 'TOWER'
      ? 'CH03'
      : stageNum <= 10
        ? 'CH01'
        : stageNum <= 20
          ? 'CH02'
          : 'CH03';

  const handleArenaActorInteract = (slot: number) => {
    const st = useGameStore.getState();
    const curBattle = st.presentationBattle;
    if (!curBattle || st.isResolvingPresentation) return;
    const assigned = curBattle.plan.find((p) => p.actorSlot === slot);
    if (assigned) {
      st.unassignCard(assigned.handSlotId);
      setArenaHint(null);
      return;
    }
    if (st.selectedHandSlotId) {
      const enemyUnit = curBattle.units.find((u) => !u.isPlayer);
      st.assignCardToActor(slot, enemyUnit?.slot ?? 99);
      setArenaHint(null);
      return;
    }
    setArenaHint('Chọn 1 thẻ bên dưới rồi chạm võ sĩ để gán');
  };

  useEffect(() => {
    if (!arenaHint) return;
    const timer = window.setTimeout(() => setArenaHint(null), 2600);
    return () => window.clearTimeout(timer);
  }, [arenaHint]);

  useEffect(() => {
    if (selectedHandSlotId) setArenaHint(null);
  }, [selectedHandSlotId]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!hostRef.current || !presentationBattle) return;
    let cancelled = false;
    setIsArenaReady(false);
    setArenaInitError(false);
    const hostEl = hostRef.current;
    const arena = new PixiBattleArena(hostEl, {
      qualityTier,
      reducedMotion,
      chapterId,
      onPresentationIdle: () => useGameStore.getState().finishPresentationDrain(),
      onActorClick: (slot) => handleArenaActorInteract(slot),
      onActorLayoutChange: (layouts) => {
        if (cancelled) return;
        setActorLayouts(layouts);
        setArenaSize({
          w: hostEl.clientWidth || 360,
          h: hostEl.clientHeight || 240,
        });
      },
    });
    arenaRef.current = arena;
    void arena.init(presentationBattle).then(() => {
      if (!cancelled) setIsArenaReady(true);
    }).catch(() => { if (!cancelled) setArenaInitError(true); });

    const onResize = () => arena.resize();
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => arena.resize()) : null;
    ro?.observe(hostEl);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      arena.destroy();
      arenaRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presentationBattle?.battleId, arenaAttempt]);

  useEffect(() => {
    if (isArenaReady && arenaRef.current && pendingEvents.length > 0 && authoritativeBattle) {
      arenaRef.current.enqueueServerEvents(authoritativeBattle.battleId, pendingEvents, authoritativeBattle);
    }
  }, [pendingEvents, authoritativeBattle, isArenaReady]);

  useEffect(() => {
    arenaRef.current?.setPlaybackRate(playbackRate);
  }, [playbackRate]);

  const battle = presentationBattle;
  const spentNl = battle ? battle.plan.reduce((s, p) => s + (battle.hand.find((h) => h.handSlotId === p.handSlotId)?.costNl ?? 0), 0) : 0;
  const remainingNl = battle ? battle.energyNl - spentNl : 0;
  const players = useMemo(() => (battle ? battle.units.filter((u) => u.isPlayer) : []), [battle]);
  const selectedHandSlot: HandSlot | undefined = useMemo(
    () => (battle && selectedHandSlotId ? battle.hand.find((h) => h.handSlotId === selectedHandSlotId) : undefined),
    [battle, selectedHandSlotId]
  );

  const actorSelectionStates = useMemo<Record<number, ActorSelectionState>>(() => {
    const states: Record<number, ActorSelectionState> = {};
    if (!battle) return states;
    const selectedCard = selectedHandSlot ? CARDS_BY_ID.get(selectedHandSlot.cardId) : undefined;
    for (const u of players) {
      if (!u.alive) {
        states[u.slot] = 'KO';
        continue;
      }
      const assigned = battle.plan.some((p) => p.actorSlot === u.slot);
      if (assigned) {
        states[u.slot] = 'ASSIGNED';
        continue;
      }
      if (selectedHandSlot) {
        const eligible = remainingNl >= selectedHandSlot.costNl && !(selectedCard?.commanderOnly && !u.isCommander);
        states[u.slot] = eligible ? 'READY' : 'INELIGIBLE';
      } else {
        states[u.slot] = 'IDLE';
      }
    }
    return states;
  }, [battle, players, selectedHandSlot, remainingNl]);

  useEffect(() => {
    if (!isArenaReady) return;
    arenaRef.current?.setSelectionStates(actorSelectionStates, isResolvingPresentation);
  }, [isArenaReady, actorSelectionStates, isResolvingPresentation]);

  if (!battle) return null;
  const enemy = battle.units.find((u) => !u.isPlayer);
  const intentTarget = battle.units.find((u) => u.slot === (battle.enemyIntent.targetSlot ?? 0));
  const selectedCard = selectedHandSlot ? CARDS_BY_ID.get(selectedHandSlot.cardId) : undefined;
  const selectedSummary = selectedCard && selectedHandSlot ? summarizeCardEffects(selectedCard, selectedHandSlot.level)[0] : null;
  const inspectedHandSlot = inspectedHandSlotId ? battle.hand.find((h) => h.handSlotId === inspectedHandSlotId) ?? null : null;
  const inspectedPlan = inspectedHandSlot ? battle.plan.find((p) => p.handSlotId === inspectedHandSlot.handSlotId) : undefined;
  const inspectedHeroName = inspectedPlan ? players.find((u) => u.slot === inspectedPlan.actorSlot)?.name : undefined;

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
    setPressingHandSlotId(null);
  };

  const startLongPress = (handSlotId: string, clientX: number, clientY: number) => {
    if (getTutorialPlan(useGameStore.getState())) return;
    cancelLongPress();
    longPressStartRef.current = { x: clientX, y: clientY };
    setPressingHandSlotId(handSlotId);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = handSlotId;
      setPressingHandSlotId(null);
      setInspectedHandSlotId(handSlotId);
      longPressTimerRef.current = null;
    }, 380);
  };

  const moveLongPress = (clientX: number, clientY: number) => {
    if (!longPressStartRef.current) return;
    const dx = clientX - longPressStartRef.current.x;
    const dy = clientY - longPressStartRef.current.y;
    if (Math.hypot(dx, dy) > 10) {
      cancelLongPress();
    }
  };

  const catBadgeColor = (cat?: string) => {
    switch (cat) {
      case 'T': return '#dc2626';
      case 'P': return '#2563eb';
      case 'H': return '#16a34a';
      case 'S': return '#7c3aed';
      default: return '#d97706';
    }
  };

  return (
    <div className="rpg-battle-shell flex h-full flex-col justify-between" data-testid="battle-screen">
      {/* Ornate Jade-Gold Header */}
      <div className="flex min-h-[48px] shrink-0 items-center justify-between px-2.5 py-1 text-xs">
        <button type="button" data-tutorial-anchor="battle.pause" onClick={pauseBattle} className="rpg-pill flex min-h-[44px] items-center gap-1 px-3 text-xs font-bold" aria-label="Tạm dừng">
          ⏸ Tạm dừng
        </button>
        <div className="rpg-round-crest text-xs">Vòng {battle.round}/{battle.maxRounds}</div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPlaybackRate(playbackRate === 1 ? 2 : 1)}
            className="rpg-pill min-h-[44px] px-3 text-xs font-bold"
          >
            {playbackRate}× ⏩
          </button>
          {isResolvingPresentation && (
            <button
              type="button"
              onClick={() => {
                if (authoritativeBattle) arenaRef.current?.skipAnimations(authoritativeBattle);
                finishPresentationDrain();
              }}
              className="min-h-[44px] rounded-full bg-amber-500 px-3 text-xs font-extrabold text-slate-950"
            >
              Bỏ qua ⏭
            </button>
          )}
        </div>
      </div>

      {/* V6.2 Enemy / Boss HUD & Intent Telegraph */}
      {enemy && (() => {
        const sigShield = enemy.shields.reduce((s, l) => s + l.amount, 0);
        const hpPct = Math.max(0, Math.min(100, Math.round((enemy.hp / enemy.hpMax) * 100)));
        const intent = battle.enemyIntent;
        const encounterHint =
          guide.autoHintsEnabled && (guide.coreState !== 'ACTIVE' || guide.checkpoint?.firstTurnCompleted)
            ? getEncounterHintCopy(battle)
            : null;
        const showSoftHint = Boolean(
          encounterHint && guide.dismissedBattleHintKey !== `${battle.battleId}_${encounterHint.key}`,
        );
        const intentText = intent.isPendingRelease
          ? `Đòn mạnh vòng này · ${intent.skillName} (${intent.targetLabel ?? 'Đội hình'})`
          : intent.opcode === 'ARM' || intent.opcode === 'MARK'
            ? `Đang tích lực · ${intent.targetLabel ?? intent.skillName}`
            : intent.opcode === 'REC'
              ? `Sơ hở: DEF giảm ${Math.round((intent.recDefDownBp ?? 2500) / 100)}% · vòng này`
              : intent.opcode === 'AIR'
                ? `Bay cao: Né +${Math.round((intent.airEvadeBp ?? 1500) / 100)}% · vòng này`
                : intent.actionType === 'AOE'
                  ? `${intent.skillName} · Toàn đội`
                  : `${intent.skillName} → ${intentTarget?.name ?? intent.targetLabel ?? 'Hàng trước'}`;

        return (
          <div className="shrink-0 space-y-1 border-y border-slate-800/80 bg-slate-950/85 px-2.5 py-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 font-extrabold text-amber-200">
                <span>⚔️ {enemy.name}</span>
                {battle.phaseCount > 1 && (
                  <span className="rounded bg-purple-500/25 px-1.5 py-0.5 text-[10px] text-purple-200">
                    Phase {battle.phaseIndex + 1}/{battle.phaseCount}
                  </span>
                )}
                <span className="text-[11px] font-semibold text-amber-300" data-testid="enemy-hp">
                  ({enemy.hp}/{enemy.hpMax})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {sigShield > 0 && (
                  <span className="rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-bold text-sky-200" data-testid="enemy-shield">
                    Giáp {sigShield}{battle.signatureShieldInitial > 0 ? `/${battle.signatureShieldInitial}` : ''}
                  </span>
                )}
                {battle.exposureUntilRound >= battle.round && (
                  <span className="rounded bg-rose-500/30 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-200" data-testid="enemy-exposure">
                    Vỡ giáp +25%
                  </span>
                )}
                {battle.gaugeType !== 'NONE' && (
                  <span className="rounded bg-orange-500/25 px-1.5 py-0.5 text-[10px] font-bold text-orange-200" data-testid="enemy-gauge">
                    {battle.gaugeType === 'HEAT' ? 'Nhiệt' : 'Nộ'} {battle.gaugeType === 'HEAT' ? battle.heat : battle.rage}/100
                  </span>
                )}
              </div>
            </div>

            {/* Boss HP Bar with Phase Segment Marker */}
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-rose-600 to-amber-500 transition-all duration-200"
                style={{ width: `${hpPct}%` }}
              />
              {battle.phaseCount > 1 && (
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-0.5 bg-white/80"
                  style={{ left: '50%' }}
                />
              )}
            </div>

            {/* Intent Telegraph & Interrupt Threshold */}
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span className="font-semibold text-amber-200" data-testid="enemy-intent">
                Ý định: {intentText}
              </span>
              {(intent.interruptThresholdHp ?? 0) > 0 && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300" data-testid="interrupt-threshold">
                  Phá nhịp: {Math.max(0, (intent.interruptThresholdHp ?? 0) - battle.damageThisRound)}/{intent.interruptThresholdHp} HP
                </span>
              )}
            </div>

            {showSoftHint && encounterHint && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-500/40 bg-sky-950/60 px-2 py-1 text-[10px] text-sky-100">
                <span className="min-w-0 flex-1">💡 {encounterHint.tbot}</span>
                <button
                  type="button"
                  onClick={() => dismissBattleHint(`${battle.battleId}_${encounterHint.key}`)}
                  className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300"
                >
                  Đóng
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* PixiJS 8 Arena Canvas + Direct Actor Selection Overlay */}
      <div className="relative min-h-[148px] flex-1 overflow-hidden bg-slate-900">
        <div ref={hostRef} className="h-full w-full" />

        {isArenaReady && !isResolvingPresentation && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="arena-actor-overlay">
            {players.map((u) => {
              const layout = actorLayouts.find((l) => l.slot === u.slot);
              if (!layout) return null;
              const state = actorSelectionStates[u.slot] ?? 'IDLE';
              const assigned = battle.plan.find((p) => p.actorSlot === u.slot);
              const assignedCardName = assigned ? (CARDS_BY_ID.get(assigned.cardId)?.name ?? 'Đánh cơ bản') : '';

              const hitW = Math.max(44, Math.min(64, Math.floor(arenaSize.w * 0.18)));
              const hitH = Math.max(44, Math.min(82, Math.floor(arenaSize.h * 0.23), Math.floor(layout.targetH + 14)));
              const hitLeft = Math.max(hitW / 2 + 2, Math.min(arenaSize.w - hitW / 2 - 2, layout.x));
              const hitTop = Math.max(hitH / 2 + 2, Math.min(arenaSize.h - hitH / 2 - 2, layout.y - layout.targetH * 0.45));

              const pillLeft = Math.max(46, Math.min(arenaSize.w - 46, layout.x));
              const pillTop = Math.min(arenaSize.h - 14, layout.y + 10);

              const ariaAction = !u.alive
                ? 'Đã hạ gục'
                : assigned
                  ? `Đã gán ${assignedCardName}, chạm để hủy`
                  : state === 'READY'
                    ? 'Sẵn sàng, chạm để gán thẻ'
                    : state === 'INELIGIBLE'
                      ? 'Không đủ điều kiện cho thẻ này'
                      : 'Chạm để tương tác';

              return (
                <div key={u.slot}>
                  <button
                    type="button"
                    disabled={!u.alive}
                    onClick={() => handleArenaActorInteract(u.slot)}
                    onPointerEnter={() => arenaRef.current?.setHoveredActor(u.slot)}
                    onPointerLeave={() => arenaRef.current?.setHoveredActor(null)}
                    onFocus={() => arenaRef.current?.setHoveredActor(u.slot)}
                    onBlur={() => arenaRef.current?.setHoveredActor(null)}
                    data-testid={`arena-actor-slot-${u.slot}`}
                    data-tutorial-anchor={u.isCommander ? 'battle.actor.CH' : `battle.actor.${u.unitId}`}
                    data-selection-state={state}
                    aria-label={`${u.name}: ${ariaAction}`}
                    style={{
                      left: `${hitLeft}px`,
                      top: `${hitTop}px`,
                      width: `${hitW}px`,
                      height: `${hitH}px`,
                    }}
                    className={`rpg-arena-hitbox pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 ${
                      state === 'READY'
                        ? 'rpg-arena-hitbox--ready'
                        : state === 'ASSIGNED'
                          ? 'rpg-arena-hitbox--assigned'
                          : state === 'INELIGIBLE'
                            ? 'rpg-arena-hitbox--ineligible'
                            : ''
                    }`}
                  />
                  {assigned && (
                    <div
                      style={{ left: `${pillLeft}px`, top: `${pillTop}px` }}
                      className="rpg-arena-assigned-pill pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 truncate"
                    >
                      ✓ {assignedCardName} ✕
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!isArenaReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 text-xs font-bold text-amber-300">
            {arenaInitError ? <div className="space-y-2 px-4 text-center" data-tutorial-control><p>Chưa tải được đấu trường. Trạng thái trận vẫn được giữ.</p><button type="button" className="rpg-btn-secondary min-h-[44px] px-3" onClick={() => setArenaAttempt(n=>n+1)}>Tải lại đấu trường</button></div> : 'Đang tải đội hình & đấu trường…'}
          </div>
        )}
      </div>

      {/* Energy & 3 Artwork Cards + CTA */}
      <div className="shrink-0 space-y-1.5 border-t border-slate-800/80 px-2.5 py-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="rpg-pill flex min-h-[44px] items-center gap-1.5 px-3 py-1 font-extrabold text-cyan-200" data-testid="battle-nl">
            <img src="/items/NL_ENERGY.png" alt="" className="h-4 w-4" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            <span>NL: {remainingNl}/{battle.energyNl}</span>
          </div>
          <button
            type="button"
            disabled={battle.rerollsRemaining <= 0 || battle.plan.length > 0 || isResolvingPresentation}
            onClick={rerollHand}
            className="rpg-pill min-h-[44px] px-3 text-[11px] font-bold disabled:opacity-40"
          >
            🃏 Đổi bài ({battle.rerollsRemaining})
          </button>
        </div>

        {selectedHandSlot ? (
          <button
            type="button"
            onClick={() => setInspectedHandSlotId(selectedHandSlot.handSlotId)}
            className="rpg-card-preview-strip flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[11px]"
            data-testid="selected-card-preview"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate font-extrabold text-amber-200">
                {selectedCard?.name ?? 'Đánh cơ bản'}
                {selectedSummary ? ` · ${selectedSummary}` : ''}
              </div>
              <div className="truncate text-[10px] font-semibold text-amber-300/90">
                {selectedCard?.commanderOnly ? 'Chỉ Chỉ huy · Chạm Chỉ huy sáng vàng' : 'Chạm võ sĩ sáng vàng trong sân để gán'}
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-200">
              Chi tiết ›
            </span>
          </button>
        ) : (
          <div className="truncate px-1 text-center text-[11px] font-semibold text-slate-300" data-testid="battle-helper-hint">
            {arenaHint ?? 'Chạm thẻ để chọn · Giữ thẻ hoặc bấm ⓘ xem mô tả'}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          {battle.hand.map((hs) => {
            const cat = CARDS_BY_ID.get(hs.cardId);
            const cardName = cat?.name ?? 'Đánh cơ bản';
            const isUsed = battle.plan.some((p) => p.handSlotId === hs.handSlotId);
            const isSel = selectedHandSlotId === hs.handSlotId;
            const isPressing = pressingHandSlotId === hs.handSlotId;
            return (
              <div
                key={hs.handSlotId}
                onPointerDown={(e) => {
                  if (e.button === 2) return;
                  startLongPress(hs.handSlotId, e.clientX, e.clientY);
                }}
                onPointerMove={(e) => moveLongPress(e.clientX, e.clientY)}
                onPointerUp={cancelLongPress}
                onPointerCancel={cancelLongPress}
                onPointerLeave={cancelLongPress}
                onContextMenu={(e) => {
                  e.preventDefault();
                  cancelLongPress();
                  setInspectedHandSlotId(hs.handSlotId);
                }}
                className={`rpg-card relative flex min-h-[106px] flex-col justify-between transition select-none ${
                  isUsed ? 'rpg-card--used' : isSel ? 'rpg-card--selected' : ''
                } ${isPressing ? 'rpg-card--pressing' : ''}`}
                data-testid={`hand-card-${hs.handSlotId}`}
              >
                <button
                  type="button"
                  disabled={isUsed || isResolvingPresentation || !isArenaReady}
                  onClick={() => {
                    if (longPressTriggeredRef.current === hs.handSlotId) {
                      longPressTriggeredRef.current = null;
                      return;
                    }
                    selectHandSlot(isSel ? null : hs.handSlotId);
                  }}
                  data-tutorial-anchor={`battle.hand.${hs.cardId}`}
                  aria-label={`${cardName}, ${hs.costNl} năng lượng${isUsed ? ', đã gán' : ''}`}
                  className="relative flex flex-1 flex-col justify-between p-0 text-left disabled:cursor-default"
                >
                  {cat?.artPath && (
                    <img
                      src={cat.artPath}
                      alt=""
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    />
                  )}
                  <div className="relative flex items-center gap-1 p-1 pr-8">
                    <span className="rounded bg-slate-950/85 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-300">
                      {hs.costNl} NL
                    </span>
                    <span
                      className="rounded px-1.5 py-0.5 text-[10px] font-extrabold text-white"
                      style={{ backgroundColor: catBadgeColor(cat?.category) }}
                    >
                      {cat?.category ?? 'T'}
                    </span>
                  </div>
                  <div className="rpg-card-scrim relative w-full px-1.5 py-1.5 text-center text-[11px] font-extrabold leading-tight text-amber-100">
                    <div className="line-clamp-2">{cardName}</div>
                    {isUsed && (
                      <div className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wide text-emerald-300">
                        ✓ Đã gán
                      </div>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setInspectedHandSlotId(hs.handSlotId);
                  }}
                  aria-label={`Xem mô tả thẻ ${cardName}`}
                  data-testid={`inspect-hand-card-${hs.handSlotId}`}
                  className="rpg-card-info-btn absolute right-1 top-1 z-10 flex items-center justify-center"
                >
                  ⓘ
                </button>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          disabled={isResolvingPresentation || !isArenaReady}
          onClick={lockTurn}
          data-tutorial-anchor="battle.endTurn"
          data-testid="lock-turn-btn"
          className="rpg-cta-btn min-h-[46px] w-full rounded-full text-sm font-extrabold disabled:opacity-50"
        >
          {isResolvingPresentation ? 'Đang diễn biến...' : '⚔️ Khóa lượt & Tấn công'}
        </button>
      </div>

      <BattleCardDetailSheet
        handSlot={inspectedHandSlot}
        isUsed={Boolean(inspectedPlan)}
        isSelected={Boolean(inspectedHandSlot && selectedHandSlotId === inspectedHandSlot.handSlotId)}
        canAfford={Boolean(inspectedHandSlot && remainingNl >= inspectedHandSlot.costNl)}
        disabled={isResolvingPresentation}
        assignedHeroName={inspectedHeroName}
        onSelect={(handSlotId) => selectHandSlot(handSlotId)}
        onUnassign={(handSlotId) => unassignCard(handSlotId)}
        onClose={() => setInspectedHandSlotId(null)}
      />
    </div>
  );
}

export function BattlePauseScreen() {
  const { resumeBattle, abandonBattle } = useGameStore();
  const [confirmExit, setConfirmExit] = useState(false);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <h2 className="text-xl font-extrabold">Trận đấu tạm dừng</h2>
      <p className="text-xs text-slate-300">Trạng thái vòng đấu hiện tại được giữ nguyên trong phiên chơi này.</p>
      <button type="button" onClick={resumeBattle} className="min-h-[48px] w-full rounded-xl bg-emerald-500 font-bold text-slate-950">
        Tiếp tục trận đấu
      </button>
      {!confirmExit ? (
        <button type="button" onClick={() => setConfirmExit(true)} className="min-h-[44px] w-full rounded-xl border border-rose-500/50 bg-rose-950/40 text-xs font-bold text-rose-200">
          Rời trận (Không hoàn ST)
        </button>
      ) : (
        <div className="w-full space-y-2 rounded-2xl border border-rose-500/50 bg-rose-950/40 p-3">
          <p className="text-xs font-semibold text-rose-200">Xác nhận rời trận? Tiến trình trận này sẽ kết thúc.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirmExit(false)} className="min-h-[44px] rounded-xl bg-slate-800 text-xs font-bold text-slate-200">
              Hủy
            </button>
            <button type="button" onClick={abandonBattle} className="min-h-[44px] rounded-xl bg-rose-500 text-xs font-bold text-white">
              Xác nhận rời
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function BattleResultScreen({ victory }: { victory: boolean }) {
  const {
    lastBattleReceipt,
    authoritativeBattle,
    reducedMotion,
    guide,
    formation,
    ownedHeroes,
    ownedCards,
    profile,
    decks,
    activeDeckIndex,
    setFormationSlot,
    acknowledgeTutorialReward,
    addTutorialRewardCard,
    deferCoreTutorial,
    saveDeck,
    navigate,
  } = useGameStore();
  const [quickSetupOpen, setQuickSetupOpen] = useState(guide.coreState === 'ACTIVE' && guide.coreStepId === 'F62.12');
  const activeDeck = decks.find((d) => d.presetIndex === activeDeckIndex) ?? decks[0];
  const needsS01QuickSetup =
    victory &&
    ((lastBattleReceipt?.stageNumber === 1 && lastBattleReceipt.firstClear) ||
      (guide.coreStepId === 'F62.12' && profile.highestStageCleared >= 1 && Boolean(ownedCards.C02))) &&
    (guide.coreState === 'ACTIVE' && (guide.coreStepId === 'F62.11' || guide.coreStepId === 'F62.12'));
  const hasH03InFormation = formation.some((f) => f.unitId === 'H03');
  const lossHintObj = authoritativeBattle ? getEncounterHintCopy(authoritativeBattle) : null;
  const stars = lastBattleReceipt?.stars ?? 0;
  const mode = lastBattleReceipt?.mode ?? authoritativeBattle?.mode ?? 'CAMPAIGN';
  const stageNum = lastBattleReceipt?.stageNumber ?? 1;
  const isFriendly = (lastBattleReceipt?.difficulty ?? authoritativeBattle?.difficulty) === 'FRIENDLY';
  const refundSt = lastBattleReceipt?.refundSt ?? 0;

  const enemyUnit = authoritativeBattle?.units.find((u) => !u.isPlayer);
  const enemyId = lastBattleReceipt?.enemyId ?? enemyUnit?.unitId ?? 'S01';
  const enemyName = lastBattleReceipt?.enemyName ?? enemyUnit?.name ?? 'Đối thủ';
  const enemyDir = getEnemyBaseDir(enemyId);
  const bgUri = getVictoryBgUri(mode, stageNum);

  const [koFrame, setKoFrame] = useState(reducedMotion ? 4 : 1);
  const [imgFallback, setImgFallback] = useState(false);

  useEffect(() => {
    setImgFallback(false);
    if (!victory || reducedMotion) {
      setKoFrame(4);
      return;
    }
    setKoFrame(1);
    let current = 1;
    const timer = window.setInterval(() => {
      current += 1;
      if (current >= 4) {
        setKoFrame(4);
        window.clearInterval(timer);
      } else {
        setKoFrame(current);
      }
    }, 170);
    return () => window.clearInterval(timer);
  }, [victory, reducedMotion, enemyId]);

  const spriteSrc = imgFallback || !victory
    ? `${enemyDir}/character.png`
    : `${enemyDir}/actions/knockout(${koFrame}).png`;

  const overlay = victory
    ? 'linear-gradient(180deg, rgba(16,24,18,0.58) 0%, rgba(12,22,20,0.34) 44%, rgba(4,12,18,0.92) 100%)'
    : 'linear-gradient(180deg, rgba(18,12,20,0.72) 0%, rgba(12,16,28,0.52) 45%, rgba(4,8,16,0.94) 100%)';

  const nextStage = Math.min(30, stageNum + 1);

  if (needsS01QuickSetup && guide.coreStepId === 'F62.11' && lastBattleReceipt) {
    return <RewardCeremony kind="victory" receipt={lastBattleReceipt} onContinue={() => { acknowledgeTutorialReward(); setQuickSetupOpen(true); }} />;
  }
  return (
    <div
      className="relative flex h-full flex-col justify-between overflow-hidden bg-cover bg-center p-4 text-center"
      style={{ backgroundImage: `${overlay}, url('${bgUri}')` }}
      data-testid={victory ? 'victory-screen' : 'defeat-screen'}
    >
      {/* Top Banner + Stars */}
      <div className="z-10 shrink-0 pt-2">
        <div className="rpg-pill inline-block px-5 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-200">
          {victory ? (mode === 'BOSS_EVENT' ? 'Hạ gục Boss Tháng' : `Vượt Ải ${stageNum}`) : `Ải ${stageNum} · Thử lại`}
        </div>
        <h2 className={`mt-2 text-2xl font-extrabold uppercase tracking-wider ${victory ? 'text-amber-300' : 'text-slate-100'}`}>
          {victory ? 'Chiến thắng!' : 'Chưa vượt qua'}
        </h2>

        {victory && (
          isFriendly ? (
            <div className="mt-2 inline-block rounded-xl border border-emerald-500/50 bg-emerald-950/75 px-3 py-1 text-xs font-bold text-emerald-300">
              Hoàn thành (Chế độ Trợ giúp · Không tính sao chuẩn)
            </div>
          ) : (
            <div className="mt-2 flex items-center justify-center gap-2">
              {[0, 1, 2].map((i) => (
                <span key={i} className={i < stars ? 'text-amber-400' : 'text-slate-500'}>
                  <IconStar size={28} filled={i < stars} />
                </span>
              ))}
            </div>
          )
        )}
      </div>

      {/* Center Stage: Defeated Enemy Knockout Animation (or Standing Enemy on Defeat) */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center">
        <div className="relative flex w-full min-w-0 max-w-[196px] flex-col items-center">
          <div
            aria-hidden="true"
            style={{
              width: 156,
              height: 36,
              borderRadius: '9999px',
              border: `2px solid ${victory ? 'rgba(251, 191, 36, 0.5)' : 'rgba(148, 163, 184, 0.4)'}`,
              background: 'radial-gradient(ellipse at center, rgba(16,40,44,0.85) 0%, rgba(6,16,22,0.55) 75%)',
              position: 'absolute',
              bottom: 6,
            }}
          />
          <img
            src={spriteSrc}
            alt={enemyName}
            onError={() => setImgFallback(true)}
            className="relative z-10 object-contain"
            style={{
              height: 'clamp(120px, 24dvh, 172px)',
              width: 'auto',
              opacity: victory ? 0.92 : 1,
            }}
          />
        </div>
        <div className="rpg-pill relative z-10 mt-1 px-4 py-0.5 text-[11px] font-extrabold text-amber-200">
          {victory ? `Đã hạ gục · ${enemyName}` : `Đối thủ · ${enemyName}`}
        </div>
      </div>

      {/* Bottom Receipt & Actions */}
      <div className="z-10 shrink-0 space-y-2.5">
        {victory && lastBattleReceipt && (lastBattleReceipt.gainG > 0 || lastBattleReceipt.gainXp > 0 || (lastBattleReceipt.gainFragments ?? 0) > 0 || (lastBattleReceipt.rewardCards?.length ?? 0) > 0) && (
          <div className="rpg-hud-bar space-y-1.5 p-3 text-xs">
            <div className="font-extrabold uppercase tracking-wider text-amber-300">
              {lastBattleReceipt.firstClear ? 'Thưởng vượt ải lần đầu' : 'Thưởng hoàn thành ải'}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 text-sm font-extrabold">
              {(lastBattleReceipt.gainFragments ?? 0) > 0 && <span className="text-emerald-300">+{lastBattleReceipt.gainFragments} mảnh</span>}
              {lastBattleReceipt.rewardHeroes?.map((id) => (
                <span key={id} className="text-sky-300">Đồng hành {COMPANIONS_BY_ID.get(id)?.name ?? id}</span>
              ))}
              {lastBattleReceipt.rewardCards?.map((id) => <span key={id} className="text-amber-200">Thẻ {CARDS_BY_ID.get(id)?.name ?? id}</span>)}
              {lastBattleReceipt.gainG > 0 && (
                <span className="flex items-center gap-1.5 text-amber-200">
                  <img src="/items/G_COIN.png" alt="" className="h-5 w-5 object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                  +{lastBattleReceipt.gainG} G
                </span>
              )}
              {lastBattleReceipt.gainXp > 0 && (
                <span className="flex items-center gap-1.5 text-emerald-300">
                  <img src="/items/XP.png" alt="" className="h-5 w-5 object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                  +{lastBattleReceipt.gainXp} XP
                </span>
              )}
            </div>
          </div>
        )}

        {!victory && (
          <div className="rpg-hud-bar space-y-1 p-3 text-left text-xs text-slate-200">
            <div className="font-extrabold text-amber-300">
              {lastBattleReceipt?.lossReason === 'COMMANDER_KO'
                ? 'Chỉ huy đã bị hạ — ưu tiên bảo vệ Chỉ huy ở hàng sau hoặc dùng khiên/hồi.'
                : lastBattleReceipt?.lossReason === 'TIMEOUT'
                  ? 'Hết giới hạn vòng — hãy tận dụng lượt đối thủ sơ hở để dồn sát thương.'
                  : 'Gợi ý chiến thuật:'}
            </div>
            {lossHintObj?.loss && <div className="text-slate-200">{lossHintObj.loss}</div>}
            {refundSt > 0 && (
              <div className="text-[11px] text-emerald-300">
                Đã hoàn {refundSt} Thể lực (50% ST). Em có thể chọn chế độ Trợ giúp hoặc điều chỉnh bộ bài.
              </div>
            )}
          </div>
        )}

        {needsS01QuickSetup && !quickSetupOpen && (
          <button
            type="button"
            data-tutorial-anchor="battle.result"
            data-testid="quick-setup-open-btn"
            onClick={() => { acknowledgeTutorialReward(); setQuickSetupOpen(true); }}
            className="rpg-btn-primary min-h-[48px] w-full text-sm uppercase tracking-wider"
          >
            Xem đội &amp; thẻ mới
          </button>
        )}

        {victory && !needsS01QuickSetup && mode === 'CAMPAIGN' && stageNum < 30 && (
          <button
            type="button"
            onClick={() => navigate('U27_BATTLE_PREP', { stageNumber: nextStage })}
            className="rpg-btn-primary min-h-[48px] w-full text-sm uppercase tracking-wider"
          >
            Tiếp tục Ải {nextStage}
          </button>
        )}

        {!victory && (
          <button type="button" onClick={() => navigate('U14_FORMATION')} className="rpg-btn-primary min-h-[48px] w-full text-sm">
            Sửa đội hình
          </button>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => navigate('U26_STAGE_LIST')} className="rpg-btn-secondary min-h-[44px] text-xs">
            Về danh sách ải
          </button>
          <button type="button" onClick={() => navigate('U04_HUB')} className="rpg-btn-secondary min-h-[44px] text-xs">
            Trang chủ Võ đường
          </button>
        </div>
      </div>

      {/* F62.12 Post-S01 Quick Setup Sheet */}
      <GameBottomSheet
        open={quickSetupOpen}
        guided={needsS01QuickSetup}
        onClose={() => { setQuickSetupOpen(false); if (needsS01QuickSetup) deferCoreTutorial(); }}
        title="Nhận quà Ải 1 · Nâng cấp đội & bộ bài"
      >
        <div className="space-y-3 text-xs" data-tutorial-anchor="result.quickSetup">
          {ownedHeroes.H03 && (
            <div className="rounded-xl border border-sky-500/40 bg-sky-950/40 p-3">
              <img src="/character/h03_thanh_van/character.png" alt="Thanh Vân" className="mx-auto h-20 w-20 object-contain" /><div className="font-extrabold text-sky-200">Thanh Vân — Hồi máu cuối vòng</div>
              <p className="mt-0.5 text-[11px] text-slate-300">
                Có thể đặt ở hàng sau (Ô 4) để hỗ trợ hồi HP cho đồng đội.
              </p>
              {!hasH03InFormation ? (
                <button
                  type="button"
                  data-testid="quick-add-h03-btn"
                  data-tutorial-anchor="quickSetup.H03"
                  onClick={() => setFormationSlot(3, 'H03', 'BACK')}
                  className="mt-2 min-h-[44px] rounded-lg bg-sky-500 px-3 text-[11px] font-bold text-slate-950"
                >
                  Đặt Thanh Vân vào Ô 4 (Tùy chọn)
                </button>
              ) : (
                <div className="mt-1.5 text-[11px] font-bold text-emerald-300">✓ Thanh Vân đã vào đội hình</div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3">
            <div className="font-extrabold text-amber-200">Đá vòng cầu — Bộ bài 4 thẻ</div>
            <p className="mt-0.5 text-[11px] text-slate-300">
              Từ Ải 2, bộ bài cần đủ 4 thẻ. Lưu ngay bộ bài 4 thẻ (Đá trước, Đá vòng cầu, Thủ thế, Hồi sức).
            </p>
            <div className="tutorial-quick-card">
              <img src={CARDS_BY_ID.get('C02')?.artPath} alt="Đá vòng cầu" />
              <button type="button" data-testid="quick-add-c02-btn" data-tutorial-anchor="quickSetup.C02" className="rpg-btn-secondary min-h-[44px]" onClick={addTutorialRewardCard} disabled={Boolean(guide.checkpoint?.deckDraft?.includes('C02'))}>
                {guide.checkpoint?.deckDraft?.includes('C02') ? 'Đã chọn Đá vòng cầu' : 'Thêm Đá vòng cầu'}
              </button>
            </div>
            <button type="button" data-testid="quick-save-deck4-btn" data-tutorial-anchor="quickSetup.save" disabled={!guide.checkpoint?.deckDraft?.includes('C02')} onClick={() => {
              if (saveDeck(activeDeckIndex, guide.checkpoint?.deckDraft ?? activeDeck.cardIds)) setQuickSetupOpen(false);
            }} className="mt-2 min-h-[48px] w-full rounded-xl bg-amber-500 font-extrabold text-slate-950 disabled:opacity-40">Lưu bộ bài 4 thẻ &amp; tự chơi</button>
          </div>
        </div>
      </GameBottomSheet>
    </div>
  );
}
