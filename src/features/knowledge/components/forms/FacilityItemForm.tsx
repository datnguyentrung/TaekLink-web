import { useState } from 'react';
import { FACILITY_CATEGORY_OPTIONS } from '../../constants/knowledge.constants';
import type {
  FacilityCategory,
  FacilityItemFormPayload,
} from '../../types/knowledge.types';
import { BranchPicker } from '../CatalogPickers';
import {
  FormField,
  KnowledgeDropdownField,
  KnowledgeSectionCard,
  type FloatingFormProps,
} from '../KnowledgeFormControls';
import { useFloatingFormDraftSync, useFloatingFormSubmit } from '../knowledgeFormHooks';
import styles from '../knowledge.module.scss';

export function FacilityItemForm({
  tenantId,
  initialValues,
  onValuesChange,
  onSubmit,
  submitRef,
  onValidChange,
}: FloatingFormProps<FacilityItemFormPayload>) {
  const [name, setName] = useState(initialValues?.name ?? '');
  const [category, setCategory] = useState<FacilityCategory>(initialValues?.category ?? 'MAT');
  const [quantityNote, setQuantityNote] = useState(initialValues?.quantity_note ?? '');
  const [description, setDescription] = useState(initialValues?.description ?? '');
  const [branchId, setBranchId] = useState<number | undefined>(initialValues?.branch_id);

  const buildPayload = (): FacilityItemFormPayload => ({
    tenant_id: tenantId,
    name: name.trim(),
    category,
    quantity_note: quantityNote.trim() || undefined,
    description: description.trim(),
    branch_id: branchId,
  });

  const handleSave = () => {
    onSubmit(buildPayload());
  };

  const isValid = Boolean(name.trim() && description.trim());
  useFloatingFormSubmit(submitRef, handleSave, isValid, onValidChange);
  useFloatingFormDraftSync(buildPayload(), onValuesChange);

  return (
    <div className={styles.formStack}>
      <KnowledgeSectionCard title="Thông tin cơ sở vật chất">
        <FormField
          label="Tên trang thiết bị / tiện ích *"
          placeholder="VD: Thảm tập EVA 4cm tiêu chuẩn thi đấu"
          value={name}
          onChangeText={setName}
        />
        <KnowledgeDropdownField
          label="Nhóm cơ sở vật chất *"
          options={FACILITY_CATEGORY_OPTIONS}
          value={category}
          onChange={setCategory}
        />
        <FormField
          label="Quy mô / số lượng"
          placeholder="VD: 200m2 sàn thảm, 20 bộ giáp điện tử"
          value={quantityNote}
          onChangeText={setQuantityNote}
        />
        <BranchPicker
          label="Cơ sở (tùy chọn)"
          value={branchId}
          onChange={setBranchId}
        />
        <FormField
          label="Mô tả chi tiết *"
          placeholder="Chất lượng, độ an toàn, tiện ích phục vụ học viên..."
          value={description}
          onChangeText={setDescription}
          multiline
        />
      </KnowledgeSectionCard>
    </div>
  );
}
