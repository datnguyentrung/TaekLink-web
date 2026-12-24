import clsx from 'clsx';
import { useRef, useState } from 'react';
import { normalizeStep } from '../domain/sparringRoom';
import type { SparringSide } from '../domain/sparring.types';
import styles from './sparring.module.scss';

const MAX_COMPETITOR_NAME_LENGTH = 30;

export function StepValueInput({
  accessibilityLabel,
  maximum,
  value,
  onChange,
  width,
  height,
  fontSize,
}: {
  accessibilityLabel: string;
  maximum: number;
  value: string;
  onChange: (value: string) => void;
  width: number;
  height: number;
  fontSize: number;
}) {
  const commit = () => onChange(normalizeStep(value, maximum));
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={accessibilityLabel}
      value={value}
      maxLength={String(maximum).length}
      onChange={(e) =>
        onChange(e.target.value.replace(/\D/g, '').slice(0, String(maximum).length))
      }
      onBlur={commit}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          e.currentTarget.blur();
        }
      }}
      className={styles.valueBox}
      style={{
        width,
        height,
        fontSize,
        lineHeight: `${fontSize}px`,
      }}
    />
  );
}

export function EditableTeamName({
  editable,
  name,
  side,
  fontSize,
  marginBottom,
  className,
  onCommit,
}: {
  editable: boolean;
  name: string;
  side: SparringSide;
  fontSize: number;
  marginBottom: number;
  className: string;
  onCommit: (side: SparringSide, name: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const committingRef = useRef(false);

  const finishEditing = () => {
    if (committingRef.current) return;
    committingRef.current = true;
    const normalized = draft.trim();
    if (normalized && normalized !== name) onCommit(side, normalized);
    setEditing(false);
  };

  if (editing && editable) {
    return (
      <input
        type="text"
        aria-label={`Tên võ sĩ ${side === 'red' ? 'đỏ' : 'xanh'}`}
        autoFocus
        maxLength={MAX_COMPETITOR_NAME_LENGTH}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={finishEditing}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            committingRef.current = true;
            setDraft(name);
            setEditing(false);
          } else if (e.key === 'Enter') {
            finishEditing();
          }
        }}
        className={clsx(styles.teamNameInput, className)}
        style={{
          fontSize,
          lineHeight: `${fontSize}px`,
          minHeight: fontSize * 1.2,
          marginBottom,
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className={styles.teamLabelBtn}
      aria-label={editable ? `Sửa tên ${name}` : name}
      disabled={!editable}
      onClick={() => {
        committingRef.current = false;
        setDraft(name);
        setEditing(true);
      }}
    >
      <div
        className={clsx(styles.teamLabel, className)}
        style={{
          fontSize,
          lineHeight: `${fontSize}px`,
          marginBottom,
        }}
      >
        {name}
      </div>
    </button>
  );
}
