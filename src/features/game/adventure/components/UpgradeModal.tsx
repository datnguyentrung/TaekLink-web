import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { ENHANCEMENT_CATALOG, TECHNIQUE_CATALOG } from '../catalog/skills';
import { getUpgradeVisual } from '../catalog/technique-visuals';
import type {
  EnhancementId,
  RunBuild,
  TechniqueId,
  UpgradeOffer,
} from '../contracts/adventure.types';
import { TechniqueIcon } from './TechniqueIcon';

export interface InfoPreviewState {
  hoveredId: string | null;
  heldId: string | null;
  focusedId: string | null;
}

export const INITIAL_INFO_PREVIEW_STATE: InfoPreviewState = {
  hoveredId: null,
  heldId: null,
  focusedId: null,
};

export type InfoPreviewEvent =
  | { type: 'pointer_enter'; id: string; pointerType: string }
  | { type: 'pointer_leave'; id: string; pointerType: string }
  | { type: 'pointer_down'; id: string }
  | { type: 'pointer_release'; clearHover: boolean }
  | { type: 'focus_visible'; id: string }
  | { type: 'blur'; id: string }
  | { type: 'dismiss' };

export function reduceInfoPreview(
  state: InfoPreviewState,
  event: InfoPreviewEvent
): InfoPreviewState {
  switch (event.type) {
    case 'pointer_enter':
      if (event.pointerType === 'touch') return state;
      return state.hoveredId === event.id ? state : { ...state, hoveredId: event.id };
    case 'pointer_leave':
      if (event.pointerType === 'touch') return state;
      return state.hoveredId === event.id ? { ...state, hoveredId: null } : state;
    case 'pointer_down':
      return { ...state, heldId: event.id, focusedId: null };
    case 'pointer_release':
      return {
        ...state,
        heldId: null,
        hoveredId: event.clearHover ? null : state.hoveredId,
      };
    case 'focus_visible':
      return state.focusedId === event.id ? state : { ...state, focusedId: event.id };
    case 'blur':
      return state.focusedId === event.id ? { ...state, focusedId: null } : state;
    case 'dismiss':
      return INITIAL_INFO_PREVIEW_STATE;
  }
}

export function getActiveInfoId(state: InfoPreviewState): string | null {
  return state.heldId ?? state.hoveredId ?? state.focusedId;
}

function isPointInsideElement(el: HTMLElement, clientX: number, clientY: number): boolean {
  const rect = el.getBoundingClientRect();
  return (
    clientX >= rect.left &&
    clientX <= rect.right &&
    clientY >= rect.top &&
    clientY <= rect.bottom
  );
}

function isKeyboardFocusEvent(el: HTMLElement, recentPointer: boolean): boolean {
  if (recentPointer) return false;
  try {
    return el.matches(':focus-visible');
  } catch {
    return true;
  }
}

interface UpgradeModalProps {
  offer: UpgradeOffer;
  build: RunBuild;
  onSelect: (optionId: string) => void;
}

export function UpgradeModal({ offer, build, onSelect }: UpgradeModalProps) {
  const isBossLoot = offer.source === 'boss_loot';
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [infoPreview, dispatchInfoPreview] = useReducer(
    reduceInfoPreview,
    INITIAL_INFO_PREVIEW_STATE
  );
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [popoverPlacement, setPopoverPlacement] = useState<'above' | 'below'>('above');
  const lastPointerInteractionAtRef = useRef(0);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const activeInfoId = getActiveInfoId(infoPreview);

  useLayoutEffect(() => {
    if (isBossLoot || !activeInfoId) return;
    const panelEl = panelRef.current;
    const cardEl = cardRefs.current[activeInfoId];
    if (!panelEl || !cardEl) return;

    const panelRect = panelEl.getBoundingClientRect();
    const cardRect = cardEl.getBoundingClientRect();
    const spaceAbove = cardRect.top - panelRect.top;
    const spaceBelow = panelRect.bottom - cardRect.bottom;
    setPopoverPlacement(spaceBelow >= Math.max(130, spaceAbove) ? 'below' : 'above');
  }, [activeInfoId, isBossLoot]);

  const markPointerInteraction = () => {
    lastPointerInteractionAtRef.current = Date.now();
  };

  const isRecentPointerInteraction = () =>
    Date.now() - lastPointerInteractionAtRef.current < 300;

  useEffect(() => {
    setSelectedId(null);
    dispatchInfoPreview({ type: 'dismiss' });
  }, [offer.offerId]);

  useEffect(() => {
    if (infoPreview.heldId === null) return;

    const handleGlobalRelease = () => {
      markPointerInteraction();
      dispatchInfoPreview({ type: 'pointer_release', clearHover: true });
    };
    const handleWindowBlur = () => {
      dispatchInfoPreview({ type: 'dismiss' });
    };

    window.addEventListener('pointerup', handleGlobalRelease);
    window.addEventListener('pointercancel', handleGlobalRelease);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('pointerup', handleGlobalRelease);
      window.removeEventListener('pointercancel', handleGlobalRelease);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [infoPreview.heldId]);

  const handleChoose = (optionId: string) => {
    if (selectedId !== null || infoPreview.heldId !== null) return;
    setSelectedId(optionId);
    dispatchInfoPreview({ type: 'dismiss' });
    onSelect(optionId);
  };

  return (
    <div className={isBossLoot ? "boss-loot-overlay" : "modal-backdrop"} role="dialog" aria-modal="true" aria-label="Chọn nâng cấp">
      <div ref={panelRef} className={isBossLoot ? "boss-loot-content" : "modal-panel min-w-0 space-y-3"} data-testid="upgrade-modal">
        {isBossLoot ? (
          <h2 className="boss-loot-heading">Chọn 1 thẻ tăng sức mạnh</h2>
        ) : (
          <>
            <div className="text-center">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                ẤN VÕ ĐẠO • LEO THÁP
              </div>
              <h2 className="mt-1 text-lg font-extrabold text-amber-100">Chọn 1 nâng cấp</h2>
              <p className="mt-0.5 text-[11px] text-slate-300">
                Kỹ thuật mới không thay thế kỹ thuật cũ và được giữ qua cổng Boss.
              </p>
            </div>

            <div
              className="min-w-0 rounded-xl border border-slate-700/80 bg-slate-900/80 px-2.5 py-2 text-[11px]"
              style={{ color: '#a7f3d0', overflowWrap: 'anywhere' }}
            >
              <span className="font-bold text-slate-300">Đã có: </span>
              {build.techniques.map((id) => TECHNIQUE_CATALOG[id]?.shortName ?? id).join(' · ')}
            </div>

          </>
        )}
        <div className={isBossLoot ? "boss-loot-cards" : "min-w-0 space-y-2"}>
          {offer.options.map((opt, idx) => {
            const techSpec =
              opt.category === 'technique'
                ? TECHNIQUE_CATALOG[opt.id as TechniqueId]
                : undefined;
            const enhSpec =
              opt.category === 'enhancement'
                ? ENHANCEMENT_CATALOG[opt.id as EnhancementId]
                : undefined;
            const visual = getUpgradeVisual(opt.id);
            const accentColor = visual?.themeColor ?? techSpec?.color ?? '#fbbf24';
            const displayName = visual?.displayName ?? opt.name;
            const shortBenefit = visual?.shortBenefit ?? opt.description;
            const isDetailVisible = activeInfoId === opt.id;
            const isChosen = selectedId === opt.id;
            const showFallbackIcon = !visual?.artworkPath || Boolean(failedImages[opt.id]);
            const detailDomId = `upgrade-detail-${offer.offerId}-${idx}`;
            const placePopoverBelow = popoverPlacement === 'below';

            return (
              <div
                key={opt.id}
                ref={(el) => {
                  cardRefs.current[opt.id] = el;
                }}
                className="relative min-w-0"
                style={{ zIndex: isDetailVisible ? 25 : 1 }}
              >
                <div
                  style={{ overflow: 'hidden' }}
                  className={[
                    'relative min-w-0 rounded-xl border transition',
                    isChosen
                      ? 'border-amber-300 bg-amber-950/40 ring-2 ring-amber-300/60'
                      : 'border-amber-400/35 bg-slate-800/90 hover:border-amber-300',
                  ].join(' ')}
                >
                  <div className="flex min-w-0" style={{ alignItems: 'stretch' }}>
                    <button
                      type="button"
                      data-testid={`upgrade-opt-${idx}`}
                      disabled={selectedId !== null}
                      onClick={() => handleChoose(opt.id)}
                      className="flex min-w-0 flex-1 items-start gap-2.5 p-2.5 text-left disabled:cursor-default"
                    >
                      <div
                        className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-slate-950"
                        style={{
                          width: 56,
                          height: 64,
                          minWidth: 56,
                          maxWidth: 56,
                          overflow: 'hidden',
                          flexShrink: 0,
                          borderColor: `${accentColor}66`,
                        }}
                      >
                        {!showFallbackIcon && visual ? (
                          <img
                            src={visual.artworkPath}
                            alt={displayName}
                            style={{
                              width: '100%',
                              height: '100%',
                              objectFit: 'cover',
                              objectPosition: 'center 20%',
                              display: 'block',
                            }}
                            onError={() =>
                              setFailedImages((prev) => ({ ...prev, [opt.id]: true }))
                            }
                          />
                        ) : (
                          <TechniqueIcon id={opt.id} size={26} color={accentColor} />
                        )}
                      </div>

                      <div className="min-w-0 flex-1" style={isBossLoot ? undefined : { paddingRight: 36 }}>
                        <div className={`text-sm font-extrabold text-amber-100 ${isBossLoot ? "" : "truncate"}`}>
                          {displayName}
                        </div>

                        <p
                          className={`mt-0.5 text-[11px] text-slate-300 ${isBossLoot ? "" : "line-clamp-2"}`}
                          style={{ lineHeight: 1.35 }}
                        >
                          {shortBenefit}
                        </p>

                        {techSpec ? (
                          <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] font-bold">
                            <span className="rounded bg-rose-950/90 px-1.5 py-0.5 text-rose-200">
                              DMG {techSpec.damage}
                            </span>
                            <span className="rounded bg-slate-900 px-1.5 py-0.5 text-amber-200">
                              {techSpec.cooldown > 0 ? `CD ${techSpec.cooldown}s` : 'Không hồi'}
                            </span>
                            <span
                              className="rounded px-1.5 py-0.5 text-cyan-200"
                              style={{ backgroundColor: 'rgba(8, 47, 73, 0.9)' }}
                            >
                              {visual?.rangeLabel ?? 'Cận chiến'}
                            </span>
                          </div>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] font-bold">
                            <span
                              className="rounded px-1.5 py-0.5 text-cyan-200"
                              style={{ backgroundColor: 'rgba(8, 47, 73, 0.9)' }}
                            >
                              {opt.maxStacks > 1 && opt.maxStacks < 90
                                ? `Cấp ${opt.currentStacks + 1}/${opt.maxStacks}`
                                : opt.id === 'heal'
                                  ? 'Hồi phục'
                                  : 'Nội tại'}
                            </span>
                            <span
                              className="rounded bg-slate-900 px-1.5 py-0.5"
                              style={{ color: '#a7f3d0' }}
                            >
                              {opt.id === 'heal' ? '+25 HP' : 'Cộng dồn'}
                            </span>
                          </div>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid={`upgrade-info-${idx}`}
                      disabled={selectedId !== null}
                      aria-label={`Chi tiết ${displayName}`}
                      aria-expanded={isDetailVisible}
                      aria-controls={detailDomId}
                      aria-describedby={isDetailVisible ? detailDomId : undefined}
                      onPointerEnter={(e) => {
                        if (selectedId !== null) return;
                        dispatchInfoPreview({
                          type: 'pointer_enter',
                          id: opt.id,
                          pointerType: e.pointerType,
                        });
                      }}
                      onPointerLeave={(e) => {
                        dispatchInfoPreview({
                          type: 'pointer_leave',
                          id: opt.id,
                          pointerType: e.pointerType,
                        });
                      }}
                      onPointerDown={(e) => {
                        if (selectedId !== null) return;
                        e.stopPropagation();
                        if (e.pointerType === 'touch') {
                          e.preventDefault();
                        }
                        markPointerInteraction();
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {
                          // Synthetic pointer events in tests may not register an active pointerId.
                        }
                        dispatchInfoPreview({ type: 'pointer_down', id: opt.id });
                      }}
                      onPointerUp={(e) => {
                        e.stopPropagation();
                        markPointerInteraction();
                        try {
                          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          }
                        } catch {
                          // Ignore synthetic capture release errors.
                        }
                        const stillHovered =
                          e.pointerType !== 'touch' &&
                          isPointInsideElement(e.currentTarget, e.clientX, e.clientY);
                        dispatchInfoPreview({
                          type: 'pointer_release',
                          clearHover: !stillHovered,
                        });
                      }}
                      onPointerCancel={(e) => {
                        e.stopPropagation();
                        markPointerInteraction();
                        try {
                          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          }
                        } catch {
                          // Ignore synthetic capture release errors.
                        }
                        dispatchInfoPreview({ type: 'pointer_release', clearHover: true });
                      }}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        markPointerInteraction();
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onFocus={(e) => {
                        if (selectedId !== null) return;
                        if (isKeyboardFocusEvent(e.currentTarget, isRecentPointerInteraction())) {
                          dispatchInfoPreview({ type: 'focus_visible', id: opt.id });
                        }
                      }}
                      onBlur={() => {
                        dispatchInfoPreview({ type: 'blur', id: opt.id });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          e.preventDefault();
                          dispatchInfoPreview({ type: 'dismiss' });
                        } else if (e.key === ' ' || e.key === 'Enter') {
                          e.stopPropagation();
                          e.preventDefault();
                          dispatchInfoPreview({ type: 'focus_visible', id: opt.id });
                        }
                      }}
                      style={{
                        position: 'absolute',
                        top: 0,
                        right: 0,
                        width: 44,
                        height: 44,
                        zIndex: 15,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 0,
                        touchAction: 'none',
                        userSelect: 'none',
                        WebkitUserSelect: 'none',
                        WebkitTouchCallout: 'none',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: '9999px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 12,
                          fontWeight: 700,
                          pointerEvents: 'none',
                          border: isDetailVisible
                            ? '1.5px solid #fbbf24'
                            : '1px solid rgba(100, 116, 139, 0.85)',
                          backgroundColor: isDetailVisible
                            ? 'rgba(120, 53, 15, 0.94)'
                            : 'rgba(15, 23, 42, 0.92)',
                          color: isDetailVisible ? '#fde68a' : '#cbd5e1',
                          boxShadow: isDetailVisible
                            ? '0 0 0 2px rgba(251, 191, 36, 0.25)'
                            : 'none',
                          transition: 'all 120ms ease',
                        }}
                      >
                        ⓘ
                      </span>
                    </button>
                  </div>
                </div>

                {isDetailVisible && (
                  <div
                    id={detailDomId}
                    role="tooltip"
                    data-testid={`upgrade-detail-${idx}`}
                    className="pointer-events-none min-w-0 rounded-xl text-[11px] text-slate-200"
                    style={{
                      position: isBossLoot ? 'relative' : 'absolute',
                      left: 0,
                      right: 0,
                      ...(isBossLoot ? { marginTop: 6 } : placePopoverBelow
                        ? { top: 'calc(100% + 6px)' }
                        : { bottom: 'calc(100% + 6px)' }),
                      zIndex: 30,
                      backgroundColor: '#07101d',
                      border: `1.5px solid ${accentColor}`,
                      boxShadow: '0 14px 30px rgba(0, 0, 0, 0.85)',
                      padding: '8px 10px',
                      lineHeight: 1.4,
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                    }}
                  >
                    <div className="font-extrabold text-amber-200" style={{ marginBottom: 3 }}>
                      {displayName} · Chi tiết
                    </div>
                    <div className="text-slate-100" style={{ marginBottom: 4 }}>
                      {shortBenefit}
                    </div>
                    {techSpec ? (
                      <div className="text-slate-300" style={{ display: 'grid', gap: 2 }}>
                        <div>
                          • Tầm khởi phát:{' '}
                          <strong className="text-cyan-200">
                            {techSpec.activationMin}–{techSpec.activationMax}px
                          </strong>{' '}
                          · Tầm chạm:{' '}
                          <strong className="text-emerald-300">
                            {techSpec.impactMin}–{techSpec.impactMax}px
                          </strong>
                        </div>
                        <div>
                          • Chu kỳ: <strong className="text-white">{techSpec.rate}s</strong> · Áp sát:{' '}
                          <strong className="text-white">{techSpec.step}px</strong> · Nội năng:{' '}
                          <strong className="text-amber-300">+{techSpec.kiGain} KI</strong>
                        </div>
                      </div>
                    ) : (
                      <div className="text-slate-300" style={{ display: 'grid', gap: 2 }}>
                        <div>• Hiệu ứng: {opt.description}</div>
                        <div>
                          • Cộng dồn:{' '}
                          <strong className="text-amber-200">
                            {enhSpec && enhSpec.maxStacks < 90
                              ? `Hiện có ${opt.currentStacks}/${enhSpec.maxStacks} tầng.`
                              : 'Có thể chọn lại khi HP < 90.'}
                          </strong>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
