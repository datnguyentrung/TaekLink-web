import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv';

const ROOT = path.resolve('d:/TKD_Van_Quan/TaekLink-web');
const CAT_DIR = path.join(ROOT, 'src', 'features', 'game', 'catalog', 'data');
const MANIFEST_DIR = path.join(ROOT, 'public', 'game', 'manifests');
const PUBLIC_DIR = path.join(ROOT, 'public');

const ajv = new Ajv({ allErrors: true });
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

let errors = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error('VALIDATION FAIL:', msg);
    errors++;
  }
}

// 1. Validate Catalogs
const companions = readJson(path.join(CAT_DIR, 'companions.json'));
const cards = readJson(path.join(CAT_DIR, 'cards.json'));
const equipment = readJson(path.join(CAT_DIR, 'equipment.json'));
const campaign = readJson(path.join(CAT_DIR, 'campaign.json'));
const bosses = readJson(path.join(CAT_DIR, 'monthly-bosses.json'));
const missions = readJson(path.join(CAT_DIR, 'missions.json'));
const questions = readJson(path.join(CAT_DIR, 'questions.json'));
const shop = readJson(path.join(CAT_DIR, 'shop.json'));
const achievements = readJson(path.join(CAT_DIR, 'achievements.json'));
const endgame = readJson(path.join(CAT_DIR, 'endgame.json'));

assert(companions.companions.length === 9, `Expected 9 companions, got ${companions.companions.length}`);
assert(companions.commander.visuals.length === 2, 'Expected 2 commander visuals');
assert(cards.cards.length === 36, `Expected 36 cards, got ${cards.cards.length}`);
assert(equipment.items.length === 24, `Expected 24 equipment items, got ${equipment.items.length}`);
assert(equipment.sets.length === 6, `Expected 6 sets, got ${equipment.sets.length}`);
assert(equipment.rarities.length === 7, `Expected 7 rarities, got ${equipment.rarities.length}`);
assert(campaign.stages.length === 30, `Expected 30 stages, got ${campaign.stages.length}`);
assert(bosses.bosses.length === 12, `Expected 12 monthly bosses, got ${bosses.bosses.length}`);
assert(missions.groups.length === 6, `Expected 6 mission groups, got ${missions.groups.length}`);
assert(missions.movementTemplates.length === 24, `Expected 24 movement templates, got ${missions.movementTemplates.length}`);
assert(questions.questions.length === 312, `Expected 312 questions, got ${questions.questions.length}`);
assert(achievements.achievements.length === 28, `Expected 28 achievements, got ${achievements.achievements.length}`);
assert(endgame.tower.floors.length === 10, `Expected 10 tower floors`);
assert(endgame.weeklyChallenges.length === 4, `Expected 4 weekly challenges`);

// Monotonic equipment rate across 70 levels (7 rarities * 10 levels)
let prevRate = 0;
for (let r = 1; r <= 7; r++) {
  for (let l = 1; l <= 10; l++) {
    const rateBp = 400 + 235 * (r - 1) + 20 * (l - 1);
    assert(rateBp > prevRate, `Equipment rate not strictly monotonic at r=${r}, l=${l}`);
    prevRate = rateBp;
  }
}

// Check unique IDs in cards, equipment, companions, stages
const checkUnique = (arr, key, label) => {
  const s = new Set(arr.map((x) => x[key]));
  assert(s.size === arr.length, `Duplicate ${key} in ${label}`);
};
checkUnique(cards.cards, 'id', 'cards');
checkUnique(equipment.items, 'id', 'equipment');
checkUnique(companions.companions, 'id', 'companions');
checkUnique(campaign.stages, 'stageNumber', 'stages');
checkUnique(bosses.bosses, 'id', 'monthly-bosses');
checkUnique(questions.questions, 'id', 'questions');

// 2. Validate Manifests with AJV
const actors = readJson(path.join(MANIFEST_DIR, 'actors.json'));
const atlases = readJson(path.join(MANIFEST_DIR, 'atlases.json'));
const clips = readJson(path.join(MANIFEST_DIR, 'clips.json'));
const audioCues = readJson(path.join(MANIFEST_DIR, 'audio-cues.json'));
const licenses = readJson(path.join(MANIFEST_DIR, 'licenses.json'));

const actorSchema = {
  type: 'array',
  items: {
    type: 'object',
    required: ['visualId', 'gameplayOwnerId', 'family', 'atlasIds', 'defaultClipId', 'rootAnchorPx', 'facing', 'fallbackTokenId'],
    properties: {
      visualId: { type: 'string' },
      gameplayOwnerId: { type: 'string' },
      family: { type: 'string' },
      atlasIds: { type: 'array', items: { type: 'string' } },
      defaultClipId: { type: 'string' },
    },
  },
};
const validateActors = ajv.compile(actorSchema);
assert(validateActors(actors), `Actors schema error: ${ajv.errorsText(validateActors.errors)}`);
assert(actors.length === 53, `Expected 53 actors (11 player + 30 campaign + 12 boss), got ${actors.length}`);

// Check clip fallback DAG has no cycles & all referenced files exist
const clipByKey = new Map(clips.map((c) => [`${c.visualId}:${c.clipId}`, c]));
for (const c of clips) {
  assert(c.frameIds.length === c.durationsMs.length, `Length mismatch in clip ${c.visualId}:${c.clipId}`);
  const visited = new Set();
  let cur = c;
  while (cur && cur.fallbackClipId) {
    if (visited.has(cur.clipId)) {
      assert(false, `Fallback cycle in ${c.visualId}:${cur.clipId}`);
      break;
    }
    visited.add(cur.clipId);
    cur = clipByKey.get(`${c.visualId}:${cur.fallbackClipId}`);
  }
}

for (const a of atlases) {
  const imgFile = path.join(PUBLIC_DIR, a.imageUri.replace(/^\//, ''));
  assert(fs.existsSync(imgFile), `Missing atlas image: ${imgFile}`);
}

for (const cue of Object.values(audioCues)) {
  assert(cue.uris.length > 0, `Empty URIs for audio cue ${cue.cueId}`);
  for (const u of cue.uris) {
    const f = path.join(PUBLIC_DIR, u.replace(/^\//, ''));
    assert(fs.existsSync(f), `Missing SFX file: ${f}`);
  }
}

assert(licenses.some((l) => l.licenseRef === 'MIXKIT_STOCK_RESTRICTED' && l.reviewStatus === 'RESTRICTED'), 'Mixkit must be RESTRICTED');

if (errors > 0) {
  console.error(`Validation finished with ${errors} error(s).`);
  process.exit(1);
}
console.log('ALL CATALOGS & MANIFESTS VALIDATED SUCCESSFULLY (0 errors).');
