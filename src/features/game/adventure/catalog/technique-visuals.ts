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
    displayName: 'Kẹp Tolo',
    shortBenefit: '2 bolt nội lực liên tiếp tầm gần (2.5 DMG tổng).',
    rangeLabel: 'Cận chiến',
    themeColor: '#a9e3c0',
    animStateId: 'ATTACK_TOLO',
    vfxProfile: 'ki_bolt',
    sfxProfile: 'HIT',
  },
  bande: {
    id: 'bande',
    artworkPath: '/cards/C07_da_ngang.png',
    thumbnailPath: '/cards/C07_da_ngang.png',
    displayName: 'Đá Bande',
    shortBenefit: 'Boomerang vòng cung, tối đa 1 hit mỗi lượt cast.',
    rangeLabel: 'Tầm trung',
    themeColor: '#98dcfb',
    animStateId: 'ATTACK_SIDE',
    vfxProfile: 'boomerang_arc',
    sfxProfile: 'HIT',
  },
  side: {
    id: 'side',
    artworkPath: '/cards/C07_da_ngang.png',
    thumbnailPath: '/cards/C07_da_ngang.png',
    displayName: 'Yop Chagi',
    shortBenefit: 'Bolt nội lực đẩy lùi và phá thế Boss tầm xa.',
    rangeLabel: 'Tầm xa',
    themeColor: '#7dd3fc',
    animStateId: 'ATTACK_SIDE',
    vfxProfile: 'bolt_break',
    sfxProfile: 'HIT',
  },
  slide: {
    id: 'slide',
    artworkPath: '/cards/C06_buoc_luot.png',
    thumbnailPath: '/cards/C06_buoc_luot.png',
    displayName: 'Lướt Tolo',
    shortBenefit: 'Bolt nhỏ tốc độ cao tầm xa, hồi chiêu nhanh.',
    rangeLabel: 'Tầm xa',
    themeColor: '#ffd082',
    animStateId: 'ATTACK_SLIDE',
    vfxProfile: 'ki_bolt',
    sfxProfile: 'DASH',
  },
  glide_axe: {
    id: 'glide_axe',
    artworkPath: '/cards/C32_tinh_quang.png',
    thumbnailPath: '/cards/C32_tinh_quang.png',
    displayName: 'Lướt chẻ',
    shortBenefit: 'Meteor nội lực giáng nhanh xuống vị trí đánh dấu.',
    rangeLabel: 'Tầm xa',
    themeColor: '#fca5a5',
    animStateId: 'ATTACK_SHOT',
    vfxProfile: 'meteor_drop',
    sfxProfile: 'CRITICAL',
  },
  heel_hook: {
    id: 'heel_hook',
    artworkPath: '/cards/C25_hoa_luan.png',
    thumbnailPath: '/cards/C25_hoa_luan.png',
    displayName: 'Móc gót',
    shortBenefit: 'Nội lực phản xạ tường 1 lần.',
    rangeLabel: 'Tầm trung',
    themeColor: '#c4b5fd',
    animStateId: 'ATTACK_SPIN',
    vfxProfile: 'ricochet_bolt',
    sfxProfile: 'HIT',
  },
  spin: {
    id: 'spin',
    artworkPath: '/cards/C25_hoa_luan.png',
    thumbnailPath: '/cards/C25_hoa_luan.png',
    displayName: 'Móc gót xoay',
    shortBenefit: 'Boomerang lưỡi nội lực, đi và về mỗi lượt 1 hit.',
    rangeLabel: 'Tầm xa',
    themeColor: '#e7b2ff',
    animStateId: 'ATTACK_SPIN',
    vfxProfile: 'return_blade',
    sfxProfile: 'CRITICAL',
  },
  axe_kick: {
    id: 'axe_kick',
    artworkPath: '/cards/C33_long_quyen.png',
    thumbnailPath: '/cards/C33_long_quyen.png',
    displayName: 'Đá chẻ',
    shortBenefit: 'Bomb nội lực tại vị trí đánh dấu, nổ sau 600ms.',
    rangeLabel: 'Tầm trung',
    themeColor: '#fdba74',
    animStateId: 'ATTACK_COMBO',
    vfxProfile: 'bomb_blast',
    sfxProfile: 'CRITICAL',
  },
  combo: {
    id: 'combo',
    artworkPath: '/cards/C13_lien_hoan_cuoc.png',
    thumbnailPath: '/cards/C13_lien_hoan_cuoc.png',
    displayName: 'Đá liên hoàn',
    shortBenefit: 'Sét nội lực đánh trực tiếp Boss trong trận đơn.',
    rangeLabel: 'Tầm trung',
    themeColor: '#fde047',
    animStateId: 'ATTACK_COMBO',
    vfxProfile: 'lightning_strike',
    sfxProfile: 'CRITICAL',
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

function makeEnhancementVisual(
  id: EnhancementId,
  displayName: string,
  shortBenefit: string,
  artworkPath: string,
  themeColor: string
): TechniqueVisualSpec {
  return {
    id,
    artworkPath,
    thumbnailPath: artworkPath,
    displayName,
    shortBenefit,
    rangeLabel: 'Tầm trung',
    themeColor,
    animStateId: 'IDLE',
    vfxProfile: `buff_${id}`,
    sfxProfile: 'BUFF',
  };
}

export const ENHANCEMENT_VISUALS: Record<EnhancementId, TechniqueVisualSpec> = {
  than_toc: makeEnhancementVisual('than_toc', 'Thần tốc', 'Tốc độ đạn ×1.5', '/cards/C18_van_bo.png', '#34d399'),
  khong_lo: makeEnhancementVisual('khong_lo', 'Khổng lồ', 'Kích thước ×1.8, tốc độ ×0.55, DMG ×1.3', '/cards/C33_long_quyen.png', '#f97316'),
  tinh_gon: makeEnhancementVisual('tinh_gon', 'Tinh gọn', 'Kích thước ×0.6, tốc độ ×1.7, DMG ×0.9', '/cards/C06_buoc_luot.png', '#38bdf8'),
  cu_dai: makeEnhancementVisual('cu_dai', 'Cự đại', 'Kích thước ×2.2, tốc độ ×0.5, DMG ×1.5, rate ×0.85', '/cards/C33_long_quyen.png', '#fb7185'),
  tam_xa: makeEnhancementVisual('tam_xa', 'Tầm xa', 'Tầm đánh ×1.35', '/cards/C29_nguyet_anh.png', '#60a5fa'),
  nhan_doi: makeEnhancementVisual('nhan_doi', 'Nhân đôi', 'Số hiệu ứng ×2, DMG/hiệu ứng ×0.7', '/cards/C13_lien_hoan_cuoc.png', '#a78bfa'),
  tam_lien: makeEnhancementVisual('tam_lien', 'Tam liên', 'Số hiệu ứng ×3, DMG/hiệu ứng ×0.55', '/cards/C13_lien_hoan_cuoc.png', '#c084fc'),
  lien_xa: makeEnhancementVisual('lien_xa', 'Liên xạ', 'Tốc độ đánh ×1.3', '/cards/C18_van_bo.png', '#4ade80'),
  cuong_kich: makeEnhancementVisual('cuong_kich', 'Cuồng kích', 'Tốc độ đánh ×1.65, DMG ×0.8', '/cards/C06_buoc_luot.png', '#facc15'),
  tu_luc: makeEnhancementVisual('tu_luc', 'Tụ lực', 'DMG ×1.8, tốc độ đánh ×0.65', '/cards/C09_tap_trung.png', '#fbbf24'),
  cuong_luc: makeEnhancementVisual('cuong_luc', 'Cường lực', 'DMG ×1.25', '/cards/C33_long_quyen.png', '#f87171'),
  bao_luc: makeEnhancementVisual('bao_luc', 'Bạo lực', 'Tỉ lệ chí mạng +15%', '/cards/C14_xuyen_giap.png', '#fb923c'),
  trong_kich: makeEnhancementVisual('trong_kich', 'Trọng kích', 'Sát thương chí mạng +50%', '/cards/C14_xuyen_giap.png', '#ef4444'),
  pha_the: makeEnhancementVisual('pha_the', 'Phá thế', 'DMG lên Boss ×1.25', '/cards/C36_binh_minh.png', '#f59e0b'),
  khuech_dai: makeEnhancementVisual('khuech_dai', 'Khuếch đại', 'Bán kính AoE ×1.4 (chỉ meteor/bomb)', '/cards/C32_tinh_quang.png', '#fdba74'),
  du_luc: makeEnhancementVisual('du_luc', 'Dư lực', 'Số lần nảy +1 (chỉ Móc gót)', '/cards/C25_hoa_luan.png', '#c4b5fd'),
  chan_luc: makeEnhancementVisual('chan_luc', 'Chấn lực', 'Lực đẩy/phá thế ×1.6 (chỉ Yop Chagi)', '/cards/C07_da_ngang.png', '#7dd3fc'),
  tuc_phat: makeEnhancementVisual('tuc_phat', 'Tức phát', 'Độ trễ ×0.65 (chỉ đòn có độ trễ)', '/cards/C22_tinh_tam.png', '#2dd4bf'),
};

export const ALL_UPGRADE_VISUALS: Record<string, TechniqueVisualSpec> = {
  ...TECHNIQUE_VISUALS,
  ...ULTIMATE_VISUALS,
  ...ENHANCEMENT_VISUALS,
};

export function getUpgradeVisual(id: string): TechniqueVisualSpec | undefined {
  return ALL_UPGRADE_VISUALS[id];
}
