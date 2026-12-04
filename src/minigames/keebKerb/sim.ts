import { SCREEN_WIDTH, type LevelDefinition } from './levels';
import { TUNING } from './gameKit';
import { abilityOfChar, type Ability } from './abilities';

/**
 * **The Adventures of Keeb-Kerb, as numbers** — everything that happens in a
 * level, with no three.js, no DOM and no clock of its own.
 *
 * The game steps it at a fixed {@link STEP} from whatever the frame's `dt` was,
 * so it plays the same at 30, 60 or 120 frames a second, and `check:keeb-kerb`
 * can drive it in Node a thousand times faster than real time and get the same
 * answer every run. The view (`view.ts`) only ever reads it.
 *
 * World units are metres, one tile each. `x` runs right, `y` runs **up** from
 * the bottom of the level; a level's top row is its ceiling.
 */

/** The fixed simulation step, seconds. */
export const STEP = 1 / 120;

// ------------------------------------------------------------------ tuning

/** Keeb-Kerb's collision box. A little under a tile, so one-tile gaps fit. */
export const HERO_WIDTH = 0.8;
export const HERO_HEIGHT = 0.9;

// Every feel number lives in `tuning.ts`, so a tweak is one line there.
const WALK_SPEED = TUNING.walkSpeed;
const PUFF_SPEED = TUNING.puffSpeed;
const GROUND_ACCEL = TUNING.groundAccel;
const AIR_ACCEL = TUNING.airAccel;
const GRAVITY = TUNING.gravity;
const JUMP_SPEED = TUNING.jumpSpeed;
const MAX_FALL = TUNING.maxFall;
const PUFF_GRAVITY = TUNING.puffGravity;
const PUFF_MAX_FALL = TUNING.puffMaxFall;
const FLAP_SPEED = TUNING.flapSpeed;
const FLAP_COOLDOWN = TUNING.flapCooldown;
const COYOTE = TUNING.coyote;
const JUMP_BUFFER = TUNING.jumpBuffer;

const INHALE_REACH = TUNING.inhaleReach;
const INHALE_HEIGHT = TUNING.inhaleHeight;
const INHALE_PULL = TUNING.inhalePull;
const SWALLOW_DISTANCE = TUNING.swallowDistance;

const STAR_SPEED = TUNING.starSpeed;
const STAR_LIFE = TUNING.starLife;
const STAR_RADIUS = TUNING.starRadius;
const PUFF_SHOT_SPEED = TUNING.puffShotSpeed;
const PUFF_SHOT_LIFE = TUNING.puffShotLife;

/** A creature's collision box: shape, not feel, so it stays here. */
const ENEMY_WIDTH = 0.8;
const ENEMY_HEIGHT = 0.75;
const WALKER_SPEED = TUNING.walkerSpeed;
const FLYER_BOB = TUNING.flyerBob;
const FLYER_DRIFT = TUNING.flyerDrift;
const ENEMY_RESPAWN = TUNING.enemyRespawn;
const RESPAWN_CLEARANCE = TUNING.respawnClearance;

const BUMP_SPEED_X = TUNING.bumpSpeedX;
const BUMP_SPEED_Y = TUNING.bumpSpeedY;
const BUMP_TIME = TUNING.bumpTime;

const FALL_DEPTH = TUNING.fallDepth;
const BUBBLE_TIME = TUNING.bubbleTime;

// ------------------------------------------------------------------ input

/** The game's controls, boiled down. Built by `controls.ts`; the check builds its own. */
export interface KeebInput {
  /** -1, 0 or 1. */
  readonly move: number;
  /** Jump / flap button held. */
  readonly jump: boolean;
  /** Inhale / spit button held. */
  readonly action: boolean;
  /** Down: swallows what she is holding in her cheeks. Optional, like `drop`. */
  readonly down?: boolean;
  /** Drop the ability held. Optional: a harness that never drops can leave it out. */
  readonly drop?: boolean;
}

export const NO_INPUT: KeebInput = { move: 0, jump: false, action: false, down: false, drop: false };

// ------------------------------------------------------------------ state

export const TILE_EMPTY = 0;
export const TILE_SOLID = 1;
export const TILE_ONE_WAY = 2;
export const TILE_STAR = 3;

export type DecorKind = 'tree' | 'bush' | 'flower';

export interface Decor {
  readonly kind: DecorKind;
  readonly x: number;
  readonly y: number;
}

export interface Berry {
  readonly x: number;
  readonly y: number;
  taken: boolean;
}

export interface Checkpoint {
  readonly x: number;
  readonly y: number;
  reached: boolean;
}

export type EnemyKind = 'walker' | 'flyer';
export type EnemyState = 'alive' | 'pulled' | 'gone';

export interface Enemy {
  readonly kind: EnemyKind;
  readonly homeX: number;
  readonly homeY: number;
  x: number;
  /** Bottom of the enemy. */
  y: number;
  vx: number;
  vy: number;
  state: EnemyState;
  /** Seconds until a `gone` enemy may come back. */
  respawn: number;
  /** Seconds of dizziness after being let go mid-inhale. */
  dizzy: number;
  /** Seconds since it was born, for the bob and the wobble. */
  age: number;
  /** The copy ability it carries, or null for a plain one. */
  readonly ability: Ability | null;
  /** A Boinker hops; this counts down to its next hop. */
  hop: number;
}

export type ShotKind = 'star' | 'puff' | 'bubble';

export interface Shot {
  kind: ShotKind;
  x: number;
  y: number;
  vx: number;
  life: number;
  active: boolean;
}

export interface Hero {
  x: number;
  /** Feet. */
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  onGround: boolean;
  puffed: boolean;
  /**
   * Holding a creature in her cheeks: X spits it as a star, Down swallows it
   * (and gives her its ability, if it carries one).
   */
  full: boolean;
  /** The ability of the creature in her cheeks, or null for a plain one. */
  mouthful: Ability | null;
  inhaling: boolean;
  /** Seconds since the ground was last under her (for coyote time). */
  airTime: number;
  /** Seconds since jump was last pressed but not yet used. */
  jumpBuffer: number;
  flapCooldown: number;
  /** Seconds of blinking after a bump. */
  bumped: number;
  /** Seconds left in the bubble that carries her back after a fall. */
  bubble: number;
  /** True while jump is held and the jump has not been cut short. */
  rising: boolean;
  /** The copy ability she has, or null. */
  ability: Ability | null;
  /** Seconds the action button has been held, for hold-to-inhale with an ability. */
  actionHeld: number;
  /**
   * With an ability, a press is armed to use it when it is let go — unless it
   * is held long enough to become an inhale. Using it on the press would pop
   * the very creature she meant to inhale.
   */
  abilityArmed: boolean;
  /** Seconds left of a Spark zap or a Leaf spin. */
  abilityTime: number;
  abilityCooldown: number;
  /** Boing: plunging down in a stomp. */
  stomping: boolean;
}

/** A dropped ability, popped out as a star to inhale again. One at a time. */
export interface DroppedAbility {
  active: boolean;
  ability: Ability;
  x: number;
  /** Bottom of the star. */
  y: number;
  vx: number;
  vy: number;
  life: number;
  pulled: boolean;
}

export type SimEventKind =
  | 'jump'
  | 'flap'
  | 'puff'
  | 'land'
  | 'inhale'
  | 'swallow'
  | 'spit'
  | 'exhale'
  | 'pop'
  | 'block'
  | 'berry'
  | 'checkpoint'
  | 'bump'
  | 'fall'
  | 'goal'
  | 'gain'
  | 'gulp'
  | 'drop'
  | 'blow'
  | 'zap'
  | 'spin'
  | 'boing'
  | 'stomp'
  | 'shock';

export interface SimEvent {
  readonly kind: SimEventKind;
  readonly x: number;
  readonly y: number;
  /** For 'gain', 'gulp' and 'drop': which ability (a plain gulp has none). */
  readonly ability?: Ability;
}

export interface Level {
  readonly definition: LevelDefinition;
  readonly width: number;
  readonly height: number;
  /** Row-major from the **bottom** row: `tiles[ty * width + tx]`. */
  readonly tiles: Uint8Array;
  readonly start: { readonly x: number; readonly y: number };
  readonly goal: { readonly x: number; readonly y: number };
  readonly berries: readonly Berry[];
  readonly checkpoints: readonly Checkpoint[];
  readonly enemies: readonly Enemy[];
  readonly decor: readonly Decor[];
  /** Every star block's tile, so the view can draw them one by one and take each away. */
  readonly starBlocks: readonly { readonly tx: number; readonly ty: number }[];
}

export interface Sim {
  readonly level: Level;
  readonly hero: Hero;
  readonly shots: readonly Shot[];
  readonly dropped: DroppedAbility;
  /** Where she comes back to after a fall: the last flag touched. */
  respawnX: number;
  respawnY: number;
  /** True from the step she reaches the goal. Nothing moves her after that. */
  won: boolean;
  /** Berries collected this visit to the level. */
  berries: number;
  /** Enemies popped, for the celebration. */
  pops: number;
  /** Seconds played. */
  time: number;
  /** Everything that happened during the last {@link stepSim}. Cleared at its start. */
  readonly events: SimEvent[];
  /** Jump and action as they were last step, for the press edges. */
  previousJump: boolean;
  previousAction: boolean;
  previousDrop: boolean;
  previousDown: boolean;
}

// ------------------------------------------------------------------ parsing

/**
 * Turns a level's screens into tiles and things.
 *
 * Throws on a malformed level — a screen of the wrong width, no start, no
 * goal — so a typo is found by the first check rather than by a child.
 */
export function parseLevel(definition: LevelDefinition): Level {
  const screens = definition.screens;
  if (screens.length === 0) throw new Error(`keeb-kerb level '${definition.id}': no screens`);
  const height = screens[0]!.length;
  const width = screens.length * SCREEN_WIDTH;
  for (const [index, screen] of screens.entries()) {
    if (screen.length !== height) {
      throw new Error(`keeb-kerb level '${definition.id}' screen ${index}: ${screen.length} rows, expected ${height}`);
    }
    for (const [row, line] of screen.entries()) {
      if (line.length !== SCREEN_WIDTH) {
        throw new Error(
          `keeb-kerb level '${definition.id}' screen ${index} row ${row}: ${line.length} wide, expected ${SCREEN_WIDTH}`,
        );
      }
    }
  }

  const tiles = new Uint8Array(width * height);
  const berries: Berry[] = [];
  const checkpoints: Checkpoint[] = [];
  const enemies: Enemy[] = [];
  const decor: Decor[] = [];
  const starBlocks: { tx: number; ty: number }[] = [];
  let start: { x: number; y: number } | null = null;
  let goal: { x: number; y: number } | null = null;

  for (let row = 0; row < height; row++) {
    const ty = height - 1 - row;
    for (let tx = 0; tx < width; tx++) {
      const screen = screens[Math.floor(tx / SCREEN_WIDTH)]!;
      const char = screen[row]![tx % SCREEN_WIDTH]!;
      const cx = tx + 0.5;
      switch (char) {
        case '#':
          tiles[ty * width + tx] = TILE_SOLID;
          break;
        case '=':
          tiles[ty * width + tx] = TILE_ONE_WAY;
          break;
        case '*':
          tiles[ty * width + tx] = TILE_STAR;
          starBlocks.push({ tx, ty });
          break;
        case 'S':
          start = { x: cx, y: ty };
          checkpoints.push({ x: cx, y: ty, reached: true });
          break;
        case 'c':
          checkpoints.push({ x: cx, y: ty, reached: false });
          break;
        case 'G':
          goal = { x: cx, y: ty };
          break;
        case 'o':
          berries.push({ x: cx, y: ty + 0.5, taken: false });
          break;
        case 'e':
        case 'F':
        case 'u':
        case 'z':
        case 'l':
        case 'k': {
          // Plain Mumbles and Flutters, and the creatures that carry an
          // ability: Bubbo, Zippit and Boinker walk, Leafling flies.
          const ability = abilityOfChar(char);
          const walks = char !== 'F' && char !== 'l';
          enemies.push({
            kind: walks ? 'walker' : 'flyer',
            homeX: cx,
            homeY: ty,
            x: cx,
            y: ty,
            vx: walks ? -WALKER_SPEED : 0,
            vy: 0,
            state: 'alive',
            respawn: 0,
            dizzy: 0,
            age: (tx * 0.37) % 2,
            ability,
            hop: ability === 'boing' ? TUNING.hopEvery * ((tx * 0.29) % 1) : 0,
          });
          break;
        }
        case 't':
          decor.push({ kind: 'tree', x: cx, y: ty });
          break;
        case 'b':
          decor.push({ kind: 'bush', x: cx, y: ty });
          break;
        case 'f':
          decor.push({ kind: 'flower', x: cx, y: ty });
          break;
        case ' ':
          break;
        default:
          throw new Error(`keeb-kerb level '${definition.id}': unknown tile '${char}' at column ${tx}, row ${row}`);
      }
    }
  }
  if (!start) throw new Error(`keeb-kerb level '${definition.id}': no start (S)`);
  // The start first, then the flags left to right — not the order the rows
  // were read in, which put a flag written higher up ahead of the start.
  checkpoints.sort((a, b) => (a.reached === b.reached ? a.x - b.x : a.reached ? -1 : 1));
  if (!goal) throw new Error(`keeb-kerb level '${definition.id}': no goal (G)`);
  // Settle anything drawn floating over ground onto it: decorations and walkers
  // stand on the first solid tile below where they were written.
  const level: Level = { definition, width, height, tiles, start, goal, berries, checkpoints, enemies, decor, starBlocks };
  for (const item of decor) (item as { y: number }).y = groundBelow(level, item.x, item.y);
  for (const enemy of enemies) {
    if (enemy.kind !== 'walker') continue;
    const y = groundBelow(level, enemy.x, enemy.y);
    (enemy as { homeY: number }).homeY = y;
    enemy.y = y;
  }
  return level;
}

/** The top of the first tile you would stand on, at or below `y`. The level's floor if there is none. */
function groundBelow(level: Level, x: number, y: number): number {
  const tx = Math.floor(x);
  for (let ty = Math.min(level.height - 1, Math.floor(y)); ty >= 0; ty--) {
    const tile = tileAt(level, tx, ty);
    if (tile !== TILE_EMPTY && ty + 1 <= y + 1e-6) return ty + 1;
  }
  return y;
}

export function tileAt(level: Level, tx: number, ty: number): number {
  // The sides are walls; above the top is a ceiling; below the bottom is open.
  if (tx < 0 || tx >= level.width) return TILE_SOLID;
  if (ty >= level.height) return TILE_SOLID;
  if (ty < 0) return TILE_EMPTY;
  return level.tiles[ty * level.width + tx]!;
}

function isSolid(tile: number): boolean {
  return tile === TILE_SOLID || tile === TILE_STAR;
}

// ------------------------------------------------------------------ setup

export function createSim(definition: LevelDefinition): Sim {
  const level = parseLevel(definition);
  const shots: Shot[] = [];
  for (let i = 0; i < 4; i++) shots.push({ kind: 'star', x: 0, y: 0, vx: 0, life: 0, active: false });
  return {
    level,
    hero: {
      x: level.start.x,
      y: level.start.y,
      vx: 0,
      vy: 0,
      facing: 1,
      onGround: true,
      puffed: false,
      full: false,
      mouthful: null,
      inhaling: false,
      airTime: 0,
      jumpBuffer: 0,
      flapCooldown: 0,
      bumped: 0,
      bubble: 0,
      rising: false,
      ability: null,
      actionHeld: 0,
      abilityArmed: false,
      abilityTime: 0,
      abilityCooldown: 0,
      stomping: false,
    },
    shots,
    dropped: { active: false, ability: 'bubble', x: 0, y: 0, vx: 0, vy: 0, life: 0, pulled: false },
    respawnX: level.start.x,
    respawnY: level.start.y,
    won: false,
    berries: 0,
    pops: 0,
    time: 0,
    events: [],
    previousJump: false,
    previousAction: false,
    previousDrop: false,
    previousDown: false,
  };
}

// ------------------------------------------------------------------ step

/** Advances the level by exactly one {@link STEP}. */
export function stepSim(sim: Sim, input: KeebInput): void {
  sim.events.length = 0;
  const dt = STEP;
  sim.time += dt;
  const jumpPressed = input.jump && !sim.previousJump;
  const actionPressed = input.action && !sim.previousAction;
  const dropPressed = (input.drop ?? false) && !sim.previousDrop;
  const downPressed = (input.down ?? false) && !sim.previousDown;
  const actionReleased = !input.action && sim.previousAction;
  sim.previousJump = input.jump;
  sim.previousAction = input.action;
  sim.previousDrop = input.drop ?? false;
  sim.previousDown = input.down ?? false;

  updateEnemies(sim, dt);
  updateShots(sim, dt);
  updateDropped(sim, dt);
  if (!sim.won) updateHero(sim, input, { jumpPressed, actionPressed, actionReleased, dropPressed, downPressed }, dt);
  else settleWinner(sim, dt);
}

function emit(sim: Sim, kind: SimEventKind, x: number, y: number, ability?: Ability): void {
  sim.events.push(ability ? { kind, x, y, ability } : { kind, x, y });
}

interface Edges {
  readonly jumpPressed: boolean;
  readonly actionPressed: boolean;
  readonly actionReleased: boolean;
  readonly dropPressed: boolean;
  readonly downPressed: boolean;
}

function updateHero(sim: Sim, input: KeebInput, edges: Edges, dt: number): void {
  const { jumpPressed, actionPressed, actionReleased, dropPressed, downPressed } = edges;
  const hero = sim.hero;
  const level = sim.level;

  // ---- the bubble home after a fall: she is carried, not controlled.
  if (hero.bubble > 0) {
    hero.bubble -= dt;
    if (hero.bubble <= 0) {
      hero.bubble = 0;
      hero.x = sim.respawnX;
      hero.y = sim.respawnY;
      hero.vx = 0;
      hero.vy = 0;
      hero.puffed = false;
      hero.inhaling = false;
      hero.stomping = false;
      hero.abilityTime = 0;
      hero.onGround = true;
      hero.bumped = 0.6;
    }
    return;
  }

  if (hero.bumped > 0) hero.bumped = Math.max(0, hero.bumped - dt);
  if (hero.flapCooldown > 0) hero.flapCooldown = Math.max(0, hero.flapCooldown - dt);
  if (hero.abilityCooldown > 0) hero.abilityCooldown = Math.max(0, hero.abilityCooldown - dt);
  if (hero.abilityTime > 0) hero.abilityTime = Math.max(0, hero.abilityTime - dt);
  hero.actionHeld = input.action ? hero.actionHeld + dt : 0;

  // ---- dropping an ability: it pops out as a star, to inhale again.
  if (dropPressed && hero.ability) dropAbility(sim);
  // ---- Down with a creature in her cheeks: gulp. Only now does she get its ability.
  if (downPressed && hero.full) gulp(sim);
  hero.jumpBuffer = jumpPressed ? JUMP_BUFFER : Math.max(0, hero.jumpBuffer - dt);
  hero.airTime = hero.onGround ? 0 : hero.airTime + dt;

  if (input.move !== 0) hero.facing = input.move > 0 ? 1 : -1;

  // ---- the action button: inhale, spit, or let the air out.
  if (hero.puffed && actionPressed) {
    hero.puffed = false;
    fireShot(sim, 'puff');
    emit(sim, 'exhale', hero.x, hero.y + HERO_HEIGHT * 0.5);
  } else if (hero.full && actionPressed) {
    hero.full = false;
    hero.mouthful = null;
    fireShot(sim, 'star');
    emit(sim, 'spit', hero.x, hero.y + HERO_HEIGHT * 0.5);
  } else if (hero.ability && actionPressed && !hero.inhaling) {
    hero.abilityArmed = true;
  }
  // With an ability, a tap uses it — on the let-go — and holding on inhales.
  if (hero.abilityArmed && actionReleased) {
    hero.abilityArmed = false;
    useAbility(sim);
  }
  // An inhale starts on a fresh press and lasts while the button is held — so
  // holding on after a spit does not swallow the next thing by accident.
  if (!hero.inhaling) {
    const ready = !hero.puffed && !hero.full;
    const fresh = actionPressed && !hero.ability && !actionPressedSpent(sim, actionPressed);
    const held = hero.abilityArmed && input.action && hero.actionHeld >= TUNING.holdToInhale;
    if (held) hero.abilityArmed = false;
    if (ready && (fresh || held)) {
      hero.inhaling = true;
      emit(sim, 'inhale', hero.x, hero.y);
    }
  } else if (!input.action || hero.puffed || hero.full) {
    hero.inhaling = false;
    releasePulled(sim);
  }

  // ---- walking. Standing still to inhale, the way the genre does it.
  const spinning = hero.ability === 'leaf' && hero.abilityTime > 0;
  const speed = hero.puffed ? PUFF_SPEED : WALK_SPEED;
  const target = hero.inhaling ? 0 : input.move * speed;
  const accel = hero.onGround ? GROUND_ACCEL : AIR_ACCEL;
  if (spinning) hero.vx = hero.facing * TUNING.leafSpeed;
  else hero.vx = approach(hero.vx, target, accel * dt);

  // ---- jumping and floating.
  const canJump = hero.onGround || hero.airTime < COYOTE;
  if (hero.jumpBuffer > 0 && canJump && !hero.puffed && !hero.inhaling) {
    hero.vy = JUMP_SPEED;
    hero.onGround = false;
    hero.airTime = COYOTE;
    hero.jumpBuffer = 0;
    hero.rising = true;
    emit(sim, 'jump', hero.x, hero.y);
  } else if (jumpPressed && !hero.onGround && !hero.full && !hero.inhaling && !hero.stomping && hero.flapCooldown === 0) {
    if (!hero.puffed) emit(sim, 'puff', hero.x, hero.y);
    hero.puffed = true;
    hero.rising = false;
    hero.vy = Math.max(hero.vy, FLAP_SPEED);
    hero.flapCooldown = FLAP_COOLDOWN;
    hero.jumpBuffer = 0;
    emit(sim, 'flap', hero.x, hero.y);
  }
  // A short tap is a short hop: let go early and the rise is cut.
  if (hero.rising && !input.jump && hero.vy > 0) {
    hero.vy *= 0.5;
    hero.rising = false;
  }
  if (hero.vy <= 0) hero.rising = false;

  const gravity = (hero.puffed ? PUFF_GRAVITY : GRAVITY) * (spinning ? TUNING.leafGravity : 1);
  const maxFall = hero.stomping ? TUNING.stompSpeed : hero.puffed ? PUFF_MAX_FALL : MAX_FALL;
  hero.vy = Math.max(-maxFall, hero.vy - gravity * dt);

  // ---- move and collide, one axis at a time.
  moveX(level, hero, hero.vx * dt);
  const wasOnGround = hero.onGround;
  hero.onGround = moveY(level, hero, hero.vy * dt);
  if (hero.onGround && hero.stomping) {
    // Boing's stomp lands: the ground shakes, and she bounces back up.
    hero.stomping = false;
    shake(sim, hero.x, hero.y);
    hero.vy = JUMP_SPEED * TUNING.stompBounce;
    hero.onGround = false;
    hero.rising = false;
  }
  if (hero.ability === 'spark' && hero.abilityTime > 0) {
    popWithin(sim, hero.x, hero.y + HERO_HEIGHT / 2, TUNING.sparkRadius, TUNING.sparkRadius);
    breakStarBlocksWithin(sim, hero.x, hero.y + HERO_HEIGHT / 2, TUNING.sparkRadius * 0.75);
  }
  if (hero.onGround) {
    if (!wasOnGround) emit(sim, 'land', hero.x, hero.y);
    hero.vy = 0;
    hero.rising = false;
    if (hero.puffed) {
      // Landing lets the air out with a little puff — no button to remember.
      hero.puffed = false;
      emit(sim, 'exhale', hero.x, hero.y + HERO_HEIGHT * 0.5);
    }
  }

  if (hero.inhaling) pullEnemies(sim, dt);
  if (hero.inhaling) pullDropped(sim, dt);
  if (!hero.inhaling) sim.dropped.pulled = false;
  touchThings(sim);

  if (hero.y < -FALL_DEPTH) {
    hero.bubble = BUBBLE_TIME;
    hero.full = false;
    hero.mouthful = null;
    hero.inhaling = false;
    hero.stomping = false;
    hero.abilityTime = 0;
    releasePulled(sim);
    emit(sim, 'fall', hero.x, hero.y);
  }
}

// ------------------------------------------------------------------ abilities

/** X with an ability: blow a bubble, zap, spin, or bounce and stomp. */
function useAbility(sim: Sim): void {
  const hero = sim.hero;
  if (!hero.ability || hero.abilityCooldown > 0) return;
  const mouthY = hero.y + HERO_HEIGHT * 0.5;
  switch (hero.ability) {
    case 'bubble':
      fireShot(sim, 'bubble');
      hero.abilityCooldown = TUNING.bubbleCooldown;
      emit(sim, 'blow', hero.x + hero.facing * 0.5, mouthY);
      break;
    case 'spark':
      hero.abilityTime = TUNING.sparkTime;
      hero.abilityCooldown = TUNING.sparkCooldown;
      emit(sim, 'zap', hero.x, mouthY);
      break;
    case 'leaf':
      hero.abilityTime = TUNING.leafTime;
      hero.abilityCooldown = TUNING.leafTime + TUNING.leafCooldown;
      hero.puffed = false;
      hero.vy = Math.max(hero.vy, TUNING.leafLift);
      emit(sim, 'spin', hero.x, mouthY);
      break;
    case 'boing':
      hero.abilityCooldown = 0.2;
      if (hero.onGround || hero.airTime < COYOTE) {
        hero.vy = JUMP_SPEED * TUNING.boingJump;
        hero.onGround = false;
        hero.airTime = COYOTE;
        hero.rising = false;
        emit(sim, 'boing', hero.x, hero.y);
      } else {
        hero.stomping = true;
        hero.puffed = false;
        hero.rising = false;
        hero.vy = -TUNING.stompSpeed;
        emit(sim, 'stomp', hero.x, hero.y);
      }
      break;
  }
}

/** Down while full: the creature in her cheeks goes down, and its ability (if any) is hers. */
function gulp(sim: Sim): void {
  const hero = sim.hero;
  const ability = hero.mouthful;
  hero.full = false;
  hero.mouthful = null;
  emit(sim, 'gulp', hero.x, hero.y + HERO_HEIGHT * 0.5, ability ?? undefined);
  if (ability) gainAbility(sim, ability);
}

/** She gains an ability; one she already had pops out as a star, to swap back if she likes. */
function gainAbility(sim: Sim, ability: Ability): void {
  const hero = sim.hero;
  if (hero.ability && hero.ability !== ability) dropAbility(sim);
  hero.ability = ability;
  hero.abilityTime = 0;
  // Ready at once: it arrives on Down, so no press of X is in flight to misfire.
  hero.abilityCooldown = 0;
  hero.abilityArmed = false;
  emit(sim, 'gain', hero.x, hero.y + HERO_HEIGHT * 0.5, ability);
}

/** Lets an ability go: it pops out behind her as a bouncing star. */
function dropAbility(sim: Sim): void {
  const hero = sim.hero;
  if (!hero.ability) return;
  const dropped = sim.dropped;
  dropped.active = true;
  dropped.ability = hero.ability;
  dropped.x = hero.x - hero.facing * 0.3;
  dropped.y = hero.y + 0.3;
  dropped.vx = -hero.facing * 2.2;
  dropped.vy = 6;
  dropped.life = TUNING.droppedLife;
  dropped.pulled = false;
  emit(sim, 'drop', hero.x, hero.y + HERO_HEIGHT * 0.5, hero.ability);
  hero.ability = null;
  hero.abilityTime = 0;
  hero.stomping = false;
}

/** The dropped star: bounces, waits, and fades if nobody wants it. */
function updateDropped(sim: Sim, dt: number): void {
  const dropped = sim.dropped;
  if (!dropped.active || dropped.pulled) return;
  dropped.life -= dt;
  if (dropped.life <= 0 || dropped.y < -FALL_DEPTH) {
    dropped.active = false;
    return;
  }
  dropped.vy = Math.max(-MAX_FALL, dropped.vy - GRAVITY * 0.5 * dt);
  if (moveX(sim.level, dropped, dropped.vx * dt, 0.6, 0.6)) dropped.vx = -dropped.vx;
  const falling = dropped.vy;
  if (moveY(sim.level, dropped, dropped.vy * dt, 0.6, 0.6)) {
    dropped.vy = falling < -1.5 ? -falling * TUNING.droppedBounce : 0;
    dropped.vx *= 0.7;
  }
}

/** Boing's stomp lands: everything close is popped and star blocks crack. */
function shake(sim: Sim, x: number, y: number): void {
  emit(sim, 'shock', x, y);
  popWithin(sim, x, y + 0.4, TUNING.shockRadius, 1.6);
  breakStarBlocksWithin(sim, x, y - 0.5, 1.6);
}

/** Pops every creature whose middle is within `rx` across and `ry` up or down. */
function popWithin(sim: Sim, x: number, y: number, rx: number, ry: number): void {
  for (const enemy of sim.level.enemies) {
    if (enemy.state !== 'alive') continue;
    if (Math.abs(enemy.x - x) < rx && Math.abs(enemy.y + ENEMY_HEIGHT / 2 - y) < ry) popEnemy(sim, enemy);
  }
}

/** Breaks every star block whose middle is within `radius`. */
function breakStarBlocksWithin(sim: Sim, x: number, y: number, radius: number): void {
  const level = sim.level;
  const reach = Math.ceil(radius) + 1;
  for (let ty = Math.floor(y) - reach; ty <= Math.floor(y) + reach; ty++) {
    for (let tx = Math.floor(x) - reach; tx <= Math.floor(x) + reach; tx++) {
      if (tileAt(level, tx, ty) !== TILE_STAR) continue;
      if (Math.hypot(tx + 0.5 - x, ty + 0.5 - y) > radius) continue;
      level.tiles[ty * level.width + tx] = TILE_EMPTY;
      emit(sim, 'block', tx + 0.5, ty + 0.5);
    }
  }
}

/**
 * True on the step a press of the action button was spent on a spit or an
 * exhale, so the same press does not also start an inhale.
 */
function actionPressedSpent(sim: Sim, actionPressed: boolean): boolean {
  return actionPressed && sim.events.some((event) => event.kind === 'spit' || event.kind === 'exhale');
}

/** After the goal: let her fall to the ground and stand there for the celebration. */
function settleWinner(sim: Sim, dt: number): void {
  const hero = sim.hero;
  hero.vx = approach(hero.vx, 0, GROUND_ACCEL * dt);
  hero.inhaling = false;
  const gravity = hero.puffed ? PUFF_GRAVITY : GRAVITY;
  hero.vy = Math.max(hero.puffed ? -PUFF_MAX_FALL : -MAX_FALL, hero.vy - gravity * dt);
  moveX(sim.level, hero, hero.vx * dt);
  hero.onGround = moveY(sim.level, hero, hero.vy * dt);
  if (hero.onGround) {
    hero.vy = 0;
    hero.puffed = false;
  }
}

function approach(value: number, target: number, amount: number): number {
  if (value < target) return Math.min(target, value + amount);
  return Math.max(target, value - amount);
}

/** Moves a box (centre `x`, feet `y`) along x, stopping at solid tiles. */
function moveX(level: Level, body: { x: number; y: number; vx: number }, dx: number, width = HERO_WIDTH, height = HERO_HEIGHT): boolean {
  if (dx === 0) return false;
  const half = width / 2;
  let x = body.x + dx;
  const bottom = Math.floor(body.y + 0.001);
  const top = Math.floor(body.y + height - 0.001);
  const edge = dx > 0 ? x + half : x - half;
  const tx = Math.floor(edge);
  for (let ty = bottom; ty <= top; ty++) {
    if (isSolid(tileAt(level, tx, ty))) {
      x = dx > 0 ? tx - half - 0.0001 : tx + 1 + half + 0.0001;
      body.x = x;
      body.vx = 0;
      return true;
    }
  }
  body.x = x;
  return false;
}

/** Moves a box along y. Returns true if it landed on something. */
function moveY(level: Level, body: { x: number; y: number; vy: number }, dy: number, width = HERO_WIDTH, height = HERO_HEIGHT): boolean {
  const half = width / 2;
  const left = Math.floor(body.x - half + 0.001);
  const right = Math.floor(body.x + half - 0.001);
  if (dy <= 0) {
    const from = body.y;
    const to = body.y + dy;
    // Every tile row whose top lies between where the feet were and where they are going.
    for (let ty = Math.floor(from - 0.0001); ty >= Math.floor(to); ty--) {
      const top = ty + 1;
      if (top > from + 0.0001 || top < to) continue;
      for (let tx = left; tx <= right; tx++) {
        const tile = tileAt(level, tx, ty);
        if (isSolid(tile) || tile === TILE_ONE_WAY) {
          body.y = top;
          return true;
        }
      }
    }
    body.y = to;
    return false;
  }
  const head = body.y + height + dy;
  const ty = Math.floor(head);
  for (let tx = left; tx <= right; tx++) {
    if (isSolid(tileAt(level, tx, ty))) {
      body.y = ty - height - 0.0001;
      body.vy = 0;
      return false;
    }
  }
  body.y += dy;
  return false;
}

function fireShot(sim: Sim, kind: ShotKind): void {
  const hero = sim.hero;
  const shot = sim.shots.find((candidate) => !candidate.active) ?? sim.shots[0]!;
  shot.kind = kind;
  shot.active = true;
  shot.x = hero.x + hero.facing * 0.5;
  shot.y = hero.y + HERO_HEIGHT * 0.5;
  shot.vx = hero.facing * (kind === 'star' ? STAR_SPEED : kind === 'bubble' ? TUNING.bubbleSpeed : PUFF_SHOT_SPEED);
  shot.life = kind === 'star' ? STAR_LIFE : kind === 'bubble' ? TUNING.bubbleLife : PUFF_SHOT_LIFE;
}

function updateShots(sim: Sim, dt: number): void {
  const level = sim.level;
  for (const shot of sim.shots) {
    if (!shot.active) continue;
    shot.life -= dt;
    shot.x += shot.vx * dt;
    if (shot.kind === 'bubble') shot.y += TUNING.bubbleRise * dt;
    if (shot.life <= 0) {
      shot.active = false;
      continue;
    }
    const tx = Math.floor(shot.x + Math.sign(shot.vx) * 0.2);
    const ty = Math.floor(shot.y);
    const tile = tileAt(level, tx, ty);
    if (tile === TILE_STAR && shot.kind === 'star') {
      // A star breaks the block it hits, and the one above and below it too,
      // so a single good spit opens a doorway rather than a letterbox.
      for (const dy of [0, 1, -1]) {
        if (tileAt(level, tx, ty + dy) === TILE_STAR) {
          level.tiles[(ty + dy) * level.width + tx] = TILE_EMPTY;
          emit(sim, 'block', tx + 0.5, ty + dy + 0.5);
        }
      }
      shot.active = false;
      continue;
    }
    if (isSolid(tile)) {
      shot.active = false;
      continue;
    }
    for (const enemy of sim.level.enemies) {
      if (enemy.state !== 'alive') continue;
      const ex = enemy.x;
      const ey = enemy.y + ENEMY_HEIGHT / 2;
      if (Math.abs(ex - shot.x) < ENEMY_WIDTH / 2 + STAR_RADIUS && Math.abs(ey - shot.y) < ENEMY_HEIGHT / 2 + STAR_RADIUS) {
        popEnemy(sim, enemy);
        // A star flies on through a crowd; a puff of air or a bubble is spent on the first.
        if (shot.kind !== 'star') shot.active = false;
      }
    }
  }
}

function popEnemy(sim: Sim, enemy: Enemy): void {
  enemy.state = 'gone';
  enemy.respawn = ENEMY_RESPAWN;
  sim.pops += 1;
  emit(sim, 'pop', enemy.x, enemy.y + ENEMY_HEIGHT / 2);
}

function updateEnemies(sim: Sim, dt: number): void {
  const level = sim.level;
  const hero = sim.hero;
  for (const enemy of level.enemies) {
    enemy.age += dt;
    if (enemy.state === 'gone') {
      enemy.respawn -= dt;
      // Back where it lives, but never popping into being under her nose.
      if (enemy.respawn <= 0 && Math.abs(hero.x - enemy.homeX) > RESPAWN_CLEARANCE) {
        enemy.hop = enemy.ability === 'boing' ? TUNING.hopEvery : 0;
        enemy.state = 'alive';
        enemy.x = enemy.homeX;
        enemy.y = enemy.homeY;
        enemy.vx = enemy.kind === 'walker' ? -WALKER_SPEED : 0;
        enemy.vy = 0;
        enemy.dizzy = 0;
      }
      continue;
    }
    if (enemy.state === 'pulled') continue;
    if (enemy.dizzy > 0) {
      enemy.dizzy = Math.max(0, enemy.dizzy - dt);
      continue;
    }
    if (enemy.kind === 'walker') {
      enemy.vy = Math.max(-MAX_FALL, enemy.vy - GRAVITY * dt);
      const before = enemy.vx;
      const hitWall = moveX(level, enemy, enemy.vx * dt, ENEMY_WIDTH, ENEMY_HEIGHT);
      if (moveY(level, enemy, enemy.vy * dt, ENEMY_WIDTH, ENEMY_HEIGHT)) {
        enemy.vy = 0;
        // Boinkers hop along.
        if (enemy.ability === 'boing') {
          enemy.hop -= dt;
          if (enemy.hop <= 0) {
            enemy.hop = TUNING.hopEvery;
            enemy.vy = TUNING.hopSpeed;
          }
        }
        // Turn round at the edge of whatever it is walking on: gentle enemies
        // do not walk off cliffs.
        const aheadX = enemy.x + Math.sign(before) * (ENEMY_WIDTH / 2 + 0.05);
        const below = tileAt(level, Math.floor(aheadX), Math.floor(enemy.y - 0.5));
        if (below === TILE_EMPTY) enemy.vx = -before;
        else enemy.vx = before;
      }
      if (hitWall) enemy.vx = -before;
      if (enemy.y < -FALL_DEPTH) popEnemyQuietly(enemy);
    } else {
      enemy.x = enemy.homeX + Math.sin(enemy.age * 0.6) * FLYER_DRIFT;
      enemy.y = enemy.homeY + Math.sin(enemy.age * 2.1) * FLYER_BOB * 0.5;
    }
  }
}

function popEnemyQuietly(enemy: Enemy): void {
  enemy.state = 'gone';
  enemy.respawn = ENEMY_RESPAWN;
}

/** Inside the inhale's reach in front of her mouth: pulled in, and swallowed on arrival. */
function pullEnemies(sim: Sim, dt: number): void {
  const hero = sim.hero;
  const mouthX = hero.x + hero.facing * 0.35;
  const mouthY = hero.y + HERO_HEIGHT * 0.45;
  for (const enemy of sim.level.enemies) {
    // Once something is swallowed the inhale is over: nothing after it in the
    // list may be caught and left hanging, pulled by an inhale that has stopped.
    if (!hero.inhaling) break;
    if (enemy.state === 'gone') continue;
    const ex = enemy.x;
    const ey = enemy.y + ENEMY_HEIGHT / 2;
    const ahead = (ex - mouthX) * hero.facing;
    const inReach = ahead > -0.4 && ahead < INHALE_REACH && Math.abs(ey - mouthY) < INHALE_HEIGHT / 2 + 0.3;
    if (enemy.state === 'alive' && inReach) enemy.state = 'pulled';
    if (enemy.state !== 'pulled') continue;
    const dx = mouthX - ex;
    const dy = mouthY - ey;
    const distance = Math.hypot(dx, dy);
    if (distance < SWALLOW_DISTANCE) {
      hero.inhaling = false;
      enemy.state = 'gone';
      enemy.respawn = ENEMY_RESPAWN;
      emit(sim, 'swallow', mouthX, mouthY, enemy.ability ?? undefined);
      // Into her cheeks, whatever it is: X spits it as a star, Down swallows
      // it and takes its ability (Jim, 2 December: "first suck in the monster,
      // then press down to get its copy ability").
      hero.full = true;
      hero.mouthful = enemy.ability;
      releasePulled(sim);
      break;
    }
    // Faster as it gets closer, the way a straw does it.
    const pull = INHALE_PULL * (1.4 - Math.min(1, distance / INHALE_REACH)) * dt;
    const step = Math.min(distance, pull);
    enemy.x += (dx / distance) * step;
    enemy.y += (dy / distance) * step;
  }
}

/** The dropped ability's star is pulled in like a creature, and gives its ability back. */
function pullDropped(sim: Sim, dt: number): void {
  const hero = sim.hero;
  const dropped = sim.dropped;
  if (!dropped.active || !hero.inhaling) return;
  const mouthX = hero.x + hero.facing * 0.35;
  const mouthY = hero.y + HERO_HEIGHT * 0.45;
  const sy = dropped.y + 0.3;
  const ahead = (dropped.x - mouthX) * hero.facing;
  if (!dropped.pulled && ahead > -0.4 && ahead < INHALE_REACH && Math.abs(sy - mouthY) < INHALE_HEIGHT / 2 + 0.3) dropped.pulled = true;
  if (!dropped.pulled) return;
  const dx = mouthX - dropped.x;
  const dy = mouthY - sy;
  const distance = Math.hypot(dx, dy);
  if (distance < SWALLOW_DISTANCE) {
    dropped.active = false;
    dropped.pulled = false;
    hero.inhaling = false;
    releasePulled(sim);
    // A dropped ability's star goes into her cheeks like a creature does.
    hero.full = true;
    hero.mouthful = dropped.ability;
    emit(sim, 'swallow', mouthX, mouthY, dropped.ability);
    return;
  }
  const step = Math.min(distance, INHALE_PULL * (1.4 - Math.min(1, distance / INHALE_REACH)) * dt);
  dropped.x += (dx / distance) * step;
  dropped.y += (dy / distance) * step;
}

/** Anything mid-inhale when she stops is let go, a little dizzy. */
function releasePulled(sim: Sim): void {
  for (const enemy of sim.level.enemies) {
    if (enemy.state !== 'pulled') continue;
    enemy.state = 'alive';
    enemy.dizzy = 0.6;
    enemy.vy = 0;
    if (enemy.kind === 'flyer') {
      // Re-centre its drift where it was let go, so it does not jump.
      (enemy as { homeX: number }).homeX = enemy.x - Math.sin(enemy.age * 0.6) * FLYER_DRIFT;
      (enemy as { homeY: number }).homeY = enemy.y - Math.sin(enemy.age * 2.1) * FLYER_BOB * 0.5;
    }
  }
}

/** Berries, flags, enemies and the goal: everything she can touch. */
function touchThings(sim: Sim): void {
  const hero = sim.hero;
  const left = hero.x - HERO_WIDTH / 2;
  const right = hero.x + HERO_WIDTH / 2;
  const bottom = hero.y;
  const top = hero.y + HERO_HEIGHT;

  for (const berry of sim.level.berries) {
    if (berry.taken) continue;
    if (berry.x > left - 0.3 && berry.x < right + 0.3 && berry.y > bottom - 0.3 && berry.y < top + 0.3) {
      berry.taken = true;
      sim.berries += 1;
      emit(sim, 'berry', berry.x, berry.y);
    }
  }

  for (const flag of sim.level.checkpoints) {
    if (Math.abs(flag.x - hero.x) < 0.9 && hero.y > flag.y - 1 && hero.y < flag.y + 4) {
      if (!flag.reached) {
        flag.reached = true;
        emit(sim, 'checkpoint', flag.x, flag.y);
      }
      // The furthest flag touched is home, never one she walked back to.
      if (flag.x >= sim.respawnX) {
        sim.respawnX = flag.x;
        sim.respawnY = flag.y;
      }
    }
  }

  // Spinning, zapping or stomping, she pops what she touches instead of being bumped.
  const charging = hero.stomping || (hero.abilityTime > 0 && (hero.ability === 'leaf' || hero.ability === 'spark'));
  if (charging) {
    for (const enemy of sim.level.enemies) {
      if (enemy.state !== 'alive') continue;
      if (
        Math.abs(enemy.x - hero.x) < (ENEMY_WIDTH + HERO_WIDTH) / 2 &&
        enemy.y < top &&
        enemy.y + ENEMY_HEIGHT > bottom
      ) {
        popEnemy(sim, enemy);
      }
    }
  }
  if (hero.bumped === 0 && !charging) {
    for (const enemy of sim.level.enemies) {
      if (enemy.state !== 'alive') continue;
      if (
        Math.abs(enemy.x - hero.x) < (ENEMY_WIDTH + HERO_WIDTH) / 2 - 0.1 &&
        enemy.y < top - 0.1 &&
        enemy.y + ENEMY_HEIGHT > bottom + 0.1
      ) {
        // A gentle bump: pushed back and up, blinking for a moment. Nothing is lost.
        const away = hero.x < enemy.x ? -1 : 1;
        hero.vx = away * BUMP_SPEED_X;
        hero.vy = BUMP_SPEED_Y;
        hero.onGround = false;
        hero.bumped = BUMP_TIME;
        if (enemy.kind === 'walker') enemy.vx = -away * WALKER_SPEED;
        emit(sim, 'bump', hero.x, hero.y + HERO_HEIGHT / 2);
        break;
      }
    }
  }

  // The goal is a tall archway: floating over it counts, so it can never be missed from above.
  const goal = sim.level.goal;
  if (Math.abs(goal.x - hero.x) < 1.0 && hero.y > goal.y - 1) {
    sim.won = true;
    hero.inhaling = false;
    releasePulled(sim);
    emit(sim, 'goal', goal.x, goal.y);
  }
}

/** For the HUD's checkpoint and the checks: how far along the level she is, 0..1. */
export function progressOf(sim: Sim): number {
  const { start, goal } = sim.level;
  return Math.min(1, Math.max(0, (sim.hero.x - start.x) / Math.max(1, goal.x - start.x)));
}
