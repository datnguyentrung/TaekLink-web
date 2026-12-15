import '../styles/tutorial.scss';
import { useEffect } from 'react';
import '../styles/game.scss';
import { GameLayout } from './GameLayout';
import { gameAudio } from '../audio/GameAudioDirector';
import { useGameStore } from '../state/useGameStore';
import { ConsentScreen } from '../screens/OnboardingHubScreens';
import {
  MissionsListScreen,
  MissionDetailScreen,
  CameraScreen,
  QuizScreen,
  QuizResultScreen,
} from '../screens/MissionsQuizScreens';
import { CommanderScreen, AssessmentHistoryScreen } from '../screens/CommanderTeamScreens';
import {
  AchievementsScreen,
  SettingsParentAdminScreen,
} from '../screens/CampaignEconomyAdminScreens';
import { V7LobbyScreen } from '../v7/screens/V7LobbyScreen';
import { V7ClimbingScreen } from '../v7/screens/V7ClimbingScreen';
import { V7BossGateScreen } from '../v7/screens/V7BossGateScreen';
import { V7BossArenaScreen } from '../v7/screens/V7BossArenaScreen';
import { V7CollectionScreen } from '../v7/screens/V7CollectionScreen';

export function GameApp() {
  const screen = useGameStore((s) => s.screen);
  const v7Victory = useGameStore((s) => Boolean(s.v7VictoryInfo));

  useEffect(() => {
    void gameAudio.init();
    return () => {
      gameAudio.stopBgm();
    };
  }, []);

  useEffect(() => {
    if (v7Victory) {
      gameAudio.playBgm('BGM_VICTORY');
    } else if (screen === 'V7_BOSS_ARENA') {
      gameAudio.playBgm('BGM_MONTHLY_BOSS');
    } else if (screen === 'V7_CLIMBING') {
      gameAudio.playBgm('BGM_TOWER');
    } else if (screen === 'V7_BOSS_GATE') {
      gameAudio.playBgm('BGM_CAMPAIGN_MAP');
    } else {
      gameAudio.playBgm('BGM_DOJO');
    }
  }, [screen, v7Victory]);

  const renderScreen = () => {
    switch (screen) {
      case 'U02_CONSENT':
        return <ConsentScreen />;
      case 'U04_HUB':
        return <V7LobbyScreen />;
      case 'V7_CLIMBING':
        return <V7ClimbingScreen />;
      case 'V7_BOSS_GATE':
        return <V7BossGateScreen />;
      case 'V7_BOSS_ARENA':
        return <V7BossArenaScreen />;
      case 'V7_COLLECTION':
        return <V7CollectionScreen />;
      case 'U05_MISSIONS':
        return <MissionsListScreen />;
      case 'U06_MISSION_DETAIL':
        return <MissionDetailScreen />;
      case 'U07_CAMERA':
      case 'U08_CAMERA_ERROR':
      case 'U09_MOVE_RESULT':
        return <CameraScreen />;
      case 'U10_QUIZ':
        return <QuizScreen />;
      case 'U11_QUIZ_RESULT':
        return <QuizResultScreen />;
      case 'U12_COMMANDER':
        return <CommanderScreen />;
      case 'U13_ASSESSMENTS':
        return <AssessmentHistoryScreen />;
      case 'U39_ACHIEVEMENTS':
        return <AchievementsScreen />;
      case 'U43_SETTINGS':
        return <SettingsParentAdminScreen mode="SETTINGS" />;
      case 'U44_PLAYTIME_LIMIT':
        return <SettingsParentAdminScreen mode="PLAYTIME" />;
      case 'U46_PARENT_DASHBOARD':
      case 'U47_REPORTS':
        return <SettingsParentAdminScreen mode="PARENT" />;
      case 'U48_ADMIN':
        return <SettingsParentAdminScreen mode="ADMIN" />;
      default:
        return <V7LobbyScreen />;
    }
  };

  return (
    <GameLayout>
      {renderScreen()}
    </GameLayout>
  );
}
