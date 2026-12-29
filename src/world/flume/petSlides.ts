import { Box3, BoxGeometry, Object3D, Quaternion, Vector3 } from 'three';
import type { Player } from '../../entities/Player';
import { CROWD_SLIDER_GROUPS, type Physics } from '../../physics/Physics';
import { SlideFrame } from '../building/SlideRide';
import type { RidePlace } from '../thrillRide/frame';
import { FLUME_FLOOR } from './dimensions';
import { FLUME_WATER } from './circuit';
import { POOL_EDGE } from './pool';
import { FLUME_PLOT_CENTRE } from './plot';
import { FALL_FROM, FALL_LENGTH, WaterSlider, type FallWay } from './waterSlider';

/** One of her line, as the fall needs it: `entities/parade/ParadeMember.ts`. */
export interface SlidingPet {
  /** Where it is drawn. */
  readonly root: Object3D;
  /** Its own box, standing, at full size. */
  readonly ownBox: Readonly<Box3>;
  /** Out in the park, not in her backpack for want of room. */
  readonly drawn: boolean;
  /** The ride has it: false once anything else has taken it. */
  readonly onSlide: boolean;
  /** Its feet, here, turned so, this frame; `trot` 0 to 1 is how much its legs are going. */
  carriedAt(feet: Readonly<Vector3>, turn: Readonly<Quaternion>, facing: number, trot: number): void;
}

/** Her line, as the fall needs it: `entities/parade/Parade.ts`. */
export interface SlidingLine {
  /** Those of her line free to slide, first behind her first. */
  freeToSlide(): readonly SlidingPet[];
  /** Up out of the water with it, and into her line: or onto one of the `dry` spots, if there is no way to that in one hop. */
  hopHome(pet: SlidingPet, dry: readonly Vector3[]): void;
}

/** The first goes this long after her, seconds; then each so long after the one before, less the more there are. */
const FIRST = 0.7;
const GAP = 0.9;
const LEAST_GAP = 0.5;
const ALL_IN = 4;
/** They wait their turn behind the edge, this far apart, metres, or closer, for all to be within so much of it. */
const APART = 0.85;
const QUEUE = 5;
/** Further than this from its place there, metres, it hops out of her backpack into it instead. */
const NEAR = 9;
/** She went from the top if it was no further down than this, metres. */
const NEAR_TOP = 5;
/** Hopping to its place, seconds, and how high, metres. */
const HOP = 0.35;
const HOP_HIGH = 0.5;
/** Nearer than this to the one in front on the fall, metres, it paddles back: so much drag, per metre. */
const TOO_NEAR = 2;
const PADDLES = 0.25;
/** It goes in no sooner than the one before is this far down, metres. */
const WELL_DOWN = 2.8;
/** A pet lies thicker in the water than she does, so it is in the pool with its middle higher over it, metres; and it is out of it while it still has some way on, m/s. */
const PETS_WATER = { inAt: 0.6, stopping: 2 } as const;
/** Trotting up as the one in front goes, m/s. */
const TROT = 2.4;
/** Jumping in, m/s. */
const IN = 3;
/** Clear of the channel's floor as it lies down in it, metres. */
const CLEAR = 0.06;
/** With her further off than this, metres, nobody goes on sliding: they are with her. */
const GONE = 38;

/** Lying on its back, its feet first. */
const ON_BACK = /* @__PURE__ */ new Quaternion().setFromAxisAngle(/* @__PURE__ */ new Vector3(1, 0, 0), -Math.PI / 2);

/** One pet's go. */
interface Turn {
  pet: SlidingPet | null;
  /** Seconds until it goes, and how long it has been in the queue. */
  goesIn: number;
  since: number;
  /** How far round it is, waiting. */
  along: number;
  sliding: boolean;
  /** Hopped in from where it stood, rather than out of her backpack. */
  hops: boolean;
  readonly from: Vector3;
  readonly fromTurn: Quaternion;
  slider: WaterSlider | null;
  /** The middle of it as it lies, which the physics moves; and from there to its own feet, and its own turn. */
  readonly middle: Object3D;
  readonly solid: BoxGeometry;
  readonly toFeet: Vector3;
  readonly lies: Quaternion;
}

/**
 * **Her pets come down after her, one at a time** (Jim, 27 Dec 2026: *"the
 * pets should also slide down, one at a time"*). They wait at the top in the
 * water, and each jumps in when the one before is well down: on its belly if
 * it goes on all fours, on its back if it stands. Each is a body in the water
 * as she is ({@link WaterSlider}), solid as its own box, and hops out of the
 * pool to her when it stops.
 */
export class PetSlides {
  line: SlidingLine | null = null;
  /** How far round each of them is, waiting or sliding, for the logs. */
  readonly along: number[] = [];
  private readonly physics: Physics;
  private readonly place: RidePlace;
  private readonly way: () => FallWay;
  private readonly start: number;
  /** One of them hits the pool, at a place in the ride's frame. */
  private readonly onPool: (at: Vector3) => void;
  private readonly turns: Turn[] = [];
  private dry: Vector3[] | null = null;
  private readonly frame = new SlideFrame();
  private readonly at = new Vector3();
  private readonly flat = new Vector3();
  private readonly turn = new Quaternion();

  /** `start`: how far round they go in. */
  constructor(physics: Physics, place: RidePlace, way: () => FallWay, start: number, onPool: (at: Vector3) => void) {
    this.physics = physics;
    this.place = place;
    this.way = way;
    this.start = start;
    this.onPool = onPool;
  }

  /**
   * She has gone, `along` round: everyone in her line is next. Gone in lower
   * down, from the pool or half way, only those who are at the top themselves.
   */
  begin(along: number): void {
    const wholeLine = along < this.start + NEAR_TOP;
    const pets = (this.line?.freeToSlide() ?? []).filter((pet) => wholeLine || (pet.drawn && this.farFromTop(pet) < NEAR));
    const gap = Math.max(LEAST_GAP, Math.min(GAP, ALL_IN / Math.max(1, pets.length)));
    pets.forEach((pet, i) => {
      let mine = this.turns.find((turn) => turn.pet === null);
      if (!mine) this.turns.push((mine = createTurn()));
      mine.pet = pet;
      mine.goesIn = FIRST + i * gap;
      mine.since = 0;
      mine.along = this.start - 0.3 - i * Math.min(APART, QUEUE / pets.length);
      mine.sliding = false;
      this.way().pointAt((mine.along - FALL_FROM) / FALL_LENGTH, this.at);
      mine.from.copy(pet.root.position);
      mine.fromTurn.copy(pet.root.quaternion);
      mine.hops = pet.drawn && mine.from.distanceTo(this.at) < NEAR;
    });
  }

  update(dt: number, player: Player): void {
    this.along.length = 0;
    let waiting = this.start;
    let ahead = this.nextDown(-Infinity);
    for (const mine of this.turns) {
      const { pet } = mine;
      if (!pet) continue;
      // Taken by something else: another ride she has boarded, or put away.
      if (mine.since > 0 && !pet.onSlide) {
        this.done(mine);
        continue;
      }
      mine.since += dt;
      if (this.farOff(player)) this.home(mine, pet);
      else if (mine.sliding) this.slide(mine, pet, dt);
      else {
        this.wait(mine, pet, dt, waiting, ahead);
        if (mine.sliding) ahead = this.start;
        waiting = mine.along - APART;
      }
      const along = mine.sliding ? mine.slider!.along : mine.pet && mine.along;
      if (along !== null) this.along.push(along);
    }
  }

  /** How far round the nearest one on the fall is beyond `after`, or Infinity. */
  private nextDown(after: number): number {
    let next = Infinity;
    for (const { slider } of this.turns) {
      const along = slider?.struckAt === null ? slider.along : null;
      if (along !== null && along > after && along < next) next = along;
    }
    return next;
  }

  private farFromTop(pet: SlidingPet): number {
    return this.way().pointAt((this.start - FALL_FROM) / FALL_LENGTH, this.at).distanceTo(pet.root.position);
  }

  private farOff(player: Player): boolean {
    const her = this.place.design(player.position, this.flat);
    return Math.hypot(her.x - FLUME_PLOT_CENTRE.x, her.z - FLUME_PLOT_CENTRE.z) > GONE;
  }

  /** In the water at the top, standing, moving up as those in front go. */
  private wait(mine: Turn, pet: SlidingPet, dt: number, upTo: number, ahead: number): void {
    mine.goesIn -= dt;
    if (mine.goesIn <= 0 && ahead > this.start + WELL_DOWN) {
      this.jumpIn(mine, pet);
      return;
    }
    const step = Math.min(TROT * dt, Math.max(0, upTo - 0.3 - mine.along));
    mine.along += step;
    const { frame } = this;
    this.way().frameAt((mine.along - FALL_FROM) / FALL_LENGTH, frame);
    this.at.copy(frame.position).addScaledVector(frame.up, FLUME_FLOOR);
    frame.orientation(this.turn);
    const k = Math.min(1, mine.since / HOP);
    if (mine.hops && k < 1) {
      this.at.lerpVectors(mine.from, this.at, k).addScaledVector(frame.up, HOP_HIGH * 4 * k * (1 - k));
      this.turn.slerpQuaternions(mine.fromTurn, this.turn, k);
    }
    pet.carriedAt(this.at, this.turn, Math.atan2(frame.tangent.x, frame.tangent.z), step > 0 || k < 1 ? 1 : 0);
  }

  /** Down it goes: laid in the water as its body suits, and solid as its own box. */
  private jumpIn(mine: Turn, pet: SlidingPet): void {
    const { middle, solid, lies, toFeet } = mine;
    const slider = (mine.slider ??= new WaterSlider(this.physics, this.place, this.way(), PETS_WATER, CROWD_SLIDER_GROUPS));
    const { min, max } = pet.ownBox;
    // flat-ok: the pet's own box, in its own frame
    const [wide, tall, long] = [max.x - min.x, max.y - min.y, max.z - min.z];
    const back = tall > long;
    if (back) lies.copy(ON_BACK);
    else lies.identity();
    // From the middle of it to its feet, in the box's own frame as it lies.
    pet.ownBox.getCenter(toFeet).negate().applyQuaternion(lies);
    const [high, far] = back ? [long, tall] : [tall, long];
    const corners = solid.getAttribute('position');
    for (let i = 0; i < corners.count; i += 1) {
      corners.setXYZ(i, (Math.sign(corners.getX(i)) * wide) / 2, (Math.sign(corners.getY(i)) * high) / 2, (Math.sign(corners.getZ(i)) * far) / 2);
    }
    const t = (this.start + 0.3 - FALL_FROM) / FALL_LENGTH;
    this.way().frameAt(t, this.frame);
    middle.position.copy(this.frame.position).addScaledVector(this.frame.up, FLUME_FLOOR + high / 2 + CLEAR);
    this.frame.orientation(middle.quaternion);
    middle.updateMatrixWorld(true);
    slider.board(t, IN, { group: middle, root: middle, drawnParts: (visit) => visit(middle, solid) });
    mine.sliding = true;
    this.lay(mine, pet);
  }

  private slide(mine: Turn, pet: SlidingPet, dt: number): void {
    const slider = mine.slider!;
    const dryUntilNow = slider.struckAt === null;
    slider.held = this.nextDown(slider.along!) - slider.along! < TOO_NEAR ? PADDLES : 0;
    if (dt > 0 && !slider.step(dt, this.flat)) {
      this.home(mine, pet);
      return;
    }
    if (dryUntilNow && slider.struckAt !== null) {
      this.onPool(this.place.root.worldToLocal(this.place.world({ x: this.flat.x, y: FLUME_WATER, z: this.flat.z }, this.at)));
    }
    slider.body.pose(mine.middle.position, mine.middle.quaternion);
    this.lay(mine, pet);
  }

  /** It is drawn where its body is. */
  private lay(mine: Turn, pet: SlidingPet): void {
    const { position, quaternion } = mine.middle;
    this.at.copy(mine.toFeet).applyQuaternion(quaternion).add(position);
    this.turn.copy(quaternion).multiply(mine.lies);
    const { tangent } = mine.slider!.frame;
    pet.carriedAt(this.at, this.turn, Math.atan2(tangent.x, tangent.z), 0);
  }

  private home(mine: Turn, pet: SlidingPet): void {
    this.done(mine);
    this.line?.hopHome(pet, (this.dry ??= this.drySpots()));
  }

  private done(mine: Turn): void {
    if (mine.slider?.body.sliding) mine.slider.body.leave();
    mine.sliding = false;
    mine.pet = null;
  }

  /** On the grass round the pool. */
  private drySpots(): Vector3[] {
    const middle = POOL_EDGE.reduce((sum, [x, z]) => [sum[0] + x / POOL_EDGE.length, sum[1] + z / POOL_EDGE.length] as const, [0, 0] as const);
    return POOL_EDGE.map(([x, z]) => {
      const out = 1.3 / Math.hypot(x - middle[0], z - middle[1]);
      return this.place.world({ x: x + (x - middle[0]) * out, y: 0, z: z + (z - middle[1]) * out }, new Vector3());
    });
  }
}

function createTurn(): Turn {
  return {
    pet: null,
    goesIn: 0,
    since: 0,
    along: 0,
    sliding: false,
    hops: false,
    from: new Vector3(),
    fromTurn: new Quaternion(),
    slider: null,
    middle: new Object3D(),
    solid: new BoxGeometry(),
    toFeet: new Vector3(),
    lies: new Quaternion(),
  };
}
