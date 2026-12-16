import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { MaxRectsPacker } from 'maxrects-packer';

const ROOT = path.resolve('d:/TKD_Van_Quan/TaekLink-web');
const PUBLIC = path.join(ROOT, 'public');
const OUT_ROOT = path.join(PUBLIC, 'game');
const ATLAS_DIR = path.join(OUT_ROOT, 'assets', 'v1', 'atlases');
const SFX_DIR = path.join(OUT_ROOT, 'audio', 'sfx');
const MANIFEST_DIR = path.join(OUT_ROOT, 'manifests');

fs.mkdirSync(ATLAS_DIR, { recursive: true });
fs.mkdirSync(SFX_DIR, { recursive: true });
fs.mkdirSync(MANIFEST_DIR, { recursive: true });

// Exact 1-to-1 action prefix -> canonical A01..A26 mapping verified from public/character/h01_minh_phong/actions/
const ACTION_MAP = [
  { prefix: 'rowle', clipId: 'A01', name: 'idle', count: 4, durationsMs: [300, 300, 300, 300], loopMode: 'LOOP', markers: [], rootMode: 'IN_PLACE', fallbackClipId: null, scope: 'P0' },
  { prefix: 'enter_guard', clipId: 'A02', name: 'ready', count: 4, durationsMs: [80, 80, 80, 80], loopMode: 'HOLD', markers: [], rootMode: 'IN_PLACE', fallbackClipId: 'A01', scope: 'P0' },
  { prefix: 'run', clipId: 'A03', name: 'run', count: 4, durationsMs: [80, 80, 80, 80], loopMode: 'LOOP', markers: [], rootMode: 'ROOT_MOTION', fallbackClipId: 'A02', scope: 'P0' },
  { prefix: 'dash', clipId: 'A04', name: 'dash', count: 4, durationsMs: [60, 60, 60, 60], loopMode: 'ONCE', markers: [], rootMode: 'ROOT_MOTION', fallbackClipId: 'A03', scope: 'P0' },
  { prefix: 'run_stop', clipId: 'A05', name: 'brake', count: 4, durationsMs: [60, 60, 60, 60], loopMode: 'ONCE', markers: [], rootMode: 'ROOT_MOTION', fallbackClipId: 'A02', scope: 'P0' },
  { prefix: 'footwork', clipId: 'A06', name: 'return', count: 5, durationsMs: [80, 80, 80, 80, 80], loopMode: 'ONCE', markers: [], rootMode: 'ROOT_MOTION', fallbackClipId: 'A02', scope: 'P0' },
  { prefix: 'dodge', clipId: 'A07', name: 'dodge', count: 4, durationsMs: [60, 60, 60, 60], loopMode: 'ONCE', markers: [], rootMode: 'IN_PLACE', fallbackClipId: 'A02', scope: 'P0' },
  { prefix: 'jab', clipId: 'A08', name: 'basic_attack', count: 4, durationsMs: [60, 60, 60, 60], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 120 }], rootMode: 'IN_PLACE', fallbackClipId: 'A02', scope: 'P0' },
  { prefix: 'cross', clipId: 'A09', name: 'straight_punch', count: 5, durationsMs: [60, 70, 70, 80, 70], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 200 }], rootMode: 'IN_PLACE', fallbackClipId: 'A08', scope: 'P0' },
  { prefix: 'front_kick', clipId: 'A10', name: 'front_kick', count: 5, durationsMs: [60, 70, 80, 70, 70], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 150 }], rootMode: 'IN_PLACE', fallbackClipId: 'A08', scope: 'P0' },
  { prefix: 'srowe_kick', clipId: 'A11', name: 'side_kick', count: 5, durationsMs: [70, 80, 90, 80, 80], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 170 }], rootMode: 'IN_PLACE', fallbackClipId: 'A08', scope: 'P0' },
  { prefix: 'round_kick', clipId: 'A12', name: 'roundhouse_kick', count: 5, durationsMs: [70, 80, 90, 80, 80], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 170 }], rootMode: 'IN_PLACE', fallbackClipId: 'A08', scope: 'P0' },
  { prefix: 'combo', clipId: 'A13', name: 'combo_attack', count: 5, durationsMs: [80, 90, 90, 100, 90], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 120 }, { name: 'IMPACT_2', timeMs: 280 }], rootMode: 'IN_PLACE', fallbackClipId: 'A08', scope: 'P0' },
  { prefix: 'high_kick', clipId: 'A14', name: 'armor_break', count: 5, durationsMs: [70, 80, 90, 80, 80], loopMode: 'ONCE', markers: [{ name: 'PRE', timeMs: 100 }, { name: 'IMPACT_1', timeMs: 180 }], rootMode: 'IN_PLACE', fallbackClipId: 'A08', scope: 'P1' },
  { prefix: 'power_punch', clipId: 'A15', name: 'counter_attack', count: 5, durationsMs: [70, 70, 80, 80, 80], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 220 }], rootMode: 'IN_PLACE', fallbackClipId: 'A08', scope: 'P0' },
  { prefix: 'guard', clipId: 'A16', name: 'guard', count: 4, durationsMs: [70, 70, 70, 70], loopMode: 'HOLD', markers: [], rootMode: 'IN_PLACE', fallbackClipId: 'A02', scope: 'P0' },
  { prefix: 'high_block', clipId: 'A17', name: 'block', count: 4, durationsMs: [50, 50, 50, 50], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 100 }], rootMode: 'IN_PLACE', fallbackClipId: 'A16', scope: 'P0' },
  { prefix: 'hit_light', clipId: 'A18', name: 'hit_light', count: 4, durationsMs: [40, 40, 40, 40], loopMode: 'ONCE', markers: [], rootMode: 'IN_PLACE', fallbackClipId: 'A02', scope: 'P0' },
  { prefix: 'hit_heavy', clipId: 'A19', name: 'hit_heavy', count: 5, durationsMs: [50, 50, 60, 50, 50], loopMode: 'ONCE', markers: [], rootMode: 'IN_PLACE', fallbackClipId: 'A18', scope: 'P0' },
  { prefix: 'tired', clipId: 'A20', name: 'stun', count: 4, durationsMs: [200, 200, 200, 200], loopMode: 'LOOP', markers: [], rootMode: 'IN_PLACE', fallbackClipId: 'A01', scope: 'P0' },
  { prefix: 'power_up', clipId: 'A21', name: 'buff', count: 4, durationsMs: [70, 70, 70, 70], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 140 }], rootMode: 'IN_PLACE', fallbackClipId: 'A02', scope: 'P0' },
  { prefix: 'cheer', clipId: 'A22', name: 'heal', count: 4, durationsMs: [90, 90, 90, 90], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 180 }], rootMode: 'IN_PLACE', fallbackClipId: 'A21', scope: 'P0' },
  { prefix: 'palm_push', clipId: 'A23', name: 'shield', count: 4, durationsMs: [80, 80, 80, 80], loopMode: 'HOLD', markers: [{ name: 'IMPACT_1', timeMs: 160 }], rootMode: 'IN_PLACE', fallbackClipId: 'A16', scope: 'P0' },
  { prefix: 'point', clipId: 'A24', name: 'debuff', count: 4, durationsMs: [75, 75, 75, 75], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 150 }], rootMode: 'IN_PLACE', fallbackClipId: 'A21', scope: 'P0' },
  { prefix: 'knockout', clipId: 'A25', name: 'knockout', count: 5, durationsMs: [80, 90, 90, 90, 90], loopMode: 'HOLD', markers: [], rootMode: 'IN_PLACE', fallbackClipId: 'A19', scope: 'P0' },
  { prefix: 'victory', clipId: 'A26', name: 'victory', count: 4, durationsMs: [150, 150, 150, 200], loopMode: 'HOLD', markers: [], rootMode: 'IN_PLACE', fallbackClipId: 'A01', scope: 'P0' },
];

const PLAYER_DIRS = [
  { visualId: 'P01', gameplayOwnerId: 'CH', dir: 'p01_commander_male' },
  { visualId: 'P02', gameplayOwnerId: 'CH', dir: 'p02_commander_female' },
  { visualId: 'H01', gameplayOwnerId: 'H01', dir: 'h01_minh_phong' },
  { visualId: 'H02', gameplayOwnerId: 'H02', dir: 'h02_thiet_son' },
  { visualId: 'H03', gameplayOwnerId: 'H03', dir: 'h03_thanh_van' },
  { visualId: 'H04', gameplayOwnerId: 'H04', dir: 'h04_lam_vu' },
  { visualId: 'H05', gameplayOwnerId: 'H05', dir: 'h05_bach_ngoc' },
  { visualId: 'H06', gameplayOwnerId: 'H06', dir: 'h06_hoa_linh' },
  { visualId: 'H07', gameplayOwnerId: 'H07', dir: 'h07_moc_an' },
  { visualId: 'H08', gameplayOwnerId: 'H08', dir: 'h08_loi_khang' },
  { visualId: 'H09', gameplayOwnerId: 'H09', dir: 'h09_nguyet_chi' },
];

function extractBase64PngFromSvg(svgPath) {
  const txt = fs.readFileSync(svgPath, 'utf8');
  const m = txt.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/);
  if (!m) return null;
  return Buffer.from(m[1], 'base64');
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

const actorsRegistry = [];
const atlasesRegistry = [];
const clipsRegistry = [];
const assetsRegistry = [];
const bundlesRegistry = [];

async function packPlayerActor(actor) {
  const actDir = path.join(PUBLIC, 'character', actor.dir, 'actions');
  const frames = [];
  for (const act of ACTION_MAP) {
    const frameIds = [];
    for (let i = 1; i <= act.count; i++) {
      const svgFile = path.join(actDir, `${act.prefix}(${i}).svg`);
      if (!fs.existsSync(svgFile)) {
        throw new Error(`Missing SVG frame: ${svgFile}`);
      }
      const pngBuf = extractBase64PngFromSvg(svgFile);
      if (!pngBuf) {
        throw new Error(`No embedded PNG in SVG: ${svgFile}`);
      }
      const trimmed = await sharp(pngBuf).trim().toBuffer({ resolveWithObject: true });
      const meta = await sharp(pngBuf).metadata();
      const trimLeft = Math.abs(trimmed.info.trimOffsetLeft || 0);
      const trimTop = Math.abs(trimmed.info.trimOffsetTop || 0);
      const frameId = `${actor.visualId}_${act.clipId}_f${String(i).padStart(2, '0')}`;
      frameIds.push(frameId);
      frames.push({
        frameId,
        buffer: trimmed.data,
        width: trimmed.info.width,
        height: trimmed.info.height,
        sourceWidth: meta.width || 250,
        sourceHeight: meta.height || 250,
        trimLeft,
        trimTop,
      });
    }
    clipsRegistry.push({
      visualId: actor.visualId,
      clipId: act.clipId,
      frameIds,
      durationsMs: act.durationsMs,
      loopMode: act.loopMode,
      markers: act.markers,
      rootMode: act.rootMode,
      fallbackClipId: act.fallbackClipId,
      scope: act.scope,
    });
  }

  // Pack into <= 2048x2048 atlases with 2px padding
  const packer = new MaxRectsPacker(2048, 2048, 2, { smart: true, pot: false, square: false });
  for (const f of frames) {
    packer.add(f.width, f.height, f);
  }

  const atlasIds = [];
  for (let idx = 0; idx < packer.bins.length; idx++) {
    const bin = packer.bins[idx];
    const atlasId = `${actor.visualId.toLowerCase()}_atlas_${idx}`;
    atlasIds.push(atlasId);
    const composites = bin.rects.map((r) => ({
      input: r.data.buffer,
      left: r.x,
      top: r.y,
    }));
    const atlasBuf = await sharp({
      create: { width: bin.width, height: bin.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite(composites)
      .webp({ lossless: true })
      .toBuffer();

    const atlasFile = `${atlasId}.webp`;
    const atlasPath = path.join(ATLAS_DIR, atlasFile);
    fs.writeFileSync(atlasPath, atlasBuf);
    const atlasHash = sha256(atlasBuf);
    const imageUri = `/game/assets/v1/atlases/${atlasFile}`;

    // PixiJS Spritesheet JSON format
    const pixiFrames = {};
    const atlasFramesMeta = {};
    for (const r of bin.rects) {
      const d = r.data;
      pixiFrames[d.frameId] = {
        frame: { x: r.x, y: r.y, w: r.width, h: r.height },
        rotated: false,
        trimmed: true,
        spriteSourceSize: { x: d.trimLeft, y: d.trimTop, w: r.width, h: r.height },
        sourceSize: { w: d.sourceWidth, h: d.sourceHeight },
        anchor: { x: 0.5, y: 0.92 },
      };
      atlasFramesMeta[d.frameId] = pixiFrames[d.frameId];
    }

    const pixiSheetJson = {
      frames: pixiFrames,
      meta: {
        app: 'TaekLink-Game-Atlas-Builder',
        version: '1.0',
        image: atlasFile,
        format: 'RGBA8888',
        size: { w: bin.width, h: bin.height },
        scale: '1',
      },
    };
    const sheetJsonFile = `${atlasId}.json`;
    fs.writeFileSync(path.join(ATLAS_DIR, sheetJsonFile), JSON.stringify(pixiSheetJson));

    atlasesRegistry.push({
      atlasId,
      imageUri,
      sheetUri: `/game/assets/v1/atlases/${sheetJsonFile}`,
      width: bin.width,
      height: bin.height,
      frames: atlasFramesMeta,
      hash: atlasHash,
    });

    assetsRegistry.push({
      assetId: atlasId,
      kind: 'ATLAS',
      uri: imageUri,
      hash: atlasHash,
      bytes: atlasBuf.length,
      width: bin.width,
      height: bin.height,
      licenseRef: 'TAEKLINK_INTERNAL_ART',
      status: 'APPROVED',
      bundleId: `bundle_actor_${actor.visualId}`,
      fallbackId: 'TOKEN_FALLBACK',
    });
  }

  actorsRegistry.push({
    visualId: actor.visualId,
    gameplayOwnerId: actor.gameplayOwnerId,
    family: 'N_HUMANOID',
    atlasIds,
    defaultClipId: 'A01',
    rootAnchorPx: { x: 0.5, y: 0.92 },
    facing: 'RIGHT',
    fallbackTokenId: `TOKEN_${actor.visualId}`,
    portraitUri: `/character/${actor.dir}/character.png`,
  });

  bundlesRegistry.push({
    bundleId: `bundle_actor_${actor.visualId}`,
    assetVersion: 'v1',
    dependsOn: [],
    assets: atlasIds,
    compressedBytes: atlasIds.reduce((s, id) => s + (assetsRegistry.find((a) => a.assetId === id)?.bytes || 0), 0),
    decodedTextureBytes: atlasIds.reduce((s, id) => {
      const a = atlasesRegistry.find((x) => x.atlasId === id);
      return s + (a ? a.width * a.height * 4 : 0);
    }, 0),
    qualityTier: 'NORMAL',
  });
}

// Register 30 campaign enemies & 12 monthly bosses (PNG frame directories)
function registerNpcActors() {
  const npcActionMap = [
    { prefix: 'idle', clipId: 'N_IDLE', count: 4, durationsMs: [350, 350, 350, 350], loopMode: 'LOOP', markers: [] },
    { prefix: 'attack', clipId: 'N_HIT_SINGLE', count: 4, durationsMs: [120, 140, 130, 130], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 260 }] },
    { prefix: 'hit_light', clipId: 'N_HIT_LIGHT', count: 4, durationsMs: [45, 45, 45, 45], loopMode: 'ONCE', markers: [] },
    { prefix: 'hit_heavy', clipId: 'N_HIT_HEAVY', count: 4, durationsMs: [70, 70, 70, 70], loopMode: 'ONCE', markers: [] },
    { prefix: 'special', clipId: 'N_HIT_AOE', count: 4, durationsMs: [150, 180, 160, 160], loopMode: 'ONCE', markers: [{ name: 'IMPACT_1', timeMs: 330 }] },
    { prefix: 'knockout', clipId: 'N_KO', count: 4, durationsMs: [150, 150, 150, 200], loopMode: 'HOLD', markers: [] },
  ];

  const campaignPath = path.join(ROOT, 'src', 'features', 'game', 'catalog', 'data', 'campaign.json');
  const campaign = JSON.parse(fs.readFileSync(campaignPath, 'utf8'));
  for (const st of campaign.stages) {
    const chDir = st.chapterId.toLowerCase();
    const chFull = path.join(PUBLIC, 'campaign_enemies', chDir);
    const matchDir = fs.readdirSync(chFull).find((d) => d.startsWith(`${st.enemyId}_`));
    if (!matchDir) continue;
    const baseUri = `/campaign_enemies/${chDir}/${matchDir}`;
    actorsRegistry.push({
      visualId: st.enemyId,
      gameplayOwnerId: st.enemyId,
      family: st.bodyFamily,
      atlasIds: [],
      defaultClipId: 'N_IDLE',
      rootAnchorPx: { x: 0.5, y: 0.92 },
      facing: 'LEFT',
      fallbackTokenId: `TOKEN_${st.enemyId}`,
      portraitUri: `${baseUri}/character.png`,
    });
    for (const act of npcActionMap) {
      clipsRegistry.push({
        visualId: st.enemyId,
        clipId: act.clipId,
        frameIds: [1, 2, 3, 4].map((i) => `${baseUri}/actions/${act.prefix}(${i}).png`),
        durationsMs: act.durationsMs,
        loopMode: act.loopMode,
        markers: act.markers,
        rootMode: 'IN_PLACE',
        fallbackClipId: act.clipId === 'N_IDLE' ? null : 'N_IDLE',
        scope: st.stageNumber <= 10 ? 'P0' : 'P1',
      });
    }
  }

  const bossPath = path.join(ROOT, 'src', 'features', 'game', 'catalog', 'data', 'monthly-bosses.json');
  const bosses = JSON.parse(fs.readFileSync(bossPath, 'utf8'));
  const bossRoot = path.join(PUBLIC, 'monthly_bosses');
  for (const b of bosses.bosses) {
    const matchDir = fs.readdirSync(bossRoot).find((d) => d.startsWith(`${b.id}_`));
    if (!matchDir) continue;
    const baseUri = `/monthly_bosses/${matchDir}`;
    actorsRegistry.push({
      visualId: b.id,
      gameplayOwnerId: b.id,
      family: b.bodyFamily,
      atlasIds: [],
      defaultClipId: 'N_IDLE',
      rootAnchorPx: { x: 0.5, y: 0.92 },
      facing: 'LEFT',
      fallbackTokenId: `TOKEN_${b.id}`,
      portraitUri: `${baseUri}/character.png`,
    });
    for (const act of npcActionMap) {
      clipsRegistry.push({
        visualId: b.id,
        clipId: act.clipId,
        frameIds: [1, 2, 3, 4].map((i) => `${baseUri}/actions/${act.prefix}(${i}).png`),
        durationsMs: act.durationsMs,
        loopMode: act.loopMode,
        markers: act.markers,
        rootMode: 'IN_PLACE',
        fallbackClipId: act.clipId === 'N_IDLE' ? null : 'N_IDLE',
        scope: 'P1',
      });
    }
  }
}

// Copy approved CC0 Kenney SFX cues (excluding Preview.ogg) and build audio-cues.json
function buildAudioCues() {
  const sfxSrc = path.join(ROOT, 'src', 'assets', 'sound-effects');
  const cueMap = {
    UI_TAP: ['kenney_interface-sounds/Audio/click_001.ogg', 'kenney_interface-sounds/Audio/click_002.ogg'],
    UI_SELECT: ['kenney_interface-sounds/Audio/select_001.ogg'],
    UI_CANCEL: ['kenney_interface-sounds/Audio/back_001.ogg'],
    UI_CONFIRM: ['kenney_interface-sounds/Audio/confirmation_001.ogg'],
    UI_ERROR: ['kenney_interface-sounds/Audio/error_001.ogg'],
    CARD_DRAW: ['kenney_interface-sounds/Audio/switch_001.ogg'],
    CARD_SELECT: ['kenney_interface-sounds/Audio/select_002.ogg'],
    CARD_ASSIGN: ['kenney_interface-sounds/Audio/tick_001.ogg'],
    ROUND_START: ['kenney_digital-audio/Audio/powerUp1.ogg'],
    DASH: ['kenney_digital-audio/Audio/phaserUp1.ogg'],
    SWING: ['kenney_impact-sounds/Audio/footstep_carpet_000.ogg'],
    HIT_LIGHT: ['kenney_impact-sounds/Audio/impactPunch_medium_000.ogg', 'kenney_impact-sounds/Audio/impactPunch_medium_001.ogg'],
    HIT_HEAVY: ['kenney_impact-sounds/Audio/impactPunch_heavy_000.ogg', 'kenney_impact-sounds/Audio/impactPunch_heavy_001.ogg'],
    CRITICAL: ['kenney_impact-sounds/Audio/impactBell_heavy_000.ogg'],
    MISS: ['kenney_interface-sounds/Audio/drop_001.ogg'],
    BLOCK: ['kenney_impact-sounds/Audio/impactMetal_medium_000.ogg'],
    SHIELD_BREAK: ['kenney_impact-sounds/Audio/impactGlass_heavy_000.ogg'],
    HEAL: ['kenney_digital-audio/Audio/powerUp2.ogg'],
    BUFF: ['kenney_digital-audio/Audio/highUp.ogg'],
    DEBUFF: ['kenney_digital-audio/Audio/highDown.ogg'],
    BOSS_CHARGE: ['kenney_digital-audio/Audio/lowThreeTone.ogg'],
    BOSS_PHASE: ['kenney_digital-audio/Audio/phaserDown1.ogg'],
    KNOCKOUT: ['kenney_impact-sounds/Audio/impactGeneric_light_000.ogg'],
    WIN: ['kenney_digital-audio/Audio/threeTone2.ogg'],
    LOSS: ['kenney_digital-audio/Audio/lowDown.ogg'],
    REWARD: ['kenney_digital-audio/Audio/twoTone2.ogg'],
    COIN: ['kenney_interface-sounds/Audio/confirmation_002.ogg'],
    UPGRADE: ['kenney_digital-audio/Audio/powerUp3.ogg'],
    CHEST_OPEN: ['kenney_digital-audio/Audio/powerUp4.ogg'],
    ACHIEVEMENT: ['kenney_digital-audio/Audio/threeTone1.ogg'],
  };

  const cues = {};
  for (const [cueId, relPaths] of Object.entries(cueMap)) {
    const uris = [];
    for (const rel of relPaths) {
      const src = path.join(sfxSrc, rel);
      if (fs.existsSync(src)) {
        const destName = `${cueId.toLowerCase()}_${path.basename(rel)}`;
        fs.copyFileSync(src, path.join(SFX_DIR, destName));
        uris.push(`/game/audio/sfx/${destName}`);
      }
    }
    cues[cueId] = { cueId, bus: cueId.startsWith('UI_') ? 'UI' : (cueId === 'REWARD' || cueId === 'COIN' || cueId === 'ACHIEVEMENT' ? 'REWARD' : 'COMBAT'), uris, licenseRef: 'KENNEY_CC0_1_0' };
  }
  return cues;
}

async function main() {
  for (const actor of PLAYER_DIRS) {
    await packPlayerActor(actor);
  }
  registerNpcActors();
  const audioCues = buildAudioCues();

  // Build visual-profiles.json from cards.json
  const cardsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'features', 'game', 'catalog', 'data', 'cards.json'), 'utf8'));
  const visualProfiles = cardsData.cards.map((c) => ({
    profileId: `VP_${c.id}`,
    cardId: c.id,
    actionKind: c.actionType,
    alias: c.clipAlias,
    vfxId: c.vfxId,
    sfxId: c.sfxId,
    maxDurationMs: c.actionType === 'TACTICAL' ? 280 : 650,
    lowMotionId: c.actionType === 'ATTACK' ? 'A08' : 'A21',
  }));

  const licenses = [
    { licenseRef: 'TAEKLINK_INTERNAL_ART', sourceUrl: 'local://public/character', creator: 'TaekLink', model: 'Internal', termsVersion: '1.0', attribution: 'TaekLink', reviewStatus: 'APPROVED', reviewer: 'TechLead', date: '2026-12-13' },
    { licenseRef: 'KENNEY_CC0_1_0', sourceUrl: 'https://kenney.nl', creator: 'Kenney Vleugels', model: 'CC0-1.0', termsVersion: 'CC0-1.0', attribution: 'None required', reviewStatus: 'APPROVED', reviewer: 'TechLead', date: '2026-12-13' },
    { licenseRef: 'MIXKIT_STOCK_RESTRICTED', sourceUrl: 'https://mixkit.co', creator: 'Mixkit', model: 'Stock Music Free License', termsVersion: 'Mixkit', attribution: 'N/A', reviewStatus: 'RESTRICTED', reviewer: 'TechLead', date: '2026-12-13' },
    { licenseRef: 'PROCEDURAL_WEB_AUDIO', sourceUrl: 'local://procedural', creator: 'TaekLink Audio Engine', model: 'Original WebAudio Synth', termsVersion: '1.0', attribution: 'TaekLink', reviewStatus: 'APPROVED', reviewer: 'TechLead', date: '2026-12-13' },
  ];

  const writeManifest = (name, obj) => {
    fs.writeFileSync(path.join(MANIFEST_DIR, `${name}.json`), JSON.stringify(obj, null, 2));
  };
  writeManifest('actors', actorsRegistry);
  writeManifest('atlases', atlasesRegistry);
  writeManifest('clips', clipsRegistry);
  writeManifest('visual-profiles', visualProfiles);
  writeManifest('assets', assetsRegistry);
  writeManifest('bundles', bundlesRegistry);
  writeManifest('licenses', licenses);
  writeManifest('audio-cues', audioCues);

  console.log(`Asset Pipeline Complete: ${actorsRegistry.length} actors, ${atlasesRegistry.length} atlases, ${clipsRegistry.length} clips, ${Object.keys(audioCues).length} SFX cues.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
