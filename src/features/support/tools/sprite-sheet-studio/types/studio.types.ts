export type SliceMode = 'GRID' | 'FIXED_SIZE' | 'AUTO_DETECT' | 'MANUAL';

export type GridPresetKey =
  | '1x4'
  | '2x2'
  | '3x3'
  | '4x4'
  | '4x2'
  | '5x5'
  | '8x8'
  | '9x9'
  | 'CUSTOM';

export type AlignmentMode =
  | 'ORIGINAL'
  | 'CANVAS_CENTER'
  | 'BBOX_CENTER'
  | 'BOTTOM_CENTER'
  | 'GROUND_ANCHOR'
  | 'REFERENCE_ANCHOR'
  | 'CUSTOM';

export type OutputSizePreset = 'ORIGINAL' | '128' | '256' | '384' | '512' | '1024' | 'CUSTOM';

export type PlaybackMode = 'FORWARD' | 'REVERSE' | 'PING_PONG';
export type LoopMode = 'ONCE' | 'INFINITE' | 'CUSTOM';

export type QualitySeverity = 'INFO' | 'WARNING' | 'ERROR';
export type VerificationType = 'ALGORITHMIC' | 'HEURISTIC' | 'VISUAL_REVIEW';

export type QualityErrorCode =
  | 'INVALID_GRID'
  | 'EMPTY_CELL'
  | 'BOUNDARY_VIOLATION'
  | 'PADDING_VIOLATION'
  | 'NEIGHBOR_CONTAMINATION'
  | 'ALPHA_NOISE'
  | 'CHARACTER_CLIPPING'
  | 'SCALE_DRIFT'
  | 'VERTICAL_DRIFT'
  | 'HORIZONTAL_DRIFT'
  | 'ASPECT_RATIO_VARIATION'
  | 'FRAME_SIZE_MISMATCH'
  | 'POSSIBLE_DISTORTION';

export type StudioPreviewBg = 'CHECKERBOARD' | 'WHITE' | 'BLACK' | 'CUSTOM';

export type RightPanelTab = 'FRAMES' | 'EDITOR' | 'ANIMATIONS' | 'VIEW' | 'QUALITY' | 'EXPORT';

export type CanvasWorkspaceMode = 'SLICING' | 'VIEW';
export type ViewModeType = 'PLATFORMER' | 'ISOMETRIC';
export type ActionEaseType = 'LINEAR' | 'EASE_IN' | 'EASE_OUT' | 'EASE_IN_OUT';
export type ActionRole = 'IDLE' | 'WALK' | 'RUN' | 'JUMP' | 'FALL' | 'ATTACK' | 'CUSTOM';
export type IsometricDirectionMode = 'FLIP_X' | '4_DIR' | '8_DIR';
export type ActionDirectionKey = 'DEFAULT' | 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export interface ViewPlatformBlock {
  id: string;
  x: number;
  y: number; // top surface height above ground (>= 0)
  width: number;
  height: number;
}

export interface ViewEnvironmentConfig {
  viewType: ViewModeType;
  showGrid: boolean;
  showShadow: boolean;
  showPath: boolean;
  cameraFollow: boolean;
  zoom: number;
  gravity: number;
  jumpVelocity: number;
  isometricDirectionMode: IsometricDirectionMode;
  platforms: ViewPlatformBlock[];
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface SourceImageMeta {
  id: string;
  fileName: string;
  mimeType: string;
  formatLabel: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  hasAlphaChannel: boolean;
  hasSemiTransparency: boolean;
  visibleBounds: Rect | null;
  foregroundPixelCount: number;
  objectUrl: string;
  bitmap: ImageBitmap | null;
  rgba: Uint8ClampedArray;
  memoryFootprintBytes: number;
}

export interface GridSliceConfig {
  preset: GridPresetKey;
  columns: number;
  rows: number;
  offsetX: number;
  offsetY: number;
  margin: number;
  spacingX: number;
  spacingY: number;
  transparentPadding: number;
  gridColor: string;
  gridVisible: boolean;
}

export interface FixedSizeSliceConfig {
  cellWidth: number;
  cellHeight: number;
  margin: number;
  spacingX: number;
  spacingY: number;
  offsetX: number;
  offsetY: number;
}

export interface AutoDetectConfig {
  alphaThreshold: number;
  minComponentArea: number;
  mergeDistancePx: number;
  padding: number;
}

export interface CutRegion {
  id: string;
  sourceIndex: number;
  row: number;
  column: number;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
}

export interface CutLineCollision {
  axis: 'VERTICAL' | 'HORIZONTAL';
  lineIndex: number;
  position: number;
  impactedPixels: number;
  maxAlphaFound: number;
  severity: 'SAFE' | 'WARNING' | 'ERROR';
  affectedFrameIndices: number[];
  nearestSafePosition: number | null;
}

export interface SmartCutSuggestion {
  axis: 'VERTICAL' | 'HORIZONTAL';
  lineIndex: number;
  originalPosition: number;
  suggestedPosition: number;
  shiftPx: number;
  impactedPixelsAfter: number;
  safe: boolean;
  reason?: string;
}

export interface FrameTransform {
  offsetX: number;
  offsetY: number;
  scale: number; // Uniform scale only — X/Y independent stretching is forbidden
  anchorX: number | null;
  anchorY: number | null;
}

export interface GeneratedFrame {
  id: string;
  sourceIndex: number;
  row: number;
  column: number;
  displayName: string;
  exportFilename: string;
  groupId: string;
  sourceRect: Rect;
  visibleBounds: Rect | null;
  transform: FrameTransform;
  thumbnailUrl: string;
  originalThumbnailUrl: string;
  hasForeground: boolean;
  alphaNoisePixels: number;
}

export interface AlphaCleanupConfig {
  enabled: boolean;
  preserveOriginalAlpha: boolean;
  alphaThreshold: number;
  minComponentArea: number;
  removeStrayPixels: boolean;
}

export interface BackgroundRemovalConfig {
  enabled: boolean;
  targetColor: RgbColor;
  colorTolerance: number;
  edgeConnectedOnly: boolean;
}

export interface AlignmentConfig {
  mode: AlignmentMode;
  groundBaselineY: number | null;
  preserveVerticalMotion: boolean;
  xAxisOnly: boolean;
  customAnchor: Point;
}

export interface OutputFrameConfig {
  preset: OutputSizePreset;
  width: number;
  height: number;
  padding: number;
  preserveAspectRatio: boolean;
  fitMode: 'KEEP_SIZE' | 'CONTAIN';
}

export interface AnimationGroup {
  id: string;
  name: string;
  recommendedFrames?: number;
  isPreset: boolean;
  color: string;
}

export interface AnimationTimelineItem {
  id: string;
  frameId: string;
  durationMs: number;
}

export interface AnimationSequence {
  id: string;
  name: string;
  description?: string;
  fps: number;
  playbackMode: PlaybackMode;
  loopMode: LoopMode;
  loopCount: number;
  items: AnimationTimelineItem[];
  // View / Action parameters
  actionRole?: ActionRole;
  moveSpeedPxPerSec?: number;
  flipX?: boolean;
  scale?: number;
  offsetX?: number;
  offsetY?: number;
  easing?: ActionEaseType;
  direction?: ActionDirectionKey;
}

export interface QualityFinding {
  id: string;
  code: QualityErrorCode;
  severity: QualitySeverity;
  verificationType: VerificationType;
  frameId: string | null;
  measuredValue: string;
  description: string;
  suggestion: string;
}

export interface PreviewSettings {
  zoom: number;
  panX: number;
  panY: number;
  background: StudioPreviewBg;
  customBgColor: string;
  showGrid: boolean;
  showCellIds: boolean;
  showRowColIndex: boolean;
  showSafeArea: boolean;
  showGroundBaseline: boolean;
  showCenterAxis: boolean;
  showBoundingBox: boolean;
  showAlphaMask: boolean;
  showProcessed: boolean;
  onionSkinEnabled: boolean;
  onionSkinOpacity: number;
}

export interface AtlasConfig {
  columns: number;
  rows: number;
  autoLayout: boolean;
  padding: number;
  spacing: number;
  includeLabeledPreview: boolean;
  imageFilename: string;
}

export interface ExportConfig {
  useProcessedFrames: boolean;
  gifFpsFallback: number;
  webpQuality: number;
  includeFramesInZip: boolean;
  includeAnimationsInZip: boolean;
  includeGifInZip: boolean;
  includeWebpInZip: boolean;
  includeApngInZip: boolean;
  includeAtlasInZip: boolean;
  includeManifestInZip: boolean;
  includeQualityReportInZip: boolean;
}

export interface ProcessingJob {
  id: string;
  label: string;
  progress: number; // 0..100
  cancellable: boolean;
  cancelled: boolean;
}
