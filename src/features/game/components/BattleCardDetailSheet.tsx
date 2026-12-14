import { useMemo } from 'react';
import { CARDS_BY_ID } from '../catalog';
import {
  cardActionDescription,
  cardCooldownDescription,
  cardTargetLabel,
  describeCardEffects,
} from '../catalog/card-effects';
import type { HandSlot } from '../contracts/game.types';
import { GameBottomSheet } from '../ui/GameBottomSheet';
import { IconCheck, IconSwords } from '../ui/GameIcons';

const RARITY_LABELS: Record<string, { label: string; key: string }> = {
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

interface BattleCardDetailSheetProps {
  handSlot: HandSlot | null;
  isUsed: boolean;
  isSelected: boolean;
  canAfford: boolean;
  disabled: boolean;
  assignedHeroName?: string;
  onSelect: (handSlotId: string) => void;
  onUnassign: (handSlotId: string) => void;
  onClose: () => void;
}

export function BattleCardDetailSheet({
  handSlot,
  isUsed,
  isSelected,
  canAfford,
  disabled,
  assignedHeroName,
  onSelect,
  onUnassign,
  onClose,
}: BattleCardDetailSheetProps) {
  const card = handSlot ? CARDS_BY_ID.get(handSlot.cardId) : undefined;
  const level = handSlot?.level ?? 1;

  const effects = useMemo(
    () => (card ? describeCardEffects(card, level) : []),
    [card, level]
  );

  const specialConditions = useMemo(() => {
    if (!card) return [];
    const list: string[] = [];
    if (card.commanderOnly) list.push('Chỉ Chỉ huy mới có thể sử dụng thẻ này.');
    for (const op of card.program) {
      if ('penIfShield' in op && op.penIfShield) {
        list.push('Xuyên giáp chỉ kích hoạt khi địch có khiên lúc bắt đầu hành động.');
      }
      if (op.op === 'TAUNT') {
        list.push('Khiêu khích chỉ có hiệu lực khi võ sĩ đứng ở Hàng trước.');
      }
      if ('onHit' in op && op.onHit) {
        list.push('Hiệu ứng kèm theo chỉ kích hoạt khi đòn đánh trúng và địch còn sống.');
      }
    }
    return list;
  }, [card]);

  if (!handSlot) {
    return <GameBottomSheet open={false} onClose={onClose} children={null} />;
  }

  const rarMeta = card ? (RARITY_LABELS[card.rarity] ?? RARITY_LABELS.WHITE) : RARITY_LABELS.WHITE;
  const catLabel = card ? (CATEGORY_LABELS[card.category] ?? card.category) : 'Tấn công';
  const isFallback = handSlot.fallback || !card;

  const renderFooter = () => {
    if (isUsed && !disabled) {
      return (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              onUnassign(handSlot.handSlotId);
              onClose();
            }}
            className="rpg-btn-secondary min-h-[44px] flex-1 text-xs font-extrabold uppercase tracking-wider"
          >
            Hủy gán thẻ
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rpg-btn-primary min-h-[44px] flex-1 text-xs font-extrabold uppercase tracking-wider"
          >
            Đóng
          </button>
        </div>
      );
    }

    if (!isUsed && !disabled && canAfford) {
      return (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              if (!isSelected) onSelect(handSlot.handSlotId);
              onClose();
            }}
            className="rpg-btn-primary min-h-[44px] flex-1 text-xs font-extrabold uppercase tracking-wider"
          >
            {isSelected ? 'Đang chọn thẻ' : 'Chọn thẻ này'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rpg-btn-secondary min-h-[44px] px-4 text-xs font-extrabold uppercase tracking-wider"
          >
            Đóng
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={onClose}
        className="rpg-btn-secondary min-h-[44px] w-full text-xs font-extrabold uppercase tracking-wider"
      >
        Đóng
      </button>
    );
  };

  return (
    <GameBottomSheet
      open={handSlot !== null}
      onClose={onClose}
      title="MÔ TẢ THẺ KỸ NĂNG"
      variant="dialog"
      sheetClassName="rpg-sheet--inspector"
      footer={renderFooter()}
    >
      <div className="space-y-3 text-xs" data-testid="battle-card-detail-sheet">
        {/* Hero Header */}
        <div className={`rpg-inspector-hero rpg-card-tile--owned rpg-rarity-${rarMeta.key} flex items-center gap-3 p-3`}>
          <div className={`rpg-card-thumb rpg-card-thumb--${rarMeta.key} relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-900`}>
            {!isFallback && card.artPath ? (
              <img
                src={card.artPath}
                alt=""
                width={64}
                height={64}
                className="h-16 w-16 rounded-xl object-cover"
              />
            ) : (
              <IconSwords size={26} className="text-amber-300" />
            )}
            <span className="rpg-card-nl-badge">⚡ {handSlot.costNl} NL</span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
              {isFallback ? 'KỸ NĂNG CƠ BẢN' : rarMeta.label}
            </div>
            <div className="mt-0.5 text-sm font-extrabold uppercase leading-tight text-white">
              {isFallback ? 'Đánh cơ bản' : card.name}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className={`rpg-cat-pill rpg-cat-pill--${card?.category ?? 'T'}`}>{catLabel}</span>
              <span className="rpg-target-pill">Cấp {level}/5</span>
              {isUsed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">
                  <IconCheck size={10} />
                  <span>{assignedHeroName ? `Đã gán: ${assignedHeroName}` : 'Đã gán'}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Cost & Cooldown Grid */}
        <div className="grid grid-cols-2 gap-2">
          <div className="min-w-0 rounded-xl bg-slate-950/75 px-2.5 py-2 text-center">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">NĂNG LƯỢNG</div>
            <div className={`mt-0.5 text-sm font-extrabold ${!canAfford && !isUsed ? 'text-rose-300' : 'text-amber-300'}`}>
              ⚡ {handSlot.costNl} NL
            </div>
            {!canAfford && !isUsed && (
              <div className="text-[10px] font-semibold text-rose-300">Không đủ NL</div>
            )}
          </div>
          <div className="min-w-0 rounded-xl bg-slate-950/75 px-2.5 py-2 text-center">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">HỒI CHIÊU</div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-100">
              {isFallback || card.cooldown === 0 ? 'Không có' : `${card.cooldown} vòng`}
            </div>
          </div>
        </div>

        {isFallback ? (
          <section className="rpg-inspector-section space-y-1.5 p-3">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              HIỆU QUẢ CHIẾN ĐẤU
            </div>
            <p className="text-xs leading-relaxed text-slate-200">
              Đánh cơ bản — Gây 100% ATK lên 1 kẻ địch. Thay thế đòn đánh thường trong vòng.
            </p>
          </section>
        ) : (
          <>
            {/* Target & Action Type */}
            <section className="rpg-inspector-section space-y-1.5 p-3">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                MỤC TIÊU &amp; CÁCH DÙNG
              </div>
              <div className="text-xs font-bold text-amber-200">{cardTargetLabel(card)}</div>
              <p className="text-[11px] leading-relaxed text-slate-300">{cardActionDescription(card)}</p>
              <p className="text-[11px] leading-relaxed text-slate-400">{cardCooldownDescription(card.cooldown)}</p>
            </section>

            {/* Effect Breakdown */}
            <section className="rpg-inspector-section space-y-2 p-3">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                CHI TIẾT HIỆU QUẢ (CẤP {level})
              </div>
              {effects.map((eff) => (
                <div key={eff.key} className="rounded-xl bg-slate-950/70 p-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-200">
                      {eff.label}
                    </span>
                    <span className="text-sm font-extrabold text-amber-300">{eff.value}</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{eff.description}</p>
                </div>
              ))}
            </section>

            {specialConditions.length > 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/35 px-3 py-2 text-[11px] text-amber-200">
                {specialConditions.map((cond) => (
                  <div key={cond}>⚠ {cond}</div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </GameBottomSheet>
  );
}
