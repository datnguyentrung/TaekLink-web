import type {
  BossConfig,
  BossId,
  CombatStats,
  HybridEffectKind,
  RockObstacleDef,
  RunBuild,
  TechniqueId,
  UltimateSpec,
} from '../contracts/adventure.types.ts';
import {
  createSeededRng,
  HYBRID_COMBAT_CONFIG,
  normalizeTechniqueId,
  resolveTechniqueStats,
  TECHNIQUE_CATALOG,
  type CastQuality,
} from '../catalog/skills.ts';
import { computeUltimateDamage, DEFAULT_ULTIMATE_ID, getUltimateSpec } from '../catalog/ultimates.ts';

export const ARENA_WIDTH = 720;
export const ARENA_HEIGHT = 400;

export const ARENA_BOUNDS = {
  floorX: 28,
  floorY: 36,
  floorW: 664,
  floorH: 328,
  minPlayerX: 46,
  maxPlayerX: 674,
  minPlayerY: 54,
  maxPlayerY: 348,
  projMinX: 30,
  projMaxX: 690,
  projMinY: 38,
  projMaxY: 362,
} as const;

export interface AimPreviewState {
  slot: 1 | 2;
  techId: TechniqueId;
  mode: 'AUTO_TARGET' | 'DIRECTIONAL' | 'GROUND_TARGET';
  dirX: number;
  dirY: number;
  targetX: number;
  targetY: number;
  range: number;
  areaRadius: number;
  valid: boolean;
  cancelled: boolean;
}

export type BossArenaMode =
  | 'combat'
  | 'practice'
  | 'cinematic'
  | 'paused'
  | 'victory'
  | 'defeat';

export type BossFsmState =
  | 'IDLE'
  | 'TELEGRAPH'
  | 'ATTACK'
  | 'RECOVERY'
  | 'VULNERABLE';

export interface Point2D {
  x: number;
  y: number;
}

export interface BossPlayerState {
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  speed: number;
  power: number;
  rate: number;
  kiGain: number;
  ki: number;
  skills: TechniqueId[];
  loadout: TechniqueId[];
  activeTechniqueId: TechniqueId;
  invuln: number;
  anim: number;
  globalCooldown: number;
  globalCooldownTotal: number;
  cooldowns: Partial<Record<TechniqueId, number>>;
  lastSkill: TechniqueId | null;
}

export interface BossEntityState {
  id: BossId;
  name: string;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  fsm: BossFsmState;
  stateTimer: number;
  phase: 1 | 2;
  guard: number;
  brokenTimer: number;
}

export interface ChargeState {
  held: boolean;
  ready: boolean;
  elapsed: number;
  snapshotTechId: TechniqueId | null;
}

export interface HybridEffect {
  castId: number;
  techniqueId: TechniqueId;
  effectKind: HybridEffectKind;
  quality: CastQuality;
  isCounter: boolean;
  isCrit: boolean;
  basic: boolean;
  delay: number;
  age: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  angle: number;
  speed: number;
  r: number;
  range: number;
  travel: number;
  damage: number;
  breakAmount: number;
  knockbackBreakMult: number;
  bouncesLeft: number;
  legIndex: number;
  hitLegs: Set<number>;
  hitOut: boolean;
  hitBack: boolean;
  returning: boolean;
  way: Point2D[];
  dead?: boolean;
}

export interface EnemyProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  damage: number;
}

export interface BossTelegraph {
  type: 'circle' | 'fan';
  x: number;
  y: number;
  angle: number;
  remaining: number;
  duration: number;
  phase: 1 | 2;
}

export interface LootSeal {
  x: number;
  y: number;
  r: number;
  threshold: number;
}

export interface ArenaFx {
  x: number;
  y: number;
  t: number;
  maxT: number;
  txt?: string;
  color?: string;
  slash?: boolean;
  angle?: number;
  id?: TechniqueId;
  ring?: boolean;
  blast?: boolean;
  blastRadius?: number;
  lightning?: boolean;
  fromX?: number;
  fromY?: number;
}

export interface UltimateCastRecord {
  castId: string;
  ultimateId: string;
  damage: number;
  resolved: boolean;
}

export interface BossInputVector {
  moveX: number;
  moveY: number;
}

export interface BossSimulationEvents {
  lootPickedThreshold: number | null;
  practiceCompletedSkill: TechniqueId | null;
  hitSkill: TechniqueId | null;
  hitDamage: number;
  hitstopSec: number;
  shakeAmount: number;
  ultimateCast: UltimateCastRecord | null;
  telegraphStarted: boolean;
  phaseTransition: boolean;
  guardBroken: boolean;
  outcome: 'victory' | 'defeat' | null;
}

export type SkillHudStatus =
  | 'READY'
  | 'COOLDOWN'
  | 'TOO_CLOSE'
  | 'TOO_FAR'
  | 'BLOCKED';

export interface SkillHudEntry {
  id: TechniqueId;
  status: SkillHudStatus;
  cooldownRemaining: number;
  cooldownTotal: number;
  active: boolean;
  range: number;
}

export type UltimateHudStatus =
  | 'CHARGING'
  | 'OUT_OF_RANGE'
  | 'BLOCKED'
  | 'READY';

export interface BossHudSnapshot {
  mode: BossArenaMode;
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
  bossFsm: BossFsmState;
  bossPhase: 1 | 2;
  bossGuard: number;
  bossBrokenSec: number;
  playerHp: number;
  playerMaxHp: number;
  ki: number;
  gap: number;
  centerDist: number;
  activeSkillId: TechniqueId;
  nextSkillId: TechniqueId | null;
  skills: TechniqueId[];
  loadout: TechniqueId[];
  skillStates: SkillHudEntry[];
  globalCooldown: number;
  globalCooldownTotal: number;
  inRange: boolean;
  isCounterWindow: boolean;
  chargeHeld: boolean;
  chargeReady: boolean;
  chargeElapsed: number;
  chargeQuality: CastQuality;
  cooldowns: Partial<Record<TechniqueId, number>>;
  ultimateReady: boolean;
  ultimateStatus: UltimateHudStatus;
  ultimateReason: string | null;
  finishing: boolean;
  clockSec: number;
  damageDone: number;
  stats: {
    normal: number;
    good: number;
    perfect: number;
    counter: number;
    hits: number;
    breaks: number;
    miss: number;
  };
  practiceSkill: TechniqueId | null;
  lastHitSkill: TechniqueId | null;
  notice: string;
  noticeColor: string;
}

export interface BossSimulationOptions {
  boss: BossConfig;
  build: RunBuild;
  loadout?: TechniqueId[];
  stats?: CombatStats;
  ultimateId?: string;
  seed?: number;
  claimedLootThresholds?: number[];
  finisherDurationSec?: number;
  autoBasicEnabled?: boolean;
}

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

const dist = (a: Point2D, b: Point2D): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

export function qualityAt(elapsedSec: number): CastQuality {
  const t = HYBRID_COMBAT_CONFIG.timing;
  if (elapsedSec >= t.perfectMinSec && elapsedSec <= t.perfectMaxSec) return 'perfect';
  if (elapsedSec >= t.goodMinSec && elapsedSec <= t.goodMaxSec) return 'good';
  return 'normal';
}

export class BossSimulation {
  readonly bossConfig: BossConfig;
  readonly rocks: readonly RockObstacleDef[];
  readonly ultimateSpec: UltimateSpec;

  mode: BossArenaMode = 'combat';
  player: BossPlayerState;
  boss: BossEntityState;
  build: RunBuild;
  combatStats: CombatStats;
  shots: HybridEffect[] = [];
  enemyShots: EnemyProjectile[] = [];
  fx: ArenaFx[] = [];
  loot: LootSeal[] = [];
  claimedThresholds: Set<number>;

  clock = 0;
  nextAttack = 1.7;
  autoBasicEnabled = false;
  nextBasicShot = 0.85;
  telegraph: BossTelegraph | null = null;
  charge: ChargeState = { held: false, ready: false, elapsed: 0, snapshotTechId: null };

  notice = 'Sẵn sàng';
  noticeColor = '#f5c978';
  noticeTime = 0;
  lastHit: TechniqueId | null = null;
  hitFlash = 0;
  bossHitFlash = 0;
  finishing = false;
  finisherTimer = 0;
  readonly finisherDurationSec: number;
  private phase2Triggered = false;

  practice = false;
  guideTarget: TechniqueId | null = null;
  practiceDoneTimer = 0;

  activeCast: UltimateCastRecord | null = null;
  private castCounter = 0;
  private hybridCastSeq = 0;
  private rng: () => number;
  private outcomeReported: 'victory' | 'defeat' | null = null;

  damageDone = 0;
  combatStatsCounters = {
    normal: 0,
    good: 0,
    perfect: 0,
    counter: 0,
    hits: 0,
    breaks: 0,
    miss: 0,
  };

  constructor(options: BossSimulationOptions) {
    this.bossConfig = options.boss;
    this.rocks = options.boss.rocks ?? [];
    this.ultimateSpec = getUltimateSpec(options.ultimateId ?? DEFAULT_ULTIMATE_ID);
    this.rng = createSeededRng(options.seed ?? 1);
    this.claimedThresholds = new Set(options.claimedLootThresholds ?? []);
    this.finisherDurationSec = options.finisherDurationSec ?? 0.85;
    this.autoBasicEnabled = Boolean(options.autoBasicEnabled);
    this.build = { ...options.build, techniques: [...options.build.techniques], enhancements: { ...options.build.enhancements }, appliedOfferIds: [...options.build.appliedOfferIds] };
    this.combatStats = options.stats ?? {
      damageMult: 1,
      maxHp: options.build.maxHp || 100,
      speedMult: 1,
      cadenceMult: 1,
      climbRecoverMult: 1,
      sourceVersion: 1,
    };

    const loadout = this.resolveLoadout(options.loadout, options.build.techniques);
    const maxHp = Math.max(1, options.build.maxHp || this.combatStats.maxHp || 100);
    const baseSpeed = 165 * (this.combatStats.speedMult || 1);

    this.player = {
      x: 200,
      y: 210,
      r: 16,
      hp: Math.min(maxHp, options.build.hp || maxHp),
      maxHp,
      speed: baseSpeed,
      power: options.build.powerMult || 1,
      rate: options.build.rateMult || 1,
      kiGain: options.build.kiGainMult || 1,
      ki: 0,
      skills: loadout,
      loadout,
      activeTechniqueId: loadout[0],
      invuln: 0,
      anim: 0,
      globalCooldown: 0,
      globalCooldownTotal: 1.0,
      cooldowns: {},
      lastSkill: null,
    };

    this.boss = {
      id: options.boss.id,
      name: options.boss.name,
      x: Math.max(ARENA_BOUNDS.minPlayerX + 180, Math.min(ARENA_BOUNDS.maxPlayerX - 80, 520)),
      y: 200,
      r: options.boss.radius,
      hp: options.boss.maxHp,
      maxHp: options.boss.maxHp,
      fsm: 'IDLE',
      stateTimer: 0,
      phase: 1,
      guard: 0,
      brokenTimer: 0,
    };
  }

  private resolveLoadout(requested?: TechniqueId[], owned?: TechniqueId[]): TechniqueId[] {
    const raw = (requested && requested.length > 0 ? requested : owned) ?? ['tolo'];
    const out: TechniqueId[] = [];
    for (const id of raw) {
      const norm = normalizeTechniqueId(id);
      if (!out.includes(norm) && out.length < 3) {
        out.push(norm);
      }
    }
    return out.length > 0 ? out : ['tolo'];
  }

  setAutoBasicEnabled(enabled: boolean): void {
    this.autoBasicEnabled = enabled;
  }

  syncBuild(build: RunBuild): void {
    this.build = {
      ...build,
      techniques: [...build.techniques],
      enhancements: { ...build.enhancements },
      appliedOfferIds: [...build.appliedOfferIds],
    };
    this.player.hp = Math.min(this.player.maxHp, build.hp);
    this.player.power = build.powerMult;
    this.player.rate = build.rateMult;
    this.player.kiGain = build.kiGainMult;
  }

  resetForRetry(climbingBuild: RunBuild, seed?: number, loadout?: TechniqueId[]): void {
    if (seed !== undefined) {
      this.rng = createSeededRng(seed);
    }
    this.syncBuild(climbingBuild);
    const resolvedLoadout = this.resolveLoadout(loadout ?? this.player.loadout, climbingBuild.techniques);
    this.player.loadout = resolvedLoadout;
    this.player.skills = resolvedLoadout;
    this.player.activeTechniqueId = resolvedLoadout[0];
    this.player.x = 180;
    this.player.y = 410;
    this.player.hp = this.player.maxHp;
    this.player.ki = 0;
    this.player.invuln = 0;
    this.player.globalCooldown = 0;
    this.player.cooldowns = {};
    this.player.lastSkill = null;

    this.boss.x = this.bossConfig.spawnX;
    this.boss.y = this.bossConfig.spawnY;
    this.boss.hp = this.boss.maxHp;
    this.boss.fsm = 'IDLE';
    this.boss.stateTimer = 0;
    this.boss.phase = 1;
    this.boss.guard = 0;
    this.boss.brokenTimer = 0;

    this.shots = [];
    this.enemyShots = [];
    this.fx = [];
    this.loot = [];
    this.claimedThresholds.clear();
    this.clock = 0;
    this.nextAttack = 1.7;
    this.nextBasicShot = 0.85;
    this.telegraph = null;
    this.cancelCharge();
    this.hitFlash = 0;
    this.bossHitFlash = 0;
    this.finishing = false;
    this.finisherTimer = 0;
    this.phase2Triggered = false;
    this.activeCast = null;
    this.outcomeReported = null;
    this.damageDone = 0;
    this.combatStatsCounters = { normal: 0, good: 0, perfect: 0, counter: 0, hits: 0, breaks: 0, miss: 0 };
    this.mode = 'combat';
    this.say('Sẵn sàng', '#f5c978', 1.2);
  }

  startPractice(skillId: TechniqueId): void {
    const norm = normalizeTechniqueId(skillId);
    this.practice = true;
    this.mode = 'practice';
    this.guideTarget = norm;
    if (!this.player.loadout.includes(norm)) {
      this.player.loadout = [norm, ...this.player.loadout].slice(0, 3);
      this.player.skills = this.player.loadout;
    }
    this.player.activeTechniqueId = norm;
    this.player.x = 180;
    this.player.y = 310;
    this.boss.x = 180;
    this.boss.y = 157;
    this.player.globalCooldown = 0;
    this.shots = [];
    this.enemyShots = [];
    this.telegraph = null;
    this.cancelCharge();
    this.practiceDoneTimer = 0;
    this.say(`Tập ${TECHNIQUE_CATALOG[norm].name}: giữ và thả!`, '#7dd3fc', 2.0);
  }

  beginCombat(): void {
    this.practice = false;
    this.guideTarget = null;
    this.practiceDoneTimer = 0;
    this.mode = 'combat';
    this.player.x = 180;
    this.player.y = 410;
    this.player.globalCooldown = 0;
    this.shots = [];
    this.enemyShots = [];
    this.telegraph = null;
    this.cancelCharge();
    this.say('Chiến đấu!', '#f5c978', 1.2);
  }

  aimPreview: AimPreviewState | null = null;

  setAimPreview(preview: AimPreviewState | null): void {
    this.aimPreview = preview;
  }

  clearAimPreview(): void {
    this.aimPreview = null;
  }

  castTechnique(
    techId: TechniqueId,
    aim?: { dirX?: number; dirY?: number; targetX?: number; targetY?: number }
  ): {
    castId: number;
    techniqueId: TechniqueId;
    damage: number;
  } | null {
    if ((this.mode !== 'combat' && this.mode !== 'practice') || this.finishing) return null;
    if (!this.player.loadout.includes(techId)) return null;

    const currentCd = this.player.cooldowns[techId] ?? 0;
    if (currentCd > 0) {
      this.say('Đang hồi chiêu', '#c4d2c9', 0.45);
      return null;
    }

    const spec = TECHNIQUE_CATALOG[techId] ?? TECHNIQUE_CATALOG.tolo;
    const resolved = resolveTechniqueStats(
      techId,
      this.build,
      this.combatStats.damageMult,
      this.combatStats.cadenceMult
    );

    const dToBoss = dist(this.player, this.boss);
    let baseAngle = Math.atan2(this.boss.y - this.player.y, this.boss.x - this.player.x);
    let targetX = this.boss.x;
    let targetY = this.boss.y;

    if (spec.castMode === 'AUTO_TARGET') {
      if (dToBoss > resolved.range) {
        this.combatStatsCounters.miss++;
        this.say('Ngoài tầm kỹ thuật', '#f49b83', 0.8);
        return null;
      }
    } else if (spec.castMode === 'DIRECTIONAL') {
      const dx = aim?.dirX ?? Math.cos(baseAngle);
      const dy = aim?.dirY ?? Math.sin(baseAngle);
      if (Math.hypot(dx, dy) > 0.05) {
        baseAngle = Math.atan2(dy, dx);
      }
      targetX = this.player.x + Math.cos(baseAngle) * resolved.range;
      targetY = this.player.y + Math.sin(baseAngle) * resolved.range;
    } else if (spec.castMode === 'GROUND_TARGET') {
      const rawX = aim?.targetX ?? this.boss.x;
      const rawY = aim?.targetY ?? this.boss.y;
      const clampedX = clamp(rawX, ARENA_BOUNDS.minPlayerX, ARENA_BOUNDS.maxPlayerX);
      const clampedY = clamp(rawY, ARENA_BOUNDS.minPlayerY, ARENA_BOUNDS.maxPlayerY);
      const dTarget = Math.hypot(clampedX - this.player.x, clampedY - this.player.y);
      if (dTarget > resolved.range + 4) {
        this.combatStatsCounters.miss++;
        this.say('Ngoài tầm thi triển', '#f49b83', 0.8);
        return null;
      }
      targetX = clampedX;
      targetY = clampedY;
      baseAngle = Math.atan2(targetY - this.player.y, targetX - this.player.x);
    }

    let isCrit = false;
    let critMult = 1.0;
    if (resolved.critChance > 0 && this.rng() < resolved.critChance) {
      isCrit = true;
      critMult = resolved.critDamageMult;
    }

    const totalCastDamage = resolved.damagePerCast * critMult;
    const totalCastBreak =
      14 * (spec.effectKind === 'bolt_break' ? resolved.knockbackBreakMult : 1.0);
    const castId = ++this.hybridCastSeq;

    // Independent cooldown per technique (never shared with other skills or basic shot)
    const minCd = Math.max(0.25, resolved.cooldownSec);
    this.player.cooldowns[techId] = minCd;
    this.player.activeTechniqueId = techId;
    this.player.lastSkill = techId;
    this.combatStatsCounters.normal++;

    const count = resolved.effectCount;
    const perEffectDmg = totalCastDamage / count;
    const perEffectBreak = totalCastBreak / count;
    const staggerBase = spec.effectKind === 'bolt' && spec.delaySec > 0 ? resolved.delaySec : 0.08;

    for (let i = 0; i < count; i++) {
      if (this.shots.length >= HYBRID_COMBAT_CONFIG.caps.activeEffectsMax) break;
      const spreadAngle = count > 1 ? (i - (count - 1) / 2) * 0.08 : 0;
      const angle = baseAngle + spreadAngle;
      const delay =
        spec.effectKind === 'meteor' || spec.effectKind === 'bomb'
          ? resolved.delaySec + i * 0.06
          : i * staggerBase;
      const radius =
        spec.effectKind === 'meteor' || spec.effectKind === 'bomb'
          ? resolved.aoeRadius
          : resolved.size;

      this.shots.push({
        castId,
        techniqueId: techId,
        effectKind: spec.effectKind,
        quality: 'normal',
        isCounter: false,
        isCrit,
        basic: false,
        delay,
        age: 0,
        x: spec.effectKind === 'meteor' || spec.effectKind === 'bomb' ? targetX : this.player.x,
        y: spec.effectKind === 'meteor' || spec.effectKind === 'bomb' ? targetY : this.player.y,
        tx: targetX,
        ty: targetY,
        angle,
        speed: resolved.projectileSpeed,
        r: radius,
        range: resolved.range,
        travel: 0,
        damage: perEffectDmg,
        breakAmount: perEffectBreak,
        knockbackBreakMult: resolved.knockbackBreakMult,
        bouncesLeft: resolved.bounces,
        legIndex: 0,
        hitLegs: new Set<number>(),
        hitOut: false,
        hitBack: false,
        returning: false,
        hitstopSec: 0.03,
        color: spec.color,
        done: false,
      });
    }

    this.player.anim = 0.24;
    this.aimPreview = null;
    return { castId, techniqueId: techId, damage: totalCastDamage };
  }

  switchTechnique(techId: TechniqueId): boolean {
    if (this.charge.held) return false;
    if (!this.player.loadout.includes(techId)) return false;
    if (this.player.activeTechniqueId === techId) return true;
    this.player.activeTechniqueId = techId;
    return true;
  }

  beginCharge(): void {
    if (this.mode !== 'combat' && this.mode !== 'practice') return;
    if (this.finishing || this.charge.held) return;
    this.charge = {
      held: true,
      ready: this.player.globalCooldown <= 0,
      elapsed: 0,
      snapshotTechId: this.player.activeTechniqueId,
    };
    if (!this.charge.ready) {
      this.say('Đang hồi kỹ thuật', '#c4d2c9', 0.5);
    }
  }

  cancelCharge(): void {
    this.charge = { held: false, ready: false, elapsed: 0, snapshotTechId: null };
  }

  isBossVulnerable(): boolean {
    return (
      this.practice ||
      this.boss.fsm === 'VULNERABLE' ||
      this.boss.fsm === 'RECOVERY' ||
      this.boss.brokenTimer > 0
    );
  }

  releaseCharge(): {
    castId: number;
    techniqueId: TechniqueId;
    quality: CastQuality;
    isCounter: boolean;
    damage: number;
    breakBudget: number;
    hitstopSec: number;
  } | null {
    if (!this.charge.held) return null;
    const elapsed = this.charge.elapsed;
    const wasReady = this.charge.ready;
    const techId = this.charge.snapshotTechId ?? this.player.activeTechniqueId;
    this.charge = { held: false, ready: false, elapsed: 0, snapshotTechId: null };

    if ((this.mode !== 'combat' && this.mode !== 'practice') || this.finishing) return null;
    if (!wasReady || this.player.globalCooldown > 0) return null;

    const spec = TECHNIQUE_CATALOG[techId] ?? TECHNIQUE_CATALOG.tolo;
    const resolved = resolveTechniqueStats(
      techId,
      this.build,
      this.combatStats.damageMult,
      this.combatStats.cadenceMult
    );

    const d = dist(this.player, this.boss);
    if (d > resolved.range) {
      this.combatStatsCounters.miss++;
      this.say('Ngoài tầm kỹ thuật', '#f49b83', 1.1);
      return null;
    }

    const q = qualityAt(elapsed);
    const qCfg = HYBRID_COMBAT_CONFIG.quality[q];
    const inCounterRange = d <= HYBRID_COMBAT_CONFIG.counter.meleeRangeWorld;
    const isCounter = q === 'perfect' && inCounterRange && this.isBossVulnerable();

    const counterDmgMult = isCounter ? HYBRID_COMBAT_CONFIG.counter.damageMult : 1.0;
    const counterBreakMult = isCounter ? HYBRID_COMBAT_CONFIG.counter.breakMult : 1.0;

    let isCrit = false;
    let critMult = 1.0;
    if (resolved.critChance > 0 && this.rng() < resolved.critChance) {
      isCrit = true;
      critMult = resolved.critDamageMult;
    }

    const totalCastDamage = resolved.damagePerCast * qCfg.dmg * counterDmgMult * critMult;
    const totalCastBreak = qCfg.breakBudget * counterBreakMult * (spec.effectKind === 'bolt_break' ? resolved.knockbackBreakMult : 1.0);
    const castId = ++this.hybridCastSeq;

    this.player.globalCooldown = resolved.cooldownSec;
    this.player.globalCooldownTotal = resolved.cooldownSec;
    this.player.lastSkill = techId;
    this.combatStatsCounters[q]++;
    if (isCounter) this.combatStatsCounters.counter++;

    const label = isCounter ? 'PERFECT COUNTER' : qCfg.label;
    this.say(
      `${label}${isCrit ? ' · CHÍ MẠNG' : ''} ×${(qCfg.dmg * counterDmgMult).toFixed(2)}`,
      qCfg.color,
      1.4
    );
    this.fx.push({
      x: this.player.x,
      y: this.player.y - 34,
      t: 0,
      maxT: 0.7,
      txt: label,
      color: qCfg.color,
    });

    const count = resolved.effectCount;
    const perEffectDmg = totalCastDamage / count;
    const perEffectBreak = totalCastBreak / count;
    const baseAngle = Math.atan2(this.boss.y - this.player.y, this.boss.x - this.player.x);

    const staggerBase = spec.effectKind === 'bolt' && spec.delaySec > 0 ? resolved.delaySec : 0.08;

    for (let i = 0; i < count; i++) {
      if (this.shots.length >= HYBRID_COMBAT_CONFIG.caps.activeEffectsMax) break;
      const spreadAngle = count > 1 ? (i - (count - 1) / 2) * 0.08 : 0;
      const angle = baseAngle + spreadAngle;

      if (spec.effectKind === 'lightning') {
        // Instant single-target lightning strike on Boss
        this.shots.push({
          castId,
          techniqueId: techId,
          effectKind: 'lightning',
          quality: q,
          isCounter,
          isCrit,
          basic: false,
          delay: i * staggerBase,
          age: 0,
          x: this.player.x,
          y: this.player.y,
          tx: this.boss.x,
          ty: this.boss.y,
          angle,
          speed: 0,
          r: resolved.size * qCfg.size,
          range: resolved.range,
          travel: 0,
          damage: perEffectDmg,
          breakAmount: perEffectBreak,
          knockbackBreakMult: resolved.knockbackBreakMult,
          bouncesLeft: 0,
          legIndex: 0,
          hitLegs: new Set(),
          hitOut: false,
          hitBack: false,
          returning: false,
          way: [],
        });
      } else if (spec.effectKind === 'meteor' || spec.effectKind === 'bomb') {
        // Snapshot target Boss position at cast time
        const offsetX = count > 1 ? Math.cos(angle + Math.PI / 2) * (i - (count - 1) / 2) * 14 : 0;
        const offsetY = count > 1 ? Math.sin(angle + Math.PI / 2) * (i - (count - 1) / 2) * 14 : 0;
        this.shots.push({
          castId,
          techniqueId: techId,
          effectKind: spec.effectKind,
          quality: q,
          isCounter,
          isCrit,
          basic: false,
          delay: i * 0.06,
          age: 0,
          x: this.player.x,
          y: this.player.y,
          tx: clamp(this.boss.x + offsetX, ARENA_BOUNDS.projMinX + 10, ARENA_BOUNDS.projMaxX - 10),
          ty: clamp(this.boss.y + offsetY, ARENA_BOUNDS.projMinY + 10, ARENA_BOUNDS.projMaxY - 10),
          angle,
          speed: 0,
          r: resolved.aoeRadius * qCfg.size,
          range: resolved.range,
          travel: 0,
          damage: perEffectDmg,
          breakAmount: perEffectBreak,
          knockbackBreakMult: resolved.knockbackBreakMult,
          bouncesLeft: 0,
          legIndex: 0,
          hitLegs: new Set(),
          hitOut: false,
          hitBack: false,
          returning: false,
          way: [],
        });
      } else {
        // Projectile-based: bolt, bolt_break, boomerang_arc, return, ricochet
        const speed = resolved.projectileSpeed * qCfg.speed;
        const delay = spec.effectKind === 'bolt' && count > 1 ? i * staggerBase : i * 0.06;
        this.shots.push({
          castId,
          techniqueId: techId,
          effectKind: spec.effectKind,
          quality: q,
          isCounter,
          isCrit,
          basic: false,
          delay,
          age: 0,
          x: this.player.x,
          y: this.player.y,
          tx: this.boss.x,
          ty: this.boss.y,
          angle,
          speed,
          r: resolved.size * qCfg.size,
          range: resolved.range,
          travel: 0,
          damage: perEffectDmg,
          breakAmount: perEffectBreak,
          knockbackBreakMult: resolved.knockbackBreakMult,
          bouncesLeft: resolved.bounces,
          legIndex: 0,
          hitLegs: new Set(),
          hitOut: false,
          hitBack: false,
          returning: false,
          way: [{ x: this.player.x, y: this.player.y }],
        });
      }
    }

    if (this.practice && this.guideTarget === techId && this.practiceDoneTimer <= 0) {
      this.practiceDoneTimer = 0.5;
    }

    return {
      castId,
      techniqueId: techId,
      quality: q,
      isCounter,
      damage: totalCastDamage,
      breakBudget: totalCastBreak,
      hitstopSec: qCfg.hitstopSec,
    };
  }

  private say(msg: string, color = '#f5c978', sec = 1.2): void {
    this.notice = msg;
    this.noticeColor = color;
    this.noticeTime = sec;
  }

  gap(): number {
    return Math.max(0, dist(this.player, this.boss) - this.player.r - this.boss.r);
  }

  centerDist(): number {
    return dist(this.player, this.boss);
  }

  private sweptHitsBoss(x1: number, y1: number, x2: number, y2: number, r: number): boolean {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const lenSq = vx * vx + vy * vy || 1;
    const u = clamp(((this.boss.x - x1) * vx + (this.boss.y - y1) * vy) / lenSq, 0, 1);
    const closestX = x1 + u * vx;
    const closestY = y1 + u * vy;
    return Math.hypot(this.boss.x - closestX, this.boss.y - closestY) <= r + this.boss.r;
  }

  private applyDamageToBoss(
    dmg: number,
    breakAmount: number,
    quality: CastQuality,
    techId: TechniqueId,
    basic: boolean,
    events: BossSimulationEvents,
    isCrit = false
  ): void {
    if (this.mode === 'victory' || this.mode === 'defeat' || this.finishing) return;
    const qCfg = HYBRID_COMBAT_CONFIG.quality[quality];
    const actual = this.practice ? dmg : Math.min(this.boss.hp, dmg);
    if (!this.practice) {
      this.boss.hp -= actual;
      // Derive damage from remaining HP to avoid drift between two floating-point sums.
      this.damageDone = this.boss.maxHp - this.boss.hp;
    } else {
      this.damageDone += actual;
    }
    this.bossHitFlash = 0.14;
    this.lastHit = techId;
    this.combatStatsCounters.hits++;
    events.hitSkill = techId;
    events.hitDamage += actual;

    const spec = TECHNIQUE_CATALOG[techId];
    const kiGain = (basic ? 3 : spec?.kiGain ?? 9) * this.player.kiGain;
    this.player.ki = Math.min(this.ultimateSpec.kiCost, this.player.ki + kiGain);

    // Guard break accumulation (never accumulate while already broken)
    if (this.boss.brokenTimer <= 0 && breakAmount > 0) {
      this.boss.guard = Math.min(HYBRID_COMBAT_CONFIG.bossBreak.maxGuard, this.boss.guard + breakAmount);
      if (this.boss.guard >= HYBRID_COMBAT_CONFIG.bossBreak.maxGuard) {
        this.boss.guard = 0;
        this.boss.brokenTimer = HYBRID_COMBAT_CONFIG.bossBreak.brokenDurationSec;
        this.boss.fsm = 'VULNERABLE';
        this.telegraph = null;
        this.combatStatsCounters.breaks++;
        events.guardBroken = true;
        this.say('PHÁ THẾ! · Boss choáng', '#ffe8a0', 1.6);
        this.fx.push({ x: this.boss.x, y: this.boss.y, t: 0, maxT: 0.55, ring: true, color: '#ffe6a1' });
      }
    }

    if (!basic) {
      events.hitstopSec = Math.max(events.hitstopSec, qCfg.hitstopSec);
      events.shakeAmount = Math.max(events.shakeAmount, quality === 'perfect' ? 5 : quality === 'good' ? 2 : 0);
    }

    const fxR = basic ? 16 : quality === 'perfect' ? 58 : quality === 'good' ? 38 : 24;
    this.fx.push({
      x: this.boss.x,
      y: this.boss.y,
      t: 0,
      maxT: basic ? 0.18 : 0.36,
      blast: true,
      blastRadius: fxR,
      color: qCfg.color,
    });
    this.fx.push({
      x: this.boss.x + (this.rng() - 0.5) * 28,
      y: this.boss.y - 22,
      t: 0,
      maxT: 0.65,
      txt: `-${Math.round(actual)}${isCrit ? '!' : ''}`,
      color: qCfg.color,
    });

    if (!this.practice) {
      // Check Boss phase 2 transition & loot thresholds
      if (!this.phase2Triggered && this.boss.hp <= this.boss.maxHp * this.bossConfig.phase2HpRatio) {
        this.phase2Triggered = true;
        this.boss.phase = 2;
        events.phaseTransition = true;
      }
      for (const th of this.bossConfig.lootThresholds) {
        if (!this.claimedThresholds.has(th) && this.boss.hp > 0 && this.boss.hp <= this.boss.maxHp * th) {
          this.claimedThresholds.add(th);
          this.loot.push({ x: 180, y: 280, r: 16, threshold: th });
        }
      }
      if (this.boss.hp <= 0) {
        this.boss.hp = 0;
        this.triggerVictoryFinisher(events);
      }
    }
  }

  private triggerVictoryFinisher(events: BossSimulationEvents): void {
    if (this.finishing || this.outcomeReported) return;
    this.cancelCharge();
    this.shots = [];
    this.enemyShots = [];
    this.telegraph = null;
    if (this.finisherDurationSec <= 0) {
      this.mode = 'victory';
      this.outcomeReported = 'victory';
      events.outcome = 'victory';
    } else {
      this.finishing = true;
      this.finisherTimer = this.finisherDurationSec;
    }
  }

  private hurtPlayer(dmg: number, events: BossSimulationEvents): void {
    if (this.practice || this.mode !== 'combat' || this.finishing || this.player.invuln > 0) return;
    this.player.hp = Math.max(0, this.player.hp - dmg);
    this.player.invuln = 0.65;
    this.hitFlash = 0.2;
    events.shakeAmount = Math.max(events.shakeAmount, 5);
    this.say(`Trúng đòn Boss -${dmg}`, '#ff9285', 1.0);
    this.fx.push({ x: this.player.x, y: this.player.y - 18, t: 0, maxT: 0.65, txt: `-${dmg}`, color: '#ff8a77' });
    if (this.player.hp <= 0) {
      this.player.hp = 0;
      this.cancelCharge();
      this.shots = [];
      this.enemyShots = [];
      this.telegraph = null;
      this.mode = 'defeat';
      if (!this.outcomeReported) {
        this.outcomeReported = 'defeat';
        events.outcome = 'defeat';
      }
    }
  }

  castUltimate(): UltimateCastRecord | null {
    if (this.mode !== 'combat' || this.finishing) return null;
    if (this.player.ki < this.ultimateSpec.kiCost) return null;
    if (this.activeCast && !this.activeCast.resolved) return null;

    this.player.ki = 0;
    const dmg = computeUltimateDamage(
      this.ultimateSpec.id,
      this.player.power,
      this.combatStats.damageMult
    );
    const cast: UltimateCastRecord = {
      castId: `ult_${++this.castCounter}`,
      ultimateId: this.ultimateSpec.id,
      damage: dmg,
      resolved: false,
    };
    this.activeCast = cast;
    this.mode = 'cinematic';
    return cast;
  }

  resolveUltimate(castId: string): boolean {
    if (!this.activeCast || this.activeCast.castId !== castId || this.activeCast.resolved) {
      return false;
    }
    this.activeCast.resolved = true;
    const dmg = this.activeCast.damage;
    this.mode = 'combat';
    const dummyEvents: BossSimulationEvents = {
      lootPickedThreshold: null,
      practiceCompletedSkill: null,
      hitSkill: null,
      hitDamage: 0,
      hitstopSec: 0,
      shakeAmount: 0,
      ultimateCast: null,
      telegraphStarted: false,
      phaseTransition: false,
      guardBroken: false,
      outcome: null,
    };
    this.applyDamageToBoss(dmg, 35, 'perfect', this.player.activeTechniqueId, false, dummyEvents, false);
    this.activeCast = null;
    return true;
  }

  fireBasicShot(): void {
    if (this.mode !== 'combat' || this.charge.held || this.practice || this.nextBasicShot > 0) return;
    if (dist(this.player, this.boss) > 400) return;
    this.nextBasicShot = 0.85;
    const angle = Math.atan2(this.boss.y - this.player.y, this.boss.x - this.player.x);
    this.shots.push({
      castId: 0,
      techniqueId: 'tolo',
      effectKind: 'bolt',
      quality: 'normal',
      isCounter: false,
      isCrit: false,
      basic: true,
      delay: 0,
      age: 0,
      x: this.player.x,
      y: this.player.y,
      tx: this.boss.x,
      ty: this.boss.y,
      angle,
      speed: 380,
      r: 3,
      range: 400,
      travel: 0,
      damage: 4,
      breakAmount: 2,
      knockbackBreakMult: 1,
      bouncesLeft: 0,
      legIndex: 0,
      hitLegs: new Set(),
      hitOut: false,
      hitBack: false,
      returning: false,
      way: [],
    });
  }

  step(rawDt: number, input: BossInputVector): BossSimulationEvents {
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.05);
    const events: BossSimulationEvents = {
      lootPickedThreshold: null,
      practiceCompletedSkill: null,
      hitSkill: null,
      hitDamage: 0,
      hitstopSec: 0,
      shakeAmount: 0,
      ultimateCast: null,
      telegraphStarted: false,
      phaseTransition: false,
      guardBroken: false,
      outcome: null,
    };

    if (this.mode === 'paused' || this.mode === 'cinematic' || this.mode === 'victory' || this.mode === 'defeat') {
      return events;
    }

    this.clock += dt;
    this.noticeTime = Math.max(0, this.noticeTime - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.bossHitFlash = Math.max(0, this.bossHitFlash - dt);

    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < f.maxT);

    if (this.finishing) {
      this.finisherTimer -= dt;
      if (this.finisherTimer <= 0) {
        this.finishing = false;
        this.mode = 'victory';
        if (!this.outcomeReported) {
          this.outcomeReported = 'victory';
          events.outcome = 'victory';
        }
      }
      return events;
    }

    if (this.practice && this.practiceDoneTimer > 0) {
      this.practiceDoneTimer -= dt;
      if (this.practiceDoneTimer <= 0 && this.guideTarget) {
        events.practiceCompletedSkill = this.guideTarget;
        this.guideTarget = null;
      }
    }

    this.player.invuln = Math.max(0, this.player.invuln - dt);
    this.player.globalCooldown = Math.max(0, this.player.globalCooldown - dt);
    for (const key of Object.keys(this.player.cooldowns) as TechniqueId[]) {
      const rem = this.player.cooldowns[key] ?? 0;
      if (rem > 0) {
        this.player.cooldowns[key] = Math.max(0, rem - dt);
      }
    }
    this.nextBasicShot = Math.max(0, this.nextBasicShot - dt);

    if (this.charge.held && this.charge.ready) {
      this.charge.elapsed += dt;
    }

    // Movement (normalized vector, no diagonal speed boost)
    const mag = Math.hypot(input.moveX, input.moveY);
    if (mag > 0.01) {
      const nx = input.moveX / Math.max(1, mag);
      const ny = input.moveY / Math.max(1, mag);
      const moveScale = clamp(mag, 0, 1);
      this.player.x = clamp(
        this.player.x + nx * moveScale * this.player.speed * dt,
        ARENA_BOUNDS.minPlayerX,
        ARENA_BOUNDS.maxPlayerX
      );
      this.player.y = clamp(
        this.player.y + ny * moveScale * this.player.speed * dt,
        ARENA_BOUNDS.minPlayerY,
        ARENA_BOUNDS.maxPlayerY
      );
      this.player.anim += dt;
    }

    // Separate player from Boss body
    const minBodyDist = this.player.r + this.boss.r - 8;
    const bodyDist = dist(this.player, this.boss);
    if (bodyDist < minBodyDist) {
      const a = Math.atan2(this.player.y - this.boss.y, this.player.x - this.boss.x);
      this.player.x = clamp(this.boss.x + minBodyDist * Math.cos(a), ARENA_BOUNDS.minPlayerX, ARENA_BOUNDS.maxPlayerX);
      this.player.y = clamp(this.boss.y + minBodyDist * Math.sin(a), ARENA_BOUNDS.minPlayerY, ARENA_BOUNDS.maxPlayerY);
    }

    // Resolve rock collisions for player
    for (const rock of this.rocks) {
      const dRock = dist(this.player, rock);
      const minR = this.player.r + rock.r;
      if (dRock < minR && dRock > 0.001) {
        const a = Math.atan2(this.player.y - rock.y, this.player.x - rock.x);
        this.player.x = clamp(rock.x + minR * Math.cos(a), ARENA_BOUNDS.minPlayerX, ARENA_BOUNDS.maxPlayerX);
        this.player.y = clamp(rock.y + minR * Math.sin(a), ARENA_BOUNDS.minPlayerY, ARENA_BOUNDS.maxPlayerY);
      }
    }

    // Loot pickup
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const seal = this.loot[i];
      if (dist(this.player, seal) <= this.player.r + seal.r + 6) {
        this.loot.splice(i, 1);
        events.lootPickedThreshold = seal.threshold;
        this.mode = 'paused';
        this.cancelCharge();
        return events;
      }
    }

    if (this.autoBasicEnabled) this.fireBasicShot();

    // Boss AI
    if (!this.practice) {
      this.stepBossAi(dt, events);
    }

    // Hybrid effects update
    this.stepHybridEffects(dt, events);

    // Enemy projectiles update
    this.stepEnemyShots(dt, events);

    return events;
  }

  private stepBossAi(dt: number, events: BossSimulationEvents): void {
    if (this.boss.brokenTimer > 0) {
      this.boss.brokenTimer = Math.max(0, this.boss.brokenTimer - dt);
      if (this.boss.brokenTimer === 0) {
        this.boss.fsm = 'RECOVERY';
        this.boss.stateTimer = this.bossConfig.recoverySec;
        this.nextAttack = this.boss.phase === 2 ? this.bossConfig.attackCadencePhase2 : this.bossConfig.attackCadencePhase1;
      }
      return;
    }

    this.boss.stateTimer = Math.max(0, this.boss.stateTimer - dt);

    if (this.boss.fsm === 'IDLE') {
      // Approach player to prevent pure kiting
      const d = dist(this.player, this.boss);
      if (d > 75) {
        const a = Math.atan2(this.player.y - this.boss.y, this.player.x - this.boss.x);
        this.boss.x = clamp(this.boss.x + Math.cos(a) * this.bossConfig.moveSpeed * dt, 45, ARENA_WIDTH - 45);
        this.boss.y = clamp(this.boss.y + Math.sin(a) * this.bossConfig.moveSpeed * dt, 130, ARENA_HEIGHT - 95);
      }
      this.nextAttack -= dt;
      if (this.nextAttack <= 0) {
        const dur = this.boss.phase === 2 ? this.bossConfig.telegraphSecPhase2 : this.bossConfig.telegraphSecPhase1;
        const type = this.rng() < 0.55 ? 'circle' : 'fan';
        this.boss.fsm = 'TELEGRAPH';
        this.boss.stateTimer = dur;
        this.telegraph = {
          type,
          x: this.player.x,
          y: this.player.y,
          angle: Math.atan2(this.player.y - this.boss.y, this.player.x - this.boss.x),
          remaining: dur,
          duration: dur,
          phase: this.boss.phase,
        };
        events.telegraphStarted = true;
      }
    } else if (this.boss.fsm === 'TELEGRAPH') {
      if (this.telegraph) {
        this.telegraph.remaining = Math.max(0, this.telegraph.remaining - dt);
        if (this.telegraph.remaining <= 0) {
          this.executeBossAttack(this.telegraph, events);
          this.telegraph = null;
          this.boss.fsm = 'RECOVERY';
          this.boss.stateTimer = this.bossConfig.recoverySec;
        }
      } else {
        this.boss.fsm = 'IDLE';
      }
    } else if (this.boss.fsm === 'RECOVERY' || this.boss.fsm === 'VULNERABLE') {
      if (this.boss.stateTimer <= 0) {
        this.boss.fsm = 'IDLE';
        this.nextAttack = this.boss.phase === 2 ? this.bossConfig.attackCadencePhase2 : this.bossConfig.attackCadencePhase1;
      }
    }
  }

  private executeBossAttack(tel: BossTelegraph, events: BossSimulationEvents): void {
    if (tel.type === 'circle') {
      this.fx.push({ x: tel.x, y: tel.y, t: 0, maxT: 0.35, blast: true, blastRadius: this.bossConfig.circleRadius, color: '#f08070' });
      if (dist(this.player, { x: tel.x, y: tel.y }) <= this.bossConfig.circleRadius + this.player.r * 0.5) {
        this.hurtPlayer(this.bossConfig.circleDamage, events);
      }
    } else {
      const fanCount = tel.phase === 2 ? this.bossConfig.fanCountPhase2 : this.bossConfig.fanCountPhase1;
      const spread = 0.24;
      for (let i = 0; i < fanCount; i++) {
        const a = tel.angle + (i - (fanCount - 1) / 2) * spread;
        this.enemyShots.push({
          x: this.boss.x,
          y: this.boss.y,
          vx: Math.cos(a) * this.bossConfig.projectileSpeed,
          vy: Math.sin(a) * this.bossConfig.projectileSpeed,
          t: 0,
          damage: this.bossConfig.projectileDamage,
        });
      }
    }
  }

  private stepEnemyShots(dt: number, events: BossSimulationEvents): void {
    for (let i = this.enemyShots.length - 1; i >= 0; i--) {
      const es = this.enemyShots[i];
      es.x += es.vx * dt;
      es.y += es.vy * dt;
      es.t += dt;
      if (dist(es, this.player) <= this.player.r + 5) {
        this.hurtPlayer(es.damage, events);
        this.enemyShots.splice(i, 1);
        continue;
      }
      if (
        es.x < ARENA_BOUNDS.projMinX - 20 ||
        es.x > ARENA_BOUNDS.projMaxX + 20 ||
        es.y < ARENA_BOUNDS.projMinY - 20 ||
        es.y > ARENA_BOUNDS.projMaxY + 20 ||
        es.t > 5
      ) {
        this.enemyShots.splice(i, 1);
      }
    }
  }

  private stepHybridEffects(dt: number, events: BossSimulationEvents): void {
    for (const s of this.shots) {
      if (s.dead) continue;
      if (s.delay > 0) {
        s.delay -= dt;
        continue;
      }
      s.age += dt;

      if (s.effectKind === 'lightning') {
        this.fx.push({
          x: this.boss.x,
          y: this.boss.y,
          fromX: this.player.x,
          fromY: this.player.y,
          t: 0,
          maxT: 0.25,
          lightning: true,
          color: HYBRID_COMBAT_CONFIG.quality[s.quality].color,
        });
        if (dist(this.player, this.boss) <= s.range + 20) {
          this.applyDamageToBoss(s.damage, s.breakAmount, s.quality, s.techniqueId, s.basic, events, s.isCrit);
        } else {
          this.combatStatsCounters.miss++;
        }
        s.dead = true;
        continue;
      }

      if (s.effectKind === 'meteor' || s.effectKind === 'bomb') {
        const triggerDelay = s.effectKind === 'meteor'
          ? Math.max(HYBRID_COMBAT_CONFIG.caps.minDelaySec, 0.28)
          : Math.max(HYBRID_COMBAT_CONFIG.caps.minDelaySec, 0.6);
        if (s.age >= triggerDelay) {
          if (dist(this.boss, { x: s.tx, y: s.ty }) <= s.r + this.boss.r) {
            this.applyDamageToBoss(s.damage, s.breakAmount, s.quality, s.techniqueId, s.basic, events, s.isCrit);
          } else {
            this.combatStatsCounters.miss++;
          }
          this.fx.push({
            x: s.tx,
            y: s.ty,
            t: 0,
            maxT: 0.4,
            blast: true,
            blastRadius: s.r,
            color: HYBRID_COMBAT_CONFIG.quality[s.quality].color,
          });
          s.dead = true;
        }
        continue;
      }

      // Projectile movement
      const prevX = s.x;
      const prevY = s.y;

      if (s.effectKind === 'return' && s.returning) {
        s.angle = Math.atan2(this.player.y - s.y, this.player.x - s.x);
      } else if (s.effectKind === 'boomerang_arc' && !s.returning) {
        s.angle += 0.9 * dt;
      }

      const remaining = (s.effectKind === 'return' && s.returning) ? Infinity : Math.max(0, s.range - s.travel);
      const stepDist = Math.min(s.speed * dt, remaining);
      s.x += Math.cos(s.angle) * stepDist;
      s.y += Math.sin(s.angle) * stepDist;
      s.travel += stepDist;

      if (s.effectKind === 'return') {
        if (!s.returning && !s.hitOut && this.sweptHitsBoss(prevX, prevY, s.x, s.y, s.r)) {
          this.applyDamageToBoss(s.damage, s.breakAmount, s.quality, s.techniqueId, s.basic, events, s.isCrit);
          s.hitOut = true;
        }
        if (s.returning && !s.hitBack && this.sweptHitsBoss(prevX, prevY, s.x, s.y, s.r)) {
          this.applyDamageToBoss(s.damage, s.breakAmount, s.quality, s.techniqueId, s.basic, events, s.isCrit);
          s.hitBack = true;
        }
        if (!s.returning && s.travel >= s.range - 0.5) {
          s.returning = true;
        }
        if (s.returning && (dist(s, this.player) < 16 || s.age > 5.5)) {
          s.dead = true;
        }
      } else if (s.effectKind === 'boomerang_arc') {
        if (!s.hitOut && this.sweptHitsBoss(prevX, prevY, s.x, s.y, s.r)) {
          this.applyDamageToBoss(s.damage, s.breakAmount, s.quality, s.techniqueId, s.basic, events, s.isCrit);
          s.hitOut = true;
        }
        if (s.travel >= s.range - 0.5 || s.age > 3.0) {
          s.dead = true;
        }
      } else if (s.effectKind === 'ricochet') {
        if (!s.hitLegs.has(s.legIndex) && this.sweptHitsBoss(prevX, prevY, s.x, s.y, s.r)) {
          s.hitLegs.add(s.legIndex);
          this.applyDamageToBoss(s.damage, s.breakAmount, s.quality, s.techniqueId, s.basic, events, s.isCrit);
        }
        // Wall bounce check (corner bounce counts once per step)
        let bounced = false;
        if (s.x <= ARENA_BOUNDS.projMinX || s.x >= ARENA_BOUNDS.projMaxX) {
          if (s.bouncesLeft > 0) {
            s.x = clamp(s.x, ARENA_BOUNDS.projMinX, ARENA_BOUNDS.projMaxX);
            s.angle = Math.PI - s.angle;
            bounced = true;
          } else {
            s.dead = true;
          }
        }
        if (!s.dead && (s.y <= ARENA_BOUNDS.projMinY || s.y >= ARENA_BOUNDS.projMaxY)) {
          if (s.bouncesLeft > 0) {
            s.y = clamp(s.y, ARENA_BOUNDS.projMinY, ARENA_BOUNDS.projMaxY);
            s.angle = -s.angle;
            bounced = true;
          } else {
            s.dead = true;
          }
        }
        if (bounced) {
          s.bouncesLeft--;
          s.legIndex++;
        }
        if (s.travel >= s.range - 0.5) {
          s.dead = true;
        }
      } else {
        // bolt or bolt_break
        if (this.sweptHitsBoss(prevX, prevY, s.x, s.y, s.r)) {
          this.applyDamageToBoss(s.damage, s.breakAmount, s.quality, s.techniqueId, s.basic, events, s.isCrit);
          if (s.effectKind === 'bolt_break' && this.boss.brokenTimer <= 0) {
            // Slight knockback clamped inside arena
            const kb = 10 * s.knockbackBreakMult;
            this.boss.x = clamp(this.boss.x + Math.cos(s.angle) * kb, 45, ARENA_WIDTH - 45);
            this.boss.y = clamp(this.boss.y + Math.sin(s.angle) * kb, 130, ARENA_HEIGHT - 95);
          }
          s.dead = true;
        } else if (
          s.travel >= s.range - 0.5 ||
          s.x < ARENA_BOUNDS.projMinX - 30 ||
          s.x > ARENA_BOUNDS.projMaxX + 30 ||
          s.y < ARENA_BOUNDS.projMinY - 30 ||
          s.y > ARENA_BOUNDS.projMaxY + 30
        ) {
          s.dead = true;
        }
      }
    }
    this.shots = this.shots.filter((s) => !s.dead);
  }

  getHudSnapshot(): BossHudSnapshot {
    const activeTech = this.player.activeTechniqueId;
    const resolved = resolveTechniqueStats(
      activeTech,
      this.build,
      this.combatStats.damageMult,
      this.combatStats.cadenceMult
    );
    const d = this.centerDist();
    const inRange = d <= resolved.range;
    const isCounterWindow =
      d <= HYBRID_COMBAT_CONFIG.counter.meleeRangeWorld && this.isBossVulnerable();

    const skillStates: SkillHudEntry[] = this.player.loadout.map((id) => {
      const r = resolveTechniqueStats(id, this.build, this.combatStats.damageMult, this.combatStats.cadenceMult);
      const spec = TECHNIQUE_CATALOG[id] ?? TECHNIQUE_CATALOG.tolo;
      const cdRem = this.player.cooldowns[id] ?? 0;
      const status: SkillHudStatus =
        cdRem > 0
          ? 'COOLDOWN'
          : spec.castMode === 'AUTO_TARGET' && d > r.range
            ? 'TOO_FAR'
            : 'READY';
      return {
        id,
        status,
        cooldownRemaining: cdRem,
        cooldownTotal: r.cooldownSec,
        active: id === activeTech,
        range: r.range,
      };
    });

    const ultimateReady =
      this.mode === 'combat' &&
      !this.finishing &&
      this.player.ki >= this.ultimateSpec.kiCost;

    return {
      mode: this.mode,
      bossName: this.boss.name,
      bossHp: this.boss.hp,
      bossMaxHp: this.boss.maxHp,
      bossFsm: this.boss.fsm,
      bossPhase: this.boss.phase,
      bossGuard: this.boss.guard,
      bossBrokenSec: this.boss.brokenTimer,
      playerHp: this.player.hp,
      playerMaxHp: this.player.maxHp,
      ki: this.player.ki,
      gap: this.gap(),
      centerDist: d,
      activeSkillId: activeTech,
      nextSkillId: activeTech,
      skills: [...this.player.loadout],
      loadout: [...this.player.loadout],
      skillStates,
      globalCooldown: this.player.globalCooldown,
      globalCooldownTotal: this.player.globalCooldownTotal,
      inRange,
      isCounterWindow,
      chargeHeld: this.charge.held,
      chargeReady: this.charge.ready,
      chargeElapsed: this.charge.elapsed,
      chargeQuality: qualityAt(this.charge.elapsed),
      cooldowns: { ...this.player.cooldowns },
      ultimateReady,
      ultimateStatus: ultimateReady ? 'READY' : 'CHARGING',
      ultimateReason: ultimateReady ? null : 'Tích đủ 100 KI để tung Tuyệt kỹ',
      finishing: this.finishing,
      clockSec: this.clock,
      damageDone: this.damageDone,
      stats: { ...this.combatStatsCounters },
      practiceSkill: this.guideTarget,
      lastHitSkill: this.lastHit,
      notice: this.noticeTime > 0 ? this.notice : '',
      noticeColor: this.noticeColor,
    };
  }
}
