import { MASTER_ATLAS_9X9_GROUPS } from '../../constants/studio.constants';
import type { AnimationGroup, GeneratedFrame } from '../../types/studio.types';

const INVALID_FILENAME_CHARS_RE = /[<>:"/\\|?*]/g;

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 32) {
      out += input[i];
    }
  }
  return out;
}

function hasInvalidFilenameChars(input: string): boolean {
  if (/[<>:"/\\|?*]/.test(input)) return true;
  for (let i = 0; i < input.length; i++) {
    if (input.charCodeAt(i) < 32) return true;
  }
  return false;
}

export function sanitizeFilename(raw: string): string {
  const cleaned = stripControlChars(raw)
    .trim()
    .replace(INVALID_FILENAME_CHARS_RE, '_')
    .replace(/\s+/g, '_')
    .replace(/\.png$/i, '');
  return cleaned || 'frame';
}

export interface FilenameValidationResult {
  valid: boolean;
  duplicates: string[];
  invalidIds: string[];
}

export function validateFilenames(frames: GeneratedFrame[]): FilenameValidationResult {
  const seen = new Map<string, number>();
  const duplicates: string[] = [];
  const invalidIds: string[] = [];

  for (const frame of frames) {
    const name = frame.exportFilename.trim();
    if (!name || hasInvalidFilenameChars(name)) {
      invalidIds.push(frame.id);
    }
    const lower = name.toLowerCase();
    const count = (seen.get(lower) ?? 0) + 1;
    seen.set(lower, count);
    if (count === 2) {
      duplicates.push(name);
    }
  }

  return {
    valid: duplicates.length === 0 && invalidIds.length === 0,
    duplicates,
    invalidIds,
  };
}

export interface BatchRenamePreviewItem {
  frameId: string;
  oldName: string;
  newDisplayName: string;
  newExportFilename: string;
}

export function previewBatchRename(
  frames: GeneratedFrame[],
  selectedIds: Set<string>,
  options: {
    prefix: string;
    suffix: string;
    startIndex: number;
    padDigits: number;
    groupByAnimation?: boolean;
    groups?: AnimationGroup[];
  },
): BatchRenamePreviewItem[] {
  const targets =
    selectedIds.size > 0 ? frames.filter((f) => selectedIds.has(f.id)) : frames;
  const groupCounters = new Map<string, number>();
  const groupNames = new Map((options.groups ?? []).map((g) => [g.id, g.name.toLowerCase()]));

  return targets.map((frame, idx) => {
    let seqNum = options.startIndex + idx;
    let basePrefix = options.prefix;

    if (options.groupByAnimation) {
      const gCount = (groupCounters.get(frame.groupId) ?? 0) + 1;
      groupCounters.set(frame.groupId, gCount);
      seqNum = gCount;
      basePrefix = groupNames.get(frame.groupId) ?? frame.groupId;
    }

    const padded = String(seqNum).padStart(Math.max(1, options.padDigits), '0');
    const stem = sanitizeFilename(`${basePrefix}${basePrefix ? '_' : ''}${padded}${options.suffix ? `_${options.suffix}` : ''}`);
    return {
      frameId: frame.id,
      oldName: frame.displayName,
      newDisplayName: stem,
      newExportFilename: `${stem}.png`,
    };
  });
}

export interface MasterAtlasPresetResult {
  frames: GeneratedFrame[];
  groups: AnimationGroup[];
  matchedExactCount: boolean;
  warning?: string;
}

/**
 * Applies the 81-frame Master Atlas 9x9 naming and grouping preset.
 * Warns clearly if frame count != 81.
 */
export function applyMasterAtlasPreset(frames: GeneratedFrame[]): MasterAtlasPresetResult {
  const groups: AnimationGroup[] = [
    { id: 'ungrouped', name: 'Ungrouped', isPreset: false, color: '#6B7280' },
    ...MASTER_ATLAS_9X9_GROUPS.map((g) => ({ ...g, isPreset: true })),
  ];

  const mapped: GeneratedFrame[] = frames.map((f) => ({ ...f }));
  let cursor = 0;

  for (const preset of MASTER_ATLAS_9X9_GROUPS) {
    for (let i = 1; i <= preset.recommendedFrames; i++) {
      if (cursor >= mapped.length) break;
      const stem = `${preset.id}_${String(i).padStart(2, '0')}`;
      mapped[cursor].groupId = preset.id;
      mapped[cursor].displayName = stem;
      mapped[cursor].exportFilename = `${stem}.png`;
      cursor++;
    }
  }

  const matchedExactCount = frames.length === 81;
  const warning = matchedExactCount
    ? undefined
    : `Master Atlas 9×9 expects 81 frames, but workspace currently has ${frames.length} frames. ${
        frames.length < 81 ? 'Remaining preset slots were skipped.' : 'Extra frames remain in their existing groups.'
      }`;

  return { frames: mapped, groups, matchedExactCount, warning };
}
