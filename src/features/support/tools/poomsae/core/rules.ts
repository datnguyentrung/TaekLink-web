// Every limit the scorer judges against and every price it charges, in one place. The defaults are the built-in rule
// set; a user's own sets (storage/rule-sets.ts) change these values only. Stance recognition does not read them.

/** Unit shown next to a value. Weights are percentages on the front foot, lengths and widths are in feet (25 cm). */
export type Unit = 'bàn chân' | '°' | '%' | 'cm';
/** Which ends of a range are judged. */
export type Bounds = 'both' | 'min' | 'max';
export interface ParamSpec { id: string; label: string; unit: Unit; bounds: Bounds; limit: [number, number]; step: number; def: [number, number]; hint?: string }
export type Section = 'stance' | 'technique' | 'common' | 'advanced';
export interface GroupSpec { id: string; title: string; section: Section; /** The whole group can be switched off. */ switchable: boolean; params: ParamSpec[] }

export interface ParamRule { on: boolean; min: number; max: number }
/** Price of a fault in tenths of a point; 0 = not deducted. */
export type Level = 0 | 1 | 3;
export interface ScoringRules { groups: Record<string, boolean>; params: Record<string, ParamRule>; levels: Record<string, Level> }

const spec = (group: string) => (key: string, label: string, unit: Unit, bounds: Bounds, min: number, max: number, extra: { limit?: [number, number]; step?: number; hint?: string } = {}): ParamSpec => ({
  id: `${group}.${key}`, label, unit, bounds, def: [min, max],
  limit: extra.limit ?? (unit === '°' ? [0, 180] : unit === '%' ? [0, 100] : unit === 'bàn chân' ? [0, 8] : [-100, 300]),
  step: extra.step ?? (unit === 'bàn chân' ? 0.1 : unit === 'cm' ? 0.5 : 1),
  ...(extra.hint ? { hint: extra.hint } : {}),
});
type Make = ReturnType<typeof spec>;
const group = (id: string, title: string, section: Section, params: (p: Make) => ParamSpec[], switchable = true): GroupSpec => ({ id, title, section, switchable, params: params(spec(id)) });

const hikite = (p: Make) => [
  p('hikite', 'Nắm tay còn lại cách hông tối đa', 'cm', 'max', 0, 25),
  p('hikiteHeight', 'Độ cao nắm tay còn lại so với hông', 'cm', 'both', -12, 28),
];
const punchElbow = (p: Make) => p('elbow', 'Khuỷu tay khi đấm', '°', 'min', 160, 180);
const punchCentre = (p: Make) => p('centre', 'Đấm lệch đường giữa tối đa', 'cm', 'max', 0, 9);
const handLow = (p: Make) => p('low', 'Tay đòn thấp dưới vai tối đa', 'cm', 'max', 0, 30);
const guard = (p: Make) => p('guard', 'Tay còn lại cách hông tối đa', 'cm', 'max', 0, 62, { hint: 'Tay còn lại được rút về hông hoặc che trước ngực, không được buông xuống hay văng ra.' });
const kickParams = (p: Make) => [
  p('height', 'Cổ chân thấp hơn hông tối đa', 'cm', 'max', 0, 0),
  p('knee', 'Gối khi đá', '°', 'min', 160, 180),
];

export const CATALOG: GroupSpec[] = [
  group('moa', 'Moa seogi', 'stance', (p) => [
    p('length', 'Chiều dài (ST03)', 'bàn chân', 'both', 0, 0),
    p('width', 'Chiều rộng (ST04)', 'bàn chân', 'both', 0.4, 0.4),
    p('weight', 'Trọng lượng chân trước (ST05)', '%', 'both', 50, 50),
    p('frontToe', 'Mũi chân trước (ST01)', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau (ST02)', '°', 'both', 0, 0),
    p('knee', 'Hai gối thẳng (ST09/ST10)', '°', 'min', 180, 180),
    p('lean', 'Thân nghiêng (ST11)', '°', 'max', 0, 0),
  ]),
  group('naranhi', 'Naranhi seogi', 'stance', (p) => [
    p('length', 'Chiều dài (ST03)', 'bàn chân', 'both', 0, 0),
    p('width', 'Chiều rộng (ST04)', 'bàn chân', 'both', 1.4, 1.4),
    p('weight', 'Trọng lượng chân trước (ST05)', '%', 'both', 50, 50),
    p('frontToe', 'Mũi chân trước (ST01)', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau (ST02)', '°', 'both', 0, 0),
    p('knee', 'Hai gối thẳng (ST09/ST10)', '°', 'min', 180, 180),
    p('lean', 'Thân nghiêng (ST11)', '°', 'max', 0, 0),
  ]),
  group('apSeogi', 'Ap seogi', 'stance', (p) => [
    p('length', 'Chiều dài (ST03)', 'bàn chân', 'both', 2, 2),
    p('width', 'Chiều rộng (ST04)', 'bàn chân', 'both', 0.4, 0.4),
    p('weight', 'Trọng lượng chân trước (ST05)', '%', 'both', 50, 50),
    p('frontToe', 'Mũi chân trước (ST01)', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau (ST02)', '°', 'both', 30, 30),
    p('knee', 'Hai gối thẳng (ST09/ST10)', '°', 'min', 180, 180),
    p('lean', 'Thân nghiêng (ST11)', '°', 'max', 0, 0),
  ]),
  group('apKubi', 'Ap kubi', 'stance', (p) => [
    p('length', 'Chiều dài (ST03)', 'bàn chân', 'both', 3, 3.5),
    p('width', 'Chiều rộng (ST04)', 'bàn chân', 'both', 0.9, 1.4),
    p('weight', 'Trọng lượng chân trước (ST05)', '%', 'both', 70, 70),
    p('frontToe', 'Mũi chân trước (ST01)', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau (ST02)', '°', 'both', 30, 30),
    p('backKnee', 'Gối sau thẳng (ST10)', '°', 'min', 180, 180),
    p('lean', 'Thân nghiêng (ST11)', '°', 'max', 0, 0),
  ]),
  group('dwitKubi', 'Dwit kubi', 'stance', (p) => [
    p('length', 'Chiều dài (ST03)', 'bàn chân', 'both', 2.25, 2.25),
    p('width', 'Chiều rộng (ST04)', 'bàn chân', 'both', 0, 0.5),
    p('weight', 'Trọng lượng chân trước (ST05)', '%', 'both', 30, 30),
    p('frontToe', 'Mũi chân trước (ST01)', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau (ST02)', '°', 'both', 90, 90),
    p('lean', 'Thân nghiêng (ST11)', '°', 'max', 0, 0),
  ]),
  group('juchum', 'Juchum seogi', 'stance', (p) => [
    p('length', 'Chiều dài (ST03)', 'bàn chân', 'both', 0, 0),
    p('width', 'Chiều rộng (ST04)', 'bàn chân', 'both', 2.4, 2.4),
    p('weight', 'Trọng lượng chân trước (ST05)', '%', 'both', 50, 50),
    p('frontToe', 'Mũi chân trước (ST01)', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau (ST02)', '°', 'both', 0, 0),
    p('lean', 'Thân nghiêng (ST11)', '°', 'max', 0, 0),
  ]),
  group('beom', 'Beom seogi', 'stance', (p) => [
    p('length', 'Chiều dài (ST03)', 'bàn chân', 'both', 0.9, 0.9),
    p('width', 'Chiều rộng (ST04)', 'bàn chân', 'both', 0, 0.5),
    p('weight', 'Trọng lượng chân trước (ST05)', '%', 'both', 10, 10),
    p('frontToe', 'Mũi chân trước (ST01)', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau (ST02)', '°', 'both', 30, 30),
    p('lean', 'Thân nghiêng (ST11)', '°', 'max', 0, 0),
  ]),
  group('hakdari', 'Hakdari seogi', 'stance', (p) => [
    p('weight', 'Trọng lượng chân trước (ST05)', '%', 'both', 0, 0),
    p('frontToe', 'Mũi chân trước (ST01)', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau (ST02)', '°', 'both', 0, 0),
    p('lean', 'Thân nghiêng (ST11)', '°', 'max', 0, 0),
  ]),

  group('momtongJireugi', 'Momtong jireugi (đấm trung đẳng)', 'technique', (p) => [punchElbow(p), p('low', 'Đấm thấp dưới vai tối đa', 'cm', 'max', 0, 30), punchCentre(p), ...hikite(p)]),
  group('eolgulJireugi', 'Eolgul jireugi (đấm thượng đẳng)', 'technique', (p) => [punchElbow(p), punchCentre(p), ...hikite(p)]),
  group('araeMakki', 'Arae makki (đỡ hạ đẳng)', 'technique', (p) => [p('elbow', 'Khuỷu tay đỡ', '°', 'min', 155, 180), ...hikite(p)]),
  group('eolgulMakki', 'Eolgul makki (đỡ thượng đẳng)', 'technique', (p) => [p('height', 'Đỡ thấp hơn vị trí chuẩn tối đa', 'cm', 'max', 0, 7), ...hikite(p)]),
  group('momtongMakki', 'Momtong makki (đỡ trung đẳng)', 'technique', (p) => [p('elbow', 'Khuỷu tay đỡ', '°', 'both', 80, 135), handLow(p), guard(p)]),
  group('chigi', 'Chigi (chém, đánh)', 'technique', (p) => [handLow(p), guard(p)]),
  group('apChagi', 'Ap chagi (đá trước)', 'technique', kickParams),
  group('yeopChagi', 'Yeop chagi (đá ngang)', 'technique', kickParams),
  group('dollyoChagi', 'Dollyo chagi (đá vòng)', 'technique', kickParams),

  group('stability', 'Vững tấn', 'common', (p) => [
    p('sway', 'Chao đảo (lỗi nhẹ) từ trên', 'cm', 'max', 0, 2.5), p('swayStrong', 'Chao đảo mạnh từ trên', 'cm', 'max', 0, 8),
    p('rock', 'Lắc thân trên (lỗi nhẹ) từ trên', 'cm', 'max', 0, 3), p('rockStrong', 'Lắc thân mạnh từ trên', 'cm', 'max', 0, 9),
    p('footShift', 'Chân xê dịch tối đa', 'cm', 'max', 0, 3.5),
  ], false),
  group('run', 'Cả bài', 'common', (p) => [
    p('balance', 'Mất thăng bằng khi hông thấp hơn (so với lúc đứng)', '%', 'min', 55, 100),
    p('gaze', 'Ánh mắt lệch tối đa', '°', 'max', 0, 40),
    p('heelTurn', 'Xoay bằng gót tối đa', '°', 'max', 0, 45, { hint: 'Bàn chân phải xoay bằng ức. Xoay quá khoảng này mà gót đứng yên, mũi chân quét đi thì bị trừ.' }),
    p('offLine', 'Lệch trục bài tối đa (Taegeuk)', '°', 'max', 0, 25),
    p('endAway', 'Kết thúc cách điểm xuất phát tối đa', 'cm', 'max', 0, 150, { limit: [0, 1000], step: 5 }),
  ], false),
  group('camera', 'Góc quay', 'advanced', (p) => [
    p('stanceTolerancePct', 'Độ sai số chấm tấn', '%', 'max', 0, 15, { limit: [0, 50], step: 1, hint: 'Mở rộng biên độ chấp nhận cho cả 11 tiêu chí ST01–ST11 theo tỷ lệ % (0% = chuẩn danh định ±0,05L / ±5° / ±5% / 0,03L).' }),
    p('noiseDeg', 'Sai số đo góc cho phép', '°', 'max', 0, 5, { limit: [0, 20], hint: 'Khớp chỉ bị trừ khi lệch chuẩn quá khoảng này.' }),
    p('noiseCm', 'Sai số đo khoảng cách cho phép', 'cm', 'max', 0, 2, { limit: [0, 20], hint: 'Độ dài tay thủ, độ cao đòn chỉ bị trừ khi lệch chuẩn quá khoảng này.' }),
    p('clearDeg', 'Dung sai gối khi góc quay khó thấy', '°', 'max', 0, 12, { limit: [0, 45], hint: 'Máy không thấy rõ gối thì chỉ trừ khi lệch quá khoảng này.' }),
  ], false),
];

export interface FaultSpec { id: string; label: string; group: string; level: Level }
const fault = (group: string, level: Level = 1) => (id: string, label: string): FaultSpec => ({ id, label, group, level });
/** Can be switched on, but costs nothing by default: on real video it still marks turns that are not faults. */
const unproven = fault('Lỗi chung', 0);
const st = fault('Thế tấn'), te = fault('Đòn tay và đá'), co = fault('Lỗi chung'), coMajor = fault('Lỗi chung', 3), fm = fault('Theo bài quyền'), fmMajor = fault('Theo bài quyền', 3);

/** One entry per fault the scorer can report (`id` is the issue key), with its built-in price. */
export const FAULTS: FaultSpec[] = [
  st('ST01', '[ST01] Hướng mũi chân trước'), st('ST02', '[ST02] Hướng mũi chân sau'),
  st('ST03', '[ST03] Chiều dài tấn (cổ chân)'), st('ST04', '[ST04] Chiều rộng tấn (cổ chân)'),
  st('ST05', '[ST05] Trọng lượng chân trước'), st('ST06', '[ST06] Trọng lượng chân sau'),
  st('ST07', '[ST07] Gót chân trước'), st('ST08', '[ST08] Gót chân sau'),
  st('ST09', '[ST09] Góc đầu gối trước'), st('ST10', '[ST10] Góc đầu gối sau'),
  st('ST11', '[ST11] Độ nghiêng thân người'),
  st('short', 'Tấn quá ngắn'), st('long', 'Tấn quá dài'), st('narrow', 'Tấn quá hẹp'), st('wide', 'Tấn quá rộng'), st('apart', 'Hai chân tách xa'),
  st('kneesBent', 'Gối phải thẳng nhưng bị gập'), st('kneesStraight', 'Gối chưa gập đủ'), st('kneesDeep', 'Gối gập quá sâu'),
  st('frontKneeStraight', 'Gối trước gập chưa đủ'), st('frontKneeDeep', 'Gối trước gập quá sâu'),
  st('backKneeBent', 'Gối sau bị gập'), st('backKneeStraight', 'Gối sau gập chưa đủ'), st('backKneeDeep', 'Gối sau gập quá sâu'),
  st('weightBack', 'Trọng tâm dồn quá sau'), st('weightForward', 'Trọng tâm dồn quá trước'), st('weightUneven', 'Trọng tâm không đều'),
  st('high', 'Hông còn cao'), st('lean', 'Thân nghiêng'),
  te('punchBent', 'Khuỷu tay chưa thẳng khi đấm'), te('punchLow', 'Đấm quá thấp'), te('offCentre', 'Đấm lệch đường giữa'),
  te('armBent', 'Tay đỡ bị gập'), te('armStraight', 'Tay đỡ duỗi quá thẳng'), te('handLow', 'Tay đỡ, tay chém quá thấp'), te('handLoose', 'Tay còn lại buông lỏng'), te('blockLow', 'Đỡ quá thấp'), te('noHikite', 'Nắm tay còn lại chưa kéo về hông'), te('hikiteHeight', 'Nắm tay còn lại sai độ cao'),
  te('kickLow', 'Đá thấp hơn đai'), te('kickBent', 'Gối chưa duỗi khi đá'),
  co('wobble', 'Chao đảo trong tấn'), coMajor('wobbleStrong', 'Chao đảo mạnh'), co('rock', 'Thân trên lắc'), coMajor('rockStrong', 'Thân trên lắc mạnh'),
  co('footShift', 'Chân xê dịch khi giữ tấn'), coMajor('balance', 'Mất thăng bằng'), co('gazeOff', 'Ánh mắt lệch hướng'), unproven('heelTurn', 'Xoay bằng gót (thử nghiệm)'), co('offLine', 'Hướng tấn lệch trục'), co('endAway', 'Kết thúc xa điểm xuất phát'),
  fm('otherStance', 'Sai tấn so với bài'), fmMajor('wrongMove', 'Sai động tác của nhịp'), fmMajor('skipped', 'Thiếu nhịp'), fmMajor('swapped', 'Đổi thứ tự nhịp'),
];

export const PARAMS: ReadonlyMap<string, ParamSpec> = new Map(CATALOG.flatMap((g) => g.params.map((p) => [p.id, p])));

export const defaultParam = (p: ParamSpec): ParamRule => ({ on: true, min: p.def[0], max: p.def[1] });
export const DEFAULT_RULES: ScoringRules = {
  groups: Object.fromEntries(CATALOG.filter((g) => g.switchable).map((g) => [g.id, true])),
  params: Object.fromEntries([...PARAMS.values()].map((p) => [p.id, defaultParam(p)])),
  levels: Object.fromEntries(FAULTS.map((f) => [f.id, f.level])),
};

/** The rule to judge `id` ("apSeogi.knee") with, or null when it, or its whole group, is switched off. */
export function activeParam(rules: ScoringRules, id: string): ParamRule | null {
  if (rules.groups[id.slice(0, id.indexOf('.'))] === false) return null;
  const rule = rules.params[id];
  return rule?.on ? rule : null;
}

/** Measuring tolerance. Rule sets saved before it existed get the default. */
function tolerance(rules: ScoringRules, id: 'camera.noiseDeg' | 'camera.noiseCm'): number {
  const rule = rules.params[id] ?? DEFAULT_RULES.params[id];
  return rule.on ? rule.max : 0;
}
/** Of the joint angles, in degrees. */
export const noiseDeg = (rules: ScoringRules) => tolerance(rules, 'camera.noiseDeg');
/** Of lengths and heights, in cm. */
export const noiseCm = (rules: ScoringRules) => tolerance(rules, 'camera.noiseCm');

/** Percentage tolerance for the 11 stance criteria (ST01–ST11). Default 15%. */
export function stanceTolerancePct(rules: ScoringRules): number {
  const rule = rules.params['camera.stanceTolerancePct'] ?? DEFAULT_RULES.params['camera.stanceTolerancePct'];
  return rule && rule.on ? Math.max(0, Math.min(50, rule.max)) : 0;
}

export const levelOf = (rules: ScoringRules, key: string): Level => rules.levels[key] ?? 0;

/** Valid as typed: finite, inside what the field allows, and not upside down. */
export function paramError(p: ParamSpec, min: number, max: number): string | null {
  const used = p.bounds === 'both' ? [min, max] : [p.bounds === 'min' ? min : max];
  if (used.some((v) => !Number.isFinite(v))) return 'Hãy nhập một số.';
  if (used.some((v) => v < p.limit[0] || v > p.limit[1])) return `Chỉ nhận từ ${p.limit[0]} đến ${p.limit[1]}.`;
  if (p.bounds === 'both' && min > max) return 'Số "từ" đang lớn hơn số "đến".';
  return null;
}
