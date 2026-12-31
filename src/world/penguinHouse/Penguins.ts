import { Color, Group, type Object3D, type Vector3 } from 'three';
import { NECK_Y, penguinHeight, PENGUINS, PENGUIN_FACES, PENGUIN_GIRTH, penguinMaterials, penguinNode, penguinPrototype, type PenguinFace, type PenguinId, type PenguinLook, type PenguinNode } from '../../art/models/penguins';
import { PLANET_PULL } from '../../core/constants';
import { Rng, angleDelta, smoothstep } from '../../core/mathUtils';
import { CrowdBody } from '../../entities/npc/crowdBody';
import { InstancedCrowd, type CrowdMember } from '../../entities/npc/InstancedCrowd';
import type { Physics } from '../../physics/Physics';
import {
  PENGUIN_FLOOR_Y,
  PENGUIN_ROOM_RADIUS,
  PENGUIN_ORIGIN_X,
  PENGUIN_ORIGIN_Z,
  POOL,
  SLIDE,
  STEPS_FOOT_X,
  amongPenguins,
  fenceZ,
  poolDepth,
  SLIDE_ICE,
  gripAt,
  toPicture,
  toRoom,
  type Spot,
} from './layout';
import { onSlide, placeOnSlide, SLIDE_LENGTH, steps, wayTo } from './slidePlace';

/**
 * **The six penguins**: always up to something: they waddle about in twos and
 * threes, play tag, skim over the ice on their bellies, climb the steps, come down
 * the slide, swim, hop out and shake themselves, and look in on her for a moment; and run after a fish that is
 * thrown to them.
 *
 * On their feet each is a `CrowdBody`, the physics' own, so nothing walks
 * through a penguin and a penguin walks through nothing. On the slide it is
 * moved along the trough by the slope and the ice (a speed of its own, kept
 * behind whoever is in front) rather than as a loose body: six more ragdolls in
 * one trough would be a jam, and nobody would see the difference.
 *
 * Places are in the picture's frame (`layout.ts`).
 */
type Doing = 'stand' | 'walk' | 'skim' | 'tag' | 'slide' | 'swim' | 'chase' | 'eat' | 'nap' | 'dance';

interface Character {
  /** Metres a second on its feet, and after a fish. */
  readonly walk: number;
  readonly run: number;
  /** How long it is before it notices a fish, seconds. */
  readonly slow: number;
  /** Of ten outings: how many are to the slide, and how many to the water. The rest are a stroll. */
  readonly slides: number;
  readonly swims: number;
  /** Keeps back from the others when there is a fish. */
  readonly shy: boolean;
}

export const CHARACTERS: Readonly<Record<PenguinId, Character>> = {
  pip: { walk: 0.8, run: 1.7, slow: 0.55, slides: 4, swims: 2, shy: false },
  waddles: { walk: 0.6, run: 1.45, slow: 0.35, slides: 3, swims: 2, shy: false },
  zoom: { walk: 1.15, run: 2.9, slow: 0.1, slides: 6, swims: 1, shy: false },
  dot: { walk: 0.75, run: 1.9, slow: 0.7, slides: 3, swims: 2, shy: true },
  captain: { walk: 0.85, run: 2.1, slow: 0.3, slides: 4, swims: 1, shy: false },
  bubbles: { walk: 0.8, run: 1.8, slow: 0.3, slides: 3, swims: 5, shy: false },
};

/** Where they stand about. */
const HAUNTS: readonly Spot[] = [
  { x: -9.6, z: -2.4 }, { x: -9.4, z: -5.6 }, { x: -7.4, z: 0.1 }, { x: -4.6, z: 0.75 }, { x: -1.7, z: 0.9 }, { x: 1.2, z: 0.6 },
  { x: 3.6, z: 0.35 }, { x: -7.2, z: -7 }, { x: -2.6, z: -6.7 }, { x: 0.6, z: -5.2 }, { x: -9.2, z: -8.6 },
];

/** Behind whoever is in front on the slide, metres. */
const SLIDE_GAP = 2.4;
/** How hard a penguin's feet can push on good ground, m/s². */
const GLIDE = 6;
/** On its belly over the flat ice, and into the pool if that is the way it goes: how fast it pushes off, metres a second, and what the ice takes off that, m/s². */
const SKIM = { off: 3.9, slows: 2, till: 0.7 } as const;
/** A game of tag: how long it lasts, seconds, how near is caught, and how far off somebody can be asked. */
const TAG = { lasts: 7, caught: 0.75, near: 6 } as const;
/** No more than this many come to look at her at once. */
const LOOKERS = 2;
const SHAKES = 0.9;
/** What the bends take off them besides, leaning on the bank, per metre: about what they take off her. */
const BENDS = 0.03;
/** How deep in the water one floats, as a share of its girth. */
const DRAUGHT = 0.9;
/** Held up this long, seconds, it thinks of somewhere else to go. */
const GIVES_UP = 1.6;
const EAT_SECONDS = 1.1;
/** After this many fish it is full, and sits down for a nap. */
export const FULL = 3;
/** One that has eaten runs this much as fast. */
const FED_PACE = 0.8;
/** Where each sleeps it off. */
const BEDS: readonly Spot[] = [{ x: -9.3, z: -4.4 }, { x: -9.4, z: -6 }, { x: -8.6, z: -7.6 }, { x: -7.4, z: -8.8 }, { x: -10.6, z: -5 }, { x: -9.8, z: -8.2 }];
/** At feeding time they wait here, in front of her. */
const WAITING: readonly Spot[] = [{ x: -5.6, z: 0.2 }, { x: -3.8, z: 0.8 }, { x: -2, z: 0.9 }, { x: -0.4, z: 0.9 }, { x: 1.4, z: 0.6 }, { x: -7, z: -0.3 }];

export interface Fish {
  /** In the water or on the snow, there for the taking. */
  readonly landed: boolean;
  readonly x: number;
  readonly z: number;
  /** Where it comes down, or lies. */
  readonly to: Spot;
  taken: boolean;
}

/** Her, as they see her. */
export interface Her extends Spot {
  /** How far down the slide she is, metres, and how fast she goes. */
  readonly slide: { readonly along: number; readonly speed: number } | null;
}

export interface Penguin {
  readonly look: PenguinLook;
  readonly character: Character;
  /** Its feet, in the picture's frame. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly doing: Doing;
  /** How far down the slide it is, metres, while it slides. */
  readonly along: number;
  readonly speed: number;
  /** From +Z towards +X, in the picture's frame. */
  readonly facing: number;
  /** Fish it has had this feeding time. */
  eaten: number;
}

interface Live {
  readonly look: PenguinLook;
  readonly character: Character;
  readonly member: CrowdMember;
  readonly nodes: Readonly<Record<PenguinNode, Object3D>>;
  readonly body: CrowdBody;
  readonly rng: Rng;
  x: number;
  y: number;
  z: number;
  facing: number;
  doing: Doing;
  until: number;
  way: Spot[];
  /** What it means to do when it gets there. */
  then: 'stand' | 'slide' | 'swim' | 'nap';
  held: number;
  along: number;
  speed: number;
  /** How it goes over the floor, in the picture's frame, m/s. */
  readonly glide: { x: number; z: number };
  gait: number;
  stride: number;
  /** 0 on its feet, 1 on its belly. */
  belly: number;
  /** How far over it leans in the bends of the slide, radians. */
  lean: number;
  /** Whom it is after, in a game of tag; and who is after it. */
  after: Live | null;
  /** It has come to look at her. */
  looks: boolean;
  /** Wet: till when it shakes itself. */
  shakes: number;
  eaten: number;
  fish: Fish | null;
  notices: number;
}

const who = (one: Live): number => PENGUINS.indexOf(one.look);

export class Penguins {
  readonly root = new Group();
  private readonly crowd: InstancedCrowd;
  private readonly live: Live[] = [];
  private readonly at = placeOnSlide();
  private time = 0;
  /** It is feeding time: they come to the wall, and nobody goes off to the slide. */
  private hungryHour = false;
  /** One of them went into the water, or somebody else did: how hard, 0 to 1. */
  onSplash: (x: number, z: number, hard: number) => void = () => undefined;
  onEat: (who: Penguin, fish: Fish) => void = () => undefined;

  constructor(physics: Physics) {
    this.root.name = 'penguins';
    this.crowd = new InstancedCrowd(penguinPrototype(), PENGUINS.length, { materialsFor: penguinMaterials() });
    this.root.add(this.crowd.group);
    const parts = this.crowd.partSources.map(({ name }) => name);
    PENGUINS.forEach((look, who) => {
      const member = this.crowd.spawn();
      const tint = (name: string, colour: number): void => parts.forEach((part, i) => part === `penguin.${name}` && this.crowd.setPartColour(member, i, colour));
      const coat = new Color(look.coat).getHex();
      for (const name of ['flipper', 'tail', 'fluff', 'crest']) tint(name, coat);
      for (const name of ['beak_top', 'beak_low']) tint(name, look.beak);
      tint('foot', look.feet);
      parts.forEach((part, i) => {
        if (part === 'penguin.body') member.variant[i] = who;
        if (part === 'penguin.head') member.variant[i] = who * PENGUIN_FACES.length;
        if (part === 'penguin.fluff') member.shown[i] = look.top === 'fluff' ? 1 : 0;
        if (part === 'penguin.crest') member.shown[i] = look.top === 'crest' ? 1 : 0;
      });
      const radius = PENGUIN_GIRTH * look.tall * look.wide;
      const node = (name: PenguinNode): Object3D => member.root.getObjectByName(penguinNode(name)) ?? member.root;
      const haunt = HAUNTS[(who * 2) % HAUNTS.length]!;
      this.live.push({
        look,
        character: CHARACTERS[look.id],
        member,
        nodes: { tilt: node('tilt'), head: node('head'), beak: node('beak'), flipperLeft: node('flipperLeft'), flipperRight: node('flipperRight'), footLeft: node('footLeft'), footRight: node('footRight'), tail: node('tail') },
        body: new CrowdBody(physics, { radius, height: Math.max(penguinHeight(look), radius * 2 + 0.01) }, `penguin: ${look.id}`),
        rng: new Rng(0x9e11 + who * 77),
        x: haunt.x, y: 0, z: haunt.z,
        facing: who, doing: 'stand', until: 1 + who * 0.9, way: [], then: 'stand', held: 0, along: 0, speed: 0, glide: { x: 0, z: 0 }, gait: 0, stride: 0, belly: 0, lean: 0, after: null, looks: false, shakes: 0, eaten: 0, fish: null, notices: 0,
      });
      this.feet.push(this.live[who]!.body.feet);
      member.root.scale.set(look.tall * look.wide, look.tall, look.tall * look.wide);
      // Where it is from the first: a body nobody has put anywhere stands in the middle of the park.
      const at = toRoom(haunt.x, haunt.z);
      this.live[who]!.body.hold(PENGUIN_ORIGIN_X + at.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + at.z);
      this.pose(this.live[who]!, 0);
      this.crowd.commit(member);
    });
    this.crowd.flush();
  }

  get all(): readonly Penguin[] {
    return this.live;
  }

  /** Where each one's feet are, in the world: the same objects from frame to frame. */
  readonly feet: Readonly<Vector3>[] = [];

  /** The snow machine blows: whoever is standing about looks up and flaps. */
  lookUp(): void {
    this.snowsUntil = this.time + 2.6;
  }
  private snowsUntil = 0;

  /** She has come in: everybody at a place of its own, one of them already at the top of the slide. */
  settle(): void {
    this.live.forEach((one, who) => {
      one.fish = null;
      const haunt = HAUNTS[(who * 2) % HAUNTS.length]!;
      this.put(one, haunt);
      one.doing = 'stand';
      one.until = this.time + 0.6 + who * 1.1;
      one.way = [];
      one.belly = 0;
      if (one.look.id === 'zoom') this.startSlide(one);
    });
  }

  private put(one: Live, to: Spot): void {
    const there = toRoom(to.x, to.z);
    one.body.setEnabled(true);
    one.body.putDown(PENGUIN_ORIGIN_X + there.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + there.z, 1);
    this.readBody(one);
  }

  private readBody(one: Live): void {
    const { feet } = one.body;
    const at = toPicture(feet.x - PENGUIN_ORIGIN_X, feet.z - PENGUIN_ORIGIN_Z);
    one.x = at.x;
    one.z = at.z;
    one.y = feet.y - PENGUIN_FLOOR_Y;
  }

  // -------------------------------------------------------- what to do next

  private think(one: Live): void {
    const { rng, character } = one;
    if (this.hungryHour && one.eaten >= FULL) return this.toBed(one);
    if (this.hungryHour) {
      const place = WAITING[this.live.indexOf(one)]!;
      one.then = 'stand';
      one.held = 0;
      if (Math.hypot(place.x - one.x, place.z - one.z) < 1.2) return this.stand(one, rng.range(1, 2.5));
      one.way = wayTo(one, place);
      one.doing = 'walk';
      return;
    }
    one.held = 0;
    one.looks = false;
    const roll = rng.range(0, 10);
    if (roll < character.slides) {
      one.then = 'slide';
      one.way = steps(one);
      one.doing = 'walk';
      return;
    }
    if (roll < character.slides + character.swims) {
      one.then = 'swim';
      one.way = wayTo(one, { x: POOL.x + rng.range(-1.6, 1.6), z: POOL.z + rng.range(-0.9, 0.9) });
      one.doing = 'walk';
      return;
    }
    const game = rng.range(0, 10);
    if (game < 3.8 && this.playTag(one)) return;
    if (game < 7.4 && this.skim(one)) return;
    if (game < 8.3 && this.lookAtHer(one)) return;
    if (game < 8.7 && !this.live.some(({ doing, then }) => doing === 'nap' || then === 'nap')) return this.toBed(one);
    this.stroll(one);
  }

  /** Off somewhere else, and whoever is standing about near by comes too. */
  private stroll(one: Live): void {
    const { rng } = one;
    const far = HAUNTS.filter((haunt) => Math.hypot(haunt.x - one.x, haunt.z - one.z) > 3 && this.live.every((other) => other === one || Math.hypot(haunt.x - other.x, haunt.z - other.z) > 1.6));
    const haunt = rng.pick(far.length > 0 ? far : HAUNTS);
    let behind = 0;
    for (const other of this.live) {
      const comes = other === one || (behind < 2 && this.idle(other) && Math.hypot(other.x - one.x, other.z - one.z) < 3.5);
      if (!comes) continue;
      other.then = 'stand';
      other.held = 0;
      other.doing = 'walk';
      const beside = other === one ? 0 : 0.8 * (behind % 2 ? 1 : -1);
      if (other !== one) behind += 1;
      other.way = wayTo(other, { x: haunt.x + beside, z: haunt.z + rng.range(-0.3, 0.3) });
    }
  }

  private idle(one: Live): boolean {
    return one.doing === 'stand' && one.y < 0.3 && !one.looks; // flat-ok: the hall is its own flat space, off the sphere
  }

  private playTag(one: Live): boolean {
    const near = this.live.filter((other) => other !== one && (this.idle(other) || (other.doing === 'walk' && other.then === 'stand' && other.y < 0.3)) && Math.hypot(other.x - one.x, other.z - one.z) < TAG.near); // flat-ok: as above
    if (near.length === 0) return false;
    const other = one.rng.pick(near);
    one.after = other;
    one.doing = 'tag';
    one.until = this.time + TAG.lasts;
    one.way = [];
    this.runOff(other, one);
    return true;
  }

  /** Away from whoever is after it, to somewhere they have to run to. */
  private runOff(one: Live, from: Live): void {
    const best = HAUNTS.map((haunt) => ({ haunt, far: Math.hypot(haunt.x - from.x, haunt.z - from.z) - Math.hypot(haunt.x - one.x, haunt.z - one.z) + one.rng.range(0, 2) })).sort((a, b) => b.far - a.far)[0]!;
    one.then = 'stand';
    one.doing = 'walk';
    one.held = 0;
    one.looks = false;
    one.way = wayTo(one, best.haunt);
  }

  /** On its belly over the ice, if there is a good stretch of it the way it could go. */
  private skim(one: Live): boolean {
    const long = (SKIM.off * SKIM.off) / (2 * SKIM.slows);
    for (let go = 0; go < 14; go += 1) {
      const turn = one.rng.range(0, Math.PI * 2);
      const clear = [0.35, 0.7, 1].every((k) => {
        const [x, z] = [one.x + Math.sin(turn) * long * k, one.z + Math.cos(turn) * long * k];
        return amongPenguins(x, z, 0.6) && Math.hypot(x, z) < PENGUIN_ROOM_RADIUS - 1.2 && !(x > -1 && z > -13 && z < 0.2) && !(z < -7.2 && x > STEPS_FOOT_X - 0.8) && this.live.every((other) => other === one || Math.hypot(other.x - x, other.z - z) > 0.9);
      });
      if (!clear) continue;
      one.doing = 'skim';
      one.facing = turn;
      one.speed = SKIM.off;
      one.glide.x = Math.sin(turn) * SKIM.off;
      one.glide.z = Math.cos(turn) * SKIM.off;
      one.way = [];
      return true;
    }
    return false;
  }

  /** To the wall where she is, for a moment. */
  private lookAtHer(one: Live): boolean {
    const her = this.her;
    if (!her || this.live.filter(({ looks }) => looks).length >= LOOKERS) return false;
    const x = Math.min(3.4, Math.max(-9, her.x + one.rng.range(-1, 1)));
    const z = Math.min(her.z - 0.9, fenceZ(x) - 1);
    if (!amongPenguins(x, z, 0.5) || z < -1) return false;
    one.looks = true;
    one.then = 'stand';
    one.doing = 'walk';
    one.way = wayTo(one, { x, z });
    return true;
  }
  private her: Her | null = null;

  private startSlide(one: Live): void {
    one.doing = 'slide';
    one.along = 0;
    one.speed = 0.9;
    one.way = [];
  }

  /** Off after a fish that has been thrown; `null`, it was somebody else's. */
  chase(id: PenguinId, fish: Fish | null): void {
    const one = this.live.find(({ look }) => look.id === id);
    if (!one || one.fish === fish || !this.mayChase(one)) return;
    one.fish = fish;
    one.notices = this.time + one.character.slow;
    if (fish) one.doing = 'chase';
    else if (one.doing === 'chase') this.stand(one, 0.5);
  }

  /** The fish it is after. */
  fishOf(one: Penguin): Fish | null {
    return (one as Live).fish;
  }

  /** Full: off to the back for a nap, out of the way of those still hungry. */
  private toBed(one: Live): void {
    one.then = 'nap';
    one.way = wayTo(one, BEDS[who(one)]!);
    one.doing = 'walk';
    one.held = 0;
  }

  /** Its mind is on nothing else, and it is not up on the steps: from there the way down is the slide. */
  private mayChase(one: Live): boolean {
    return one.doing !== 'slide' && one.doing !== 'eat' && one.doing !== 'nap' && one.doing !== 'dance' && one.y < 0.5; // flat-ok: the hall is its own flat space, off the sphere
  }

  /** It is time: whoever is on its feet comes to the wall to be fed. */
  gather(on: boolean): void {
    this.hungryHour = on;
    if (on) for (const one of this.live) if (one.y < 0.5 && (one.doing === 'walk' || one.doing === 'stand' || one.doing === 'tag')) this.stand(one, one.rng.range(0, 1.2)); // flat-ok: the hall is its own flat space, off the sphere
  }

  /** Feeding time begins, and nobody has eaten; or it is over. */
  feedingTime(on: boolean): void {
    this.hungryHour = on;
    for (const one of this.live) {
      if (on) one.eaten = 0;
      one.fish = null;
      if (one.doing === 'chase' || one.doing === 'tag' || (on && one.doing === 'nap') || (on && one.y < 0.5 && (one.doing === 'walk' || one.doing === 'stand'))) this.stand(one, one.rng.range(0, 0.6)); // flat-ok: the hall is its own flat space, off the sphere
    }
  }

  private stand(one: Live, seconds: number): void {
    one.after = null;
    one.then = 'stand';
    one.doing = 'stand';
    one.until = this.time + seconds;
    one.way = [];
  }

  dance(on: boolean): void {
    for (const one of this.live) {
      if (one.doing === 'slide') continue;
      if (on) one.doing = 'dance';
      else if (one.doing === 'dance' || one.doing === 'nap') this.stand(one, one.rng.range(0.3, 2.5));
    }
  }

  // --------------------------------------------------------------- a frame

  /** `her`: where she is, in the picture's frame, and how far down the slide she is, if she is on it. */
  update(dt: number, her: Her | null): void {
    this.time += dt;
    this.her = her;
    for (const one of this.live) {
      if (one.doing === 'slide') this.slide(one, dt, her?.slide ?? null);
      else this.onFoot(one, dt, her);
      this.pose(one, dt);
      this.crowd.commit(one.member);
    }
    this.crowd.flush();
  }

  private onFoot(one: Live, dt: number, her: Her | null): void {
    const { body, character } = one;
    let goal: Spot | undefined;
    let speed = 0;
    const deep = poolDepth(one.x, one.z) - POOL.water;
    if (one.doing === 'stand' && this.time > one.until) this.think(one);
    if (one.doing === 'nap' && !this.hungryHour && this.time > one.until) this.stand(one, 0.3);
    if (one.doing === 'tag') {
      const { after } = one;
      const over = !after || this.hungryHour || this.time > one.until || after.y > 0.5 || after.doing === 'slide' || after.doing === 'swim'; // flat-ok: the hall is its own flat space, off the sphere
      if (over) this.stand(one, 0.4);
      else {
        goal = wayTo(one, after)[0];
        speed = character.walk * 1.9;
        if (Math.hypot(after.x - one.x, after.z - one.z) - PENGUIN_GIRTH * (after.look.tall + one.look.tall) < TAG.caught - PENGUIN_GIRTH) {
          // Caught! Now it is the other one's turn.
          one.after = null;
          after.after = one;
          after.doing = 'tag';
          after.until = one.until;
          after.way = [];
          this.runOff(one, after);
        }
      }
    }
    if (one.doing === 'skim') {
      one.speed -= SKIM.slows * dt;
      if (deep > 0.1) {
        // Off the edge of the ice and in.
        one.then = 'swim';
        one.doing = 'swim';
        one.way = [{ x: POOL.x + one.rng.range(-1.6, 1.6), z: POOL.z + one.rng.range(-0.9, 0.9) }];
      } else if (one.speed < SKIM.till || one.held > 0.3) this.stand(one, 0.2);
      else {
        goal = { x: one.x + Math.sin(one.facing) * 3, z: one.z + Math.cos(one.facing) * 3 };
        speed = one.speed;
      }
    }
    if (one.doing === 'eat' && this.time > one.until) {
      this.stand(one, 0.4);
      if (this.hungryHour && one.eaten >= FULL) this.toBed(one);
    }
    if (one.doing === 'walk' || one.doing === 'swim') {
      goal = one.way[0];
      const chased = this.live.some(({ doing, after }) => doing === 'tag' && after === one);
      speed = character.walk * (chased ? 1.75 : deep > 0.1 ? 1.35 : 1.1);
      if (goal && Math.hypot(goal.x - one.x, goal.z - one.z) < 0.28) {
        one.way.shift();
        goal = one.way[0];
      }
      if (!goal) {
        if (one.then === 'slide' && one.y > SLIDE.top - 0.5) {
          if (this.slideClear(her?.slide ?? null)) return this.startSlide(one);
        } else if (one.then === 'swim' && one.rng.range(0, 1) < 0.75) {
          one.way = [{ x: POOL.x + one.rng.range(-2.6, 2.6), z: POOL.z + one.rng.range(-1.4, 1.4) }];
        } else if (one.then === 'nap') {
          one.doing = 'nap';
          one.until = this.time + one.rng.range(4, 7);
        }
        else this.stand(one, one.looks ? one.rng.range(1.6, 3) : one.rng.range(0.2, 1));
      }
    }
    if (one.doing === 'chase' && one.fish) {
      if (one.fish.taken) {
        one.fish = null;
        this.stand(one, 0.6);
      } else if (this.time > one.notices) {
        const way = wayTo(one, one.fish.to);
        goal = way[0];
        speed = character.run * (one.eaten === 0 ? 1 : FED_PACE);
        const near = Math.hypot(one.fish.to.x - one.x, one.fish.to.z - one.z);
        if (way.length === 1 && near < 0.3) speed = 0;
        const { fish } = one;
        // Whose beak is nearest has it, when they get there together: if any can reach it, that one can.
        const reach = (other: Live): number => Math.hypot(fish.to.x - other.x, fish.to.z - other.z) - PENGUIN_GIRTH * other.look.tall * other.look.wide;
        if (fish.landed && reach(one) < 0.42 && this.live.every((other) => other.fish !== fish || reach(other) >= reach(one))) this.eat(one, fish);
      }
    }
    if (dt <= 0) return;
    const [dx, dz] = goal && speed > 0 ? [goal.x - one.x, goal.z - one.z] : [0, 0];
    const long = Math.hypot(dx, dz);
    // Out of her way, and not into her.
    const shy = her && one.doing === 'walk' && Math.hypot(her.x - one.x, her.z - one.z) < 1.1 && (her.x - one.x) * dx + (her.z - one.z) * dz > 0;
    const pace = long < 1e-4 || shy ? 0 : Math.min(speed, long / dt);
    const [vx, vz] = long < 1e-4 ? [0, 0] : [(dx / long) * pace, (dz / long) * pace];
    const was = { x: one.x, z: one.z };
    // On the icy floor a waddle takes its time to get going, and glides to a stop. Not after a fish: that is the game's own pace.
    const slips = one.doing === 'walk' || one.doing === 'stand' || one.doing === 'tag' || one.doing === 'skim';
    const most = slips ? GLIDE * gripAt(one, one.y) * dt : Infinity;
    const [gx, gz] = [vx - one.glide.x, vz - one.glide.z];
    const share = Math.min(1, most / Math.max(1e-6, Math.hypot(gx, gz)));
    one.glide.x += gx * share;
    one.glide.z += gz * share;
    const v = toRoom(one.glide.x, one.glide.z);
    body.walk(v.x, v.z, dt);
    this.readBody(one);
    const went = Math.hypot(one.x - was.x, one.z - was.z) / dt;
    one.held = pace > 0 && went < pace * 0.3 ? one.held + dt : shy ? one.held + dt : 0;
    if (one.held > GIVES_UP && one.doing === 'walk') this.stand(one, one.rng.range(0.2, 1.2));
    // Nose to nose in the pool: it turns round and swims somewhere behind it.
    if (one.held > 1 && one.doing === 'swim') {
      const places = [0, 1, 2, 3].map(() => ({ x: POOL.x + one.rng.range(-2.6, 2.6), z: POOL.z + one.rng.range(-1.4, 1.4) }));
      const ahead = (to: Spot): number => ((to.x - one.x) * dx + (to.z - one.z) * dz) / Math.max(1e-4, Math.hypot(to.x - one.x, to.z - one.z));
      one.way = [places.sort((p, q) => ahead(p) - ahead(q))[0]!];
      one.held = 0;
    }
    // Somebody is in the way of its fish: a step to the side, and round.
    if (one.held > 0.5 && one.doing === 'chase') {
      const side = toRoom((-dz / long) * 1.2 * (who(one) % 2 ? 1 : -1), (dx / long) * 1.2 * (who(one) % 2 ? 1 : -1));
      body.walk(side.x, side.z, dt);
      this.readBody(one);
    }
    if (pace > 0) one.facing += angleDelta(one.facing, Math.atan2(dx, dz)) * Math.min(1, dt * 7);
    else if (her && (one.doing === 'dance' || (one.doing === 'stand' && Math.hypot(her.x - one.x, her.z - one.z) < 5))) one.facing += angleDelta(one.facing, Math.atan2(her.x - one.x, her.z - one.z)) * Math.min(1, dt * 1.6);
    one.gait += ((pace > 0 ? 1 : 0) - one.gait) * Math.min(1, dt * 9);
    one.stride += dt * went * (4.6 / one.look.tall);
    const now = poolDepth(one.x, one.z) - POOL.water;
    if (now > 0.1 && deep <= 0.1) this.onSplash(one.x, one.z, 0.35);
    if (now <= 0.1 && deep > 0.1) one.shakes = this.time + SHAKES;
  }

  private eat(one: Live, fish: Fish): void {
    fish.taken = true;
    one.fish = null;
    one.eaten += 1;
    one.doing = 'eat';
    one.until = this.time + EAT_SECONDS;
    this.onEat(one, fish);
  }

  private slideClear(hers: Her['slide']): boolean {
    return (!hers || hers.along > SLIDE_GAP) && this.live.every((other) => other.doing !== 'slide' || other.along > SLIDE_GAP);
  }

  private slide(one: Live, dt: number, hers: Her['slide']): void {
    const { at } = this;
    onSlide(one.along, at);
    let ahead: { readonly along: number; readonly speed: number } | null = hers && hers.along > one.along ? hers : null;
    for (const other of this.live) if (other !== one && other.doing === 'slide' && other.along > one.along && (!ahead || other.along < ahead.along)) ahead = other;
    one.speed = Math.max(0.6, one.speed + (PLANET_PULL * (at.slope - SLIDE_ICE.friction) + (one.speed < SLIDE_ICE.pushBelow ? SLIDE_ICE.push : 0) - (SLIDE_ICE.air + BENDS) * one.speed * one.speed) * dt);
    // Close behind somebody it goes no faster than they do.
    if (ahead && ahead.along - one.along < SLIDE_GAP) one.speed = Math.min(one.speed, Math.max(0.6, ahead.speed * 0.9));
    // She is right behind: on it goes, as fast as she does.
    if (hers && hers.along <= one.along && one.along - hers.along < SLIDE_GAP) one.speed = Math.max(one.speed, hers.speed + 0.4);
    one.along += one.speed * dt;
    if (one.along >= SLIDE_LENGTH) {
      // Off the end and into the water, still going.
      this.onSplash(SLIDE.endX - 0.6, at.z, 1);
      one.then = 'swim';
      one.doing = 'swim';
      one.way = [{ x: POOL.x - 1, z: POOL.z + one.rng.range(-0.6, 1) }];
      const there = toRoom(SLIDE.endX - 0.9, at.z);
      one.body.setEnabled(true);
      one.body.putDown(PENGUIN_ORIGIN_X + there.x, PENGUIN_FLOOR_Y - 0.4, PENGUIN_ORIGIN_Z + there.z, 1.2);
      this.readBody(one);
      return;
    }
    onSlide(one.along, at, one.speed);
    one.lean += (at.lean - one.lean) * Math.min(1, dt * 10);
    one.x = at.x;
    one.y = at.y;
    one.z = at.z;
    one.facing += angleDelta(one.facing, at.facing) * Math.min(1, dt * 12);
    one.gait = 0;
    const there = toRoom(one.x, one.z);
    one.body.hold(PENGUIN_ORIGIN_X + there.x, PENGUIN_FLOOR_Y + one.y, PENGUIN_ORIGIN_Z + there.z);
  }

  // ---------------------------------------------------------------- posed

  private face(one: Live, face: PenguinFace): void {
    const { member } = one;
    this.crowd.partSources.forEach(({ name }, i) => {
      if (name === 'penguin.head') member.variant[i] = PENGUINS.indexOf(one.look) * PENGUIN_FACES.length + PENGUIN_FACES.indexOf(face);
    });
  }

  private pose(one: Live, dt: number): void {
    const { nodes, look } = one;
    const t = this.time + one.stride * 0.1 + look.tall * 9;
    const deep = poolDepth(one.x, one.z) - POOL.water;
    const swims = one.doing !== 'slide' && one.y < 0.05 && deep > 0.16; // flat-ok: the hall is its own flat space, off the sphere
    const lies = one.doing === 'slide' || one.doing === 'skim' || swims ? 1 : one.doing === 'nap' ? 0.12 : 0;
    one.belly += (lies - one.belly) * Math.min(1, dt * 8);
    const b = smoothstep(0, 1, one.belly);
    const swing = Math.sin(one.stride * Math.PI);
    // On the water it floats: its feet are on the bottom only in the sums.
    const float = swims ? Math.max(0, -POOL.water - PENGUIN_GIRTH * look.tall * DRAUGHT - one.y) + Math.sin(t * 2.2) * 0.02 : 0;
    const hop = one.doing === 'dance' ? Math.abs(Math.sin(t * 5.2)) * 0.22 : 0;
    const shake = this.time < one.shakes ? Math.sin(t * 38) * 0.32 * (1 - b) : 0;
    const there = toRoom(one.x, one.z);
    // The root is in the room's own frame, a turn on from the picture's.
    one.member.root.position.set(there.x, one.y + float + hop, there.z);
    one.member.root.rotation.y = one.facing + Math.PI / 4 + (one.doing === 'dance' ? Math.sin(t * 2.6) * 0.7 : 0) + shake;
    nodes.tilt.position.set(0, (PENGUIN_GIRTH - 0.02) * b, -0.42 * b);
    if (one.doing !== 'slide') one.lean *= Math.exp(-dt * 6);
    const slope = one.doing === 'slide' ? Math.atan(this.at.slope) : 0;
    nodes.tilt.rotation.set((Math.PI / 2) * b + slope * b + 0.05 * one.gait, one.lean * b, swing * 0.17 * one.gait * (1 - b) + (one.doing === 'dance' ? Math.sin(t * 5.2) * 0.14 : 0));
    const pecks = one.doing === 'eat' ? Math.sin(((one.until - this.time) / EAT_SECONDS) * Math.PI) : 0;
    const up = one.doing === 'stand' ? Math.max(0, Math.sin(Math.PI * Math.min(1, (this.snowsUntil - this.time) / 2.6))) : 0;
    nodes.head.position.y = NECK_Y - (one.doing === 'nap' ? 0.05 : 0);
    nodes.head.rotation.set(-1.25 * b + pecks * 0.75 * (1 - b) + Math.sin(t * 0.9) * 0.05 - up * 0.55, Math.sin(t * 0.55) * 0.35 * (1 - one.gait) * (1 - b), -swing * 0.12 * one.gait * (1 - b));
    nodes.beak.rotation.x = one.doing === 'eat' ? Math.abs(Math.sin(t * 13)) * 0.45 : 0;
    const flaps = one.doing === 'dance' ? 0.9 + Math.sin(t * 17) * 0.55 : one.doing === 'slide' || one.doing === 'skim' ? 0.75 : shake !== 0 ? 0.5 : swims ? 0.55 + Math.sin(t * 6) * 0.35 : one.doing === 'chase' || one.doing === 'tag' ? 0.65 + Math.sin(t * 15) * 0.2 : 0.14 + Math.abs(swing) * 0.22 * one.gait + Math.max(0, Math.sin(t * 0.7) - 0.93) * 9 * Math.abs(Math.sin(t * 16)) * (1 - one.gait);
    const out = flaps + up * (0.5 + Math.sin(t * 15) * 0.4);
    nodes.flipperLeft.rotation.z = out;
    nodes.flipperRight.rotation.z = -out;
    nodes.footLeft.rotation.x = Math.max(0, swing) * -0.5 * one.gait * (1 - b) + 1.2 * b;
    nodes.footRight.rotation.x = Math.max(0, -swing) * -0.5 * one.gait * (1 - b) + 1.2 * b;
    nodes.footLeft.position.y = Math.max(0, swing) * 0.07 * one.gait * (1 - b);
    nodes.footRight.position.y = Math.max(0, -swing) * 0.07 * one.gait * (1 - b);
    nodes.tail.rotation.y = Math.sin(t * (one.doing === 'dance' ? 18 : 3)) * 0.3;
    this.face(one, one.doing === 'slide' || one.doing === 'skim' || one.doing === 'tag' || one.doing === 'dance' || one.doing === 'eat' || up > 0.3 ? 'glad' : one.doing === 'nap' || t % 3.7 < 0.13 ? 'shut' : 'awake');
  }

  /** Whether a fish may land here: somewhere they can get to. */
  static reachable(x: number, z: number): boolean {
    return amongPenguins(x, z, 0.5);
  }

  dispose(): void {
    this.crowd.dispose();
    for (const { body } of this.live) body.dispose();
  }
}
