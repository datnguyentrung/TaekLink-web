import { useState } from 'react';
import {
  CONCEPT_CATEGORY_OPTIONS,
  TARGET_AUDIENCE_OPTIONS,
} from '../../constants/knowledge.constants';
import type {
  ConceptCategory,
  TaekwondoConceptFormPayload,
  TargetAudience,
} from '../../types/knowledge.types';
import {
  FormField,
  KnowledgeDropdownField,
  KnowledgeRadioGroup,
  KnowledgeSectionCard,
  type FloatingFormProps,
} from '../KnowledgeFormControls';
import { useFloatingFormDraftSync, useFloatingFormSubmit } from '../knowledgeFormHooks';
import styles from '../knowledge.module.scss';

export function TaekwondoConceptForm({
  tenantId,
  initialValues,
  onValuesChange,
  onSubmit,
  submitRef,
  onValidChange,
}: FloatingFormProps<TaekwondoConceptFormPayload>) {
  const [name, setName] = useState(initialValues?.name ?? '');
  const [koreanName, setKoreanName] = useState(initialValues?.korean_name ?? '');
  const [category, setCategory] = useState<ConceptCategory>(
    initialValues?.category ?? 'TECHNIQUE',
  );
  const [targetAudience, setTargetAudience] = useState<TargetAudience>(
    initialValues?.target_audience ?? 'ALL',
  );
  const [description, setDescription] = useState(initialValues?.description ?? '');

  const buildPayload = (): TaekwondoConceptFormPayload => ({
    tenant_id: tenantId,
    name: name.trim(),
    korean_name: koreanName.trim() || undefined,
    category,
    target_audience: targetAudience,
    description: description.trim(),
  });

  const handleSave = () => {
    onSubmit(buildPayload());
  };

  const isValid = Boolean(name.trim() && description.trim());
  useFloatingFormSubmit(submitRef, handleSave, isValid, onValidChange);
  useFloatingFormDraftSync(buildPayload(), onValuesChange);

  return (
    <div className={styles.formStack}>
      <KnowledgeSectionCard title="Kiến thức chuyên môn & Lợi ích">
        <KnowledgeDropdownField
          label="Phân loại kiến thức *"
          options={CONCEPT_CATEGORY_OPTIONS}
          value={category}
          onChange={setCategory}
        />
        <div className={styles.rowGrid2}>
          <FormField
            label="Tên kỹ thuật / luật / lợi ích *"
            placeholder="VD: Đá tống trước hoặc Rèn kỷ luật cho trẻ"
            value={name}
            onChangeText={setName}
          />
          <FormField
            label="Tên tiếng Hàn (nếu có)"
            placeholder="VD: Ap Chagi (앞차기)"
            value={koreanName}
            onChangeText={setKoreanName}
          />
        </div>
        <KnowledgeRadioGroup
          label="Đối tượng áp dụng"
          options={TARGET_AUDIENCE_OPTIONS}
          value={targetAudience}
          onChange={setTargetAudience}
        />
        <FormField
          label="Nội dung giải thích chi tiết *"
          placeholder="Mô tả kỹ thuật thực hiện, ý nghĩa hoặc lợi ích..."
          value={description}
          onChangeText={setDescription}
          multiline
        />
      </KnowledgeSectionCard>
    </div>
  );
}
