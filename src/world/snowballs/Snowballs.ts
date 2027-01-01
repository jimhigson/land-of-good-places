import { type BufferGeometry, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, type MeshToonMaterial, type Object3D, Quaternion, Ray, type Sphere, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { KID_HAND_DROP } from '../../art/models/kid';
import { toonMaterial } from '../../art/style/materials';
import { CAMERA_FACING_YAW, CAMERA_PITCH_DEGREES, PLANET_PULL } from '../../core/constants';
import { Rng } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { type CrowdSnowballs, registerSnowballsForCrowd, type Thrower } from '../../entities/npc/activities/crowdSnowballs';
import { playLaugh } from '../../entities/npc/laugh';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import type { Player } from '../../entities/Player';
import type { Collider, Physics } from '../../physics/Physics';
import { discoverSecret } from '../../state/secrets';
import { feetOnGround, grassAt, onSnowyGrass } from '../bareLawn';
import { ballVolumeAt } from '../building/ballPitSound';
import { CULLS_ITSELF } from '../cullSquares';
import { terrainHeight } from '../terrain';
import { eyeForFocus, isOutdoors, upFor } from '../up';
import { playSnow } from './sound';
import type { InteractZone } from '../interact';
import { PerPlayer, type Actor, type ParkPlayers } from '../players';
import { SnowPrompt } from '../SnowPrompt';

/**
 * **Snowballs**: everything there is of them. The ones in hands, the ones in
 * the air, the bits they break into and the snow left on whoever they hit are
 * all one lump of snow drawn many times over: one draw, and nothing made after
 * it is built.
 *
 * A thrown one flies as a real ball would, falling towards the middle of the
 * planet, and is swept through the physics world from where it was to where it
 * is each frame, so it breaks on the first solid thing it meets, person or not.
 * It weighs nothing: nobody is moved by one.
 */

/** A snowball's radius, metres: big, for a small screen. */
const RADIUS = 0.19;
/** How far past her hand's middle it sits. */
const IN_HAND = KID_HAND_DROP + 0.1;
/** The most in the air at once. */
export const MOST_IN_THE_AIR = 8;
/** One that has met nothing by now, seconds, has gone somewhere daft. */
const LONGEST_FLIGHT = 4;
/** Metres a second over the ground: hers, and the children's, which she can see coming. */
const HER_THROW = 10;
const THEIR_THROW = 7.5;

/** A child this near, metres, and this far to the side of straight ahead, radians, is who she means. */
export const AIMS_WITHIN = 13;
export const AIMS_ASIDE = 0.65;
/** Of two, the one more nearly ahead: a metre further counts as this many radians. */
const NEARER = 0.03;
/** With nobody there it goes this far, metres. */
const THROWS_FAR = 10;
/** …in this long, seconds: a lob, up and over. */
const LOBS_FOR = 1.15;
/** Where on somebody it is aimed, as a share of how tall she is. */
const CHEST = 0.6;

/** Where children stand round her for `/snowballs`: radians round from straight ahead of her, and metres away. All in an upright phone's picture. */
const PLACES: readonly (readonly [number, number])[] = [
  [0, 4.5],
  [0.45, 5.6],
  [-0.45, 5.6],
  [Math.PI - 0.45, 5],
  [Math.PI + 0.45, 5],
];
/** …and they wait for her there this long, seconds. */
const GATHERS_FOR = 90;
/** …with this much clear towards the park's camera, metres. */
const TO_CAMERA = /* @__PURE__ */ new Vector3().setFromSphericalCoords(30, ((90 - CAMERA_PITCH_DEGREES) * Math.PI) / 180, CAMERA_FACING_YAW);

/** The fight goes on this long after her last throw, seconds. */
export const DIES_DOWN = 12;
/** A child throws at her this often, and otherwise at another child. */
const AT_HER = 0.6;
/** Nobody throws further than this, metres. */
const THROW_REACH = 14;
/** How far from who they are throwing at children stand, metres. */
const STANDS_NEAR = 3.2;
const STANDS_FAR = 6.2;
/** The furthest a child off the snow goes for some, metres. */
const WALKS_TO_SNOW = 12;

const MOST_BITS = 60;
const BITS_A_SPLAT = 9;
const BIT_SECONDS = 0.55;
const MOST_LEFT = 40;
/** How long snow stays on somebody, and on what stands still, seconds. */
const ON_SOMEBODY = 2.6;
const ON_A_WALL = 5;
/** Seconds she smiles after being hit. */
const SMILES_FOR = 1.8;
const GIGGLE_GAP = 2.2;
export const SNOWBALL_SECRET = 'secret.snowball';

const MOST_DRAWN = 40 + MOST_IN_THE_AIR + MOST_BITS + MOST_LEFT;

class Person implements Thrower {
  readonly who: Player | NpcCharacter;
  fighting = false;
  hitBy: Thrower | null = null;
  invited = false;
  /** Who the ball in her hand is for, and how far to one side of them it goes. */
  aimedAt: Person | null = null;
  wide = 0;
  /** The child playing she is, in the park's list: null for a child of the crowd, and for player one before the list is handed over. */
  actor: Actor | null = null;

  constructor(who: Player | NpcCharacter) {
    this.who = who;
  }
  /** A child playing, not one of the crowd. */
  get plays(): boolean {
    return !('avatar' in this.who);
  }
  get position(): Readonly<Vector3> {
    return this.who.position;
  }
  get arm(): Thrower['arm'] {
    return this.who.snowArm;
  }
  get collider(): Collider {
    return 'collider' in this.who ? this.who.collider : this.who.body.body.collider;
  }
  /** Read live: her model is rebuilt when she changes how she looks. */
  get rig(): { readonly body: Object3D; readonly rightArm: Object3D } {
    return 'avatar' in this.who ? this.who.avatar.rig : this.who.model;
  }
  get tall(): number {
    return 'avatar' in this.who ? this.who.avatar.height : this.who.model.headHeight * 1.3;
  }
  /** Her hands are her own, out in the park. */
  get free(): boolean {
    const { who } = this;
    return who.onOwnFeet && isOutdoors(who.position.x, who.position.z) && !('eating' in who && (who.eating.active || who.sleeping));
  }
}

interface Flying {
  live: boolean;
  by: Person | null;
  age: number;
  readonly at: Vector3;
  readonly going: Vector3;
}
/** A bit of a broken one, in the air. */
interface Bit {
  age: number;
  size: number;
  readonly at: Vector3;
  readonly going: Vector3;
}
/** Snow left on something: on somebody's `body`, in its own frame, or where it is in the world. */
interface Left {
  age: number;
  lasts: number;
  on: Person | null;
  readonly place: Matrix4;
}

const _up = /* @__PURE__ */ new Vector3();
const _to = /* @__PURE__ */ new Vector3();
const _ahead = /* @__PURE__ */ new Vector3();
const _aim = /* @__PURE__ */ new Vector3();
const _hand = /* @__PURE__ */ new Vector3();
const _next = /* @__PURE__ */ new Vector3();
const _scale = /* @__PURE__ */ new Vector3();
const _sight = /* @__PURE__ */ new Ray();
const _turn = /* @__PURE__ */ new Quaternion();
const _m = /* @__PURE__ */ new Matrix4();
const _inverse = /* @__PURE__ */ new Matrix4();

export class Snowballs implements CrowdSnowballs {
  readonly group = new Group();
  private readonly mesh: InstancedMesh<BufferGeometry, MeshToonMaterial>;
  private readonly physics: Physics;
  private readonly people: Person[] = [];
  private readonly children: Person[];
  private readonly byCollider = new Map<number, Person>();
  private readonly byFeet = new Map<Readonly<Vector3>, Person>();
  private her: Person | null = null;
  /** Every child playing, by her place in the park's list: player one, {@link her}, first. */
  private readonly hers: (Person | undefined)[] = [];
  private players: ParkPlayers | null = null;
  /** "Pick up snow" and "Throw" for each child after player one, whose own the game makes (`SnowPrompt`). */
  private readonly prompts = new PerPlayer<SnowPrompt>((actor) => new SnowPrompt(() => actor.player, this, actor));
  private readonly rng = new Rng(0x5404ba11);

  private readonly flying: readonly Flying[] = Array.from({ length: MOST_IN_THE_AIR }, () => ({ live: false, by: null, age: 0, at: new Vector3(), going: new Vector3() }));
  private readonly bits: readonly Bit[] = Array.from({ length: MOST_BITS }, () => ({ age: BIT_SECONDS, size: 0, at: new Vector3(), going: new Vector3() }));
  private readonly left: readonly Left[] = Array.from({ length: MOST_LEFT }, () => ({ age: 1, lasts: 0, on: null, place: new Matrix4() }));
  private nextBit = 0;
  private nextLeft = 0;

  /** Seconds since she last threw one, and whether any has yet hit a child since the last fight. */
  private sinceHerThrow = Infinity;
  private started = false;
  private sinceGiggle = Infinity;
  /** Seconds more that the children stood round her for `/snowballs` wait for her. */
  private gathers = 0;

  constructor(physics: Physics, crowd: readonly NpcCharacter[]) {
    this.physics = physics;
    this.children = crowd.map((child) => new Person(child));
    for (const child of this.children) this.add(child);
    this.mesh = new InstancedMesh(lump(), toonMaterial(PALETTE.snow), MOST_DRAWN);
    this.mesh.name = 'snowballs';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // One, nowhere, until there are some: the warm-up draws it like everything else.
    this.mesh.setMatrixAt(0, _m.makeScale(0, 0, 0));
    this.mesh.count = 1;
    this.mesh.visible = false;
    this.group.name = 'snowballs';
    this.group.userData[CULLS_ITSELF] = 'snowballs: in hands and in the air';
    this.group.add(this.mesh);
    registerSnowballsForCrowd(this);
  }

  private add(person: Person): void {
    this.people.push(person);
    this.byCollider.set(person.collider.handle, person);
    this.byFeet.set(person.position, person);
  }

  attachPlayer(player: Player): void {
    this.her = new Person(player);
    this.hers[0] = this.her;
    this.her.actor = this.players?.at(0) ?? null;
    this.add(this.her);
  }

  /** The park's list of players: every child playing scoops, throws, is thrown at and is laughed with. */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
    players.forEachNowAndLater((actor) => {
      if (actor.index === 0) {
        if (this.her) this.her.actor = actor;
        return;
      }
      const person = new Person(actor.player);
      person.actor = actor;
      this.hers[actor.index] = person;
      this.add(person);
    });
  }

  /** Whose hands: `by`'s, or player one's where nobody is named. */
  private handsOf(by?: Actor): Person | null {
    return (by ? this.hers[by.index] : this.her) ?? null;
  }

  /**
   * "Pick up snow" and "Throw" for a child who is not player one, at her own
   * feet (`SnowPrompt`). Player one's are the game's own, as they were, so
   * nothing is made or asked here with one player.
   */
  interactZones(by?: Actor): readonly InteractZone[] {
    if (!by || by.index === 0) return NO_ZONES;
    return this.prompts.of(by).zones();
  }

  /** How many are in the air. */
  get inTheAir(): number {
    let count = 0;
    for (const { live } of this.flying) if (live) count += 1;
    return count;
  }
  /** How many have hit her. */
  hitsOnHer = 0;

  // ---- hers

  /** She could scoop some up: on snowy grass, on her feet, with her hands free. */
  get mayScoop(): boolean {
    return this.mayScoopFor();
  }

  /** She has one to throw. */
  get mayThrow(): boolean {
    return this.mayThrowFor();
  }

  /** {@link mayScoop} for the child named: player one, where none is. */
  mayScoopFor(by?: Actor): boolean {
    const her = this.handsOf(by);
    return her !== null && !her.arm.taken && her.free && !(her.who as Player).isAirborne && onSnowyGrass(her.position);
  }

  /** {@link mayThrow} for the child named. */
  mayThrowFor(by?: Actor): boolean {
    const her = this.handsOf(by);
    return her !== null && her.arm.ball && !her.arm.busy;
  }

  scoop(by?: Actor): void {
    if (this.mayScoopFor(by)) this.handsOf(by)?.arm.scoop();
  }

  throwIt(by?: Actor): void {
    const her = this.handsOf(by);
    if (!her || !this.mayThrowFor(by)) return;
    her.aimedAt = this.childAhead(her);
    her.wide = 0;
    her.arm.fling();
  }

  /** The child she most likely means, a little to one side of where she faces or straight ahead. */
  private childAhead(her: Person): Person | null {
    _ahead.set(0, 0, 1).applyQuaternion((her.who as Player).group.quaternion); // flat-ok: her model's own forward (+Z), turned by her pose
    upFor(her.position.x, her.position.y, her.position.z, _up);
    let best: Person | null = null;
    let least = Infinity;
    for (let i = 0; i < this.children.length + this.hers.length; i += 1) {
      // The crowd's children, and then any other child playing.
      const child = i < this.children.length ? this.children[i]! : this.hers[i - this.children.length];
      if (!child || child === her) continue;
      _to.subVectors(child.position, her.position);
      const away = _to.length();
      if (away > AIMS_WITHIN || !this.mayHit(child)) continue;
      const aside = _to.addScaledVector(_up, -_to.dot(_up)).angleTo(_ahead);
      if (aside > AIMS_ASIDE || aside + away * NEARER >= least) continue;
      least = aside + away * NEARER;
      best = child;
    }
    return best;
  }

  /**
   * `/snowballs`: stood on open snowy grass, facing the camera and one of the
   * park's own children, with more of them round her. They stay there until she
   * hits one ({@link waiting}), and then the fight is on. Nothing stands between
   * her and any of them, or between any of them and the camera: no solid, no
   * path, and none of `screens`.
   */
  requestStand(screens: readonly Sphere[]): boolean {
    const player = this.her?.who as Player | undefined;
    if (!player || player.riding) return false;
    const coming = this.children.filter((child) => this.mayHit(child) && (child.who as NpcCharacter & { driver: { mayFight?: boolean } }).driver.mayFight).slice(0, PLACES.length);
    let best = 0;
    for (let out = 10; out < 90 && best < coming.length; out += 2.5) {
      for (let i = 0; i < out && best < coming.length; i += 1) {
        const x = Math.sin((i / out) * Math.PI * 2) * out;
        const z = Math.cos((i / out) * Math.PI * 2) * out;
        if (!this.openTo(x, z, x, z, screens)) continue;
        const room = PLACES.filter(([round, far]) => this.openTo(x, z, ...placeAt(x, z, round, far), screens)).length;
        // The first of them is the one ahead of her, whom there must always be.
        if (room <= best || !this.openTo(x, z, ...placeAt(x, z, ...PLACES[0]!), screens)) continue;
        best = room;
        _aim.set(x, 0, z);
      }
    }
    if (best === 0) return false;
    const { x, z } = _aim;
    player.teleport(x, z, CAMERA_FACING_YAW);
    let next = 0;
    for (const [round, far] of PLACES) {
      const [atX, atZ] = placeAt(x, z, round, far);
      if (!this.openTo(x, z, atX, atZ, screens)) continue;
      const child = coming[next];
      if (!child) break;
      next += 1;
      (child.who as NpcCharacter).setDown(atX, terrainHeight(atX, atZ), atZ);
      child.invited = true;
    }
    this.gathers = GATHERS_FOR;
    return true;
  }

  /** Is `(atX, atZ)` clear grass, in the camera's sight, with only clear grass between it and `(x, z)`? */
  private openTo(x: number, z: number, atX: number, atZ: number, screens: readonly Sphere[]): boolean {
    for (let i = 0; i <= 8; i += 1) if (!grassAt(x + ((atX - x) * i) / 8, z + ((atZ - z) * i) / 8)) return false;
    for (let i = 0; i < 6; i += 1) if (!grassAt(atX + Math.sin(i) * 0.9, atZ + Math.cos(i) * 0.9)) return false;
    upFor(atX, terrainHeight(atX, atZ), atZ, _up);
    _to.set(atX, terrainHeight(atX, atZ), atZ).addScaledVector(_up, 1);
    _next.set(x, terrainHeight(x, z), z).addScaledVector(_up, 1);
    if (!this.physics.sweepClear(0.6, _to.x, _to.y, _to.z, _next.x, _next.y, _next.z, { people: false })) return false;
    eyeForFocus(_to, TO_CAMERA, _next, _up);
    // From her knees: a bush hides those first.
    _sight.origin.copy(_to).addScaledVector(_up, -0.6);
    _sight.lookAt(_next);
    return !screens.some((screen) => _sight.intersectsSphere(screen)) && this.physics.sweepClear(0.6, _to.x, _to.y, _to.z, _next.x, _next.y, _next.z, { people: false });
  }

  // ---- the crowd's: see `CrowdSnowballs`

  get player(): Thrower | null {
    return this.her;
  }

  get on(): boolean {
    return this.waiting || (this.started && this.sinceHerThrow < DIES_DOWN);
  }

  get waiting(): boolean {
    return !this.started && this.gathers > 0;
  }

  whose(feet: Readonly<Vector3>): Thrower | null {
    return this.byFeet.get(feet) ?? null;
  }

  onSnow(thrower: Thrower): boolean {
    return onSnowyGrass(thrower.position);
  }

  mayHit(target: Thrower): boolean {
    const { who } = target as Person;
    return who.onOwnFeet && isOutdoors(who.position.x, who.position.z);
  }

  target(thrower: Thrower, rng: Rng): Thrower | null {
    // A child playing who is in reach: with two, either, as likely.
    let hers: Person | null = null;
    let playing = 0;
    for (const her of this.hers) {
      if (!her || !this.inReach(thrower, her)) continue;
      playing += 1;
      if (playing === 1 || rng.chance(1 / playing)) hers = her;
    }
    if (hers && rng.chance(AT_HER)) return hers;
    let pick: Person | null = null;
    let seen = 0;
    for (const child of this.children) {
      if (!child.fighting || child === thrower || !this.inReach(thrower, child)) continue;
      seen += 1;
      if (rng.chance(1 / seen)) pick = child;
    }
    return pick ?? hers;
  }

  private inReach(thrower: Thrower, target: Person): boolean {
    return this.mayHit(target) && thrower.position.distanceTo(target.position) < THROW_REACH;
  }

  spot(thrower: Thrower, target: Thrower, rng: Rng, into: { x: number; z: number }): boolean {
    // Off the snow, the nearest there is.
    if (!this.onSnow(thrower)) {
      for (let out = 1; out <= WALKS_TO_SNOW; out += 1) {
        const from = rng.range(0, Math.PI * 2);
        for (let i = 0; i < 12; i += 1) {
          const round = from + (i / 12) * Math.PI * 2;
          into.x = thrower.position.x + Math.sin(round) * out;
          into.z = thrower.position.z + Math.cos(round) * out;
          // A step in from the edge, so she ends up on it.
          if (isOutdoors(into.x, into.z) && grassAt(into.x, into.z) && grassAt(into.x + Math.sin(round) * 0.8, into.z + Math.cos(round) * 0.8)) return true;
        }
      }
    }
    const side = Math.atan2(thrower.position.x - target.position.x, thrower.position.z - target.position.z);
    for (let i = 0; i < 8; i += 1) {
      const round = side + rng.range(-0.5, 0.5) * (1 + i * 0.4);
      const out = rng.range(STANDS_NEAR, STANDS_FAR);
      into.x = target.position.x + Math.sin(round) * out;
      into.z = target.position.z + Math.cos(round) * out;
      if (isOutdoors(into.x, into.z) && grassAt(into.x, into.z)) return true;
    }
    return false;
  }

  throwAt(thrower: Thrower, target: Thrower, wide: number): boolean {
    const person = thrower as Person;
    if (!person.arm.ball || person.arm.busy || !this.flying.some(notLive)) return false;
    person.aimedAt = target as Person;
    person.wide = wide;
    person.arm.fling();
    return true;
  }

  crumble(thrower: Thrower): void {
    const person = thrower as Person;
    if (person.arm.ball) this.breakUp(this.handOf(person, _hand), _to.set(0, 0, 0), 4);
    person.arm.letGo();
  }

  // ---- every frame, after everybody has moved

  update(dt: number): void {
    this.sinceHerThrow += dt;
    this.sinceGiggle += dt;
    this.gathers -= dt;
    if (this.sinceHerThrow >= DIES_DOWN) this.started = false;
    if (dt > 0) {
      for (const person of this.people) this.work(person, dt);
      for (const ball of this.flying) if (ball.live) this.fly(ball, dt);
    }
    this.draw(dt);
  }

  /** While the park is not drawn: whatever there was of a fight is over. */
  passUnseen(): void {
    if (this.sinceHerThrow === Infinity && !this.mesh.visible && !this.hers.some((her) => her?.arm.taken)) return;
    this.sinceHerThrow = Infinity;
    this.started = false;
    this.gathers = 0;
    this.mesh.visible = false;
    for (const person of this.people) person.arm.letGo();
    for (const ball of this.flying) ball.live = false;
    for (const bit of this.bits) bit.age = BIT_SECONDS;
    for (const patch of this.left) patch.lasts = 0;
  }

  /** What is in one person's hand. */
  private work(person: Person, dt: number): void {
    const { arm } = person;
    if (arm.taken && !person.free) {
      this.crumble(person);
      return;
    }
    const now = arm.update(dt);
    if (now === 'scooped') {
      playSnow('scoop', this.heard(person.position));
      // What falls off it as it comes up.
      this.breakUp(this.handOf(person, _hand), _to.set(0, 0, 0), 3);
    } else if (now === 'thrown') this.launch(person);
  }

  private launch(person: Person): void {
    const ball = this.flying.find(notLive);
    this.handOf(person, _hand);
    if (person.plays) this.sinceHerThrow = 0;
    if (!ball) {
      this.breakUp(_hand, _to.set(0, 0, 0), 4);
      return;
    }
    ball.live = true;
    ball.by = person;
    ball.age = 0;
    ball.at.copy(_hand);
    const speed = person.plays ? HER_THROW : THEIR_THROW;
    upFor(_hand.x, _hand.y, _hand.z, _up);
    const target = person.aimedAt;
    let seconds: number;
    if (target) {
      // Where they will be by the time it is there.
      _aim.copy(target.position).addScaledVector(_up, target.tall * CHEST);
      seconds = Math.max(0.2, _aim.distanceTo(_hand) / speed);
      _aim.addScaledVector(target.who.velocity, seconds);
      _to.subVectors(_aim, _hand).normalize();
      _aim.addScaledVector(_ahead.crossVectors(_to, _up), person.wide);
    } else {
      _ahead.set(0, 0, 1).applyQuaternion(this.turnOf(person)); // flat-ok: her model's own forward (+Z), turned by her pose
      _aim.copy(person.position).addScaledVector(_ahead, THROWS_FAR);
      seconds = LOBS_FOR;
    }
    // The speed that has it fall onto that spot in just that long.
    ball.going.subVectors(_aim, _hand).divideScalar(seconds).addScaledVector(_up, 0.5 * PLANET_PULL * seconds);
    person.aimedAt = null;
  }

  private turnOf({ who }: Person): Quaternion {
    return 'avatar' in who ? who.avatar.rig.root.quaternion : who.group.quaternion;
  }

  private fly(ball: Flying, dt: number): void {
    ball.age += dt;
    upFor(ball.at.x, ball.at.y, ball.at.z, _up);
    _next.copy(ball.at).addScaledVector(ball.going, dt).addScaledVector(_up, -0.5 * PLANET_PULL * dt * dt);
    const { at } = ball;
    const met = this.physics.sweepMeets(RADIUS, at.x, at.y, at.z, _next.x, _next.y, _next.z, ball.by ? { exclude: ball.by.collider } : {});
    if (!met) {
      at.copy(_next);
      ball.going.addScaledVector(_up, -PLANET_PULL * dt);
      if (ball.age > LONGEST_FLIGHT) ball.live = false;
      return;
    }
    ball.live = false;
    const way = _to.subVectors(_next, at).normalize();
    at.addScaledVector(way, met.distance);
    playSnow('splat', this.heard(at));
    const hit = this.byCollider.get(met.collider.handle) ?? null;
    if (hit) this.landOn(hit, at, way, ball.by);
    else if (!this.physics.moverOf(met.collider)) this.splatOn(at, way);
    this.breakUp(at, _to.multiplyScalar(-1.2), BITS_A_SPLAT);
  }

  /** A flat patch where it broke: on the ground, or on the side of whatever it met. */
  private splatOn(at: Vector3, way: Vector3): void {
    upFor(at.x, at.y, at.z, _up);
    const floor = feetOnGround(_next.copy(at).addScaledVector(_up, -RADIUS));
    _next.copy(floor ? _up : way);
    if (floor) _next.negate();
    _turn.setFromUnitVectors(FORWARD, _next);
    for (let i = 0; i < 5; i += 1) {
      const size = (i === 0 ? 1.5 : this.rng.range(0.4, 0.8)) * (floor ? 1.3 : 1);
      _ahead.set(this.rng.range(-1, 1), this.rng.range(-1, 1), 0).multiplyScalar(i === 0 ? 0 : floor ? 0.42 : 0.15).applyQuaternion(_turn);
      this.leave(null, _m.compose(_ahead.add(at).addScaledVector(_next, RADIUS * 0.9), _turn, _scale.set(size, size, 0.35)), ON_A_WALL);
    }
  }

  /** Somebody has been hit, and has some on her for a moment. */
  private landOn(hit: Person, at: Vector3, way: Vector3, by: Person | null): void {
    const { body } = hit.rig;
    body.updateWorldMatrix(true, false);
    _inverse.copy(body.matrixWorld).invert();
    _turn.setFromUnitVectors(FORWARD, way);
    for (let i = 0; i < 4; i += 1) {
      const size = this.rng.range(0.45, 0.85);
      _next.copy(at).addScaledVector(way, RADIUS * 0.8);
      _next.add(_aim.set(this.rng.range(-1, 1), this.rng.range(-1, 1), 0).multiplyScalar(i === 0 ? 0 : 0.17).applyQuaternion(_turn));
      _m.compose(_next, _turn, _scale.set(size, size, size * 0.6)).premultiply(_inverse);
      this.leave(hit, _m, ON_SOMEBODY);
    }
    if (hit.plays) {
      if (hit === this.her) this.hitsOnHer += 1;
      (hit.who as Player).smileFor(SMILES_FOR);
      if (this.sinceGiggle > GIGGLE_GAP) {
        this.sinceGiggle = 0;
        playLaugh(1.08, 0.6);
      }
      return;
    }
    hit.hitBy = by;
    if (!by?.plays) return;
    this.started = true;
    this.gathers = 0;
    // Hers who threw it: into her own Cute-o-dex.
    discoverSecret(SNOWBALL_SECRET, by.actor?.store);
  }

  private leave(on: Person | null, place: Matrix4, lasts: number): void {
    const patch = this.left[this.nextLeft]!;
    this.nextLeft = (this.nextLeft + 1) % MOST_LEFT;
    patch.on = on;
    patch.age = 0;
    patch.lasts = lasts;
    patch.place.copy(place);
  }

  private breakUp(at: Vector3, going: Vector3, bits: number): void {
    const { rng } = this;
    upFor(at.x, at.y, at.z, _up);
    for (let i = 0; i < bits; i += 1) {
      const bit = this.bits[this.nextBit]!;
      this.nextBit = (this.nextBit + 1) % MOST_BITS;
      bit.age = 0;
      bit.size = rng.range(0.2, 0.5);
      bit.at.copy(at);
      bit.going.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(bits > 4 ? 1.9 : 0.7).add(going).addScaledVector(_up, bits > 4 ? 1.3 : 0.3);
    }
  }

  private handOf({ rig }: Person, into: Vector3): Vector3 {
    rig.rightArm.updateWorldMatrix(true, false);
    return rig.rightArm.localToWorld(into.set(0, -IN_HAND, 0));
  }

  private heard(at: Readonly<Vector3>): number {
    // As loud as the nearest child playing hears it.
    let nearest = Infinity;
    for (const her of this.hers) if (her) nearest = Math.min(nearest, at.distanceTo(her.position));
    return nearest < Infinity ? ballVolumeAt(nearest) : 0;
  }

  private draw(dt: number): void {
    const { mesh } = this;
    let count = 0;
    _turn.identity();
    for (const person of this.people) {
      if (!person.arm.ball || !person.free) continue;
      this.handOf(person, _hand);
      mesh.setMatrixAt(count++, _m.copy(person.rig.rightArm.matrixWorld).setPosition(_hand));
    }
    for (const { live, at, age } of this.flying) {
      if (live) mesh.setMatrixAt(count++, _m.makeRotationX(age * 9).setPosition(at)); // flat-ok: only its tumbling
    }
    for (const bit of this.bits) {
      if (bit.age >= BIT_SECONDS) continue;
      bit.age += dt;
      upFor(bit.at.x, bit.at.y, bit.at.z, _up);
      bit.going.addScaledVector(_up, -PLANET_PULL * dt);
      bit.at.addScaledVector(bit.going, dt);
      mesh.setMatrixAt(count++, _m.makeScale(1, 1, 1).scale(_scale.setScalar(bit.size * Math.max(0, 1 - Math.pow(bit.age / BIT_SECONDS, 3)))).setPosition(bit.at));
    }
    for (const patch of this.left) {
      if (patch.age >= patch.lasts) continue;
      patch.age += dt;
      if (patch.on && !patch.on.free) continue;
      _m.copy(patch.place);
      if (patch.on) _m.premultiply(patch.on.rig.body.matrixWorld);
      mesh.setMatrixAt(count++, _m.scale(_scale.setScalar(Math.max(0, Math.min(1, (patch.lasts - patch.age) / 0.5)))));
    }
    // The mesh's own, never the group's: see `Snowfall.update`.
    mesh.visible = count > 0;
    if (count === 0) return;
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    registerSnowballsForCrowd(null);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

/** That far from `(x, z)`, that far round from the camera's side of it. */
function placeAt(x: number, z: number, round: number, far: number): readonly [number, number] {
  return [x + Math.sin(CAMERA_FACING_YAW + round) * far, z + Math.cos(CAMERA_FACING_YAW + round) * far];
}

const FORWARD = /* @__PURE__ */ new Vector3(0, 0, 1);
const NO_ZONES: readonly InteractZone[] = [];
const notLive = (ball: Flying): boolean => !ball.live;

/** A ball a child has squeezed together: not quite round. */
function lump(): BufferGeometry {
  const ball = new IcosahedronGeometry(RADIUS, 1);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  const geometry = mergeVertices(ball);
  ball.dispose();
  const at = geometry.getAttribute('position');
  const rng = new Rng(0x1b);
  for (let i = 0; i < at.count; i += 1) {
    _next.fromBufferAttribute(at, i).multiplyScalar(rng.range(0.88, 1.1));
    at.setXYZ(i, _next.x, _next.y, _next.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}
