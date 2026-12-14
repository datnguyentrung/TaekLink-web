import { useState } from 'react';
import { CARDS_BY_ID, GAME_CATALOG } from '../catalog';
import { computeEquipmentRateBp } from '../combat/local-combat-engine';
import { SubScreenHeader } from '../components/SubScreenHeader';
import { buildSuggestedDeck, validateDeckV62 } from '../progression/deck-rules.v62';
import { useGameStore } from '../state/useGameStore';
import { CardInspectorSheet } from '../components/CardInspectorSheet';
import { deckCardEffectLines, describeCardEffects } from '../catalog/card-effects';
import { IconLock } from '../ui/GameIcons';

const CATEGORY_LABELS: Record<string, string> = {
  T: 'Tấn công',
  P: 'Phòng thủ',
  H: 'Hồi phục',
  S: 'Hỗ trợ',
  K: 'Đặc biệt',
};

const SLOT_LABELS: Record<string, string> = {
  BODY: 'Võ phục',
  BELT: 'Đai lưng',
  GLOVE: 'Găng tay',
  SHOE: 'Giày đấu',
};

const SET_LABELS: Record<string, string> = {
  KH: 'Khởi Hành',
  BV: 'Bền Vững',
  TC: 'Tốc Chiến',
  PN: 'Phản Công',
  TP: 'Thần Phong',
  HL: 'Hỏa Long',
};

const RANK_MAP: Record<string, number> = {
  WHITE: 1,
  GREEN: 2,
  BLUE: 3,
  PURPLE: 4,
  ORANGE: 5,
  PINK: 6,
  RED: 7,
};

const RARITY_ORDER = ['WHITE', 'GREEN', 'BLUE', 'PURPLE', 'ORANGE', 'PINK', 'RED'] as const;

const RARITY_META: Record<string, { rank: number; shortLabel: string; tierTitle: string; key: string }> = {
  WHITE: { rank: 1, shortLabel: 'Trắng', tierTitle: 'Bậc Trắng · Phổ thông', key: 'white' },
  GREEN: { rank: 2, shortLabel: 'Lục', tierTitle: 'Bậc Lục · Hiếm', key: 'green' },
  BLUE: { rank: 3, shortLabel: 'Lam', tierTitle: 'Bậc Lam · Tinh anh', key: 'blue' },
  PURPLE: { rank: 4, shortLabel: 'Tím', tierTitle: 'Bậc Tím · Sử thi', key: 'purple' },
  ORANGE: { rank: 5, shortLabel: 'Cam', tierTitle: 'Bậc Cam · Huyền thoại', key: 'orange' },
  PINK: { rank: 6, shortLabel: 'Hồng', tierTitle: 'Bậc Hồng · Thần thoại', key: 'pink' },
  RED: { rank: 7, shortLabel: 'Đỏ', tierTitle: 'Bậc Đỏ · Tuyệt đỉnh', key: 'red' },
};

export function CardsScreen() {
  const { ownedCards, wallet, navigate } = useGameStore();
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [ownershipFilter, setOwnershipFilter] = useState<'ALL' | 'OWNED' | 'LOCKED'>('ALL');
  const [rarityFilter, setRarityFilter] = useState<string>('ALL');
  const [detailCardId, setDetailCardId] = useState<string | null>(null);

  const allCards = GAME_CATALOG.cards.cards;
  const ownedCount = allCards.filter((c) => Boolean(ownedCards[c.id])).length;
  const lockedCount = allCards.length - ownedCount;

  const filtered = allCards.filter((c) => {
    if (catFilter !== 'ALL' && c.category !== catFilter) return false;
    if (rarityFilter !== 'ALL' && c.rarity !== rarityFilter) return false;
    const isOwned = Boolean(ownedCards[c.id]);
    if (ownershipFilter === 'OWNED' && !isOwned) return false;
    if (ownershipFilter === 'LOCKED' && isOwned) return false;
    return true;
  });

  const groupedByRarity = RARITY_ORDER.map((rar) => {
    const cardsInTier = filtered
      .filter((c) => c.rarity === rar)
      .sort((a, b) => {
        const aOwned = ownedCards[a.id] ? 1 : 0;
        const bOwned = ownedCards[b.id] ? 1 : 0;
        if (aOwned !== bOwned) return bOwned - aOwned;
        return a.id.localeCompare(b.id);
      });
    const totalInTier = allCards.filter((c) => c.rarity === rar);
    const ownedInTier = totalInTier.filter((c) => Boolean(ownedCards[c.id])).length;
    return {
      rarity: rar,
      meta: RARITY_META[rar],
      cards: cardsInTier,
      ownedInTier,
      totalInTier: totalInTier.length,
    };
  }).filter((g) => g.cards.length > 0);

  const detailCard = detailCardId ? CARDS_BY_ID.get(detailCardId) ?? null : null;

  const resetFilters = () => {
    setCatFilter('ALL');
    setOwnershipFilter('ALL');
    setRarityFilter('ALL');
  };

  return (
    <div className="space-y-3 pb-4" data-testid="cards-screen">
      <SubScreenHeader
        title={`Kho thẻ (${ownedCount}/${allCards.length})`}
        fallback="U04_HUB"
        rightSlot={
          <button type="button" onClick={() => navigate('U20_DECK_BUILDER')} className="min-h-[44px] rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950">
            Bộ bài (12)
          </button>
        }
      />

      <div className="flex items-center justify-between rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs">
        <span className="font-bold text-amber-300">Vàng: {wallet.goldG} G</span>
        <span className="font-bold text-cyan-300">Mảnh thẻ: {wallet.cardFragments}</span>
      </div>

      {/* Ownership status filter */}
      <div className="grid grid-cols-3 gap-1.5 text-[11px]" role="group" aria-label="Lọc theo trạng thái sở hữu">
        {[
          { k: 'ALL' as const, l: `Tất cả (${allCards.length})` },
          { k: 'OWNED' as const, l: `Đã có (${ownedCount})` },
          { k: 'LOCKED' as const, l: `Chưa có (${lockedCount})` },
        ].map((o) => (
          <button
            key={o.k}
            type="button"
            onClick={() => setOwnershipFilter(o.k)}
            aria-pressed={ownershipFilter === o.k}
            className={`min-h-[44px] rounded-xl px-2 font-bold ${ownershipFilter === o.k ? 'rpg-btn-primary' : 'rpg-btn-secondary'}`}
          >
            {o.l}
          </button>
        ))}
      </div>

      {/* Category filter (wrap-safe) */}
      <div className="flex flex-wrap gap-1.5 text-[11px]" role="group" aria-label="Lọc loại thẻ" data-testid="card-category-filters">
        {[
          { k: 'ALL', l: 'Tất cả' },
          { k: 'T', l: 'Tấn công' },
          { k: 'P', l: 'Phòng thủ' },
          { k: 'H', l: 'Hồi phục' },
          { k: 'S', l: 'Hỗ trợ' },
          { k: 'K', l: 'Đặc biệt' },
        ].map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => setCatFilter(t.k)}
            aria-pressed={catFilter === t.k}
            className={`rpg-filter-chip inline-flex items-center gap-1.5 px-3 font-bold ${catFilter === t.k ? 'rpg-filter-chip--active' : ''}`}
          >
            {t.k !== 'ALL' && <span className={`rpg-cat-dot rpg-cat-dot--${t.k}`} aria-hidden="true" />}
            <span>{t.l}</span>
          </button>
        ))}
      </div>

      {/* Rarity filter */}
      <div className="flex flex-wrap gap-1.5 text-[11px]" role="group" aria-label="Lọc theo cấp bậc">
        <button
          type="button"
          onClick={() => setRarityFilter('ALL')}
          aria-pressed={rarityFilter === 'ALL'}
          className={`rpg-filter-chip rpg-filter-chip--compact px-2.5 font-bold ${rarityFilter === 'ALL' ? 'rpg-filter-chip--active' : ''}`}
        >
          Mọi bậc
        </button>
        {RARITY_ORDER.map((rar) => {
          const meta = RARITY_META[rar];
          return (
            <button
              key={rar}
              type="button"
              onClick={() => setRarityFilter(rar)}
              aria-pressed={rarityFilter === rar}
              className={`rpg-filter-chip rpg-filter-chip--compact inline-flex items-center gap-1.5 px-2.5 font-bold ${rarityFilter === rar ? 'rpg-filter-chip--active' : ''}`}
            >
              <span className={`rpg-rarity-dot rpg-rarity-dot--${meta.key}`} aria-hidden="true" />
              <span>{meta.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Grouped by Rarity Tier */}
      {groupedByRarity.length === 0 ? (
        <div className="rpg-panel flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-slate-300">
          <span>Không có thẻ nào khớp bộ lọc hiện tại.</span>
          <button type="button" onClick={resetFilters} className="rpg-btn-primary min-h-[44px] px-4 text-xs">
            Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByRarity.map((group) => (
            <section key={group.rarity} className="space-y-2" aria-label={group.meta.tierTitle}>
              <div className={`rpg-tier-header rpg-tier-header--${group.meta.key} flex items-center justify-between px-2.5 py-1.5`}>
                <div className="flex items-center gap-2">
                  <span className={`rpg-rarity-dot rpg-rarity-dot--${group.meta.key}`} aria-hidden="true" />
                  <span className="text-xs font-extrabold text-slate-100">{group.meta.tierTitle}</span>
                </div>
                <span className="text-[11px] font-bold text-slate-300">
                  {group.ownedInTier}/{group.totalInTier} đã có
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                {group.cards.map((c) => {
                  const owned = ownedCards[c.id];
                  const rarMeta = RARITY_META[c.rarity] ?? RARITY_META.WHITE;
                  const catLabel = CATEGORY_LABELS[c.category] ?? c.category;
                  const lockText = c.unlockStage > 0 ? `Chưa có · Ải ${c.unlockStage}` : 'Chưa có';
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-label={`Xem thẻ ${c.name} (${rarMeta.shortLabel}, ${catLabel}, ${owned ? `Đã có Lv.${owned.level}` : lockText})`}
                      data-card-id={c.id}
                      onClick={() => setDetailCardId(c.id)}
                      className={`rpg-card-tile flex flex-col justify-between p-2.5 text-left ${
                        owned ? `rpg-card-tile--owned rpg-rarity-${rarMeta.key}` : 'rpg-card-tile--locked'
                      }`}
                    >
                      <div>
                        <div className="flex items-start gap-2">
                          <div className={`rpg-card-thumb relative shrink-0 ${owned ? `rpg-card-thumb--${rarMeta.key}` : 'rpg-card-thumb--locked'}`}>
                            <img
                              src={c.artPath}
                              alt=""
                              width={48}
                              height={48}
                              className="h-12 w-12 rounded-lg object-cover"
                              onError={(e) => { e.currentTarget.style.display = 'none'; }}
                            />
                            <span className="rpg-card-nl-badge">{c.costNl} NL</span>
                            {!owned && (
                              <span className="rpg-card-lock-overlay" aria-hidden="true">
                                <IconLock size={14} />
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className={`min-w-0 text-xs font-extrabold ${owned ? 'text-white' : 'text-slate-300'}`}>
                              {c.name}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <span className={`rpg-cat-pill rpg-cat-pill--${c.category}`}>{catLabel}</span>
                            </div>
                          </div>
                        </div>

                        <p className={`mt-2 line-clamp-2 text-[11px] leading-tight ${owned ? 'text-slate-200' : 'text-slate-400'}`}>
                          {describeCardEffects(c, owned?.level ?? 1).map((effect) => `${effect.label}: ${effect.value}`).join(' · ')}
                        </p>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-1 pt-1">
                        {owned ? (
                          <span className="rpg-status-pill--owned">Đã có · Lv.{owned.level}/5</span>
                        ) : (
                          <span className="rpg-status-pill--locked inline-flex items-center gap-1">
                            <IconLock size={11} />
                            <span>{lockText}</span>
                          </span>
                        )}
                        {c.commanderOnly && (
                          <span className="text-[9px] font-extrabold text-amber-300">Chỉ huy</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <CardInspectorSheet card={detailCard} onClose={() => setDetailCardId(null)} />
    </div>
  );
}

export function DeckBuilderScreen() {
  const { decks, activeDeckIndex, ownedCards, profile, startVersion, guide, saveDeck, editTutorialDeck } = useGameStore();
  const current = decks.find((d) => d.presetIndex === activeDeckIndex) ?? decks[0];
  const [localSelected, setSelected] = useState<string[]>(current.cardIds);
  const isGuidedDeck = guide.coreState === 'ACTIVE' && ['F62.06', 'F62.07'].includes(guide.coreStepId);
  const selected = isGuidedDeck ? guide.checkpoint?.deckDraft ?? current.cardIds : localSelected;
  const [savedMsg, setSavedMsg] = useState(false);

  const check = validateDeckV62(selected, ownedCards, profile.highestStageCleared, startVersion === 'V60');
  const rule = check.rule;
  const inCoreDeck =
    guide.coreState === 'ACTIVE' &&
    (guide.coreStepId === 'F62.06' || guide.coreStepId === 'F62.07');

  const toggle = (id: string) => {
    if (isGuidedDeck) { editTutorialDeck(id); return; }
    setSavedMsg(false);
    setSelected((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < rule.maxCards
          ? [...prev, id]
          : prev,
    );
  };

  const applySuggested = () => {
    setSavedMsg(false);
    setSelected(buildSuggestedDeck(ownedCards, profile.highestStageCleared));
  };

  const cardGroups = Object.entries(CATEGORY_LABELS).map(([category, label]) => ({
    category,
    label,
    cards: GAME_CATALOG.cards.cards
      .filter((card) => ownedCards[card.id] && card.category === category)
      .sort((a, b) => (RANK_MAP[b.rarity] ?? 0) - (RANK_MAP[a.rarity] ?? 0) || a.id.localeCompare(b.id)),
  })).filter((group) => group.cards.length > 0);

  return (
    <div className="rpg-deck-builder space-y-3" data-testid="deck-builder-screen">
      <SubScreenHeader
        title="Xây bộ bài"
        fallback="U18_CARDS"
        rightSlot={<span className="text-xs font-bold text-amber-300">Đã chọn {selected.length}/{rule.maxCards}</span>}
      />

      <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 p-2 text-center text-[11px] font-bold">
        <span className={selected.length >= rule.minCards && selected.length <= rule.maxCards ? 'text-emerald-300' : 'text-amber-300'}>
          Tổng: {selected.length}/{rule.maxCards}
        </span>
        <span className={check.tCount >= rule.minAttack ? 'text-emerald-300' : 'text-rose-300'}>
          Tấn công: {check.tCount}/{rule.minAttack}+
        </span>
        <span className={check.phCount >= rule.minDefenseOrHeal ? 'text-emerald-300' : 'text-rose-300'}>
          Thủ/Hồi: {check.phCount}/{rule.minDefenseOrHeal}+
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-300">Mốc hiện tại: <strong className="text-amber-200">{rule.label}</strong></span>
        <button
          type="button"
          onClick={applySuggested}
          className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 font-bold text-sky-200"
        >
          Dùng bộ gợi ý
        </button>
      </div>

      <div className="space-y-3 text-xs" data-tutorial-anchor="deck.cards">
        {cardGroups.map((group) => (
          <section key={group.category} aria-label={group.label} data-deck-category={group.category}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-amber-300">{group.label}</h3>
              <span className="text-[11px] text-slate-300">Đã chọn {group.cards.filter((card) => selected.includes(card.id)).length}/{group.cards.length}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
        {group.cards.map((c) => {
          const id = c.id;
          const on = selected.includes(id);
          const rarMeta = RARITY_META[c?.rarity ?? 'WHITE'] ?? RARITY_META.WHITE;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              data-card-id={id}
              data-tutorial-anchor={`deck.card.${id}`}
              data-rarity-rank={RANK_MAP[c.rarity]}
              onClick={() => toggle(id)}
              className={`flex min-h-[58px] flex-col gap-2 rounded-xl border p-2 text-left ${on ? 'border-emerald-400 bg-emerald-950/60' : `rpg-card-tile--owned rpg-rarity-${rarMeta.key}`}`}
            >
              <div className="flex w-full min-w-0 items-center gap-2">
              {c?.artPath && (
                <img src={c.artPath} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
              )}
              <div className="min-w-0 flex-1">
                <div className="min-w-0 font-bold text-slate-100">{c?.name ?? id}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                  <span className="font-bold text-amber-300">{c?.costNl ?? 1} NL</span>
                  <span className={`rpg-rarity-pill rpg-rarity-pill--${rarMeta.key}`}>{rarMeta.shortLabel}</span>
                  {c.commanderOnly && <span className="text-amber-300">Chỉ huy</span>}
                </div>
              </div>
              </div>
              <div className="w-full text-[11px] leading-relaxed text-slate-200" data-testid="deck-card-effect">
                {deckCardEffectLines(c, ownedCards[id].level).map((line) => <div key={line}>{line}</div>)}
              </div>
            </button>
          );
        })}
            </div>
          </section>
        ))}
      </div>

      <div className="rpg-deck-save-overlay" data-testid="deck-save-overlay">
      {savedMsg && (
        <div className="rounded-xl bg-emerald-950/75 px-3 py-2 text-center text-xs font-bold text-emerald-300">
          ✓ Đã lưu Bộ bài {activeDeckIndex}
        </div>
      )}

      <button
        type="button"
        disabled={!check.valid}
        data-tutorial-anchor="deck.save"
        data-testid="deck-save-btn"
        onClick={() => {
          if (saveDeck(activeDeckIndex, selected)) setSavedMsg(true);
        }}
        className="min-h-[48px] w-full rounded-xl bg-amber-500 font-bold text-slate-950 disabled:opacity-45"
      >
        {check.valid
          ? inCoreDeck
            ? 'Lưu & tới ải 1'
            : `Lưu Bộ bài ${activeDeckIndex}`
          : check.error ?? 'Chưa đủ điều kiện bộ bài'}
      </button>
      </div>
    </div>
  );
}

export function EquipmentScreen() {
  const { ownedEquipment, wallet, profile, buyEquipment, equipItem, upgradeEquipment, breakthroughEquipment } = useGameStore();
  return (
    <div className="space-y-3 pb-4">
      <SubScreenHeader
        title="Trang bị Chỉ huy"
        fallback="U04_HUB"
        rightSlot={<span className="text-xs font-extrabold text-amber-300">{wallet.goldG} G</span>}
      />
      <p className="text-[11px] text-slate-300">Trang bị giúp tăng chỉ số nền và kích hoạt hiệu ứng bộ cho Chỉ huy trong trận đấu.</p>
      <div className="space-y-2">
        {GAME_CATALOG.equipment.items.map((item) => {
          const owned = ownedEquipment[item.id];
          const rateBp = owned ? computeEquipmentRateBp(owned.rarityRank, owned.level) : 400;
          const rar = GAME_CATALOG.equipment.rarities.find((r) => r.rank === (owned?.rarityRank ?? 1));
          const stageOk = profile.highestStageCleared >= item.unlockStage;
          const goldOk = wallet.goldG >= item.costG;
          const upgradeCost = owned ? 12 * owned.level * owned.rarityRank : 0;

          return (
            <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900/90 p-3 text-xs" style={{ borderLeftWidth: 4, borderLeftColor: rar?.color ?? '#B5BCC9' }}>
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <img src={item.iconPath} alt={item.name} className="h-11 w-11 shrink-0 rounded-lg bg-slate-950 object-contain" />
                <div className="min-w-0 flex-1">
                  <div className="min-w-0 font-bold text-white">{item.name}</div>
                  <div className="text-[11px] text-slate-300">
                    {SLOT_LABELS[item.slot] ?? item.slot} (+{(rateBp / 100).toFixed(1)}% {item.statKey}) · Bộ {SET_LABELS[item.setId] ?? item.setId}
                    {owned ? ` · ${rar?.name} Lv.${owned.level}` : ''}
                  </div>
                  {!owned && !stageOk && (
                    <div className="text-[10px] font-semibold text-rose-300">Cần vượt Ải {item.unlockStage} để mở</div>
                  )}
                </div>
              </div>
              {!owned ? (
                <button
                  type="button"
                  disabled={!stageOk || !goldOk}
                  onClick={() => buyEquipment(item.id)}
                  className="min-h-[44px] shrink-0 rounded-xl bg-amber-500 px-3 font-bold text-slate-950 disabled:opacity-40"
                >
                  {stageOk ? `${item.costG} G` : `Ải ${item.unlockStage}`}
                </button>
              ) : (
                <div className="flex shrink-0 gap-1.5">
                  <button type="button" onClick={() => equipItem(item.id)} className={`min-h-[44px] rounded-lg px-2.5 font-semibold ${owned.equippedSlot ? 'bg-emerald-700 text-white' : 'bg-slate-700 text-slate-100'}`}>
                    {owned.equippedSlot ? 'Đang mặc' : 'Mặc'}
                  </button>
                  {owned.level < 10 ? (
                    <button type="button" disabled={wallet.goldG < upgradeCost} onClick={() => upgradeEquipment(item.id)} className="min-h-[44px] rounded-lg bg-emerald-500 px-2.5 font-bold text-slate-950 disabled:opacity-40">
                      Nâng ({upgradeCost}G)
                    </button>
                  ) : (
                    <button type="button" onClick={() => breakthroughEquipment(item.id)} className="min-h-[44px] rounded-lg bg-purple-500 px-2.5 font-bold text-white">
                      Đột phá
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
