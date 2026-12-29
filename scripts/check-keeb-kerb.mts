/**
 * **`check:keeb-kerb` — every level of The Adventures of Keeb-Kerb is
 * well-formed, kind, and winnable** (issue #791).
 *
 * Plays the real simulation (`src/minigames/keebKerb/sim.ts`) in Node, at its
 * own fixed step, so it is deterministic and takes a second or two. What it
 * holds, per level:
 *
 * 1. **It parses**: every screen the right size, one start, one goal.
 * 2. **The top row is open**: no ground and no star block in it, anywhere. Floating
 *    is unlimited, so open air along the ceiling is what guarantees there is
 *    always a way over everything.
 * 2b. **A plain creature never wears a power's colour**: its hue is at least
 *    {@link MIN_HUE_APART} degrees from every power's, so the ones carrying a
 *    power stand out by colour as well as by what they wear.
 * 3. **Flags are never far apart**: start → flag → … → goal, no stretch longer
 *    than {@link MAX_CHECKPOINT_GAP} metres, so a fall never costs much.
 * 4. **A scripted run finishes it**: walk right and press jump every
 *    {@link TAP_PERIOD} s (jump, then float) — the way a six-year-old who has
 *    found the float button plays — reaching the goal inside
 *    {@link LEVEL_TIME_LIMIT} s of game time.
 * 5. **The genre's moves work on its own enemies and blocks**: inhale the first
 *    enemy and swallow it, spit a star that pops an enemy or breaks a star
 *    block, and a fall into a pit bubbles her back to the last flag touched.
 * 6. **Copy abilities work the way Jim asked** (2 December): sucking in a
 *    creature that carries one only fills her cheeks; X spits it, Down
 *    swallows it and only then gives the ability. With an ability X only
 *    ever uses it, on the press: held on beside a creature that carries
 *    another, she never inhales it and never loses hers (Jim, 4 December:
 *    "using the copy abilities should not lose them (not eject a star)").
 *    Q drops one, as a star that can be sucked back in and swallowed again.
 *    Each of the four does what it says.
 * 6b. **Every creature carrying a power can be had**: in every level, from
 *    somewhere she can stand within {@link CATCH_REACH} m of where it is
 *    drawn, facing it and holding X sucks it in. A power a six-year-old can
 *    see but never reach is a promise the level breaks.
 * 7. **Each power transforms the whole of her** (Jim, 2 December: *"not
 *    just a hat"*): the game's real hero model, posed in Node with each power,
 *    is repainted in its own two check colours (different from hers and from
 *    every other power's), and seen from the front its silhouette differs
 *    from every other look by at least {@link MIN_SILHOUETTE_CHANGE} (one
 *    minus the overlap of the 10 cm cells its surfaces pass through). Losing
 *    the power puts back exactly the approved colours and silhouette.
 * 8. **The ragdoll ears** (Jim, 2 December: *"if we can, do it - ragdoll
 *    ears"*), on the game's hero (the Artist's figure, as the game builds
 *    it), plain and with every power, driven through a run recorded from the
 *    real simulation (walk, jump, float flapping, turn round, inhale, jump,
 *    stand still), at 30, 60, 90, 120 and 144 fps:
 *    - **never into the head**: no ear vertex more than its root's reach
 *      from its pivot sinks into her body (measured the shortest way out of
 *      her own outline) deeper than the pose alone puts it, give or take
 *      {@link EAR_INSIDE_SLACK}; settled, every ear joint rests within
 *      {@link ARTIST_EAR_HOLD} of the shape she was modelled in;
 *    - **they move**: somewhere in the run the ears are at least
 *      {@link EAR_MIN_SWING} from where the pose alone aims them (the same
 *      hero posed with no time passing), so the first assertion is not true
 *      of ears that merely point where they are told;
 *    - **they settle**: standing still, every ear joint is slower than
 *      {@link EAR_SETTLED} within {@link EAR_SETTLE_TIME} s: no jitter;
 *    - **frame rate does not change them**: the hero, moved whole along one
 *      smooth path (standing, mouth shut), puts every ear joint within
 *      {@link EAR_RATE_DRIFT} at 60, 90 and 144 fps of where it is at 120,
 *      and {@link EAR_RATE_DRIFT_30} at 30 ({@link BOING_RATE_DRIFT_30} for
 *      Boing's soft ears); the chain alone traces the same
 *      path at 240 fps as at 120 (it steps at a fixed 1/120 s), within
 *      {@link EAR_RATE_DRIFT} at 60 and 90 and {@link EAR_RATE_DRIFT_30} at
 *      30, and twice over identically. (Through a landing or the inhale the
 *      path is not compared: there it turns on which frame an event falls
 *      in, and the speed of settling is read over whole steps of the chain.)
 * 9. **Every look has its personality** (Jim, 2 December: *"boing should be
 *    excitable, spark angry etc, their pose and face should represent
 *    this"*), on the game's real hero, posed in Node at 60 fps, every
 *    threshold a fraction of its own `TUNING` number:
 *    - **the faces**: standing about, each look mostly wears its own face
 *      ({@link PERSONA_REST}), and the figure draws those five and calm all
 *      differently (the set of visible face parts and their sizes);
 *    - **standing about** (8 s): base tilts her head (curious); Bubble leans
 *      back and giggles; Spark leans in and huffs (swells) twice or more; Leaf
 *      hides her face; Boing is never still: in every half second she rocks
 *      at least most of her wiggle;
 *    - **walking** (3 s): Spark stomps (squashes) at least 4 times; base
 *      skips; Bubble floats higher than standing;
 *    - **landing**: Boing over-bounces (two rebounds or more, the first at
 *      least half her `boingRebound`) and base does not move at all, both
 *      against the same hero not jumping;
 *    - **bumped**: Spark is furious (`fierce`) for most of her cross time
 *      after the ouch, stamping, then cross again; Leaf hides her face;
 *      Bubble gasps then giggles;
 *    - **a treat**: Boing squeals with a big leap; base hops (both against
 *      the same hero pulling another face); Spark grins fiercely; Leaf
 *      blushes.
 * 10. **No ink line lies inside his face** (Jim, 29 December), in any
 *     expression, power, puff or squash, and with his mouth open any amount;
 *     nor does any of him cut through any other of him as it opens.
 *
 * The browser half — the real keyboard and thumb buttons, the completion event
 * and the programs — is `check:keeb-kerb-browser`.
 */
import { LEVELS } from '../src/minigames/keebKerb/levels.ts';
import { KEEB_KERB_LEVELS } from '../src/minigames/keebKerb/api.ts';
import {
  STEP,
  TILE_EMPTY,
  TILE_ONE_WAY,
  TILE_SOLID,
  TILE_STAR,
  createSim,
  stepSim,
  tileAt,
  type Enemy,
  type KeebInput,
  type Sim,
} from '../src/minigames/keebKerb/sim.ts';
import { ABILITIES, ABILITY, type Ability } from '../src/minigames/keebKerb/abilities.ts';
import { TUNING } from '../src/minigames/keebKerb/tuning.ts';
import { createHero, type HeroPose } from '../src/minigames/keebKerb/hero.ts';
import type { KeebKerbExpression } from '../src/minigames/keebKerb/figure.ts';
import { type Look, PERSONA_REST as LOOK_REST } from '../src/minigames/keebKerb/personas.ts';
import { KEEB_KERB_LOOK, QUARTERS, quarterAt } from '../src/minigames/keebKerb/look.ts';
import { isOutlineMesh } from '../src/art/style/materials.ts';
import { EarChain, type EarBody, sinkInto } from '../src/minigames/keebKerb/earChain.ts';
import { HERO_WIDTH } from '../src/minigames/keebKerb/sim.ts';
import { Box3, type BufferAttribute, type BufferGeometry, Color, Euler, type Material, Matrix3, Matrix4, Mesh, type Object3D, Quaternion, Ray, SkinnedMesh, Texture, Vector3 } from 'three';
import { readFileSync } from 'node:fs';
import { readKeebKerbAsset } from '../src/minigames/keebKerb/glbAsset.ts';
import { createKeebKerbGlbFigure, NO_PAINTED_MOUTH } from '../src/minigames/keebKerb/glbFigure.ts';
import { MOUTH_MORPH } from '../src/minigames/keebKerb/mouth.ts';
import { createKeebKerbFigure } from '../src/minigames/keebKerb/figure.ts';
import PERSONAS from '../src/art/assets/keebKerbPersonas.json' with { type: 'json' };
import { INK_FOLD, inkPartOf } from '../src/core/inkLook.ts';
import { PALETTE } from '../src/core/palette.ts';

/** Game seconds a scripted run gets per level. The meadow takes about 26. */
const LEVEL_TIME_LIMIT = 90;
/** How often the scripted run presses jump. */
const TAP_PERIOD = 0.24;
/** The longest stretch, in metres, between where she could start again. */
const MAX_CHECKPOINT_GAP = 40;
/**
 * How different two looks' silhouettes must be, as the game draws her
 * (facing one way, the camera's plane): 1 − the overlap (intersection over
 * union) of the 10 cm cells their surfaces pass through. Measured 2 December
 * on the Artist's figure: closest pair 0.30 (no power against Spark; 0.24
 * seen straight on, a view the game never shows). The primitive figure,
 * before it: every pair 0.37 or more.
 */
const MIN_SILHOUETTE_CHANGE = 0.25;
/** Degrees of hue between a level's plain creatures and any power's colour. Was 3 (clouds, Bubble), 4 (candy, Boing) and 2 (night, Spark). */
const MIN_HUE_APART = 12;
/** How far, across, from where a power's creature is drawn she may stand to suck it in. */
const CATCH_REACH = 3.2;
/**
 * Body widths from an ear's pivot inside which it is meant to be in the ball:
 * the ear grows out of the head. Measured 2 December at rest: the deepest
 * reach of any look's ear into the ball is 0.154 (Boing's coil).
 */
const EAR_ROOT_ZONE = 0.2;
/**
 * Body widths an ear may sink into her past where the approved ear rests: 1 cm
 * for the outline, which is sampled in 1 cm bands, and 1 cm because the figure
 * holds the ear's middle line to the approved depth, and a bent ear's edge can
 * lie a little deeper than a straight one's. Measured 2 December: 0.199 against
 * a rest of 0.187.
 */
const EAR_INSIDE_SLACK = 0.02;
/**
 * Body widths: how far the Artist's ears, settled standing still, may rest
 * from the shape they were modelled in (her ears arch out over her shoulders
 * and must not sag flat under gravity; what is left is her lean and nod
 * tipping them a little). Measured 2 December: 0.040 at most.
 */
const ARTIST_EAR_HOLD = 0.05;
/** Body widths the ears must be, at least once in the run, from where the pose alone would point them. */
const EAR_MIN_SWING = 0.15;
/** Body widths per second: an ear joint slower than this is still. */
const EAR_SETTLED = 1e-3;
/** Seconds of standing still by which every ear joint must be still. */
const EAR_SETTLE_TIME = 4;
/**
 * Body widths: the most an ear tip may drift at 60 or 90 fps from where it is
 * at 120, and at 30, the chain alone. Measured 2 December: 0.024 and 0.068.
 * The game's hero is held to the first at 60, 90 and 144 fps too (measured
 * 0.062, once the head's move within a frame kept her shear). At 30 fps the
 * hero is held to {@link EAR_RATE_DRIFT_30} too, every look but Boing
 * (measured 2 December: no power 0.081, Bubble 0.113, Spark 0.059, Leaf
 * 0.068).
 */
const EAR_RATE_DRIFT = 0.07;
const EAR_RATE_DRIFT_30 = 0.13;
/**
 * Body widths: Boing's own allowance at 30 fps, and only Boing's. Measured 2
 * December: 0.215. Its ears are the softest she has (`earDrag` and
 * `earStiffness` turned down so they wobble on after every bounce), and its
 * stance never stops rocking and bobbing. A 30 fps frame knows that motion
 * only 30 times a second, and soft ears carry what they missed between frames
 * for longer, so they wander further from the 120 fps path than any stiffer
 * look's. Before the head's move within a frame kept her shear it was 0.59.
 */
const BOING_RATE_DRIFT_30 = 0.25;
/** Each look's resting face: the personalities Jim approved, 2 December. */
const PERSONA_REST: Readonly<Record<Look, KeebKerbExpression>> = {
  base: 'cheerful',
  bubble: 'dreamy',
  spark: 'cross',
  leaf: 'shy',
  boing: 'gleeful',
};
/** The greatest common divisor of two whole numbers. */
const gcdOf = (a: number, b: number): number => (b === 0 ? a : gcdOf(b, a % b));

/** Of each persona number, the share the hero must show (a beat seldom peaks exactly on a frame). */
const PERSONA_SHARE = 0.8;

/** The Artist's files, read the way the game reads them but without the atlas (Node decodes no PNG). */
const artistBytes = (name: string): ArrayBuffer => {
  const bytes = readFileSync(new URL(`../src/art/assets/${name}`, import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
};
const ARTIST_HERO = await readKeebKerbAsset('hero', artistBytes('keebKerb.glb'), { images: false });
const ARTIST_PET = await readKeebKerbAsset('pet', artistBytes('keebKerbLow.glb'), { images: false });

/**
 * Each of the hero file's meshes, by name: the slot every vertex's colour key
 * names (the nearest of the contract's keys; the Artist's section holds the
 * keys to within 0.02 of one). A figure repaints its own copy of the colours,
 * so a vertex's slot is read here, from the file.
 */
const ARTIST_SLOTS = new Map<string, string[]>();
{
  const keys = Object.entries((PERSONAS as unknown as { slots: Record<string, [number, number, number]> }).slots);
  ARTIST_HERO.scene.traverse((object) => {
    const colours = object instanceof Mesh ? object.geometry.getAttribute('color') : undefined;
    if (!colours) return;
    const slots: string[] = [];
    for (let i = 0; i < colours.count; i++) {
      let best = '';
      let bestOff = Infinity;
      for (const [name, key] of keys) {
        const off = Math.max(Math.abs(colours.getX(i) - key[0]), Math.abs(colours.getY(i) - key[1]), Math.abs(colours.getZ(i) - key[2]));
        if (off < bestOff) {
          bestOff = off;
          best = name;
        }
      }
      slots.push(best);
    }
    ARTIST_SLOTS.set(object.name, slots);
  });
}

/** The Artist's figure, for measuring: its `middle` joint, body and ear meshes, and every ear joint (right, then left). */
function artistParts(root: Object3D): { middle: Object3D; body: SkinnedMesh[]; ears: SkinnedMesh[]; joints: Object3D[] } {
  const middle = root.getObjectByName('middle');
  const body: SkinnedMesh[] = [];
  const ears: SkinnedMesh[] = [];
  root.traverse((object) => {
    if (!(object instanceof SkinnedMesh) || isOutlineMesh(object)) return;
    if (object.name.startsWith('keebKerb-ear-')) ears.push(object);
    else if (object.name.startsWith('keebKerb-body') && (object.material as Material).name === 'keebKerb-toon') body.push(object);
  });
  const joints = ['R', 'L'].flatMap((side) => [0, 1, 2, 3, 'tip'].map((k) => root.getObjectByName(`ear-${side}-${k}`)));
  if (!middle || body.length === 0 || ears.length === 0 || joints.some((joint) => !joint)) throw new Error(`the Artist's figure has no middle, body, ears or ear joints to measure under ${root.name}`);
  return { middle, body, ears, joints: joints as Object3D[] };
}

/**
 * How deep the Artist's figure's shown ears are in her body, in `middle`'s
 * frame, the shortest way in: the body is its skinned surface as posed now,
 * its widest radius in each 1 cm band (her ears stand over her head as well
 * as hang down her sides, so straight in from the side is not the way in);
 * an ear vertex within {@link EAR_ROOT_ZONE} of its pivot grows out of the
 * head and is not counted.
 */
function artistSink(parts: ReturnType<typeof artistParts>): number {
  const into = new Matrix4().copy(parts.middle.matrixWorld).invert();
  const v = new Vector3();
  const bands = new Map<number, number>();
  for (const mesh of parts.body) {
    const count = mesh.geometry.getAttribute('position').count;
    for (let i = 0; i < count; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).applyMatrix4(into);
      const band = Math.round(v.y / 0.01);
      bands.set(band, Math.max(bands.get(band) ?? 0, Math.hypot(v.x, v.z)));
    }
  }
  const keys = [...bands.keys()].sort((a, b) => a - b);
  const outline: EarBody = { heights: keys.map((k) => k * 0.01), radii: keys.map((k) => bands.get(k)!) };
  const pivots = [parts.joints[0]!, parts.joints[5]!].map((joint) => new Vector3().setFromMatrixPosition(joint.matrixWorld).applyMatrix4(into));
  let deepest = -Infinity;
  for (const mesh of parts.ears) {
    if (!mesh.visible || !mesh.parent?.visible) continue;
    const pivot = pivots[mesh.name.startsWith('keebKerb-ear-R') ? 0 : 1]!;
    const count = mesh.geometry.getAttribute('position').count;
    for (let i = 0; i < count; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).applyMatrix4(into);
      if (v.distanceTo(pivot) <= EAR_ROOT_ZONE) continue;
      deepest = Math.max(deepest, sinkInto(v, outline));
    }
  }
  return deepest;
}

const failures: string[] = [];
const fail = (line: string): void => {
  failures.push(line);
};

function run(sim: Sim, seconds: number, inputAt: (time: number, sim: Sim) => KeebInput, until?: (sim: Sim) => boolean): number {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    stepSim(sim, inputAt(i * STEP, sim));
    if (until?.(sim)) return (i + 1) * STEP;
  }
  return seconds;
}

const tapJumpRight = (time: number): KeebInput => ({
  move: 1,
  jump: Math.floor(time / (TAP_PERIOD / 2)) % 2 === 0,
  action: false,
});

if (LEVELS.length !== KEEB_KERB_LEVELS.length) fail(`${LEVELS.length} levels built, ${KEEB_KERB_LEVELS.length} named in api.ts`);

for (const [index, definition] of LEVELS.entries()) {
  const name = `level ${index + 1} (${definition.id})`;
  let sim: Sim;
  try {
    sim = createSim(definition);
  } catch (error) {
    fail(`${name}: does not parse — ${(error as Error).message}`);
    continue;
  }
  const level = sim.level;

  // 2. The top row is open.
  const blocked: number[] = [];
  for (let tx = 0; tx < level.width; tx++) {
    const tile = tileAt(level, tx, level.height - 1);
    if (tile === TILE_SOLID || tile === TILE_STAR) blocked.push(tx);
  }
  if (blocked.length > 0) fail(`${name}: the top row is blocked at columns ${blocked.join(', ')} — floating over must always be possible`);

  // 2b. Plain creatures never wear a power's colour.
  const hue = (hex: number): number => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }).h * 360;
  for (const ability of ABILITIES) {
    const apart = Math.abs(hue(definition.theme.enemy) - hue(ABILITY[ability].colour));
    const degrees = Math.min(apart, 360 - apart);
    if (degrees < MIN_HUE_APART) {
      fail(`${name}: its plain creatures (#${definition.theme.enemy.toString(16)}) are ${degrees.toFixed(0)}° of hue from ${ABILITY[ability].name}'s colour (#${ABILITY[ability].colour.toString(16)}), need ${MIN_HUE_APART}°`);
    }
  }

  // 3. Flags are never far apart.
  const stops = [...level.checkpoints.map((checkpoint) => checkpoint.x), level.goal.x].sort((a, b) => a - b);
  let widest = 0;
  for (let i = 1; i < stops.length; i++) widest = Math.max(widest, stops[i]! - stops[i - 1]!);
  if (widest > MAX_CHECKPOINT_GAP) fail(`${name}: ${widest.toFixed(1)} m between flags (limit ${MAX_CHECKPOINT_GAP})`);

  // 4. A scripted run finishes it.
  const took = run(sim, LEVEL_TIME_LIMIT, tapJumpRight, (s) => s.won);
  if (!sim.won) {
    fail(`${name}: the scripted run did not reach the goal in ${LEVEL_TIME_LIMIT} s — stopped at x=${sim.hero.x.toFixed(2)}, y=${sim.hero.y.toFixed(2)} of ${level.width} m (goal at x=${level.goal.x})`);
  }
  console.log(
    `${sim.won ? 'ok  ' : 'FAIL'} ${name}: ${level.width} m, ${level.checkpoints.length - 1} flag(s), widest stretch ${widest.toFixed(1)} m, ` +
      `${level.enemies.length} enemies, ${level.starBlocks.length} star blocks, scripted run ${took.toFixed(1)} s`,
  );
}

// 5. The moves, on the meadow's own first enemy and star blocks.
{
  const meadow = LEVELS[0]!;
  const sim = createSim(meadow);
  const firstWalker = sim.level.enemies.find((enemy) => enemy.kind === 'walker' && enemy.ability === null);
  if (!firstWalker) {
    fail('meadow: no walker to inhale');
  } else {
    // Walk towards it until it is a couple of metres ahead, then hold inhale.
    run(sim, 20, () => ({ move: 1, jump: false, action: false }), (s) => firstWalker.x - s.hero.x < 2.6);
    const gap = firstWalker.x - sim.hero.x;
    const events: string[] = [];
    run(sim, 2.5, (time) => ({ move: 0, jump: false, action: time > 0.02 }), (s) => {
      events.push(...s.events.map((event) => event.kind));
      return s.hero.full;
    });
    if (!sim.hero.full) fail(`meadow: holding inhale ${gap.toFixed(2)} m from a Mumble (at x=${sim.hero.x.toFixed(2)}) did not swallow it in 2.5 s (events: ${[...new Set(events)].join(', ') || 'none'})`);
    // Let go, press again: a star.
    run(sim, 0.1, () => ({ move: 0, jump: false, action: false }));
    let spat = false;
    run(sim, 0.1, () => ({ move: 0, jump: false, action: true }), (s) => {
      spat ||= s.events.some((event) => event.kind === 'spit');
      return spat;
    });
    if (!spat) fail('meadow: pressing the action button while full did not spit a star');
    if (sim.hero.full) fail('meadow: still full after spitting');
  }

  // A star at the star blocks breaks them.
  const blocks = createSim(meadow);
  const block = blocks.level.starBlocks[0];
  if (!block) {
    fail('meadow: no star block to break');
  } else {
    // Stand her level with the block, two tiles to its left, full, facing it.
    const hero = blocks.hero;
    hero.x = block.tx - 2 + 0.5;
    hero.y = block.ty;
    hero.vy = 0;
    hero.full = true;
    hero.facing = 1;
    let broke = 0;
    run(blocks, 0.6, (time) => ({ move: 0, jump: false, action: time < 0.05 }), (s) => {
      broke += s.events.filter((event) => event.kind === 'block').length;
      return false;
    });
    if (broke === 0) fail(`meadow: a star spat at the star block at (${block.tx}, ${block.ty}) did not break it`);
  }

  // A fall bubbles her home to the last flag touched, and nothing is lost.
  const pit = createSim(meadow);
  const flag = pit.level.checkpoints[1];
  if (!flag) {
    fail('meadow: no flag after the start');
  } else {
    pit.hero.x = flag.x;
    pit.hero.y = flag.y;
    run(pit, 0.2, () => ({ move: 0, jump: false, action: false }));
    if (!flag.reached) fail(`meadow: standing on the flag at x=${flag.x} did not reach it`);
    // Drop her into the first pit after it.
    let pitX = -1;
    for (let tx = Math.floor(flag.x); tx < pit.level.width; tx++) {
      if (tileAt(pit.level, tx, 1) !== TILE_SOLID && tileAt(pit.level, tx, 0) !== TILE_SOLID) {
        pitX = tx + 0.5;
        break;
      }
    }
    if (pitX < 0) {
      fail('meadow: no pit after the flag to fall into');
    } else {
      pit.hero.x = pitX;
      pit.hero.y = 1;
      const kinds: string[] = [];
      run(pit, 3, () => ({ move: 0, jump: false, action: false }), (s) => {
        kinds.push(...s.events.map((event) => event.kind));
        return s.hero.bubble === 0 && kinds.includes('fall');
      });
      if (!kinds.includes('fall')) fail(`meadow: dropped into the pit at x=${pitX}, she never fell`);
      // flat-ok: Keeb-Kerb's sim is its own flat side-on plane (x across, y up, metres), not the planet
      else if (Math.abs(pit.hero.x - flag.x) > 0.01 || Math.abs(pit.hero.y - flag.y) > 0.01) {
        fail(`meadow: after the fall she came back at (${pit.hero.x.toFixed(2)}, ${pit.hero.y.toFixed(2)}), not the flag at (${flag.x}, ${flag.y})`);
      }
    }
  }
  console.log(`${failures.length === 0 ? 'ok  ' : '    '} the moves: inhale, swallow, spit, break a star block, bubble home from a pit`);
}

// ------------------------------------------------------------ copy abilities
{
  const before = failures.length;
  const meadow = LEVELS[0]!;
  const IDLE: KeebInput = { move: 0, jump: false, action: false };
  const press = (extra: Partial<KeebInput>): KeebInput => ({ ...IDLE, ...extra });
  /** The meadow's first screen, flat ground at y = 2, with every creature put away. */
  const sandbox = (): Sim => {
    const sim = createSim(meadow);
    for (const enemy of sim.level.enemies) {
      enemy.state = 'gone';
      enemy.respawn = 1e9;
    }
    sim.hero.x = 2;
    sim.hero.y = 2;
    sim.hero.facing = 1;
    return sim;
  };
  /** Brings one creature out — the one carrying `ability`, or a plain walker — standing still at `x`. */
  const summon = (sim: Sim, ability: Ability | null, x: number): Enemy | null => {
    const enemy = sim.level.enemies.find((e) => e.ability === ability && (ability !== null || e.kind === 'walker'));
    if (!enemy) return null;
    enemy.state = 'alive';
    enemy.x = x;
    enemy.y = 2;
    enemy.vx = 0;
    enemy.vy = 0;
    enemy.dizzy = 1e9;
    return enemy;
  };
  const kindsIn = (sim: Sim, seconds: number, input: KeebInput | ((time: number) => KeebInput), until?: (s: Sim) => boolean): string[] => {
    const kinds: string[] = [];
    run(sim, seconds, (time) => (typeof input === 'function' ? input(time) : input), (s) => {
      kinds.push(...s.events.map((event) => event.kind));
      return until?.(s) ?? false;
    });
    return kinds;
  };
  /** One press of X, let go on the next step. */
  const tapX = (sim: Sim): string[] => [...kindsIn(sim, STEP, press({ action: true })), ...kindsIn(sim, STEP, IDLE)];
  const bubbles = (sim: Sim): number => sim.shots.filter((shot) => shot.active && shot.kind === 'bubble').length;

  // 1. Sucking Bubbo in fills her cheeks and gives nothing yet.
  const a = sandbox();
  if (!summon(a, 'bubble', 4.6)) fail('abilities: the meadow has no Bubbo');
  kindsIn(a, 2, press({ action: true }), (s) => s.hero.full);
  kindsIn(a, 0.05, IDLE);
  if (!a.hero.full || a.hero.mouthful !== 'bubble') fail(`abilities: holding X at Bubbo left full=${a.hero.full}, holding '${a.hero.mouthful}'`);
  if (a.hero.ability !== null) fail(`abilities: sucking Bubbo in gave '${a.hero.ability}' before Down was pressed`);

  // 2. …X spits it instead: a star, and no power.
  const spat = sandbox();
  summon(spat, 'bubble', 4.6);
  kindsIn(spat, 2, press({ action: true }), (s) => s.hero.full);
  kindsIn(spat, 0.05, IDLE);
  const spitKinds = tapX(spat);
  if (!spitKinds.includes('spit') || spat.hero.full || spat.hero.ability !== null) {
    fail(`abilities: X while holding Bubbo did not spit it (spit: ${spitKinds.includes('spit')}, full ${spat.hero.full}, ability '${spat.hero.ability}')`);
  }

  // 3. …Down swallows it, and only now is Bubble hers.
  const gulpKinds = kindsIn(a, 0.05, press({ down: true }));
  kindsIn(a, 0.05, IDLE);
  if (a.hero.ability !== 'bubble' || a.hero.full || !gulpKinds.includes('gulp') || !gulpKinds.includes('gain')) {
    fail(`abilities: Down while holding Bubbo gave '${a.hero.ability}' (full ${a.hero.full}, events ${[...new Set(gulpKinds)].join(', ') || 'none'})`);
  }

  // 4. A tap of X uses Bubble on the press, and the bubble pops a Mumble.
  const mumble = summon(a, null, 6.5);
  kindsIn(a, STEP, press({ action: true }));
  const onPress = bubbles(a);
  kindsIn(a, STEP, IDLE);
  const onRelease = bubbles(a);
  if (onPress !== 1 || onRelease !== 1) fail(`abilities: a tap of X with Bubble blew ${onPress} bubble(s) on the press and ${onRelease} by the let-go, expected 1 on the press`);
  kindsIn(a, 1.2, IDLE, () => mumble?.state === 'gone');
  if (mumble && mumble.state !== 'gone') fail(`abilities: a blown bubble did not pop the Mumble ${(mumble.x - a.hero.x).toFixed(2)} m ahead`);

  // 5. Holding X with Bubble, beside Zippit, never inhales it and never loses Bubble: no star, still hers.
  kindsIn(a, 0.3, IDLE);
  summon(a, 'spark', a.hero.x + 2.6);
  const heldKinds = kindsIn(a, 2, press({ action: true }), (s) => s.hero.full || s.hero.ability !== 'bubble');
  kindsIn(a, 0.05, IDLE);
  kindsIn(a, 0.05, press({ down: true }));
  kindsIn(a, 0.05, IDLE);
  if (a.hero.ability !== 'bubble' || a.dropped.active || a.hero.full || heldKinds.includes('inhale')) {
    fail(
      `abilities: holding X with Bubble beside Zippit, then Down, left '${a.hero.ability}' (full ${a.hero.full}, holding '${a.hero.mouthful}', ` +
        `inhaled ${heldKinds.includes('inhale')}, star out ${a.dropped.active ? a.dropped.ability : 'none'}); using a power must never lose it`,
    );
  }

  // 6. Q drops it: no power, and its star out.
  kindsIn(a, 0.05, press({ drop: true }));
  kindsIn(a, 0.05, IDLE);
  if (a.hero.ability !== null || !a.dropped.active || a.dropped.ability !== 'bubble') fail(`abilities: drop left '${a.hero.ability}', star ${a.dropped.active ? a.dropped.ability : 'none'}`);

  // 7. The star can be sucked back in and swallowed: Bubble again.
  // flat-ok: Keeb-Kerb's sim is its own flat side-on plane (x across, y up, metres), not the planet
  kindsIn(a, 1.5, IDLE, (s) => s.dropped.vy === 0 && s.dropped.y <= 2.01);
  a.hero.facing = a.dropped.x < a.hero.x ? -1 : 1;
  kindsIn(a, 2.5, press({ action: true }), (s) => s.hero.full);
  kindsIn(a, 0.05, IDLE);
  if (!a.hero.full || a.hero.mouthful !== 'bubble') fail(`abilities: holding X at Bubble's star ${Math.abs(a.dropped.x - a.hero.x).toFixed(2)} m away did not suck it in (full ${a.hero.full}, holding '${a.hero.mouthful}')`);
  kindsIn(a, 0.05, press({ down: true }));
  if (a.hero.ability !== 'bubble') fail(`abilities: swallowing Bubble's star gave '${a.hero.ability}'`);

  // 8. Spark zaps a Mumble close by.
  const z = sandbox();
  z.hero.ability = 'spark';
  const near = summon(z, null, z.hero.x + 1.3);
  tapX(z);
  kindsIn(z, TUNING.sparkTime, IDLE, () => near?.state === 'gone');
  if (near && near.state !== 'gone') fail('abilities: a Spark zap did not pop a Mumble 1.3 m away');

  // 9. Leaf spins her forward, faster than she walks.
  const l = sandbox();
  l.hero.ability = 'leaf';
  const startX = l.hero.x;
  tapX(l);
  kindsIn(l, TUNING.leafTime * 0.9, IDLE);
  const spun = l.hero.x - startX;
  if (spun < TUNING.walkSpeed * TUNING.leafTime) fail(`abilities: a Leaf spin carried her ${spun.toFixed(2)} m in ${TUNING.leafTime} s, no further than walking`);

  // 10. Boing bounces higher than a jump, and a stomp from the air pops a Mumble where she lands.
  const b = sandbox();
  b.hero.ability = 'boing';
  tapX(b);
  let top = b.hero.y;
  kindsIn(b, 0.6, IDLE, (s) => {
    top = Math.max(top, s.hero.y);
    return s.hero.vy < 0;
  });
  const apex = (TUNING.jumpSpeed * TUNING.jumpSpeed) / (2 * TUNING.gravity);
  // flat-ok: Keeb-Kerb's sim is its own flat side-on plane (x across, y up, metres), not the planet
  if (top - 2 < apex * 1.3) fail(`abilities: a Boing bounce rose ${(top - 2).toFixed(2)} m, not much above a jump's ${apex.toFixed(2)} m`);
  const landing = summon(b, null, b.hero.x + 1.6);
  const stompKinds = tapX(b);
  const fallKinds = kindsIn(b, 1.5, IDLE, (s) => s.events.some((event) => event.kind === 'shock'));
  if (!stompKinds.includes('stomp') || !fallKinds.includes('shock')) fail(`abilities: X in the air with Boing did not stomp and shake (events ${[...new Set([...stompKinds, ...fallKinds])].join(', ')})`);
  if (landing && landing.state !== 'gone') fail('abilities: a Boing stomp did not pop a Mumble 1.6 m from where she landed');

  console.log(
    `${failures.length === before ? 'ok  ' : '    '} copy abilities: suck in, spit or Down to swallow, X only uses a power (held, it never inhales or loses it), drop, the star back; Bubble, Spark, Leaf, Boing`,
  );
}

// ------------------------------------------------ every power can be had
{
  const before = failures.length;
  let creatures = 0;
  for (const [index, definition] of LEVELS.entries()) {
    const name = `level ${index + 1} (${definition.id})`;
    const count = createSim(definition).level.enemies.length;
    for (let which = 0; which < count; which++) {
      const probe = createSim(definition);
      const target = probe.level.enemies[which]!;
      if (target.ability === null) continue;
      creatures++;
      const ability = target.ability;
      const tx = Math.floor(target.x);
      const ty = Math.floor(target.y);
      /** Where she could stand on the column `x`: the top of the first floor at or below the creature's row (or up to one row above it). */
      const floorUnder = (x: number): number | null => {
        const column = Math.floor(x);
        for (let row = ty + 1; row >= Math.max(0, ty - 4); row--) {
          const tile = tileAt(probe.level, column, row);
          const above = tileAt(probe.level, column, row + 1);
          const roomy = tileAt(probe.level, column, row + 2);
          if ((tile === TILE_SOLID || tile === TILE_ONE_WAY || tile === TILE_STAR) && above === TILE_EMPTY && roomy === TILE_EMPTY) return row + 1;
        }
        return null;
      };
      const tried: string[] = [];
      let caught = false;
      for (let offset = 1; offset <= CATCH_REACH && !caught; offset += 0.5) {
        for (const side of [-1, 1] as const) {
          const x = tx + 0.5 + side * offset;
          const floor = floorUnder(x);
          if (floor === null) continue;
          const sim = createSim(definition);
          for (const [i, enemy] of sim.level.enemies.entries()) {
            if (i === which) continue;
            enemy.state = 'gone';
            enemy.respawn = 1e9;
          }
          sim.hero.x = x;
          sim.hero.y = floor;
          sim.hero.vx = 0;
          sim.hero.vy = 0;
          sim.hero.facing = side === -1 ? 1 : -1;
          run(sim, 2.5, () => ({ move: 0, jump: false, action: true }), (s) => s.hero.full);
          tried.push(`(${x.toFixed(1)}, ${floor})`);
          if (sim.hero.full && sim.hero.mouthful === ability) {
            caught = true;
            break;
          }
        }
      }
      if (!caught) {
        fail(`${name}: the ${ability} creature drawn at (${target.x.toFixed(1)}, ${target.y.toFixed(1)}) cannot be sucked in from anywhere she can stand within ${CATCH_REACH} m — tried ${tried.join(' ') || 'nowhere: no floor near it'}`);
      }
    }
  }
  console.log(`${failures.length === before ? 'ok  ' : '    '} every power can be had: all ${creatures} creatures carrying one, in every level, can be sucked in from where she can stand`);
}

// ------------------------------------------------------- the whole of her
// On the game's hero: the Artist's figure, as the game builds it.
{
  const before = failures.length;
  const hero = createHero(ARTIST_HERO);
  hero.setSize(1);
  // Facing on, as the game always draws her (the sim's facing is 1 or -1,
  // never 0): her silhouette as the camera sees it, the level's own plane.
  const still: HeroPose = {
    facing: 1, time: 0, walk: 0, walking: 0, vy: 0, onGround: true, puff: 0, inhale: 0, full: 0, hidden: false,
    squash: 0, expression: 'calm', grin: 0, dt: 0, ability: null, busy: 0, spin: 0,
  };
  const hex = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;
  const point = new Vector3();
  const colour = new Color();
  /** Wears `ability` (past its spin), then reads the quarters' colours and the front silhouette. */
  const look = (ability: Ability | null): { checks: string; cells: Set<string> } => {
    for (let i = 0; i < 90; i++) hero.pose({ ...still, ability, time: 2 + i / 60, dt: 1 / 60 });
    hero.pose({ ...still, ability });
    hero.root.updateMatrixWorld(true);
    const checks = new Set<string>();
    const cells = new Set<string>();
    hero.root.traverseVisible((object) => {
      if (!(object instanceof Mesh) || isOutlineMesh(object)) return;
      const position = object.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        // Where it is drawn: skinned and morphed as the renderer does it.
        object.getVertexPosition(i, point).applyMatrix4(object.matrixWorld);
        cells.add(`${Math.floor(point.x / 0.1)},${Math.floor(point.y / 0.1)}`);
      }
      const paint = object.geometry.getAttribute('color');
      const slots = ARTIST_SLOTS.get(object.name);
      if (paint && slots) for (let i = 0; i < paint.count; i++) if ((QUARTERS as readonly string[]).includes(slots[i]!)) checks.add(hex(colour.fromBufferAttribute(paint, i).getHex()));
    });
    return { checks: [...checks].sort().join(' '), cells };
  };
  const change = (a: Set<string>, b: Set<string>): number => {
    let shared = 0;
    for (const cell of a) if (b.has(cell)) shared++;
    return 1 - shared / (a.size + b.size - shared);
  };
  const approved = KEEB_KERB_LOOK.quarters.map(hex).sort().join(' ');
  const plain = look(null);
  if (plain.checks !== approved) fail(`the whole of her: with no power her quarters are ${plain.checks}, not the approved ${approved}`);
  const looks = new Map<string, { checks: string; cells: Set<string> }>([['no power', plain]]);
  for (const ability of ABILITIES) looks.set(ability, look(ability));
  const names = [...looks.keys()];
  for (const [i, a] of names.entries()) {
    for (const b of names.slice(i + 1)) {
      const one = looks.get(a)!;
      const other = looks.get(b)!;
      if (one.checks === other.checks) fail(`the whole of her: ${a} and ${b} paint her quarters the same (${one.checks})`);
      const difference = change(one.cells, other.cells);
      if (difference < MIN_SILHOUETTE_CHANGE) {
        fail(`the whole of her: ${a} and ${b} look alike as the game draws her: silhouettes differ by ${difference.toFixed(2)} (${one.cells.size} and ${other.cells.size} cells), need ${MIN_SILHOUETTE_CHANGE}`);
      }
    }
  }
  const back = look(null);
  if (back.checks !== approved) fail(`the whole of her: after losing Boing her quarters are ${back.checks}, not the approved ${approved}`);
  const left = change(back.cells, plain.cells);
  if (left > 0) fail(`the whole of her: after losing Boing her silhouette is ${left.toFixed(2)} off her own (${back.cells.size} cells, was ${plain.cells.size})`);
  hero.dispose();
  const closest = Math.min(...names.flatMap((a, i) => names.slice(i + 1).map((b) => change(looks.get(a)!.cells, looks.get(b)!.cells))));
  console.log(
    `${failures.length === before ? 'ok  ' : '    '} the whole of her (the Artist's figure, as the game draws her): each power repaints her quarters and changes her silhouette (closest pair ${closest.toFixed(2)}, need ${MIN_SILHOUETTE_CHANGE}); losing it puts her back exactly`,
  );
}

// ------------------------------------------------------ his four quarters
// Pink, yellow, red, green, clockwise from the top left as you face him, cut
// dead straight: on both of the Artist's files and on the figure the keychain,
// the balloon and the copy powers' fallback are made of.
{
  const before = failures.length;
  const seen: string[] = [];
  for (const [what, figure] of [
    ['the hero', createKeebKerbGlbFigure(ARTIST_HERO, { outlines: false })],
    ['the pet', createKeebKerbGlbFigure(ARTIST_PET, { outlines: false })],
    ['the keychain', createKeebKerbFigure({ detail: 'low', outlines: false })],
    ["the primitive hero's bean", createKeebKerbFigure({ expressive: true, outlines: false })],
  ] as const) {
    const paints = KEEB_KERB_LOOK.quarters.map((hex) => new Color(hex));
    /** Each quarter's box, `[left, right, bottom, top]`, and how much of him it covers from straight in front. */
    const boxes = paints.map(() => [Infinity, -Infinity, Infinity, -Infinity]);
    const covers = paints.map(() => 0);
    figure.root.traverse((object) => {
      if (!(object instanceof Mesh) || !(object.name === 'keebKerb:ball' || object.name.startsWith('keebKerb-body') || object.parent?.name.startsWith('keebKerb-body'))) return;
      const at = object.geometry.getAttribute('position');
      const colour = object.geometry.getAttribute('color');
      const index = object.geometry.getIndex();
      const corner = (i: number): number => index?.getX(i) ?? i;
      for (let t = 0; t < (index?.count ?? at.count); t += 3) {
        const v = [corner(t), corner(t + 1), corner(t + 2)] as const;
        const quarters = v.map((i) => paints.findIndex((paint) => Math.abs(paint.r - colour.getX(i)) + Math.abs(paint.g - colour.getY(i)) + Math.abs(paint.b - colour.getZ(i)) < 1e-3));
        if (quarters[0]! < 0) continue; // the face
        if (quarters.some((q) => q !== quarters[0])) fail(`his quarters: ${what} has a triangle in two of them (${quarters.join(', ')})`);
        const box = boxes[quarters[0]!]!;
        for (const i of v) {
          box[0] = Math.min(box[0]!, at.getX(i));
          box[1] = Math.max(box[1]!, at.getX(i));
          box[2] = Math.min(box[2]!, at.getY(i));
          box[3] = Math.max(box[3]!, at.getY(i));
        }
        const [a, b, c] = v;
        const facing = ((at.getX(b) - at.getX(a)) * (at.getY(c) - at.getY(a)) - (at.getX(c) - at.getX(a)) * (at.getY(b) - at.getY(a))) / 2;
        covers[quarters[0]!]! += Math.max(0, facing);
      }
    });
    const level = boxes[0]![2]!;
    const all = covers.reduce((sum, cover) => sum + cover, 0);
    for (const [k, box] of boxes.entries()) {
      const [left, right, bottom, top] = box as [number, number, number, number];
      const name = QUARTERS[k]!;
      const straight = (k === 0 || k === 3 ? right : left) ** 2 < 1e-8 && Math.abs((k < 2 ? bottom : top) - level) < 1e-4;
      if (!straight || quarterAt(left + right, bottom + top - 2 * level) !== k) fail(`his quarters: ${what}'s ${name} runs x ${left.toFixed(4)} to ${right.toFixed(4)}, y ${bottom.toFixed(4)} to ${top.toFixed(4)}, not up to straight cuts at x 0 and y ${level.toFixed(4)}`);
      if (Math.abs(covers[k]! / all - 0.25) > 0.05) fail(`his quarters: ${what}'s ${name} is ${((100 * covers[k]!) / all).toFixed(0)} % of him from in front, not a quarter`);
    }
    seen.push(`${what} ${covers.map((cover) => `${((100 * cover) / all).toFixed(0)} %`).join('/')}`);
    figure.dispose();
  }
  console.log(`${failures.length === before ? 'ok  ' : '    '} his four quarters are cut straight, clockwise from the top left (${seen.join('; ')} of him from in front)`);
}

// ------------------------------------------------ no line across his face
// His face is two meshes, his eyes' half and his mouth's, each showing its own
// cell of the painted faces; the ink pass drew a line where they met (Jim, 29
// December: "why KK has an extra line on his face above his mouth"). There is a
// line where two parts meet, at a fold and at a step in distance
// (`core/inkPass.ts`), so inside the edge of his face there may be none of the
// three, in any expression, shut or open, however he is puffed or squashed;
// and his body may never show through it.
{
  const before = failures.length;
  const seen: string[] = [];
  const shapes = [{}, { puff: 1 }, { full: 1 }, { inhale: 1 }, { squash: 1 }, { squash: -1 }, { puff: 1, inhale: 1, squash: 1 }, { nod: 0.78 },
    { mouthOpen: 0.001 }, { mouthOpen: 0.25 }, { mouthOpen: 0.5 }, { mouthOpen: 0.75 }, { mouthOpen: 1 }, { mouthOpen: 1, inhale: 1, full: 1, puff: 1 }, { mouthOpen: 1, squash: 1 }, { mouthOpen: 0.5, full: 1, squash: -1 }] as const;
  const faces = [...Object.keys(PERSONAS.expressions).filter((name) => name !== 'inhaling').flatMap((name) => [0, 1].map((blink) => ({ expression: name as KeebKerbExpression, blink })))];
  /** Looking at him from in front, both sides, above and below. */
  const eyes = [[0, 0, 1], [-0.8, 0, 1], [0.8, 0, 1], [0, 0.8, 1], [0, -0.6, 1]].map(([x, y, z]) => new Vector3(x, y, z).normalize());
  const at = (v: Vector3): string => v.toArray().map((n) => Math.round(n * 2e4)).join();
  /** Which way a triangle faces, as long as twice its area. */
  const way3 = (corners: readonly { place: Vector3 }[]): Vector3 => {
    const [a, b, c] = corners.map((corner) => corner.place) as [Vector3, Vector3, Vector3];
    return b.clone().sub(a).cross(c.clone().sub(a));
  };
  for (const [what, asset] of [['the hero', ARTIST_HERO], ['the pet', ARTIST_PET]] as const) {
    const figure = createKeebKerbGlbFigure(asset);
    const parts: SkinnedMesh[] = [];
    figure.root.traverse((object) => {
      if (object instanceof SkinnedMesh && object.name.startsWith('keebKerb-body')) parts.push(object);
    });
    const hollow = [KEEB_KERB_LOOK.mouth, KEEB_KERB_LOOK.tongue].map((hex) => new Color(hex));
    const insideHim = (mesh: Mesh, i: number): boolean => {
      const paint = new Color().fromBufferAttribute(mesh.geometry.getAttribute('color') as BufferAttribute, i);
      return hollow.some((one) => Math.abs(one.r - paint.r) + Math.abs(one.g - paint.g) + Math.abs(one.b - paint.b) < 1e-3);
    };
    const isFace = (mesh: Mesh): boolean => ['keebKerb-eyes', 'keebKerb-mouth'].includes((mesh.material as Material).name);
    if (parts.filter(isFace).length !== 2 || parts.length !== 3) fail(`his face: ${what} is ${parts.length} meshes, ${parts.filter(isFace).length} of them his face, not a body and two halves of a face`);
    let joins = 0;
    let looks = 0;
    const wrong = new Map<string, number>();
    const tell = (fault: string): void => void wrong.set(fault, (wrong.get(fault) ?? 0) + 1);
    for (const ability of [null, ...ABILITIES]) for (const [k, shape] of shapes.entries()) for (const face of k === 0 ? faces : faces.slice(0, 2)) {
      // A power only stretches him: one of them for every shape will do.
      if (k > 0 && ability !== null && ability !== 'boing') continue;
      figure.rig.wearLook!(ability);
      figure.pose({ ...face, ...shape, stride: 0 });
      figure.root.updateMatrixWorld(true);
      const triangles = parts.flatMap((mesh) => {
        const index = mesh.geometry.getIndex()!;
        const { normal } = mesh.geometry.attributes;
        const moves = mesh.geometry.morphAttributes.normal ?? [];
        const place = mesh.matrixWorld.clone().multiply(mesh.skeleton.bones[mesh.geometry.attributes.skinIndex!.getX(0)]!.matrixWorld);
        const corners = Array.from({ length: normal!.count }, (_, i) => {
          const out = new Vector3().fromBufferAttribute(normal!, i);
          for (const [m, move] of moves.entries()) out.addScaledVector(new Vector3().fromBufferAttribute(move, i), mesh.morphTargetInfluences![m]!);
          return { place: mesh.localToWorld(mesh.getVertexPosition(i, new Vector3())), out: out.applyNormalMatrix(new Matrix3().getNormalMatrix(place)) };
        });
        return Array.from({ length: index.count / 3 }, (_, t) => ({ face: isFace(mesh), inside: insideHim(mesh, index.getX(t * 3)), part: inkPartOf(mesh), corners: [0, 1, 2].map((c) => corners[index.getX(t * 3 + c)]!) }));
      });
      type Side = { part: number; ends: [string, Vector3][] };
      const edges = (list: typeof triangles): Map<string, Side[]> => {
        const found = new Map<string, Side[]>();
        for (const { part, corners } of list) {
          for (const c of [0, 1, 2]) {
            const ends = [corners[c]!, corners[(c + 1) % 3]!].map((corner) => [at(corner.place), corner.out] as [string, Vector3]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
            const key = ends.map(([name]) => name).join('|');
            found.set(key, [...(found.get(key) ?? []), { part, ends }]);
          }
        }
        return found;
      };
      const body = triangles.filter((one) => !one.face);
      const bodyEdges = edges(body);
      for (const [key, sides] of edges(triangles.filter((one) => one.face))) {
        const [a, b] = sides;
        if (!b) {
          if (!bodyEdges.has(key)) tell('an edge of his face joined to nothing');
          continue;
        }
        joins += 1;
        if (a!.part !== b.part) tell('an edge between two parts');
        if (a!.ends.some(([, out], end) => out.dot(b.ends[end]![1]) < INK_FOLD)) tell('a fold');
      }
      // Nor may one triangle turn that far from a corner to its other side in a few pixels: a line too, when he is small.
      const near = 0.05 * HERO_WIDTH;
      for (const { corners } of triangles.filter((one) => one.face)) {
        for (const c of [0, 1, 2]) {
          const [from, a, b] = [corners[c]!, corners[(c + 1) % 3]!, corners[(c + 2) % 3]!];
          const side = b.place.clone().sub(a.place);
          const along = Math.min(1, Math.max(0, from.place.clone().sub(a.place).dot(side) / (side.lengthSq() || 1)));
          const across = from.place.distanceTo(a.place.clone().addScaledVector(side, along));
          if (across < near && from.out.clone().normalize().dot(a.out.clone().lerp(b.out, along).normalize()) < INK_FOLD) tell(`a turn as sharp as a fold (${JSON.stringify(shape)})`);
        }
      }
      if (ability === null && face === faces[0]) {
        // No face of him the wrong way round, and none cut through by another, as his mouth opens and the rest gives way.
        const skin = triangles.map(({ corners, inside }) => ({ inside, corners, box: new Box3().setFromPoints(corners.map((corner) => corner.place)), way: way3(corners) }));
        const shut = !('mouthOpen' in shape) && !('inhale' in shape);
        for (const { corners, inside, way } of skin) if (!inside && way.length() > 2e-7 && corners.every((corner) => corner.out.dot(way) <= 0)) tell('a triangle turned inside out');
        const front = skin.filter(({ box, way }) => box.max.z > 0 && way.length() > 1e-8);
        const edge = new Ray();
        const cut = new Vector3();
        for (const one of front) {
          for (const c of [0, 1, 2]) {
            const [from, to] = [one.corners[c]!.place, one.corners[(c + 1) % 3]!.place];
            const long = from.distanceTo(to);
            const along = new Box3().setFromPoints([from, to]);
            edge.set(from, cut.copy(to).sub(from).normalize().clone());
            for (const other of front) {
              // Shut, the hollow is folded flat on itself, behind him.
              if (other === one || (shut && one.inside && other.inside) || !other.box.intersectsBox(along)) continue;
              const ends = other.corners.map((corner) => corner.place);
              if (ends.some((end) => end.distanceTo(from) < 1e-4 || end.distanceTo(to) < 1e-4)) continue;
              if (!edge.intersectTriangle(ends[0]!, ends[1]!, ends[2]!, false, cut)) continue;
              const far = cut.distanceTo(from);
              if (far > 1e-3 && far < long - 1e-3) tell(`a triangle cut through by another (${one.inside ? 'the hollow' : 'his skin'} through ${other.inside ? 'the hollow' : 'his skin'}, ${JSON.stringify(shape)})`);
            }
          }
        }
      }
      // What he is seen through his face by: any of his body nearer the eye than it.
      if (face !== faces[0]) continue;
      looks += 1;
      const sight = new Ray();
      const middle = new Vector3();
      const outwards = new Vector3();
      const hit = new Vector3();
      for (const { corners } of triangles.filter((one) => one.face)) {
        const [a, b, c] = corners.map((corner) => corner.place) as [Vector3, Vector3, Vector3];
        middle.copy(a).add(b).add(c).divideScalar(3);
        outwards.copy(b).sub(a).cross(hit.copy(c).sub(a)).normalize();
        for (const eye of eyes) {
          if (outwards.dot(eye) < 0.2) continue;
          sight.set(middle, eye);
          if (body.some(({ corners: other }) => sight.intersectTriangle(other[0]!.place, other[1]!.place, other[2]!.place, true, hit) && hit.distanceTo(middle) > 1e-3)) tell('a triangle of his body in front of it');
        }
      }
    }
    for (const [fault, count] of wrong) fail(`his face: ${what} has a line in it, ${count} times over every expression and shape: ${fault}`);
    if (joins === 0 || looks === 0) fail(`his face: nothing was looked at on ${what}`);
    seen.push(`${what} ${joins} joins`);
    figure.dispose();
  }
  console.log(`${failures.length === before ? 'ok  ' : '    '} no line lies inside his face, in ${faces.length} faces, shut and open, and ${shapes.length} shapes (${seen.join(', ')})`);
}

// ------------------------------------------------------ the ragdoll ears
{
  const before = failures.length;
  // A run recorded from the real simulation, every step: where she is, and
  // her puff and inhale eased as the view eases them (here at the sim's own
  // step, so every frame rate below is fed the same motion).
  const script = (t: number): KeebInput => {
    if (t < 1.2) return { move: 1, jump: false, action: false };
    if (t < 1.45) return { move: 1, jump: true, action: false };
    if (t < 3) return { move: 1, jump: Math.floor(t / 0.12) % 2 === 0, action: false };
    if (t < 4) return { move: -1, jump: false, action: false };
    if (t < 5) return { move: 0, jump: false, action: true };
    if (t < 5.6) return { move: 1, jump: t < 5.3, action: false };
    return { move: 0, jump: false, action: false };
  };
  // From here she is held exactly where the run left her, so nothing in the
  // level (a walker wandering into her) can move her while the ears settle.
  const STILL_FROM = 6.5;
  const RUN_TIME = STILL_FROM + EAR_SETTLE_TIME;
  const sim = createSim(LEVELS[0]!);
  const record: { x: number; y: number; vx: number; vy: number; onGround: boolean; facing: number; puff: number; inhale: number }[] = [];
  let puffed = 0;
  let inhaled = 0;
  for (let i = 0; i * STEP <= STILL_FROM + STEP / 2; i++) {
    const h = sim.hero;
    puffed += ((h.puffed ? 1 : 0) - puffed) * (1 - Math.exp(-STEP / 0.05));
    inhaled += ((h.inhaling ? 1 : 0) - inhaled) * (1 - Math.exp(-STEP / 0.04));
    record.push({ x: h.x, y: h.y, vx: h.vx, vy: h.vy, onGround: h.onGround, facing: h.facing, puff: puffed, inhale: inhaled });
    stepSim(sim, script(i * STEP));
  }
  const last = record[record.length - 1]!;
  if (!last.onGround || Math.abs(last.vy) > 1e-9 || Math.abs(record[record.length - 2]!.x - last.x) > 1e-9) {
    fail(`ragdoll ears: the scripted run does not end standing still at ${STILL_FROM} s, so the ears cannot be watched settling`);
  }
  const at = (t: number): (typeof record)[number] => {
    if (t >= STILL_FROM) return last;
    const f = t / STEP;
    const i = Math.min(record.length - 2, Math.floor(f + 1e-6));
    const a = record[i]!;
    const b = record[i + 1]!;
    const u = f - i;
    const mix = (p: number, q: number): number => p + (q - p) * u;
    return { ...a, x: mix(a.x, b.x), y: mix(a.y, b.y), vx: mix(a.vx, b.vx), vy: mix(a.vy, b.vy), puff: mix(a.puff, b.puff), inhale: mix(a.inhale, b.inhale) };
  };

  // The Artist's figure, the game's hero (the ears that ship: held, bent and
  // rimmed): the same run, at 30, 60, 90, 120 and 144 fps. Its ears are
  // modelled standing clear of her (1 cm), so they may not sink into her at
  // all, past the same slack, unless the pose alone puts them deeper. (Where
  // a joint is at a given moment of this run is not compared across rates:
  // it is measured on a smooth run below. Through a landing, or the inhale's
  // wind throwing them against her, the ears' path turns on which frame an
  // event falls in: 120 and 240 fps, which step on the same moments, agree to
  // 0.000 everywhere but just after a landing (0.27); 30 to 144 fps part from
  // 120 by up to 0.7 for half a second there and meet again, 0.000, once she
  // is still. Measured 2 December.)
  let artistFrames = 0;
  let artistDeepest = -Infinity;
  let artistAllowed = -Infinity;
  let artistSwing = Infinity;
  let artistSlowest = 0;
  let artistHold = 0;
  const ARTIST_RATES = [30, 60, 90, 120, 144] as const;
  for (const ability of [null, ...ABILITIES]) for (const fps of ARTIST_RATES) {
    const look = `${ability ?? 'no power'}, ${fps} fps`;
    // The settling speed is read over a whole number of the chain's steps:
    // frames that end on a step (every 1/24 s at 144 fps, 1/30 at 90, every
    // frame at 30, 60 and 120). Frame by frame, a 144 fps frame holds one
    // step or none and a 90 fps frame one or two, so motion over a frame's
    // own time reads up to 1.5 times fast (measured: 1.30e-3 at 90 fps where
    // 60 reads 8.6e-4).
    const window = fps / gcdOf(fps, 120);
    let windowMark: Vector3[] | null = null;
    const hero = createHero(ARTIST_HERO);
    hero.setSize(HERO_WIDTH * 1.08);
    const aimed = createHero(ARTIST_HERO);
    aimed.setSize(HERO_WIDTH * 1.08);
    const parts = artistParts(hero.root);
    const aimedParts = artistParts(aimed.root);
    const inverse = new Matrix4();
    const aimedInverse = new Matrix4();
    const marks = (joints: readonly Object3D[], into: Matrix4): Vector3[] => joints.map((joint) => new Vector3().setFromMatrixPosition(joint.matrixWorld).applyMatrix4(into));
    let swing = 0;
    let lateSpeed = 0;
    let worst = -Infinity;
    let worstAt = '';
    let aimedWorst = -Infinity;
    let restOff = 0;
    const dt = 1 / fps;
    for (let n = 0; n * dt <= RUN_TIME; n++) {
      const t = n * dt;
      const f = at(t);
      hero.root.position.set(f.x, f.y, 0);
      const pose: HeroPose = {
        facing: f.facing, time: 1 + Math.min(t, STILL_FROM), walk: 0, walking: Math.min(1, Math.abs(f.vx) / TUNING.walkSpeed), vy: f.vy, onGround: f.onGround, puff: f.puff, inhale: f.inhale,
        full: 0, hidden: false, squash: 0, expression: 'calm', grin: 0, dt: n === 0 ? 0 : dt, ability, busy: 0, spin: 0,
      };
      hero.pose(pose);
      hero.root.updateMatrixWorld(true);
      inverse.copy(parts.middle.matrixWorld).invert();
      aimed.root.position.copy(hero.root.position);
      aimed.pose({ ...pose, vy: 0, dt: 0 });
      aimed.root.updateMatrixWorld(true);
      aimedInverse.copy(aimedParts.middle.matrixWorld).invert();
      artistFrames++;
      // The sink, about 12 times a second at every rate.
      if (n === 0 || Math.floor((n * 12) / fps) !== Math.floor(((n - 1) * 12) / fps)) {
        const depth = artistSink(parts);
        if (depth > worst) {
          worst = depth;
          worstAt = `${t.toFixed(2)} s`;
        }
        aimedWorst = Math.max(aimedWorst, artistSink(aimedParts));
      }
      const now = marks(parts.joints, inverse);
      const told = marks(aimedParts.joints, aimedInverse);
      for (const [i, mark] of now.entries()) swing = Math.max(swing, mark.distanceTo(told[i]!));
      if (n % window === 0) {
        if (t >= STILL_FROM + EAR_SETTLE_TIME - 0.5 && windowMark) {
          for (const [i, mark] of now.entries()) lateSpeed = Math.max(lateSpeed, mark.distanceTo(windowMark[i]!) / (window * dt));
        }
        windowMark = now;
      }
      if (t + dt > RUN_TIME) for (const [i, mark] of now.entries()) restOff = Math.max(restOff, mark.distanceTo(told[i]!));
    }
    hero.dispose();
    aimed.dispose();
    artistHold = Math.max(artistHold, restOff);
    if (restOff > ARTIST_EAR_HOLD) fail(`ragdoll ears (the Artist's, ${look}): settled, an ear joint rests ${restOff.toFixed(3)} from the shape she was modelled in (most ${ARTIST_EAR_HOLD}): gravity is sagging the arch`);
    const most = Math.max(aimedWorst, 0) + EAR_INSIDE_SLACK;
    artistDeepest = Math.max(artistDeepest, worst);
    artistAllowed = Math.max(artistAllowed, most);
    artistSwing = Math.min(artistSwing, swing);
    artistSlowest = Math.max(artistSlowest, lateSpeed);
    if (worst > most) fail(`ragdoll ears (the Artist's, ${look}): an ear sank ${worst.toFixed(3)} into her at ${worstAt}; the pose alone puts it ${aimedWorst.toFixed(3)} in, so the most is ${most.toFixed(3)}`);
    if (swing < EAR_MIN_SWING) fail(`ragdoll ears (the Artist's, ${look}): the ears were never more than ${swing.toFixed(3)} from where the pose alone points them (need ${EAR_MIN_SWING}): are they a ragdoll at all?`);
    if (lateSpeed > EAR_SETTLED) fail(`ragdoll ears (the Artist's, ${look}): after ${EAR_SETTLE_TIME} s standing still an ear is still moving at ${lateSpeed.toExponential(2)} widths/s (need under ${EAR_SETTLED})`);
  }

  // The chain alone (round ears, no rims), under one smooth head motion, at
  // several frame rates.
  const body: EarBody = {
    heights: Array.from({ length: 65 }, (_, k) => 0.08 + k / 64),
    radii: Array.from({ length: 65 }, (_, k) => 0.5 * Math.sqrt(Math.max(0, 1 - (-1 + (2 * k) / 64) ** 2))),
  };
  const lengths = [0.21, 0.16, 0.16];
  const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const head = (t: number, out: Matrix4): Matrix4 => {
    const yaw = 1.24 * (smooth((t - 1.5) / 0.12) - smooth((t - 3) / 0.12));
    const squash = 1 + 0.12 * Math.sin(11 * t);
    return out.compose(
      new Vector3(3 * t - 0.6 * Math.sin(2 * t), 1.4 * Math.sin((Math.PI * t) / 0.9) ** 2, 0),
      new Quaternion().setFromEuler(new Euler(0, yaw, 0.1 * Math.sin(3 * t))),
      new Vector3(0.9 * squash, 0.9 / squash, 0.9 * squash),
    );
  };
  const trace = (fps: number, stiffness: number, drag: number): Vector3[] => {
    const chain = new EarChain(lengths, body, 0.13, 1);
    const frame = new Matrix4();
    const anchor = new Vector3(0.4, 0.85, 0.05);
    const restDir = new Vector3(Math.sin(0.5), -Math.cos(0.5), 0);
    const wind = new Vector3();
    const down = new Vector3(0, -1, 0); // flat-ok: the chain alone, in a flat test world of its own
    const directions = lengths.map(() => new Vector3());
    const samples: Vector3[] = [];
    for (let n = 0; n <= 4 * fps; n++) {
      head(n / fps, frame);
      const drive = { frame, anchor, rest: restDir, scale: 0.9, down, stiffness, drag, wind, reach: lengths[0]! };
      if (n === 0) chain.settle(drive);
      else chain.advance(1 / fps, drive, TUNING);
      chain.directions(drive, directions);
      if ((n * 10) % fps === 0) {
        const tip = anchor.clone();
        for (const [k, direction] of directions.entries()) tip.addScaledVector(direction, lengths[k]!);
        samples.push(tip);
      }
    }
    return samples;
  };
  const apart = (a: Vector3[], b: Vector3[]): number => {
    let most = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) most = Math.max(most, a[i]!.distanceTo(b[i]!));
    return a.length === b.length ? most : Infinity;
  };
  let rateWorst = 0;
  let rateWorst30 = 0;
  for (const [name, stiffness, drag] of [
    ['plain', 1, 1],
    ['Spark', TUNING.earSparkStiffness, 1],
    ['Boing', TUNING.earBoingStiffness, TUNING.earBoingDrag],
  ] as const) {
    const base = trace(120, stiffness, drag);
    if (apart(base, trace(120, stiffness, drag)) !== 0) fail(`ragdoll ears (${name}): two runs of the same motion at 120 fps differ`);
    const fine = apart(base, trace(240, stiffness, drag));
    if (fine > 1e-6) fail(`ragdoll ears (${name}): at 240 fps the tip drifts ${fine.toExponential(2)} from 120 fps, though both step at the same moments`);
    for (const fps of [60, 90]) {
      const drift = apart(base, trace(fps, stiffness, drag));
      rateWorst = Math.max(rateWorst, drift);
      if (drift > EAR_RATE_DRIFT) fail(`ragdoll ears (${name}): at ${fps} fps the tip drifts ${drift.toFixed(3)} from 120 fps (most ${EAR_RATE_DRIFT})`);
    }
    const drift30 = apart(base, trace(30, stiffness, drag));
    rateWorst30 = Math.max(rateWorst30, drift30);
    if (drift30 > EAR_RATE_DRIFT_30) fail(`ragdoll ears (${name}): at 30 fps the tip drifts ${drift30.toFixed(3)} from 120 fps (most ${EAR_RATE_DRIFT_30})`);
  }
  // The frame rate, on the game's hero: the chain-alone's smooth head motion
  // given to her whole, standing (no landing), mouth shut (no wind), so all
  // that differs between rates is how her ears are stepped. Every 1/6 s (a
  // moment every rate draws), each ear joint at 30, 60, 90 and 144 fps
  // against where it is at 120.
  let heroRateWorst = 0;
  /** Each look's drift at 30 fps, for the summary: what the two 30 fps limits are judged against. */
  const heroRate30: string[] = [];
  const heroMove = new Matrix4();
  for (const ability of [null, ...ABILITIES]) {
    let reference: Vector3[][] = [];
    for (const fps of [120, 30, 60, 90, 144]) {
      const hero = createHero(ARTIST_HERO);
      hero.setSize(HERO_WIDTH * 1.08);
      const parts = artistParts(hero.root);
      const inverse = new Matrix4();
      const samples: Vector3[][] = [];
      for (let n = 0; n <= 4 * fps; n++) {
        const t = n / fps;
        head(t, heroMove).decompose(hero.root.position, hero.root.quaternion, hero.root.scale);
        hero.pose({
          facing: 1, time: 1 + t, walk: 0, walking: 0, vy: 0, onGround: true, puff: 0, inhale: 0,
          full: 0, hidden: false, squash: 0, expression: 'calm', grin: 0, dt: n === 0 ? 0 : 1 / fps, ability, busy: 0, spin: 0,
        });
        hero.root.updateMatrixWorld(true);
        inverse.copy(parts.middle.matrixWorld).invert();
        if (n % (fps / 6) === 0) samples.push(parts.joints.map((joint) => new Vector3().setFromMatrixPosition(joint.matrixWorld).applyMatrix4(inverse)));
      }
      hero.dispose();
      if (fps === 120) {
        reference = samples;
        continue;
      }
      let drift = samples.length === reference.length ? 0 : Infinity;
      let driftAt = '';
      for (const [k, sample] of samples.entries()) {
        for (const [i, mark] of sample.entries()) {
          const off = reference[k] ? mark.distanceTo(reference[k]![i]!) : Infinity;
          if (off > drift) {
            drift = off;
            driftAt = `${(k / 6).toFixed(2)} s`;
          }
        }
      }
      const most = fps !== 30 ? EAR_RATE_DRIFT : ability === 'boing' ? BOING_RATE_DRIFT_30 : EAR_RATE_DRIFT_30;
      if (fps === 30) heroRate30.push(`${ability ?? 'no power'} ${drift.toFixed(3)}`);
      else heroRateWorst = Math.max(heroRateWorst, drift);
      if (drift > most) fail(`ragdoll ears (the Artist's, ${ability ?? 'no power'}): at ${fps} fps an ear joint drifts ${drift.toFixed(3)} from where it is at 120 fps, at ${driftAt} of one smooth motion (most ${most})`);
    }
  }

  console.log(
    `${failures.length === before ? 'ok  ' : '    '} ragdoll ears (the Artist's figure, the game's hero): ${artistFrames} frames, 5 looks at ${ARTIST_RATES.join('/')} fps, never more than ${artistDeepest.toFixed(3)} into her (most ${artistAllowed.toFixed(3)}), at least ${artistSwing.toFixed(2)} off the aim, still within ${EAR_SETTLE_TIME} s (${artistSlowest.toExponential(1)} widths/s), resting ${artistHold.toFixed(3)} from the modelled shape; under one smooth motion the frame rate moves a joint at most ${heroRateWorst.toFixed(3)} at 60/90/144 fps (most ${EAR_RATE_DRIFT}), and at 30 fps ${heroRate30.join(', ')} (most ${EAR_RATE_DRIFT_30}, Boing ${BOING_RATE_DRIFT_30}); the chain alone: ${rateWorst.toFixed(3)} at 60/90 fps, ${rateWorst30.toFixed(3)} at 30`,
  );
}

// ------------------------------------------------------- her personality, look by look
{
  const before = failures.length;
  const FPS = 60;
  interface Sample {
    readonly face: KeebKerbExpression;
    readonly grin: number;
    readonly nod: number;
    readonly lift: number;
    readonly lean: number;
    readonly wide: number;
    readonly tall: number;
  }
  interface Stretch {
    readonly seconds: number;
    readonly onGround?: boolean;
    readonly walking?: number;
    readonly mood?: KeebKerbExpression;
    readonly grin?: number;
  }
  /** Poses a fresh hero (the game's: the Artist's figure) in `look` through `stretches`, one sample a frame, each stretch's own. */
  const play = (look: Look, stretches: readonly Stretch[]): Sample[][] => {
    const hero = createHero(ARTIST_HERO);
    hero.setSize(1);
    const body = hero.root.getObjectByName('keebKerb');
    if (!body) throw new Error('check:keeb-kerb: the hero has no figure called keebKerb');
    let time = 10;
    let first = true;
    const out = stretches.map((stretch) => {
      const samples: Sample[] = [];
      for (let i = 0; i < Math.round(stretch.seconds * FPS); i++) {
        hero.pose({
          facing: 1, time, walk: 0, walking: stretch.walking ?? 0, vy: 0, onGround: stretch.onGround ?? true, puff: 0, inhale: 0,
          full: 0, hidden: false, squash: 0, expression: stretch.mood ?? 'calm', grin: stretch.grin ?? 0, dt: first ? 0 : 1 / FPS,
          ability: look === 'base' ? null : look, busy: 0, spin: 0,
        });
        first = false;
        time += 1 / FPS;
        const { expression, grin, nod } = hero.acted;
        samples.push({ face: expression, grin, nod, lift: body.position.y, lean: body.rotation.z, wide: body.scale.x, tall: body.scale.y });
      }
      return samples;
    });
    hero.dispose();
    return out;
  };
  const of = (samples: readonly Sample[], key: 'nod' | 'lift' | 'lean' | 'wide' | 'tall'): number[] => samples.map((one) => one[key]);
  const range = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);
  const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
  /** How many times `values` rise through `level`. */
  const rises = (values: readonly number[], level: number): number => values.filter((v, i) => i > 0 && v > level && values[i - 1]! <= level).length;
  /** How many times `values` fall through `level`. */
  const dips = (values: readonly number[], level: number): number => values.filter((v, i) => i > 0 && v < level && values[i - 1]! >= level).length;
  /** The face worn most. */
  const mostly = (samples: readonly Sample[]): KeebKerbExpression => {
    const counts = new Map<KeebKerbExpression, number>();
    for (const one of samples) counts.set(one.face, (counts.get(one.face) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  };
  const share = (samples: readonly Sample[], face: KeebKerbExpression): number => samples.filter((one) => one.face === face).length / samples.length;
  /**
   * Frame by frame, how much higher she is in `run` than in `control`: the
   * same clock and the same idleness, so all that differs is the one thing
   * that happened to her (a landing, a treat).
   */
  const lifted = (run: readonly Sample[], control: readonly Sample[]): number[] => run.map((one, i) => one.lift - control[i]!.lift);
  /** How many times `values` peak above `level`. */
  const peaks = (values: readonly number[], level: number): number =>
    values.filter((v, i) => i > 0 && i + 1 < values.length && v > level && v >= values[i - 1]! && v > values[i + 1]!).length;
  const looks: readonly Look[] = ['base', 'bubble', 'spark', 'leaf', 'boing'];
  const notes: string[] = [];

  // The faces: each look's own, and each drawn differently.
  const idle = new Map(looks.map((look) => [look, play(look, [{ seconds: 8 }])[0]!]));
  for (const look of looks) {
    const worn = mostly(idle.get(look)!);
    if (worn !== PERSONA_REST[look]) fail(`personality (${look}): standing about she mostly wears '${worn}', not her own '${PERSONA_REST[look]}'`);
  }
  // As the Artist's figure draws them: the atlas cells its eyes and mouth
  // show, and its morphs.
  const plain = createKeebKerbGlbFigure({ ...ARTIST_HERO, atlas: new Texture() }, { outlines: false });
  const drawn = new Map<string, string>();
  for (const face of ['calm', ...looks.map((look) => PERSONA_REST[look])] as KeebKerbExpression[]) {
    plain.pose({ expression: face });
    const parts: string[] = [];
    plain.root.traverseVisible((object) => {
      if (!(object instanceof Mesh)) return;
      const map = (object.material as Material & { map?: Texture | null }).map;
      if (map) parts.push(`${object.name}@${map.offset.x.toFixed(4)},${map.offset.y.toFixed(4)}`);
      if (object.morphTargetInfluences?.length) parts.push(`${object.name}:${object.morphTargetInfluences.map((v) => v.toFixed(3)).join(',')}`);
    });
    const signature = parts.join(' ');
    const twin = [...drawn.entries()].find(([, other]) => other === signature);
    if (twin) fail(`personality: the figure draws '${face}' exactly as it draws '${twin[0]}'`);
    drawn.set(face, signature);
  }
  plain.dispose();

  // Standing about.
  {
    const base = idle.get('base')!;
    const tilts = range(of(base, 'lean'));
    if (tilts < TUNING.curiousTilt * PERSONA_SHARE) fail(`personality (base): standing about 8 s her head tilts through ${tilts.toFixed(3)} rad, under ${PERSONA_SHARE} of curiousTilt ${TUNING.curiousTilt}: not curious`);
    const bubble = idle.get('bubble')!;
    const giggles = rises(bubble.map((one) => (one.face === 'happy' ? 1 : 0)), 0.5);
    const back = mean(of(bubble, 'nod'));
    if (giggles < 1) fail('personality (bubble): standing about 8 s she never giggles');
    if (back > LOOK_REST.bubble.nod * PERSONA_SHARE) fail(`personality (bubble): she leans ${back.toFixed(3)} rad on average, not back by ${PERSONA_SHARE} of her rest nod ${LOOK_REST.bubble.nod}`);
    const spark = idle.get('spark')!;
    const wide = of(spark, 'wide');
    const huffs = rises(wide, Math.min(...wide) + TUNING.huffSwell * 0.5);
    const leansIn = mean(of(spark, 'nod'));
    if (huffs < 2) fail(`personality (spark): standing about 8 s she huffs ${huffs} times (swells by half her huffSwell ${TUNING.huffSwell}), not 2 or more`);
    if (leansIn < LOOK_REST.spark.nod * PERSONA_SHARE) fail(`personality (spark): she leans in ${leansIn.toFixed(3)} rad on average, under ${PERSONA_SHARE} of her rest nod ${LOOK_REST.spark.nod}`);
    const leaf = idle.get('leaf')!;
    const hidden = Math.max(...of(leaf, 'nod'));
    if (hidden < LOOK_REST.leaf.nod + TUNING.peekNod * PERSONA_SHARE) fail(`personality (leaf): standing about 8 s her head goes down at most ${hidden.toFixed(3)} rad: she never hides her face (rest nod ${LOOK_REST.leaf.nod} + peekNod ${TUNING.peekNod})`);
    const boing = idle.get('boing')!;
    let stillest = Infinity;
    for (let i = 0; i + FPS / 2 <= boing.length; i += FPS / 10) stillest = Math.min(stillest, range(of(boing.slice(i, i + FPS / 2), 'lean')));
    if (stillest < TUNING.boingWiggle * PERSONA_SHARE) fail(`personality (boing): in some half second standing about she rocks only ${stillest.toFixed(3)} rad, under ${PERSONA_SHARE} of boingWiggle ${TUNING.boingWiggle}: she can keep still`);
    notes.push(`standing about, base tilts ${tilts.toFixed(2)}, Bubble leans ${back.toFixed(2)} and giggles ${giggles}x, Spark leans ${leansIn.toFixed(2)} and huffs ${huffs}x, Leaf hides to ${hidden.toFixed(2)}, Boing rocks >= ${stillest.toFixed(3)} every 0.5 s`);
  }

  // Walking.
  {
    const walk: Stretch = { seconds: 3, walking: 1, mood: 'determined' };
    const spark = play('spark', [walk])[0]!;
    const tall = of(spark, 'tall');
    const stomps = dips(tall, Math.max(...tall) - TUNING.stompDepth * 0.6);
    if (stomps < 4) fail(`personality (spark): walking 3 s she stomps ${stomps} times (squashes by 0.6 of stompDepth ${TUNING.stompDepth}), not 4 or more`);
    const skip = range(of(play('base', [walk])[0]!, 'lift'));
    if (skip < TUNING.cheerfulSkip * PERSONA_SHARE) fail(`personality (base): walking, her step lifts ${skip.toFixed(3)}, under ${PERSONA_SHARE} of cheerfulSkip ${TUNING.cheerfulSkip}: no skip`);
    const glide = mean(of(play('bubble', [walk])[0]!, 'lift')) - mean(of(idle.get('bubble')!, 'lift'));
    if (glide < TUNING.bubbleGlide * PERSONA_SHARE) fail(`personality (bubble): walking she floats ${glide.toFixed(3)} higher than standing, under ${PERSONA_SHARE} of bubbleGlide ${TUNING.bubbleGlide}`);
    notes.push(`walking, Spark stomps ${stomps}x in 3 s, base skips ${skip.toFixed(2)}, Bubble floats +${glide.toFixed(2)}`);
  }

  // Landing. The control stands through the jump, wearing the same not-idle
  // face, so it differs only in having landed.
  {
    const jump = (air: boolean): Stretch[] => [{ seconds: 1 }, { seconds: 0.3, onGround: !air, mood: 'surprised' }, { seconds: TUNING.boingReboundTime }];
    const rebounds = (look: Look): number[] => lifted(play(look, jump(true))[2]!, play(look, jump(false))[2]!);
    const boing = rebounds('boing');
    const first = Math.max(...boing);
    const bounces = peaks(boing, TUNING.boingRebound * 0.1);
    if (first < TUNING.boingRebound * 0.5) fail(`personality (boing): landing bounces her ${first.toFixed(3)} higher, under half her boingRebound ${TUNING.boingRebound}: no over-bounce`);
    if (bounces < 2) fail(`personality (boing): landing she rebounds ${bounces} times (above 0.1 of boingRebound), not 2 or more`);
    const base = Math.max(...rebounds('base').map(Math.abs));
    if (base > 0.01) fail(`personality (base): landing moves her ${base.toFixed(3)}: only Boing over-bounces`);
    notes.push(`landing, Boing rebounds ${bounces}x, first +${first.toFixed(2)}, base +${base.toFixed(2)}`);
  }

  // Bumped: the game shows 'ouch' for the first 0.55 of the bump.
  {
    const ouch = TUNING.bumpTime * 0.55;
    const bump: Stretch[] = [{ seconds: 1 }, { seconds: ouch, mood: 'ouch' }, { seconds: TUNING.crossTime }, { seconds: 1 }];
    const spark = play('spark', bump);
    const furious = share(spark[2]!, 'fierce');
    const stamps = dips(of(spark[2]!, 'tall'), Math.max(...of(spark[2]!, 'tall')) - TUNING.stompDepth * 0.6);
    const calmed = mostly(spark[3]!);
    if (furious < PERSONA_SHARE) fail(`personality (spark): after a bump she is furious for ${(furious * 100).toFixed(0)} % of her crossTime, under ${PERSONA_SHARE * 100} %`);
    if (stamps < 3) fail(`personality (spark): cross after a bump she stamps ${stamps} times, not 3 or more`);
    if (calmed !== 'cross') fail(`personality (spark): once her crossTime is over she wears '${calmed}', not 'cross' again`);
    const leaf = play('leaf', [{ seconds: 1 }, { seconds: ouch, mood: 'ouch' }, { seconds: TUNING.hideTime }]);
    const hides = Math.max(...of(leaf[2]!, 'nod')) - LOOK_REST.leaf.nod;
    if (hides < 0.25) fail(`personality (leaf): after a bump her head goes down only ${hides.toFixed(3)} rad more than it rests: she does not hide`);
    const bubble = play('bubble', [{ seconds: 1 }, { seconds: ouch, mood: 'ouch' }, { seconds: TUNING.giggleTime }]);
    if (mostly(bubble[1]!) !== 'surprised') fail(`personality (bubble): bumped she wears '${mostly(bubble[1]!)}', not a gasp ('surprised')`);
    if (share(bubble[2]!, 'happy') === 0) fail('personality (bubble): after a bump she never giggles');
    notes.push(`bumped, Spark furious ${(furious * 100).toFixed(0)} % of ${TUNING.crossTime} s with ${stamps} stamps, Leaf hides +${hides.toFixed(2)}, Bubble gasps then giggles`);
  }

  // A treat. The control wears another not-idle face instead, so it differs
  // only in the treat.
  {
    const treat = (mood: KeebKerbExpression): Stretch[] => [{ seconds: 1 }, { seconds: 0.6, mood, grin: mood === 'happy' ? 1 : 0 }, { seconds: 1 }];
    const leap = (look: Look): number => Math.max(...lifted(play(look, treat('happy'))[1]!, play(look, treat('surprised'))[1]!));
    const squeal = leap('boing');
    if (squeal < TUNING.squealHop * PERSONA_SHARE) fail(`personality (boing): a treat lifts her ${squeal.toFixed(3)} more, under ${PERSONA_SHARE} of squealHop ${TUNING.squealHop}: no squeal`);
    const hop = leap('base');
    if (hop < TUNING.treatHop * PERSONA_SHARE) fail(`personality (base): a treat lifts her ${hop.toFixed(3)} more, under ${PERSONA_SHARE} of treatHop ${TUNING.treatHop}`);
    for (const [look, face] of [['spark', 'fierce'], ['leaf', 'shy'], ['boing', 'gleeful']] as const) {
      const worn = mostly(play(look, treat('happy'))[1]!);
      if (worn !== face) fail(`personality (${look}): at a treat she wears '${worn}', not '${face}'`);
    }
    notes.push(`a treat, Boing leaps +${squeal.toFixed(2)}, base hops +${hop.toFixed(2)}`);
  }

  console.log(`${failures.length === before ? 'ok  ' : '    '} personality (the Artist's figure, as the game draws her): resting faces ${looks.map((look) => PERSONA_REST[look]).join('/')}, each drawn apart; ${notes.join('; ')}`);
}

// ------------------------------------------------------- the Artist's figure
// The hero and the pet the 3D Artist made (`glbFigure.ts`; the contract is
// `art/blend/KEEB_KERB_CONTRACT.md`), built from the very bytes the game ships,
// each look wearing its own parts in the pose, colours and faces the Artist's
// tables give.
{
  const before = failures.length;
  const notes: string[] = [];
  const tables = PERSONAS as unknown as {
    atlas: { cols: number; rows: number };
    eyeFrames: Record<string, number>;
    mouthFrames: Record<string, number>;
    expressions: Record<string, { eyes: string; mouth: string; cheekPuff: number; inhale: number; blink: string }>;
    slots: Record<string, [number, number, number]>;
    accents: Record<Ability, Record<string, keyof typeof PALETTE>>;
    coilRestHeight: number;
    personas: Record<Look, { lift: number; coils: boolean; bodyScale: number[]; quaternions: Record<string, number[]> }>;
  };

  // Both files build a figure: every node, joint and morph it asks for is there.
  const build = (asset: typeof ARTIST_HERO, name: string): ReturnType<typeof createKeebKerbGlbFigure> | null => {
    try {
      return createKeebKerbGlbFigure({ ...asset, atlas: new Texture() }, { outlines: false });
    } catch (error) {
      fail(`the Artist's figure (${name}): ${(error as Error).message}`);
      return null;
    }
  };
  const figure = build(ARTIST_HERO, 'hero');
  const pet = build(ARTIST_PET, 'pet');
  const looks: readonly Look[] = ['base', ...ABILITIES];
  const turnOff = (q: Quaternion, want: readonly number[]): number => 2 * Math.acos(Math.min(1, Math.abs(q.x * want[0]! + q.y * want[1]! + q.z * want[2]! + q.w * want[3]!)));

  if (figure) {
    const node = (name: string): Object3D => {
      const found = figure.root.getObjectByName(name);
      if (!found) throw new Error(`the Artist's figure has no ${name}`);
      return found;
    };
    // Each look: its own parts, and nothing of another's; its rest pose.
    let worstTurn = 0;
    for (const look of looks) {
      figure.rig.wearLook!(look === 'base' ? null : look);
      figure.pose({ stride: 0 });
      figure.root.updateMatrixWorld(true);
      const persona = tables.personas[look];
      for (const name of ['ear-L-0', 'ear-R-0', 'keebKerb-arm-L', 'keebKerb-arm-R']) {
        const off = turnOff(node(name).quaternion, persona.quaternions[name]!);
        worstTurn = Math.max(worstTurn, off);
        if (off > 0.01) fail(`the Artist's figure (${look}): ${name} rests ${off.toFixed(3)} rad from the Artist's pose`);
      }
      const item = look === 'base' ? null : figure.root.getObjectByName(`keebKerb-item-${look}`);
      if (item) {
        const off = turnOff(item.quaternion, persona.quaternions['itemInHandR']!);
        worstTurn = Math.max(worstTurn, off);
        if (off > 0.01) fail(`the Artist's figure (${look}): the item in her hand is held ${off.toFixed(3)} rad from the Artist's grip`);
      }
      const body = node('body');
      const lift = persona.lift + (persona.coils ? tables.coilRestHeight : 0);
      if (body.scale.toArray().some((value, k) => Math.abs(value - persona.bodyScale[k]!) > 1e-6) || Math.abs(body.position.y - lift) > 1e-6) {
        fail(`the Artist's figure (${look}): her body stands ${body.position.y.toFixed(3)} up, scaled ${body.scale.toArray().map((v) => v.toFixed(3)).join('/')}, not ${lift.toFixed(3)} and ${persona.bodyScale.join('/')}`);
      }
      const shown = new Set<string>();
      figure.root.traverseVisible((object) => {
        if (object instanceof Mesh) shown.add(object.name);
      });
      const own = look === 'spark' || look === 'leaf' || look === 'boing' ? `-${look}` : '';
      const wanted = new Set([`keebKerb-ear-L${own}`, `keebKerb-ear-R${own}`]);
      if (look !== 'base') wanted.add(`keebKerb-item-${look}`);
      if (look === 'bubble') wanted.add('keebKerb-item-bubble-film');
      if (look === 'boing') for (const side of ['L', 'R']) wanted.add(`keebKerb-coil-${side}-boing`);
      if (look === 'leaf') wanted.add('keebKerb-flower-leaf');
      const looksOwn = [...shown].filter((name) => /^keebKerb-(ear|item|coil|flower)-/.test(name));
      const missing = [...wanted].filter((name) => !shown.has(name));
      const extra = looksOwn.filter((name) => !wanted.has(name));
      if (missing.length > 0 || extra.length > 0) fail(`the Artist's figure (${look}): ${missing.length > 0 ? `does not show ${missing.join(', ')}` : ''}${missing.length > 0 && extra.length > 0 ? '; ' : ''}${extra.length > 0 ? `shows another look's ${extra.join(', ')}` : ''}`);
    }
    notes.push(`5 looks each show their own ears, item, springs and flower and rest within ${worstTurn.toFixed(3)} rad of the Artist's pose`);

    // Every vertex colour names a slot, and each look paints each slot as the
    // contract says: the approved colours, white for the face, and a power's
    // accents as PALETTE names them.
    const keysOf = new Map<string, { getX(i: number): number; getY(i: number): number; getZ(i: number): number; count: number }>();
    ARTIST_HERO.scene.traverse((object) => {
      const keys = object instanceof Mesh ? object.geometry.getAttribute('color') : undefined;
      if (keys) keysOf.set(object.name, keys);
    });
    const slotNames = Object.keys(tables.slots);
    let worstKey = 0;
    const slotOf = (keys: { getX(i: number): number; getY(i: number): number; getZ(i: number): number }, i: number): string => {
      let best = '';
      let bestOff = Infinity;
      for (const name of slotNames) {
        const key = tables.slots[name]!;
        const off = Math.max(Math.abs(keys.getX(i) - key[0]), Math.abs(keys.getY(i) - key[1]), Math.abs(keys.getZ(i) - key[2]));
        if (off < bestOff) {
          bestOff = off;
          best = name;
        }
      }
      worstKey = Math.max(worstKey, bestOff);
      return best;
    };
    const L = KEEB_KERB_LOOK;
    const base: Record<string, number> = { ...Object.fromEntries(QUARTERS.map((name, k) => [name, L.quarters[k]!])), face: 0xffffff, ear: L.bodyShade, earInner: L.earInner, boot: L.boot, cuff: L.bootCuff, stem: L.sproutStem, leaf: L.sproutLeaf, paw: L.face };
    const want = new Color();
    let painted = 0;
    let wrong = 0;
    let wrongAt = '';
    for (const look of looks) {
      figure.rig.wearLook!(look === 'base' ? null : look);
      figure.rig.paint(null);
      const colours: Record<string, number> = { ...base };
      if (look !== 'base') for (const [slot, name] of Object.entries(tables.accents[look])) colours[slot] = PALETTE[name];
      figure.root.traverse((object) => {
        if (!(object instanceof Mesh) || isOutlineMesh(object)) return;
        const keys = keysOf.get(object.name);
        const paint = object.geometry.getAttribute('color');
        if (!keys || !paint) return;
        for (let i = 0; i < keys.count; i++) {
          const slot = slotOf(keys, i);
          const colour = colours[slot];
          if (colour === undefined) continue;
          want.setHex(colour);
          painted++;
          if (Math.abs(paint.getX(i) - want.r) + Math.abs(paint.getY(i) - want.g) + Math.abs(paint.getZ(i) - want.b) > 1e-4) {
            if (wrong++ === 0) wrongAt = `${look}, ${object.name} vertex ${i} (${slot})`;
          }
        }
      });
    }
    if (worstKey > 0.02) fail(`the Artist's figure: a vertex colour is ${worstKey.toFixed(3)} from every slot's key (the contract says within 0.02)`);
    if (wrong > 0) fail(`the Artist's figure: ${wrong} of ${painted} vertices are not painted their slot's colour, first ${wrongAt}`);
    notes.push(`${painted} vertices in 5 looks painted their slot's colour (keys within ${worstKey.toFixed(3)})`);

    // The face: each expression's eyes and mouth are the atlas cells its
    // table names, its cheeks as puffed, and a blink shuts the eyes.
    figure.rig.wearLook!(null);
    let eyes: Mesh | null = null;
    let mouth: Mesh | null = null;
    let body: SkinnedMesh | null = null;
    figure.root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const material = (object.material as Material).name;
      if (material === 'keebKerb-eyes') eyes = object;
      else if (material === 'keebKerb-mouth') mouth = object;
      else if (object instanceof SkinnedMesh && object.name.startsWith('keebKerb-body')) body = object;
    });
    const cellOf = (frame: number | undefined): string => (frame === undefined ? 'none' : `${(frame % tables.atlas.cols) / tables.atlas.cols},${Math.floor(frame / tables.atlas.cols) / tables.atlas.rows}`);
    const shows = (mesh: Mesh | null): string => {
      const map = (mesh?.material as { map?: Texture | null } | undefined)?.map;
      return map ? `${map.offset.x},${map.offset.y}` : 'no atlas';
    };
    const influence = (name: string): number => {
      const one = body as SkinnedMesh | null;
      const index = one?.morphTargetDictionary?.[name];
      return index === undefined ? NaN : one!.morphTargetInfluences![index]!;
    };
    let faces = 0;
    for (const [name, face] of Object.entries(tables.expressions)) {
      if (name === 'inhaling') figure.pose({ inhale: 1, stride: 0 });
      else figure.pose({ expression: name as KeebKerbExpression, stride: 0 });
      faces++;
      if (shows(eyes) !== cellOf(tables.eyeFrames[face.eyes])) fail(`the Artist's figure (${name}): the eyes show cell ${shows(eyes)}, not '${face.eyes}' (${cellOf(tables.eyeFrames[face.eyes])})`);
      // Painted while it is shut; once it opens there is only the real one.
      const real = name === 'inhaling';
      const painted = real ? NO_PAINTED_MOUTH : tables.mouthFrames[face.mouth];
      if (shows(mouth) !== cellOf(painted) || influence(MOUTH_MORPH) > 0 !== real) fail(`the Artist's figure (${name}): the mouth shows cell ${shows(mouth)}, not ${cellOf(painted)}, and the real one is ${influence(MOUTH_MORPH)} open`);
      if (!real) {
        figure.pose({ expression: name as KeebKerbExpression, mouthOpen: 0.01, stride: 0 });
        if (shows(mouth) !== cellOf(NO_PAINTED_MOUTH) || !(influence(MOUTH_MORPH) > 0 && influence(MOUTH_MORPH) < 0.25)) fail(`the Artist's figure (${name}): just opened, the mouth shows cell ${shows(mouth)} and the real one is ${influence(MOUTH_MORPH)} open`);
        figure.pose({ expression: name as KeebKerbExpression, stride: 0 });
      }
      if (!(Math.abs(influence('cheekPuff') - face.cheekPuff) < 1e-6)) fail(`the Artist's figure (${name}): cheeks puffed ${influence('cheekPuff')}, not ${face.cheekPuff}`);
      if (name !== 'inhaling') {
        figure.pose({ expression: name as KeebKerbExpression, blink: 1, stride: 0 });
        if (shows(eyes) !== cellOf(tables.eyeFrames[face.blink])) fail(`the Artist's figure (${name}): a blink shows cell ${shows(eyes)}, not '${face.blink}'`);
      }
    }
    figure.pose({ inhale: 1, stride: 0 });
    if (!(influence(MOUTH_MORPH) > 0.7)) fail(`the Artist's figure: inhaling, her mouth is ${influence(MOUTH_MORPH)} open, not wide`);
    const drawn = (name: string): string => {
      const face = tables.expressions[name]!;
      return `${face.eyes}/${face.mouth}/${face.cheekPuff}`;
    };
    const resting = ['calm', ...looks.map((look) => PERSONA_REST[look])];
    if (new Set(resting.map(drawn)).size !== resting.length) fail(`the Artist's figure: the resting faces ${resting.join('/')} are not all drawn apart (${resting.map(drawn).join(', ')})`);
    notes.push(`${faces} expressions show their own eye and mouth cells and cheeks, and blink`);
    figure.dispose();
  }

  // The pet's file: a figure, and its ears hold their shape standing still.
  if (pet) {
    const live = createKeebKerbGlbFigure(ARTIST_PET, { outlines: false, earPhysics: TUNING });
    for (let i = 0; i <= 180; i++) live.pose({ time: 3, dt: i === 0 ? 0 : 1 / 60, stride: 0 });
    pet.pose({ time: 3, stride: 0 });
    live.root.updateMatrixWorld(true);
    pet.root.updateMatrixWorld(true);
    let off = 0;
    for (const side of ['L', 'R']) {
      for (const k of [1, 2, 3, 'tip']) {
        const a = new Vector3().setFromMatrixPosition(live.root.getObjectByName(`ear-${side}-${k}`)!.matrixWorld);
        off = Math.max(off, a.distanceTo(new Vector3().setFromMatrixPosition(pet.root.getObjectByName(`ear-${side}-${k}`)!.matrixWorld)));
      }
    }
    if (off > ARTIST_EAR_HOLD) fail(`the Artist's figure (pet): standing still 3 s its ears rest ${off.toFixed(3)} from their modelled shape (most ${ARTIST_EAR_HOLD})`);
    notes.push(`the pet's file builds and its ears rest ${off.toFixed(3)} from their shape`);
    live.dispose();
    pet.dispose();
  }

  console.log(`${failures.length === before ? 'ok  ' : '    '} the Artist's figure: ${notes.join('; ')}`);
}

if (failures.length > 0) {
  console.error(`\ncheck:keeb-kerb FAILED (${failures.length}):`);
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log(`\ncheck:keeb-kerb: ${LEVELS.length} levels well-formed and finished by a scripted run; the moves and the copy abilities work, each power transforms her, her ragdoll ears stay out of her head and settle, and every look has its personality.`);
