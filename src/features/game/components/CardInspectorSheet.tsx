import { useEffect, useMemo, useState } from 'react';
import type { CardCatalogEntry } from '../catalog';
import {
  cardLevelFactor,
  describeCardEffects,
  summarizeCardEffects,
} from '../catalog/card-effects';
import { useGameStore } from '../state/useGameStore';
import { GameBottomSheet } from '../ui/GameBottomSheet';
import { IconBoss, IconCheck, IconLock, IconMap, IconScroll, IconShop, IconSpark, IconStar, IconSwords, IconTower, IconTrophy } from '../ui/GameIcons';

const RANK_MAP: Record<string, number> = {
  WHITE: 1,
  GREEN: 2,
  BLUE: 3,
  PURPLE: 4,
  ORANGE: 5,
  PINK: 6,
  RED: 7,
};

const RARITY_INSPECTOR_META: Record<string, { label: string; key: string }> = {
  WHITE: { label: 'PHẨM TRẮNG · PHỔ THÔNG', key: 'white' },
  GREEN: { label: 'PHẨM LỤC · KHÔNG PHỔ THÔNG', key: 'green' },
  BLUE: { label: 'PHẨM LAM · HIẾM', key: 'blue' },
  PURPLE: { label: 'PHẨM TÍM · SỬ THI', key: 'purple' },
  ORANGE: { label: 'PHẨM CAM · HUYỀN THOẠI', key: 'orange' },
  PINK: { label: 'PHẨM HỒNG · THẦN THOẠI', key: 'pink' },
  RED: { label: 'PHẨM ĐỎ · TUYỆT ĐỈNH', key: 'red' },
};

const CATEGORY_LABELS: Record<string, string> = {
  T: 'Tấn công',
  P: 'Phòng thủ',
  H: 'Hồi phục',
  S: 'Hỗ trợ',
  K: 'Đặc biệt',
};

const TARGET_SHORT_LABELS: Record<string, string> = {
  ENEMY: 'Đơn mục tiêu',
  SELF: 'Bản thân',
  ALLY: '1 đồng minh',
  TEAM: 'Toàn đội',
};

interface CelebrationState {
  prevLevel: number;
  nextLevel: number;
  statLabel: string;
  prevValueText: string;
  nextNum: number | null;
  nextSuffix: string;
  nextValueText: string;
}

function parseNumericStat(value: string): { num: number | null; suffix: string } {
  const m = value.match(/^([+-]?\d+(?:[.,]\d+)?)(.*)$/);
  if (!m) return { num: null, suffix: '' };
  const parsed = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(parsed)) return { num: null, suffix: '' };
  return { num: parsed, suffix: m[2] ?? '' };
}

function formatViNumber(val: number): string {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(val);
}

function StarRow({ filledCount, size = 12, animatedIndex = -1 }: { filledCount: number; size?: number; animatedIndex?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${filledCount}/5 sao`}>
      {[0, 1, 2, 3, 4].map((idx) => {
        const filled = idx < filledCount;
        const isPop = idx === animatedIndex;
        return (
          <span
            key={idx}
            className={`${filled ? 'text-amber-400' : 'text-slate-600'} ${isPop ? 'rpg-star-pop' : ''}`}
          >
            <IconStar size={size} filled={filled} />
          </span>
        );
      })}
    </span>
  );
}

export function CardInspectorSheet({
  card,
  onClose,
}: {
  card: CardCatalogEntry | null;
  onClose: () => void;
}) {
  const {
    ownedCards,
    wallet,
    decks,
    activeDeckIndex,
    profile,
    reducedMotion,
    upgradeCard,
    completeJourneyDemo,
    navigate,
  } = useGameStore();

  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [fragmentSourcesOpen, setFragmentSourcesOpen] = useState(false);
  const [celebration, setCelebration] = useState<CelebrationState | null>(null);
  const [animatedValue, setAnimatedValue] = useState<string>('');

  // Reset local UI states when switching or closing card
  useEffect(() => {
    setGlossaryOpen(false);
    setFragmentSourcesOpen(false);
    setCelebration(null);
    setAnimatedValue('');
  }, [card?.id]);

  // Animate stat count-up during upgrade celebration
  useEffect(() => {
    if (!celebration) return;
    if (reducedMotion || celebration.nextNum === null) {
      setAnimatedValue(celebration.nextValueText);
      return;
    }
    const prevParsed = parseNumericStat(celebration.prevValueText);
    const start = prevParsed.num ?? celebration.nextNum;
    const end = celebration.nextNum;
    const duration = 520;
    const startTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const cur = start + (end - start) * eased;
      setAnimatedValue(`${formatViNumber(cur)}${celebration.nextSuffix}`);
      if (t < 1) raf = requestAnimationFrame(tick);
      else setAnimatedValue(celebration.nextValueText);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [celebration, reducedMotion]);

  const owned = card ? ownedCards[card.id] : undefined;
  const level = owned?.level ?? 1;
  const rarMeta = card ? RARITY_INSPECTOR_META[card.rarity] ?? RARITY_INSPECTOR_META.WHITE : RARITY_INSPECTOR_META.WHITE;
  const catLabel = card ? CATEGORY_LABELS[card.category] ?? card.category : '';
  const targetLabel = card ? TARGET_SHORT_LABELS[card.targetType] ?? card.targetType : '';

  const currentEffects = useMemo(() => (card ? describeCardEffects(card, level) : []), [card, level]);
  const nextEffects = useMemo(
    () => (card && level < 5 ? describeCardEffects(card, level + 1) : []),
    [card, level]
  );
  const summaries = useMemo(() => (card ? summarizeCardEffects(card, level) : []), [card, level]);

  const primaryEffect = currentEffects[0] ?? null;
  const secondaryEffects = currentEffects.slice(1);
  const scalingComparisons = useMemo(() => {
    if (!card || level >= 5) return [];
    return currentEffects
      .map((cur, i) => {
        const nxt = nextEffects[i];
        if (!cur.scalesWithLevel || !nxt) return null;
        return { key: cur.key, label: cur.label, prev: cur.value, next: nxt.value };
      })
      .filter((x): x is { key: string; label: string; prev: string; next: string } => x !== null);
  }, [card, level, currentEffects, nextEffects]);

  const activeDeck = decks.find((d) => d.presetIndex === activeDeckIndex) ?? decks[0];
  const inActiveDeck = Boolean(card && activeDeck?.cardIds.includes(card.id));

  const glossaryItems = useMemo(() => {
    if (!card) return [];
    const items: Array<{ term: string; desc: string }> = [
      { term: 'NL (Năng lượng)', desc: 'Mỗi vòng đội có 3 NL để kích hoạt thẻ kỹ năng.' },
      {
        term: card.actionType === 'TACTICAL' ? 'Thẻ Chiến thuật' : 'Thay thế đòn thường',
        desc:
          card.actionType === 'TACTICAL'
            ? 'Áp dụng trước lượt hành động, võ sĩ vẫn đánh thường.'
            : 'Dùng kỹ năng này thay cho đòn đánh thường trong vòng.',
      },
    ];
    const ops = card.program.map((p) => p.op);
    if (ops.includes('HIT')) {
      items.push({ term: 'ATK (Tấn công)', desc: 'Sát thương tính theo % ATK của võ sĩ sử dụng thẻ.' });
    }
    if (card.program.some((p) => ('pen' in p && p.pen) || ('penIfShield' in p && p.penIfShield))) {
      items.push({ term: 'Xuyên giáp', desc: 'Bỏ qua một phần DEF của mục tiêu khi tính sát thương.' });
    }
    if (ops.includes('TAUNT')) {
      items.push({ term: 'Khiêu khích', desc: 'Chỉ kích hoạt ở Hàng trước; kéo đòn đánh đơn của địch về mình.' });
    }
    if (ops.includes('COUNTER')) {
      items.push({ term: 'Phản đòn', desc: 'Phản công 1 lần/vòng khi trúng đòn không bị né nếu còn sống.' });
    }
    if (ops.includes('STUN')) {
      items.push({ term: 'Choáng', desc: 'Mục tiêu bỏ qua 1 hành động; Boss miễn choáng 2 vòng sau khi dính.' });
    }
    if (ops.includes('BREAK')) {
      items.push({ term: 'Phá khiên', desc: 'Xóa toàn bộ khiên địch trước khi gây sát thương.' });
    }
    return items;
  }, [card]);

  const specialConditions = useMemo(() => {
    if (!card) return [];
    const list: string[] = [];
    if (card.commanderOnly) list.push('Chỉ Chỉ huy mới có thể sử dụng thẻ này.');
    for (const op of card.program) {
      if ('penIfShield' in op && op.penIfShield) list.push('Xuyên giáp chỉ kích hoạt khi địch có khiên lúc bắt đầu hành động.');
      if (op.op === 'TAUNT') list.push('Khiêu khích chỉ có hiệu lực khi võ sĩ đứng ở Hàng trước.');
      if ('onHit' in op && op.onHit) list.push('Hiệu ứng kèm theo chỉ kích hoạt khi đòn đánh trúng và địch còn sống.');
    }
    return list;
  }, [card]);

  if (!card) {
    return <GameBottomSheet open={false} onClose={onClose} children={null} />;
  }

  const rarRank = RANK_MAP[card.rarity] ?? 1;
  const isMax = Boolean(owned && level >= 5);
  const costG = owned && !isMax ? 180 * level * rarRank : 0;
  const costFrag = owned && !isMax ? 2 * level : 0;
  const hasEnoughG = wallet.goldG >= costG;
  const hasEnoughFrag = wallet.cardFragments >= costFrag;
  const canUpgrade = Boolean(owned && !isMax && hasEnoughG && hasEnoughFrag);

  const handleUpgrade = () => {
    if (!owned || isMax) return;
    const prevPrimary = primaryEffect;
    const prevLevel = level;
    const nextLevel = prevLevel + 1;
    const ok = upgradeCard(card.id);
    if (!ok) return;

    const nextDesc = describeCardEffects(card, nextLevel);
    const nextPrimary = nextDesc[0] ?? prevPrimary;
    const nextLabel = nextPrimary?.value ?? `Cấp ${nextLevel}`;
    const parsedNext = parseNumericStat(nextLabel);

    setCelebration({
      prevLevel,
      nextLevel,
      statLabel: prevPrimary?.label ?? 'Hiệu quả',
      prevValueText: prevPrimary?.value ?? `Cấp ${prevLevel}`,
      nextNum: parsedNext.num,
      nextSuffix: parsedNext.suffix,
      nextValueText: nextLabel,
    });
  };

  const goToRoute = (screen: Parameters<typeof navigate>[0], params?: Record<string, unknown>) => {
    setFragmentSourcesOpen(false);
    onClose();
    navigate(screen, params);
  };

  // Pinned Footer CTA
  const renderFooter = () => {
    if (celebration) {
      return (
        <button
          type="button"
          onClick={() => setCelebration(null)}
          className="rpg-btn-primary min-h-[48px] w-full text-sm uppercase tracking-wider"
        >
          TUYỆT VỜI!
        </button>
      );
    }

    if (!owned) {
      const canEnterStage = card.unlockStage > 0 && profile.highestStageCleared + 1 >= card.unlockStage;
      return (
        <button
          type="button"
          onClick={() => {
            if (card.unlockStage > 0) {
              if (canEnterStage) goToRoute('U27_BATTLE_PREP', { stageNumber: card.unlockStage });
              else goToRoute('U25_CHAPTER_MAP');
            } else {
              goToRoute('U35_SHOP');
            }
          }}
          className="rpg-btn-primary min-h-[48px] w-full text-xs uppercase tracking-wider"
        >
          {card.unlockStage > 0 ? `ĐẾN ẢI ${card.unlockStage} ›` : 'ĐẾN CỬA HÀNG ›'}
        </button>
      );
    }

    if (isMax) {
      return (
        <button
          type="button"
          onClick={() => goToRoute('U20_DECK_BUILDER')}
          className="rpg-btn-secondary min-h-[48px] w-full text-xs uppercase tracking-wider"
        >
          XÂY BỘ BÀI ›
        </button>
      );
    }

    if (canUpgrade) {
      return (
        <button
          type="button"
          onClick={handleUpgrade}
          className="rpg-btn-primary min-h-[48px] w-full text-sm uppercase tracking-wider"
        >
          ▲ NÂNG LÊN CẤP {level + 1}
        </button>
      );
    }

    if (!hasEnoughFrag) return null;

    return (
      <button
        type="button"
        onClick={() => goToRoute('U05_MISSIONS')}
        className="rpg-btn-secondary min-h-[48px] w-full text-xs uppercase tracking-wider"
      >
        KIẾM THÊM VÀNG ›
      </button>
    );
  };

  return (
    <>
    <GameBottomSheet
      open={card !== null}
      onClose={onClose}
      title="THẺ KỸ NĂNG"
      sheetClassName="rpg-sheet--inspector"
      footer={renderFooter()}
      suspended={fragmentSourcesOpen}
    >
      {celebration ? (
        /* STATE 3: Upgrade Success Celebration */
        <div className="rpg-inspector-celebration space-y-4 py-3 text-center" data-testid="card-upgrade-celebration">
          <div>
            <div className="text-base font-extrabold uppercase tracking-wider text-amber-300">
              NÂNG CẤP THÀNH CÔNG
            </div>
            <div className="mt-0.5 text-xs font-semibold text-slate-300">{card.name}</div>
          </div>

          <div className="relative mx-auto flex h-32 w-32 items-center justify-center">
            <div className="rpg-celebration-sunburst" aria-hidden="true" />
            <div className="rpg-celebration-hex relative z-10 flex flex-col items-center justify-center">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200">CẤP</span>
              <span className="text-3xl font-extrabold leading-none text-amber-300">{celebration.nextLevel}</span>
            </div>
            <span className="absolute right-2 top-2 text-amber-300" aria-hidden="true">
              <IconSpark size={18} />
            </span>
            <span className="absolute bottom-3 left-2 text-amber-300" aria-hidden="true">
              <IconSpark size={14} />
            </span>
          </div>

          <div className="flex justify-center">
            <StarRow filledCount={celebration.nextLevel} size={18} animatedIndex={celebration.nextLevel - 1} />
          </div>

          <div className="rpg-inspector-upgrade-box mx-auto rounded-xl p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              {celebration.statLabel}
            </div>
            <div className="mt-1 flex items-center justify-center gap-2 text-lg font-extrabold">
              <span className="text-slate-300">{celebration.prevValueText}</span>
              <span className="text-emerald-300">→</span>
              <span className="text-emerald-300">{animatedValue || celebration.nextValueText}</span>
            </div>
          </div>
        </div>
      ) : !owned ? (
        /* STATE 4: Unowned Card */
        <div className="space-y-3 text-xs" data-testid="card-inspector-locked">
          <div className="rpg-inspector-hero rpg-card-tile--locked flex items-center gap-3 p-3">
            <div className="rpg-card-thumb rpg-card-thumb--locked relative shrink-0">
              <img
                src={card.artPath}
                alt=""
                width={80}
                height={80}
                className="h-20 w-20 rounded-xl object-cover"
              />
              <span className="rpg-card-lock-overlay" aria-hidden="true">
                <IconLock size={22} />
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                {rarMeta.label}
              </div>
              <div className="mt-0.5 text-base font-extrabold uppercase text-slate-100">{card.name}</div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className={`rpg-cat-pill rpg-cat-pill--${card.category}`}>{catLabel}</span>
                <span className="rpg-status-pill--locked inline-flex items-center gap-1">
                  <IconLock size={11} />
                  <span>Chưa sở hữu</span>
                </span>
              </div>
            </div>
          </div>

          <section className="rpg-inspector-section p-3" aria-label="Hiệu quả khi mở khóa">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              HIỆU QUẢ KHI MỞ KHÓA
            </div>
            {primaryEffect && (
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="rpg-inspector-stat-value text-amber-300">{primaryEffect.value}</span>
                <span className="text-xs font-bold text-slate-300">{primaryEffect.label}</span>
              </div>
            )}
            <div className="mt-1 text-[11px] font-semibold text-slate-300">
              {card.costNl} NL · {targetLabel} · {card.cooldown === 0 ? 'Không hồi chiêu' : `Hồi chiêu ${card.cooldown} vòng`}
            </div>
            <ul className="mt-2 space-y-1 text-xs text-slate-200">
              {summaries.map((s) => (
                <li key={s}>• {s}</li>
              ))}
            </ul>
          </section>

          <section className="rpg-inspector-section p-3" aria-label="Điều kiện mở khóa">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              ĐIỀU KIỆN MỞ KHÓA
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-100">
                {card.unlockStage > 0 ? `Hoàn thành Ải ${card.unlockStage}` : 'Nhận từ Cửa hàng hoặc Nhiệm vụ'}
              </span>
              {card.unlockStage > 0 && (
                <span
                  className={
                    profile.highestStageCleared >= card.unlockStage
                      ? 'text-[11px] font-bold text-emerald-300'
                      : 'text-[11px] font-semibold text-slate-400'
                  }
                >
                  {profile.highestStageCleared >= card.unlockStage ? 'Đã đạt' : 'Chưa đạt'}
                </span>
              )}
            </div>
          </section>
        </div>
      ) : (
        /* STATE 1 & 2: Owned Card Inspector */
        <div className="space-y-3 text-xs" data-testid="card-inspector-owned">
          {/* Hero Panel */}
          <div className={`rpg-inspector-hero rpg-card-tile--owned rpg-rarity-${rarMeta.key} flex items-center gap-3 p-3`}>
            <div className={`rpg-card-thumb rpg-card-thumb--${rarMeta.key} relative shrink-0`}>
              <img
                src={card.artPath}
                alt=""
                width={84}
                height={84}
                className="h-20 w-20 rounded-xl object-cover"
              />
              <span className="rpg-card-nl-badge">⚡ {card.costNl} NL</span>
              <div className="rpg-inspector-art-stars">
                <StarRow filledCount={level} size={10} />
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                {rarMeta.label}
              </div>
              <div className="mt-0.5 text-base font-extrabold uppercase leading-tight text-white">
                {card.name}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                <span className={`rpg-cat-pill rpg-cat-pill--${card.category}`}>{catLabel}</span>
                <span className="rpg-target-pill">{targetLabel}</span>
              </div>

              <div className="mt-2">
                <div className="flex items-center justify-between text-[10px] font-bold">
                  <span className="text-slate-300">Cấp kỹ năng</span>
                  <span className="text-amber-300">{level} / 5</span>
                </div>
                <div className="mt-1 grid grid-cols-5 gap-1" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((seg) => (
                    <span
                      key={seg}
                      className={`rpg-inspector-progress-seg ${
                        seg <= level ? 'rpg-inspector-progress-seg--filled' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Section 01: Combat Effects */}
          <section className="rpg-inspector-section p-3" aria-label="Hiệu quả chiến đấu" data-testid="card-effect-details">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                01 / HIỆU QUẢ CHIẾN ĐẤU
              </h4>
              <button
                type="button"
                onClick={() => setGlossaryOpen((v) => !v)}
                aria-expanded={glossaryOpen}
                aria-label="Giải thích thuật ngữ chiến đấu"
                className="rpg-help-btn"
              >
                ?
              </button>
            </div>

            {glossaryOpen && (
              <div className="mt-2 space-y-1.5 rounded-xl border border-slate-700 bg-slate-950/90 p-2.5 text-[11px] text-slate-200">
                <div className="font-extrabold text-amber-300">Thuật ngữ chiến đấu</div>
                {glossaryItems.map((g) => (
                  <div key={g.term}>
                    <span className="font-bold text-white">{g.term}: </span>
                    <span className="text-slate-300">{g.desc}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-2 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-950/75 px-2.5 py-2 text-center">
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">NĂNG LƯỢNG</div>
                <div className="mt-0.5 text-sm font-extrabold text-amber-300">⚡ {card.costNl} NL</div>
              </div>
              <div className="rounded-xl bg-slate-950/75 px-2.5 py-2 text-center">
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">HỒI CHIÊU</div>
                <div className="mt-0.5 text-sm font-extrabold text-slate-100">
                  {card.cooldown === 0 ? 'Không có' : `${card.cooldown} vòng`}
                </div>
              </div>
            </div>

            {primaryEffect && (
              <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl bg-slate-950/60 px-3 py-2" data-testid="card-effect-preview">
                <div className="min-w-0">
                  <div className="rpg-inspector-stat-value text-amber-300">{primaryEffect.value}</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {primaryEffect.label}
                  </div>
                </div>
                <div className="min-w-0 flex-1 text-right text-[11px] leading-snug text-slate-200">
                  {summaries[0]}
                </div>
              </div>
            )}

            {secondaryEffects.length > 0 && (
              <ul className="mt-2 space-y-1 text-[11px] text-slate-200">
                {summaries.slice(1).map((s) => (
                  <li key={s}>• {s}</li>
                ))}
              </ul>
            )}

            <div className="mt-2 rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-[11px] text-slate-300">
              {card.actionType === 'TACTICAL'
                ? '⇄ Chiến thuật: Vẫn đánh thường sau khi dùng.'
                : '⇄ Thay thế đòn đánh thường.'}
            </div>

            {specialConditions.length > 0 && (
              <div className="mt-2 rounded-lg border border-amber-500/40 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200">
                {specialConditions.map((cond) => (
                  <div key={cond}>⚠ {cond}</div>
                ))}
              </div>
            )}
          </section>

          {/* Deck Status Row */}
          <div className="rpg-inspector-section flex items-center justify-between gap-2 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                  inActiveDeck ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                }`}
                aria-hidden="true"
              >
                {inActiveDeck ? <IconCheck size={12} /> : '•'}
              </span>
              <div className="min-w-0">
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  TRẠNG THÁI BỘ BÀI
                </div>
                <div className={`truncate text-xs font-bold ${inActiveDeck ? 'text-emerald-300' : 'text-slate-300'}`}>
                  {inActiveDeck ? `Đang dùng · Bộ bài ${activeDeckIndex}` : `Chưa trong Bộ bài ${activeDeckIndex}`}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => goToRoute('U20_DECK_BUILDER')}
              className="rpg-btn-secondary min-h-[36px] shrink-0 px-3 text-[11px]"
            >
              {inActiveDeck ? 'Đổi bộ bài' : 'Xếp vào bộ'}
            </button>
          </div>

          {/* Section 02: Upgrade Area (Expanded by default) */}
          <section className="rpg-inspector-section p-3" aria-label="Nâng cấp kỹ năng" data-testid="card-upgrade-effects">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                02 / NÂNG CẤP KỸ NĂNG
              </h4>
              <span className="text-[11px] font-bold text-slate-300">
                {isMax ? 'Cấp tối đa' : `Cấp ${level} → ${level + 1}`}
              </span>
            </div>

            {isMax ? (
              <div className="mt-2.5 flex items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-3 text-center">
                <StarRow filledCount={5} size={14} />
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  MAX LEVEL · CẤP TỐI ĐA 5/5
                </span>
              </div>
            ) : (
              <div className="mt-2 space-y-2.5">
                <div className="flex items-center justify-center gap-3 text-center">
                  <div>
                    <div className="text-[9px] font-bold uppercase text-slate-400">CẤP {level}</div>
                    <StarRow filledCount={level} size={12} />
                  </div>
                  <span className="text-sm font-extrabold text-amber-300">»</span>
                  <div>
                    <div className="text-[9px] font-bold uppercase text-amber-300">CẤP {level + 1}</div>
                    <StarRow filledCount={level + 1} size={12} />
                  </div>
                </div>

                {scalingComparisons.length > 0 ? (
                  <div className="rpg-inspector-upgrade-box space-y-1.5 rounded-xl p-2.5">
                    {scalingComparisons.map((cmp) => (
                      <div key={cmp.key} className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase text-slate-300">{cmp.label}</div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-sm font-extrabold">
                            <span className="text-slate-200">{cmp.prev}</span>
                            <span className="text-emerald-300">→</span>
                            <span className="text-emerald-300">{cmp.next}</span>
                          </div>
                        </div>
                        <span className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[11px] font-extrabold text-emerald-300">
                          +{Math.round((cardLevelFactor(level + 1) / cardLevelFactor(level) - 1) * 1000) / 10}%
                        </span>
                      </div>
                    ))}
                    {card.actionType === 'ATTACK' && card.program[0]?.op === 'HIT' && (() => {
                      const mult = 'mult' in card.program[0] && typeof card.program[0].mult === 'number' ? card.program[0].mult : 1;
                      return (
                        <div className="border-t border-slate-700/60 pt-1.5 text-[10px] text-sky-200">
                          Ví dụ hình nhân DEF 50 (CH ATK 180):{' '}
                          <strong>
                            {Math.floor(180 * mult * cardLevelFactor(level) * (100 / 150))} →{' '}
                            {Math.floor(180 * mult * cardLevelFactor(level + 1) * (100 / 150))} sát thương
                          </strong>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="rounded-xl bg-slate-950/70 px-3 py-2 text-center text-[11px] text-slate-300">
                    Hiệu ứng giữ nguyên khi nâng cấp.
                  </div>
                )}

                <div className="space-y-1.5 rounded-xl bg-slate-950/65 px-3 py-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-300">Vàng</span>
                    <span className={`font-extrabold ${hasEnoughG ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {wallet.goldG.toLocaleString('vi-VN')} / {costG.toLocaleString('vi-VN')} G {hasEnoughG ? '✓' : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2" data-testid="card-fragment-balance">
                    <span className="font-semibold text-slate-300">Mảnh thẻ</span>
                    <span className={`font-extrabold ${hasEnoughFrag ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {wallet.cardFragments} / {costFrag} {hasEnoughFrag ? '✓' : ''} <span className="font-semibold text-slate-400">đang có / cần</span>
                    </span>
                  </div>
                  <button type="button" className="rpg-btn-secondary min-h-[44px] w-full text-xs" onClick={() => setFragmentSourcesOpen(true)}>
                    Cách kiếm mảnh
                  </button>
                </div>

                {!canUpgrade && (
                  <p className="text-center text-[11px] font-semibold text-amber-200">
                    Thu thập thêm{' '}
                    {[
                      !hasEnoughG ? `${(costG - wallet.goldG).toLocaleString('vi-VN')} vàng` : '',
                      !hasEnoughFrag ? `${costFrag - wallet.cardFragments} mảnh thẻ` : '',
                    ]
                      .filter(Boolean)
                      .join(' và ')}{' '}
                    để nâng cấp
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => completeJourneyDemo('J05')}
                  className="min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-800 text-[11px] font-semibold text-slate-200"
                >
                  Tập thử miễn phí (0 G)
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </GameBottomSheet>
    <GameBottomSheet open={fragmentSourcesOpen} onClose={() => setFragmentSourcesOpen(false)} title="Cách kiếm mảnh" variant="dialog">
      <div className="space-y-2 text-xs" data-testid="card-fragment-sources">
        <p className="text-slate-300">Mảnh dùng chung cho thẻ. Mỗi nguồn có giới hạn nhận riêng.</p>
        {([
          { name: 'Nhiệm vụ ngày', Icon: IconScroll, screen: 'U05_MISSIONS', desc: 'Mốc 100 điểm: 2 mảnh/ngày.' },
          { name: 'Chiến dịch', Icon: IconMap, screen: 'U25_CHAPTER_MAP', desc: '15/30/60/90 sao: 2/4/6/8 mảnh, mỗi mốc một lần.' },
          { name: 'Boss tháng', Icon: IconBoss, screen: 'U38_MONTHLY_BOSS', desc: 'Dễ/vừa/khó: 5/10/15 mảnh, lần thắng đầu mỗi mức trong tháng.', lock: profile.highestStageCleared < 10 ? 'Mở sau Ải 10' : undefined },
          { name: 'Thử thách tuần', Icon: IconSwords, screen: 'U42_WEEKLY', desc: 'Thắng theo luật tuần: 3 mảnh/tuần.', lock: profile.highestStageCleared < 15 ? 'Mở sau Ải 15' : undefined },
          { name: 'Tháp thử thách', Icon: IconTower, screen: 'U41_TOWER', desc: 'Tầng 5/10: 5/10 mảnh, lần đầu mỗi tháng.', lock: profile.highestStageCleared < 30 ? 'Mở sau Ải 30' : undefined },
          { name: 'Thành tựu', Icon: IconTrophy, screen: 'U39_ACHIEVEMENTS', desc: 'Sưu tập thẻ, dùng 12 thẻ trong trận thắng, vượt tháp: 5–20 mảnh/mốc.' },
          { name: 'Cửa hàng', Icon: IconShop, screen: 'U35_SHOP', desc: 'Đồng: 10 mảnh/ngày · 1.000 G/10 J. Bạc: 20 mảnh/tuần · 1.800 G/18 J.', lock: profile.highestStageCleared < 3 ? 'Mở sau Ải 3' : undefined },
        ] as const).map(({ name, Icon, screen, desc, ...source }) => (
          <button key={screen} type="button" className="rpg-fragment-source" onClick={() => goToRoute(screen)}>
            <span className="shrink-0 text-amber-300" aria-hidden="true"><Icon size={22} /></span>
            <span className="min-w-0 flex-1"><strong>{name}</strong><span className="rpg-fragment-source-desc">{desc}</span>{'lock' in source && source.lock && <span className="rpg-fragment-source-desc text-amber-300">{source.lock}</span>}</span>
            <span aria-hidden="true">›</span>
          </button>
        ))}
      </div>
    </GameBottomSheet>
    </>
  );
}
