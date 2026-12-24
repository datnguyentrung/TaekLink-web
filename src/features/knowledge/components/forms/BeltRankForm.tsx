import { useState } from 'react';
import type { BeltRankFormPayload } from '../../types/knowledge.types';
import {
  FormField,
  KnowledgeSectionCard,
  KnowledgeTagListInput,
  type FloatingFormProps,
} from '../KnowledgeFormControls';
import { useFloatingFormDraftSync, useFloatingFormSubmit } from '../knowledgeFormHooks';
import styles from '../knowledge.module.scss';

export function BeltRankForm({
  tenantId,
  initialValues,
  onValuesChange,
  onSubmit,
  submitRef,
  onValidChange,
}: FloatingFormProps<BeltRankFormPayload>) {
  const [name, setName] = useState(initialValues?.name ?? '');
  const [rankOrder, setRankOrder] = useState(
    initialValues?.rank_order != null ? String(initialValues.rank_order) : '1',
  );
  const [color, setColor] = useState(initialValues?.color ?? '');
  const [meaning, setMeaning] = useState(initialValues?.meaning ?? '');
  const [minTrainingMonths, setMinTrainingMonths] = useState(
    initialValues?.min_training_months != null
      ? String(initialValues.min_training_months)
      : '3',
  );
  const [examRequirements, setExamRequirements] = useState<string[]>(
    initialValues?.exam_requirements ?? [],
  );
  const [requiredConcepts, setRequiredConcepts] = useState<string[]>(
    initialValues?.required_concepts ?? [],
  );
  const [requiredPoomsae, setRequiredPoomsae] = useState<string[]>(
    initialValues?.required_poomsae ?? [],
  );
  const [nextRankName, setNextRankName] = useState(initialValues?.next_rank_name ?? '');

  const parsedOrder = Number(rankOrder);
  const parsedMonths = Number(minTrainingMonths);
  const validOrder = Number.isInteger(parsedOrder) && parsedOrder >= 1;

  const buildPayload = (): BeltRankFormPayload => ({
    tenant_id: tenantId,
    name: name.trim(),
    rank_order: parsedOrder,
    color: color.trim(),
    meaning: meaning.trim() || undefined,
    min_training_months:
      Number.isInteger(parsedMonths) && parsedMonths >= 0 ? parsedMonths : undefined,
    exam_requirements: examRequirements,
    required_concepts: requiredConcepts,
    required_poomsae: requiredPoomsae,
    next_rank_name: nextRankName.trim() || undefined,
  });

  const handleSave = () => {
    onSubmit(buildPayload());
  };

  const isValid = Boolean(name.trim() && color.trim() && validOrder);
  useFloatingFormSubmit(submitRef, handleSave, isValid, onValidChange);
  useFloatingFormDraftSync(buildPayload(), onValuesChange);

  return (
    <div className={styles.formStack}>
      <KnowledgeSectionCard title="Thông tin cấp đai">
        <FormField
          label="Tên cấp đai *"
          placeholder="VD: Đai Vàng (Cấp 8)"
          value={name}
          onChangeText={setName}
        />
        <div className={styles.rowGrid2}>
          <FormField
            label="Thứ tự cấp đai *"
            placeholder="1"
            value={rankOrder}
            onChangeText={setRankOrder}
            type="number"
          />
          <FormField
            label="Màu đai *"
            placeholder="VD: Vàng"
            value={color}
            onChangeText={setColor}
          />
        </div>
        <FormField
          label="Ý nghĩa màu đai"
          placeholder="Tượng trưng cho hạt giống bắt đầu nảy mầm..."
          value={meaning}
          onChangeText={setMeaning}
          multiline
        />
        <div className={styles.rowGrid2}>
          <FormField
            label="Số tháng tập tối thiểu"
            value={minTrainingMonths}
            onChangeText={setMinTrainingMonths}
            type="number"
          />
          <FormField
            label="Cấp đai kế tiếp"
            placeholder="VD: Đai Xanh Lá"
            value={nextRankName}
            onChangeText={setNextRankName}
          />
        </div>
      </KnowledgeSectionCard>

      <KnowledgeSectionCard title="Yêu cầu thi lên đai">
        <KnowledgeTagListInput
          label="Nội dung kiểm tra"
          placeholder="VD: Đối kháng 1 hiệp, công phá ván"
          items={examRequirements}
          onChange={setExamRequirements}
        />
        <KnowledgeTagListInput
          label="Kỹ thuật bắt buộc"
          placeholder="VD: Ap Chagi, Dollyo Chagi"
          items={requiredConcepts}
          onChange={setRequiredConcepts}
        />
        <KnowledgeTagListInput
          label="Bài quyền bắt buộc"
          placeholder="VD: Taegeuk 1"
          items={requiredPoomsae}
          onChange={setRequiredPoomsae}
        />
      </KnowledgeSectionCard>
    </div>
  );
}
