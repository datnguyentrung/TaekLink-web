import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { ROUTES } from '@/constants/route.constants';
import { CATALOG, defaultParam, paramError } from '../core/rules';
import type { GroupSpec, ParamRule, ParamSpec, ScoringRules, Section } from '../core/rules';
import { useRuleLibrary } from '../hooks/useRuleLibrary';
import { activeSet, editActive } from '../storage/rule-sets';
import { RuleSetBar } from '../ui/RuleSetBar';
import styles from '../ui/styles/rules.module.scss';

const SECTIONS: { id: Section; title: string }[] = [
  { id: 'stance', title: 'Thế tấn' },
  { id: 'technique', title: 'Đòn tay và đá' },
  { id: 'common', title: 'Lỗi chung' },
  { id: 'advanced', title: 'Nâng cao' },
];

function ParamRow({ spec, rule, groupOn, onChange }: { spec: ParamSpec; rule: ParamRule; groupOn: boolean; onChange: (rule: ParamRule) => void }) {
  // what is being typed; null = show the saved value. Saved when the field is left, only if it is valid.
  const [draft, setDraft] = useState<{ min: string; max: string } | null>(null);
  const shown = draft ?? { min: String(rule.min), max: String(rule.max) };
  const num = (s: string) => (s.trim() === '' ? Number.NaN : Number(s.replace(',', '.')));
  const error = draft ? paramError(spec, num(draft.min), num(draft.max)) : null;
  const changed = !rule.on || rule.min !== spec.def[0] || rule.max !== spec.def[1];
  const errorId = `${spec.id}-error`;
  const commit = () => {
    if (!draft || error) return;
    const next = { on: rule.on, min: num(draft.min), max: num(draft.max) };
    setDraft(null);
    if (next.min !== rule.min || next.max !== rule.max) onChange(next);
  };
  const field = (end: 'min' | 'max', label: string) => (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        step={spec.step}
        min={spec.limit[0]}
        max={spec.limit[1]}
        value={shown[end]}
        disabled={!rule.on || !groupOn}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        aria-label={`${spec.label}, ${label}`}
        onChange={(e) => setDraft({ ...shown, [end]: e.target.value })}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  );
  const [from, to] = spec.def;
  return (
    <li className={styles.row} data-off={!rule.on || !groupOn || undefined}>
      <label className={styles.check}>
        <input type="checkbox" checked={rule.on} disabled={!groupOn} onChange={(e) => onChange({ ...rule, on: e.target.checked })} />
        <span>
          {spec.label}
          <small>
            Gốc: {spec.bounds === 'both' ? `${from} – ${to}` : spec.bounds === 'min' ? from : to} {spec.unit}
            {spec.hint ? `. ${spec.hint}` : ''}
          </small>
        </span>
      </label>
      <div className={styles.values}>
        {spec.bounds !== 'max' && field('min', spec.bounds === 'both' ? 'từ' : 'tối thiểu')}
        {spec.bounds !== 'min' && field('max', spec.bounds === 'both' ? 'đến' : 'tối đa')}
        <span className={styles.unit}>{spec.unit}</span>
        <button type="button" className={styles.reset} disabled={!changed} onClick={() => { setDraft(null); onChange(defaultParam(spec)); }} aria-label={`Trả "${spec.label}" về gốc`} title="Về gốc">
          <RotateCcw size={14} aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p id={errorId} className={styles.bad} role="alert">
          {error} Chưa lưu.
        </p>
      )}
    </li>
  );
}

function Group({ group, rules, edit }: { group: GroupSpec; rules: ScoringRules; edit: (change: (r: ScoringRules) => ScoringRules) => void }) {
  const on = rules.groups[group.id] !== false;
  const detectOn = rules.detect?.[group.id] !== false;
  return (
    <fieldset className={styles.group}>
      <legend className={styles.srOnly}>{group.title}</legend>
      <div className={styles.groupHead}>
        <h3>{group.title}</h3>
        {group.switchable && (
          <div className={styles.groupToggles}>
            {group.section === 'stance' && (
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={detectOn}
                  onChange={(e) => edit((r) => ({ ...r, detect: { ...r.detect, [group.id]: e.target.checked } }))}
                />
                <span>Nhận diện kỹ thuật này</span>
              </label>
            )}
            <label className={styles.check}>
              <input type="checkbox" checked={on} onChange={(e) => edit((r) => ({ ...r, groups: { ...r.groups, [group.id]: e.target.checked } }))} />
              <span>Chấm kỹ thuật này</span>
            </label>
          </div>
        )}
      </div>
      <ul>
        {group.params.map((spec) => (
          <ParamRow key={spec.id} spec={spec} rule={rules.params[spec.id]} groupOn={on} onChange={(rule) => edit((r) => ({ ...r, params: { ...r.params, [spec.id]: rule } }))} />
        ))}
      </ul>
    </fieldset>
  );
}

export function PoomsaeRulesPage() {
  const library = useRuleLibrary();
  const set = activeSet(library.library);
  const edit = (change: (r: ScoringRules) => ScoringRules) => library.update((l) => editActive(l, change));
  return (
    <div className={styles.page}>
      <RuleSetBar page={ROUTES.SUPPORT_POOMSAE_LIMITS} rules={library} />
      <p className={styles.hint}>Bỏ chọn "Chấm kỹ thuật này" để không trừ lỗi. Bỏ chọn "Nhận diện kỹ thuật này" ở thế tấn để không bao giờ xuất ra tên tấn đó (máy tự chọn tấn gần nhất đang bật).</p>
      {SECTIONS.map((section) => (
        <section key={section.id} aria-labelledby={`sec-${section.id}`}>
          <h2 id={`sec-${section.id}`}>{section.title}</h2>
          <div className={styles.grid}>
            {CATALOG.filter((g) => g.section === section.id).map((g) => (
              <Group key={`${g.id}:${library.revision}`} group={g} rules={set.rules} edit={edit} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export default PoomsaeRulesPage;
