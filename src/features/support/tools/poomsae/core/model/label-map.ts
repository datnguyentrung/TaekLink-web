// The model's classes are coarser than the labels of the forms. This is the agreed translation between the two, and from
// the form's labels to the names the skeleton readers use.
import type { Family } from '../forms';
import type { StanceName } from '../stance';

/** Techniques the model only knows as "something else": they are never used to fault a movement. */
export const OTHER = 'KHAC';

const ARM_CLASS: Record<string, string> = {
  ARAE_MAKKI: 'DO_HA', OLGUL_MAKKI: 'DO_THUONG', MOMTONG_MAKKI: 'DO_TRUNG',
  MOMTONG_JIREUGI: 'DAM', OLGUL_JIREUGI: 'DAM',
  HANSONNAL_MAKKI: 'DO_1TAY', MOMTONG_BAKKAT_MAKKI: 'DO_1TAY',
  SONNAL_MOMTONG_MAKKI: 'DO_2TAY', KEODEUREO_MOMTONG_MAKKI: 'DO_2TAY',
  DEUNGJUMEOK_AP_CHIGI: OTHER, PALKUP_DOLLYO_CHIGI: OTHER, PALKUP_YOP_CHIGI: OTHER, OLGUL_BAKKAT_CHIGI: OTHER,
  YOP_JIREUGI: OTHER, DUJUMEOK_JECHO_JIREUGI: OTHER,
};
export const armClass = (label: string): string => ARM_CLASS[label] ?? OTHER;

const STANCE_CLASSES = new Set(['MOA_SEOGI', 'NARANHI_SEOGI', 'AP_SEOGI', 'JUCHUM_SEOGI', 'AP_KUBI', 'DWIT_KUBI', 'YOP_SEOGI', 'BEOM_SEOGI']);
export const stanceClass = (label: string): string => (STANCE_CLASSES.has(label) ? label : OTHER);

const ARM_FAMILY: Record<string, Family> = {
  ARAE_MAKKI: 'blockLow', OLGUL_MAKKI: 'blockHigh', MOMTONG_MAKKI: 'blockMid', MOMTONG_BAKKAT_MAKKI: 'blockOut',
  HANSONNAL_MAKKI: 'blockOut', SONNAL_MOMTONG_MAKKI: 'blockMid', KEODEUREO_MOMTONG_MAKKI: 'blockMid',
  MOMTONG_JIREUGI: 'punchMid', OLGUL_JIREUGI: 'punchHigh', YOP_JIREUGI: 'punchMid', DUJUMEOK_JECHO_JIREUGI: 'punchMid',
  DEUNGJUMEOK_AP_CHIGI: 'strike', PALKUP_DOLLYO_CHIGI: 'strike', PALKUP_YOP_CHIGI: 'strike', OLGUL_BAKKAT_CHIGI: 'strike',
};
export const armFamily = (label: string): Family => ARM_FAMILY[label] ?? 'other';

const KICK_FAMILY: Record<string, Family> = { AP_CHAGI: 'kickFront', DOLLYO_CHAGI: 'kickRound', YOP_CHAGI: 'kickSide' };
export const kickFamilyOf = (label: string): Family => KICK_FAMILY[label] ?? 'other';

const STANCE_NAME: Record<string, StanceName> = {
  MOA_SEOGI: 'moa', NARANHI_SEOGI: 'naranhi', AP_SEOGI: 'apSeogi', JUCHUM_SEOGI: 'juchum', AP_KUBI: 'apKubi',
  DWIT_KUBI: 'dwitKubi', BEOM_SEOGI: 'beom', HAKDARI_SEOGI: 'hakdari',
};
/** null: the skeleton readers do not know this stance, so it is never faulted from their reading. */
export const stanceNameOf = (label: string | null): StanceName | null => (label ? STANCE_NAME[label] ?? null : null);
