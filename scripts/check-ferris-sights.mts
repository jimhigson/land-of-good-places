/**
 * **What she sees out of the Space Ferris Wheel's car**, looking straight ahead
 * and touching nothing: for every thing in the show, how much of its outline is
 * on the screen with nothing before it, second by second, on an upright phone
 * and on a laptop.
 *
 * The least each may be is what the ride gave before it was remodelled (Jim,
 * 28 Dec 2026: *"it is much more difficult now than in the old wheel to see the
 * various items in space there's more obscured"*), measured by this same script
 * on the park as it was: {@link BEFORE}. And nothing but her car is round her in space, and leaving in
 * the middle of it gives the park back.
 *
 * And each friend comes near enough to fill at least {@link BIG} of the screen's
 * shorter side, whole and with nothing before it, for {@link BIG_FOR} seconds
 * (Jim, 28 Dec 2026: *"large enough to see clearly and take up a lot of the
 * screen"*), on a phone held either way as well.
 *
 * And the alien waves: what moves the most of what is drawn of it goes a good way
 * across the screen and back, in her sight all the while, before she taps and
 * further after.
 *
 * And nothing else in the show is behind the alien or touching it, in any car on
 * any screen, from when she is asked to wave until it has answered her.
 *
 * In the way are the car, its pet, whatever else is drawn round her, and the
 * words at the top of the screen while they are up. What is said of a thing is
 * said only while the thing is in the front window, on either screen.
 */
import './headless-dom.mjs';
import './headless-canvas.mjs';
import './lib/eagerInteriors.mts';
import { setViewport } from './headless-dom.mjs';
import { InstancedMesh, Matrix4, Mesh, Raycaster, Sphere, Vector3, type Camera, type Material, type Object3D } from 'three';
import { FerrisWheelRide } from '../src/world/ferrisWheel/FerrisWheelRide.ts';
import { CAR_KINDS } from '../src/minigames/ferrisWheel/carPlan.ts';
import { SPACE_FROM, SPACE_TO } from '../src/minigames/ferrisWheel/flight.ts';
import { gameStore } from '../src/state/index.ts';
import type { Player } from '../src/entities/Player.ts';
import type { FrameContext } from '../src/core/types.ts';

/** Where the words are on each, as the browser lays them out; a second line is this much more. */
const A_LINE = 29;
const SCREENS = [
  { name: '390x844', width: 390, height: 844, a_letter: 12.2, words: { top: 110, foot: 166 } },
  { name: '1440x900', width: 1440, height: 900, a_letter: 12.8, words: { top: 27, foot: 88 } },
  { name: '844x390', width: 844, height: 390, a_letter: 12.2, words: { top: 11, foot: 68 } },
] as const;
/** The two the live ride was measured on. */
const MEASURED_BEFORE = SCREENS.slice(0, 2);
/** Those that come right up to her: at least this share of the screen's shorter side across, whole, for this long. */
const FRIENDS = ['ripika', 'alien', 'nebula', 'turtles'] as const;
const BIG = 0.7;
const BIG_FOR = 4;
const WHOLE = 0.98;
/**
 * How far the alien's hand must swing as it comes up, and again once she has
 * waved to it, as a share of the screen's shorter side. The one Jim saw not wave
 * (29 Dec 2026) swung its by 0.05, all of it behind its own body and saucer.
 */
const WAVES = 0.2;
const WAVES_BACK = 0.3;
/** How many of the points that move the most are looked for, and how often they must be in sight. */
const HAND_POINTS = 24;
const IN_SIGHT = 0.8;
/** The least between the alien and anything else in the show, as a share of the shorter side; and how long after she is asked she waves, seconds: at once, and slowly. */
const APART = 0.01;
const WAVES_AFTER = [0.2, 2] as const;
/** How often a friend is looked at, seconds. */
const LOOK = 0.5;
const ITEMS = ['alien', 'nebula', 'ripika', 'turtles', 'moon', 'earth', 'planet:0', 'planet:1', 'planet:2'] as const;
type Item = (typeof ITEMS)[number];
/** A turn of the head to who sits beside her, radians. */
const PET_TURN = 1.3;
/** Rays across an item, each way. */
const ACROSS = 21;

/** As much of her as the ride asks for. */
const rider = (endRide: () => void = () => {}): Player =>
  ({ beginRide: () => {}, endRide, teleportTo: () => {}, setRidePose: () => {}, setRideFrame: () => {}, position: new Vector3(), facing: 0, group: { visible: false }, label: { withhold: () => {} } }) as unknown as Player;

const under = (node: Object3D | null, name: string): boolean => node !== null && (node.name === name || under(node.parent, name));

interface Seen {
  /** Seconds of the whole of it, looking straight ahead: a half seen for two seconds is one. */
  ahead: number;
  /** How many times it was looked for: once a second while it is out. */
  looks: number;
  /** Seconds it is there whole and big, and the most of the shorter side it fills while whole. */
  big: number;
  most: number;
}

/** Private parts of the ride, by name: the park's own ride before the remodelling had the same ones. */
type Inside = Record<string, { root: Object3D } | null> & { clock: number };

const meanOf = (seen: Map<string, Seen>, item: Item): number => {
  const it = seen.get(`${item} if she turns to it`);
  return it ? it.ahead / it.looks : 0;
};

/** Which thing some words are about. */
const NAMED: readonly (readonly [RegExp, Item])[] = [[/saucer|alien/i, 'alien'], [/nebula/i, 'nebula'], [/ripika/i, 'ripika'], [/turtles/i, 'turtles']];

/** Every word said of a thing, and how much of the thing was in the front window as it was said. */
let captions: { text: string; item: Item; screen: string; share: number }[] = [];

/** The most of RiPika that the words have covered while it waits, by screen. */
const hidden = new Map<string, number>();

/** `words`: only what is said, on this one screen, which is what the ride goes by. */
function sights(car: string | undefined, screens: readonly (typeof SCREENS)[number][] = SCREENS, onlyWords = false): Map<string, Seen> {
  const ride = new FerrisWheelRide(
    null as never,
    new Proxy({}, { get: (_, name) => (name === 'carAtThePad' ? () => 0 : () => {}) }) as never,
  );
  ride.attachPlayer(rider());
  const uid = 'sights';
  const state = gameStore.get() as unknown as { inventory: unknown[] };
  state.inventory = [{ id: 'pet.ripika', uid, following: true }];
  (ride as unknown as { attachParade(p: unknown): void }).attachParade({ frontOfLine: () => ({ uid }) });
  if (car) (ride as unknown as { askForCar(kind: string): boolean }).askForCar(car);
  let words = '';
  /** What has just been said of something, until the next look. */
  const said: { item: Item; text: string }[] = [];
  let wordsUntil = -1;
  let now = 0;
  ride.onMoment = (moment) => {
    if (moment.kind !== 'shout') return;
    words = moment.text;
    wordsUntil = now + (moment.seconds ?? 2.4);
    const item = NAMED.find(([word]) => word.test(moment.text))?.[1];
    if (item) said.push({ item, text: moment.text });
  };
  ride.requestBoard();
  setViewport(screens[0]!.width, screens[0]!.height);
  ride.rideView!.resize(screens[0]!.width, screens[0]!.height);
  const inside = ride as unknown as Inside;
  if (ride.companionsAboard !== 1) throw new Error('check:ferris-sights: her pet is not in the car with her');

  const seen = new Map<string, Seen>();
  const ray = new Raycaster();
  // The car is drawn on a layer of its own, over the finished frame.
  ray.layers.enableAll();
  const eye = new Vector3();
  const ball = new Sphere();
  const round = new Sphere();
  const to = new Vector3();
  const [right, up] = [new Vector3(), new Vector3()];
  const of = (key: string): Seen => {
    const it = seen.get(key) ?? { ahead: 0, looks: 0, big: 0, most: 0 };
    seen.set(key, it);
    return it;
  };
  const add = (key: string, share: number): void => {
    const it = of(key);
    it.ahead += share;
    it.looks += 1;
  };

  const STEP = 1 / 30;
  for (let frame = 0; ride.isRiding && frame < 200 / STEP; frame += 1) {
    now = frame * STEP;
    ride.update({ dt: STEP, elapsed: now, input: { justPressed: () => false } } as unknown as FrameContext);
    if (!ride.rideView || (ride as unknown as { cardTime: number }).cardTime >= 0) break;
    const near = !onlyWords && frame % (LOOK / STEP) === 0;
    if (!near && said.length === 0) continue;
    const named = said.splice(0);
    const looking = !onlyWords && frame % 30 === 0;
    const space = inside['space']!.root;
    if (!space.visible) continue;
    ride.group.updateMatrixWorld(true);
    const camera = ride.rideView.camera;
    camera.getWorldPosition(eye);

    const blockers: Object3D[] = [];
    ride.group.traverseVisible((node) => {
      if (!(node instanceof Mesh) || (node.material as Material).transparent || node.name === 'hit') return;
      if (under(node, 'ferrisWheel:show') || under(node, 'ferris:clouds')) return;
      blockers.push(node);
    });
    if (now > SPACE_FROM && now < SPACE_TO) {
      const others = blockers.filter((node) => !under(node, 'carriage'));
      if (others.length > 0) throw new Error(`check:ferris-sights: in space there is more than her car round her: ${others.map((node) => node.name).join(', ')}`);
    }
    if (blockers.length === 0) throw new Error('check:ferris-sights: there is no car round her');

    for (const { item, text } of named) if (!inside[item]?.root.visible) captions.push({ text, item, screen: 'any', share: 0 });
    for (const item of ITEMS) {
      const comes = near && (FRIENDS as readonly Item[]).includes(item);
      if (!looking && !comes && !named.some((it) => it.item === item)) continue;
      const root = inside[item]?.root ?? space.getObjectByName(item);
      if (!root) throw new Error(`check:ferris-sights: no ${item} in the show`);
      if (!root.visible || root.scale.x < 0.5) continue;
      const parts: Object3D[] = [];
      root.getWorldPosition(ball.center);
      ball.radius = 0;
      root.traverseVisible((node) => {
        if (!(node instanceof Mesh) || node.name === 'hit') return;
        parts.push(node);
        if (node instanceof InstancedMesh) node.computeBoundingSphere();
        else node.geometry.computeBoundingSphere();
        round.copy(node instanceof InstancedMesh ? node.boundingSphere! : node.geometry.boundingSphere!).applyMatrix4(node.matrixWorld);
        ball.radius = Math.max(ball.radius, round.center.distanceTo(ball.center) + round.radius);
      });
      to.copy(ball.center).sub(eye);
      const far = to.length();
      right.crossVectors(to, camera.up).normalize();
      up.crossVectors(right, to).normalize();
      // Its outline: every way she could look that meets it.
      const ways: Vector3[] = [];
      const wide = Math.min(0.95, ball.radius / far);
      for (let i = 0; i < ACROSS; i += 1) for (let j = 0; j < ACROSS; j += 1) {
        const [u, v] = [((i + 0.5) / ACROSS) * 2 - 1, ((j + 0.5) / ACROSS) * 2 - 1];
        const way = to.clone().normalize().addScaledVector(right, u * Math.tan(Math.asin(wide))).addScaledVector(up, v * Math.tan(Math.asin(wide))).normalize();
        ray.set(eye, way);
        ray.camera = camera;
        ray.far = Infinity;
        if (ray.intersectObjects(parts, false).length > 0) ways.push(way);
      }
      if (ways.length < ACROSS) throw new Error(`check:ferris-sights: only ${ways.length} rays met the ${item}: its outline is not measured`);
      const open = ways.filter((way) => {
        ray.set(eye, way);
        return ray.intersectObjects(blockers, false).length === 0;
      });
      if (looking) add(`${item} if she turns to it`, open.length / ways.length);
      for (const screen of screens) {
        setViewport(screen.width, screen.height);
        ride.rideView.resize(screen.width, screen.height);
        const reads = now < wordsUntil;
        const long = 46 + words.length * screen.a_letter;
        const half = Math.min(long, screen.width - 20) / 2;
        const foot = screen.words.foot + (long > screen.width - 20 ? A_LINE : 0);
        let behind = 0;
        let there = 0;
        let [left, side, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
        for (const way of open) {
          const at = to.copy(eye).addScaledVector(way, 10).project(camera);
          if (at.z > 1 || Math.abs(at.x) > 1 || Math.abs(at.y) > 1) continue;
          const [x, y] = [(at.x * screen.width) / 2, screen.height * (0.5 - at.y / 2)];
          if (reads && Math.abs(x) < half && y < foot && y > screen.words.top) {
            behind += 1;
            continue;
          }
          there += 1;
          [left, side, low, high] = [Math.min(left, x), Math.max(side, x), Math.min(low, y), Math.max(high, y)];
        }
        if (comes && there / ways.length >= WHOLE) {
          const fills = Math.max(side - left, high - low) / Math.min(screen.width, screen.height);
          const it = of(`${item} ${screen.name}`);
          it.most = Math.max(it.most, fills);
          if (fills >= BIG) it.big += LOOK;
        }
        // Waiting to one side while the others are by, it is not behind what is said of them.
        if (item === 'ripika' && now > SPACE_FROM + 9.6 && now < SPACE_FROM + 30) hidden.set(screen.name, Math.max(hidden.get(screen.name) ?? 0, behind / ways.length));
        if (looking) add(`${item} ${screen.name}`, there / ways.length);
        for (const { item: of, text } of named) if (of === item) captions.push({ text, item, screen: screen.name, share: there / ways.length });
      }
    }
  }
  ride.dispose();
  return seen;
}

/**
 * The live ride of 28 Dec 2026 (`cad6389a3`), by this script: seconds of the
 * whole of each thing, on the phone and on the laptop, and the share of it she
 * could see if she turned to it, on average.
 */
const BEFORE: Readonly<Record<Item, readonly [phone: number, laptop: number, turned: number]>> = {
  alien: [0.0, 0.0, 0.86],
  nebula: [0.0, 0.0, 0.91],
  ripika: [18.9, 24.4, 0.82],
  turtles: [4.8, 6.8, 0.76],
  moon: [0.0, 0.0, 0.95],
  earth: [11.3, 8.5, 0.20],
  'planet:0': [0.0, 0.0, 0.69],
  'planet:1': [0.0, 0.0, 0.85],
  'planet:2': [2.9, 19.6, 0.30],
};

const failures: string[] = [];
const say = (ok: boolean, line: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`);
  if (!ok) failures.push(line);
};

// --- the alien's wave -----------------------------------------------------------------------
for (const { name, width, height } of SCREENS) {
  const ride = new FerrisWheelRide(null as never, new Proxy({}, { get: (_, hook) => (hook === 'carAtThePad' ? () => 0 : () => {}) }) as never);
  ride.attachPlayer(rider());
  ride.askForCar('rocket');
  ride.requestBoard();
  const { camera } = ride.rideView!;
  ride.rideView!.resize(width, height);
  const inside = ride as unknown as Inside;
  let elapsed = 0;
  const step = (press = false): void => {
    elapsed += 1 / 30;
    ride.update({ dt: 1 / 30, elapsed, input: { justPressed: (key: string) => press && key === 'jump' } } as unknown as FrameContext);
  };
  const eye = new Vector3();
  const at = new Vector3();
  const ray = new Raycaster();
  ray.layers.enableAll();
  /** Over a second and a bit, twice: how far what moves the most of it goes on the screen beside its own middle, as a share of its shorter side, and how often that is seen. */
  const swing = (): { far: number; seen: number } => {
    const alien = inside['alien']!.root;
    const parts: Mesh[] = [];
    alien.traverseVisible((node) => {
      if (node instanceof Mesh && !(node instanceof InstancedMesh) && node.name !== 'hit') parts.push(node);
    });
    const points = parts.flatMap((mesh) => Array.from({ length: Math.ceil(mesh.geometry.getAttribute('position').count / 3) }, (_, i) => ({ mesh, vertex: i * 3, left: Infinity, right: -Infinity, low: Infinity, high: -Infinity, seen: 0, looks: 0 })));
    const place = ({ mesh, vertex }: (typeof points)[number]): Vector3 => mesh.getVertexPosition(vertex, at).applyMatrix4(mesh.matrixWorld);
    const watch = (each: () => void): void => {
      for (let frame = 0; frame < 36; frame += 1) {
        step();
        if (frame % 3 !== 0) continue;
        ride.group.updateMatrixWorld(true);
        camera.getWorldPosition(eye);
        each();
      }
    };
    const travel = ({ left, right, low, high }: (typeof points)[number]): number => Math.hypot(right - left, high - low) / Math.min(width, height);
    const middle = new Vector3();
    watch(() => {
      alien.getWorldPosition(middle).project(camera);
      for (const point of points) {
        const { x, y } = place(point).project(camera);
        const [px, py] = [((x - middle.x) * width) / 2, ((y - middle.y) * height) / 2];
        [point.left, point.right, point.low, point.high] = [Math.min(point.left, px), Math.max(point.right, px), Math.min(point.low, py), Math.max(point.high, py)];
      }
    });
    const hand = points.sort((a, b) => travel(b) - travel(a)).slice(0, HAND_POINTS);
    const before: Object3D[] = [];
    ride.group.traverseVisible((node) => {
      if (node instanceof Mesh && node.name !== 'hit' && !(node.material as Material).transparent && (under(node, 'carriage') || under(node, alien.name))) before.push(node);
    });
    watch(() => {
      for (const point of hand) {
        const away = place(point).distanceTo(eye);
        ray.set(eye, at.clone().sub(eye).normalize());
        // Its own near side may be a hand's thickness in front of it.
        ray.far = away - 0.35;
        point.looks += 1;
        const on = at.project(camera);
        if (Math.abs(on.x) < 1 && Math.abs(on.y) < 1 && ray.intersectObjects(before, false).length === 0) point.seen += 1;
      }
    });
    return { far: hand.reduce((sum, point) => sum + travel(point), 0) / hand.length, seen: hand.reduce((sum, point) => sum + point.seen / point.looks, 0) / hand.length };
  };
  const percent = (share: number): string => `${(share * 100).toFixed(0)}%`;
  while (inside.clock < SPACE_FROM + 9.6) step();
  const comes = swing();
  step(true);
  for (let i = 0; i < 9; i += 1) step();
  const back = swing();
  say(
    comes.far >= WAVES && comes.seen >= IN_SIGHT,
    `${name}: as it comes the alien's hand swings ${percent(comes.far)} of the shorter side (${WAVES * 100}% is the least), in sight ${percent(comes.seen)} of the time (${IN_SIGHT * 100}%)`,
  );
  say(
    back.far >= WAVES_BACK && back.far > comes.far && back.seen >= IN_SIGHT,
    `${name}: waved to, it swings ${percent(back.far)} (${WAVES_BACK * 100}% is the least, and more than before), in sight ${percent(back.seen)} of the time`,
  );
  ride.dispose();
}

// --- nothing behind the alien ---------------------------------------------------------------
/** Where every other point of what is drawn of it is on the screen, pixels; only those on it. */
function drawnAt(root: Object3D, camera: Camera, width: number, height: number): [number, number][] {
  const at = new Vector3();
  const [one, whole] = [new Matrix4(), new Matrix4()];
  const points: [number, number][] = [];
  root.traverseVisible((node) => {
    if (!(node instanceof Mesh) || node.name === 'hit') return;
    const count = node.geometry.getAttribute('position').count;
    for (let k = 0; k < (node instanceof InstancedMesh ? node.count : 1); k += 1) {
      whole.copy(node.matrixWorld);
      if (node instanceof InstancedMesh) {
        node.getMatrixAt(k, one);
        whole.multiply(one);
      }
      for (let i = 0; i < count; i += 2) {
        node.getVertexPosition(i, at).applyMatrix4(whole).project(camera);
        if (at.z < 1 && Math.abs(at.x) < 1 && Math.abs(at.y) < 1) points.push([((at.x + 1) * width) / 2, ((1 - at.y) * height) / 2]);
      }
    }
  });
  return points;
}

for (const kind of CAR_KINDS) for (const { name, width, height } of SCREENS) {
  let [least, whose, when, looks] = [Infinity, '', 0, 0];
  for (const after of WAVES_AFTER) {
    const ride = new FerrisWheelRide(null as never, new Proxy({}, { get: (_, hook) => (hook === 'carAtThePad' ? () => 0 : () => {}) }) as never);
    ride.attachPlayer(rider());
    ride.askForCar(kind);
    ride.requestBoard();
    ride.rideView!.resize(width, height);
    const { camera } = ride.rideView!;
    const inside = ride as unknown as Inside;
    let [asked, answered] = [Infinity, Infinity];
    ride.onMoment = (moment) => {
      if (moment.kind !== 'shout') return;
      if (/the alien to wave/.test(moment.text)) asked = inside.clock;
      if (/alien waves back/.test(moment.text)) answered = inside.clock + (moment.seconds ?? 2.4);
    };
    for (let frame = 0; inside.clock < Math.min(answered, SPACE_FROM + 20); frame += 1) {
      const press = answered === Infinity && inside.clock > asked + after;
      ride.update({ dt: 1 / 30, elapsed: frame / 30, input: { justPressed: (key: string) => press && key === 'jump' } } as unknown as FrameContext);
      if (asked === Infinity || frame % 6 !== 0) continue;
      ride.group.updateMatrixWorld(true);
      const alien = drawnAt(inside['alien']!.root, camera, width, height);
      if (alien.length < 100) throw new Error(`check:ferris-sights: only ${alien.length} points of the alien are on the screen while it answers`);
      looks += 1;
      for (const item of ITEMS) {
        // The Earth is under everything.
        if (item === 'alien' || item === 'earth') continue;
        const root = inside[item]?.root ?? inside['space']!.root.getObjectByName(item);
        if (!root) throw new Error(`check:ferris-sights: no ${item} in the show`);
        if (!root.visible) continue;
        for (const [x, y] of drawnAt(root, camera, width, height)) for (const [ax, ay] of alien) {
          const gap = Math.hypot(x - ax, y - ay);
          if (gap < least) [least, whose, when] = [gap, item, inside.clock - SPACE_FROM];
        }
      }
    }
    if (answered === Infinity) throw new Error('check:ferris-sights: the alien never answered');
    ride.dispose();
  }
  say(
    looks > 20 && least >= APART * Math.min(width, height),
    `${kind} ${name}: nothing is behind the alien while it answers: nearest is ${whose || 'nothing'}, ${least.toFixed(0)} px off at ${when.toFixed(1)} s in space (${(APART * Math.min(width, height)).toFixed(0)} is the least)`,
  );
}

for (const kind of CAR_KINDS) {
  hidden.clear();
  // Upright and wide by turns: the friends keep to different ways past.
  const seen = sights(kind, SCREENS.filter(({ width, height }) => width < height));
  for (const [key, wide] of sights(kind, SCREENS.filter(({ width, height }) => width > height))) {
    const tall = seen.get(key);
    if (!tall || wide.ahead / wide.looks < tall.ahead / tall.looks) seen.set(key, wide);
  }
  console.log(`\n${kind}: seconds of the whole of it, straight ahead (as it was before)`);
  for (const item of ITEMS) {
    const [phone, laptop, turned] = MEASURED_BEFORE.map(({ name }) => seen.get(`${item} ${name}`)?.ahead ?? 0).concat(meanOf(seen, item)) as [number, number, number];
    const was = BEFORE[item];
    say(
      phone >= was[0] && laptop >= was[1] && turned >= was[2] - 0.01,
      `${item.padEnd(9)} 390x844 ${phone.toFixed(1)} (${was[0]})  1440x900 ${laptop.toFixed(1)} (${was[1]})  turned to: ${(turned * 100).toFixed(0)}% (${(was[2] * 100).toFixed(0)}%)`,
    );
  }
  for (const item of FRIENDS) {
    const each = SCREENS.map(({ name }) => ({ name, big: 0, most: 0, ...seen.get(`${item} ${name}`) }));
    say(
      each.every(({ big }) => big >= BIG_FOR),
      `${item.padEnd(9)} fills ${BIG * 100}% of the shorter side, whole, for ${each.map(({ name, big, most }) => `${big.toFixed(1)} s at ${name} (at most ${(most * 100).toFixed(0)}%)`).join(', ')}; ${BIG_FOR} s is the least`,
    );
  }
  say(hidden.size === SCREENS.length && [...hidden.values()].every((share) => share < 0.03), `ripika    waits clear of the words: they cover at most ${[...hidden].map(([name, share]) => `${(share * 100).toFixed(0)}% at ${name}`).join(', ')}`);
  for (const screen of SCREENS) {
    captions = [];
    sights(kind, [screen], true);
    const early = captions.filter(({ share }) => share < 0.5);
    say(
      early.length === 0 && captions.length === 8,
      `${screen.name}: ${captions.length} of 8 captions, each with at least half of its thing in the front window${early.map(({ text, share }) => `; "${text}" ${(share * 100).toFixed(0)}%`).join('')}`,
    );
  }
}

// --- her pet, beside her -------------------------------------------------------------------
{
  const ride = new FerrisWheelRide(null as never, new Proxy({}, { get: (_, name) => (name === 'carAtThePad' ? () => 0 : () => {}) }) as never);
  ride.attachPlayer(rider());
  (ride as unknown as { attachParade(p: unknown): void }).attachParade({ frontOfLine: () => ({ uid: 'sights' }) });
  ride.requestBoard();
  const view = ride.rideView!;
  const step = (): void => ride.update({ dt: 1 / 30, elapsed: 0, input: { justPressed: () => false } } as unknown as FrameContext);
  while ((ride as unknown as Inside).clock < SPACE_FROM + 4) step();
  const pet = ride.group.getObjectByName('carriage')?.getObjectByName('ripikaHead');
  if (!pet) throw new Error('check:ferris-sights: her pet is not in the car');
  const at = new Vector3();
  for (const { name, width, height } of SCREENS) {
    view.resize(width, height);
    const shares = [0, PET_TURN].map((turn) => {
      view.point(-turn, turn ? -0.2 : -0.06);
      for (let i = 0; i < 60; i += 1) step();
      ride.group.updateMatrixWorld(true);
      let [all, there] = [0, 0];
      pet.traverseVisible((node) => {
        if (!(node instanceof Mesh)) return;
        const places = node.geometry.getAttribute('position');
        for (let i = 0; i < places.count; i += 5) {
          at.fromBufferAttribute(places, i).applyMatrix4(node.matrixWorld).project(view.camera);
          all += 1;
          if (at.z < 1 && Math.abs(at.x) < 1 && Math.abs(at.y) < 1) there += 1;
        }
      });
      return there / all;
    }) as [number, number];
    say(shares[1] > 0.5, `${name}: her pet's head is ${(shares[0] * 100).toFixed(0)}% in the picture looking straight ahead, and ${(shares[1] * 100).toFixed(0)}% with her head turned ${((PET_TURN * 180) / Math.PI).toFixed(0)} degrees to it (more than 50)`);
  }
  ride.dispose();
}

// --- leaving in the middle of it ----------------------------------------------------------
{
  const told = new Map<string, unknown>();
  const ride = new FerrisWheelRide(null as never, new Proxy({}, { get: (_, name) => (value: unknown) => { told.set(String(name), value); return 0; } }) as never);
  let putDown = 0;
  ride.attachPlayer(rider(() => { putDown += 1; }));
  ride.askForCar('rocket');
  ride.requestBoard();
  const until = (clock: number): void => {
    while ((ride as unknown as Inside).clock < clock) ride.update({ dt: 1 / 30, elapsed: 0, input: { justPressed: () => false } } as unknown as FrameContext);
  };
  until((SPACE_FROM + SPACE_TO) / 2);
  say(told.get('setParkVisible') === false && told.get('setSpaceFactor') === 1 && told.get('setParkWheelVisible') === false, 'in space the park and its wheel are put away');
  ride.endRide();
  say(
    putDown === 1 && !ride.isRiding && ride.rideView === null && !ride.group.visible && told.get('setParkVisible') === true && told.get('setParkWheelVisible') === true && told.get('setElsewhereVisible') === true && told.get('setSpaceFactor') === 0 && told.has('standWheelAt'),
    'leaving in space puts her down once, and the park, its wheel and its sky are back',
  );
  ride.requestBoard();
  say(ride.isRiding && (ride as unknown as Inside).clock === 0, 'and she can ride again, from the launch pad');
  ride.dispose();
}

if (failures.length > 0) {
  console.error(`\ncheck:ferris-sights: ${failures.length} failed.`);
  process.exit(1);
}
console.log('check:ferris-sights: everything in the show is seen at least as well as it was, in every car.');
