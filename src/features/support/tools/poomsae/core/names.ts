// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
/** Technique / stance names stay in Korean (Kukkiwon romanisation); descriptions are Vietnamese. */
import type { Technique } from './techniques';
import type { StanceResult } from './stance';
export const techName = (t: Pick<Technique, 'name' | 'dir'>): string => {
  switch (t.name) {
    case 'momtongJireugi': return 'Momtong jireugi';
    case 'eolgulJireugi': return 'Eolgul jireugi';
    case 'araeMakki': return 'Arae makki';
    case 'momtongMakki': return t.dir === 'an' ? 'Momtong an makki' : t.dir === 'bakkat' ? 'Momtong bakkat makki' : 'Momtong makki';
    case 'eolgulMakki': return 'Eolgul makki';
    case 'apChagi': return 'Ap chagi';
    case 'dollyoChagi': return 'Dollyo chagi';
    case 'yeopChagi': return 'Yeop chagi';
    default: return 'Chigi';
  }
};
export const techGloss: Record<string, string> = { momtongJireugi: 'Đấm giữa', eolgulJireugi: 'Đấm mặt', araeMakki: 'Đỡ dưới', momtongMakki: 'Đỡ giữa', eolgulMakki: 'Đỡ trên', chigi: 'Chém / đánh', apChagi: 'Đá thẳng', yeopChagi: 'Đá ngang', dollyoChagi: 'Đá vòng' };
const STANCE: Record<string, string> = {
  moa: 'Moa seogi', naranhi: 'Naranhi seogi', juchum: 'Juchum seogi', beom: 'Beom seogi',
  dwitKubi: 'Dwit kubi', apKubi: 'Ap kubi', apSeogi: 'Ap seogi', hakdari: 'Hakdari seogi',
};
/** Stance name in Korean romanisation only; the Vietnamese description lives in stanceDesc. */
export const stanceName = (s: Pick<StanceResult, 'name' | 'lead'>): string => STANCE[s.name];
export const stanceDesc: Record<string, string> = {
  moa: 'Tấn khép: hai bàn chân chụm', naranhi: 'Tấn song song: hai chân cách một bàn chân, chân thẳng', apSeogi: 'Tấn bước: một bước, hai chân thẳng, trọng tâm đều',
  apKubi: 'Tấn trước: một bước rưỡi, gối trước trên mũi chân, chân sau thẳng, hai phần ba trọng lượng dồn trước', dwitKubi: 'Tấn sau: khoảng hai bàn chân, gối sau gập sâu, hai phần ba trọng lượng dồn sau',
  juchum: 'Tấn ngựa: rộng hai bàn chân, gối gập, hông hạ, trọng lượng đều', beom: 'Tấn hổ: chân trước cách một bàn chân, trên mũi chân, trọng lượng ở chân sau gập', hakdari: 'Tấn hạc: đứng một chân gập, chân kia đặt ở gối' };
