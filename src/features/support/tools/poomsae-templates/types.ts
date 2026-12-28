export const STANCE_LABELS = [
  'NONE',
  'MOA_SEOGI',
  'NARANHI_SEOGI',
  'AP_SEOGI',
  'JUCHUM_SEOGI',
  'AP_KUBI',
  'DWIT_KUBI',
  'YOP_SEOGI',
  'BEOM_SEOGI',
  'AP_KKOA_SEOGI',
  'DWIT_KKOA_SEOGI',
  'HAKDARI_SEOGI',
] as const;
export type StanceLabel = (typeof STANCE_LABELS)[number];

export const ARM_LABELS = [
  'NONE',
  'ARAE_MAKKI',
  'OLGUL_MAKKI',
  'MOMTONG_MAKKI',
  'MOMTONG_BAKKAT_MAKKI',
  'HANSONNAL_MAKKI',
  'SONNAL_MOMTONG_MAKKI',
  'MOMTONG_JIREUGI',
  'OLGUL_JIREUGI',
  'YOP_JIREUGI',
  'DUJUMEOK_JECHO_JIREUGI',
  'DEUNGJUMEOK_AP_CHIGI',
  'OLGUL_BAKKAT_CHIGI',
  'PALKUP_DOLLYO_CHIGI',
  'PALKUP_YOP_CHIGI',
  'KEODEUREO_MOMTONG_MAKKI',
] as const;
export type ArmLabel = (typeof ARM_LABELS)[number];

export const KICK_LABELS = ['NONE', 'AP_CHAGI', 'DOLLYO_CHAGI', 'YOP_CHAGI'] as const;
export type KickLabel = (typeof KICK_LABELS)[number];

export const SIDES = ['NONE', 'LEFT', 'RIGHT', 'BOTH'] as const;
export type Side = (typeof SIDES)[number];

export const DIRECTIONS = [
  'FRONT',
  'FRONT_RIGHT',
  'RIGHT',
  'BACK_RIGHT',
  'BACK',
  'BACK_LEFT',
  'LEFT',
  'FRONT_LEFT',
] as const;
export type Direction = (typeof DIRECTIONS)[number];

export interface DirectionMeta {
  id: number;
  value: Direction;
  angleDeg: number;
  label: string;
}

export const DIRECTION_CATALOG: readonly DirectionMeta[] = [
  { id: 0, value: 'FRONT', angleDeg: 0, label: '0° · Trước' },
  { id: 1, value: 'FRONT_RIGHT', angleDeg: 45, label: '45° · Chéo trước phải' },
  { id: 2, value: 'RIGHT', angleDeg: 90, label: '90° · Phải' },
  { id: 3, value: 'BACK_RIGHT', angleDeg: 135, label: '135° · Chéo sau phải' },
  { id: 4, value: 'BACK', angleDeg: 180, label: '180° · Sau' },
  { id: 5, value: 'BACK_LEFT', angleDeg: 225, label: '225° · Chéo sau trái' },
  { id: 6, value: 'LEFT', angleDeg: 270, label: '270° · Trái' },
  { id: 7, value: 'FRONT_LEFT', angleDeg: 315, label: '315° · Chéo trước trái' },
] as const;

export interface PoomsaeTemplateRow {
  poomsae_id: string;
  step_index: number;
  stance_label: StanceLabel;
  stance_side: Side;
  arm_label: ArmLabel;
  arm_side: Side;
  kick_label: KickLabel;
  kick_side: Side;
  direction: Direction;
}

export type EditableStepPatch = Partial<Omit<PoomsaeTemplateRow, 'poomsae_id' | 'step_index'>>;

export interface TemplateFilter {
  poomsaeId: string; // '' = all
  search: string;
  stance: StanceLabel | '';
  arm: ArmLabel | '';
  kick: KickLabel | '';
  side: Side | '';
  direction: Direction | '';
}

export interface PoomsaeGroup {
  poomsae_id: string;
  rows: PoomsaeTemplateRow[];
}

export type RepositoryMode = 'local-file' | 'browser-local';

export interface TemplateRepository {
  readonly mode: RepositoryMode;
  readonly filePath: string;
  loadCsv(): Promise<{ csv: string; updatedAt: string | null }>;
  saveCsv(csv: string): Promise<{ updatedAt: string; byteLength: number }>;
}
