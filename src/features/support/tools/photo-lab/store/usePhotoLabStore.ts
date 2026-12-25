import { create } from 'zustand';
import type {
  AnalysisPreset,
  BodySide,
  CameraSettings,
  CaptureModeId,
  GestureConfig,
  LoadedPhotoSummary,
  MotionSequence,
  OverlayLayers,
  PhotoAlbum,
  PhotoLabTab,
  ReferencePoseRecord,
  TargetConfig,
  TechniqueGroupId,
} from '../types';
import { DEFAULT_GESTURE_CONFIG } from '../core/gesture/gesture-state-machine';
import { BUILT_IN_PRESETS } from '../core/presets/preset-schema';
import { getOrCreateSessionId } from '../core/storage/photo-repository';

export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  aspectRatio: 'auto',
  mirror: true,
  zoom: 1,
  countdownSec: 3,
  burstCount: 3,
  burstIntervalMs: 500,
  poseHoldSec: 2,
  guideAudio: true,
  shutterAudio: true,
  flash: true,
  showSkeleton: true,
  showLandmarkIds: false,
  showGrid: true,
  showCenterline: true,
  showSafeZone: true,
  showTargets: true,
};

export const DEFAULT_TARGET_CONFIG: TargetConfig = {
  sideMode: 'both',
  heightPreset: 'eye',
  followBodyHeight: true,
  customY: 0.34,
  horizontalOffset: 0.32,
  radius: 0.085,
  sensitivity: 'medium',
};

export const DEFAULT_OVERLAY_LAYERS: OverlayLayers = {
  originalImage: true,
  skeleton: true,
  landmarkPoints: true,
  landmarkIds: false,
  landmarkNames: false,
  jointAngles: true,
  worldAngles: false,
  bodyCenterline: true,
  shoulderLine: true,
  hipLine: true,
  groundLine: false,
  balanceReference: false,
  targetOverlay: true,
  annotations: true,
};

export interface PhotoFilters {
  category: 'all' | 'favorite' | TechniqueGroupId;
  side: 'all' | BodySide;
  albumId: string | 'all';
  sort: 'newest' | 'oldest' | 'group';
}

interface PhotoLabState {
  sessionId: string;
  activeTab: PhotoLabTab;
  captureMode: CaptureModeId;
  techniqueGroup: TechniqueGroupId;
  cameraSettings: CameraSettings;
  targetConfig: TargetConfig;
  gestureConfig: GestureConfig;
  overlayLayers: OverlayLayers;
  photos: LoadedPhotoSummary[];
  deletedUndoIds: string[];
  selectedPhotoIds: string[];
  activePhotoId: string | null;
  comparePhotoAId: string | null;
  comparePhotoBId: string | null;
  albums: PhotoAlbum[];
  activeAlbumId: string | null;
  customPresets: AnalysisPreset[];
  activePresetId: string;
  referencePoses: ReferencePoseRecord[];
  latestSequence: MotionSequence | null;
  filters: PhotoFilters;
  galleryOpenMobile: boolean;
  settingsOpen: boolean;

  setActiveTab: (tab: PhotoLabTab) => void;
  setCaptureMode: (mode: CaptureModeId) => void;
  setTechniqueGroup: (group: TechniqueGroupId) => void;
  updateCameraSettings: (patch: Partial<CameraSettings>) => void;
  updateTargetConfig: (patch: Partial<TargetConfig>) => void;
  updateGestureConfig: (patch: Partial<GestureConfig>) => void;
  updateOverlayLayers: (patch: Partial<OverlayLayers>) => void;
  setPhotos: (photos: LoadedPhotoSummary[]) => void;
  prependPhoto: (photo: LoadedPhotoSummary) => void;
  updatePhotoSummary: (id: string, patch: Partial<LoadedPhotoSummary>) => void;
  setDeletedUndoIds: (ids: string[]) => void;
  toggleSelectPhoto: (id: string) => void;
  selectAllVisible: (ids: string[]) => void;
  clearSelection: () => void;
  setActivePhotoId: (id: string | null) => void;
  setComparePhotoAId: (id: string | null) => void;
  setComparePhotoBId: (id: string | null) => void;
  setAlbums: (albums: PhotoAlbum[]) => void;
  setActiveAlbumId: (albumId: string | null) => void;
  addAlbum: (album: PhotoAlbum) => void;
  setCustomPresets: (presets: AnalysisPreset[]) => void;
  upsertCustomPreset: (preset: AnalysisPreset) => void;
  removeCustomPreset: (presetId: string) => void;
  applyPreset: (presetId: string) => void;
  setReferencePoses: (refs: ReferencePoseRecord[]) => void;
  setLatestSequence: (seq: MotionSequence | null) => void;
  updateFilters: (patch: Partial<PhotoFilters>) => void;
  setGalleryOpenMobile: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
}

export const usePhotoLabStore = create<PhotoLabState>((set, get) => ({
  sessionId: getOrCreateSessionId(),
  activeTab: 'capture',
  captureMode: 'gesture',
  techniqueGroup: 'kick',
  cameraSettings: DEFAULT_CAMERA_SETTINGS,
  targetConfig: DEFAULT_TARGET_CONFIG,
  gestureConfig: DEFAULT_GESTURE_CONFIG,
  overlayLayers: DEFAULT_OVERLAY_LAYERS,
  photos: [],
  deletedUndoIds: [],
  selectedPhotoIds: [],
  activePhotoId: null,
  comparePhotoAId: null,
  comparePhotoBId: null,
  albums: [],
  activeAlbumId: null,
  customPresets: [],
  activePresetId: BUILT_IN_PRESETS[1].id,
  referencePoses: [],
  latestSequence: null,
  filters: {
    category: 'all',
    side: 'all',
    albumId: 'all',
    sort: 'newest',
  },
  galleryOpenMobile: false,
  settingsOpen: false,

  setActiveTab: (activeTab) => set({ activeTab }),
  setCaptureMode: (captureMode) => set({ captureMode }),
  setTechniqueGroup: (techniqueGroup) => set({ techniqueGroup }),
  updateCameraSettings: (patch) =>
    set((s) => ({ cameraSettings: { ...s.cameraSettings, ...patch } })),
  updateTargetConfig: (patch) =>
    set((s) => ({ targetConfig: { ...s.targetConfig, ...patch } })),
  updateGestureConfig: (patch) =>
    set((s) => ({ gestureConfig: { ...s.gestureConfig, ...patch } })),
  updateOverlayLayers: (patch) =>
    set((s) => ({ overlayLayers: { ...s.overlayLayers, ...patch } })),
  setPhotos: (photos) => set({ photos }),
  prependPhoto: (photo) =>
    set((s) => ({
      photos: [photo, ...s.photos],
      activePhotoId: s.activePhotoId ?? photo.id,
      comparePhotoAId: s.comparePhotoAId ?? photo.id,
      comparePhotoBId: s.comparePhotoAId && !s.comparePhotoBId ? photo.id : s.comparePhotoBId,
    })),
  updatePhotoSummary: (id, patch) =>
    set((s) => ({
      photos: s.photos.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    })),
  setDeletedUndoIds: (deletedUndoIds) => set({ deletedUndoIds }),
  toggleSelectPhoto: (id) =>
    set((s) => ({
      selectedPhotoIds: s.selectedPhotoIds.includes(id)
        ? s.selectedPhotoIds.filter((x) => x !== id)
        : [...s.selectedPhotoIds, id],
    })),
  selectAllVisible: (ids) => set({ selectedPhotoIds: ids }),
  clearSelection: () => set({ selectedPhotoIds: [] }),
  setActivePhotoId: (activePhotoId) => set({ activePhotoId }),
  setComparePhotoAId: (comparePhotoAId) => set({ comparePhotoAId }),
  setComparePhotoBId: (comparePhotoBId) => set({ comparePhotoBId }),
  setAlbums: (albums) => set({ albums }),
  setActiveAlbumId: (activeAlbumId) => set({ activeAlbumId }),
  addAlbum: (album) => set((s) => ({ albums: [...s.albums, album] })),
  setCustomPresets: (customPresets) => set({ customPresets }),
  upsertCustomPreset: (preset) =>
    set((s) => {
      const exists = s.customPresets.some((p) => p.id === preset.id);
      return {
        customPresets: exists
          ? s.customPresets.map((p) => (p.id === preset.id ? preset : p))
          : [...s.customPresets, preset],
      };
    }),
  removeCustomPreset: (presetId) =>
    set((s) => ({
      customPresets: s.customPresets.filter((p) => p.id !== presetId),
    })),
  applyPreset: (presetId) => {
    const all = [...BUILT_IN_PRESETS, ...get().customPresets];
    const found = all.find((p) => p.id === presetId);
    if (!found) return;
    set({
      activePresetId: found.id,
      techniqueGroup: found.techniqueGroup,
      targetConfig: { ...found.targetConfig },
    });
  },
  setReferencePoses: (referencePoses) => set({ referencePoses }),
  setLatestSequence: (latestSequence) => set({ latestSequence }),
  updateFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  setGalleryOpenMobile: (galleryOpenMobile) => set({ galleryOpenMobile }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
}));
