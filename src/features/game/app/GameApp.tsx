import { useCallback, useEffect, useState } from 'react';
import '../styles/game.scss';
import { GameLayout } from './GameLayout';
import { gameAudio } from '../audio/GameAudioDirector';
import { useGameStore } from '../state/useGameStore';
import { preloadCriticalAssets } from '../adventure/runtime/asset-preloader';
import { BootLoadingScreen } from '../adventure/screens/BootLoadingScreen';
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

  SettingsParentAdminScreen,
} from '../screens/CampaignEconomyAdminScreens';
import { LobbyScreen } from '../adventure/screens/LobbyScreen';
import { TechniqueLoadoutScreen } from '../adventure/screens/TechniqueLoadoutScreen';
import { ClimbingScreen } from '../adventure/screens/ClimbingScreen';
import { BossGateScreen } from '../adventure/screens/BossGateScreen';
import { BossArenaScreen } from '../adventure/screens/BossArenaScreen';
import { CollectionScreen } from '../adventure/screens/CollectionScreen';
import { WalletScreen } from '../adventure/screens/WalletScreen';
import { CoachAttendanceScreen } from '../adventure/screens/CoachAttendanceScreen';

export function GameApp() {
  const screen = useGameStore((s) => s.screen);
  const adventureVictory = useGameStore((s) => Boolean(s.adventureVictoryInfo));
  const adventureHydrateProgress = useGameStore((s) => s.adventureHydrateProgress);
  const adventureRetryPendingSync = useGameStore((s) => s.adventureRetryPendingSync);

  const [bootReady, setBootReady] = useState(false);
  const [bootPercent, setBootPercent] = useState(0);
  const [bootStatus, setBootStatus] = useState('Đang khởi tạo trò chơi...');
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootAttempt, setBootAttempt] = useState(0);

  const handleRetryBoot = useCallback(() => {
    setBootError(null);
    setBootPercent(0);
    setBootStatus('Đang thử tải lại...');
    setBootAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const runBoot = async () => {
      try {
        setBootStatus('Đang đồng bộ tiến trình...');
        await adventureHydrateProgress();
        if (cancelled) return;

        const state = useGameStore.getState() as { adventureActiveSkinId?: string };
        const activeSkinId = state.adventureActiveSkinId ?? 'default';

        await preloadCriticalAssets({
          activeSkinId,
          onProgress: (progress) => {
            if (cancelled) return;
            setBootPercent(progress.percent);
            setBootStatus(progress.currentLabel);
          },
        });

        if (!cancelled) {
          setBootReady(true);
        }
      } catch (err) {
        if (!cancelled) {
          setBootError(
            err instanceof Error ? err.message : 'Không thể tải dữ liệu trò chơi. Vui lòng thử lại.',
          );
        }
      }
    };

    void runBoot();

    return () => {
      cancelled = true;
    };
  }, [adventureHydrateProgress, bootAttempt]);

  useEffect(() => {
    const handleOnline = () => {
      if (useGameStore.getState().adventurePendingRecoveryCount > 0) {
        void adventureRetryPendingSync();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      gameAudio.stopBgm();
    };
  }, [adventureRetryPendingSync]);

  useEffect(() => {
    if (adventureVictory) {
      gameAudio.playBgm('BGM_VICTORY');
    } else if (screen === '_BOSS_ARENA') {
      gameAudio.playBgm('BGM_MONTHLY_BOSS');
    } else if (screen === '_CLIMBING') {
      gameAudio.playBgm('BGM_TOWER');
    } else if (screen === '_BOSS_GATE') {
      gameAudio.playBgm('BGM_CAMPAIGN_MAP');
    } else {
      gameAudio.playBgm('BGM_DOJO');
    }
  }, [screen, adventureVictory]);

  const renderScreen = () => {
    switch (screen) {
      case 'U02_CONSENT':
        return <ConsentScreen />;
      case 'U04_HUB':
        return <LobbyScreen />;
      case '_LOADOUT':
        return <TechniqueLoadoutScreen />;
      case '_CLIMBING':
        return <ClimbingScreen />;
      case '_BOSS_GATE':
        return <BossGateScreen />;
      case '_BOSS_ARENA':
        return <BossArenaScreen />;
      case '_COLLECTION':
        return <CollectionScreen />;
      case '_COACH_ATTENDANCE':
        return <CoachAttendanceScreen />;
      case 'U35_SHOP':
        return <WalletScreen />;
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
        return <LobbyScreen />;
    }
  };

  if (!bootReady) {
    return (
      <BootLoadingScreen
        percent={bootPercent}
        statusText={bootStatus}
        error={bootError}
        onRetry={handleRetryBoot}
      />
    );
  }

  return (
    <GameLayout>
      {renderScreen()}
    </GameLayout>
  );
}
