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
  '_COLLECTION',
]);

const BATTLE_SCREENS = new Set<GameScreenId>([
  '_CLIMBING',
  '_BOSS_GATE',
  '_BOSS_ARENA',
]);

export function getScreenLayoutMode(screen: GameScreenId): LayoutMode {
  if (screen === 'U04_HUB') return 'LOBBY';
  if (PRIMARY_SCREENS.has(screen)) return 'PRIMARY_SCENE';
  if (BATTLE_SCREENS.has(screen)) return 'BATTLE';
  return 'SUB_SCREEN';
}

export function getSceneConfig(screen: GameScreenId): SceneConfig {
  if (screen === 'U04_HUB') {
    return {
      bgUri: '/backgrounds/dojo/BG_MAIN_DOJO.png',
      overlayGradient:
        'linear-gradient(180deg, rgba(6,16,24,0.38) 0%, rgba(6,16,24,0.08) 32%, rgba(6,16,24,0.48) 72%, rgba(6,16,24,0.88) 100%)',
    };
  }

  return {
    bgUri: '/backgrounds/dojo/BG_MAIN_DOJO.png',
    overlayGradient:
      'linear-gradient(180deg, rgba(7,16,24,0.72) 0%, rgba(7,16,24,0.62) 50%, rgba(5,12,20,0.92) 100%)',
  };
}
