import { useState } from 'react';
import type { CenterProfileFormPayload } from '../../types/knowledge.types';
import { BranchPicker } from '../CatalogPickers';
import {
  FormField,
  KnowledgeSectionCard,
  type FloatingFormProps,
} from '../KnowledgeFormControls';
import { useFloatingFormDraftSync, useFloatingFormSubmit } from '../knowledgeFormHooks';
import styles from '../knowledge.module.scss';

export function CenterProfileForm({
  tenantId,
  initialValues,
  onValuesChange,
  onSubmit,
  submitRef,
  onValidChange,
}: FloatingFormProps<CenterProfileFormPayload>) {
  const [title, setTitle] = useState(initialValues?.title ?? '');
  const [history, setHistory] = useState(initialValues?.history ?? '');
  const [vision, setVision] = useState(initialValues?.vision ?? '');
  const [mission, setMission] = useState(initialValues?.mission ?? '');
  const [email, setEmail] = useState(initialValues?.email ?? '');
  const [zaloUrl, setZaloUrl] = useState(initialValues?.zalo_url ?? '');
  const [facebookUrl, setFacebookUrl] = useState(initialValues?.facebook_url ?? '');
  const [websiteUrl, setWebsiteUrl] = useState(initialValues?.website_url ?? '');
  const [supportHours, setSupportHours] = useState(initialValues?.support_hours ?? '');
  const [branchIds, setBranchIds] = useState<number[]>(initialValues?.branch_ids ?? []);

  const buildPayload = (): CenterProfileFormPayload => ({
    tenant_id: tenantId,
    title: title.trim(),
    history: history.trim() || undefined,
    vision: vision.trim() || undefined,
    mission: mission.trim() || undefined,
    email: email.trim() || undefined,
    zalo_url: zaloUrl.trim() || undefined,
    facebook_url: facebookUrl.trim() || undefined,
    website_url: websiteUrl.trim() || undefined,
    support_hours: supportHours.trim() || undefined,
    branch_ids: branchIds,
  });

  const handleSave = () => {
    onSubmit(buildPayload());
  };

  const isValid = Boolean(title.trim());
  useFloatingFormSubmit(submitRef, handleSave, isValid, onValidChange);
  useFloatingFormDraftSync(buildPayload(), onValuesChange);

  return (
    <div className={styles.formStack}>
      <KnowledgeSectionCard title="Thông tin giới thiệu">
        <FormField
          label="Tên trung tâm hiển thị *"
          placeholder="VD: Taekwondo Văn Quán"
          value={title}
          onChangeText={setTitle}
        />
        <FormField
          label="Lịch sử hình thành"
          placeholder="Mô tả lịch sử thành lập võ đường..."
          value={history}
          onChangeText={setHistory}
          multiline
        />
        <FormField
          label="Tầm nhìn"
          placeholder="Tầm nhìn phát triển của trung tâm..."
          value={vision}
          onChangeText={setVision}
          multiline
        />
        <FormField
          label="Sứ mệnh"
          placeholder="Sứ mệnh đào tạo học viên..."
          value={mission}
          onChangeText={setMission}
          multiline
        />
      </KnowledgeSectionCard>

      <KnowledgeSectionCard title="Kênh liên hệ mở rộng">
        <div className={styles.rowGrid2}>
          <FormField
            label="Email liên hệ"
            placeholder="contact@taekwondovanquan.vn"
            value={email}
            onChangeText={setEmail}
            type="email"
          />
          <FormField
            label="Khung giờ trực tư vấn"
            placeholder="VD: 08:00 - 21:00 hằng ngày"
            value={supportHours}
            onChangeText={setSupportHours}
          />
        </div>
        <div className={styles.rowGrid2}>
          <FormField
            label="Zalo URL"
            placeholder="https://zalo.me/..."
            value={zaloUrl}
            onChangeText={setZaloUrl}
            type="url"
          />
          <FormField
            label="Facebook Fanpage URL"
            placeholder="https://facebook.com/..."
            value={facebookUrl}
            onChangeText={setFacebookUrl}
            type="url"
          />
        </div>
        <FormField
          label="Website URL"
          placeholder="https://..."
          value={websiteUrl}
          onChangeText={setWebsiteUrl}
          type="url"
        />
        <BranchPicker label="Cơ sở áp dụng" multiple value={branchIds} onChange={setBranchIds} />
      </KnowledgeSectionCard>
    </div>
  );
}
