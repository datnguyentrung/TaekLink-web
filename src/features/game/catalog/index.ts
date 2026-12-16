import companionsData from './data/companions.json';
import cardsData from './data/cards.json';
import equipmentData from './data/equipment.json';
import campaignData from './data/campaign.json';
import monthlyBossesData from './data/monthly-bosses.json';
import missionsData from './data/missions.json';
import questionsData from './data/questions.json';
import shopData from './data/shop.json';
import achievementsData from './data/achievements.json';
import endgameData from './data/endgame.json';

export const GAME_CATALOG = {
  companions: companionsData,
  cards: cardsData,
  equipment: equipmentData,
  campaign: campaignData,
  monthlyBosses: monthlyBossesData,
  missions: missionsData,
  questions: questionsData,
  shop: shopData,
  achievements: achievementsData,
  endgame: endgameData,
} as const;

export type CardCatalogEntry = (typeof cardsData.cards)[number];
export type CompanionCatalogEntry = (typeof companionsData.companions)[number];
export type EquipmentCatalogEntry = (typeof equipmentData.items)[number];
export type StageCatalogEntry = (typeof campaignData.stages)[number];
export type BossCatalogEntry = (typeof monthlyBossesData.bosses)[number];
export type QuestionCatalogEntry = (typeof questionsData.questions)[number];

export const CARDS_BY_ID = new Map(cardsData.cards.map((c) => [c.id, c]));
export const COMPANIONS_BY_ID = new Map(companionsData.companions.map((h) => [h.id, h]));
export const EQUIPMENT_BY_ID = new Map(equipmentData.items.map((e) => [e.id, e]));
export const STAGES_BY_NUMBER = new Map(campaignData.stages.map((s) => [s.stageNumber, s]));
export const BOSSES_BY_ID = new Map(monthlyBossesData.bosses.map((b) => [b.id, b]));
export const RARITIES_BY_RANK = new Map(equipmentData.rarities.map((r) => [r.rank, r]));

export {
  ENCOUNTERS_V62,
  ENCOUNTERS_V62_BY_STAGE,
  EVENT_BOSSES_V62,
  EVENT_BOSSES_V62_BY_ID,
  EVENT_DIFFICULTIES_V62,
  validateV62Catalogs,
} from './compiler.v62';
export type {
  CycleOpNode,
  CycleTargetCode,
  EncounterGaugeConfig,
  EncounterPhaseDef,
  EventBossV62,
  StageEncounterV62,
} from './compiler.v62';
