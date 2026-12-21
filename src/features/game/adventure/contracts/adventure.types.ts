export type SceneState = 'LOBBY' | 'CLIMB_TUTORIAL' | 'CLIMBING' | 'RESULT' | 'PAUSED';

/**
 * Climbing platform definition in world space.
 * World X is [0, 360]. World Y+ points downward; ground floor is y = 0,
 * and ascending platforms have negative Y values.
 */
export interface PlatformDef {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'floor' | 'one_way' | 'solid' | 'checkpoint' | 'moving' | 'crumble' | 'bounce' | 'ice';
  /** Horizontal sweep for kind 'moving': amplitude in px, full period in ms. */
  motion?: { amp: number; periodMs: number; phase?: number };
  coinReward: number;
  /** Optional shortcut: narrower and near a hazard, with a bigger coin reward. */
  route?: 'risky';
}

/** Traps. Contact knocks the player back (no HP): the cost is lost height, not stats. */
export type HazardDef =
  | { id: string; type: 'wall_spike'; x: number; y: number; width: number; height: number }
  | {
      id: string;
      type: 'falling_rock';
      /** Horizontal center of the fall column. */
      x: number;
      topY: number;
      groundY: number;
      size: number;
      periodMs: number;
      phaseMs?: number;
      telegraphMs?: number;
      fallSpeed?: number;
    }
  | {
      id: string;
      type: 'wind';
      /** Top of the wind band (world Y, Y+ down) and its height. */
      y: number;
      height: number;
      /** Horizontal acceleration in px/s² (negative = blows left). */
      force: number;
    };

/** Visual environment band (world Y, Y+ down). Never blocks the player, only reduces sight. */
export interface EnvZoneDef {
  id: string;
  type: 'fog' | 'dark';
  y: number;
  height: number;
}

export interface ChapterDefinition {
  id: 'ch1_dojo' | 'ch2_bamboo' | 'ch3_cliff' | 'ch4_glacier' | 'ch5_tempest' | 'ch6_dragon_peak';
  order: number;
  name: string;
  subtitle: string;
  version: number;
  worldWidth: number;
  groundY: number;
  summitY: number;
  gateX: number;
  gateY: number;
  theme: {
    skyTop: string;
    skyBottom: string;
    accent: string;
    platformColor: string;
  };
  platforms: PlatformDef[];
  hazards?: HazardDef[];
  zones?: EnvZoneDef[];
  victoryCoins: number;
  victoryExp: number;
}

export interface ChapterCheckpoint {
  chapterId: string;
  lastSafePlatformId: string;
  playerX: number;
  playerY: number;
  bestHeight: number;
  claimedPlatformIds: string[];
  revision: number;
  updatedAt: string;
}

export interface RewardClaimRecord {
  claimKey: string;
  tenantId: string;
  playerId: string;
  sourceType: 'platform_coin' | 'chapter_victory' | 'daily_mission';
  sourceId: string;
  coins: number;
  exp: number;
  claimedAt: string;
}

export interface RunContext {
  runId: string;
  tenantId: string;
  playerId: string;
  chapterId: ChapterDefinition['id'];
  scene: SceneState;
  seed: number;
  activeMs: number;
  checkpoint: ChapterCheckpoint;
  tutorialFlags: {
    climbDone: boolean;
  };
  revision: number;
  updatedAt: string;
}
