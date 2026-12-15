import type { GameScreenId } from '../state/useGameStore';

export type LayoutMode = 'LOBBY' | 'PRIMARY_SCENE' | 'SUB_SCREEN' | 'BATTLE';

export interface SceneConfig {
  bgUri: string;
  overlayGradient: string;
  ambientTint?: string;
}

const PRIMARY_SCREENS = new Set<GameScreenId>([
  'U05_MISSIONS',
  'U12_COMMANDER',
  'V7_COLLECTION',
  'U39_ACHIEVEMENTS',
]);

const BATTLE_SCREENS = new Set<GameScreenId>([
  'V7_CLIMBING',
  'V7_BOSS_GATE',
  'V7_BOSS_ARENA',
  'U28_BATTLE',
  'U29_CARD_ASSIGN',
  'U30_RESOLVE',
  'U31_PAUSE',
  'U32_RECONNECT',
  'U33_VICTORY',
  'U34_DEFEAT',
]);

export function getScreenLayoutMode(screen: GameScreenId): LayoutMode {
  if (screen === 'U04_HUB') return 'LOBBY';
  if (PRIMARY_SCREENS.has(screen)) return 'PRIMARY_SCENE';
  if (BATTLE_SCREENS.has(screen)) return 'BATTLE';
  return 'SUB_SCREEN';
}

export function getChapterBgUri(chapterId: string): string {
  switch (chapterId) {
    case 'CH02':
      return '/backgrounds/ch02/BG_CH02_STONE_FOREST.png';
    case 'CH03':
      return '/backgrounds/ch03/BG_CH03_FLAME_TOWER.png';
    default:
      return '/backgrounds/ch01/BG_CH01_WIND_HILL.png';
  }
}

export function getSceneConfig(screen: GameScreenId, params: Record<string, unknown> = {}): SceneConfig {
  if (screen === 'U04_HUB') {
    return {
      bgUri: '/backgrounds/dojo/BG_MAIN_DOJO.png',
      overlayGradient:
        'linear-gradient(180deg, rgba(6,16,24,0.38) 0%, rgba(6,16,24,0.08) 32%, rgba(6,16,24,0.48) 72%, rgba(6,16,24,0.88) 100%)',
    };
  }

  if (screen === 'U26_STAGE_LIST' || screen === 'U27_BATTLE_PREP') {
    const stageNum = Number(params.stageNumber ?? 1);
    const chId =
      typeof params.chapterId === 'string'
        ? params.chapterId
        : stageNum <= 10
          ? 'CH01'
          : stageNum <= 20
            ? 'CH02'
            : 'CH03';
    return {
      bgUri: getChapterBgUri(chId),
      overlayGradient:
        'linear-gradient(180deg, rgba(6,18,22,0.45) 0%, rgba(6,18,22,0.18) 45%, rgba(6,18,22,0.86) 100%)',
    };
  }

  if (screen === 'U38_MONTHLY_BOSS' || screen === 'U41_TOWER') {
    return {
      bgUri: '/backgrounds/ch03/BG_CH03_FLAME_TOWER.png',
      overlayGradient:
        'linear-gradient(180deg, rgba(14,10,18,0.62) 0%, rgba(14,10,18,0.48) 50%, rgba(8,12,20,0.92) 100%)',
    };
  }

  if (screen === 'U25_CHAPTER_MAP') {
    return {
      bgUri: '/backgrounds/ch01/BG_CH01_WIND_HILL.png',
      overlayGradient:
        'linear-gradient(180deg, rgba(8,20,24,0.52) 0%, rgba(8,20,24,0.34) 50%, rgba(8,20,24,0.78) 100%)',
    };
  }

  if (screen === 'U14_FORMATION' || screen === 'U15_COMPANIONS') {
    return {
      bgUri: '/backgrounds/ch02/BG_CH02_STONE_FOREST.png',
      overlayGradient:
        'linear-gradient(180deg, rgba(10,24,24,0.68) 0%, rgba(10,24,24,0.55) 55%, rgba(7,16,22,0.9) 100%)',
    };
  }

  return {
    bgUri: '/backgrounds/dojo/BG_MAIN_DOJO.png',
    overlayGradient:
      'linear-gradient(180deg, rgba(7,16,24,0.72) 0%, rgba(7,16,24,0.62) 50%, rgba(5,12,20,0.92) 100%)',
  };
}

export const ENEMY_PORTRAIT_BY_ID: Record<string, string> = {
  S01: '/campaign_enemies/ch01/S01_mam_gio/character.png',
  S02: '/campaign_enemies/ch01/S02_chim_se_gio/character.png',
  S03: '/campaign_enemies/ch01/S03_ho_ve_tre/character.png',
  S04: '/campaign_enemies/ch01/S04_soi_dong/character.png',
  S05: '/campaign_enemies/ch01/S05_ky_si_la/character.png',
  S06: '/campaign_enemies/ch01/S06_da_lan/character.png',
  S07: '/campaign_enemies/ch01/S07_cu_dem/character.png',
  S08: '/campaign_enemies/ch01/S08_ve_binh_gio/character.png',
  S09: '/campaign_enemies/ch01/S09_phong_anh/character.png',
  S10: '/campaign_enemies/ch01/S10_phong_long/character.png',
  S11: '/campaign_enemies/ch02/S11_mam_da/character.png',
  S12: '/campaign_enemies/ch02/S12_bo_giap/character.png',
  S13: '/campaign_enemies/ch02/S13_gau_da/character.png',
  S14: '/campaign_enemies/ch02/S14_ve_binh_reu/character.png',
  S15: '/campaign_enemies/ch02/S15_thach_ung/character.png',
  S16: '/campaign_enemies/ch02/S16_tuong_da/character.png',
  S17: '/campaign_enemies/ch02/S17_soi_thach/character.png',
  S18: '/campaign_enemies/ch02/S18_thiet_giap/character.png',
  S19: '/campaign_enemies/ch02/S19_thach_anh/character.png',
  S20: '/campaign_enemies/ch02/S20_thach_vuong/character.png',
  S21: '/campaign_enemies/ch03/S21_tan_lua/character.png',
  S22: '/campaign_enemies/ch03/S22_hoa_dieu/character.png',
  S23: '/campaign_enemies/ch03/S23_cao_lua/character.png',
  S24: '/campaign_enemies/ch03/S24_ho_ve_tro/character.png',
  S25: '/campaign_enemies/ch03/S25_hoa_lang/character.png',
  S26: '/campaign_enemies/ch03/S26_giap_nham/character.png',
  S27: '/campaign_enemies/ch03/S27_hoa_ung/character.png',
  S28: '/campaign_enemies/ch03/S28_ve_binh_nham/character.png',
  S29: '/campaign_enemies/ch03/S29_hoa_anh/character.png',
  S30: '/campaign_enemies/ch03/S30_hoa_long/character.png',
};

const BOSS_PORTRAIT_BY_ID: Record<string, string> = {
  B01: '/monthly_bosses/B01_hac_long/character.png',
  B02: '/monthly_bosses/B02_bang_long/character.png',
  B03: '/monthly_bosses/B03_hoa_phuong/character.png',
  B04: '/monthly_bosses/B04_than_ho_ve/character.png',
  B05: '/monthly_bosses/B05_loi_ho/character.png',
  B06: '/monthly_bosses/B06_van_ung/character.png',
  B07: '/monthly_bosses/B07_nguyet_ho/character.png',
  B08: '/monthly_bosses/B08_thach_quy/character.png',
  B09: '/monthly_bosses/B09_kim_su/character.png',
  B10: '/monthly_bosses/B10_moc_linh/character.png',
  B11: '/monthly_bosses/B11_tinh_long/character.png',
  B12: '/monthly_bosses/B12_thien_phuong/character.png',
};

export function getEnemyBaseDir(enemyId: string): string {
  const full = ENEMY_PORTRAIT_BY_ID[enemyId] ?? BOSS_PORTRAIT_BY_ID[enemyId] ?? '/campaign_enemies/ch01/S01_mam_gio/character.png';
  return full.replace(/\/character\.png$/, '');
}

export function getVictoryBgUri(mode: string, stageNumber: number): string {
  if (mode === 'BOSS_EVENT' || mode === 'TOWER') return getChapterBgUri('CH03');
  if (stageNumber <= 10) return getChapterBgUri('CH01');
  if (stageNumber <= 20) return getChapterBgUri('CH02');
  return getChapterBgUri('CH03');
}

export interface EnemySkillInfo {
  name: string;
  tag: string;
  desc: string;
}

export function getEnemySkills(aiPattern: string, isBoss: boolean, tacticalHint?: string): EnemySkillInfo[] {
  const skills: EnemySkillInfo[] = [
    {
      name: 'Đòn đánh đơn (Hàng trước)',
      tag: 'Thường xuyên',
      desc: 'Nhắm vào võ sĩ hàng trước có tỉ lệ máu thấp nhất. Ưu tiên đặt võ sĩ Phòng thủ ở hàng trước để che chắn.',
    },
    {
      name: 'Kỹ năng toàn đội (Chu kỳ 3 vòng)',
      tag: 'Vòng 3 · 6 · 9…',
      desc: 'Tung đòn quét diện rộng gây sát thương lên cả 4 thành viên. Nên chuẩn bị Khiên hoặc Hồi phục trước các vòng này.',
    },
  ];

  if (isBoss) {
    skills.push({
      name: `Giai đoạn 2 · Cuồng nộ (${aiPattern})`,
      tag: '≤ 50% Sinh lực',
      desc: 'Khi máu xuống dưới một nửa, Boss bước vào giai đoạn 2 với áp lực tấn công liên tục trong nửa sau trận.',
    });
  }

  if (tacticalHint) {
    skills.push({
      name: 'Gợi ý phản chế',
      tag: 'Chiến thuật',
      desc: tacticalHint,
    });
  }

  return skills;
}

export const ROLE_META: Record<string, { label: string; color: string; ringBg: string }> = {
  ATTACKER: { label: 'Tấn công', color: '#f87171', ringBg: 'rgba(248, 113, 113, 0.22)' },
  GUARDIAN: { label: 'Phòng thủ', color: '#fbbf24', ringBg: 'rgba(251, 191, 36, 0.22)' },
  SUPPORT: { label: 'Hỗ trợ', color: '#34d399', ringBg: 'rgba(52, 211, 153, 0.22)' },
  SPEED: { label: 'Tốc độ', color: '#38bdf8', ringBg: 'rgba(56, 189, 248, 0.22)' },
};

export const FRIENDLY_PASSIVE_BY_KEY: Record<string, string> = {
  H01_BASIC_DMG_15: 'Tăng 15% sát thương đòn đánh thường. Không ảnh hưởng đến sát thương thẻ kỹ năng.',
  H02_FRONT_DR15_GUARD_LINK: 'Đứng hàng trước giảm 15% sát thương nhận vào; đòn thường tạo liên kết đỡ đòn cho đồng đội yếu nhất.',
  H03_END_ROUND_HEAL_4: 'Cuối mỗi vòng đấu tự động hồi 4% máu tối đa cho đồng đội có tỉ lệ máu thấp nhất.',
  H04_BASIC_CRIT_12: 'Tăng 12% tỉ lệ chí mạng cho đòn đánh thường.',
  H05_START_SHIELD_12_ALLY_6: 'Đầu trận tạo khiên cho bản thân (12% máu) và đồng đội yếu nhất (6% máu).',
  H06_HEAL_PLUS_20: 'Tăng 20% hiệu quả hồi phục từ thẻ bài và kỹ năng đồng đội.',
  H07_FRONT_SPD_PLUS_8: 'Khi đứng hàng trước, tăng 8 tốc độ ra đòn cho cả đội.',
  H08_FIRST_HIT_DR20: 'Giảm 20% sát thương từ đòn đánh đầu tiên của đối thủ trong mỗi vòng.',
  H09_ROUND_END_NL_35: 'Cuối mỗi vòng có 35% cơ hội hồi thêm 1 Năng lượng (NL) cho vòng kế tiếp.',
};
