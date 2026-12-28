import {
  ARM_LABELS,
  DIRECTIONS,
  KICK_LABELS,
  SIDES,
  STANCE_LABELS,
  type ArmLabel,
  type Direction,
  type EditableStepPatch,
  type KickLabel,
  type PoomsaeGroup,
  type PoomsaeTemplateRow,
  type Side,
  type StanceLabel,
  type TemplateFilter,
} from '../types';

export const POOMSAE_TEMPLATES_HEADER =
  'poomsae_id,step_index,stance_label,stance_side,arm_label,arm_side,kick_label,kick_side,direction';

const STANCE_SET = new Set<string>(STANCE_LABELS);
const ARM_SET = new Set<string>(ARM_LABELS);
const KICK_SET = new Set<string>(KICK_LABELS);
const SIDE_SET = new Set<string>(SIDES);
const DIRECTION_SET = new Set<string>(DIRECTIONS);

export function makeStepKey(poomsaeId: string, stepIndex: number): string {
  return `${poomsaeId}::${stepIndex}`;
}

export function normalizePoomsaeId(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_-]/g, '');
}

export function sortTemplateRows(rows: readonly PoomsaeTemplateRow[]): PoomsaeTemplateRow[] {
  return [...rows].sort((a, b) => {
    const idCmp = a.poomsae_id.localeCompare(b.poomsae_id, undefined, { numeric: true });
    if (idCmp !== 0) return idCmp;
    return a.step_index - b.step_index;
  });
}

function splitCsvLine(line: string, delimiter: ',' | ';'): string[] {
  return line.split(delimiter).map((cell) => {
    const trimmed = cell.trim();
    if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return trimmed.slice(1, -1).replace(/""/g, '"').trim();
    }
    return trimmed;
  });
}

export function parseTemplatesCsv(csv: string): { rows: PoomsaeTemplateRow[]; errors: string[] } {
  const normalized = csv
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (!normalized) {
    return { rows: [], errors: ['Tệp CSV trống.'] };
  }

  const lines = normalized.split('\n').filter((line) => line.trim().length > 0);
  const rawHeader = lines[0]?.trim() ?? '';
  const delimiter: ',' | ';' =
    rawHeader.includes(';') && !rawHeader.includes(',') ? ';' : ',';
  const headerNormalized = splitCsvLine(rawHeader, delimiter).join(',');
  if (headerNormalized !== POOMSAE_TEMPLATES_HEADER) {
    return {
      rows: [],
      errors: [`Header CSV không đúng chuẩn 9 cột: ${POOMSAE_TEMPLATES_HEADER}`],
    };
  }

  const rows: PoomsaeTemplateRow[] = [];
  const errors: string[] = [];
  const seenKeys = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    const lineNo = i + 1;
    if (cols.length !== 9) {
      errors.push(`Dòng ${lineNo}: phải có đúng 9 cột (hiện có ${cols.length}).`);
      continue;
    }

    const [poomsaeRaw, stepRaw, stanceRaw, stanceSideRaw, armRaw, armSideRaw, kickRaw, kickSideRaw, dirRaw] = cols;
    const poomsae_id = normalizePoomsaeId(poomsaeRaw);
    const step_index = Number(stepRaw);

    if (!poomsae_id) {
      errors.push(`Dòng ${lineNo}: poomsae_id không hợp lệ.`);
      continue;
    }
    if (!Number.isInteger(step_index) || step_index < 1) {
      errors.push(`Dòng ${lineNo}: step_index phải là số nguyên >= 1.`);
      continue;
    }
    if (!STANCE_SET.has(stanceRaw)) {
      errors.push(`Dòng ${lineNo}: stance_label "${stanceRaw}" không thuộc StanceLabel.`);
      continue;
    }
    if (!SIDE_SET.has(stanceSideRaw)) {
      errors.push(`Dòng ${lineNo}: stance_side "${stanceSideRaw}" không thuộc Side.`);
      continue;
    }
    if (!ARM_SET.has(armRaw)) {
      errors.push(`Dòng ${lineNo}: arm_label "${armRaw}" không thuộc ArmLabel.`);
      continue;
    }
    if (!SIDE_SET.has(armSideRaw)) {
      errors.push(`Dòng ${lineNo}: arm_side "${armSideRaw}" không thuộc Side.`);
      continue;
    }
    if (!KICK_SET.has(kickRaw)) {
      errors.push(`Dòng ${lineNo}: kick_label "${kickRaw}" không thuộc KickLabel.`);
      continue;
    }
    if (!SIDE_SET.has(kickSideRaw)) {
      errors.push(`Dòng ${lineNo}: kick_side "${kickSideRaw}" không thuộc Side.`);
      continue;
    }
    if (!DIRECTION_SET.has(dirRaw)) {
      errors.push(`Dòng ${lineNo}: direction "${dirRaw}" không thuộc Direction.`);
      continue;
    }

    const key = makeStepKey(poomsae_id, step_index);
    if (seenKeys.has(key)) {
      errors.push(`Dòng ${lineNo}: trùng khóa chính (${poomsae_id}, ${step_index}).`);
      continue;
    }
    seenKeys.add(key);

    rows.push({
      poomsae_id,
      step_index,
      stance_label: stanceRaw as StanceLabel,
      stance_side: stanceSideRaw as Side,
      arm_label: armRaw as ArmLabel,
      arm_side: armSideRaw as Side,
      kick_label: kickRaw as KickLabel,
      kick_side: kickSideRaw as Side,
      direction: dirRaw as Direction,
    });
  }

  return { rows: sortTemplateRows(rows), errors };
}

export function serializeTemplatesCsv(rows: readonly PoomsaeTemplateRow[]): string {
  const sorted = sortTemplateRows(rows);
  const lines = new Array<string>(sorted.length + 1);
  lines[0] = POOMSAE_TEMPLATES_HEADER;

  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    lines[i + 1] = [
      r.poomsae_id,
      r.step_index,
      r.stance_label,
      r.stance_side,
      r.arm_label,
      r.arm_side,
      r.kick_label,
      r.kick_side,
      r.direction,
    ].join(',');
  }

  return `${lines.join('\n')}\n`;
}

export function createDefaultStep(poomsaeId: string, stepIndex: number): PoomsaeTemplateRow {
  return {
    poomsae_id: normalizePoomsaeId(poomsaeId) || 'TAEGEUK_1',
    step_index: Math.max(1, Math.floor(stepIndex)),
    stance_label: 'AP_SEOGI',
    stance_side: 'LEFT',
    arm_label: 'ARAE_MAKKI',
    arm_side: 'LEFT',
    kick_label: 'NONE',
    kick_side: 'NONE',
    direction: 'FRONT',
  };
}

export function getNextStepIndex(rows: readonly PoomsaeTemplateRow[], poomsaeId: string): number {
  let max = 0;
  for (const r of rows) {
    if (r.poomsae_id === poomsaeId && r.step_index > max) {
      max = r.step_index;
    }
  }
  return max + 1;
}

export function addStep(
  rows: readonly PoomsaeTemplateRow[],
  step: PoomsaeTemplateRow,
): PoomsaeTemplateRow[] {
  const poomsae_id = normalizePoomsaeId(step.poomsae_id);
  if (!poomsae_id) return [...rows];
  const nextIndex = getNextStepIndex(rows, poomsae_id);
  const step_index =
    step.step_index >= 1 && !rows.some((r) => r.poomsae_id === poomsae_id && r.step_index === step.step_index)
      ? step.step_index
      : nextIndex;
  return sortTemplateRows([...rows, { ...step, poomsae_id, step_index }]);
}

function applyStepPatch(row: PoomsaeTemplateRow, patch: EditableStepPatch): PoomsaeTemplateRow {
  const next: PoomsaeTemplateRow = { ...row, ...patch };
  if (patch.stance_label === 'NONE' && patch.stance_side === undefined) {
    next.stance_side = 'NONE';
  }
  if (patch.arm_label === 'NONE' && patch.arm_side === undefined) {
    next.arm_side = 'NONE';
  }
  if (patch.kick_label === 'NONE' && patch.kick_side === undefined) {
    next.kick_side = 'NONE';
  }
  return next;
}

export function updateStep(
  rows: readonly PoomsaeTemplateRow[],
  key: string,
  patch: EditableStepPatch,
): PoomsaeTemplateRow[] {
  return rows.map((row) => (makeStepKey(row.poomsae_id, row.step_index) === key ? applyStepPatch(row, patch) : row));
}

export function renumberPoomsae(
  rows: readonly PoomsaeTemplateRow[],
  poomsaeId: string,
): PoomsaeTemplateRow[] {
  const others = rows.filter((r) => r.poomsae_id !== poomsaeId);
  const group = rows
    .filter((r) => r.poomsae_id === poomsaeId)
    .sort((a, b) => a.step_index - b.step_index)
    .map((r, idx) => ({ ...r, step_index: idx + 1 }));
  return sortTemplateRows([...others, ...group]);
}

export function duplicateStep(rows: readonly PoomsaeTemplateRow[], key: string): PoomsaeTemplateRow[] {
  const target = rows.find((r) => makeStepKey(r.poomsae_id, r.step_index) === key);
  if (!target) return [...rows];

  const others = rows.filter((r) => r.poomsae_id !== target.poomsae_id);
  const group = rows
    .filter((r) => r.poomsae_id === target.poomsae_id)
    .sort((a, b) => a.step_index - b.step_index);

  const insertAt = group.findIndex((r) => r.step_index === target.step_index);
  const nextGroup = [
    ...group.slice(0, insertAt + 1),
    { ...target },
    ...group.slice(insertAt + 1),
  ].map((r, idx) => ({ ...r, step_index: idx + 1 }));

  return sortTemplateRows([...others, ...nextGroup]);
}

export function moveStep(
  rows: readonly PoomsaeTemplateRow[],
  poomsaeId: string,
  stepIndex: number,
  delta: -1 | 1,
): PoomsaeTemplateRow[] {
  const others = rows.filter((r) => r.poomsae_id !== poomsaeId);
  const group = rows
    .filter((r) => r.poomsae_id === poomsaeId)
    .sort((a, b) => a.step_index - b.step_index);

  const currentIdx = group.findIndex((r) => r.step_index === stepIndex);
  const targetIdx = currentIdx + delta;
  if (currentIdx < 0 || targetIdx < 0 || targetIdx >= group.length) {
    return [...rows];
  }

  const swapped = [...group];
  const temp = swapped[currentIdx];
  swapped[currentIdx] = swapped[targetIdx];
  swapped[targetIdx] = temp;

  const renumbered = swapped.map((r, idx) => ({ ...r, step_index: idx + 1 }));
  return sortTemplateRows([...others, ...renumbered]);
}

export function deleteSteps(
  rows: readonly PoomsaeTemplateRow[],
  keys: ReadonlySet<string>,
  renumber = true,
): PoomsaeTemplateRow[] {
  const affectedPoomsae = new Set<string>();
  const remaining: PoomsaeTemplateRow[] = [];

  for (const r of rows) {
    if (keys.has(makeStepKey(r.poomsae_id, r.step_index))) {
      affectedPoomsae.add(r.poomsae_id);
    } else {
      remaining.push(r);
    }
  }

  if (!renumber) {
    return sortTemplateRows(remaining);
  }

  let result = remaining;
  for (const id of affectedPoomsae) {
    result = renumberPoomsae(result, id);
  }
  return sortTemplateRows(result);
}

export function bulkUpdateSteps(
  rows: readonly PoomsaeTemplateRow[],
  keys: ReadonlySet<string>,
  patch: EditableStepPatch,
): PoomsaeTemplateRow[] {
  return rows.map((row) => (keys.has(makeStepKey(row.poomsae_id, row.step_index)) ? applyStepPatch(row, patch) : row));
}

export function renamePoomsae(
  rows: readonly PoomsaeTemplateRow[],
  oldId: string,
  newIdRaw: string,
): PoomsaeTemplateRow[] {
  const newId = normalizePoomsaeId(newIdRaw);
  if (!newId || newId === oldId) return [...rows];
  if (rows.some((r) => r.poomsae_id === newId)) return [...rows];
  return sortTemplateRows(rows.map((r) => (r.poomsae_id === oldId ? { ...r, poomsae_id: newId } : r)));
}

export function deletePoomsae(rows: readonly PoomsaeTemplateRow[], poomsaeId: string): PoomsaeTemplateRow[] {
  return rows.filter((r) => r.poomsae_id !== poomsaeId);
}

export function filterTemplates(
  rows: readonly PoomsaeTemplateRow[],
  filter: TemplateFilter,
): PoomsaeTemplateRow[] {
  const q = filter.search.trim().toLowerCase();
  return rows.filter((r) => {
    if (filter.poomsaeId && r.poomsae_id !== filter.poomsaeId) return false;
    if (filter.stance && r.stance_label !== filter.stance) return false;
    if (filter.arm && r.arm_label !== filter.arm) return false;
    if (filter.kick && r.kick_label !== filter.kick) return false;
    if (filter.direction && r.direction !== filter.direction) return false;
    if (
      filter.side &&
      r.stance_side !== filter.side &&
      r.arm_side !== filter.side &&
      r.kick_side !== filter.side
    ) {
      return false;
    }
    if (q) {
      const hay = `${r.poomsae_id} ${r.step_index} ${r.stance_label} ${r.arm_label} ${r.kick_label} ${r.direction}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export type ImportMode = 'merge' | 'replace';

export function mergeTemplateRows(
  existing: readonly PoomsaeTemplateRow[],
  incoming: readonly PoomsaeTemplateRow[],
  mode: ImportMode,
): PoomsaeTemplateRow[] {
  if (mode === 'replace') {
    return sortTemplateRows(incoming);
  }
  const map = new Map<string, PoomsaeTemplateRow>();
  for (const row of existing) {
    map.set(makeStepKey(row.poomsae_id, row.step_index), row);
  }
  for (const row of incoming) {
    map.set(makeStepKey(row.poomsae_id, row.step_index), row);
  }
  return sortTemplateRows(Array.from(map.values()));
}

export function groupByPoomsae(rows: readonly PoomsaeTemplateRow[]): PoomsaeGroup[] {
  const map = new Map<string, PoomsaeTemplateRow[]>();
  for (const r of sortTemplateRows(rows)) {
    const list = map.get(r.poomsae_id);
    if (list) list.push(r);
    else map.set(r.poomsae_id, [r]);
  }
  return Array.from(map.entries()).map(([poomsae_id, groupRows]) => ({
    poomsae_id,
    rows: groupRows,
  }));
}
