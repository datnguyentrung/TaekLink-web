import { create } from 'zustand';
import {
  DEFAULT_ALIGNMENT_CONFIG,
  DEFAULT_ALPHA_CONFIG,
  DEFAULT_ANIMATION_GROUPS,
  DEFAULT_ATLAS_CONFIG,
  DEFAULT_AUTO_DETECT_CONFIG,
  DEFAULT_BG_REMOVAL_CONFIG,
  DEFAULT_EXPORT_CONFIG,
  DEFAULT_FIXED_SIZE_CONFIG,
  DEFAULT_GRID_CONFIG,
  DEFAULT_OUTPUT_CONFIG,
  DEFAULT_PREVIEW_SETTINGS,
  DEFAULT_VIEW_CONFIG,
  DEFAULT_VIEW_PLATFORMS,
} from '../constants/studio.constants';
import {
  buildGridRegions,
  computeFixedSizeRegions,
  computeGridCutLines,
} from '../core/slicing/grid-slicer';
import {
  analyzeCutLineCollisions,
  suggestSmartCutLines,
} from '../core/slicing/smart-cut-lines';
import { renderProcessedFrame } from '../core/normalization/frame-pipeline';
import { runQualityValidation } from '../core/validation/quality-validator';
import { applyMasterAtlasPreset } from '../core/naming/frame-naming';
import type {
  AlignmentConfig,
  AlphaCleanupConfig,
  AnimationGroup,
  AnimationSequence,
  AtlasConfig,
  AutoDetectConfig,
  BackgroundRemovalConfig,
  CanvasWorkspaceMode,
  CutLineCollision,
  CutRegion,
  ExportConfig,
  FixedSizeSliceConfig,
  FrameTransform,
  GeneratedFrame,
  GridSliceConfig,
  OutputFrameConfig,
  PreviewSettings,
  ProcessingJob,
  QualityFinding,
  RightPanelTab,
  SliceMode,
  SmartCutSuggestion,
  SourceImageMeta,
  ViewEnvironmentConfig,
  ViewPlatformBlock,
} from '../types/studio.types';

interface HistorySnapshot {
  frames: GeneratedFrame[];
  sequences: AnimationSequence[];
  animationGroups: AnimationGroup[];
}

export interface SpriteStudioState {
  // Source image (RAM only)
  sourceImage: SourceImageMeta | null;
  isImporting: boolean;
  importError: string | null;

  // Slice configuration
  sliceMode: SliceMode;
  gridConfig: GridSliceConfig;
  fixedSizeConfig: FixedSizeSliceConfig;
  autoDetectConfig: AutoDetectConfig;
  verticalLines: number[];
  horizontalLines: number[];
  manualRegions: CutRegion[];
  detectedRegions: CutRegion[];
  selectedRegionId: string | null;
  fixedSizeWarnings: string[];
  autoDetectWarning: string | null;

  // Smart cut lines & collisions
  boundaryAlphaThreshold: number;
  cutCollisions: CutLineCollision[];
  smartSuggestions: SmartCutSuggestion[];
  suggestedVerticalLines: number[] | null;
  suggestedHorizontalLines: number[] | null;
  smartCutStatusMessage: string | null;

  // Generated frames & workspace
  isStale: boolean;
  frames: GeneratedFrame[];
  selectedFrameIds: string[];
  lastSelectedFrameId: string | null;
  activeFrameId: string | null;
  referenceFrameId: string | null;

  // Processing configs
  alphaConfig: AlphaCleanupConfig;
  bgRemovalConfig: BackgroundRemovalConfig;
  alignmentConfig: AlignmentConfig;
  outputConfig: OutputFrameConfig;

  // Animation composer
  animationGroups: AnimationGroup[];
  sequences: AnimationSequence[];
  activeSequenceId: string;
  isPlaying: boolean;
  playbackSpeed: number;
  currentTimeMs: number;
  motionTestEnabled: boolean;
  motionTestState: 'IDLE' | 'WALK' | 'RUN' | 'JUMP';

  // UI & Preview
  canvasMode: CanvasWorkspaceMode;
  viewConfig: ViewEnvironmentConfig;
  previewSettings: PreviewSettings;
  rightPanelOpen: boolean;
  activeRightTab: RightPanelTab;
  qualityFindings: QualityFinding[];
  atlasConfig: AtlasConfig;
  exportConfig: ExportConfig;
  processingJob: ProcessingJob | null;
  hasUnsavedChanges: boolean;

  // Undo/Redo
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];

  // Actions
  setIsImporting: (v: boolean) => void;
  setImportError: (err: string | null) => void;
  setSourceImage: (meta: SourceImageMeta) => void;
  setSliceMode: (mode: SliceMode) => void;
  updateGridConfig: (patch: Partial<GridSliceConfig>) => void;
  updateFixedSizeConfig: (patch: Partial<FixedSizeSliceConfig>) => void;
  updateAutoDetectConfig: (patch: Partial<AutoDetectConfig>) => void;
  setDetectedRegions: (regions: CutRegion[], warning?: string) => void;
  setManualRegions: (regions: CutRegion[]) => void;
  addManualRegion: (region: CutRegion) => void;
  updateManualRegion: (id: string, patch: Partial<CutRegion>) => void;
  deleteManualRegion: (id: string) => void;
  duplicateManualRegion: (id: string) => void;
  setSelectedRegionId: (id: string | null) => void;
  setCutLinePosition: (axis: 'VERTICAL' | 'HORIZONTAL', index: number, pos: number) => void;
  resetCutLines: () => void;
  setBoundaryAlphaThreshold: (threshold: number) => void;
  runSuggestCutLines: () => void;
  applySuggestedCutLines: () => void;
  autoFixAllCutLines: () => void;
  recomputeCollisions: () => void;
  getActiveCutRegions: () => CutRegion[];

  setProcessingJob: (job: ProcessingJob | null) => void;
  setGeneratedFrames: (frames: GeneratedFrame[]) => void;
  setRightPanelOpen: (open: boolean) => void;
  setActiveRightTab: (tab: RightPanelTab) => void;
  setCanvasMode: (mode: CanvasWorkspaceMode) => void;
  updateViewConfig: (patch: Partial<ViewEnvironmentConfig>) => void;
  addViewPlatform: (platform: Omit<ViewPlatformBlock, 'id'>) => void;
  removeViewPlatform: (id: string) => void;
  resetViewPlatforms: () => void;
  updatePreviewSettings: (patch: Partial<PreviewSettings>) => void;

  // Selection & Frame editing
  selectFrame: (frameId: string, mode: 'SINGLE' | 'TOGGLE' | 'RANGE') => void;
  selectAllFrames: () => void;
  clearFrameSelection: () => void;
  setActiveFrameId: (frameId: string | null) => void;
  setReferenceFrameId: (frameId: string | null) => void;
  updateFrameTransform: (frameId: string, patch: Partial<FrameTransform>) => void;
  applyTransformToSelected: (sourceTransform: FrameTransform) => void;
  resetFrameTransform: (frameId: string) => void;
  renameFrame: (frameId: string, displayName: string, exportFilename: string) => void;
  applyBatchRename: (
    updates: Array<{ frameId: string; newDisplayName: string; newExportFilename: string }>,
  ) => void;
  assignFramesToGroup: (frameIds: string[], groupId: string) => void;
  createAnimationGroup: (name: string, color?: string) => void;
  renameAnimationGroup: (groupId: string, name: string) => void;
  deleteAnimationGroup: (groupId: string) => void;
  applyMasterAtlas9x9Preset: () => { warning?: string };

  // Processing configs
  updateAlphaConfig: (patch: Partial<AlphaCleanupConfig>) => void;
  updateBgRemovalConfig: (patch: Partial<BackgroundRemovalConfig>) => void;
  updateAlignmentConfig: (patch: Partial<AlignmentConfig>) => void;
  updateOutputConfig: (patch: Partial<OutputFrameConfig>) => void;
  refreshThumbnailsAndQuality: () => void;

  // Sequences
  createSequence: (
    name: string,
    options?: Partial<
      Pick<
        AnimationSequence,
        | 'actionRole'
        | 'moveSpeedPxPerSec'
        | 'loopMode'
        | 'direction'
        | 'fps'
        | 'easing'
        | 'flipX'
        | 'scale'
        | 'offsetX'
        | 'offsetY'
      >
    >,
  ) => void;
  renameSequence: (seqId: string, name: string) => void;
  duplicateSequence: (seqId: string) => void;
  deleteSequence: (seqId: string) => void;
  setActiveSequenceId: (seqId: string) => void;
  updateSequence: (seqId: string, patch: Partial<AnimationSequence>) => void;
  addFramesToSequence: (seqId: string, frameIds: string[]) => void;
  insertFrameToSequenceAt: (seqId: string, frameId: string, insertIndex?: number) => void;
  addGroupToSequence: (seqId: string, groupId: string) => void;
  updateTimelineItemDuration: (seqId: string, itemId: string, durationMs: number) => void;
  duplicateTimelineItem: (seqId: string, itemId: string) => void;
  removeTimelineItem: (seqId: string, itemId: string) => void;
  moveTimelineItem: (seqId: string, itemId: string, direction: -1 | 1) => void;
  reorderTimelineItems: (seqId: string, fromIndex: number, toIndex: number) => void;
  reverseSequenceItems: (seqId: string) => void;
  clearSequenceItems: (seqId: string) => void;

  setIsPlaying: (playing: boolean) => void;
  setPlaybackSpeed: (speed: number) => void;
  setCurrentTimeMs: (ms: number) => void;
  setMotionTestEnabled: (enabled: boolean) => void;
  setMotionTestState: (state: 'IDLE' | 'WALK' | 'RUN' | 'JUMP') => void;

  updateAtlasConfig: (patch: Partial<AtlasConfig>) => void;
  updateExportConfig: (patch: Partial<ExportConfig>) => void;
  markExported: () => void;

  undo: () => void;
  redo: () => void;
  resetWorkspace: () => void;
}

function revokeFrameUrls(frames: GeneratedFrame[]): void {
  for (const f of frames) {
    if (f.thumbnailUrl) URL.revokeObjectURL(f.thumbnailUrl);
    if (f.originalThumbnailUrl && f.originalThumbnailUrl !== f.thumbnailUrl) {
      URL.revokeObjectURL(f.originalThumbnailUrl);
    }
  }
}

function releaseSourceResources(source: SourceImageMeta | null): void {
  if (!source) return;
  if (source.objectUrl) URL.revokeObjectURL(source.objectUrl);
  if (source.bitmap) source.bitmap.close();
}

let uniqueIdCounter = 0;

function createUniqueId(prefix: string): string {
  uniqueIdCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uniqueIdCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function createDefaultViewConfig(): ViewEnvironmentConfig {
  return {
    ...DEFAULT_VIEW_CONFIG,
    platforms: DEFAULT_VIEW_PLATFORMS.map((p) => ({ ...p })),
  };
}

function createDefaultSequence(): AnimationSequence {
  return {
    id: 'seq_default',
    name: 'Idle',
    fps: 12,
    playbackMode: 'FORWARD',
    loopMode: 'INFINITE',
    loopCount: 1,
    items: [],
    actionRole: 'IDLE',
    moveSpeedPxPerSec: 0,
    flipX: false,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    easing: 'LINEAR',
    direction: 'DEFAULT',
  };
}

function createInitialState() {
  return {
    sourceImage: null as SourceImageMeta | null,
    isImporting: false,
    importError: null as string | null,
    sliceMode: 'GRID' as SliceMode,
    gridConfig: { ...DEFAULT_GRID_CONFIG },
    fixedSizeConfig: { ...DEFAULT_FIXED_SIZE_CONFIG },
    autoDetectConfig: { ...DEFAULT_AUTO_DETECT_CONFIG },
    verticalLines: [] as number[],
    horizontalLines: [] as number[],
    manualRegions: [] as CutRegion[],
    detectedRegions: [] as CutRegion[],
    selectedRegionId: null as string | null,
    fixedSizeWarnings: [] as string[],
    autoDetectWarning: null as string | null,
    boundaryAlphaThreshold: 16,
    cutCollisions: [] as CutLineCollision[],
    smartSuggestions: [] as SmartCutSuggestion[],
    suggestedVerticalLines: null as number[] | null,
    suggestedHorizontalLines: null as number[] | null,
    smartCutStatusMessage: null as string | null,
    isStale: false,
    frames: [] as GeneratedFrame[],
    selectedFrameIds: [] as string[],
    lastSelectedFrameId: null as string | null,
    activeFrameId: null as string | null,
    referenceFrameId: null as string | null,
    alphaConfig: { ...DEFAULT_ALPHA_CONFIG },
    bgRemovalConfig: { ...DEFAULT_BG_REMOVAL_CONFIG },
    alignmentConfig: { ...DEFAULT_ALIGNMENT_CONFIG },
    outputConfig: { ...DEFAULT_OUTPUT_CONFIG },
    animationGroups: DEFAULT_ANIMATION_GROUPS.map((g) => ({ ...g })),
    sequences: [createDefaultSequence()],
    activeSequenceId: 'seq_default',
    isPlaying: false,
    playbackSpeed: 1,
    currentTimeMs: 0,
    motionTestEnabled: false,
    motionTestState: 'IDLE' as const,
    canvasMode: 'SLICING' as CanvasWorkspaceMode,
    viewConfig: createDefaultViewConfig(),
    previewSettings: { ...DEFAULT_PREVIEW_SETTINGS },
    rightPanelOpen: false,
    activeRightTab: 'FRAMES' as RightPanelTab,
    qualityFindings: [] as QualityFinding[],
    atlasConfig: { ...DEFAULT_ATLAS_CONFIG },
    exportConfig: { ...DEFAULT_EXPORT_CONFIG },
    processingJob: null as ProcessingJob | null,
    hasUnsavedChanges: false,
    undoStack: [] as HistorySnapshot[],
    redoStack: [] as HistorySnapshot[],
  };
}

function pushHistory(state: SpriteStudioState): Pick<SpriteStudioState, 'undoStack' | 'redoStack'> {
  const snapshot: HistorySnapshot = {
    frames: state.frames.map((f) => ({ ...f, transform: { ...f.transform } })),
    sequences: state.sequences.map((s) => ({
      ...s,
      items: s.items.map((it) => ({ ...it })),
    })),
    animationGroups: state.animationGroups.map((g) => ({ ...g })),
  };
  return {
    undoStack: [...state.undoStack.slice(-24), snapshot],
    redoStack: [],
  };
}

export function renderRgbaToThumbnailUrl(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): string {
  if (typeof document === 'undefined') return '';
  const maxDim = 128;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const tw = Math.max(1, Math.round(width * scale));
  const th = Math.max(1, Math.round(height * scale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;
  const sctx = srcCanvas.getContext('2d');
  if (!sctx) return '';
  sctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);

  if (tw === width && th === height) {
    return srcCanvas.toDataURL('image/png');
  }

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = tw;
  dstCanvas.height = th;
  const dctx = dstCanvas.getContext('2d');
  if (!dctx) return '';
  dctx.imageSmoothingEnabled = true;
  dctx.drawImage(srcCanvas, 0, 0, tw, th);
  return dstCanvas.toDataURL('image/png');
}

export const useSpriteStudioStore = create<SpriteStudioState>((set, get) => ({
  ...createInitialState(),

  setIsImporting: (v) => set({ isImporting: v }),
  setImportError: (err) => set({ importError: err }),

  setSourceImage: (meta) => {
    const prev = get();
    releaseSourceResources(prev.sourceImage);
    revokeFrameUrls(prev.frames);

    const gridRes = computeGridCutLines(meta.width, meta.height, prev.gridConfig);
    const collisions = gridRes.valid
      ? analyzeCutLineCollisions(
          meta.rgba,
          meta.width,
          meta.height,
          gridRes.verticalLines,
          gridRes.horizontalLines,
          prev.boundaryAlphaThreshold,
        )
      : [];

    set({
      ...createInitialState(),
      sourceImage: meta,
      gridConfig: prev.gridConfig,
      verticalLines: gridRes.verticalLines,
      horizontalLines: gridRes.horizontalLines,
      cutCollisions: collisions,
      hasUnsavedChanges: true,
    });
  },

  setSliceMode: (mode) => {
    const state = get();
    const src = state.sourceImage;
    let fixedWarnings: string[] = [];
    if (mode === 'FIXED_SIZE' && src) {
      fixedWarnings = computeFixedSizeRegions(
        src.width,
        src.height,
        state.fixedSizeConfig,
      ).warnings;
    }
    set({
      sliceMode: mode,
      fixedSizeWarnings: fixedWarnings,
      isStale: state.frames.length > 0,
    });
  },

  updateGridConfig: (patch) => {
    const state = get();
    const nextConfig = { ...state.gridConfig, ...patch };
    const src = state.sourceImage;
    if (!src) {
      set({ gridConfig: nextConfig });
      return;
    }
    const gridRes = computeGridCutLines(src.width, src.height, nextConfig);
    const collisions = gridRes.valid
      ? analyzeCutLineCollisions(
          src.rgba,
          src.width,
          src.height,
          gridRes.verticalLines,
          gridRes.horizontalLines,
          state.boundaryAlphaThreshold,
        )
      : [];
    set({
      gridConfig: nextConfig,
      verticalLines: gridRes.verticalLines,
      horizontalLines: gridRes.horizontalLines,
      cutCollisions: collisions,
      smartSuggestions: [],
      suggestedVerticalLines: null,
      suggestedHorizontalLines: null,
      smartCutStatusMessage: null,
      isStale: state.frames.length > 0,
    });
  },

  updateFixedSizeConfig: (patch) => {
    const state = get();
    const nextConfig = { ...state.fixedSizeConfig, ...patch };
    const src = state.sourceImage;
    const warnings = src
      ? computeFixedSizeRegions(src.width, src.height, nextConfig).warnings
      : [];
    set({
      fixedSizeConfig: nextConfig,
      fixedSizeWarnings: warnings,
      isStale: state.frames.length > 0,
    });
  },

  updateAutoDetectConfig: (patch) => {
    const state = get();
    set({
      autoDetectConfig: { ...state.autoDetectConfig, ...patch },
      isStale: state.frames.length > 0,
    });
  },

  setDetectedRegions: (regions, warning) => {
    const state = get();
    set({
      detectedRegions: regions,
      autoDetectWarning: warning ?? null,
      isStale: state.frames.length > 0,
    });
  },

  setManualRegions: (regions) => {
    const state = get();
    set({
      manualRegions: regions.map((r, i) => ({ ...r, sourceIndex: i, column: i })),
      isStale: state.frames.length > 0,
    });
  },

  addManualRegion: (region) => {
    const state = get();
    const next = [...state.manualRegions, { ...region, sourceIndex: state.manualRegions.length }];
    set({
      manualRegions: next,
      selectedRegionId: region.id,
      isStale: state.frames.length > 0,
    });
  },

  updateManualRegion: (id, patch) => {
    const state = get();
    set({
      manualRegions: state.manualRegions.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      isStale: state.frames.length > 0,
    });
  },

  deleteManualRegion: (id) => {
    const state = get();
    const next = state.manualRegions
      .filter((r) => r.id !== id)
      .map((r, i) => ({ ...r, sourceIndex: i, column: i }));
    set({
      manualRegions: next,
      selectedRegionId: state.selectedRegionId === id ? null : state.selectedRegionId,
      isStale: state.frames.length > 0,
    });
  },

  duplicateManualRegion: (id) => {
    const state = get();
    const target = state.manualRegions.find((r) => r.id === id);
    if (!target) return;
    const copy: CutRegion = {
      ...target,
      id: `manual_${Date.now()}`,
      x: target.x + 12,
      y: target.y + 12,
      sourceIndex: state.manualRegions.length,
    };
    set({
      manualRegions: [...state.manualRegions, copy],
      selectedRegionId: copy.id,
      isStale: state.frames.length > 0,
    });
  },

  setSelectedRegionId: (id) => set({ selectedRegionId: id }),

  setCutLinePosition: (axis, index, pos) => {
    const state = get();
    const src = state.sourceImage;
    if (!src) return;
    const lines = axis === 'VERTICAL' ? [...state.verticalLines] : [...state.horizontalLines];
    if (index <= 0 || index >= lines.length - 1) return;

    const minGap = 4;
    const clamped = Math.max(
      lines[index - 1] + minGap,
      Math.min(lines[index + 1] - minGap, Math.round(pos)),
    );
    lines[index] = clamped;

    const nextV = axis === 'VERTICAL' ? lines : state.verticalLines;
    const nextH = axis === 'HORIZONTAL' ? lines : state.horizontalLines;
    const collisions = analyzeCutLineCollisions(
      src.rgba,
      src.width,
      src.height,
      nextV,
      nextH,
      state.boundaryAlphaThreshold,
    );

    set({
      verticalLines: nextV,
      horizontalLines: nextH,
      cutCollisions: collisions,
      smartSuggestions: [],
      suggestedVerticalLines: null,
      suggestedHorizontalLines: null,
      isStale: state.frames.length > 0,
    });
  },

  resetCutLines: () => {
    const state = get();
    const src = state.sourceImage;
    if (!src) return;
    const gridRes = computeGridCutLines(src.width, src.height, state.gridConfig);
    const collisions = gridRes.valid
      ? analyzeCutLineCollisions(
          src.rgba,
          src.width,
          src.height,
          gridRes.verticalLines,
          gridRes.horizontalLines,
          state.boundaryAlphaThreshold,
        )
      : [];
    set({
      verticalLines: gridRes.verticalLines,
      horizontalLines: gridRes.horizontalLines,
      cutCollisions: collisions,
      smartSuggestions: [],
      suggestedVerticalLines: null,
      suggestedHorizontalLines: null,
      smartCutStatusMessage: 'Reset cut lines to mathematical grid.',
      isStale: state.frames.length > 0,
    });
  },

  setBoundaryAlphaThreshold: (threshold) => {
    const state = get();
    const src = state.sourceImage;
    const next = Math.max(1, Math.min(255, threshold));
    const collisions = src
      ? analyzeCutLineCollisions(
          src.rgba,
          src.width,
          src.height,
          state.verticalLines,
          state.horizontalLines,
          next,
        )
      : [];
    set({ boundaryAlphaThreshold: next, cutCollisions: collisions });
  },

  runSuggestCutLines: () => {
    const state = get();
    const src = state.sourceImage;
    if (!src || state.verticalLines.length < 2 || state.horizontalLines.length < 2) return;

    const analysis = suggestSmartCutLines(
      src.rgba,
      src.width,
      src.height,
      state.verticalLines,
      state.horizontalLines,
      { alphaThreshold: state.boundaryAlphaThreshold },
    );

    let msg: string;
    if (analysis.suggestions.length === 0) {
      msg = 'All cut lines are already clear of foreground pixels.';
    } else if (analysis.allSafe) {
      msg = `Found safe transparent gutters for all ${analysis.suggestions.length} colliding cut line(s). Previewing suggestions — click Apply to commit.`;
    } else {
      msg = `Found safe cuts for ${analysis.suggestions.length - analysis.unresolvableCount} line(s), but ${analysis.unresolvableCount} line(s) have unavoidable sprite overlap. Switch to Manual Slice or regenerate source sheet.`;
    }

    set({
      smartSuggestions: analysis.suggestions,
      suggestedVerticalLines: analysis.suggestedVerticalLines,
      suggestedHorizontalLines: analysis.suggestedHorizontalLines,
      smartCutStatusMessage: msg,
    });
  },

  applySuggestedCutLines: () => {
    const state = get();
    const src = state.sourceImage;
    if (!src || !state.suggestedVerticalLines || !state.suggestedHorizontalLines) return;
    const collisions = analyzeCutLineCollisions(
      src.rgba,
      src.width,
      src.height,
      state.suggestedVerticalLines,
      state.suggestedHorizontalLines,
      state.boundaryAlphaThreshold,
    );
    const hasRemainingErrors = collisions.some((c) => c.severity === 'ERROR');
    set({
      verticalLines: state.suggestedVerticalLines,
      horizontalLines: state.suggestedHorizontalLines,
      cutCollisions: collisions,
      smartSuggestions: [],
      suggestedVerticalLines: null,
      suggestedHorizontalLines: null,
      smartCutStatusMessage: hasRemainingErrors
        ? 'Applied partial suggestions. Remaining overlapping boundaries require Manual Slice or a cleaner source sheet.'
        : 'Applied suggested cut lines cleanly.',
      isStale: state.frames.length > 0,
    });
  },

  autoFixAllCutLines: () => {
    get().runSuggestCutLines();
    get().applySuggestedCutLines();
  },

  recomputeCollisions: () => {
    const state = get();
    const src = state.sourceImage;
    if (!src) return;
    const collisions = analyzeCutLineCollisions(
      src.rgba,
      src.width,
      src.height,
      state.verticalLines,
      state.horizontalLines,
      state.boundaryAlphaThreshold,
    );
    set({ cutCollisions: collisions });
  },

  getActiveCutRegions: () => {
    const state = get();
    const src = state.sourceImage;
    if (!src) return [];
    switch (state.sliceMode) {
      case 'GRID':
        return buildGridRegions(
          state.verticalLines,
          state.horizontalLines,
          state.gridConfig.spacingX,
          state.gridConfig.spacingY,
          src.width,
          src.height,
        );
      case 'FIXED_SIZE':
        return computeFixedSizeRegions(src.width, src.height, state.fixedSizeConfig).regions;
      case 'AUTO_DETECT':
        return state.detectedRegions;
      case 'MANUAL':
        return state.manualRegions;
    }
  },

  setProcessingJob: (job) => set({ processingJob: job }),

  setGeneratedFrames: (newFrames) => {
    const state = get();
    revokeFrameUrls(state.frames);

    const validIdSet = new Set(newFrames.map((f) => f.id));
    // Keep sequence references that still exist after regeneration
    const nextSequences = state.sequences.map((seq) => ({
      ...seq,
      items: seq.items.filter((it) => validIdSet.has(it.frameId)),
    }));

    const findings = state.sourceImage
      ? runQualityValidation({
          frames: newFrames,
          collisions: state.sliceMode === 'GRID' ? state.cutCollisions : [],
          imageWidth: state.sourceImage.width,
          imageHeight: state.sourceImage.height,
          transparentPadding: state.gridConfig.transparentPadding,
          gridValid: newFrames.length > 0,
        })
      : [];

    set({
      frames: newFrames,
      sequences: nextSequences,
      selectedFrameIds: newFrames.length > 0 ? [newFrames[0].id] : [],
      activeFrameId: newFrames[0]?.id ?? null,
      referenceFrameId: newFrames[0]?.id ?? null,
      rightPanelOpen: true,
      isStale: false,
      qualityFindings: findings,
      hasUnsavedChanges: true,
    });
  },

  setRightPanelOpen: (open) => set({ rightPanelOpen: open }),
  setActiveRightTab: (tab) =>
    set((s) => ({
      activeRightTab: tab,
      canvasMode: tab === 'VIEW' ? 'VIEW' : s.canvasMode,
    })),
  setCanvasMode: (canvasMode) => set({ canvasMode }),
  updateViewConfig: (patch) =>
    set((s) => {
      const next: ViewEnvironmentConfig = { ...s.viewConfig, ...patch };
      if (patch.zoom !== undefined) {
        next.zoom = Math.max(0.25, Math.min(4, patch.zoom));
      }
      if (patch.gravity !== undefined) {
        next.gravity = Math.max(100, Math.min(4000, patch.gravity));
      }
      if (patch.jumpVelocity !== undefined) {
        next.jumpVelocity = Math.max(50, Math.min(2000, patch.jumpVelocity));
      }
      return { viewConfig: next };
    }),
  addViewPlatform: (platform) =>
    set((s) => {
      const nextPlatform: ViewPlatformBlock = {
        ...platform,
        id: createUniqueId('plat'),
        y: Math.max(0, platform.y),
        width: Math.max(24, platform.width),
        height: Math.max(8, platform.height),
      };
      return {
        viewConfig: {
          ...s.viewConfig,
          platforms: [...s.viewConfig.platforms, nextPlatform],
        },
      };
    }),
  removeViewPlatform: (id) =>
    set((s) => ({
      viewConfig: {
        ...s.viewConfig,
        platforms: s.viewConfig.platforms.filter((p) => p.id !== id),
      },
    })),
  resetViewPlatforms: () =>
    set((s) => ({
      viewConfig: {
        ...s.viewConfig,
        platforms: DEFAULT_VIEW_PLATFORMS.map((p) => ({ ...p })),
      },
    })),
  updatePreviewSettings: (patch) =>
    set((s) => ({ previewSettings: { ...s.previewSettings, ...patch } })),

  selectFrame: (frameId, mode) => {
    const state = get();
    if (mode === 'SINGLE') {
      set({
        selectedFrameIds: [frameId],
        lastSelectedFrameId: frameId,
        activeFrameId: frameId,
      });
      return;
    }
    if (mode === 'TOGGLE') {
      const exists = state.selectedFrameIds.includes(frameId);
      const next = exists
        ? state.selectedFrameIds.filter((id) => id !== frameId)
        : [...state.selectedFrameIds, frameId];
      set({
        selectedFrameIds: next,
        lastSelectedFrameId: frameId,
        activeFrameId: frameId,
      });
      return;
    }
    // RANGE
    const anchorId = state.lastSelectedFrameId ?? state.activeFrameId ?? frameId;
    const idxA = state.frames.findIndex((f) => f.id === anchorId);
    const idxB = state.frames.findIndex((f) => f.id === frameId);
    if (idxA === -1 || idxB === -1) {
      set({ selectedFrameIds: [frameId], activeFrameId: frameId });
      return;
    }
    const start = Math.min(idxA, idxB);
    const end = Math.max(idxA, idxB);
    const rangeIds = state.frames.slice(start, end + 1).map((f) => f.id);
    set({
      selectedFrameIds: rangeIds,
      activeFrameId: frameId,
    });
  },

  selectAllFrames: () =>
    set((s) => ({ selectedFrameIds: s.frames.map((f) => f.id) })),

  clearFrameSelection: () => set({ selectedFrameIds: [] }),
  setActiveFrameId: (frameId) => set({ activeFrameId: frameId }),
  setReferenceFrameId: (frameId) => set({ referenceFrameId: frameId }),

  updateFrameTransform: (frameId, patch) => {
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      frames: state.frames.map((f) =>
        f.id === frameId ? { ...f, transform: { ...f.transform, ...patch } } : f,
      ),
      hasUnsavedChanges: true,
    });
  },

  applyTransformToSelected: (sourceTransform) => {
    const state = get();
    if (state.selectedFrameIds.length === 0) return;
    const hist = pushHistory(state);
    const sel = new Set(state.selectedFrameIds);
    set({
      ...hist,
      frames: state.frames.map((f) =>
        sel.has(f.id) ? { ...f, transform: { ...sourceTransform } } : f,
      ),
      hasUnsavedChanges: true,
    });
  },

  resetFrameTransform: (frameId) => {
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      frames: state.frames.map((f) =>
        f.id === frameId
          ? {
              ...f,
              transform: { offsetX: 0, offsetY: 0, scale: 1, anchorX: null, anchorY: null },
            }
          : f,
      ),
      hasUnsavedChanges: true,
    });
  },

  renameFrame: (frameId, displayName, exportFilename) => {
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      frames: state.frames.map((f) =>
        f.id === frameId ? { ...f, displayName, exportFilename } : f,
      ),
      hasUnsavedChanges: true,
    });
  },

  applyBatchRename: (updates) => {
    const state = get();
    const hist = pushHistory(state);
    const map = new Map(updates.map((u) => [u.frameId, u]));
    set({
      ...hist,
      frames: state.frames.map((f) => {
        const u = map.get(f.id);
        return u
          ? { ...f, displayName: u.newDisplayName, exportFilename: u.newExportFilename }
          : f;
      }),
      hasUnsavedChanges: true,
    });
  },

  assignFramesToGroup: (frameIds, groupId) => {
    const state = get();
    const hist = pushHistory(state);
    const setIds = new Set(frameIds);
    set({
      ...hist,
      frames: state.frames.map((f) => (setIds.has(f.id) ? { ...f, groupId } : f)),
      hasUnsavedChanges: true,
    });
  },

  createAnimationGroup: (name, color = '#10A37F') => {
    const state = get();
    const id = `grp_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36)}`;
    const hist = pushHistory(state);
    set({
      ...hist,
      animationGroups: [...state.animationGroups, { id, name, isPreset: false, color }],
      hasUnsavedChanges: true,
    });
  },

  renameAnimationGroup: (groupId, name) => {
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      animationGroups: state.animationGroups.map((g) =>
        g.id === groupId ? { ...g, name } : g,
      ),
    });
  },

  deleteAnimationGroup: (groupId) => {
    if (groupId === 'ungrouped') return;
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      animationGroups: state.animationGroups.filter((g) => g.id !== groupId),
      frames: state.frames.map((f) =>
        f.groupId === groupId ? { ...f, groupId: 'ungrouped' } : f,
      ),
    });
  },

  applyMasterAtlas9x9Preset: () => {
    const state = get();
    const hist = pushHistory(state);
    const res = applyMasterAtlasPreset(state.frames);
    set({
      ...hist,
      frames: res.frames,
      animationGroups: res.groups,
      hasUnsavedChanges: true,
    });
    return { warning: res.warning };
  },

  updateAlphaConfig: (patch) =>
    set((s) => ({ alphaConfig: { ...s.alphaConfig, ...patch }, hasUnsavedChanges: true })),
  updateBgRemovalConfig: (patch) =>
    set((s) => ({ bgRemovalConfig: { ...s.bgRemovalConfig, ...patch }, hasUnsavedChanges: true })),
  updateAlignmentConfig: (patch) =>
    set((s) => ({ alignmentConfig: { ...s.alignmentConfig, ...patch }, hasUnsavedChanges: true })),
  updateOutputConfig: (patch) =>
    set((s) => ({ outputConfig: { ...s.outputConfig, ...patch }, hasUnsavedChanges: true })),

  refreshThumbnailsAndQuality: () => {
    const state = get();
    const src = state.sourceImage;
    if (!src || state.frames.length === 0) return;
    const clippedIds = new Set<string>();

    const refFrame = state.frames.find((f) => f.id === state.referenceFrameId);
    const refAnchor = refFrame?.visibleBounds
      ? {
          x: refFrame.visibleBounds.x + refFrame.visibleBounds.width / 2,
          y: refFrame.visibleBounds.y + refFrame.visibleBounds.height,
        }
      : null;

    const updatedFrames = state.frames.map((f) => {
      const rendered = renderProcessedFrame(src.rgba, src.width, src.height, f.sourceRect, {
        mode: 'PROCESSED',
        alphaConfig: state.alphaConfig,
        bgRemovalConfig: state.bgRemovalConfig,
        alignmentConfig: state.alignmentConfig,
        outputConfig: state.outputConfig,
        transform: f.transform,
        referenceAnchor: refAnchor,
      });
      if (rendered.clipped) clippedIds.add(f.id);
      return f;
    });

    const findings = runQualityValidation({
      frames: updatedFrames,
      collisions: state.sliceMode === 'GRID' ? state.cutCollisions : [],
      imageWidth: src.width,
      imageHeight: src.height,
      transparentPadding: state.gridConfig.transparentPadding,
      gridValid: true,
      clippedFrameIds: clippedIds,
    });

    set({ qualityFindings: findings });
  },

  createSequence: (name, options) => {
    const state = get();
    const hist = pushHistory(state);
    const id = createUniqueId('seq');
    const nextSeq: AnimationSequence = {
      id,
      name: name.trim() || `Animation ${state.sequences.length + 1}`,
      fps: options?.fps ?? 12,
      playbackMode: 'FORWARD',
      loopMode: options?.loopMode ?? 'INFINITE',
      loopCount: 1,
      items: [],
      actionRole: options?.actionRole ?? 'CUSTOM',
      moveSpeedPxPerSec: options?.moveSpeedPxPerSec ?? 180,
      flipX: options?.flipX ?? false,
      scale: options?.scale ?? 1,
      offsetX: options?.offsetX ?? 0,
      offsetY: options?.offsetY ?? 0,
      easing: options?.easing ?? 'LINEAR',
      direction: options?.direction ?? 'DEFAULT',
    };
    set({
      ...hist,
      sequences: [...state.sequences, nextSeq],
      activeSequenceId: id,
      currentTimeMs: 0,
      hasUnsavedChanges: true,
    });
  },

  renameSequence: (seqId, name) => {
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      sequences: state.sequences.map((s) => (s.id === seqId ? { ...s, name } : s)),
    });
  },

  duplicateSequence: (seqId) => {
    const state = get();
    const target = state.sequences.find((s) => s.id === seqId);
    if (!target) return;
    const hist = pushHistory(state);
    const id = `seq_${Date.now().toString(36)}`;
    const copy: AnimationSequence = {
      ...target,
      id,
      name: `${target.name} Copy`,
      items: target.items.map((it, idx) => ({
        ...it,
        id: `tl_${Date.now().toString(36)}_${idx}`,
      })),
    };
    set({
      ...hist,
      sequences: [...state.sequences, copy],
      activeSequenceId: id,
      hasUnsavedChanges: true,
    });
  },

  deleteSequence: (seqId) => {
    const state = get();
    if (state.sequences.length <= 1) return;
    const hist = pushHistory(state);
    const remaining = state.sequences.filter((s) => s.id !== seqId);
    set({
      ...hist,
      sequences: remaining,
      activeSequenceId:
        state.activeSequenceId === seqId ? remaining[0].id : state.activeSequenceId,
    });
  },

  setActiveSequenceId: (seqId) => set({ activeSequenceId: seqId, currentTimeMs: 0 }),

  updateSequence: (seqId, patch) =>
    set((s) => ({
      sequences: s.sequences.map((seq) => (seq.id === seqId ? { ...seq, ...patch } : seq)),
      hasUnsavedChanges: true,
    })),

  addFramesToSequence: (seqId, frameIds) => {
    if (frameIds.length === 0) return;
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      sequences: state.sequences.map((seq) => {
        if (seq.id !== seqId) return seq;
        const defaultDur = Math.round(1000 / Math.max(1, seq.fps));
        const newItems = frameIds.map((frameId) => ({
          id: createUniqueId('tl'),
          frameId,
          durationMs: defaultDur,
        }));
        return { ...seq, items: [...seq.items, ...newItems] };
      }),
      hasUnsavedChanges: true,
    });
  },

  insertFrameToSequenceAt: (seqId, frameId, insertIndex) => {
    const state = get();
    const exists = state.sequences.some((s) => s.id === seqId);
    if (!exists) return;
    const hist = pushHistory(state);
    set({
      ...hist,
      sequences: state.sequences.map((seq) => {
        if (seq.id !== seqId) return seq;
        const defaultDur = Math.round(1000 / Math.max(1, seq.fps));
        const newItem = {
          id: createUniqueId('tl'),
          frameId,
          durationMs: defaultDur,
        };
        const nextItems = [...seq.items];
        if (insertIndex === undefined || Number.isNaN(insertIndex)) {
          nextItems.push(newItem);
        } else {
          const clampedIdx = Math.max(0, Math.min(nextItems.length, Math.floor(insertIndex)));
          nextItems.splice(clampedIdx, 0, newItem);
        }
        return { ...seq, items: nextItems };
      }),
      hasUnsavedChanges: true,
    });
  },

  addGroupToSequence: (seqId, groupId) => {
    const state = get();
    const frameIds = state.frames.filter((f) => f.groupId === groupId).map((f) => f.id);
    get().addFramesToSequence(seqId, frameIds);
  },

  updateTimelineItemDuration: (seqId, itemId, durationMs) => {
    set((s) => ({
      sequences: s.sequences.map((seq) =>
        seq.id === seqId
          ? {
              ...seq,
              items: seq.items.map((it) =>
                it.id === itemId ? { ...it, durationMs: Math.max(10, Math.round(durationMs)) } : it,
              ),
            }
          : seq,
      ),
      hasUnsavedChanges: true,
    }));
  },

  duplicateTimelineItem: (seqId, itemId) => {
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      sequences: state.sequences.map((seq) => {
        if (seq.id !== seqId) return seq;
        const idx = seq.items.findIndex((it) => it.id === itemId);
        if (idx === -1) return seq;
        const orig = seq.items[idx];
        const copy = {
          ...orig,
          id: `tl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        };
        const nextItems = [...seq.items];
        nextItems.splice(idx + 1, 0, copy);
        return { ...seq, items: nextItems };
      }),
      hasUnsavedChanges: true,
    });
  },

  removeTimelineItem: (seqId, itemId) => {
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      sequences: state.sequences.map((seq) =>
        seq.id === seqId
          ? { ...seq, items: seq.items.filter((it) => it.id !== itemId) }
          : seq,
      ),
      hasUnsavedChanges: true,
    });
  },

  moveTimelineItem: (seqId, itemId, direction) => {
    const state = get();
    const seq = state.sequences.find((s) => s.id === seqId);
    if (!seq) return;
    const idx = seq.items.findIndex((it) => it.id === itemId);
    const targetIdx = idx + direction;
    if (idx === -1 || targetIdx < 0 || targetIdx >= seq.items.length) return;
    get().reorderTimelineItems(seqId, idx, targetIdx);
  },

  reorderTimelineItems: (seqId, fromIndex, toIndex) => {
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      sequences: state.sequences.map((seq) => {
        if (seq.id !== seqId) return seq;
        const items = [...seq.items];
        const [moved] = items.splice(fromIndex, 1);
        if (!moved) return seq;
        items.splice(toIndex, 0, moved);
        return { ...seq, items };
      }),
      hasUnsavedChanges: true,
    });
  },

  reverseSequenceItems: (seqId) => {
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      sequences: state.sequences.map((seq) =>
        seq.id === seqId ? { ...seq, items: [...seq.items].reverse() } : seq,
      ),
    });
  },

  clearSequenceItems: (seqId) => {
    const state = get();
    const hist = pushHistory(state);
    set({
      ...hist,
      sequences: state.sequences.map((seq) =>
        seq.id === seqId ? { ...seq, items: [] } : seq,
      ),
    });
  },

  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setPlaybackSpeed: (speed) => set({ playbackSpeed: Math.max(0.1, Math.min(4, speed)) }),
  setCurrentTimeMs: (ms) => set({ currentTimeMs: Math.max(0, ms) }),
  setMotionTestEnabled: (enabled) => set({ motionTestEnabled: enabled }),
  setMotionTestState: (motionTestState) => set({ motionTestState }),

  updateAtlasConfig: (patch) => set((s) => ({ atlasConfig: { ...s.atlasConfig, ...patch } })),
  updateExportConfig: (patch) => set((s) => ({ exportConfig: { ...s.exportConfig, ...patch } })),
  markExported: () => set({ hasUnsavedChanges: false }),

  undo: () => {
    const state = get();
    if (state.undoStack.length === 0) return;
    const prev = state.undoStack[state.undoStack.length - 1];
    const currentSnapshot: HistorySnapshot = {
      frames: state.frames.map((f) => ({ ...f, transform: { ...f.transform } })),
      sequences: state.sequences.map((s) => ({
        ...s,
        items: s.items.map((it) => ({ ...it })),
      })),
      animationGroups: state.animationGroups.map((g) => ({ ...g })),
    };
    set({
      frames: prev.frames,
      sequences: prev.sequences,
      animationGroups: prev.animationGroups,
      undoStack: state.undoStack.slice(0, -1),
      redoStack: [...state.redoStack.slice(-24), currentSnapshot],
    });
  },

  redo: () => {
    const state = get();
    if (state.redoStack.length === 0) return;
    const next = state.redoStack[state.redoStack.length - 1];
    const currentSnapshot: HistorySnapshot = {
      frames: state.frames.map((f) => ({ ...f, transform: { ...f.transform } })),
      sequences: state.sequences.map((s) => ({
        ...s,
        items: s.items.map((it) => ({ ...it })),
      })),
      animationGroups: state.animationGroups.map((g) => ({ ...g })),
    };
    set({
      frames: next.frames,
      sequences: next.sequences,
      animationGroups: next.animationGroups,
      undoStack: [...state.undoStack.slice(-24), currentSnapshot],
      redoStack: state.redoStack.slice(0, -1),
    });
  },

  resetWorkspace: () => {
    const state = get();
    releaseSourceResources(state.sourceImage);
    revokeFrameUrls(state.frames);
    set(createInitialState());
  },
}));
