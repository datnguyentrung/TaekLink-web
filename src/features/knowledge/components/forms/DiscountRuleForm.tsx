import { useState } from 'react';
import { DISCOUNT_TYPE_OPTIONS } from '../../constants/knowledge.constants';
import type {
  DiscountRuleFormPayload,
  DiscountType,
} from '../../types/knowledge.types';
import { BranchPicker, TrainingPlanPicker } from '../CatalogPickers';
import {
  FormField,
  KnowledgeRadioGroup,
  KnowledgeSectionCard,
  KnowledgeSwitchRow,
  type FloatingFormProps,
} from '../KnowledgeFormControls';
import { useFloatingFormDraftSync, useFloatingFormSubmit } from '../knowledgeFormHooks';
import styles from '../knowledge.module.scss';

export function DiscountRuleForm({
  tenantId,
  initialValues,
  onValuesChange,
  onSubmit,
  submitRef,
  onValidChange,
}: FloatingFormProps<DiscountRuleFormPayload>) {
  const [name, setName] = useState(initialValues?.name ?? '');
  const [discountType, setDiscountType] = useState<DiscountType>(
    initialValues?.discount_type ?? 'PERCENTAGE',
  );
  const [discountValue, setDiscountValue] = useState(
    initialValues?.discount_value != null ? String(initialValues.discount_value) : '',
  );
  const [minMonths, setMinMonths] = useState(
    initialValues?.min_months != null ? String(initialValues.min_months) : '1',
  );
  const [minStudents, setMinStudents] = useState(
    initialValues?.min_students != null ? String(initialValues.min_students) : '1',
  );
  const [promoCode, setPromoCode] = useState(initialValues?.promo_code ?? '');
  const [stackable, setStackable] = useState(initialValues?.stackable ?? false);
  const [priority, setPriority] = useState(
    initialValues?.priority != null ? String(initialValues.priority) : '10',
  );
  const [applicablePlanIds, setApplicablePlanIds] = useState<string[]>(
    initialValues?.applicable_plan_ids ?? [],
  );
  const [validFrom, setValidFrom] = useState(initialValues?.valid_from ?? '');
  const [validTo, setValidTo] = useState(initialValues?.valid_to ?? '');
  const [description, setDescription] = useState(initialValues?.description ?? '');
  const [branchIds, setBranchIds] = useState<number[]>(initialValues?.branch_ids ?? []);

  const parsedValue = Number(discountValue);
  const parsedMonths = Number(minMonths);
  const parsedStudents = Number(minStudents);
  const parsedPriority = Number(priority);
  const validValue =
    Number.isFinite(parsedValue) &&
    parsedValue > 0 &&
    (discountType !== 'PERCENTAGE' || parsedValue <= 100);

  const buildPayload = (): DiscountRuleFormPayload => ({
    tenant_id: tenantId,
    ...(initialValues?.rule_code ? { rule_code: initialValues.rule_code } : {}),
    name: name.trim(),
    discount_type: discountType,
    discount_value: parsedValue,
    min_months: Math.max(1, Number.isInteger(parsedMonths) ? parsedMonths : 1),
    min_students: Math.max(1, Number.isInteger(parsedStudents) ? parsedStudents : 1),
    promo_code: promoCode.trim() || undefined,
    stackable,
    priority: Math.max(0, Number.isInteger(parsedPriority) ? parsedPriority : 10),
    applicable_plan_ids: applicablePlanIds,
    valid_from: validFrom.trim() || undefined,
    valid_to: validTo.trim() || undefined,
    description: description.trim() || undefined,
    branch_ids: branchIds,
  });

  const handleSave = () => {
    onSubmit(buildPayload());
  };

  useFloatingFormDraftSync(buildPayload(), onValuesChange);

  const isValid = Boolean(name.trim() && validValue);
  useFloatingFormSubmit(submitRef, handleSave, isValid, onValidChange);

  return (
    <div className={styles.formStack}>
      <KnowledgeSectionCard title="Thông tin quy tắc ưu đãi">
        <FormField
          label="Tên chương trình ưu đãi *"
          placeholder="VD: Ưu đãi đóng học phí 6 tháng"
          value={name}
          onChangeText={setName}
        />
        <KnowledgeRadioGroup
          label="Loại giảm giá *"
          options={DISCOUNT_TYPE_OPTIONS}
          value={discountType}
          onChange={setDiscountType}
        />
        <FormField
          label={
            discountType === 'PERCENTAGE' ? 'Giá trị giảm (%) *' : 'Số tiền giảm (VNĐ) *'
          }
          placeholder={discountType === 'PERCENTAGE' ? 'VD: 10' : 'VD: 200000'}
          value={discountValue}
          onChangeText={setDiscountValue}
          type="number"
        />
      </KnowledgeSectionCard>

      <KnowledgeSectionCard title="Điều kiện áp dụng & Cộng dồn">
        <div className={styles.rowGrid2}>
          <FormField
            label="Số tháng tối thiểu *"
            value={minMonths}
            onChangeText={setMinMonths}
            type="number"
          />
          <FormField
            label="Số học viên tối thiểu *"
            value={minStudents}
            onChangeText={setMinStudents}
            type="number"
          />
        </div>
        <div className={styles.rowGrid2}>
          <FormField
            label="Mã khuyến mãi hiển thị (nếu có)"
            placeholder="VD: TKD2026"
            value={promoCode}
            onChangeText={setPromoCode}
          />
          <FormField
            label="Thứ tự ưu tiên"
            value={priority}
            onChangeText={setPriority}
            type="number"
          />
        </div>
        <KnowledgeSwitchRow
          label="Cho phép cộng dồn ưu đãi"
          helper="Bật nếu ưu đãi này được áp dụng cùng lúc với ưu đãi khác"
          value={stackable}
          onValueChange={setStackable}
        />
        <div className={styles.rowGrid2}>
          <FormField
            label="Từ ngày (YYYY-MM-DD)"
            placeholder="2026-01-01"
            value={validFrom}
            onChangeText={setValidFrom}
          />
          <FormField
            label="Đến ngày (YYYY-MM-DD)"
            placeholder="2026-12-31"
            value={validTo}
            onChangeText={setValidTo}
          />
        </div>
        <TrainingPlanPicker
          label="Các gói học áp dụng (tùy chọn)"
          value={applicablePlanIds}
          onChange={setApplicablePlanIds}
        />
        <BranchPicker
          label="Cơ sở áp dụng (tùy chọn)"
          multiple
          value={branchIds}
          onChange={setBranchIds}
        />
        <FormField
          label="Mô tả điều kiện ưu đãi"
          placeholder="Ghi chú thêm cho tư vấn viên & chatbot..."
          value={description}
          onChangeText={setDescription}
          multiline
        />
      </KnowledgeSectionCard>
    </div>
  );
}
