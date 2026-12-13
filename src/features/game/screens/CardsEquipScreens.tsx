import { useState } from 'react';
import { CARDS_BY_ID, GAME_CATALOG } from '../catalog';
import { computeEquipmentRateBp } from '../combat/local-combat-engine';
import { SubScreenHeader } from '../components/SubScreenHeader';
import { useGameStore } from '../state/useGameStore';
import { GameBottomSheet } from '../ui/GameBottomSheet';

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

export function CardsScreen() {
  const { ownedCards, wallet, navigate, upgradeCard } = useGameStore();
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [detailCardId, setDetailCardId] = useState<string | null>(null);

  const filtered = GAME_CATALOG.cards.cards.filter((c) => (catFilter === 'ALL' ? true : c.category === catFilter));
  const detailCard = detailCardId ? CARDS_BY_ID.get(detailCardId) ?? null : null;
  const detailOwned = detailCardId ? ownedCards[detailCardId] : undefined;

  return (
    <div className="space-y-3 pb-4">
      <SubScreenHeader
        title={`Kho thẻ (${Object.keys(ownedCards).length}/36)`}
        fallback="U04_HUB"
        rightSlot={
          <button type="button" onClick={() => navigate('U20_DECK_BUILDER')} className="min-h-[40px] rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950">
            Bộ bài (12)
          </button>
        }
      />

      <div className="flex items-center justify-between rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs">
        <span className="font-bold text-amber-300">Vàng: {wallet.goldG} G</span>
        <span className="font-bold text-cyan-300">Mảnh thẻ: {wallet.cardFragments}</span>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-0.5 text-[11px]">
        {[
          { k: 'ALL', l: 'Tất cả' },
          { k: 'T', l: 'Tấn công' },
          { k: 'P', l: 'Phòng thủ' },
          { k: 'H', l: 'Hồi phục' },
          { k: 'S', l: 'Hỗ trợ' },
        ].map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => setCatFilter(t.k)}
            className={`min-h-[38px] shrink-0 rounded-xl px-3 font-bold ${catFilter === t.k ? 'rpg-btn-primary' : 'rpg-btn-secondary'}`}
          >
            {t.l}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        {filtered.map((c) => {
          const owned = ownedCards[c.id];
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setDetailCardId(c.id)}
              className={`rounded-xl border p-2.5 text-left ${owned ? 'border-slate-700 bg-slate-900/90' : 'border-slate-800 bg-slate-950/85 opacity-70'}`}
            >
              <div className="flex items-center gap-2">
                <img src={c.artPath} alt={c.name} className="h-11 w-11 shrink-0 rounded-lg object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold text-white">{c.name}</div>
                  <div className="text-[11px] text-amber-300">{c.costNl} NL · {CATEGORY_LABELS[c.category] ?? c.category}</div>
                  <div className="text-[10px] font-semibold text-emerald-300">{owned ? `Lv.${owned.level}/5` : 'Chưa mở khóa'}</div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <GameBottomSheet open={detailCard !== null} onClose={() => setDetailCardId(null)} title={detailCard?.name ?? 'Chi tiết thẻ'}>
        {detailCard && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-3 rounded-xl bg-slate-900/90 p-3">
              <img src={detailCard.artPath} alt={detailCard.name} className="h-16 w-16 shrink-0 rounded-xl object-cover" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-extrabold text-white">{detailCard.name}</div>
                <div className="text-amber-300">{detailCard.costNl} NL · Hồi {detailCard.cooldown} vòng · {CATEGORY_LABELS[detailCard.category] ?? detailCard.category}</div>
                <div className="mt-1 text-slate-300">{detailOwned ? `Cấp hiện tại: Lv.${detailOwned.level}/5` : 'Chưa sở hữu'}</div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-700 bg-slate-900/75 p-3 text-slate-200">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">Hiệu ứng kỹ năng</div>
              <p className="mt-1">{detailCard.effectDesc}</p>
            </div>

            {detailOwned && detailOwned.level < 5 && (() => {
              const rar = RANK_MAP[detailCard.rarity] ?? 1;
              const costG = 180 * detailOwned.level * rar;
              const costFrag = 2 * detailOwned.level;
              const canUpgrade = wallet.goldG >= costG && wallet.cardFragments >= costFrag;
              return (
                <div className="space-y-2">
                  <div className="flex justify-between rounded-xl bg-slate-900/90 px-3 py-2 text-[11px]">
                    <span className={wallet.goldG >= costG ? 'text-emerald-300' : 'text-rose-300'}>Cần {costG} G (Có {wallet.goldG})</span>
                    <span className={wallet.cardFragments >= costFrag ? 'text-emerald-300' : 'text-rose-300'}>Cần {costFrag} mảnh (Có {wallet.cardFragments})</span>
                  </div>
                  <button
                    type="button"
                    disabled={!canUpgrade}
                    onClick={() => upgradeCard(detailCard.id)}
                    className="rpg-btn-primary min-h-[46px] w-full text-xs disabled:opacity-45"
                  >
                    Nâng cấp Lv.{detailOwned.level + 1} ({costG} G + {costFrag} mảnh)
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

export function DeckBuilderScreen() {
  const { decks, activeDeckIndex, ownedCards, saveDeck } = useGameStore();
  const current = decks.find((d) => d.presetIndex === activeDeckIndex) ?? decks[0];
  const [selected, setSelected] = useState<string[]>(current.cardIds);
  const [savedMsg, setSavedMsg] = useState(false);

  const toggle = (id: string) => {
    setSavedMsg(false);
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 12 ? [...prev, id] : prev));
  };

  let tCount = 0;
  let phCount = 0;
  for (const id of selected) {
    const c = CARDS_BY_ID.get(id);
    if (c?.category === 'T') tCount++;
    if (c?.category === 'P' || c?.category === 'H') phCount++;
  }
  const deckValid = selected.length === 12 && tCount >= 3 && phCount >= 2;

  return (
    <div className="space-y-3 pb-4" data-testid="deck-builder-screen">
      <SubScreenHeader
        title="Xây bộ bài"
        fallback="U18_CARDS"
        rightSlot={<span className="text-xs font-bold text-amber-300">Đã chọn {selected.length}/12</span>}
      />

      <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 p-2 text-center text-[11px] font-bold">
        <span className={selected.length === 12 ? 'text-emerald-300' : 'text-amber-300'}>Tổng: {selected.length}/12</span>
        <span className={tCount >= 3 ? 'text-emerald-300' : 'text-rose-300'}>Tấn công: {tCount}/3+</span>
        <span className={phCount >= 2 ? 'text-emerald-300' : 'text-rose-300'}>Thủ/Hồi: {phCount}/2+</span>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        {Object.keys(ownedCards).map((id) => {
          const c = CARDS_BY_ID.get(id);
          const on = selected.includes(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => toggle(id)}
              className={`flex min-h-[58px] items-center gap-2 rounded-xl border p-2 text-left ${on ? 'border-emerald-400 bg-emerald-950/60' : 'border-slate-800 bg-slate-900/90'}`}
            >
              {c?.artPath && (
                <img src={c.artPath} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold text-slate-100">{c?.name ?? id}</div>
                <div className="text-[10px] text-amber-300">{c?.costNl ?? 1} NL · {CATEGORY_LABELS[c?.category ?? 'T'] ?? c?.category}</div>
              </div>
            </button>
          );
        })}
      </div>

      {savedMsg && (
        <div className="rounded-xl bg-emerald-950/75 px-3 py-2 text-center text-xs font-bold text-emerald-300">
          ✓ Đã lưu Bộ bài {activeDeckIndex}
        </div>
      )}

      <button
        type="button"
        disabled={!deckValid}
        onClick={() => {
          if (saveDeck(activeDeckIndex, selected)) setSavedMsg(true);
        }}
        className="min-h-[48px] w-full rounded-xl bg-amber-500 font-bold text-slate-950 disabled:opacity-45"
      >
        {deckValid ? `Lưu Bộ bài ${activeDeckIndex}` : 'Cần đủ 12 thẻ (≥3 Tấn công, ≥2 Thủ/Hồi)'}
      </button>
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
                  <div className="truncate font-bold text-white">{item.name}</div>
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
