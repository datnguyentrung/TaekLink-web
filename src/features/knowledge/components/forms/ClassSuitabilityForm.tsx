import { useState } from 'react';
import { TARGET_GOAL_OPTIONS } from '../../constants/knowledge.constants';
import type {
  ClassSuitabilityFormPayload,
  TargetGoal,
} from '../../types/knowledge.types';
import { CoursePicker, TrainingPlanPicker } from '../CatalogPickers';
import {
  FormField,
  KnowledgeChipMultiSelect,
  KnowledgeSectionCard,
  KnowledgeTagListInput,
  type FloatingFormProps,
} from '../KnowledgeFormControls';
import { useFloatingFormDraftSync, useFloatingFormSubmit } from '../knowledgeFormHooks';
import styles from '../knowledge.module.scss';

const PRESET_GOAL_VALUES = new Set<string>(TARGET_GOAL_OPTIONS.map((o) => o.value));

export function ClassSuitabilityForm({
  tenantId,
  initialValues,
  onValuesChange,
  onSubmit,
  submitRef,
  onValidChange,
}: FloatingFormProps<ClassSuitabilityFormPayload>) {
  const [minAge, setMinAge] = useState(
    initialValues?.min_age != null ? String(initialValues.min_age) : '6',
  );
  const [maxAge, setMaxAge] = useState(
    initialValues?.max_age != null ? String(initialValues.max_age) : '',
  );
  const [targetGoals, setTargetGoals] = useState<TargetGoal[]>(() => {
    const presets = (initialValues?.target_goals ?? []).filter((g): g is TargetGoal =>
      PRESET_GOAL_VALUES.has(g),
    );
    return presets.length ? presets : ['FITNESS'];
  });
  const [customGoals, setCustomGoals] = useState<string[]>(() =>
    (initialValues?.target_goals ?? []).filter((g) => !PRESET_GOAL_VALUES.has(g)),
  );
  const [curriculumSummary, setCurriculumSummary] = useState(
    initialValues?.curriculum_summary ?? '',
  );
  const [curriculumModules, setCurriculumModules] = useState<string[]>(
    initialValues?.curriculum_modules ?? [],
  );
  const [prerequisites, setPrerequisites] = useState(initialValues?.prerequisites ?? '');
  const [courseId, setCourseId] = useState<string | undefined>(initialValues?.course_id);
  const [trainingPlanIds, setTrainingPlanIds] = useState<string[]>(
    initialValues?.training_plan_ids ?? [],
  );

  const parsedMin = Number(minAge);
  const trimmedMax = maxAge.trim();
  const parsedMax = trimmedMax === '' ? undefined : Number(trimmedMax);
  const validAges =
    Number.isInteger(parsedMin) &&
    parsedMin >= 0 &&
    parsedMin <= 100 &&
    (parsedMax === undefined ||
      (Number.isInteger(parsedMax) &&
        parsedMax >= 0 &&
        parsedMax <= 100 &&
        parsedMin <= parsedMax));

  const mergedGoals = Array.from(
    new Set([
      ...targetGoals,
      ...customGoals.map((g) => g.trim()).filter(Boolean),
    ]),
  );

  const buildPayload = (): ClassSuitabilityFormPayload => ({
    tenant_id: tenantId,
    ...(initialValues?.profile_code ? { profile_code: initialValues.profile_code } : {}),
    min_age: parsedMin,
    max_age: parsedMax,
    target_goals: mergedGoals,
    curriculum_summary: curriculumSummary.trim() || undefined,
    curriculum_modules: curriculumModules,
    prerequisites: prerequisites.trim() || undefined,
    course_id: courseId || undefined,
    training_plan_ids: trainingPlanIds,
  });

  const handleSave = () => {
    onSubmit(buildPayload());
  };

  useFloatingFormDraftSync(buildPayload(), onValuesChange);

  const isValid = Boolean(validAges && mergedGoals.length > 0);
  useFloatingFormSubmit(submitRef, handleSave, isValid, onValidChange);

  return (
    <div className={styles.formStack}>
      <KnowledgeSectionCard title="Tiêu chí độ tuổi & Mục tiêu">
        <div className={styles.rowGrid2}>
          <FormField
            label="Tuổi tối thiểu *"
            value={minAge}
            onChangeText={setMinAge}
            type="number"
          />
          <FormField
            label="Tuổi tối đa (tùy chọn)"
            placeholder="Để trống nếu không giới hạn"
            value={maxAge}
            onChangeText={setMaxAge}
            type="number"
          />
        </div>
        <KnowledgeChipMultiSelect
          label="Mục tiêu tập luyện phù hợp *"
          options={TARGET_GOAL_OPTIONS}
          values={targetGoals}
          onChange={setTargetGoals}
        />
        <KnowledgeTagListInput
          label="Mục tiêu khác (có thể thêm nhiều)"
          placeholder="VD: Chuẩn bị thi đấu quốc gia, phục hồi vận động..."
          items={customGoals}
          onChange={setCustomGoals}
        />
      </KnowledgeSectionCard>

      <KnowledgeSectionCard title="Nội dung giáo trình & Lớp áp dụng">
        <FormField
          label="Tóm tắt giáo trình"
          placeholder="Tổng quan nội dung học theo từng giai đoạn..."
          value={curriculumSummary}
          onChangeText={setCurriculumSummary}
          multiline
        />
        <KnowledgeTagListInput
          label="Các học phần / chủ đề chi tiết"
          placeholder="VD: Tuần 1-4: Tấn pháp & Đòn đá cơ bản"
          items={curriculumModules}
          onChange={setCurriculumModules}
        />
        <FormField
          label="Yêu cầu đầu vào bổ sung"
          placeholder="VD: Đã có đai vàng trở lên..."
          value={prerequisites}
          onChangeText={setPrerequisites}
        />
        <CoursePicker
          label="Lớp học áp dụng (tùy chọn)"
          value={courseId}
          onChange={setCourseId}
        />
        <TrainingPlanPicker
          label="Các gói đào tạo áp dụng"
          value={trainingPlanIds}
          onChange={setTrainingPlanIds}
        />
      </KnowledgeSectionCard>
    </div>
  );
}
