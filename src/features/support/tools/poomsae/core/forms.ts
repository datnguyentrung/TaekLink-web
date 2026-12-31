// Count-by-count choreography of the forms (structure only: stance, lead foot, turn, hand and kick families),
// as read from the reference site on 2026-12-24. Not checked against a Kukkiwon textbook.
import type { StanceName } from './stance';

export type Family = 'kickFront' | 'kickSide' | 'kickRound' | 'blockLow' | 'blockIn' | 'blockOut' | 'blockMid' | 'blockHigh' | 'punchMid' | 'punchHigh' | 'strike' | 'other';
export interface ExpectedMove { fam: Family; side: 'L' | 'R' | null }
export interface Count { c: number; stance: StanceName | null; lead: 'L' | 'R' | null; turn: number | null; kicks: ExpectedMove[]; hands: ExpectedMove[] }
export interface PoomsaeForm { id: string; name: string; counts: Count[] }

// One row per count: [count:]stance lead[/turn] moves. Stance: S ap seogi, K ap kubi, D dwit kubi, J juchum, B beom, N naranhi, M moa, H hakdari, - not judged.
const DATA: Record<string, string> = {
  'taegeuk-1': 'SL/-90 blL;SR pmR;SR/180 blR;SL pmL;KL/-90 blL;KL pmR;SR/90 bmL;SL pmR;SL/-180 bmR;SR pmL;KR/90 blR;KR pmL;SL/-90 bhL;SR kfR pmR;SR/180 bhR;SL kfL pmL;KL/-90 blL;KR pmR',
  'taegeuk-2': 'SL/-90 blL;KR pmR;SR/180 blR;KL pmL;SL/-90 bmR;SR bmL;SL/-90 blL;KR kfR phR;SR/180 blR;KL kfL phL;SL/-90 bhL;SR bhR;SL/-270 bmR;SR/180 bmL;SL/-90 blL;SR kfR pmR;SL kfL pmL;SR kfR pmR',
  'taegeuk-3': 'SL/-90 blL;KR kfR pm;SR/180 blR;KL kfL pm;SL/-90 stR;SR stL;DL/-90 bmL;KL pmR;DR/180 bmR;KR pmL;SL/-90 bmR;SR bmL;SL/-270 blL;KR kfR pm;SR/180 blR;KL kfL pm;SL/-90 blL pmR;SR blR pmL;SL kfL blL pmR;SR kfR blR pmL',
  'taegeuk-4': 'DL/-90 bm;KR pmR;DR/180 bm;KL pmL;KL/-90 st;KR kfR pmL; ksL;DR ksR bm;DL/-270 boL;DL kfR bmR;DR/180 boR;DR kfL bmL;KL/-90 st;KR kfR stR;SL/-90 bmL;SL pmR;SR/180 bmR;SR pmL;KL/-90 bmL pm;KR bmR pm',
  'taegeuk-5': 'KL/-90 blL;-L stL;KR/180 blR;-R stR;KL/-90 bmL bmR;KR kfR stR bmL;KL kfL stL bmR;KR stR;DL/-270 bmL;KR stR;DR/180 bmR;KL stL;KL/-90 blL bmR;KR kfR blR bmL;KL/-90 bhL;KR ksR stL;KR/180 bhR;KL ksL stR;KL/-90 blL bmR;- kfR stR',
  'taegeuk-6': 'KL/-90 blL;DL kfR boL;KR/180 blR;DR kfL boR;KL/-90 bhR;KL/-90 krR bhL pmR;KR kfR pmL;KR/180 bhR pmL;KL kfL pmR;N/-90 bl;KR bhL;KR/270 krL blR;DR kfL boR;KL/-180 blL;DL kfR boL;DL/-90 bm;DR bm;KL bmL pmR;KR bmR pmL',
  'taegeuk-7': 'BL/-90 bmR;BL kfR bmL;BR/180 bmL;BR kfL bmR;DL/-90 bl;DR bl;BL/-90 bmR;BL stR;BR/180 bmL;BR stL;M/-90 ot;KL bm;KR bm;KL/-270 bm;- stR pm;KR bl;KR/180 bm;- stL pm;KL bl;SL/-90 stL;J krR stR;SR stR;J krL stL;J bmL;J pmR',
  'taegeuk-8': 'DL boL;KL pmR;KL kf bmL pm;KR pmR;KR/-270 bm;KL/180 pmR;KL bm;KR/180 pmL;DL/-270 bm;KL pmR;BR kfR bmR;BL/-90 bm;KL kfL pmR;BL bmL;BR/180 bm;KR kfR pmL;BR bmR;DR/90 blR;KR kfL kfR bmR pm;DL/-270 bmL;KL stR;KL stR;KL pmL;DR/180 bmR;KR stL;KR stL;KR pmR',
  koryo: 'D/-90 bm;K ksR stR; pmL;D bmR;D/180 bm;K ksL stL; pmR;D bmL;K/90 blL stR;K kf blR stL;K kf blL stR;K kf ot;K/180 bi;K kfL ot;S bm;J bm; pmR;K/180 ot ksL st;S blR;J bmL stR; bmR; pmL;K/-180 ot ksR st;S blL;J bmR stL; st;K/-180 stL bl;K stR bl;K stL bl;K stR',
  keumgang: 'K bi;K stR;K stL;K stR;D biL;D biR;D biL;H bm;J/-360 bm ot;J bm;J/-90 bm;J/180 bi;N bl;J/180 bm;H bm;J/360 bm ot;J bm;H bm;J/360 bm ot;J bm;/90 bm;J/-180 bi;N bl;J/-180 bm;H bm;J/-360 bm ot;J bm',
  taebaek: 'B bl;K kfR pm;B/180 bl;K kfL pm;K stL;K otR pmL;K otL pmR;K otR pmL;D/-270 bm; ot; pmL;H bm;K ksL pmL stR;M/180 ot bm; ot; pmR;H bm;K ksR pmR stL;D bm;K pm;D/-180 ot stL;K pmR;K bmL;K kfR pm;K/180 bmR;K kfL pm',
  pyongwon: 'N bl; ot;D/90 blR;D/-180 bmL;K otR;D kfR ksL bm; blR;J/-90 bh;J ot st st;- st;J bm;H bm bm;H ksR otL;D/90 kfL ksR bm; blL;J/90 bh;J ot st st;- st;J bm;H bm bm;H ksL pmL stR',
  sipjin: ' bm;D ot bo;K ot st pmR;J/90 bm;- pmL pmR;J/-180 st;D boR;K ot st pmL;J/-90 bm;- pmR pmL;J/180 st;D/180 boR;K ot st pmR;D bl;K otR ot;J/-90 bm; bl;- bl;K/-90 bh; ot ot;K kfR pm;K kfL pm;- kfR stR;K/-180 otL;B bl;D bmR;D pm;D pm',
  jitae: 'D/-90 boL;K bhR pmL;D/180 boR;K bhL pmR;K/-90 blL;D bhR;D kfR bl;D bo;D kfL bl;D bo;K bhL pmR;K pm;K bm;K bm;D bh;K kfR pm;J/-180 bm;J blL;J bhR;J stR;H blL;H ksL;H ;H ksR;K pmR;K pmL;K/180 bhL;K pmR',
  cheonkwon: ' otL ot;B ot ot ot;K bmL;K otL pmR; bmR;K pmL; bmL;K ksL blL;K pmR;D/-270 boL; pm pmL;D otR pmR;D boR; pm pmR;D ot pmL;K/-90 biL; pmL;K kfR pmR;D bl;D bmR blR;J pm; kr;D/-180 bm;D/180 bm;- ot ot;- ot ot',
  hansu: 'K bm;K st;K bm;K pmR;K bm;K pmL;K bm;K pmR;K bm;K/-45 stL;- ot;J/-90 bl;D bm;H bm;K ksL st;- kfR stR;J stL;J/-180 kr stR;M st stR;- ot;J bl;D bm;H bm;K ksR st;- kfL stL;J stR;J/-180 krL stL',
  ilyeo: 'D bm;K pmR;D/-90 bm;D/-90 bm; pmR;D pmR;H ksL bm;D bh;K pmR;D/-90 bm;D/-90 bm; pmR;D pmR;H ksL bm;D bh;K pmR;D/-90 bm;M/-180 otL;D kfR ks bh;K pmR;D/-90 bm;M/-180 otL;D kfL ks bh',
};

const NAMES: Record<string, string> = {
  'taegeuk-1': 'Taegeuk 1 Il Jang', 'taegeuk-2': 'Taegeuk 2 I Jang', 'taegeuk-3': 'Taegeuk 3 Sam Jang', 'taegeuk-4': 'Taegeuk 4 Sa Jang',
  'taegeuk-5': 'Taegeuk 5 O Jang', 'taegeuk-6': 'Taegeuk 6 Yuk Jang', 'taegeuk-7': 'Taegeuk 7 Chil Jang', 'taegeuk-8': 'Taegeuk 8 Pal Jang',
  koryo: 'Koryo', keumgang: 'Keumgang', taebaek: 'Taebaek', pyongwon: 'Pyongwon', sipjin: 'Sipjin', jitae: 'Jitae', cheonkwon: 'Cheonkwon', hansu: 'Hansu', ilyeo: 'Ilyeo',
};
const STANCES: Record<string, StanceName> = { S: 'apSeogi', K: 'apKubi', D: 'dwitKubi', J: 'juchum', B: 'beom', N: 'naranhi', M: 'moa', H: 'hakdari' };
const FAMILIES: Record<string, Family> = { kf: 'kickFront', ks: 'kickSide', kr: 'kickRound', bl: 'blockLow', bi: 'blockIn', bo: 'blockOut', bm: 'blockMid', bh: 'blockHigh', pm: 'punchMid', ph: 'punchHigh', st: 'strike', ot: 'other' };

export const isKick = (f: Family) => f === 'kickFront' || f === 'kickSide' || f === 'kickRound';
const asSide = (s: string | undefined) => (s === 'L' || s === 'R' ? s : null);

function parseCounts(text: string): Count[] {
  return text.split(';').map((row, i) => {
    const [head, ...moves] = row.split(' ');
    const m = /^([SKDJBNMH-]?)([LR]?)(?:\/(-?\d+))?$/.exec(head);
    const all = moves.filter(Boolean).map((x): ExpectedMove => ({ fam: FAMILIES[x.slice(0, 2)], side: asSide(x[2]) }));
    return { c: i + 1, stance: STANCES[m?.[1] ?? ''] ?? null, lead: asSide(m?.[2]), turn: m?.[3] ? Number(m[3]) : null, kicks: all.filter((x) => isKick(x.fam)), hands: all.filter((x) => !isKick(x.fam)) };
  });
}

export const FORMS: PoomsaeForm[] = Object.entries(DATA).map(([id, text]) => ({ id, name: NAMES[id], counts: parseCounts(text) }));
/** The forms offered for scoring: Taegeuk 1–8 only. The black belt forms stay readable for results saved with them. */
export const SCORED_FORMS = FORMS.filter((f) => f.id.startsWith('taegeuk-'));
export const findForm = (id: string | null | undefined) => FORMS.find((f) => f.id === id) ?? null;
