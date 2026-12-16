import type { EnhancementId, TechniqueId } from '../contracts/adventure.types.ts';

export type RangeArchetypeLabel = 'Cận chiến' | 'Tầm trung' | 'Áp sát' | 'Tầm xa';

export interface TechniqueVisualSpec {
  id: string;
  artworkPath: string;
  thumbnailPath: string;
  displayName: string;
  shortBenefit: string;
  rangeLabel: RangeArchetypeLabel;
  themeColor: string;
  animStateId: string;
  vfxProfile: string;
  sfxProfile: string;
}

export const TECHNIQUE_VISUALS: Record<TechniqueId, TechniqueVisualSpec> = {
  tolo: {
    id: 'tolo',
    artworkPath: '/cards/C02_da_vong_cau.png',
    thumbnailPath: '/cards/C02_da_vong_cau.png',
    displayName: 'Tolo thường',
    shortBenefit: 'Đòn đá vòng cầu cơ bản, ra đòn nhanh và ổn định.',
    rangeLabel: 'Cận chiến',
    themeColor: '#a9e3c0',
    animStateId: 'ATTACK_TOLO',
    vfxProfile: 'slash_arc_light',
    sfxProfile: 'HIT',
  },
  combo: {
    id: 'combo',
    artworkPath: '/cards/C13_lien_hoan_cuoc.png',
    thumbnailPath: '/cards/C13_lien_hoan_cuoc.png',
    displayName: 'Tolo liên hoàn',
    shortBenefit: 'Chuỗi cước liên tiếp dồn sát thương cao ở cự ly gần.',
    rangeLabel: 'Cận chiến',
    themeColor: '#ffb39d',
    animStateId: 'ATTACK_COMBO',
    vfxProfile: 'multi_kick_burst',
    sfxProfile: 'CRITICAL',
  },
  spin: {
    id: 'spin',
    artworkPath: '/cards/C25_hoa_luan.png',
    thumbnailPath: '/cards/C25_hoa_luan.png',
    displayName: 'Đá xoay hậu',
    shortBenefit: 'Xoay người tung gót uy lực lớn nhất trong bộ cước.',
    rangeLabel: 'Tầm trung',
    themeColor: '#e7b2ff',
    animStateId: 'ATTACK_SPIN',
    vfxProfile: 'spin_shockwave',
    sfxProfile: 'CRITICAL',
  },
  side: {
    id: 'side',
    artworkPath: '/cards/C07_da_ngang.png',
    thumbnailPath: '/cards/C07_da_ngang.png',
    displayName: 'Đạp ngang',
    shortBenefit: 'Đạp thẳng tầm trung, hồi chiêu nhanh và giữ nhịp tốt.',
    rangeLabel: 'Tầm trung',
    themeColor: '#98dcfb',
    animStateId: 'ATTACK_SIDE',
    vfxProfile: 'thrust_wave',
    sfxProfile: 'HIT',
  },
  slide: {
    id: 'slide',
    artworkPath: '/cards/C06_buoc_luot.png',
    thumbnailPath: '/cards/C06_buoc_luot.png',
    displayName: 'Lướt Tolo',
    shortBenefit: 'Lướt nhanh từ xa để áp sát Boss và mở chuỗi đánh.',
    rangeLabel: 'Áp sát',
    themeColor: '#ffd082',
    animStateId: 'ATTACK_SLIDE',
    vfxProfile: 'dash_afterimage',
    sfxProfile: 'DASH',
  },
  shot: {
    id: 'shot',
    artworkPath: '/cards/C32_tinh_quang.png',
    thumbnailPath: '/cards/C32_tinh_quang.png',
    displayName: 'Bắn nội lực',
    shortBenefit: 'Bắn tia nội lực từ xa an toàn khi chưa thể áp sát.',
    rangeLabel: 'Tầm xa',
    themeColor: '#91dbff',
    animStateId: 'ATTACK_SHOT',
    vfxProfile: 'ki_bolt',
    sfxProfile: 'UI_TAP',
  },
};

export const ULTIMATE_VISUALS: Record<string, TechniqueVisualSpec> = {
  cuon360: {
    id: 'cuon360',
    artworkPath: '/cards/C31_phuong_vu.png',
    thumbnailPath: '/cards/C31_phuong_vu.png',
    displayName: 'Cuốn 360',
    shortBenefit: 'Tuyệt kỹ xoay 360° gây 650% sát thương Tolo, xuyên đá.',
    rangeLabel: 'Tầm trung',
    themeColor: '#fbbf24',
    animStateId: 'ULTIMATE',
    vfxProfile: 'cuon360_vortex',
    sfxProfile: 'WIN',
  },
  lien_hoan_cuoc: {
    id: 'lien_hoan_cuoc',
    artworkPath: '/cards/C34_thien_ho.png',
    thumbnailPath: '/cards/C34_thien_ho.png',
    displayName: 'Tam Liên Hoàn Cước',
    shortBenefit: 'Ba đòn cước tối thượng xuyên phòng ngự ở cự ly gần.',
    rangeLabel: 'Cận chiến',
    themeColor: '#fb923c',
    animStateId: 'ULTIMATE',
    vfxProfile: 'combo_ult_burst',
    sfxProfile: 'CRITICAL',
  },
  chan_khong_pha: {
    id: 'chan_khong_pha',
    artworkPath: '/cards/C36_binh_minh.png',
    thumbnailPath: '/cards/C36_binh_minh.png',
    displayName: 'Chấn Không Phá',
    shortBenefit: 'Sóng xung kích nội lực tầm trung-xa phá thế Boss.',
    rangeLabel: 'Tầm xa',
    themeColor: '#38bdf8',
    animStateId: 'ULTIMATE',
    vfxProfile: 'shockwave_ult',
    sfxProfile: 'SHIELD_BREAK',
  },
};

export const ENHANCEMENT_VISUALS: Record<EnhancementId, TechniqueVisualSpec> = {
  power: {
    id: 'power',
    artworkPath: '/cards/C33_long_quyen.png',
    thumbnailPath: '/cards/C33_long_quyen.png',
    displayName: 'Cường Lực',
    shortBenefit: 'Tăng +20% sát thương cho mọi đòn đánh.',
    rangeLabel: 'Cận chiến',
    themeColor: '#f87171',
    animStateId: 'IDLE',
    vfxProfile: 'buff_power',
    sfxProfile: 'BUFF',
  },
  speed: {
    id: 'speed',
    artworkPath: '/cards/C18_van_bo.png',
    thumbnailPath: '/cards/C18_van_bo.png',
    displayName: 'Thần Tốc',
    shortBenefit: 'Đánh nhanh hơn +20% (rút ngắn chu kỳ ra đòn).',
    rangeLabel: 'Áp sát',
    themeColor: '#34d399',
    animStateId: 'IDLE',
    vfxProfile: 'buff_speed',
    sfxProfile: 'BUFF',
  },
  move: {
    id: 'move',
    artworkPath: '/cards/C06_buoc_luot.png',
    thumbnailPath: '/cards/C06_buoc_luot.png',
    displayName: 'Khinh Thân',
    shortBenefit: 'Tăng +15% tốc độ di chuyển né đòn trong đấu trường.',
    rangeLabel: 'Áp sát',
    themeColor: '#fde047',
    animStateId: 'WALK',
    vfxProfile: 'buff_move',
    sfxProfile: 'BUFF',
  },
  ki: {
    id: 'ki',
    artworkPath: '/cards/C09_tap_trung.png',
    thumbnailPath: '/cards/C09_tap_trung.png',
    displayName: 'Tụ Khí',
    shortBenefit: 'Tăng +25% nội năng (KI) nhận được mỗi đòn trúng.',
    rangeLabel: 'Tầm trung',
    themeColor: '#a78bfa',
    animStateId: 'IDLE',
    vfxProfile: 'buff_ki',
    sfxProfile: 'BUFF',
  },
  pierce: {
    id: 'pierce',
    artworkPath: '/cards/C14_xuyen_giap.png',
    thumbnailPath: '/cards/C14_xuyen_giap.png',
    displayName: 'Xuyên Vật Cản',
    shortBenefit: 'Đạn nội lực xuyên qua đá chắn trong đấu trường.',
    rangeLabel: 'Tầm xa',
    themeColor: '#fb923c',
    animStateId: 'ATTACK_SHOT',
    vfxProfile: 'buff_pierce',
    sfxProfile: 'BUFF',
  },
  range: {
    id: 'range',
    artworkPath: '/cards/C29_nguyet_anh.png',
    thumbnailPath: '/cards/C29_nguyet_anh.png',
    displayName: 'Viễn Kích',
    shortBenefit: 'Mở rộng +20% tầm tối đa của đạn nội lực (tối đa 330).',
    rangeLabel: 'Tầm xa',
    themeColor: '#38bdf8',
    animStateId: 'ATTACK_SHOT',
    vfxProfile: 'buff_range',
    sfxProfile: 'BUFF',
  },
  homing: {
    id: 'homing',
    artworkPath: '/cards/C22_tinh_tam.png',
    thumbnailPath: '/cards/C22_tinh_tam.png',
    displayName: 'Dẫn Hướng',
    shortBenefit: 'Đạn nội lực tự vòng qua đá để truy kích Boss (-15% DMG đạn).',
    rangeLabel: 'Tầm xa',
    themeColor: '#2dd4bf',
    animStateId: 'ATTACK_SHOT',
    vfxProfile: 'buff_homing',
    sfxProfile: 'BUFF',
  },
  heal: {
    id: 'heal',
    artworkPath: '/cards/C05_hoi_suc.png',
    thumbnailPath: '/cards/C05_hoi_suc.png',
    displayName: 'Hồi Khí',
    shortBenefit: 'Hồi ngay 25 HP để tiếp tục trụ vững trước Boss.',
    rangeLabel: 'Cận chiến',
    themeColor: '#4ade80',
    animStateId: 'IDLE',
    vfxProfile: 'buff_heal',
    sfxProfile: 'BUFF',
  },
};

export const ALL_UPGRADE_VISUALS: Record<string, TechniqueVisualSpec> = {
  ...TECHNIQUE_VISUALS,
  ...ULTIMATE_VISUALS,
  ...ENHANCEMENT_VISUALS,
};

export function getUpgradeVisual(id: string): TechniqueVisualSpec | undefined {
  return ALL_UPGRADE_VISUALS[id];
}
