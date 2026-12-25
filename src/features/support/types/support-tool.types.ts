export type SupportToolStatus = 'AVAILABLE' | 'COMING_SOON' | 'DISABLED';

export type SupportToolCategory = 'GAME_ASSET' | 'MEDIA' | 'UTILITY';

export interface SupportToolDefinition {
  id: string;
  title: string;
  description: string;
  icon: 'spritesheet' | 'motion' | 'camera' | 'wrench';
  category: SupportToolCategory;
  tags?: readonly string[];
  route: string;
  status: SupportToolStatus;
  sortOrder: number;
}
