import type {
  BossConfig,
  BossId,
  CombatStats,
  RockObstacleDef,
  RunBuild,
  TechniqueId,
  TechniqueSpec,
  UltimateSpec,
} from '../contracts/adventure.types.ts';
import {
  createSeededRng,
  SPECIAL_TECHNIQUE_IDS,
  TECHNIQUE_CATALOG,
} from '../catalog/skills.ts';
import { computeUltimateDamage, getUltimateSpec } from '../catalog/ultimates.ts';

export const ARENA_WIDTH = 360;
export const ARENA_HEIGHT = 570;

export const ARENA_BOUNDS = {
  floorX: 13,
  floorY: 98,
  floorW: 334,
  floorH: 410,
  minPlayerX: 29,
  maxPlayerX: 331,
  minPlayerY: 112,
  maxPlayerY: 495,
  projMinX: 15,
  projMaxX: 345,
  projMinY: 100,
  projMaxY: 505,
} as const;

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
  pierce: boolean;
  homing: boolean;
  shotRange: number;
  skills: TechniqueId[];
  invuln: number;
  anim: number;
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
}

export interface ActiveSkillAction {
  id: TechniqueId;
  from: Point2D;
  goal: Point2D;
  elapsed: number;
  duration: number;
  angle: number;
}

export interface PlayerProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  damage: number;
  pierce: boolean;
  homing: boolean;
  way: Point2D[];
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
  ultimateCast: UltimateCastRecord | null;
  telegraphStarted: boolean;
  phaseTransition: boolean;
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
  playerHp: number;
  playerMaxHp: number;
  ki: number;
  gap: number;
  activeSkillId: TechniqueId | null;
  nextSkillId: TechniqueId | null;
  skills: TechniqueId[];
  skillStates: SkillHudEntry[];
  cooldowns: Partial<Record<TechniqueId, number>>;
  ultimateReady: boolean;
  ultimateStatus: UltimateHudStatus;
  ultimateReason: string | null;
  finishing: boolean;
  clockSec: number;
  damageDone: number;
  practiceSkill: TechniqueId | null;
  lastHitSkill: TechniqueId | null;
}

export interface BossSimulationOptions {
  boss: BossConfig;
  build: RunBuild;
  stats?: CombatStats;
  ultimateId?: string;
  seed?: number;
  claimedLootThresholds?: number[];
  finisherDurationSec?: number;
}

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

const dist = (a: Point2D, b: Point2D): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Pure, deterministic, DOM-free simulation for Boss Arena V2.1.
 * Owns player movement, circle/LOS collisions, Dijkstra homing routing,
 * LRU fair skill selection, Boss FSM, loot thresholds, practice mode,
 * and idempotent Ultimate cast/resolve.
 */
export class BossSimulation {
  readonly bossConfig: BossConfig;
  readonly rocks: readonly RockObstacleDef[];
  readonly ultimateSpec: UltimateSpec;

  mode: BossArenaMode = 'combat';
  player: BossPlayerState;
  boss: BossEntityState;
  shots: PlayerProjectile[] = [];
  enemyShots: EnemyProjectile[] = [];
  fx: ArenaFx[] = [];
  loot: LootSeal[] = [];
  claimedThresholds: Set<number>;

  clock = 0;
  damageDone = 0;
  nextAttack = 1.7;
  nextShot = 0.35;
  nextBasicShot = 0.35;
  telegraph: BossTelegraph | null = null;
  action: ActiveSkillAction | null = null;
  activeTech: TechniqueId | null = null;

  notice = '';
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

  private rng: () => number;
  private attackSeq = 0;
  private lastUsedSeq: Partial<Record<TechniqueId, number>> = {};
  private castSeq = 0;
  private statsDamageMult: number;
  private statsSpeedMult: number;
  private statsCadenceMult: number;

  constructor(options: BossSimulationOptions) {
    this.bossConfig = options.boss;
    this.rocks = options.boss.rocks.map((r) => ({ ...r }));
    this.ultimateSpec = getUltimateSpec(options.ultimateId ?? 'cuon360');
    this.rng = createSeededRng(options.seed ?? 1337);
    this.claimedThresholds = new Set(options.claimedLootThresholds ?? []);

    this.statsDamageMult = options.stats?.damageMult ?? 1;
    this.statsSpeedMult = options.stats?.speedMult ?? 1;
    this.statsCadenceMult = options.stats?.cadenceMult ?? 1;
    this.finisherDurationSec = options.finisherDurationSec ?? 0.85;

    this.player = this.createPlayerState(options.build);
    this.boss = this.createBossState(options.boss);
  }

  private createPlayerState(build: RunBuild): BossPlayerState {
    const skills: TechniqueId[] = [...build.techniques];
    if (!skills.includes('tolo')) skills.unshift('tolo');
    if (!skills.includes('shot')) skills.push('shot');

    return {
      x: 180,
      y: 452,
      r: 12,
      hp: Math.min(build.hp, build.maxHp),
      maxHp: build.maxHp,
      speed: 155 * build.moveMult * this.statsSpeedMult,
      power: build.powerMult * this.statsDamageMult,
      rate: build.rateMult * this.statsCadenceMult,
      kiGain: build.kiGainMult,
      ki: 0,
      pierce: build.pierce,
      homing: build.homing,
      shotRange: build.shotRange,
      skills,
      invuln: 0,
      anim: 0,
      cooldowns: {},
      lastSkill: null,
    };
  }

  private createBossState(cfg: BossConfig): BossEntityState {
    return {
      id: cfg.id,
      name: cfg.name,
      x: cfg.spawnX,
      y: cfg.spawnY,
      r: cfg.radius,
      hp: cfg.maxHp,
      maxHp: cfg.maxHp,
      fsm: 'IDLE',
      stateTimer: 0,
      phase: 1,
    };
  }

  syncBuild(build: RunBuild): void {
    const prevHp = this.player.hp;
    const prevMaxHp = this.player.maxHp;
    const hpDiff = build.hp - prevHp;
    const nextMaxHp = Math.max(prevMaxHp, build.maxHp);

    this.player.skills = [...build.techniques];
    if (!this.player.skills.includes('tolo')) this.player.skills.unshift('tolo');
    if (!this.player.skills.includes('shot')) this.player.skills.push('shot');

    this.player.speed = 155 * build.moveMult * this.statsSpeedMult;
    this.player.power = build.powerMult * this.statsDamageMult;
    this.player.rate = build.rateMult * this.statsCadenceMult;
    this.player.kiGain = build.kiGainMult;
    this.player.pierce = build.pierce;
    this.player.homing = build.homing;
    this.player.shotRange = build.shotRange;
    this.player.maxHp = nextMaxHp;
    if (hpDiff > 0) {
      this.player.hp = Math.min(nextMaxHp, build.hp);
    } else {
      this.player.hp = Math.min(nextMaxHp, this.player.hp);
    }
  }

  resetForRetry(climbingBuild: RunBuild, seed?: number): void {
    if (seed !== undefined) {
      this.rng = createSeededRng(seed);
    }
    this.player = this.createPlayerState(climbingBuild);
    this.boss = this.createBossState(this.bossConfig);
    this.shots = [];
    this.enemyShots = [];
    this.fx = [];
    this.loot = [];
    this.claimedThresholds.clear();
    this.clock = 0;
    this.damageDone = 0;
    this.nextAttack = 1.7;
    this.nextShot = 0.35;
    this.nextBasicShot = 0.35;
    this.telegraph = null;
    this.action = null;
    this.activeTech = null;
    this.notice = '';
    this.noticeTime = 0;
    this.lastHit = null;
    this.hitFlash = 0;
    this.bossHitFlash = 0;
    this.finishing = false;
    this.finisherTimer = 0;
    this.phase2Triggered = false;
    this.practice = false;
    this.guideTarget = null;
    this.practiceDoneTimer = 0;
    this.activeCast = null;
    this.lastUsedSeq = {};
    this.attackSeq = 0;
    this.mode = 'combat';
  }

  startPractice(skillId: TechniqueId): void {
    const spec = TECHNIQUE_CATALOG[skillId];
    this.practice = true;
    this.mode = 'practice';
    this.guideTarget = skillId;
    this.practiceDoneTimer = 0;
    this.player.x = this.boss.x;
    this.player.y = clamp(
      this.boss.y + this.player.r + this.boss.r + this.maxRange(skillId) + 35,
      ARENA_BOUNDS.minPlayerY,
      ARENA_BOUNDS.maxPlayerY
    );
    this.resolvePlayerCollisions();
    this.player.cooldowns = {};
    this.nextShot = 0;
    this.nextBasicShot = 0;
    this.action = null;
    this.activeTech = null;
    this.shots = [];
    this.enemyShots = [];
    this.fx = [];
    this.telegraph = null;
    this.notice = `${spec.name} • ${spec.activationMin}–${this.maxRange(skillId)}`;
    this.noticeTime = 2.5;
    this.lastHit = null;
    this.hitFlash = 0;
    this.bossHitFlash = 0;
    this.finishing = false;
    this.finisherTimer = 0;
    this.phase2Triggered = false;
  }

  beginCombat(): void {
    this.practice = false;
    this.mode = 'combat';
    this.guideTarget = null;
    this.practiceDoneTimer = 0;
    this.player.x = 180;
    this.player.y = 452;
    this.player.cooldowns = {};
    this.player.ki = 0;
    this.player.invuln = 0;
    this.boss.fsm = 'IDLE';
    this.boss.stateTimer = 0;
    this.action = null;
    this.activeTech = null;
    this.lastHit = null;
    this.hitFlash = 0;
    this.bossHitFlash = 0;
    this.finishing = false;
    this.finisherTimer = 0;
    this.phase2Triggered = false;
    this.nextShot = 0.35;
    this.nextBasicShot = 0.35;
    this.nextAttack = 1.7;
    this.telegraph = null;
    this.shots = [];
    this.enemyShots = [];
    this.fx = [];
    this.notice = 'Tiến vào tầm kỹ thuật, rồi thả tay';
    this.noticeTime = 3;
  }

  gap(): number {
    return Math.max(0, dist(this.player, this.boss) - this.player.r - this.boss.r);
  }

  maxRange(id: TechniqueId): number {
    return id === 'shot' ? this.player.shotRange : TECHNIQUE_CATALOG[id].activationMax;
  }

  inActivationBand(id: TechniqueId, d = this.gap()): boolean {
    const spec = TECHNIQUE_CATALOG[id];
    return d >= spec.activationMin && d <= this.maxRange(id);
  }

  inImpactBand(id: TechniqueId, d = this.gap()): boolean {
    const spec = TECHNIQUE_CATALOG[id];
    const maxR = id === 'shot' ? this.player.shotRange : spec.impactMax;
    return d >= spec.impactMin && d <= maxR;
  }

  blocked(a: Point2D, z: Point2D, pad = 1): RockObstacleDef | undefined {
    const dx = z.x - a.x;
    const dy = z.y - a.y;
    const dd = dx * dx + dy * dy || 1;
    return this.rocks.find((o) => {
      const t = clamp(((o.x - a.x) * dx + (o.y - a.y) * dy) / dd, 0, 1);
      return Math.hypot(a.x + dx * t - o.x, a.y + dy * t - o.y) < o.r + pad;
    });
  }

  route(a: Point2D, z: Point2D): Point2D[] | null {
    if (!this.blocked(a, z, 5)) return [];

    const candidates: Point2D[] = [];
    for (const o of this.rocks) {
      for (let i = 0; i < 16; i += 1) {
        const angle = (i * Math.PI) / 8;
        const rr = o.r + 19;
        const q: Point2D = {
          x: o.x + Math.cos(angle) * rr,
          y: o.y + Math.sin(angle) * rr,
        };
        if (
          q.x > 17 &&
          q.x < 343 &&
          q.y > 104 &&
          q.y < 502 &&
          !this.rocks.some((r) => dist(q, r) < r.r + 7)
        ) {
          candidates.push(q);
        }
      }
    }

    const nodes: Point2D[] = [a, ...candidates, z];
    const n = nodes.length;
    const ds = new Array<number>(n).fill(Infinity);
    const prev = new Array<number>(n).fill(-1);
    const seen = new Set<number>();
    ds[0] = 0;

    for (let i = 0; i < n; i += 1) {
      let u = -1;
      for (let j = 0; j < n; j += 1) {
        if (!seen.has(j) && (u < 0 || ds[j] < ds[u])) u = j;
      }
      if (u < 0 || !Number.isFinite(ds[u])) break;
      if (u === n - 1) break;
      seen.add(u);

      for (let j = 0; j < n; j += 1) {
        if (j !== u && !seen.has(j) && !this.blocked(nodes[u], nodes[j], 7)) {
          const d = ds[u] + dist(nodes[u], nodes[j]);
          if (d < ds[j]) {
            ds[j] = d;
            prev[j] = u;
          }
        }
      }
    }

    if (!Number.isFinite(ds[n - 1])) return null;
    const path: Point2D[] = [];
    let cur = n - 1;
    while (prev[cur] > 0) {
      cur = prev[cur];
      path.unshift(nodes[cur]);
    }
    return path;
  }

  /**
   * Fair LRU/round-robin skill selector:
   * 1. Ready special skills in activation band & LOS -> least-recently-used.
   * 2. Fallback to 'tolo' if in band & LOS.
   * 3. Fallback to 'shot' if in band & (LOS or pierce or homing route exists).
   * 4. null if no valid skill.
   */
  selectSkill(d = this.gap()): TechniqueId | null {
    if (this.practice) {
      if (!this.guideTarget) return null;
      return this.inActivationBand(this.guideTarget, d) &&
        (!this.blocked(this.player, this.boss, 12) ||
          (this.guideTarget === 'shot' &&
            (this.player.pierce ||
              (this.player.homing && this.route(this.player, this.boss) !== null))))
        ? this.guideTarget
        : null;
    }

    const ownedSpecials = this.player.skills.filter((id) =>
      (SPECIAL_TECHNIQUE_IDS as readonly string[]).includes(id)
    );
    const eligible = ownedSpecials.filter(
      (id) =>
        this.inActivationBand(id, d) &&
        !((this.player.cooldowns[id] ?? 0) > 0) &&
        !this.blocked(this.player, this.boss, 12)
    );

    if (eligible.length > 0) {
      let best = eligible[0];
      let bestSeq = this.lastUsedSeq[best] ?? 0;
      for (let i = 1; i < eligible.length; i += 1) {
        const candidate = eligible[i];
        const seq = this.lastUsedSeq[candidate] ?? 0;
        if (seq < bestSeq) {
          best = candidate;
          bestSeq = seq;
        }
      }
      return best;
    }

    if (this.inActivationBand('tolo', d) && !this.blocked(this.player, this.boss, 12)) {
      return 'tolo';
    }

    if (this.canFireBasicShot(d)) {
      return 'shot';
    }

    return null;
  }

  private canFireBasicShot(d = this.gap()): boolean {
    return this.inActivationBand('shot', d) &&
      (!this.blocked(this.player, this.boss, 3) || this.player.pierce ||
        (this.player.homing && this.route(this.player, this.boss) !== null));
  }

  canCastUltimate(): { ok: boolean; reason: string | null } {
    if (this.mode !== 'combat' || this.practice) {
      return { ok: false, reason: 'not_in_combat' };
    }
    if (this.action) {
      return { ok: false, reason: 'busy' };
    }
    if (this.player.ki < this.ultimateSpec.kiCost) {
      return { ok: false, reason: 'insufficient_ki' };
    }
    const d = this.gap();
    if (d < this.ultimateSpec.gapMin || d > this.ultimateSpec.gapMax) {
      return {
        ok: false,
        reason: `Cần tầm ${this.ultimateSpec.gapMin}–${this.ultimateSpec.gapMax}`,
      };
    }
    if (this.ultimateSpec.requiresLos && this.blocked(this.player, this.boss, 12)) {
      return { ok: false, reason: 'Bị vật cản chắn đường' };
    }
    return { ok: true, reason: null };
  }

  castUltimate(): UltimateCastRecord | null {
    const check = this.canCastUltimate();
    if (!check.ok) {
      if (this.player.ki >= this.ultimateSpec.kiCost && check.reason) {
        this.notice = `${this.ultimateSpec.name}: ${check.reason}`;
        this.noticeTime = 2;
      }
      return null;
    }

    this.player.ki = Math.max(0, this.player.ki - this.ultimateSpec.kiCost);
    const damage = computeUltimateDamage(this.ultimateSpec.id, this.player.power, 1);
    const record: UltimateCastRecord = {
      castId: `ult_${++this.castSeq}`,
      ultimateId: this.ultimateSpec.id,
      damage,
      resolved: false,
    };
    this.activeCast = record;
    this.action = null;
    this.activeTech = null;
    this.mode = 'cinematic';
    return record;
  }

  /**
   * Idempotent Ultimate resolve: applies damage exactly once per castId.
   */
  resolveUltimate(castId?: string): boolean {
    if (!this.activeCast || this.activeCast.resolved) {
      return false;
    }
    if (castId && this.activeCast.castId !== castId) {
      return false;
    }

    this.activeCast.resolved = true;
    const damage = this.activeCast.damage;
    if (this.mode === 'cinematic') {
      this.mode = 'combat';
    }
    this.player.invuln = Math.max(this.player.invuln, 0.35);
    this.fx.push({ x: this.player.x, y: this.player.y, t: 0.65, maxT: 0.65, ring: true });
    this.notice = `${this.ultimateSpec.name.toUpperCase()}!`;
    this.noticeTime = 2;
    this.applyHitToBoss(damage, 0, null);
    return true;
  }

  step(dt: number, input: BossInputVector): BossSimulationEvents {
    const events: BossSimulationEvents = {
      lootPickedThreshold: null,
      practiceCompletedSkill: null,
      hitSkill: null,
      hitDamage: 0,
      ultimateCast: null,
      telegraphStarted: false,
      phaseTransition: false,
      outcome: null,
    };

    if (this.mode !== 'combat' && this.mode !== 'practice') {
      return events;
    }

    if (this.finishing) {
      this.finisherTimer = Math.max(0, this.finisherTimer - dt);
      this.bossHitFlash = Math.max(0, this.bossHitFlash - dt);
      this.tickFx(dt);
      if (this.finisherTimer <= 0) {
        this.finishing = false;
        this.mode = 'victory';
        events.outcome = 'victory';
      }
      return events;
    }

    if (this.practice && this.practiceDoneTimer > 0) {
      this.practiceDoneTimer -= dt;
      this.tickFx(dt);
      if (this.practiceDoneTimer <= 0) {
        this.practiceDoneTimer = 0;
        events.practiceCompletedSkill = this.guideTarget;
      }
      return events;
    }

    if (!this.practice) {
      this.clock += dt;
    }

    this.noticeTime -= dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.bossHitFlash = Math.max(0, this.bossHitFlash - dt);
    this.player.invuln = Math.max(0, this.player.invuln - dt);
    this.player.anim = Math.max(0, this.player.anim - dt);
    for (const id of Object.keys(this.player.cooldowns) as TechniqueId[]) {
      const cd = this.player.cooldowns[id] ?? 0;
      this.player.cooldowns[id] = Math.max(0, cd - dt);
    }

    const mag = Math.hypot(input.moveX, input.moveY);
    if (mag > 0.12) {
      // Movement cancels melee wind-up; ranged attacks can fire while moving.
      if (this.action) {
        this.action = null;
        this.activeTech = null;
      }
      const scale = Math.max(1, mag);
      this.movePlayer(dt, input.moveX / scale, input.moveY / scale);
    } else if (this.action) {
      this.advanceSkill(dt, events);
    }

    this.nextShot -= dt;
    this.nextBasicShot -= dt;
    if (!this.action && !this.finishing && (this.mode === 'combat' || this.mode === 'practice')) {
      const selected = mag <= 0.12 ? this.selectSkill() : null;
      if (selected && selected !== 'shot' && this.nextShot <= 0) {
        this.beginSkill(selected);
      } else if (
        this.nextBasicShot <= 0 && this.canFireBasicShot() &&
        (!this.practice || this.guideTarget === 'shot')
      ) {
        this.beginSkill('shot');
      }
    }

    if (this.practice) {
      this.tickFx(dt);
      return events;
    }

    this.updatePlayerProjectiles(dt, events);
    if (this.mode !== 'combat') {
      return events;
    }

    this.updateBossFsm(dt, events);
    this.updateEnemyProjectiles(dt, events);
    if (this.mode !== 'combat') {
      return events;
    }

    this.tickFx(dt);

    const picked = this.loot.find((seal) => dist(this.player, seal) < 28);
    if (picked) {
      this.loot = this.loot.filter((seal) => seal !== picked);
      events.lootPickedThreshold = picked.threshold;
    }

    return events;
  }

  private movePlayer(dt: number, dirX: number, dirY: number): void {
    this.player.x = clamp(
      this.player.x + dirX * dt * this.player.speed,
      ARENA_BOUNDS.minPlayerX,
      ARENA_BOUNDS.maxPlayerX
    );
    this.player.y = clamp(
      this.player.y + dirY * dt * this.player.speed,
      ARENA_BOUNDS.minPlayerY,
      ARENA_BOUNDS.maxPlayerY
    );
    this.resolvePlayerCollisions();
  }

  private resolvePlayerCollisions(): void {
    const obstacles: Array<{ x: number; y: number; r: number }> = [
      ...this.rocks,
      this.boss,
    ];
    for (const o of obstacles) {
      const d = Math.hypot(this.player.x - o.x, this.player.y - o.y);
      const minR = this.player.r + o.r;
      if (d < minR) {
        const nx = d > 1e-6 ? (this.player.x - o.x) / d : 0;
        const ny = d > 1e-6 ? (this.player.y - o.y) / d : 1;
        this.player.x = o.x + nx * minR;
        this.player.y = o.y + ny * minR;
      }
    }
    this.player.x = clamp(
      this.player.x,
      ARENA_BOUNDS.minPlayerX,
      ARENA_BOUNDS.maxPlayerX
    );
    this.player.y = clamp(
      this.player.y,
      ARENA_BOUNDS.minPlayerY,
      ARENA_BOUNDS.maxPlayerY
    );
  }

  private beginSkill(id: TechniqueId): void {
    const spec: TechniqueSpec = TECHNIQUE_CATALOG[id];
    if (id === 'shot') {
      this.nextBasicShot = spec.rate * this.player.rate;
    } else {
      this.nextShot = spec.rate * this.player.rate;
    }
    this.player.anim = 0.23;
    this.activeTech = id;
    this.player.lastSkill = id;
    this.lastUsedSeq[id] = ++this.attackSeq;

    if (spec.cooldown > 0) {
      this.player.cooldowns[id] = spec.cooldown;
    }

    const angle = Math.atan2(
      this.boss.y - this.player.y,
      this.boss.x - this.player.x
    );

    if (id === 'shot') {
      const way =
        this.player.homing && !this.player.pierce
          ? this.route(this.player, this.boss)
          : null;
      this.shots.push({
        x: this.player.x,
        y: this.player.y,
        vx: Math.cos(angle) * 320,
        vy: Math.sin(angle) * 320,
        t: 4,
        damage: spec.damage * this.player.power * (this.player.homing ? 0.85 : 1),
        pierce: this.player.pierce,
        homing: this.player.homing,
        way: way ?? [],
      });
      return;
    }

    const d = this.gap();
    const stepDist = Math.min(spec.step, Math.max(0, d - 38));
    const goal: Point2D = {
      x: this.player.x + Math.cos(angle) * stepDist,
      y: this.player.y + Math.sin(angle) * stepDist,
    };

    if (stepDist > 0 && this.blocked(this.player, goal, this.player.r + 2)) {
      return;
    }

    this.action = {
      id,
      from: { x: this.player.x, y: this.player.y },
      goal,
      elapsed: 0,
      duration: id === 'slide' ? 0.23 : 0.16,
      angle,
    };
    this.notice = spec.name;
    this.noticeTime = 0.65;
  }

  private advanceSkill(dt: number, events: BossSimulationEvents): void {
    const a = this.action;
    if (!a) return;

    const spec = TECHNIQUE_CATALOG[a.id];
    a.elapsed += dt;
    const q = Math.min(1, a.elapsed / a.duration);
    const ease = 1 - (1 - q) ** 2;

    this.player.x = a.from.x + (a.goal.x - a.from.x) * ease;
    this.player.y = a.from.y + (a.goal.y - a.from.y) * ease;
    this.resolvePlayerCollisions();

    if (q >= 1) {
      this.action = null;
      this.activeTech = null;
      this.player.anim = 0.18;

      const d = this.gap();
      if (this.inImpactBand(a.id, d) && !this.blocked(this.player, this.boss, 12)) {
        this.fx.push({
          x: this.player.x,
          y: this.player.y,
          t: 0.55,
          maxT: 0.55,
          slash: true,
          angle: a.angle,
          color: spec.color,
          id: a.id,
        });
        const dmg = spec.damage * this.player.power;
        this.applyHitToBoss(dmg, spec.kiGain, a.id, events);
      }
    }
  }

  private updatePlayerProjectiles(
    dt: number,
    events: BossSimulationEvents
  ): void {
    for (const s of this.shots) {
      if (s.homing && !s.pierce) {
        if (s.way.length > 0 && dist(s, s.way[0]) < 11) {
          s.way.shift();
        }
        const target = s.way[0] ?? this.boss;
        const a = Math.atan2(target.y - s.y, target.x - s.x);
        s.vx = Math.cos(a) * 320;
        s.vy = Math.sin(a) * 320;
      }

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.t -= dt;

      if (!s.pierce && this.rocks.some((o) => dist(s, o) < o.r + 3)) {
        s.t = 0;
      } else if (dist(s, this.boss) < this.boss.r + 4) {
        s.t = 0;
        this.applyHitToBoss(s.damage, TECHNIQUE_CATALOG.shot.kiGain, 'shot', events);
        if (this.mode !== 'combat') break;
      }
    }
    this.shots = this.shots.filter((s) => s.t > 0);
  }

  private updateBossFsm(dt: number, events: BossSimulationEvents): void {
    const cfg = this.bossConfig;
    const phase: 1 | 2 = this.boss.hp / this.boss.maxHp < cfg.phase2HpRatio ? 2 : 1;
    if (phase === 2 && !this.phase2Triggered) {
      this.phase2Triggered = true;
      events.phaseTransition = true;
      this.fx.push({
        x: this.boss.x,
        y: this.boss.y,
        t: 0.7,
        maxT: 0.7,
        ring: true,
      });
      this.notice = `${this.boss.name}: CUỒNG NỘ GIAI ĐOẠN 2!`;
      this.noticeTime = 2;
    }
    this.boss.phase = phase;

    switch (this.boss.fsm) {
      case 'IDLE': {
        // Gentle arena positioning during IDLE
        const d = this.gap();
        if (d > 110 && cfg.moveSpeed > 0) {
          const angle = Math.atan2(
            this.player.y - this.boss.y,
            this.player.x - this.boss.x
          );
          this.boss.x = clamp(
            this.boss.x + Math.cos(angle) * cfg.moveSpeed * 0.45 * dt,
            60,
            300
          );
          this.boss.y = clamp(
            this.boss.y + Math.sin(angle) * cfg.moveSpeed * 0.45 * dt,
            132,
            260
          );
          for (const o of this.rocks) {
            const rd = dist(this.boss, o);
            const minR = this.boss.r + o.r + 4;
            if (rd < minR) {
              this.boss.x = o.x + ((this.boss.x - o.x) / (rd || 1)) * minR;
              this.boss.y = o.y + ((this.boss.y - o.y) / (rd || 1)) * minR;
            }
          }
        }

        this.nextAttack -= dt;
        if (this.nextAttack <= 0) {
          const type: 'circle' | 'fan' = this.rng() < 0.5 ? 'circle' : 'fan';
          const teleSec =
            phase === 2 ? cfg.telegraphSecPhase2 : cfg.telegraphSecPhase1;
          this.telegraph = {
            type,
            x: this.player.x,
            y: this.player.y,
            angle: Math.atan2(
              this.player.y - this.boss.y,
              this.player.x - this.boss.x
            ),
            remaining: teleSec,
            duration: teleSec,
            phase,
          };
          this.boss.fsm = 'TELEGRAPH';
          events.telegraphStarted = true;
        }
        break;
      }

      case 'TELEGRAPH': {
        if (!this.telegraph) {
          this.boss.fsm = 'IDLE';
          break;
        }
        this.telegraph.remaining -= dt;
        if (this.telegraph.remaining <= 0) {
          this.boss.fsm = 'ATTACK';
          this.executeBossAttack(this.telegraph, events);
          this.telegraph = null;
          this.boss.fsm = 'RECOVERY';
          this.boss.stateTimer = cfg.recoverySec;
        }
        break;
      }

      case 'ATTACK': {
        this.boss.fsm = 'RECOVERY';
        this.boss.stateTimer = cfg.recoverySec;
        break;
      }

      case 'RECOVERY': {
        this.boss.stateTimer -= dt;
        if (this.boss.stateTimer <= 0) {
          this.boss.fsm = 'VULNERABLE';
          this.boss.stateTimer = cfg.vulnerableSec;
        }
        break;
      }

      case 'VULNERABLE': {
        this.boss.stateTimer -= dt;
        if (this.boss.stateTimer <= 0) {
          const cadence =
            phase === 2 ? cfg.attackCadencePhase2 : cfg.attackCadencePhase1;
          this.nextAttack = Math.max(
            0.45,
            cadence - cfg.recoverySec - cfg.vulnerableSec
          );
          this.boss.fsm = 'IDLE';
        }
        break;
      }
    }
  }

  private executeBossAttack(tele: BossTelegraph, events: BossSimulationEvents): void {
    const cfg = this.bossConfig;
    if (tele.type === 'circle') {
      this.fx.push({
        x: tele.x,
        y: tele.y,
        t: 0.45,
        maxT: 0.45,
        blast: true,
        blastRadius: cfg.circleRadius,
      });
      if (dist(this.player, tele) < cfg.circleRadius + this.player.r) {
        this.hurtPlayer(cfg.circleDamage, events);
      }
    } else {
      const n = tele.phase === 2 ? cfg.fanCountPhase2 : cfg.fanCountPhase1;
      for (let i = 0; i < n; i += 1) {
        const a = tele.angle + (i - (n - 1) / 2) * 0.23;
        this.enemyShots.push({
          x: this.boss.x,
          y: this.boss.y,
          vx: Math.cos(a) * cfg.projectileSpeed,
          vy: Math.sin(a) * cfg.projectileSpeed,
          t: 4,
          damage: cfg.projectileDamage,
        });
      }
    }
  }

  private updateEnemyProjectiles(
    dt: number,
    events: BossSimulationEvents
  ): void {
    for (const s of this.enemyShots) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.t -= dt;

      if (
        s.x < ARENA_BOUNDS.projMinX ||
        s.x > ARENA_BOUNDS.projMaxX ||
        s.y < ARENA_BOUNDS.projMinY ||
        s.y > ARENA_BOUNDS.projMaxY ||
        this.rocks.some((o) => dist(s, o) < o.r + 5)
      ) {
        s.t = 0;
      } else if (dist(s, this.player) < this.player.r + 5) {
        this.hurtPlayer(s.damage, events);
        s.t = 0;
        if (this.mode !== 'combat') break;
      }
    }
    this.enemyShots = this.enemyShots.filter((s) => s.t > 0);
  }

  private applyHitToBoss(
    rawDamage: number,
    baseEnergy: number,
    skillId: TechniqueId | null,
    events?: BossSimulationEvents
  ): void {
    if (this.practice) {
      if (skillId && skillId === this.guideTarget) {
        this.practiceDoneTimer = 0.85;
        this.lastHit = skillId;
        this.hitFlash = 1.35;
        if (events) {
          events.hitSkill = skillId;
        }
      }
      return;
    }

    if (skillId) {
      this.lastHit = skillId;
      this.hitFlash = 1.35;
    }

    const dealt = Math.min(this.boss.hp, rawDamage);
    this.boss.hp -= dealt;
    this.damageDone += dealt;
    this.bossHitFlash = 0.14;

    if (baseEnergy > 0) {
      this.player.ki = Math.min(100, this.player.ki + baseEnergy * this.player.kiGain);
    }

    if (events) {
      events.hitSkill = skillId;
      events.hitDamage += dealt;
    }

    this.fx.push({
      x: this.boss.x + (this.rng() - 0.5) * 28,
      y: this.boss.y - 35,
      t: 0.65,
      maxT: 0.65,
      txt: `-${Math.round(dealt)}`,
      color: '#ffe0a0',
    });

    for (const threshold of this.bossConfig.lootThresholds) {
      if (
        this.boss.hp > 0 &&
        this.boss.hp / this.boss.maxHp <= threshold &&
        !this.claimedThresholds.has(threshold)
      ) {
        this.claimedThresholds.add(threshold);
        const spawnX = threshold > 0.5 ? 112 : 248;
        const spawnY = 390;
        this.loot.push({ x: spawnX, y: spawnY, r: 13, threshold });
      }
    }

    if (this.boss.hp <= 0) {
      this.boss.hp = 0;
      this.action = null;
      this.activeTech = null;
      this.telegraph = null;
      this.enemyShots = [];
      this.shots = [];
      if (this.finisherDurationSec > 0) {
        this.finishing = true;
        this.finisherTimer = this.finisherDurationSec;
        this.fx.push({
          x: this.boss.x,
          y: this.boss.y,
          t: this.finisherDurationSec,
          maxT: this.finisherDurationSec,
          ring: true,
        });
      } else {
        this.mode = 'victory';
        if (events) events.outcome = 'victory';
      }
    }
  }

  private hurtPlayer(damage: number, events: BossSimulationEvents): void {
    if (this.player.invuln > 0 || this.practice) return;
    this.player.hp = Math.max(0, this.player.hp - damage);
    this.player.invuln = 0.85;
    this.fx.push({
      x: this.player.x,
      y: this.player.y - 24,
      t: 0.6,
      maxT: 0.6,
      txt: `-${damage}`,
      color: '#ff8b79',
    });
    if (this.player.hp <= 0) {
      this.action = null;
      this.activeTech = null;
      this.mode = 'defeat';
      events.outcome = 'defeat';
    }
  }

  private tickFx(dt: number): void {
    for (const f of this.fx) {
      f.t -= dt;
    }
    this.fx = this.fx.filter((f) => f.t > 0);
  }

  getHudSnapshot(): BossHudSnapshot {
    const d = this.gap();
    const ult = this.canCastUltimate();
    const ultimateStatus: UltimateHudStatus =
      this.player.ki < this.ultimateSpec.kiCost
        ? 'CHARGING'
        : ult.ok
          ? 'READY'
          : ult.reason === 'Bị vật cản chắn đường'
            ? 'BLOCKED'
            : 'OUT_OF_RANGE';

    const skillStates: SkillHudEntry[] = this.player.skills.map((id) => {
      const spec = TECHNIQUE_CATALOG[id];
      const cd = this.player.cooldowns[id] ?? 0;
      const maxR = this.maxRange(id);
      const pad = id === 'shot' ? 3 : 12;
      const isBlocked =
        Boolean(this.blocked(this.player, this.boss, pad)) &&
        !(id === 'shot' && (this.player.pierce || (this.player.homing && this.route(this.player, this.boss) !== null)));

      let status: SkillHudStatus = 'READY';
      if (cd > 0) {
        status = 'COOLDOWN';
      } else if (isBlocked) {
        status = 'BLOCKED';
      } else if (d < spec.activationMin) {
        status = 'TOO_CLOSE';
      } else if (d > maxR) {
        status = 'TOO_FAR';
      }

      return {
        id,
        status,
        cooldownRemaining: cd,
        cooldownTotal: spec.cooldown,
        active: this.activeTech === id,
      };
    });

    return {
      mode: this.mode,
      bossName: this.boss.name,
      bossHp: this.boss.hp,
      bossMaxHp: this.boss.maxHp,
      bossFsm: this.boss.fsm,
      bossPhase: this.boss.phase,
      playerHp: this.player.hp,
      playerMaxHp: this.player.maxHp,
      ki: this.player.ki,
      gap: d,
      activeSkillId: this.activeTech,
      nextSkillId: this.selectSkill(d),
      skills: [...this.player.skills],
      skillStates,
      cooldowns: { ...this.player.cooldowns },
      ultimateReady: ult.ok,
      ultimateStatus,
      ultimateReason: ult.reason,
      finishing: this.finishing,
      clockSec: this.clock,
      damageDone: this.damageDone,
      practiceSkill: this.practice ? this.guideTarget : null,
      lastHitSkill: this.lastHit,
    };
  }
}
