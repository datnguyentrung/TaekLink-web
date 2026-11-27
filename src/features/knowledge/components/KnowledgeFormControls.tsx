import clsx from 'clsx';
import { Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Button } from '@/components/ui/Button';
import type { SelectOption } from '../types/knowledge.types';
import styles from './knowledge.module.scss';

export type FloatingFormProps<TPayload> = {
  tenantId: string;
  initialValues?: Partial<TPayload>;
  onValuesChange?: (payload: TPayload) => void;
  onSubmit: (payload: TPayload) => void;
  submitRef?: RefObject<(() => void) | null>;
  onValidChange?: (valid: boolean) => void;
};

export function useFloatingFormSubmit(
  submitRef: RefObject<(() => void) | null> | undefined,
  onSave: () => void,
  isValid: boolean,
  onValidChange: ((valid: boolean) => void) | undefined,
) {
  if (submitRef) {
    submitRef.current = onSave;
  }
  useEffect(() => {
    onValidChange?.(isValid);
  }, [isValid, onValidChange]);
}

export function useFloatingFormDraftSync<TPayload>(
  payload: TPayload,
  onValuesChange: ((payload: TPayload) => void) | undefined,
) {
  const serialized = JSON.stringify(payload);
  const initialSerializedRef = useRef<string | null>(null);
  const onValuesChangeRef = useRef(onValuesChange);
  onValuesChangeRef.current = onValuesChange;

  useEffect(() => {
    if (initialSerializedRef.current === null) {
      initialSerializedRef.current = serialized;
      return;
    }
    if (serialized === initialSerializedRef.current) {
      return;
    }
    onValuesChangeRef.current?.(payload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);
}

export function KnowledgeSectionCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.sectionCard}>
      <div className={styles.sectionHeader}>
        <span className={styles.sectionAccent} />
        <div>
          <h3 className={styles.sectionTitle}>{title}</h3>
          {subtitle ? <p className={styles.sectionSubtitle}>{subtitle}</p> : null}
        </div>
      </div>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  );
}

export function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  type = 'text',
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  multiline?: boolean;
  type?: 'text' | 'email' | 'url' | 'number';
}) {
  return (
    <div className={styles.fieldBlock}>
      <label className={styles.fieldLabel}>{label}</label>
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder={placeholder}
          className={styles.textareaControl}
        />
      ) : (
        <input
          type={type}
          value={value}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder={placeholder}
          className={styles.inputControl}
        />
      )}
    </div>
  );
}

export function KnowledgeDropdownField<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly SelectOption<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className={styles.fieldBlock}>
      <label className={styles.fieldLabel}>{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className={styles.selectControl}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label} {opt.description ? `— ${opt.description}` : ''}
          </option>
        ))}
      </select>
    </div>
  );
}

export function KnowledgeRadioGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly SelectOption<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className={styles.fieldBlock}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.radioList} role="radiogroup" aria-label={label}>
        {options.map((opt) => {
          const selected = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(opt.value)}
              className={clsx(styles.radioRow, selected && styles.radioRowSelected)}
            >
              <span className={clsx(styles.radioOuter, selected && styles.radioOuterSelected)}>
                {selected ? <span className={styles.radioInner} /> : null}
              </span>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {opt.label}
                </div>
                {opt.description ? (
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {opt.description}
                  </div>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function KnowledgeChipMultiSelect<T extends string>({
  label,
  options,
  values,
  onChange,
}: {
  label: string;
  options: readonly SelectOption<T>[];
  values: readonly T[];
  onChange: (next: T[]) => void;
}) {
  const toggle = (itemValue: T) => {
    if (values.includes(itemValue)) {
      onChange(values.filter((v) => v !== itemValue));
    } else {
      onChange([...values, itemValue]);
    }
  };

  return (
    <div className={styles.fieldBlock}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.chipWrap}>
        {options.map((opt) => {
          const active = values.includes(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => toggle(opt.value)}
              className={clsx(styles.selectChip, active && styles.selectChipActive)}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function KnowledgeTagListInput({
  label,
  placeholder,
  items,
  onChange,
}: {
  label: string;
  placeholder: string;
  items: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState('');

  const addItem = () => {
    const trimmed = draft.trim();
    if (!trimmed || items.includes(trimmed)) {
      setDraft('');
      return;
    }
    onChange([...items, trimmed]);
    setDraft('');
  };

  return (
    <div className={styles.fieldBlock}>
      <label className={styles.fieldLabel}>{label}</label>
      <div className={styles.tagInputRow}>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addItem();
            }
          }}
          placeholder={placeholder}
          className={styles.inputControl}
        />
        <Button
          type="button"
          variant="secondary"
          size="md"
          leftIcon={<Plus size={16} />}
          onClick={addItem}
        >
          Thêm
        </Button>
      </div>
      {items.length > 0 ? (
        <div className={styles.tagList}>
          {items.map((item, idx) => (
            <span key={`${item}-${idx}`} className={styles.tagPill}>
              <span>{item}</span>
              <button
                type="button"
                aria-label={`Xóa ${item}`}
                onClick={() => onChange(items.filter((_, i) => i !== idx))}
                style={{ color: 'var(--brand-primary)', display: 'inline-flex' }}
              >
                <X size={14} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function KnowledgeSwitchRow({
  label,
  helper,
  value,
  onValueChange,
}: {
  label: string;
  helper?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  return (
    <div className={styles.switchRow}>
      <div>
        <div className={styles.fieldLabel}>{label}</div>
        {helper ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            {helper}
          </div>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        onClick={() => onValueChange(!value)}
        className={clsx(styles.switchTrack, value && styles.switchTrackActive)}
      >
        <span className={clsx(styles.switchThumb, value && styles.switchThumbActive)} />
      </button>
    </div>
  );
}
