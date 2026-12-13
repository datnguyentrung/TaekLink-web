import { Assets, Spritesheet, Texture } from 'pixi.js';

export interface ActorManifest {
  visualId: string;
  gameplayOwnerId: string;
  family: string;
  atlasIds: string[];
  defaultClipId: string;
  rootAnchorPx: { x: number; y: number };
  facing: 'LEFT' | 'RIGHT';
  fallbackTokenId: string;
  portraitUri: string;
}

export interface ClipManifest {
  visualId: string;
  clipId: string;
  frameIds: string[];
  durationsMs: number[];
  loopMode: 'LOOP' | 'ONCE' | 'HOLD';
  markers: Array<{ name: string; timeMs: number }>;
  rootMode: 'IN_PLACE' | 'ROOT_MOTION';
  fallbackClipId: string | null;
  scope: string;
}

export interface AtlasManifest {
  atlasId: string;
  imageUri: string;
  sheetUri: string;
  width: number;
  height: number;
}

export class AssetRegistryLoader {
  private actors = new Map<string, ActorManifest>();
  private clips = new Map<string, ClipManifest>();
  private atlases = new Map<string, AtlasManifest>();
  private loadedSheets = new Map<string, { sheet: Spritesheet; refCount: number }>();
  private loadedTextures = new Map<string, { texture: Texture; refCount: number }>();
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    try {
      const [actorsJson, clipsJson, atlasesJson] = await Promise.all([
        fetch('/game/manifests/actors.json').then((r) => r.json()) as Promise<ActorManifest[]>,
        fetch('/game/manifests/clips.json').then((r) => r.json()) as Promise<ClipManifest[]>,
        fetch('/game/manifests/atlases.json').then((r) => r.json()) as Promise<AtlasManifest[]>,
      ]);
      for (const a of actorsJson) this.actors.set(a.visualId, a);
      for (const c of clipsJson) this.clips.set(`${c.visualId}:${c.clipId}`, c);
      for (const at of atlasesJson) this.atlases.set(at.atlasId, at);
      this.initialized = true;
    } catch {
      // Graceful fallback if manifests fail to load (404 / offline test)
      this.initialized = true;
    }
  }

  getActor(visualId: string): ActorManifest | undefined {
    return this.actors.get(visualId);
  }

  getClip(visualId: string, clipId: string): ClipManifest | undefined {
    return this.clips.get(`${visualId}:${clipId}`);
  }

  async acquireActorAssets(visualId: string): Promise<void> {
    await this.init();
    const actor = this.actors.get(visualId);
    if (!actor) return;
    if (actor.atlasIds.length === 0) {
      const uris = new Set<string>();
      if (actor.portraitUri) uris.add(actor.portraitUri);
      for (const c of this.clips.values()) {
        if (c.visualId === visualId) {
          for (const fid of c.frameIds) uris.add(fid);
        }
      }
      await Promise.all([...uris].map((u) => this.acquireTexture(u)));
      return;
    }
    for (const atlasId of actor.atlasIds) {
      const existing = this.loadedSheets.get(atlasId);
      if (existing) {
        existing.refCount++;
        continue;
      }
      const meta = this.atlases.get(atlasId);
      if (!meta) continue;
      try {
        const sheet = await Assets.load<Spritesheet>(meta.sheetUri);
        this.loadedSheets.set(atlasId, { sheet, refCount: 1 });
      } catch {
        // Fallback to static token on 404
      }
    }
  }

  async acquireTexture(uri: string): Promise<Texture | null> {
    const existing = this.loadedTextures.get(uri);
    if (existing) {
      existing.refCount++;
      return existing.texture;
    }
    try {
      const tex = await Assets.load<Texture>(uri);
      this.loadedTextures.set(uri, { texture: tex, refCount: 1 });
      return tex;
    } catch {
      return null;
    }
  }

  getFrameTexture(visualId: string, frameId: string): Texture | null {
    const actor = this.actors.get(visualId);
    if (actor) {
      for (const atlasId of actor.atlasIds) {
        const entry = this.loadedSheets.get(atlasId);
        const tex = entry?.sheet?.textures?.[frameId];
        if (tex && !tex.destroyed) {
          return tex;
        }
      }
    }
    const direct = this.loadedTextures.get(frameId);
    return direct && !direct.texture.destroyed ? direct.texture : null;
  }

  releaseActorAssets(visualId: string): void {
    const actor = this.actors.get(visualId);
    if (!actor) return;
    if (actor.atlasIds.length === 0) {
      for (const c of this.clips.values()) {
        if (c.visualId === visualId) {
          for (const fid of c.frameIds) {
            const entry = this.loadedTextures.get(fid);
            if (entry) entry.refCount = Math.max(0, entry.refCount - 1);
          }
        }
      }
      return;
    }
    for (const atlasId of actor.atlasIds) {
      const entry = this.loadedSheets.get(atlasId);
      if (entry) entry.refCount = Math.max(0, entry.refCount - 1);
    }
  }
}

export const gameAssetRegistry = new AssetRegistryLoader();
