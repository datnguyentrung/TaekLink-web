export type QualityTier = 'HIGH' | 'NORMAL' | 'LOW' | 'STATIC';

export interface GameProfileDto {
  id: string;
  studentId: string;
  visualId: 'P01' | 'P02';
  accountXp: number;
  accountLevel: number;
}

export interface ParentPolicyDto {
  gameEnabled: boolean;
  cameraConsentGranted: boolean;
  cameraConsentVersion: number;
  cameraProfile: 'P0' | 'P1' | 'P2' | 'PAUSE';
  leaderboardAllowed: boolean;
  dailyGameplayLimitSec: number;
  dailyScreenLimitSec: number;
}
