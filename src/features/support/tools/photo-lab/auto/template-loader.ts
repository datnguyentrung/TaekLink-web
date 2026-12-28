import {
  ARM_LABELS,
  DIRECTIONS,
  KICK_LABELS,
  SIDES,
  STANCE_LABELS,
} from '../../poomsae-templates/types';
import { createTemplateRepository } from '../../poomsae-templates/core/template-repository';
import type { TemplateStep, TemplateValidationIssue, TemplateValidationReport } from './types';

export const POOMSAE_TEMPLATE_CSV_HEADER = [
  'poomsae_id',
  'step_index',
  'stance_label',
  'stance_side',
  'arm_label',
  'arm_side',
  'kick_label',
  'kick_side',
  'direction',
] as const;

const STANCE_SET = new Set<string>(STANCE_LABELS);
const ARM_SET = new Set<string>(ARM_LABELS);
const KICK_SET = new Set<string>(KICK_LABELS);
const SIDE_SET = new Set<string>(SIDES);
const DIRECTION_SET = new Set<string>(DIRECTIONS);

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

/**
 * Parse and validate `data/poomsae_templates.csv` (9-column schema).
 * - Never mutates or coerces unsupported labels to another label.
 * - Flags continuous step_index gaps, invalid sides/directions, and unsupported enums.
 */
export function parsePoomsaeTemplatesCsv(csvText: string): TemplateValidationReport {
  const normalized = csvText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  const issues: TemplateValidationIssue[] = [];
  const templatesById: Record<string, TemplateStep[]> = {};
  const unsupportedStance = new Set<string>();
  const unsupportedArm = new Set<string>();
  const unsupportedKick = new Set<string>();

  let headerSeen = false;
  let totalRows = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i].trim();
    if (!raw) continue;
    const lineNo = i + 1;
    const cols = parseCsvLine(raw);

    if (!headerSeen) {
      headerSeen = true;
      const matches =
        cols.length === POOMSAE_TEMPLATE_CSV_HEADER.length &&
        POOMSAE_TEMPLATE_CSV_HEADER.every((h, idx) => cols[idx] === h);
      if (!matches) {
        issues.push({
          line: lineNo,
          poomsaeId: '',
          stepIndex: null,
          field: 'header',
          value: raw,
          severity: 'error',
          message: `Header không khớp schema 9 cột: ${POOMSAE_TEMPLATE_CSV_HEADER.join(',')}`,
        });
      }
      continue;
    }

    if (cols.length !== POOMSAE_TEMPLATE_CSV_HEADER.length) {
      issues.push({
        line: lineNo,
        poomsaeId: cols[0] ?? '',
        stepIndex: null,
        field: 'schema',
        value: String(cols.length),
        severity: 'error',
        message: `Dòng ${lineNo} có ${cols.length} cột, yêu cầu đúng 9 cột.`,
      });
      continue;
    }

    const [
      poomsaeId,
      stepIndexRaw,
      stanceLabel,
      stanceSide,
      armLabel,
      armSide,
      kickLabel,
      kickSide,
      direction,
    ] = cols;

    const stepIndex = Number.parseInt(stepIndexRaw, 10);
    if (!poomsaeId) {
      issues.push({
        line: lineNo,
        poomsaeId,
        stepIndex: null,
        field: 'poomsae_id',
        value: poomsaeId,
        severity: 'error',
        message: `Dòng ${lineNo}: thiếu poomsae_id.`,
      });
      continue;
    }

    if (!Number.isInteger(stepIndex) || stepIndex <= 0 || String(stepIndex) !== stepIndexRaw) {
      issues.push({
        line: lineNo,
        poomsaeId,
        stepIndex: null,
        field: 'step_index',
        value: stepIndexRaw,
        severity: 'error',
        message: `Dòng ${lineNo}: step_index không hợp lệ (${stepIndexRaw}).`,
      });
      continue;
    }

    const stanceSupported = STANCE_SET.has(stanceLabel);
    const armSupported = ARM_SET.has(armLabel);
    const kickSupported = KICK_SET.has(kickLabel);
    const stanceSideSupported = SIDE_SET.has(stanceSide);
    const armSideSupported = SIDE_SET.has(armSide);
    const kickSideSupported = SIDE_SET.has(kickSide);
    const directionSupported = DIRECTION_SET.has(direction);

    if (!stanceSupported) {
      unsupportedStance.add(stanceLabel);
      issues.push({
        line: lineNo,
        poomsaeId,
        stepIndex,
        field: 'stance_label',
        value: stanceLabel,
        severity: 'warning',
        message: `Nhãn tấn "${stanceLabel}" chưa có trong STANCE_LABELS (giữ nguyên, cần kiểm duyệt).`,
      });
    }
    if (!armSupported) {
      unsupportedArm.add(armLabel);
      issues.push({
        line: lineNo,
        poomsaeId,
        stepIndex,
        field: 'arm_label',
        value: armLabel,
        severity: 'warning',
        message: `Nhãn tay "${armLabel}" chưa có trong ARM_LABELS (giữ nguyên, cần kiểm duyệt).`,
      });
    }
    if (!kickSupported) {
      unsupportedKick.add(kickLabel);
      issues.push({
        line: lineNo,
        poomsaeId,
        stepIndex,
        field: 'kick_label',
        value: kickLabel,
        severity: 'warning',
        message: `Nhãn đá "${kickLabel}" chưa có trong KICK_LABELS (giữ nguyên, cần kiểm duyệt).`,
      });
    }
    if (!stanceSideSupported) {
      issues.push({
        line: lineNo,
        poomsaeId,
        stepIndex,
        field: 'stance_side',
        value: stanceSide,
        severity: 'error',
        message: `stance_side không hợp lệ: "${stanceSide}".`,
      });
    }
    if (!armSideSupported) {
      issues.push({
        line: lineNo,
        poomsaeId,
        stepIndex,
        field: 'arm_side',
        value: armSide,
        severity: 'error',
        message: `arm_side không hợp lệ: "${armSide}".`,
      });
    }
    if (!kickSideSupported) {
      issues.push({
        line: lineNo,
        poomsaeId,
        stepIndex,
        field: 'kick_side',
        value: kickSide,
        severity: 'error',
        message: `kick_side không hợp lệ: "${kickSide}".`,
      });
    }
    if (!directionSupported) {
      issues.push({
        line: lineNo,
        poomsaeId,
        stepIndex,
        field: 'direction',
        value: direction,
        severity: 'error',
        message: `direction không hợp lệ: "${direction}".`,
      });
    }

    const step: TemplateStep = {
      poomsaeId,
      stepIndex,
      stanceLabel,
      stanceSide,
      armLabel,
      armSide,
      kickLabel,
      kickSide,
      direction,
      stanceSupported,
      armSupported,
      kickSupported,
      sideSupported: {
        stance: stanceSideSupported,
        arm: armSideSupported,
        kick: kickSideSupported,
      },
      directionSupported,
    };

    if (!templatesById[poomsaeId]) {
      templatesById[poomsaeId] = [];
    }
    templatesById[poomsaeId].push(step);
    totalRows++;
  }

  const poomsaeIds = Object.keys(templatesById).sort();

  // Validate continuous step_index (1..N) for every poomsae_id
  for (const id of poomsaeIds) {
    const steps = templatesById[id].sort((a, b) => a.stepIndex - b.stepIndex);
    templatesById[id] = steps;
    for (let i = 0; i < steps.length; i++) {
      const expected = i + 1;
      if (steps[i].stepIndex !== expected) {
        issues.push({
          line: 0,
          poomsaeId: id,
          stepIndex: steps[i].stepIndex,
          field: 'step_index',
          value: String(steps[i].stepIndex),
          severity: 'error',
          message: `${id}: step_index không liên tục (kỳ vọng ${expected}, thực tế ${steps[i].stepIndex}).`,
        });
      }
    }
  }

  const hasErrors = issues.some((issue) => issue.severity === 'error');

  return {
    poomsaeIds,
    templatesById,
    totalRows,
    valid: !hasErrors && totalRows > 0,
    issues,
    unsupportedLabels: {
      stance: [...unsupportedStance].sort(),
      arm: [...unsupportedArm].sort(),
      kick: [...unsupportedKick].sort(),
    },
  };
}

export async function loadPoomsaeTemplates(): Promise<TemplateValidationReport> {
  const repo = await createTemplateRepository();
  const { csv } = await repo.loadCsv();
  return parsePoomsaeTemplatesCsv(csv);
}

export function isSupportedStanceLabel(label: string | null | undefined): boolean {
  return Boolean(label && STANCE_SET.has(label));
}

export function isSupportedArmLabel(label: string | null | undefined): boolean {
  return Boolean(label && ARM_SET.has(label));
}

export function isSupportedKickLabel(label: string | null | undefined): boolean {
  return Boolean(label && KICK_SET.has(label));
}
