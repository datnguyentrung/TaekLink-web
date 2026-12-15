import type {
  AlignmentConfig,
  AlphaCleanupConfig,
  AnimationGroup,
  AtlasConfig,
  AutoDetectConfig,
  BackgroundRemovalConfig,
  ExportConfig,
  FixedSizeSliceConfig,
  GridPresetKey,
  GridSliceConfig,
  OutputFrameConfig,
  PreviewSettings,
  ViewEnvironmentConfig,
  ViewPlatformBlock,
} from '../types/studio.types';

export const ATLAS_SCHEMA_VERSION = '1.0.0';

export const SUPPORTED_IMAGE_MIME_TYPES = ['image/png', 'image/webp', 'image/jpeg'] as const;
export const SUPPORTED_IMAGE_EXTENSIONS = ['.png', '.webp', '.jpg', '.jpeg'] as const;

export const MAX_IMAGE_PIXELS_SOFT_WARNING = 4096 * 4096; // 64 MiB RGBA
export const MAX_IMAGE_PIXELS_HARD_LIMIT = 8192 * 8192; // 256 MiB RGBA
export const MAX_ATLAS_TEXTURE_WARNING = 4096;
export const MAX_ATLAS_TEXTURE_LIMIT = 8192;

export const GRID_PRESETS: Record<
  Exclude<GridPresetKey, 'CUSTOM'>,
  { label: string; columns: number; rows: number }
> = {
  '1x4': { label: '1×4', columns: 1, rows: 4 },
  '2x2': { label: '2×2', columns: 2, rows: 2 },
  '3x3': { label: '3×3', columns: 3, rows: 3 },
  '4x4': { label: '4×4', columns: 4, rows: 4 },
  '4x2': { label: '4×2', columns: 4, rows: 2 },
  '5x5': { label: '5×5', columns: 5, rows: 5 },
  '8x8': { label: '8×8', columns: 8, rows: 8 },
  '9x9': { label: '9×9', columns: 9, rows: 9 },
};

export const FPS_PRESETS = [4, 6, 8, 10, 12, 15, 16, 20, 24, 30] as const;

export const OUTPUT_SIZE_PRESETS = ['ORIGINAL', '128', '256', '384', '512', '1024', 'CUSTOM'] as const;

export interface MasterAtlasGroupPreset {
  id: string;
  name: string;
  recommendedFrames: number;
  color: string;
}

export const MASTER_ATLAS_9X9_GROUPS: readonly MasterAtlasGroupPreset[] = [
  { id: 'idle', name: 'Idle', recommendedFrames: 6, color: '#10A37F' },
  { id: 'walk', name: 'Walk', recommendedFrames: 8, color: '#3B82F6' },
  { id: 'run', name: 'Run', recommendedFrames: 8, color: '#6366F1' },
  { id: 'jump', name: 'Jump', recommendedFrames: 6, color: '#8B5CF6' },
  { id: 'fall', name: 'Fall', recommendedFrames: 2, color: '#A855F7' },
  { id: 'land', name: 'Land', recommendedFrames: 3, color: '#EC4899' },
  { id: 'attack', name: 'Attack', recommendedFrames: 8, color: '#D71113' },
  { id: 'hurt', name: 'Hurt', recommendedFrames: 3, color: '#F97316' },
  { id: 'block', name: 'Block', recommendedFrames: 3, color: '#F59E0B' },
  { id: 'dodge', name: 'Dodge', recommendedFrames: 4, color: '#84CC16' },
  { id: 'dash', name: 'Dash', recommendedFrames: 4, color: '#14B8A6' },
  { id: 'victory', name: 'Victory', recommendedFrames: 6, color: '#22C55E' },
  { id: 'death', name: 'Death', recommendedFrames: 6, color: '#64748B' },
  { id: 'thinking', name: 'Thinking', recommendedFrames: 6, color: '#06B6D4' },
  { id: 'talking', name: 'Talking', recommendedFrames: 4, color: '#0EA5E9' },
  { id: 'sleep', name: 'Sleep', recommendedFrames: 4, color: '#94A3B8' },
];

export const DEFAULT_ANIMATION_GROUPS: AnimationGroup[] = [
  { id: 'ungrouped', name: 'Ungrouped', isPreset: false, color: '#6B7280' },
  ...MASTER_ATLAS_9X9_GROUPS.slice(0, 5).map((g) => ({
    ...g,
    isPreset: true,
  })),
];

export const DEFAULT_GRID_CONFIG: GridSliceConfig = {
  preset: '4x4',
  columns: 4,
  rows: 4,
  offsetX: 0,
  offsetY: 0,
  margin: 0,
  spacingX: 0,
  spacingY: 0,
  transparentPadding: 2,
  gridColor: '#10A37F',
  gridVisible: true,
};

export const DEFAULT_FIXED_SIZE_CONFIG: FixedSizeSliceConfig = {
  cellWidth: 128,
  cellHeight: 128,
  margin: 0,
  spacingX: 0,
  spacingY: 0,
  offsetX: 0,
  offsetY: 0,
};

export const DEFAULT_AUTO_DETECT_CONFIG: AutoDetectConfig = {
  alphaThreshold: 12,
  minComponentArea: 24,
  mergeDistancePx: 14,
  padding: 2,
};

export const DEFAULT_ALPHA_CONFIG: AlphaCleanupConfig = {
  enabled: false,
  preserveOriginalAlpha: true,
  alphaThreshold: 10,
  minComponentArea: 12,
  removeStrayPixels: true,
};

export const DEFAULT_BG_REMOVAL_CONFIG: BackgroundRemovalConfig = {
  enabled: false,
  targetColor: { r: 255, g: 255, b: 255 },
  colorTolerance: 28,
  edgeConnectedOnly: true,
};

export const DEFAULT_ALIGNMENT_CONFIG: AlignmentConfig = {
  mode: 'ORIGINAL',
  groundBaselineY: null,
  preserveVerticalMotion: false,
  xAxisOnly: false,
  customAnchor: { x: 0.5, y: 0.5 },
};

export const DEFAULT_OUTPUT_CONFIG: OutputFrameConfig = {
  preset: 'ORIGINAL',
  width: 256,
  height: 256,
  padding: 0,
  preserveAspectRatio: true,
  fitMode: 'KEEP_SIZE',
};

export const DEFAULT_PREVIEW_SETTINGS: PreviewSettings = {
  zoom: 1,
  panX: 0,
  panY: 0,
  background: 'CHECKERBOARD',
  customBgColor: '#1E2028',
  showGrid: true,
  showCellIds: true,
  showRowColIndex: false,
  showSafeArea: false,
  showGroundBaseline: false,
  showCenterAxis: false,
  showBoundingBox: false,
  showAlphaMask: false,
  showProcessed: true,
  onionSkinEnabled: false,
  onionSkinOpacity: 0.35,
};

export const DEFAULT_ATLAS_CONFIG: AtlasConfig = {
  columns: 9,
  rows: 9,
  autoLayout: true,
  padding: 0,
  spacing: 0,
  includeLabeledPreview: false,
  imageFilename: 'character_atlas.png',
};

export const DEFAULT_EXPORT_CONFIG: ExportConfig = {
  useProcessedFrames: true,
  gifFpsFallback: 12,
  webpQuality: 0.92,
  includeFramesInZip: true,
  includeAnimationsInZip: true,
  includeGifInZip: true,
  includeWebpInZip: false,
  includeApngInZip: true,
  includeAtlasInZip: true,
  includeManifestInZip: true,
  includeQualityReportInZip: true,
};

export const DEFAULT_VIEW_PLATFORMS: ViewPlatformBlock[] = [
  { id: 'plat_1', x: -240, y: 72, width: 150, height: 18 },
  { id: 'plat_2', x: 110, y: 82, width: 170, height: 18 },
  { id: 'plat_3', x: -55, y: 148, width: 140, height: 18 },
];

export const DEFAULT_VIEW_CONFIG: ViewEnvironmentConfig = {
  viewType: 'PLATFORMER',
  showGrid: true,
  showShadow: true,
  showPath: true,
  cameraFollow: false,
  zoom: 1,
  gravity: 1100,
  jumpVelocity: 460,
  isometricDirectionMode: 'FLIP_X',
  platforms: DEFAULT_VIEW_PLATFORMS.map((p) => ({ ...p })),
};
