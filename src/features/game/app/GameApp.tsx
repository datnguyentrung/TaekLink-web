import '../styles/tutorial.scss';
import { useEffect } from 'react';
import '../styles/game.scss';
import { GameLayout } from './GameLayout';
import { GuideOverlay } from '../components/GuideOverlay';
import { gameAudio } from '../audio/GameAudioDirector';
import { useGameStore } from '../state/useGameStore';
import { WelcomeScreen, ConsentScreen, TutorialScreen, GameHubScreen } from '../screens/OnboardingHubScreens';
import { MissionsListScreen, MissionDetailScreen, CameraScreen, QuizScreen, QuizResultScreen } from '../screens/MissionsQuizScreens';
import { CommanderScreen, AssessmentHistoryScreen, FormationScreen, CompanionsScreen } from '../screens/CommanderTeamScreens';
import { CardsScreen, DeckBuilderScreen, EquipmentScreen } from '../screens/CardsEquipScreens';
import { BattlePrepScreen, BattleScreen, BattlePauseScreen, BattleResultScreen } from '../screens/BattleScreens';
import {
  ChapterMapScreen,
  StageListScreen,
  ShopScreen,
  MonthlyBossScreen,
  AchievementsScreen,
  EndgameScreen,
  SettingsParentAdminScreen,
} from '../screens/CampaignEconomyAdminScreens';

export function GameApp() {
  const screen = useGameStore((s) => s.screen);
  const terminalUnsettled = useGameStore(s => s.authoritativeBattle?.phase === 'TERMINAL' && s.settledBattleId !== s.authoritativeBattle?.battleId);
  useEffect(() => {
    if (terminalUnsettled && !useGameStore.getState().isResolvingPresentation) useGameStore.getState().finishPresentationDrain();
  }, [terminalUnsettled]);
  const screenParams = useGameStore((s) => s.screenParams);
  const battleMode = useGameStore((s) => s.presentationBattle?.mode);

  useEffect(() => {
    void gameAudio.init();
    return () => {
      gameAudio.stopBgm();
    };
  }, []);

  useEffect(() => {
    if (screen === 'U33_VICTORY') {
      gameAudio.playBgm('BGM_VICTORY');
    } else if (screen === 'U34_DEFEAT') {
      gameAudio.playBgm('BGM_DEFEAT');
    } else if (screen === 'U28_BATTLE' || screen === 'U29_CARD_ASSIGN' || screen === 'U30_RESOLVE') {
      if (battleMode === 'BOSS_EVENT') gameAudio.playBgm('BGM_MONTHLY_BOSS');
      else if (battleMode === 'TOWER') gameAudio.playBgm('BGM_TOWER');
      else {
        const stNum = Number(screenParams.stageNumber ?? 1);
        gameAudio.playBgm(stNum <= 10 ? 'BGM_CH01' : stNum <= 20 ? 'BGM_CH02' : 'BGM_CH03');
      }
    } else if (screen === 'U25_CHAPTER_MAP' || screen === 'U26_STAGE_LIST' || screen === 'U27_BATTLE_PREP') {
      gameAudio.playBgm('BGM_CAMPAIGN_MAP');
    } else {
      gameAudio.playBgm('BGM_DOJO');
    }
  }, [screen, battleMode, screenParams.stageNumber]);

  const renderScreen = () => {
    switch (screen) {
      case 'U01_WELCOME': return <WelcomeScreen />;
      case 'U02_CONSENT': return <ConsentScreen />;
      case 'U03_TUTORIAL': return <TutorialScreen />;
      case 'U04_HUB': return <GameHubScreen />;
      case 'U05_MISSIONS': return <MissionsListScreen />;
      case 'U06_MISSION_DETAIL': return <MissionDetailScreen />;
      case 'U07_CAMERA':
      case 'U08_CAMERA_ERROR':
      case 'U09_MOVE_RESULT': return <CameraScreen />;
      case 'U10_QUIZ': return <QuizScreen />;
      case 'U11_QUIZ_RESULT': return <QuizResultScreen />;
      case 'U12_COMMANDER': return <CommanderScreen />;
      case 'U13_ASSESSMENTS': return <AssessmentHistoryScreen />;
      case 'U14_FORMATION': return <FormationScreen />;
      case 'U15_COMPANIONS':
      case 'U16_COMPANION_DETAIL':
      case 'U17_RECRUIT': return <CompanionsScreen />;
      case 'U18_CARDS':
      case 'U19_CARD_DETAIL': return <CardsScreen />;
      case 'U20_DECK_BUILDER': return <DeckBuilderScreen />;
      case 'U21_EQUIPMENT':
      case 'U22_INVENTORY':
      case 'U23_EQUIP_UPGRADE':
      case 'U24_EQUIP_BREAKTHROUGH': return <EquipmentScreen />;
      case 'U25_CHAPTER_MAP': return <ChapterMapScreen />;
      case 'U26_STAGE_LIST': return <StageListScreen />;
      case 'U27_BATTLE_PREP': return <BattlePrepScreen />;
      case 'U28_BATTLE':
      case 'U29_CARD_ASSIGN':
      case 'U30_RESOLVE':
      case 'U32_RECONNECT': return <BattleScreen />;
      case 'U31_PAUSE': return <BattlePauseScreen />;
      case 'U33_VICTORY': return <BattleResultScreen victory />;
      case 'U34_DEFEAT': return <BattleResultScreen victory={false} />;
      case 'U35_SHOP':
      case 'U36_PURCHASE_CONFIRM':
      case 'U37_REWARD_CHEST': return <ShopScreen />;
      case 'U38_MONTHLY_BOSS': return <MonthlyBossScreen />;
      case 'U39_ACHIEVEMENTS': return <AchievementsScreen />;
      case 'U40_LEADERBOARD': return <EndgameScreen mode="LEADERBOARD" />;
      case 'U41_TOWER': return <EndgameScreen mode="TOWER" />;
      case 'U42_WEEKLY': return <EndgameScreen mode="WEEKLY" />;
      case 'U43_SETTINGS': return <SettingsParentAdminScreen mode="SETTINGS" />;
      case 'U44_PLAYTIME_LIMIT': return <SettingsParentAdminScreen mode="PLAYTIME" />;
      case 'U45_INBOX': return <EndgameScreen mode="INBOX" />;
      case 'U46_PARENT_DASHBOARD':
      case 'U47_REPORTS': return <SettingsParentAdminScreen mode="PARENT" />;
      case 'U48_ADMIN': return <SettingsParentAdminScreen mode="ADMIN" />;
      default: return <GameHubScreen />;
    }
  };

  return (
    <GameLayout>
      {renderScreen()}
      <GuideOverlay />
    </GameLayout>
  );
}
