import { useState } from 'react';
import {
  POLICY_CATEGORY_OPTIONS,
  WEEKDAY_KEYS,
} from '../../constants/knowledge.constants';
import type {
  PolicyCategory,
  PolicyRuleFormPayload,
} from '../../types/knowledge.types';
import { BranchPicker } from '../CatalogPickers';
import {
  FormField,
  KnowledgeDropdownField,
  KnowledgeSectionCard,
  KnowledgeTagListInput,
  type FloatingFormProps,
} from '../KnowledgeFormControls';
import { useFloatingFormDraftSync, useFloatingFormSubmit } from '../knowledgeFormHooks';
import styles from '../knowledge.module.scss';

export function PolicyRuleForm({
  tenantId,
  initialValues,
  onValuesChange,
  onSubmit,
  submitRef,
  onValidChange,
}: FloatingFormProps<PolicyRuleFormPayload>) {
  const [category, setCategory] = useState<PolicyCategory>(
    initialValues?.category ?? 'TRIAL',
  );
  const [title, setTitle] = useState(initialValues?.title ?? '');
  const [summary, setSummary] = useState(initialValues?.summary ?? '');
  const [conditions, setConditions] = useState<string[]>(initialValues?.conditions ?? []);
  const [effectiveFrom, setEffectiveFrom] = useState(initialValues?.effective_from ?? '');
  const [effectiveTo, setEffectiveTo] = useState(initialValues?.effective_to ?? '');
  const [branchIds, setBranchIds] = useState<number[]>(initialValues?.branch_ids ?? []);

  const [operatingHours, setOperatingHours] = useState<Record<string, string>>(
    initialValues?.operating_hours ?? {
      MON: '17:00 - 21:00',
      TUE: '17:00 - 21:00',
      WED: '17:00 - 21:00',
      THU: '17:00 - 21:00',
      FRI: '17:00 - 21:00',
      SAT: '08:00 - 20:00',
      SUN: '08:00 - 18:00',
    },
  );

  const firstPayment = initialValues?.payment_methods?.[0];
  const [paymentMethod, setPaymentMethod] = useState(
    firstPayment?.method ?? 'Chuyển khoản ngân hàng / Tiền mặt',
  );
  const [bankName, setBankName] = useState(firstPayment?.bank_name ?? '');
  const [accountNumber, setAccountNumber] = useState(firstPayment?.account_number ?? '');
  const [accountName, setAccountName] = useState(firstPayment?.account_name ?? '');

  const buildPayload = (): PolicyRuleFormPayload => ({
    tenant_id: tenantId,
    ...(initialValues?.policy_code ? { policy_code: initialValues.policy_code } : {}),
    category,
    title: title.trim(),
    summary: summary.trim(),
    conditions,
    operating_hours: category === 'OPENING_HOURS' ? operatingHours : undefined,
    payment_methods:
      category === 'PAYMENT'
        ? [
            {
              method: paymentMethod.trim(),
              bank_name: bankName.trim() || undefined,
              account_number: accountNumber.trim() || undefined,
              account_name: accountName.trim() || undefined,
            },
          ]
        : undefined,
    effective_from: effectiveFrom.trim() || undefined,
    effective_to: effectiveTo.trim() || undefined,
    branch_ids: branchIds,
  });

  const handleSave = () => {
    onSubmit(buildPayload());
  };

  const isValid = Boolean(title.trim() && summary.trim());
  useFloatingFormSubmit(submitRef, handleSave, isValid, onValidChange);
  useFloatingFormDraftSync(buildPayload(), onValuesChange);

  return (
    <div className={styles.formStack}>
      <KnowledgeSectionCard
        title="Phân loại & Nội dung chính sách"
        subtitle="1 form dùng chung cho Học thử, Giờ mở cửa, Nội quy, Thi đai, Học phí, Thanh toán"
      >
        <KnowledgeDropdownField
          label="Loại chính sách *"
          options={POLICY_CATEGORY_OPTIONS}
          value={category}
          onChange={setCategory}
        />
        <FormField
          label="Tiêu đề chính sách *"
          placeholder="VD: Chính sách học thử miễn phí 1 buổi"
          value={title}
          onChangeText={setTitle}
        />
        <FormField
          label="Nội dung tóm tắt *"
          placeholder="Mô tả chi tiết quy định..."
          value={summary}
          onChangeText={setSummary}
          multiline
        />
        <KnowledgeTagListInput
          label="Điều kiện áp dụng"
          placeholder="Nhập 1 điều kiện rồi nhấn Thêm"
          items={conditions}
          onChange={setConditions}
        />
      </KnowledgeSectionCard>

      {category === 'OPENING_HOURS' ? (
        <KnowledgeSectionCard title="Giờ mở cửa theo thứ">
          <div className={styles.rowGrid2}>
            {WEEKDAY_KEYS.map((day) => (
              <FormField
                key={day.key}
                label={day.label}
                placeholder="VD: 17:00 - 21:00 hoặc Nghỉ"
                value={operatingHours[day.key] ?? ''}
                onChangeText={(text) =>
                  setOperatingHours((prev) => ({ ...prev, [day.key]: text }))
                }
              />
            ))}
          </div>
        </KnowledgeSectionCard>
      ) : null}

      {category === 'PAYMENT' ? (
        <KnowledgeSectionCard title="Thông tin thanh toán">
          <FormField
            label="Hình thức thanh toán"
            value={paymentMethod}
            onChangeText={setPaymentMethod}
          />
          <div className={styles.rowGrid2}>
            <FormField
              label="Ngân hàng"
              placeholder="VD: Vietcombank"
              value={bankName}
              onChangeText={setBankName}
            />
            <FormField
              label="Số tài khoản"
              placeholder="VD: 0123456789"
              value={accountNumber}
              onChangeText={setAccountNumber}
            />
          </div>
          <FormField
            label="Chủ tài khoản"
            placeholder="VD: CLB TAEKWONDO VAN QUAN"
            value={accountName}
            onChangeText={setAccountName}
          />
        </KnowledgeSectionCard>
      ) : null}

      <KnowledgeSectionCard title="Hiệu lực & Cơ sở áp dụng">
        <div className={styles.rowGrid2}>
          <FormField
            label="Hiệu lực từ (YYYY-MM-DD)"
            placeholder="2026-01-01"
            value={effectiveFrom}
            onChangeText={setEffectiveFrom}
          />
          <FormField
            label="Đến ngày (YYYY-MM-DD)"
            placeholder="2026-12-31"
            value={effectiveTo}
            onChangeText={setEffectiveTo}
          />
        </div>
        <BranchPicker
          label="Cơ sở áp dụng (tùy chọn)"
          multiple
          value={branchIds}
          onChange={setBranchIds}
        />
      </KnowledgeSectionCard>
    </div>
  );
}
