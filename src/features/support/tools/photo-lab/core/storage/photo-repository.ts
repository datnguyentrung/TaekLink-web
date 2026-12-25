import {
  DEFAULT_PHOTO_ALBUMS,
  type AnalysisPreset,
  type PhotoAlbum,
  type PhotoAnalysisRecord,
  type PhotoMetadata,
  type ReferencePoseRecord,
} from '../../types';

const DB_NAME = 'taeklink_photo_lab_v1';
const DB_VERSION = 2;
const SESSION_KEY = 'taeklink.photo-lab.session-id.v1';

interface StoredBlobRecord {
  photoId: string;
  originalBlob: Blob;
  thumbnailBlob: Blob;
}

export function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return 'ssr-session';
  const generatedId = `pl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const existing = window.localStorage.getItem(SESSION_KEY);
    if (existing) return existing;
  } catch {
    return generatedId;
  }

  let id = generatedId;
  try {
    id = window.sessionStorage.getItem(SESSION_KEY) || generatedId;
  } catch {
    // A blocked legacy store must not prevent saving a fresh identifier.
  }
  try {
    window.localStorage.setItem(SESSION_KEY, id);
  } catch {
    // Photos can still be saved to IndexedDB when localStorage is unavailable.
  }
  return id;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('photos')) {
        const s = db.createObjectStore('photos', { keyPath: 'id' });
        s.createIndex('sessionId', 'sessionId', { unique: false });
        s.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('photoBlobs')) {
        db.createObjectStore('photoBlobs', { keyPath: 'photoId' });
      }
      if (!db.objectStoreNames.contains('photoAnalysis')) {
        db.createObjectStore('photoAnalysis', { keyPath: 'photoId' });
      }
      if (!db.objectStoreNames.contains('albums')) {
        db.createObjectStore('albums', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('deletedDefaultAlbums')) {
        db.createObjectStore('deletedDefaultAlbums', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('presets')) {
        db.createObjectStore('presets', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('referencePoses')) {
        db.createObjectStore('referencePoses', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Không mở được IndexedDB'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Lỗi giao dịch IndexedDB'));
    tx.onabort = () => reject(tx.error ?? new Error('Giao dịch IndexedDB bị hủy'));
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Lỗi đọc IndexedDB'));
  });
}

/** Generate a lightweight thumbnail Blob (~320px wide) without mutating the original Blob. */
export async function createThumbnailBlob(originalBlob: Blob, maxEdge = 320): Promise<Blob> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
    return originalBlob;
  }
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(originalBlob);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return originalBlob;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.78),
    );
    return blob ?? originalBlob;
  } catch {
    return originalBlob;
  } finally {
    bitmap?.close();
  }
}

export const photoRepository = {
  async savePhoto(
    metadata: PhotoMetadata,
    originalBlob: Blob,
    analysis: PhotoAnalysisRecord,
  ): Promise<{ thumbnailBlob: Blob; albumId: string | null }> {
    const thumbnailBlob = await createThumbnailBlob(originalBlob);
    const db = await openDb();
    try {
      const tx = db.transaction(['photos', 'photoBlobs', 'photoAnalysis', 'albums'], 'readwrite');
      const albumId = metadata.albumId && await reqPromise(tx.objectStore('albums').getKey(metadata.albumId))
        ? metadata.albumId : null;
      tx.objectStore('photos').put({ ...metadata, albumId });
      tx.objectStore('photoBlobs').put({
        photoId: metadata.id,
        originalBlob,
        thumbnailBlob,
      } satisfies StoredBlobRecord);
      tx.objectStore('photoAnalysis').put(analysis);
      await txDone(tx);
      return { thumbnailBlob, albumId };
    } finally {
      db.close();
    }
  },

  async listPhotos(): Promise<{ meta: PhotoMetadata; thumbnailBlob: Blob | null }[]> {
    const db = await openDb();
    try {
      const tx = db.transaction(['photos', 'photoBlobs'], 'readonly');
      const metas = (await reqPromise(tx.objectStore('photos').getAll())) as PhotoMetadata[];
      const blobs = (await reqPromise(tx.objectStore('photoBlobs').getAll())) as StoredBlobRecord[];
      const blobMap = new Map(blobs.map((b) => [b.photoId, b.thumbnailBlob]));
      metas.sort((a, b) => b.createdAt - a.createdAt);
      return metas.map((meta) => ({
        meta,
        thumbnailBlob: blobMap.get(meta.id) ?? null,
      }));
    } finally {
      db.close();
    }
  },

  async getOriginalBlob(photoId: string): Promise<Blob | null> {
    const db = await openDb();
    try {
      const tx = db.transaction('photoBlobs', 'readonly');
      const rec = (await reqPromise(tx.objectStore('photoBlobs').get(photoId))) as StoredBlobRecord | undefined;
      return rec?.originalBlob ?? null;
    } finally {
      db.close();
    }
  },

  async getAnalysis(photoId: string): Promise<PhotoAnalysisRecord | null> {
    const db = await openDb();
    try {
      const tx = db.transaction('photoAnalysis', 'readonly');
      const rec = (await reqPromise(tx.objectStore('photoAnalysis').get(photoId))) as PhotoAnalysisRecord | undefined;
      return rec ?? null;
    } finally {
      db.close();
    }
  },

  async updateMetadata(metadata: PhotoMetadata): Promise<void> {
    const db = await openDb();
    try {
      const tx = db.transaction('photos', 'readwrite');
      tx.objectStore('photos').put(metadata);
      await txDone(tx);
    } finally {
      db.close();
    }
  },

  async movePhotosToAlbum(photoIds: readonly string[], albumId: string | null): Promise<string[]> {
    if (!photoIds.length) return [];
    const db = await openDb();
    try {
      const tx = db.transaction(['photos', 'albums'], 'readwrite');
      const committed = txDone(tx);
      const move = async () => {
        if (albumId !== null && !(await reqPromise(tx.objectStore('albums').get(albumId)))) {
          throw new Error('Album đã chọn không còn tồn tại.');
        }
        const photos = tx.objectStore('photos');
        const selected = await Promise.all([...new Set(photoIds)].map(id => reqPromise<PhotoMetadata | undefined>(photos.get(id))));
        const moved: string[] = [];
        for (const photo of selected) {
          if (!photo || photo.softDeletedAt || photo.albumId === albumId) continue;
          photos.put({ ...photo, albumId });
          moved.push(photo.id);
        }
        return moved;
      };
      const [moved] = await Promise.all([move(), committed]);
      return moved;
    } finally {
      db.close();
    }
  },

  async updateAnalysis(analysis: PhotoAnalysisRecord): Promise<void> {
    const db = await openDb();
    try {
      const tx = db.transaction('photoAnalysis', 'readwrite');
      tx.objectStore('photoAnalysis').put(analysis);
      await txDone(tx);
    } finally {
      db.close();
    }
  },

  async saveDetectedPose(
    photoId: string,
    pose: Pick<PhotoAnalysisRecord, 'landmarks' | 'worldLandmarks' | 'aspect'>,
  ): Promise<PhotoAnalysisRecord | null> {
    const db = await openDb();
    try {
      const tx = db.transaction(['photos', 'photoAnalysis'], 'readwrite');
      const photos = tx.objectStore('photos');
      const records = tx.objectStore('photoAnalysis');
      const [photo, current] = await Promise.all([
        reqPromise<PhotoMetadata | undefined>(photos.get(photoId)),
        reqPromise<PhotoAnalysisRecord | undefined>(records.get(photoId)),
      ]);
      if (!photo || photo.softDeletedAt) return null;
      const next: PhotoAnalysisRecord = {
        photoId, handLandmarks: null, targets: [], customAngles: [], customDistances: [], annotations: [],
        ...current, ...pose,
      };
      records.put(next);
      photos.put({ ...photo, analysisStatus: 'analyzed', hasWorldLandmarks: !!pose.worldLandmarks?.length });
      await txDone(tx);
      return next;
    } finally {
      db.close();
    }
  },
  async deletePhotosPermanently(photoIds: readonly string[]): Promise<void> {
    if (photoIds.length === 0) return;
    const db = await openDb();
    try {
      const tx = db.transaction(['photos', 'photoBlobs', 'photoAnalysis'], 'readwrite');
      for (const id of photoIds) {
        tx.objectStore('photos').delete(id);
        tx.objectStore('photoBlobs').delete(id);
        tx.objectStore('photoAnalysis').delete(id);
      }
      await txDone(tx);
    } finally {
      db.close();
    }
  },

  async listAlbums(): Promise<PhotoAlbum[]> {
    const db = await openDb();
    try {
      const tx = db.transaction('albums', 'readonly');
      const albums = (await reqPromise(tx.objectStore('albums').getAll())) as PhotoAlbum[];
      return albums.sort((a, b) => a.createdAt - b.createdAt);
    } finally {
      db.close();
    }
  },

  async saveAlbum(album: PhotoAlbum): Promise<void> {
    const db = await openDb();
    try {
      const tx = db.transaction('albums', 'readwrite');
      tx.objectStore('albums').put(album);
      await txDone(tx);
    } finally {
      db.close();
    }
  },

  async ensureDefaultAlbums(): Promise<PhotoAlbum[]> {
    const db = await openDb();
    try {
      const tx = db.transaction(['albums', 'deletedDefaultAlbums'], 'readwrite');
      const store = tx.objectStore('albums');
      const [existing, deletedKeys] = await Promise.all([
        reqPromise<PhotoAlbum[]>(store.getAll()),
        reqPromise(tx.objectStore('deletedDefaultAlbums').getAllKeys()),
      ]);
      const existingIds = new Set(existing.map((a) => a.id));
      const deletedIds = new Set(deletedKeys);
      const baseTime = 1700000000000;
      const merged = [...existing];
      DEFAULT_PHOTO_ALBUMS.forEach((def, idx) => {
        if (!existingIds.has(def.id) && !deletedIds.has(def.id)) {
          const item: PhotoAlbum = {
            ...def,
            createdAt: baseTime + idx,
          };
          store.put(item);
          merged.push(item);
        }
      });
      await txDone(tx);
      return merged.sort((a, b) => a.createdAt - b.createdAt);
    } finally {
      db.close();
    }
  },

  async deleteAlbum(albumId: string): Promise<void> {
    const db = await openDb();
    try {
      const tx = db.transaction(['albums', 'photos', 'deletedDefaultAlbums'], 'readwrite');
      const photos = tx.objectStore('photos');
      const existing = await reqPromise<PhotoMetadata[]>(photos.getAll());
      for (const photo of existing) {
        if (photo.albumId === albumId) photos.put({ ...photo, albumId: null });
      }
      tx.objectStore('albums').delete(albumId);
      if (DEFAULT_PHOTO_ALBUMS.some(album => album.id === albumId)) {
        tx.objectStore('deletedDefaultAlbums').put({ id: albumId });
      }
      await txDone(tx);
    } finally {
      db.close();
    }
  },

  async listCustomPresets(): Promise<AnalysisPreset[]> {
    const db = await openDb();
    try {
      const tx = db.transaction('presets', 'readonly');
      return (await reqPromise(tx.objectStore('presets').getAll())) as AnalysisPreset[];
    } finally {
      db.close();
    }
  },

  async saveCustomPreset(preset: AnalysisPreset): Promise<void> {
    const db = await openDb();
    try {
      const tx = db.transaction('presets', 'readwrite');
      tx.objectStore('presets').put(preset);
      await txDone(tx);
    } finally {
      db.close();
    }
  },

  async deleteCustomPreset(presetId: string): Promise<void> {
    const db = await openDb();
    try {
      const tx = db.transaction('presets', 'readwrite');
      tx.objectStore('presets').delete(presetId);
      await txDone(tx);
    } finally {
      db.close();
    }
  },

  async listReferencePoses(): Promise<ReferencePoseRecord[]> {
    const db = await openDb();
    try {
      const tx = db.transaction('referencePoses', 'readonly');
      return (await reqPromise(tx.objectStore('referencePoses').getAll())) as ReferencePoseRecord[];
    } finally {
      db.close();
    }
  },

  async saveReferencePose(ref: ReferencePoseRecord): Promise<void> {
    const db = await openDb();
    try {
      const tx = db.transaction('referencePoses', 'readwrite');
      tx.objectStore('referencePoses').put(ref);
      await txDone(tx);
    } finally {
      db.close();
    }
  },

  async deleteReferencePose(id: string): Promise<void> {
    const db = await openDb();
    try {
      const tx = db.transaction('referencePoses', 'readwrite');
      tx.objectStore('referencePoses').delete(id);
      await txDone(tx);
    } finally {
      db.close();
    }
  },
};
