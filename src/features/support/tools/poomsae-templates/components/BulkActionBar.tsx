import { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  ARM_LABELS,
  DIRECTION_CATALOG,
  KICK_LABELS,
  SIDES,
  STANCE_LABELS,
  type ArmLabel,
  type Direction,
  type EditableStepPatch,
  type KickLabel,
  type Side,
  type StanceLabel,
} from '../types';
import styles from '../styles/poomsaeTemplates.module.scss';

interface BulkActionBarProps {
  selectedCount: number;
  onApplyPatch: (patch: EditableStepPatch) => void;
  onDeleteSelected: () => void;
  onClearSelection: () => void;
}

export function BulkActionBar({
  selectedCount,
  onApplyPatch,
  onDeleteSelected,
  onClearSelection,
}: BulkActionBarProps) {
  const [field, setField] = useState<keyof EditableStepPatch>('direction');
  const [value, setValue] = useState<string>('FRONT');

  if (selectedCount === 0) return null;

  const getOptionsForField = (targetField: keyof EditableStepPatch): readonly string[] => {
    switch (targetField) {
      case 'stance_label':
        return STANCE_LABELS;
      case 'arm_label':
        return ARM_LABELS;
      case 'kick_label':
        return KICK_LABELS;
      case 'stance_side':
      case 'arm_side':
      case 'kick_side':
        return SIDES;
      case 'direction':
        return DIRECTION_CATALOG.map((d) => d.value);
    }
  };

  const handleFieldChange = (nextField: keyof EditableStepPatch) => {
    setField(nextField);
    const opts = getOptionsForField(nextField);
    setValue(opts[0] ?? 'NONE');
  };

  const handleApply = () => {
    const patch: EditableStepPatch = {};
    if (field === 'stance_label') patch.stance_label = value as StanceLabel;
    else if (field === 'arm_label') patch.arm_label = value as ArmLabel;
    else if (field === 'kick_label') patch.kick_label = value as KickLabel;
    else if (field === 'stance_side') patch.stance_side = value as Side;
    else if (field === 'arm_side') patch.arm_side = value as Side;
    else if (field === 'kick_side') patch.kick_side = value as Side;
    else if (field === 'direction') patch.direction = value as Direction;
    onApplyPatch(patch);
  };

  const options = getOptionsForField(field);

  return (
    <section className={styles.bulkBar} aria-label="Chỉnh sửa hàng loạt dòng đã chọn">
      <div className={styles.bulkLeft}>
        <strong>Đã chọn {selectedCount} dòng</strong>
        <button type="button" className={styles.clearSelectBtn} onClick={onClearSelection}>
          <X size={13} aria-hidden="true" />
          Bỏ chọn
        </button>
      </div>

      <div className={styles.bulkControls}>
        <select
          className={styles.selectControl}
          value={field}
          onChange={(e) => handleFieldChange(e.target.value as keyof EditableStepPatch)}
          aria-label="Chọn cột cần sửa hàng loạt"
        >
          <option value="direction">Hướng (direction)</option>
          <option value="stance_label">Tấn (stance_label)</option>
          <option value="stance_side">Chân tấn (stance_side)</option>
          <option value="arm_label">Đòn tay (arm_label)</option>
          <option value="arm_side">Tay (arm_side)</option>
          <option value="kick_label">Đòn đá (kick_label)</option>
          <option value="kick_side">Chân đá (kick_side)</option>
        </select>

        <select
          className={styles.selectControl}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Giá trị mới cho các dòng đã chọn"
        >
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>

        <Button variant="secondary" size="sm" onClick={handleApply}>
          Áp dụng
        </Button>

        <Button
          variant="danger"
          size="sm"
          leftIcon={<Trash2 size={14} aria-hidden="true" />}
          onClick={onDeleteSelected}
        >
          Xóa đã chọn
        </Button>
      </div>
    </section>
  );
}
