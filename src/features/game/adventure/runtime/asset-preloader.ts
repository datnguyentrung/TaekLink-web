import { gameAssetRegistry } from '../../assets/asset-registry';
import { gameAudio } from '../../audio/GameAudioDirector';
import { BOSS_FLOOR_URLS, BOSS_SCENERY_URLS, BOSS_PROP_URLS, BOSS_SPRITE_URLS, RESERVE_PILLAR_URL, SEAL_ORB_URL } from '../boss/BossRenderer';
import { loadCachedImage } from './lifecycle';

export interface PreloadProgress {
  percent: number;
  loaded: number;
  total: number;
  currentLabel: string;
}

export interface PreloadOptions {
  activeSkinId?: string;
  onProgress?: (progress: PreloadProgress) => void;
  concurrency?: number;
}

const EXCLUDED_EXTENSIONS = ['.mp4', '.task', '.wasm'];

function isExcludedAsset(url: string): boolean {
  const lower = url.toLowerCase().split('?')[0];
  return EXCLUDED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

const CHAPTER_BG_URLS = [
  '/backgrounds/ch01/BG_CH01_FAR.png',
  '/backgrounds/ch01/BG_CH01_MID.png',
  '/backgrounds/ch01/BG_CH01_GROUND.png',
  '/backgrounds/ch02/BG_CH02_STONE_FOREST.png',
  '/backgrounds/ch03/BG_CH03_FLAME_TOWER.png',
];

const TECHNIQUE_ICON_URLS = [
  '/game/adventure/icons/tech-punch.png',
  '/game/adventure/icons/tech-kick.png',
  '/game/adventure/icons/tech-block.png',
  '/game/adventure/icons/tech-special.png',
];

const CRITICAL_AUDIO_OGG_URLS = [
  '/game/audio/sfx/hit_light.ogg',
  '/game/audio/sfx/hit_heavy.ogg',
  '/game/audio/sfx/block.ogg',
  '/game/audio/sfx/jump.ogg',
  '/game/audio/sfx/seal_collect.ogg',
];

function getSkinAssetUrls(skinId: string): string[] {
  const safeId = skinId || 'default';
  return [
    `/game/adventure/skins/${safeId}/sprite.png`,
    `/game/adventure/skins/${safeId}/climb-sheet.png`,
    `/game/adventure/skins/${safeId}/attack-sheet.png`,
  ];
}

async function preloadAudioOgg(url: string): Promise<void> {
  if (typeof fetch === 'undefined') return;
  try {
    await fetch(url, { cache: 'force-cache' });
  } catch {
    // Graceful fallback if audio file is unavailable
  }
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index];
      index += 1;
      await worker(current);
    }
  });
  await Promise.all(runners);
}

/**
 * Preloads critical  boot assets (current skin, chapter backgrounds, boss sprites,
 * technique icons, and .ogg audio) with concurrency batching and 0..100% progress.
 * Explicitly excludes .mp4 (12MB) and MediaPipe .task/.wasm (33.6MB) from blocking boot.
 */
export async function preloadCriticalAssets(options: PreloadOptions = {}): Promise<void> {
  const { activeSkinId = 'default', onProgress, concurrency = 4 } = options;

  const imageUrls = Array.from(
    new Set([
      ...getSkinAssetUrls(activeSkinId),
      ...CHAPTER_BG_URLS,
      ...Object.values(BOSS_SPRITE_URLS),
      ...Object.values(BOSS_FLOOR_URLS),
      ...Object.values(BOSS_SCENERY_URLS),
      ...Object.values(BOSS_PROP_URLS),
      RESERVE_PILLAR_URL,
      SEAL_ORB_URL,
      ...TECHNIQUE_ICON_URLS,
    ]),
  ).filter((url) => !isExcludedAsset(url));

  const audioUrls = CRITICAL_AUDIO_OGG_URLS.filter((url) => !isExcludedAsset(url));

  interface TaskItem {
    label: string;
    run: () => Promise<void>;
  }

  const tasks: TaskItem[] = [
    {
      label: 'Đang khởi tạo âm thanh...',
      run: () => gameAudio.init(),
    },
    {
      label: 'Đang tải danh mục tài nguyên...',
      run: () => gameAssetRegistry.init(),
    },
    ...imageUrls.map((url) => ({
      label: 'Đang tải hình ảnh & nhân vật...',
      run: async () => {
        await loadCachedImage(url);
      },
    })),
    ...audioUrls.map((url) => ({
      label: 'Đang tải hiệu ứng âm thanh...',
      run: () => preloadAudioOgg(url),
    })),
  ];

  const total = tasks.length;
  let loaded = 0;

  onProgress?.({
    percent: 0,
    loaded: 0,
    total,
    currentLabel: 'Đang chuẩn bị dữ liệu...',
  });

  await runWithConcurrency(tasks, concurrency, async (task) => {
    try {
      await task.run();
    } catch {
      // Never block boot on individual asset failure
    } finally {
      loaded += 1;
      const percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 100;
      onProgress?.({
        percent,
        loaded,
        total,
        currentLabel: task.label,
      });
    }
  });

  onProgress?.({
    percent: 100,
    loaded: total,
    total,
    currentLabel: 'Hoàn tất!',
  });
}
