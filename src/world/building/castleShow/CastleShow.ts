import { BoxGeometry, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Quaternion, Vector3, type Camera, type Object3D, type Scene, type Sphere } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KID_SKIN_TONES } from '../../../art/models/kid';
import type { Collider, Physics } from '../../../physics/Physics';
import type { SolidShape } from '../../../physics/solids';
import { toonMaterial } from '../../../art/style/materials';
import { NOT_IN_SHADOW_MAP } from '../../../core/detail';
import { smoothstep } from '../../../core/mathUtils';
import { planesRound, shutIn } from '../../../core/shutIn';
import { KID_HEIGHT } from '../../../art/models/kidHeight';
import { BUILDING_SLAB, PLAYER_RADIUS } from '../../../core/constants';
import { CART_BODY_LENGTH, CART_ENVELOPE } from '../../coaster/cart';
import { CASTLE_WINDOWS, WINDOW_HEAD_Y, WINDOW_SILL_Y } from '../../coaster/castleWindows';
import type { KnightStop } from '../../coaster/hallRun';
import type { CoasterRoute } from '../../coaster/route';
import { markBentOntoSphere, sphereSegments } from '../../geo/warp';
import { CASTLE_INNER_X, CASTLE_INNER_Z, CASTLE_OUTER_X, CASTLE_WALL_HEIGHT, WINDOW_TRACK_Y } from '../cruiserWindow';
import { castleQuaternionAt, castleToWorld, worldToCastle } from '../layout';
import { FLOOR_COLOURS, SHOW_CLOTHS, SHOW_COLOURS } from './colours';
import { CastleDoors, inHall, type Flier } from './CastleDoors';
import { ALONG, FRONT_ROW, knightsStand, SHOW_STAGE_GAP } from './frontRow';
import { castlePass, type CastlePass } from './pass';
import { Copies, Seen } from './Copies';
import { KNIGHT_SIZE, Knights, standing, type KnightSpot } from './Knights';
import { painted, showPart, showThing } from './props';
import { CAR_REACH, SolidCars } from '../../coaster/SolidCars';
import { herUpThere, nearHerUpThere } from '../../upThere';
import { hallLitIn, lampYaw, SpotLights, type LampSpot } from './SpotLights';
import { RoomSight, type Opening } from './sight';

/** The raised floor's top at the windows, castle-local: a small step under their sills. */
export const SHOW_FLOOR_Y = WINDOW_SILL_Y - 0.2;
/** And between them, a ramp down from either window: low enough to stand under the track with a train going over. */
export const SHOW_TRENCH_Y = Math.min(SHOW_FLOOR_Y, WINDOW_TRACK_Y - CART_ENVELOPE.below - KID_HEIGHT - 0.05);
/** The underside: over the front door's top, so it is never in the doorway. The trench hangs below it. */
const UNDER_Y = 3.9;
const TRENCH_THICK = 0.12;
/** The two stages' top: high enough that a knight looks her in the eye. */
export const SHOW_STAGE_Y = SHOW_FLOOR_Y + 1.1;
/** Her feet this far under the rails, metres, are under the track; and this near them again, coming up through it, are over it. */
const UNDER_TRACK = 0.4;
const OVER_TRACK = 0.1;
/** This near the wall, metres, the track lets her down to the window's sill: over it she would be stood against the wall above. */
const AT_THE_WALL = PLAYER_RADIUS + 1;
const CARPET_HALF = 1.05;
const TILE = 1.5;
const PLINTH = 0.32;
/** How high a suit's hands are. */
const HANDS_Y = 1.12;

/** Things already in place, in the castle's own flat metres: what is drawn, and what of it is solid and how. */
class Placed {
  readonly drawn: BufferGeometry[] = [];
  readonly solid: { readonly geometry: BufferGeometry; readonly shape: SolidShape; readonly what: string }[] = [];

  /** The floor, all drawn as one: cut in lengths, an ink line would show at every cut. */
  ground: BufferGeometry[] = [];

  add(geometry: BufferGeometry, what?: string, shape: SolidShape = 'hull'): void {
    this.drawn.push(geometry);
    if (what) this.solid.push({ geometry: geometry.clone(), shape, what });
  }
}

/** The Skyride, as the show knows it. */
interface ShowRide {
  /** Its track and trains as drawn. */
  readonly group: Object3D;
  /** Every car of every train, as drawn, and how far along the route each is. */
  trainCars(): readonly Object3D[];
  carsAlong(): readonly number[];
  /** How far along the front car of each train is: of hers alone while she rides. */
  fronts(): readonly number[];
  readonly knightStops: readonly KnightStop[];
  /** The solid of its track in there. */
  readonly trackInCastle: Collider | null;
}

/** A knight's light comes on over this far before a train stands at him, metres, and goes over this far after: two of them are never both lit. */
const COMES = 0.6;
const LEAVES = 0.55;
/** This near where it stands for him, a train is standing at him: he waves. */
const STANDS_WITHIN = 0.2;
/** And this near to her in there by herself, metres. */
const SEES_HER = 4.6;

/**
 * **What is on show inside the castle, for whoever flies through it.**
 *
 * Jim, 28 December 2026: *"when the sky ride goes through the castle, the castle
 * interior from that perspective looks quite blank. Add suits of armour etc and
 * displays such as animated knights waving, on a raised floor. This will be
 * hidden almost all the time so only render it selectively"*.
 *
 * The floor and its two stages are laid along the route itself ({@link castlePass}),
 * and everything is bent onto the planet as the castle round it is.
 *
 * **Drawn only while its doors are open** ({@link CastleDoors}), or while she or the
 * camera is in there with it, and then only if it can be seen ({@link RoomSight},
 * asked each frame of the camera about to draw by {@link showFor}): otherwise its root is out of the
 * scene (`DrawnSpaces`), and nothing in it moves. It starts in the scene, so the
 * park's warm-up behind the opening screen readies its shaders and uploads its
 * shapes with everything else.
 */
export class CastleShow {
  readonly root = new Group();
  readonly doors: CastleDoors;
  /** The castle has turned to glass, so she can be seen behind it (`buildingOccluder.ts`). */
  wallsAreGlass = false;
  private readonly sight: RoomSight | null;
  private readonly knights: Knights | null = null;
  /** What lights it: see `SpotLights.ts`. */
  readonly lights: SpotLights | null = null;
  private readonly suits: Copies | null = null;
  private readonly suitsAt: readonly Matrix4[] = [];
  /** Everything that keeps still, in lengths of the room. */
  private readonly sections: readonly Mesh[] = [];
  /** It has been stood for a picture: not yet while the park warms up. */
  private posed = false;
  private cars: SolidCars | null = null;
  private readonly trains: readonly Object3D[];
  private readonly route: CoasterRoute;
  private readonly ride: ShowRide;
  /** She is in there: it is solid to her, so it is drawn whatever the camera's side of the walls, its doors shut behind her or not. */
  private sheIsIn = false;
  /** She is in the air close by, and could fly in. */
  private sheIsNear = false;

  constructor(route: CoasterRoute, ride: ShowRide, physics: Physics) {
    const cars = ride.trainCars();
    this.route = route;
    this.ride = ride;
    this.root.name = 'castle-show';
    this.doors = new CastleDoors(route, () => ride.carsAlong(), physics);
    for (const beam of this.doors.beams) ride.group.attach(beam);
    this.trains = cars;
    const pass = castlePass(route);
    if (!pass) {
      this.sight = null;
      this.root.visible = false;
      return;
    }
    castleToWorld(ORIGIN, this.root.position);
    castleQuaternionAt(ORIGIN, this.root.quaternion);
    this.root.updateMatrixWorld(true);

    const placed = new Placed();
    layFloor(pass, placed);
    standSuits(pass, placed);
    hangCeiling(pass, placed);
    dressWalls(placed);
    standShow(pass, placed);
    const lamps = lampSpots(pass);
    for (const lamp of lamps) stand(placed, showThing('lamp'), lamp.x, lamp.y, lamp.z, lampYaw(lamp), 'castle show lamp');
    const paint = toonMaterial(0xffffff, { vertexColors: true });
    this.sections = [placed.ground, ...sectioned(placed.drawn)].map((some, i) => {
      const mesh = new Mesh(this.stood(some), paint);
      mesh.name = `castle-show:still-${i}`;
      mesh.receiveShadow = true;
      return mesh;
    });
    for (const mesh of this.sections) mesh.userData[NOT_IN_SHADOW_MAP] = true;
    this.root.add(...this.sections);
    this.lights = new SpotLights(this.root, pass, lamps, { half: SHOW_STAGE_GAP, low: SHOW_TRENCH_Y, stage: SHOW_STAGE_Y });
    const toRoot = new Matrix4().copy(this.root.matrixWorld).invert();
    const suits = suitSpots(pass);
    this.suitsAt = suits.map(({ x, z, yaw }) => standing(new Vector3(x, SHOW_STAGE_Y + PLINTH, z), 1, toRoot).multiply(_place.makeRotationY(yaw)));
    this.suits = new Copies(this.root, this.suitsAt, [
      { name: 'suit', geometry: showPart('suit', (colour) => colour !== 'cloth'), material: paint },
      { name: 'suit-plume', geometry: showPart('suit', (colour) => colour === 'cloth'), material: toonMaterial(0xffffff), colours: suits.map(({ cloth }) => cloth) },
    ]);
    const spots = knightSpots(pass);
    this.knights = new Knights(spots, toRoot);
    this.root.add(this.knights.group);
    // **Solid, all of it, always**: she can fly in at the windows with a
    // jetpack. The flags on their strings are cloth over her head, and are not.
    for (const { x, y, z, yaw } of spots) {
      placed.solid.push({ geometry: showThing('knight').scale(KNIGHT_SIZE, KNIGHT_SIZE, KNIGHT_SIZE).applyMatrix4(_place.makeRotationY(yaw).setPosition(x, y, z)), shape: 'hull', what: 'castle knight' });
    }
    physics.ownedBy('castle show', () => {
      for (const { geometry, shape, what } of placed.solid) {
        const as = new Mesh(this.stood([geometry]), paint);
        as.position.copy(this.root.position);
        as.quaternion.copy(this.root.quaternion);
        physics.solid(as, shape, what);
      }
      // In the castle, the one place on the loop with a floor under the track high enough to stand in their way; and wherever she has flown up to them.
      const solid = (car: Object3D): boolean => isInside(_p.setFromMatrixPosition(car.matrixWorld), 3) || nearHerUpThere(car, CAR_REACH);
      this.cars = new SolidCars(physics, cars, { ...CART_ENVELOPE, length: CART_BODY_LENGTH }, 'sky cruiser car', solid, () => {
        const up = herUpThere();
        return up && !isInside(up.position, 3) ? up : null;
      });
    });

    const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((axis) => axis.applyQuaternion(this.root.quaternion)); // flat-ok: the castle's own axes in its own frame, turned as it stands
    this.rooms = [boxes(UNDER_Y, ROOM_TOP), boxes(SHOW_TRENCH_Y - TRENCH_THICK, UNDER_Y, trenchReach(pass))].map((part) => planesRound(part.flat(), axes, 0.05));
    this.ways = openings().map(({ corners }) => corners);
    this.daylight = CASTLE_WINDOWS.map(({ wall, minZ, maxZ }) => {
      const side = wall === 'east' ? 1 : -1;
      return [0, DAYLIGHT_REACH].flatMap((into) => [SHOW_TRENCH_Y, ROOM_TOP].flatMap((y) => [minZ - DAYLIGHT_REACH, maxZ + DAYLIGHT_REACH].map((z) => castleToWorld(new Vector3(side * (CASTLE_INNER_X - into), y, z), new Vector3()))));
    });
    this.sight = new RoomSight(openings(), [...boxes(UNDER_Y, CASTLE_WALL_HEIGHT), ...boxes(SHOW_TRENCH_Y - TRENCH_THICK, UNDER_Y, trenchReach(pass))], (eye) => isInside(eye, CASTLE_OUTER_X - CASTLE_INNER_X));
  }

  /** Its light and its dark are only in pictures of the park, and only in those it is in. */
  lightIn(park: Scene): void {
    hallLitIn(park, () => this.root.visible && this.posed, this.lights?.shadows ?? null);
  }

  /**
   * Says what `camera` sees of the world outside the room, if it is in it: before anything is picked for its
   * picture. The camera decides, not where she is, and the doors as they are in this very picture.
   */
  shutInFor(camera: Camera, readied: boolean): void {
    const eye = worldToCastle(_p.setFromMatrixPosition(camera.matrixWorld), _inside);
    const within = this.sight !== null && readied && !this.wallsAreGlass && Math.abs(eye.x) < CASTLE_INNER_X && Math.abs(eye.z) < CASTLE_INNER_Z && eye.y > SHOW_TRENCH_Y && eye.y < ROOM_TOP;
    if (within) shutIn.look(camera, this.rooms, this.ways, this.daylight, this.isOpen);
    else shutIn.clear();
  }
  /** Its two parts, the hall and the trench in its floor, as planes facing in. */
  private rooms: readonly Float64Array[] = [];
  private ways: readonly (readonly Vector3[])[] = [];
  /** As far in from each doorway as the park's own light comes. */
  private daylight: readonly (readonly Vector3[])[] = [];

  /**
   * With more than one picture of the park on the screen: leaves this out of
   * the picture under way, or has it in (`DrawnSpaces.leaveOutOfPicture`).
   * Set by `World`. {@link showFor} asks it in place of writing `visible`,
   * which for this root is being in the scene at all: two cameras that
   * disagree would take it out and put it back every frame.
   */
  leaveOutOfPicture: ((out: boolean) => void) | null = null;

  /**
   * Puts it in the scene for this picture, or takes it out. Before the picture is drawn.
   *
   * `ofSeveral`: this is one picture of several on the screen.
   */
  showFor(camera: Camera, ofSeveral = false): void {
    if (!this.sight) return;
    // From outside, only by a door that is open: with them all shut there is nothing to see it by, and through
    // the front door only the underside of its floor, which nobody will miss.
    const drawn = this.sheIsIn || this.doors.openForHer || (!this.doors.shut && this.sheIsNear) || (!this.wallsAreGlass && this.sight.by(camera, this.isOpen));
    if (ofSeveral && this.leaveOutOfPicture) {
      // In the scene for whichever picture has it, and out of this one by the mask alone.
      if (drawn) this.root.visible = true;
      this.leaveOutOfPicture(!drawn);
    } else this.root.visible = drawn;
    if (!drawn) return;
    // Posed for this very picture, so nobody is seen where they were left, and
    // only what is in it: nothing behind her, or off to the side.
    const seen = _seen.by(camera, this.root.matrixWorld);
    this.knights?.pose(_p.setFromMatrixPosition(camera.matrixWorld), seen);
    this.suits?.pose(this.suitsAt, seen);
    if (this.knights) this.lights?.shine(seen, this.root.worldToLocal(_p.setFromMatrixPosition(camera.matrixWorld)), this.openness, this.knights);
    this.posed = true;
    for (const mesh of this.sections) mesh.visible = seen.frustum.intersectsBox(mesh.geometry.boundingBox!);
  }

  /** Whether `camera` is in the hall and `thing`, out in the park, is not to be seen by any open door in its picture. */
  hides(thing: Sphere, camera: Camera): boolean {
    if (!this.sight || this.wallsAreGlass || !inHall(worldToCastle(_p.setFromMatrixPosition(camera.matrixWorld), _inside))) return false;
    return !this.sight.out(thing, camera, this.isOpen);
  }

  private readonly openness = (doorway: number): number => this.doors.openness(doorway);
  private readonly isOpen = (doorway: number): boolean => this.doors.openness(doorway) > 0;

  /**
   * Once a frame, after the cars have moved. `her`: the child the park's own
   * detail follows (`World.update`'s `parkAt`). `others`: every other child on
   * foot in the park, with two players: the doors open for each of them, and
   * the hall is drawn while any of them is in it or near it, and the knights
   * look to one of them in there by herself. Its track holds `her` alone.
   */
  update(dt: number, her: Vector3, pack: Flier | null, others: readonly Readonly<Vector3>[] = NO_OTHERS): void {
    this.doors.update(dt, her, pack, others);
    let anotherIn = false;
    let anotherNear = false;
    /** The first other child in the hall. */
    let lone: Readonly<Vector3> | null = null;
    for (let i = 0; i < others.length; i += 1) {
      const other = others[i]!;
      if (inHall(worldToCastle(other, _inside))) {
        anotherIn = true;
        lone ??= other;
      }
      anotherNear ||= isInside(other, HER_REACH) && _inside.y > SHOW_TRENCH_Y - 0.5;
    }
    const herIn = inHall(worldToCastle(her, _inside));
    this.sheIsIn = herIn || anotherIn;
    // Over its track, up to the castle's wall, it holds her. In a window there is no room for her over it nor under it, so
    // there, in the trench and coming up at a window from outside, she goes through between its rails, as ever.
    const track = this.ride?.trackInCastle;
    if (track) {
      const over = _inside.y > WINDOW_TRACK_Y - (track.isEnabled() ? UNDER_TRACK : OVER_TRACK);
      const holds = over && Math.abs(_inside.x) > CASTLE_OUTER_X + AT_THE_WALL;
      if (holds !== track.isEnabled()) track.setEnabled(holds);
    }
    this.sheIsNear = (isInside(her, HER_REACH) && _inside.y > SHOW_TRENCH_Y - 0.5) || anotherNear;
    this.cars?.update(dt);
    // The knight who waves and the lamp that follows are for whoever is in
    // there: the other child, when `her` is not and is not riding through.
    const riding = pack?.riding === true;
    this.attend(dt, !herIn && lone && !riding ? lone : her, riding);
  }

  /**
   * **Which knight is lit and waving, and how near everything else somebody is**: for a train, the one it is
   * pausing at ({@link KnightStop}), hers alone while she rides; for her in there by herself, the one she
   * is close to. By where they are and nothing else, so it is right at any speed, standing still, and either way along.
   */
  private attend(dt: number, her: Readonly<Vector3>, riding: boolean): void {
    const { knights, lights, ride } = this;
    if (!knights || !lights) return;
    this.lit.fill(0);
    this.waves.fill(false);
    this.near.length = 0;
    worldToCastle(her, _her);
    const close = this.sheIsIn && !riding ? knights.nearest(_her) : null;
    if (this.sheIsIn || riding) this.near.push(_her.x);
    if (close && close.away < SEES_HER) {
      this.lit[close.knight] = smoothstep(SEES_HER, SEES_HER * 0.75, close.away);
      this.waves[close.knight] = close.away < SEES_HER * 0.85;
    } else {
      for (const front of ride.fronts()) {
        ride.knightStops.forEach(({ at }, i) => {
          let past = this.route.wrap(front - at);
          if (past > this.route.length / 2) past -= this.route.length;
          this.lit[i] = Math.max(this.lit[i]!, past < 0 ? smoothstep(COMES, 0.15, -past) : smoothstep(LEAVES, 0.12, past));
          if (Math.abs(past) < STANDS_WITHIN) this.waves[i] = true;
        });
      }
    }
    if (this.near.length === 0) for (const car of this.trains) if (isInside(_p.setFromMatrixPosition(car.matrixWorld), 6)) this.near.push(_inside.x);
    lights.update(dt, this.lit, this.near);
    lights.follow(dt, this.sheIsIn && !riding ? this.root.worldToLocal(castleToWorld(_her.setY(_her.y + KID_HEIGHT / 2), _p)) : null);
    knights.update(dt, this.waves);
  }
  private readonly lit = new Float32Array(ALONG.length);
  private readonly waves: boolean[] = ALONG.map(() => false);
  private readonly near: number[] = [];

  /** Everything in `placed`, joined, bent as the castle is, in the root's own frame. */
  private stood(placed: BufferGeometry[]): BufferGeometry {
    const joined = mergeGeometries(placed);
    if (!joined) throw new Error('castleShow: its pieces do not join');
    const toRoot = new Matrix4().copy(this.root.matrixWorld).invert();
    const turn = new Quaternion();
    const back = this.root.quaternion.clone().invert();
    const position = joined.getAttribute('position');
    const normal = joined.getAttribute('normal');
    for (let i = 0; i < position.count; i += 1) {
      _p.fromBufferAttribute(position, i);
      castleQuaternionAt(_p, turn).premultiply(back);
      castleToWorld(_p, _p).applyMatrix4(toRoot);
      position.setXYZ(i, _p.x, _p.y, _p.z);
      _p.fromBufferAttribute(normal, i).applyQuaternion(turn);
      normal.setXYZ(i, _p.x, _p.y, _p.z);
    }
    joined.computeBoundingSphere();
    joined.computeBoundingBox();
    return markBentOntoSphere(joined);
  }
}

/** How many lengths the room is drawn in. */
const SECTIONS = 4;

/** `pieces` by which length of the room each stands in. */
function sectioned(pieces: readonly BufferGeometry[]): BufferGeometry[][] {
  const found: BufferGeometry[][] = Array.from({ length: SECTIONS }, () => []);
  for (const piece of pieces) {
    piece.computeBoundingBox();
    const middle = piece.boundingBox!.getCenter(_p).x;
    found[Math.min(SECTIONS - 1, Math.max(0, Math.floor(((middle + CASTLE_INNER_X) / (CASTLE_INNER_X * 2)) * SECTIONS)))]!.push(piece);
  }
  return found.filter((some) => some.length > 0);
}

const _seen = new Seen();
const ORIGIN = new Vector3();
const _p = new Vector3();

/** A slab of the room from `low` to `high`, as the corners of a few boxes along it: short, so none of them bends with the ground to speak of. */
function boxes(low: number, high: number, [back, front]: readonly [number, number] = [-CASTLE_INNER_Z, CASTLE_INNER_Z]): Vector3[][] {
  const found: Vector3[][] = [];
  const long = (CASTLE_INNER_X * 2) / 6;
  for (let i = 0; i < 6; i += 1) {
    const box: Vector3[] = [];
    for (const x of [i, i + 1]) for (const y of [low, high]) for (const z of [back, front]) box.push(castleToWorld(new Vector3(x * long - CASTLE_INNER_X, y, z), new Vector3()));
    found.push(box);
  }
  return found;
}

/** From one side of the trench to the other, wherever the track is. */
function trenchReach(pass: CastlePass): [number, number] {
  let low = Infinity;
  let high = -Infinity;
  for (let x = -CASTLE_INNER_X; x <= CASTLE_INNER_X; x += 0.5) {
    low = Math.min(low, pass.zAt(x) - SHOW_STAGE_GAP);
    high = Math.max(high, pass.zAt(x) + SHOW_STAGE_GAP);
  }
  return [low, high];
}

/** The underside of its ceiling's slab, near enough. */
const ROOM_TOP = CASTLE_WALL_HEIGHT - BUILDING_SLAB;
/** `DAYLIGHT` in `core/hallLightShader.ts`, and a little over. */
const DAYLIGHT_REACH = 4;

/** How near the room, metres, she counts as being in it: before she could touch anything there. */
const HER_REACH = 3;

const _inside = new Vector3();
/** No other child: one player. */
const NO_OTHERS: readonly Readonly<Vector3>[] = [];
const _her = new Vector3();
function isInside(eye: Readonly<Vector3>, about = 0.5): boolean {
  worldToCastle(eye, _inside);
  return Math.abs(_inside.x) <= CASTLE_INNER_X + about && Math.abs(_inside.z) <= CASTLE_INNER_Z + about && _inside.y >= 0 && _inside.y <= CASTLE_WALL_HEIGHT;
}

/** Every way to see in: the Skyride's doorways, in {@link CASTLE_WINDOWS}' order. */
function openings(): Opening[] {
  const at = (x: number, y: number, z: number): Vector3 => castleToWorld(new Vector3(x, y, z), new Vector3());
  return CASTLE_WINDOWS.map(({ wall, minZ, maxZ }) => {
    const x = wall === 'east' ? CASTLE_INNER_X : -CASTLE_INNER_X;
    return { corners: [at(x, WINDOW_SILL_Y, minZ), at(x, WINDOW_HEAD_Y, minZ), at(x, WINDOW_HEAD_Y, maxZ), at(x, WINDOW_SILL_Y, maxZ)] };
  });
}

/** A thing from the kit, stood at a spot and turned to face `yaw` (0 is +Z). */
function stand(placed: Placed, geometry: BufferGeometry, x: number, y: number, z: number, yaw = 0, what?: string, shape?: SolidShape): void {
  placed.add(geometry.applyMatrix4(_place.makeRotationY(yaw).setPosition(x, y, z)), what, shape);
}
const _place = new Matrix4();

/** Four corners to a flat, painted tile, going round it as seen from its front. */
class Tiles {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly index: number[] = [];
  private readonly runs: BufferGeometry[] = [];

  add(a: Vector3, b: Vector3, c: Vector3, d: Vector3, colour: number): void {
    const n = new Vector3().crossVectors(new Vector3().subVectors(b, a), new Vector3().subVectors(c, a)).normalize();
    this.position.length = this.normal.length = this.index.length = 0;
    for (const p of [a, b, c, d]) {
      this.position.push(p.x, p.y, p.z);
      this.normal.push(n.x, n.y, n.z);
    }
    this.index.push(0, 1, 2, 0, 2, 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    geometry.setIndex([...this.index]);
    this.runs.push(painted(geometry, colour));
  }

  /** One flag on a string: a triangle under `a`..`b`, seen from both sides. */
  flag(a: Vector3, b: Vector3, drop: number, colour: number): void {
    const tip = new Vector3().addVectors(a, b).multiplyScalar(0.5);
    tip.y -= drop;
    this.add(a, b, tip, tip, colour);
    this.add(b, a, tip, tip, colour);
  }

  into(placed: Placed, what?: string): void {
    (what ? placed.ground : placed.drawn).push(...this.runs);
    if (what) placed.solid.push({ geometry: mergeGeometries(this.runs)!, shape: 'mesh', what });
  }
}

/**
 * The floor: tiled, wall to wall, with the red carpet under the track and a
 * stage up either side of it, each cut to the line the track takes.
 */
function layFloor(pass: CastlePass, placed: Placed): void {
  const tiles = new Tiles();
  const columns = Math.round((CASTLE_INNER_X * 2) / TILE);
  const xs = Array.from({ length: columns + 1 }, (_, i) => -CASTLE_INNER_X + (CASTLE_INNER_X * 2 * i) / columns);
  const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  const back = -CASTLE_INNER_Z;
  const front = CASTLE_INNER_Z;
  for (let i = 0; i < columns; i += 1) {
    const x0 = xs[i]!;
    const x1 = xs[i + 1]!;
    const c0 = pass.zAt(x0);
    const c1 = pass.zAt(x1);
    // The trench is level but for its first and last columns, which are ramps up to the windows.
    const f0 = i === 0 ? SHOW_FLOOR_Y : SHOW_TRENCH_Y;
    const f1 = i === columns - 1 ? SHOW_FLOOR_Y : SHOW_TRENCH_Y;
    /** A strip of the trench's floor, from `a` to `b` off the middle line. */
    const strip = (a: number, b: number, colour: number): void =>
      tiles.add(at(x0, f0, c0 + a), at(x0, f0, c0 + b), at(x1, f1, c1 + b), at(x1, f1, c1 + a), colour);
    strip(-SHOW_STAGE_GAP, -CARPET_HALF - 0.12, FLOOR_COLOURS.step);
    strip(-CARPET_HALF - 0.12, -CARPET_HALF, FLOOR_COLOURS.carpetEdge);
    strip(-CARPET_HALF, CARPET_HALF, FLOOR_COLOURS.carpet);
    strip(CARPET_HALF, CARPET_HALF + 0.12, FLOOR_COLOURS.carpetEdge);
    strip(CARPET_HALF + 0.12, SHOW_STAGE_GAP, FLOOR_COLOURS.step);
    for (const side of [-1, 1] as const) {
      const edge0 = c0 + side * SHOW_STAGE_GAP;
      const edge1 = c1 + side * SHOW_STAGE_GAP;
      // The stage's front: a step of stone and a gold line along its top.
      const face = (low0: number, low1: number, high: number, colour: number): void => {
        const corners = [at(x0, low0, edge0), at(x1, low1, edge1), at(x1, high, edge1), at(x0, high, edge0)] as const;
        if (side < 0) tiles.add(...corners, colour);
        else tiles.add(corners[1], corners[0], corners[3], corners[2], colour);
      };
      face(f0, f1, SHOW_STAGE_Y - 0.16, FLOOR_COLOURS.step);
      face(SHOW_STAGE_Y - 0.16, SHOW_STAGE_Y - 0.16, SHOW_STAGE_Y, FLOOR_COLOURS.edge);
      // Its top, in squares as near the same size as the room allows.
      const wall = side < 0 ? back : front;
      const rows = Math.max(1, Math.round(Math.abs(wall - pass.zAt(0) - side * SHOW_STAGE_GAP) / TILE));
      for (let r = 0; r < rows; r += 1) {
        const z = (edge: number, k: number): number => edge + ((wall - edge) * k) / rows;
        const [near, far] = side < 0 ? [r + 1, r] : [r, r + 1];
        tiles.add(at(x0, SHOW_STAGE_Y, z(edge0, near)), at(x0, SHOW_STAGE_Y, z(edge0, far)), at(x1, SHOW_STAGE_Y, z(edge1, far)), at(x1, SHOW_STAGE_Y, z(edge1, near)), (i + r) % 2 === 0 ? FLOOR_COLOURS.light : FLOOR_COLOURS.dark);
      }
    }
  }
  // The underside, over the hall behind the front door: the stages' and the trench's, and the trench's two sides.
  const [left, right] = trenchReach(pass);
  const deep = SHOW_TRENCH_Y - TRENCH_THICK;
  for (let i = 0; i < SECTIONS; i += 1) {
    const x0 = -CASTLE_INNER_X + (CASTLE_INNER_X * 2 * i) / SECTIONS;
    const x1 = x0 + (CASTLE_INNER_X * 2) / SECTIONS;
    for (const [y, near, far] of [
      [UNDER_Y, back, left],
      [deep, left, right],
      [UNDER_Y, right, front],
    ] as const) {
      // The wider side, where the track passes near one wall, is too long for one tile to follow the ball.
      const rows = sphereSegments(Math.hypot(x1 - x0, far - near));
      const z = (k: number): number => near + ((far - near) * k) / rows;
      for (let k = 0; k < rows; k += 1) tiles.add(at(x0, y, z(k)), at(x1, y, z(k)), at(x1, y, z(k + 1)), at(x0, y, z(k + 1)), FLOOR_COLOURS.under);
    }
    tiles.add(at(x1, deep, left), at(x0, deep, left), at(x0, UNDER_Y, left), at(x1, UNDER_Y, left), FLOOR_COLOURS.under);
    tiles.add(at(x0, deep, right), at(x1, deep, right), at(x1, UNDER_Y, right), at(x0, UNDER_Y, right), FLOOR_COLOURS.under);
  }
  tiles.into(placed, 'castle show floor');
}

/** Facing the track from `side` of it, turned a little to meet whoever is coming. */
function facing(pass: CastlePass, side: 1 | -1): number {
  const meet = 0.45;
  return side < 0 ? -pass.along * meet : Math.PI + pass.along * meet;
}

interface SuitSpot {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly holds: 'halberd' | 'sword';
  readonly cloth: number;
}

/** Suits of armour, down both sides. */
function suitSpots(pass: CastlePass): SuitSpot[] {
  const spots: readonly (readonly [x: number, side: 1 | -1, holds: 'halberd' | 'sword'])[] = [
    [ALONG[0], 1, 'halberd'],
    [ALONG[1], -1, 'sword'],
    [ALONG[2], 1, 'sword'],
    [ALONG[3], -1, 'halberd'],
    [ALONG[4], 1, 'halberd'],
    [ALONG[5], -1, 'sword'],
  ];
  return spots.map(([ahead, side, holds], i) => {
    const x = ahead * pass.along;
    return { x, z: pass.zAt(x) + side * FRONT_ROW, yaw: facing(pass, side), holds, cloth: SHOW_CLOTHS[i % SHOW_CLOTHS.length]! };
  });
}

/** Their plinths, and what they hold: the suits themselves are copies of one ({@link Copies}). */
function standSuits(pass: CastlePass, placed: Placed): void {
  for (const { x, z, yaw, holds } of suitSpots(pass)) {
    stand(placed, showThing('plinth'), x, SHOW_STAGE_Y, z, yaw, 'castle show plinth', 'mesh');
    const top = SHOW_STAGE_Y + PLINTH;
    placed.solid.push({ geometry: showThing('suit').applyMatrix4(_place.makeRotationY(yaw).setPosition(x, top, z)), shape: 'hull', what: 'suit of armour' });
    // In both its hands, leaning out so its face is seen.
    const lean = holds === 'halberd' ? -0.24 : 0;
    stand(placed, showThing(holds).translate(0, -HANDS_Y, 0).rotateZ(lean).translate(0, HANDS_Y + (lean ? 0.03 : 0), 0.42), x, top, z, yaw, `suit of armour's ${holds}`);
  }
}

/** A beam without the faces nobody can see: its top, up inside the roof, and its two ends, against the walls. */
function beam(box: BoxGeometry): BoxGeometry {
  const index = [...box.getIndex()!.array];
  for (const hidden of [5, 4, 2]) {
    const { start, count } = box.groups[hidden]!;
    index.splice(start, count);
  }
  box.setIndex(index);
  return box;
}

/** Where the beams cross, along the way she goes: clear of the plumes under them. */
const BEAMS = [-9.6, -6.2, -3.4, -0.6, 2.2, 5.8, 9.6] as const;
const BEAM_LOW = CASTLE_WALL_HEIGHT - BUILDING_SLAB - 0.3;
/** As much of a banner's length as clears her head, with a hat on, where she walks under it between the front rows. */
const BANNER_LONG = (BEAM_LOW - 0.03 - SHOW_STAGE_Y - KID_HEIGHT - 0.05) / 1.45;
/** Off the middle line to a banner's own middle. */
const BANNER_OFF = 3.35;

/** Beams under the roof, a banner either side of the track on each, and strings of flags between: all above the windows' heads where they cross the track. */
function hangCeiling(pass: CastlePass, placed: Placed): void {
  BEAMS.forEach((ahead, i) => {
    const x = ahead * pass.along;
    placed.add(painted(plain(beam(new BoxGeometry(0.34, 0.36, CASTLE_INNER_Z * 2, 1, 1, sphereSegments(CASTLE_INNER_Z * 2)))).translate(x, BEAM_LOW + 0.18, 0), SHOW_COLOURS.wood), 'castle show beam');
    for (const side of [-1, 1] as const) {
      stand(placed, showThing('banner', SHOW_CLOTHS[(i * 2 + (side > 0 ? 3 : 0)) % SHOW_CLOTHS.length]).scale(1, BANNER_LONG, 1), x, BEAM_LOW - 0.03, pass.zAt(x) + side * BANNER_OFF, (-pass.along * Math.PI) / 2, 'castle show banner');
    }
  });
  const flags = new Tiles();
  for (const ahead of [-7.9, -2, 4, 7.7]) {
    const x = ahead * pass.along;
    const count = 13;
    const half = 3.4;
    const line = (k: number): Vector3 => {
      const u = (k / count) * 2 - 1;
      return new Vector3(x, WINDOW_HEAD_Y + FLAG + 0.12 + 0.3 * u * u, pass.zAt(x) + u * half);
    };
    for (let k = 0; k < count; k += 1) flags.flag(line(k), line(k + 1), FLAG, SHOW_CLOTHS[k % SHOW_CLOTHS.length]!);
  }
  flags.into(placed);
}
const FLAG = 0.34;

/** `geometry` with no picture on it, to join the kit's. */
function plain(geometry: BufferGeometry): BufferGeometry {
  geometry.deleteAttribute('uv');
  return geometry;
}

/** Shields and swords round the walls. No torches: the spotlights are all the light there is. */
function dressWalls(placed: Placed): void {
  const hang = (name: string, x: number, y: number, z: number, yaw: number, cloth?: number): void => {
    stand(placed, showThing(name, cloth), x, y, z, yaw, `castle show ${name}`);
  };
  let n = 0;
  const cloth = (): number => SHOW_CLOTHS[n++ % SHOW_CLOTHS.length]!;
  for (const [z, yaw] of [
    [-CASTLE_INNER_Z, 0],
    [CASTLE_INNER_Z, Math.PI],
  ] as const) {
    for (const x of [-5, 5.2]) {
      hang('crossed', x, 6.9, z, yaw);
      hang('shield', x, 6.9, z + (yaw ? -0.09 : 0.09), yaw, cloth());
    }
    hang('shield', 0, 6.9, z, yaw, cloth());
  }
  // Either side of the windows she comes in and goes out by.
  for (const { wall, minZ, maxZ } of CASTLE_WINDOWS) {
    const out = wall === 'east' ? 1 : -1;
    const x = out * CASTLE_INNER_X;
    const yaw = (-out * Math.PI) / 2;
    for (const [edge, side] of [
      [minZ, -1],
      [maxZ, 1],
    ] as const) {
      hang('crossed', x, 6.9, edge + side * 2.6, yaw);
      hang('shield', x - out * 0.09, 6.9, edge + side * 2.6, yaw, cloth());
    }
  }
}

/** What a hull would fill with air she then stands on: a seat, an open lid, the dip of a saddle. */
const HOLLOW: ReadonlySet<string> = new Set(['dais', 'throne', 'chest', 'horse']);

/** Behind the front rows: the throne and who is on it, the treasure, racks of swords and a horse. */
function standShow(pass: CastlePass, placed: Placed): void {
  const on = (name: string, ahead: number, off: number, up = 0, turn = 0, cloth?: number): void => {
    const x = ahead * pass.along;
    const side = off < 0 ? -1 : 1;
    stand(placed, showThing(name, cloth), x, SHOW_STAGE_Y + up, pass.zAt(x) + off, facing(pass, side) + turn, `castle show ${name}`, HOLLOW.has(name) ? 'mesh' : 'hull');
  };
  const royal = SHOW_COLOURS.ruby;
  on('dais', -1.4, 6.6, 0, 0, royal);
  on('throne', -1.4, 6.9, DAIS, 0, royal);
  on('mouse', -1.4, 6.8, DAIS + SEAT);
  on('chest', 2.2, 5.9, 0, 0.2);
  on('chest', 5.8, 5.5, 0, -0.2);
  on('horse', -5.8, -5.2, 0, 0.6);
  on('chest', 3.4, -5.3);
  for (const x of [-7.8, 7.8]) {
    stand(placed, showThing('rack'), x, SHOW_STAGE_Y, CASTLE_INNER_Z - 0.4, Math.PI, 'castle show rack');
    stand(placed, showThing('rack'), x, SHOW_STAGE_Y, -CASTLE_INNER_Z + 0.4, 0, 'castle show rack');
  }
}
/** The throne's step, and its cushion above that. */
const DAIS = 0.44;
const SEAT = 0.62;

/** The knights, first on one side and then on the other, each across from a suit. */
function knightSpots(pass: CastlePass): KnightSpot[] {
  return knightsStand(pass).map(({ x, z, side }, i) => ({
    x,
    y: SHOW_STAGE_Y,
    z,
    yaw: facing(pass, side),
    cloth: SHOW_CLOTHS[(i + 1) % SHOW_CLOTHS.length]!,
    skin: KID_SKIN_TONES[(i * 2) % KID_SKIN_TONES.length]!.colour,
  }));
}

/**
 * A lamp to each knight, each suit and each of the displays, hung from the
 * beams under the roof. Those of the front rows hang over the track, before
 * what they light as she comes to it, so their light crosses it: she and the
 * cars go through it.
 */
function lampSpots(pass: CastlePass): LampSpot[] {
  const lamp = (ahead: number, off: number, x: number, z: number, y: number, look: Omit<LampSpot, 'x' | 'y' | 'z' | 'at'>): LampSpot => {
    // From the nearest beam at least a metre before it.
    const from = BEAMS.filter((each) => each < ahead - 0.9).at(-1)! * pass.along;
    return { x: from, y: BEAM_LOW, z: pass.zAt(from) + off, at: new Vector3(x, y, z), ...look };
  };
  return [
    // From before him and a step nearer the track, so that his shadow falls out along the stage beside him, where the riders see it.
    ...knightSpots(pass).map(({ x, z }, i) => lamp(x * pass.along, (FRONT_ROW - 1.25) * Math.sign(z - pass.zAt(x)), x, z, SHOW_STAGE_Y + 1.35, { spread: 0.52, bright: 1.7, knight: i })),
    ...suitSpots(pass).map(({ x, z }) => lamp(x * pass.along, -0.55 * Math.sign(z - pass.zAt(x)), x, z, SHOW_STAGE_Y + 1.35, { spread: 0.3, bright: 0.38 })),
    ...([
      [-1.4, 6.8, 1.2, 0.36],
      [2.2, 5.9, 0.4, 0.26],
      [5.8, 5.5, 0.4, 0.26],
      [-5.8, -5.2, 0.9, 0.34],
      [3.4, -5.3, 0.4, 0.26],
    ] as const).map(([ahead, off, up, spread]) => {
      const x = ahead * pass.along;
      return lamp(ahead, off - Math.sign(off) * 1.5, x, pass.zAt(x) + off, SHOW_STAGE_Y + up, { spread: spread * 0.9, bright: 0.42 });
    }),
  ];
}
