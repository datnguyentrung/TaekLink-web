import type { CardCatalogEntry } from '../catalog';
import { cardUpgradeSummary, summarizeCardEffects } from '../catalog/card-effects';

export function CardEffectDetails({ card, ownedLevel }: { card: CardCatalogEntry; ownedLevel?: number }) {
  const effects = summarizeCardEffects(card, ownedLevel ?? 1);
  const upgradeSummary = ownedLevel === undefined ? null : cardUpgradeSummary(card, ownedLevel);

  return (
    <section className="space-y-2 text-sm leading-relaxed" aria-label="Tác dụng thẻ" data-testid="card-effect-details">
      <div className="rounded-xl border border-slate-700 bg-slate-900/90 p-3" data-testid="card-effect-preview">
        <h4 className="mb-1 font-bold text-amber-300">Tác dụng</h4>
        <ul className="space-y-1 text-slate-100">
          {effects.map((effect) => <li key={effect}>{effect}</li>)}
        </ul>
        <p className="mt-2 text-xs text-slate-300">{card.actionType === 'TACTICAL' ? 'Vẫn đánh thường sau khi dùng.' : 'Thay cho đòn đánh thường.'}</p>
      </div>
      {upgradeSummary && <p className="text-xs font-semibold text-emerald-300" data-testid="card-upgrade-effects">{upgradeSummary}</p>}
    </section>
  );
}
