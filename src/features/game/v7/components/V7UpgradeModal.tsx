import { useEffect, useState } from 'react';
import { ENHANCEMENT_CATALOG, TECHNIQUE_CATALOG } from '../catalog/skills';
import { getUpgradeVisual } from '../catalog/technique-visuals';
import type {
  EnhancementId,
  RunBuild,
  TechniqueId,
  UpgradeOffer,
} from '../contracts/v7.types';
import { V7TechniqueIcon } from './V7TechniqueIcon';

interface V7UpgradeModalProps {
  offer: UpgradeOffer;
  build: RunBuild;
  onSelect: (optionId: string) => void;
}

export function V7UpgradeModal({ offer, build, onSelect }: V7UpgradeModalProps) {
  const isBossLoot = offer.source === 'boss_loot';
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expandedInfoId, setExpandedInfoId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSelectedId(null);
    setExpandedInfoId(null);
  }, [offer.offerId]);

  const handleChoose = (optionId: string) => {
    if (selectedId !== null) return;
    setSelectedId(optionId);
    onSelect(optionId);
  };

  return (
    <div className="v7-modal-backdrop" role="dialog" aria-modal="true" aria-label="Chọn nâng cấp">
      <div className="v7-modal-panel space-y-3" data-testid="v7-upgrade-modal">
        <div className="text-center">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
            {isBossLoot ? 'ẤN VÕ ĐẠO • RƠI TỪ BOSS' : 'ẤN VÕ ĐẠO • LEO THÁP'}
          </div>
          <h2 className="mt-1 text-lg font-extrabold text-amber-100">Chọn 1 nâng cấp</h2>
          <p className="mt-0.5 text-[11px] text-slate-300">
            {isBossLoot
              ? 'Trận đấu tạm dừng. Chọn buff tạm cho lượt đánh Boss này.'
              : 'Kỹ thuật mới không thay thế kỹ thuật cũ và được giữ qua cổng Boss.'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-2.5 py-2 text-[11px] text-emerald-200">
          <span className="font-bold text-slate-300">Đã có: </span>
          {build.techniques.map((id) => TECHNIQUE_CATALOG[id]?.shortName ?? id).join(' · ')}
        </div>

        <div className="space-y-2">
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
            const isExpanded = expandedInfoId === opt.id;
            const isChosen = selectedId === opt.id;
            const showFallbackIcon = !visual?.artworkPath || Boolean(failedImages[opt.id]);

            return (
              <div
                key={opt.id}
                style={{ overflow: 'hidden' }}
                className={[
                  'relative min-w-0 rounded-xl border transition',
                  isChosen
                    ? 'border-amber-300 bg-amber-950/40 ring-2 ring-amber-300/60'
                    : 'border-amber-400/35 bg-slate-800/90 hover:border-amber-300',
                ].join(' ')}
              >
                <div className="flex items-stretch">
                  <button
                    type="button"
                    data-testid={`v7-upgrade-opt-${idx}`}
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
                        <V7TechniqueIcon id={opt.id} size={26} color={accentColor} />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 pr-6">
                      <div className="truncate text-sm font-extrabold text-amber-100">
                        {displayName}
                      </div>

                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-300">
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
                          <span className="rounded bg-sky-950/90 px-1.5 py-0.5 text-sky-200">
                            {visual?.rangeLabel ?? 'Cận chiến'}
                          </span>
                        </div>
                      ) : (
                        <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] font-bold">
                          <span className="rounded bg-sky-950/90 px-1.5 py-0.5 text-sky-200">
                            {opt.maxStacks > 1 && opt.maxStacks < 90
                              ? `Cấp ${opt.currentStacks + 1}/${opt.maxStacks}`
                              : opt.id === 'heal'
                                ? 'Hồi phục'
                                : 'Nội tại'}
                          </span>
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 text-emerald-200">
                            {opt.id === 'heal' ? '+25 HP' : 'Cộng dồn'}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    data-testid={`v7-upgrade-info-${idx}`}
                    aria-label={`Chi tiết ${displayName}`}
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedInfoId((prev) => (prev === opt.id ? null : opt.id))
                    }
                    style={{ position: 'absolute', top: 8, right: 8, width: 28, height: 28 }}
                    className="flex items-center justify-center rounded-full border border-slate-600/80 bg-slate-900/90 text-xs font-bold text-slate-300 hover:border-amber-300 hover:text-amber-200"
                  >
                    ⓘ
                  </button>
                </div>

                {isExpanded && (
                  <div
                    className="border-t border-slate-700/70 bg-slate-950/75 px-3 py-2 text-[11px] leading-relaxed text-slate-300"
                    data-testid={`v7-upgrade-detail-${idx}`}
                  >
                    {techSpec ? (
                      <div className="space-y-0.5">
                        <div>
                          • Tầm khởi phát: <strong className="text-sky-200">{techSpec.activationMin}–{techSpec.activationMax}px</strong> · Tầm chạm: <strong className="text-emerald-200">{techSpec.impactMin}–{techSpec.impactMax}px</strong>
                        </div>
                        <div>
                          • Chu kỳ: <strong>{techSpec.rate}s</strong> · Áp sát: <strong>{techSpec.step}px</strong> · Nội năng: <strong>+{techSpec.kiGain} KI</strong>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        <div>• Hiệu ứng: {opt.description}</div>
                        <div>
                          • Cộng dồn:{' '}
                          {enhSpec && enhSpec.maxStacks < 90
                            ? `Hiện có ${opt.currentStacks}/${enhSpec.maxStacks} tầng.`
                            : 'Có thể chọn lại khi HP < 90.'}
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
