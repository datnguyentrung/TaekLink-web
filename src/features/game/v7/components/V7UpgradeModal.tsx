import type { RunBuild, UpgradeOffer } from '../contracts/v7.types';
import { TECHNIQUE_CATALOG } from '../catalog/skills';

interface V7UpgradeModalProps {
  offer: UpgradeOffer;
  build: RunBuild;
  onSelect: (optionId: string) => void;
}

export function V7UpgradeModal({ offer, build, onSelect }: V7UpgradeModalProps) {
  const isBossLoot = offer.source === 'boss_loot';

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
          {offer.options.map((opt, idx) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`v7-upgrade-opt-${idx}`}
              onClick={() => onSelect(opt.id)}
              className="w-full rounded-xl border border-amber-400/40 bg-slate-800/90 p-3 text-left transition hover:border-amber-300 hover:bg-slate-800"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-amber-200">
                  ✦ {opt.name}
                </span>
                <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                  {opt.category === 'technique'
                    ? 'Kỹ thuật'
                    : opt.maxStacks > 1
                      ? `Cấp ${opt.currentStacks + 1}/${opt.maxStacks}`
                      : 'Nội tại'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-300">{opt.description}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
