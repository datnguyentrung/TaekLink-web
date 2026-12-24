import { useState } from 'react';
import type { PoomsaeFormPayload } from '../../types/knowledge.types';
import {
  FormField,
  KnowledgeSectionCard,
  type FloatingFormProps,
} from '../KnowledgeFormControls';
import { useFloatingFormDraftSync, useFloatingFormSubmit } from '../knowledgeFormHooks';
import styles from '../knowledge.module.scss';

export function PoomsaeForm({
  tenantId,
  initialValues,
  onValuesChange,
  onSubmit,
  submitRef,
  onValidChange,
}: FloatingFormProps<PoomsaeFormPayload>) {
  const [name, setName] = useState(initialValues?.name ?? '');
  const [koreanName, setKoreanName] = useState(initialValues?.korean_name ?? '');
  const [movementCount, setMovementCount] = useState(
    initialValues?.movement_count != null ? String(initialValues.movement_count) : '',
  );
  const [level, setLevel] = useState(initialValues?.level ?? '');
  const [description, setDescription] = useState(initialValues?.description ?? '');

  const buildPayload = (): PoomsaeFormPayload => {
    const parsedCount = Number(movementCount.trim());
    return {
      tenant_id: tenantId,
      name: name.trim(),
      korean_name: koreanName.trim() || undefined,
      movement_count:
        Number.isInteger(parsedCount) && parsedCount >= 1 ? parsedCount : undefined,
      level: level.trim() || undefined,
      description: description.trim(),
    };
  };

  const handleSave = () => {
    onSubmit(buildPayload());
  };

  const isValid = Boolean(name.trim() && description.trim());
  useFloatingFormSubmit(submitRef, handleSave, isValid, onValidChange);
  useFloatingFormDraftSync(buildPayload(), onValuesChange);

  return (
    <div className={styles.formStack}>
      <KnowledgeSectionCard title="Thông tin bài quyền">
        <div className={styles.rowGrid2}>
          <FormField
            label="Tên bài quyền *"
            placeholder="VD: Thái Cực 1 (Taegeuk Il Jang)"
            value={name}
            onChangeText={setName}
          />
          <FormField
            label="Tên tiếng Hàn"
            placeholder="VD: 태극 1장"
            value={koreanName}
            onChangeText={setKoreanName}
          />
        </div>
        <div className={styles.rowGrid2}>
          <FormField
            label="Số động tác"
            placeholder="VD: 18"
            value={movementCount}
            onChangeText={setMovementCount}
            type="number"
          />
          <FormField
            label="Cấp độ"
            placeholder="VD: Đai Vàng / Cấp 8"
            value={level}
            onChangeText={setLevel}
          />
        </div>
        <FormField
          label="Mô tả bài quyền *"
          placeholder="Ý nghĩa triết lý, kỹ thuật trọng tâm trong bài quyền..."
          value={description}
          onChangeText={setDescription}
          multiline
        />
      </KnowledgeSectionCard>
    </div>
  );
}
