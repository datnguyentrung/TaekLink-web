import { useState } from 'react';
import { ENROLLMENT_CHANNEL_OPTIONS } from '../../constants/knowledge.constants';
import type {
  EnrollmentChannel,
  EnrollmentStepFormPayload,
} from '../../types/knowledge.types';
import { TrainingPlanPicker } from '../CatalogPickers';
import {
  FormField,
  KnowledgeRadioGroup,
  KnowledgeSectionCard,
  KnowledgeTagListInput,
  type FloatingFormProps,
} from '../KnowledgeFormControls';
import { useFloatingFormDraftSync, useFloatingFormSubmit } from '../knowledgeFormHooks';
import styles from '../knowledge.module.scss';

export function EnrollmentStepForm({
  tenantId,
  initialValues,
  onValuesChange,
  onSubmit,
  submitRef,
  onValidChange,
}: FloatingFormProps<EnrollmentStepFormPayload>) {
  const [stepOrder, setStepOrder] = useState(
    initialValues?.step_order != null ? String(initialValues.step_order) : '1',
  );
  const [title, setTitle] = useState(initialValues?.title ?? '');
  const [description, setDescription] = useState(initialValues?.description ?? '');
  const [requiredDocuments, setRequiredDocuments] = useState<string[]>(
    initialValues?.required_documents ?? [],
  );
  const [channel, setChannel] = useState<EnrollmentChannel>(
    initialValues?.channel ?? 'HYBRID',
  );
  const [trainingPlanIds, setTrainingPlanIds] = useState<string[]>(
    initialValues?.training_plan_ids ?? [],
  );

  const parsedOrder = Number(stepOrder);
  const validOrder = Number.isInteger(parsedOrder) && parsedOrder >= 1;

  const buildPayload = (): EnrollmentStepFormPayload => ({
    tenant_id: tenantId,
    ...(initialValues?.step_code ? { step_code: initialValues.step_code } : {}),
    step_order: parsedOrder,
    title: title.trim(),
    description: description.trim(),
    required_documents: requiredDocuments,
    channel,
    training_plan_ids: trainingPlanIds,
  });

  const handleSave = () => {
    onSubmit(buildPayload());
  };

  const isValid = Boolean(title.trim() && description.trim() && validOrder);
  useFloatingFormSubmit(submitRef, handleSave, isValid, onValidChange);
  useFloatingFormDraftSync(buildPayload(), onValuesChange);

  return (
    <div className={styles.formStack}>
      <KnowledgeSectionCard title="Chi tiết bước đăng ký">
        <FormField
          label="Thứ tự *"
          value={stepOrder}
          onChangeText={setStepOrder}
          type="number"
        />
        <FormField
          label="Tên bước *"
          placeholder="VD: Đăng ký thông tin & chọn lịch tập"
          value={title}
          onChangeText={setTitle}
        />
        <FormField
          label="Hướng dẫn chi tiết *"
          placeholder="Mô tả thao tác phụ huynh/học viên cần làm..."
          value={description}
          onChangeText={setDescription}
          multiline
        />
        <KnowledgeRadioGroup
          label="Kênh thực hiện *"
          options={ENROLLMENT_CHANNEL_OPTIONS}
          value={channel}
          onChange={setChannel}
        />
        <KnowledgeTagListInput
          label="Hồ sơ cần chuẩn bị"
          placeholder="VD: 1 ảnh 3x4, bản sao giấy khai sinh"
          items={requiredDocuments}
          onChange={setRequiredDocuments}
        />
        <TrainingPlanPicker
          label="Các gói đào tạo áp dụng (tùy chọn)"
          value={trainingPlanIds}
          onChange={setTrainingPlanIds}
        />
      </KnowledgeSectionCard>
    </div>
  );
}
