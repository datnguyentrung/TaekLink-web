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
export interface ScoringRules { groups: Record<string, boolean>; detect?: Record<string, boolean>; params: Record<string, ParamRule>; levels: Record<string, Level> }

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
const kickParams = (turnMin: number, turnMax: number) => (p: Make) => [
  p('height', 'Cổ chân thấp hơn tầm mắt tối đa', 'cm', 'max', 0, 0),
  p('knee', 'Gối khi đá', '°', 'min', 160, 180),
  p('supportTurn', 'Mũi chân trụ xoay so với hướng đá', '°', 'both', turnMin, turnMax, { hint: 'Chỉ chấm khi máy thấy rõ hướng bàn chân trụ.' }),
  p('recover', 'Gối cao hơn hông khi thu chân ít nhất', 'cm', 'min', 0, 300),
];

export const CATALOG: GroupSpec[] = [
  group('moa', 'Moa seogi', 'stance', (p) => [
    p('length', 'Chiều dài', 'bàn chân', 'both', 0, 0),
    p('width', 'Chiều rộng', 'bàn chân', 'both', 0.4, 0.4),
    p('weight', 'Trọng lượng chân trước', '%', 'both', 50, 50),
    p('frontToe', 'Mũi chân trước', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau', '°', 'both', 0, 0),
    p('knee', 'Hai gối thẳng', '°', 'min', 180, 180),
    p('lean', 'Thân nghiêng', '°', 'max', 0, 0),
  ]),
  group('naranhi', 'Naranhi seogi', 'stance', (p) => [
    p('length', 'Chiều dài', 'bàn chân', 'both', 0, 0),
    p('width', 'Chiều rộng', 'bàn chân', 'both', 1.4, 1.4),
    p('weight', 'Trọng lượng chân trước', '%', 'both', 50, 50),
    p('frontToe', 'Mũi chân trước', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau', '°', 'both', 0, 0),
    p('knee', 'Hai gối thẳng', '°', 'min', 180, 180),
    p('lean', 'Thân nghiêng', '°', 'max', 0, 0),
  ]),
  group('apSeogi', 'Ap seogi', 'stance', (p) => [
    p('length', 'Chiều dài', 'bàn chân', 'both', 2, 2),
    p('width', 'Chiều rộng', 'bàn chân', 'both', 0.4, 0.4),
    p('weight', 'Trọng lượng chân trước', '%', 'both', 50, 50),
    p('frontToe', 'Mũi chân trước', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau', '°', 'both', 30, 30),
    p('knee', 'Hai gối thẳng', '°', 'min', 180, 180),
    p('lean', 'Thân nghiêng', '°', 'max', 0, 0),
  ]),
  group('apKubi', 'Ap kubi', 'stance', (p) => [
    p('length', 'Chiều dài', 'bàn chân', 'both', 3, 3.5),
    p('width', 'Chiều rộng', 'bàn chân', 'both', 0.9, 1.4),
    p('weight', 'Trọng lượng chân trước', '%', 'both', 70, 70),
    p('frontToe', 'Mũi chân trước', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau', '°', 'both', 30, 30),
    p('backKnee', 'Gối sau thẳng', '°', 'min', 180, 180),
    p('lean', 'Thân nghiêng', '°', 'max', 0, 0),
  ]),
  group('dwitKubi', 'Dwit kubi', 'stance', (p) => [
    p('length', 'Chiều dài', 'bàn chân', 'both', 2.25, 2.25),
    p('width', 'Chiều rộng', 'bàn chân', 'both', 0, 0.5),
    p('weight', 'Trọng lượng chân trước', '%', 'both', 30, 30),
    p('frontToe', 'Mũi chân trước', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau', '°', 'both', 90, 90),
    p('lean', 'Thân nghiêng', '°', 'max', 0, 0),
  ]),
  group('juchum', 'Juchum seogi', 'stance', (p) => [
    p('length', 'Chiều dài', 'bàn chân', 'both', 0, 0),
    p('width', 'Chiều rộng', 'bàn chân', 'both', 2.4, 2.4),
    p('weight', 'Trọng lượng chân trước', '%', 'both', 50, 50),
    p('frontToe', 'Mũi chân trước', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau', '°', 'both', 0, 0),
    p('lean', 'Thân nghiêng', '°', 'max', 0, 0),
  ]),
  group('beom', 'Beom seogi', 'stance', (p) => [
    p('length', 'Chiều dài', 'bàn chân', 'both', 0.9, 0.9),
    p('width', 'Chiều rộng', 'bàn chân', 'both', 0, 0.5),
    p('weight', 'Trọng lượng chân trước', '%', 'both', 10, 10),
    p('frontToe', 'Mũi chân trước', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau', '°', 'both', 30, 30),
    p('lean', 'Thân nghiêng', '°', 'max', 0, 0),
  ]),
  group('hakdari', 'Hakdari seogi', 'stance', (p) => [
    p('weight', 'Trọng lượng chân trước', '%', 'both', 0, 0),
    p('frontToe', 'Mũi chân trước', '°', 'both', 0, 0),
    p('backToe', 'Mũi chân sau', '°', 'both', 0, 0),
    p('lean', 'Thân nghiêng', '°', 'max', 0, 0),
  ]),

  group('momtongJireugi', 'Momtong jireugi (đấm trung đẳng)', 'technique', (p) => [punchElbow(p), p('low', 'Đấm thấp dưới vai tối đa', 'cm', 'max', 0, 30), punchCentre(p), ...hikite(p)]),
  group('eolgulJireugi', 'Eolgul jireugi (đấm thượng đẳng)', 'technique', (p) => [punchElbow(p), punchCentre(p), ...hikite(p)]),
  group('araeMakki', 'Arae makki (đỡ hạ đẳng)', 'technique', (p) => [p('elbow', 'Khuỷu tay đỡ', '°', 'min', 155, 180), ...hikite(p)]),
  group('eolgulMakki', 'Eolgul makki (đỡ thượng đẳng)', 'technique', (p) => [p('height', 'Đỡ thấp hơn vị trí chuẩn tối đa', 'cm', 'max', 0, 7), ...hikite(p)]),
  group('momtongMakki', 'Momtong makki (đỡ trung đẳng)', 'technique', (p) => [p('elbow', 'Khuỷu tay đỡ', '°', 'both', 80, 135), handLow(p), guard(p)]),
  group('chigi', 'Chigi (chém, đánh)', 'technique', (p) => [handLow(p), guard(p)]),
  group('apChagi', 'Ap chagi (đá trước)', 'technique', kickParams(15, 45)),
  group('yeopChagi', 'Yeop chagi (đá ngang)', 'technique', kickParams(120, 180)),
  group('dollyoChagi', 'Dollyo chagi (đá vòng)', 'technique', kickParams(120, 180)),

  group('stability', 'Vững tấn', 'common', (p) => [
    p('sway', 'Chao đảo (lỗi nhẹ) từ trên', 'cm', 'max', 0, 2.5), p('swayStrong', 'Chao đảo mạnh từ trên', 'cm', 'max', 0, 8),
    p('rock', 'Lắc thân trên (lỗi nhẹ) từ trên', 'cm', 'max', 0, 3), p('rockStrong', 'Lắc thân mạnh từ trên', 'cm', 'max', 0, 9),
    p('footShift', 'Chân xê dịch tối đa', 'cm', 'max', 0, 3.5),
  ], false),
  group('kickBalance', 'Vững chân trụ khi đá', 'common', (p) => [
    p('shift', 'Chân trụ xê dịch (lỗi nhẹ) từ trên', 'cm', 'max', 0, 6, { hint: 'Xoay tại chỗ không tính: chỉ tính khi cả mũi và gót chân trụ đều rời chỗ.' }),
    p('shiftStrong', 'Chân trụ xê dịch mạnh từ trên', 'cm', 'max', 0, 15),
    p('supportKnee', 'Gối chân trụ khi đá', '°', 'min', 140, 180),
    p('supportKneeSide', 'Gối chân trụ khi đá, nhìn ngang (chỉ gợi ý chờ duyệt)', '°', 'min', 170, 180),
  ], false),
  group('run', 'Cả bài', 'common', (p) => [
    p('balance', 'Mất thăng bằng khi hông thấp hơn (so với lúc đứng)', '%', 'min', 55, 100),
    p('gaze', 'Ánh mắt lệch tối đa', '°', 'max', 0, 40),
    p('heelTurn', 'Xoay bằng gót tối đa', '°', 'max', 0, 45, { hint: 'Bàn chân phải xoay bằng ức. Xoay quá khoảng này mà gót đứng yên, mũi chân quét đi thì bị trừ.' }),
    p('offLine', 'Lệch trục bài tối đa (Taegeuk)', '°', 'max', 0, 25),
    p('endAway', 'Kết thúc cách điểm xuất phát tối đa', 'cm', 'max', 0, 150, { limit: [0, 1000], step: 5 }),
  ], false),
  group('camera', 'Góc quay', 'advanced', (p) => [
    p('stanceTolerancePct', 'Độ sai số chấm tấn', '%', 'max', 0, 15, { limit: [0, 50], step: 1, hint: 'Mở rộng biên độ chấp nhận cho tất cả tiêu chí chấm tấn theo tỷ lệ % (0% = chuẩn danh định ±0,05L / ±5° / ±5% / 0,03L).' }),
    p('noiseDeg', 'Sai số đo góc cho phép', '°', 'max', 0, 5, { limit: [0, 20], hint: 'Khớp chỉ bị trừ khi lệch chuẩn quá khoảng này.' }),
    p('noiseCm', 'Sai số đo khoảng cách cho phép', 'cm', 'max', 0, 2, { limit: [0, 20], hint: 'Độ dài tay thủ, độ cao đòn chỉ bị trừ khi lệch chuẩn quá khoảng này.' }),
    p('clearDeg', 'Dung sai gối khi góc quay khó thấy', '°', 'max', 0, 12, { limit: [0, 45], hint: 'Máy không thấy rõ gối thì chỉ trừ khi lệch quá khoảng này.' }),
  ], false),
];

export type FaultGroup = 'Tấn' | 'Tay' | 'Đòn chân';
export const FAULT_GROUPS: readonly FaultGroup[] = ['Tấn', 'Tay', 'Đòn chân'];
export type FaultId =
  | 'd01_01' | 'd01_02' | 'd01_03' | 'd01_04' | 'd01_05' | 'd01_06' | 'd01_07' | 'd01_08' | 'd01_09' | 'd01_10' | 'd01_11' | 'd01_12'
  | 'd01_13' | 'd01_14' | 'd01_15' | 'd01_16' | 'd01_17' | 'd01_18' | 'd01_19' | 'd01_20' | 'd01_21' | 'd01_22'
  | 'd01_23' | 'd01_24' | 'd01_25' | 'd01_26' | 'd01_27' | 'd01_28' | 'd01_29' | 'd01_30' | 'd01_31' | 'd01_32' | 'd01_33' | 'd01_34' | 'd01_35'
  | 'd03_01' | 'd03_02' | 'd03_03' | 'd03_04' | 'd03_05' | 'd03_06' | 'd03_07' | 'd03_08' | 'd03_09' | 'd03_10' | 'd03_11' | 'd03_12' | 'd03_13' | 'd03_14' | 'd03_15';
export interface FaultSpec { id: FaultId; stt: number; label: string; group: FaultGroup; level: Level }
const fault = (group: FaultGroup, level: Level) => (id: FaultId, stt: number, label: string): FaultSpec => ({ id, stt, label, group, level });

const st01 = fault('Tấn', 1);
const hand01 = fault('Tay', 1);
const kick01 = fault('Đòn chân', 1);
const st03 = fault('Tấn', 3);
const hand03 = fault('Tay', 3);
const kick03 = fault('Đòn chân', 3);

/** Canonical deduction faults (35 at 0.1, 15 at 0.3), grouped strictly by Tấn / Tay / Đòn chân. */
export const FAULTS: FaultSpec[] = [
  // Bảng 0.1 — Tấn (1–12)
  st01('d01_01', 1, 'Tấn quá dài hoặc quá ngắn'),
  st01('d01_02', 2, 'Tấn quá rộng hoặc quá hẹp'),
  st01('d01_03', 3, 'Sai góc mũi chân trước'),
  st01('d01_04', 4, 'Sai góc mũi chân sau'),
  st01('d01_05', 5, 'Sai độ gập đầu gối trước'),
  st01('d01_06', 6, 'Sai độ gập đầu gối sau'),
  st01('d01_07', 7, 'Sai hướng đầu gối'),
  st01('d01_08', 8, 'Sai phân bổ trọng lượng'),
  st01('d01_09', 9, 'Trọng tâm quá cao hoặc quá thấp'),
  st01('d01_10', 10, 'Thân người không thẳng'),
  st01('d01_11', 11, 'Sai vị trí gót chân'),
  st01('d01_12', 12, 'Mất thăng bằng nhẹ'),

  // Bảng 0.1 — Tay (13–22)
  hand01('d01_13', 13, 'Sai vị trí chuẩn bị tay'),
  hand01('d01_14', 14, 'Sai vị trí kết thúc tay'),
  hand01('d01_15', 15, 'Sai độ cao đòn tay'),
  hand01('d01_16', 16, 'Sai quỹ đạo đòn tay'),
  hand01('d01_17', 17, 'Sai góc khuỷu tay'),
  hand01('d01_18', 18, 'Sai góc cổ tay'),
  hand01('d01_19', 19, 'Sai hướng nắm đấm'),
  hand01('d01_20', 20, 'Sai hình dạng bàn tay'),
  hand01('d01_21', 21, 'Sai vị trí tay thu về'),
  hand01('d01_22', 22, 'Tay và chân kết thúc không đồng bộ'),

  // Bảng 0.1 — Đòn chân (23–35)
  kick01('d01_23', 23, 'Sai độ cao nâng gối'),
  kick01('d01_24', 24, 'Sai góc nâng gối'),
  kick01('d01_25', 25, 'Sai độ cao đòn đá'),
  kick01('d01_26', 26, 'Sai quỹ đạo đòn đá'),
  kick01('d01_27', 27, 'Chân đá chưa duỗi đủ'),
  kick01('d01_28', 28, 'Sai góc xoay chân trụ'),
  kick01('d01_29', 29, 'Sai góc xoay hông'),
  kick01('d01_30', 30, 'Sai tư thế bàn chân đá'),
  kick01('d01_31', 31, 'Sai bề mặt tiếp xúc của bàn chân'),
  kick01('d01_32', 32, 'Sai kỹ thuật thu chân'),
  kick01('d01_33', 33, 'Sai vị trí hạ chân'),
  kick01('d01_34', 34, 'Thân người nghiêng quá mức'),
  kick01('d01_35', 35, 'Mất thăng bằng nhẹ'),

  // Bảng 0.3 — Tấn (1–4)
  st03('d03_01', 1, 'Sai loại tấn'),
  st03('d03_02', 2, 'Sai chân trước, chân sau'),
  st03('d03_03', 3, 'Sai hướng tấn'),
  st03('d03_04', 4, 'Mất thăng bằng nghiêm trọng'),

  // Bảng 0.3 — Tay (5–9)
  hand03('d03_05', 5, 'Sai loại đòn tay'),
  hand03('d03_06', 6, 'Sai tay thực hiện'),
  hand03('d03_07', 7, 'Sai hướng thực hiện đòn tay'),
  hand03('d03_08', 8, 'Thiếu đòn tay'),
  hand03('d03_09', 9, 'Thừa đòn tay'),

  // Bảng 0.3 — Đòn chân (10–15)
  kick03('d03_10', 10, 'Sai loại đòn đá'),
  kick03('d03_11', 11, 'Sai chân thực hiện'),
  kick03('d03_12', 12, 'Sai hướng đá'),
  kick03('d03_13', 13, 'Thiếu đòn đá'),
  kick03('d03_14', 14, 'Thừa đòn đá'),
  kick03('d03_15', 15, 'Mất thăng bằng nghiêm trọng'),
];

/**
 * Legacy-only alias table used exclusively when reading older saved IndexedDB recordings/history.
 * Runtime detectors emit canonical `FaultId` (`d01_xx` / `d03_xx`) directly and never emit `STxx`.
 */
const LEGACY_FAULT_ALIAS: Readonly<Record<string, FaultId>> = {
  // 0.1 — Tấn
  ST03: 'd01_01', short: 'd01_01', long: 'd01_01',
  ST04: 'd01_02', narrow: 'd01_02', wide: 'd01_02', apart: 'd01_02',
  ST01: 'd01_03',
  ST02: 'd01_04',
  ST09: 'd01_05', frontKneeStraight: 'd01_05', frontKneeDeep: 'd01_05', kneesBent: 'd01_05', kneesStraight: 'd01_05', kneesDeep: 'd01_05',
  ST10: 'd01_06', backKneeBent: 'd01_06', backKneeStraight: 'd01_06', backKneeDeep: 'd01_06',
  ST05: 'd01_08', ST06: 'd01_08', weightBack: 'd01_08', weightForward: 'd01_08', weightUneven: 'd01_08',
  high: 'd01_09',
  ST11: 'd01_10', lean: 'd01_10',
  ST07: 'd01_11', ST08: 'd01_11',
  wobble: 'd01_12', rock: 'd01_12', footShift: 'd01_12',

  // 0.1 — Tay
  offCentre: 'd01_14',
  punchLow: 'd01_15', punchHigh: 'd01_15', handLow: 'd01_15', blockLow: 'd01_15',
  punchBent: 'd01_17', armBent: 'd01_17', armStraight: 'd01_17',
  handLoose: 'd01_21', noHikite: 'd01_21', hikiteHeight: 'd01_21',

  // 0.1 — Đòn chân
  kickLow: 'd01_25',
  kickBent: 'd01_27',

  // 0.3 — Tấn
  otherStance: 'd03_01',
  offLine: 'd03_03',
  balance: 'd03_04', wobbleStrong: 'd03_04', rockStrong: 'd03_04',

  // 0.3 — Tay
  wrongMove: 'd03_05',
  skipped: 'd03_08',
};

export const FAULT_BY_ID: ReadonlyMap<FaultId, FaultSpec> = new Map(FAULTS.map((f) => [f.id, f]));
export const isFaultId = (key: string): key is FaultId => FAULT_BY_ID.has(key as FaultId);
export const canonicalFaultId = (key: string): string => (isFaultId(key) ? key : LEGACY_FAULT_ALIAS[key] ?? key);

/** Canonical faults that currently have an active runtime detector (30 / 50; 16 / 16 Stance group). */
export const IMPLEMENTED_FAULT_IDS: ReadonlySet<FaultId> = new Set<FaultId>([
  'd01_01', 'd01_02', 'd01_03', 'd01_04', 'd01_05', 'd01_06', 'd01_07', 'd01_08', 'd01_09', 'd01_10', 'd01_11', 'd01_12',
  'd01_14', 'd01_15', 'd01_17', 'd01_21',
  'd01_25', 'd01_27', 'd01_28', 'd01_32', 'd01_35',
  'd03_01', 'd03_02', 'd03_03', 'd03_04',
  'd03_05', 'd03_08', 'd03_13',
  'd03_10', 'd03_11', 'd03_15',
]);

export const PARAMS: ReadonlyMap<string, ParamSpec> = new Map(CATALOG.flatMap((g) => g.params.map((p) => [p.id, p])));

export const defaultParam = (p: ParamSpec): ParamRule => ({ on: true, min: p.def[0], max: p.def[1] });
export const DEFAULT_RULES: ScoringRules = {
  groups: Object.fromEntries(CATALOG.filter((g) => g.switchable).map((g) => [g.id, true])),
  detect: Object.fromEntries(CATALOG.filter((g) => g.switchable && g.section === 'stance').map((g) => [g.id, true])),
  params: Object.fromEntries([...PARAMS.values()].map((p) => [p.id, defaultParam(p)])),
  // the two sequence faults are not in the 50-fault catalogue
  levels: { ...Object.fromEntries(FAULTS.map((f) => [f.id, f.level])), swapped: 3, restarted: 3 },
};

/** Whether a stance/group is allowed to be output by recognition (default: true). */
export const isDetectEnabled = (rules: ScoringRules, id: string): boolean => rules.detect?.[id] !== false;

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

export const levelOf = (rules: ScoringRules, key: string): Level => rules.levels[canonicalFaultId(key)] ?? DEFAULT_RULES.levels[canonicalFaultId(key)] ?? 0;

/** Valid as typed: finite, inside what the field allows, and not upside down. */
export function paramError(p: ParamSpec, min: number, max: number): string | null {
  const used = p.bounds === 'both' ? [min, max] : [p.bounds === 'min' ? min : max];
  if (used.some((v) => !Number.isFinite(v))) return 'Hãy nhập một số.';
  if (used.some((v) => v < p.limit[0] || v > p.limit[1])) return `Chỉ nhận từ ${p.limit[0]} đến ${p.limit[1]}.`;
  if (p.bounds === 'both' && min > max) return 'Số "từ" đang lớn hơn số "đến".';
  return null;
}
