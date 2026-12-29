import { Group, type InstancedMesh, type Object3D } from 'three';
import { CROWD_HAIR_STYLES } from '../../art/models/hair';
import { KID_HIP_HEIGHT, KID_SKIN_TONES } from '../../art/models/kid';
import { OUTFIT_COLOURS, SHOE_COLOURS, crowdClothes, crowdHair } from '../../art/models/kidLooks';
import { createPet } from '../../art/models/pets';
import { sitLegsInWheelchair } from '../../art/models/wheelchair';
import { NPC_RADIUS } from '../../core/constants';
import { Rng, angleDelta } from '../../core/mathUtils';
import { CrowdBody } from '../../entities/npc/crowdBody';
import { InstancedCrowd, type CrowdMember } from '../../entities/npc/InstancedCrowd';
import { EYE_VARIANT_COUNT, KidCrowd, type KidAvatar, type KidRig } from '../../entities/npc/kidCrowd';
import { applyFireworksPose } from '../../entities/ridePose';
import type { Physics } from '../../physics/Physics';
import {
  PLANETARIUM_FLOOR_Y,
  PLANETARIUM_LOBBY,
  PLANETARIUM_ORIGIN_X,
  PLANETARIUM_ORIGIN_Z,
  PLANETARIUM_TAKEN,
  type PlanetariumSeat,
} from './layout';

/**
 * **The children already in their seats** (Jim, 26 December 2026: *"so it
 * doesn't feel so empty"*): one crowd of the park's own children (`KidCrowd`),
 * so a room of them is drawn as a handful of things, and cheaper far off. They
 * look up, point, and chat to whoever is beside them; three have a pet on the
 * next seat; and a few get up now and then, go out, and come back. Which seats
 * are theirs is `layout.ts`'s `PLANETARIUM_TAKEN`.
 *
 * Moved and drawn only while she is in the room and not watching the dome.
 */

/** Sat still in the dark: a coarser far shape than the park's children (Jim: fewer triangles). */
const FAR = { head: 0.05, body: 0.12 };
/** ...and nobody in spikes or tufts: one such head is three others. */
const HAIR = CROWD_HAIR_STYLES.filter((style) => style !== 'spiky' && style !== 'messy');
/** Seconds between one thing a sitting child does and the next. */
const MOOD_SECONDS = 7;
const WALK_SPEED = 1.5;
/** And stepping out of her way. */
const ASIDE_SPEED = 2.6;
/** How near a child who is walking comes to her before waiting for her to go by, metres. */
const MANNERS = 1.5;
/** ...and nobody comes in at the door while she is this near it. */
const DOOR_CLEAR = 4.5;
/** Seconds one stays sat, and then stays out; the first after she comes in is `SOONEST`. */
const SAT = [25, 60] as const;
const OUT = [12, 30] as const;
const SOONEST = 9;

interface Sitter {
  readonly avatar: KidAvatar;
  readonly seat: PlanetariumSeat;
  readonly phase: number;
  /** Which way she turns her head to whoever is beside her; 0, nobody is. */
  readonly beside: number;
  mood: number;
}

/** Where she is, room-local, and which way her place is while she is off to it (else `null`). */
export interface Her {
  readonly x: number;
  readonly z: number;
  readonly heading: number | null;
}

interface Comer extends Sitter {
  readonly body: CrowdBody;
  /** From her seat out through the door, room-local. */
  readonly way: readonly { readonly x: number; readonly z: number }[];
  doing: 'sat' | 'going' | 'out' | 'coming';
  until: number;
  /** The place on {@link way} she is making for. */
  next: number;
  facing: number;
  stride: number;
  gait: number;
}

export class Audience {
  readonly root = new Group();
  private readonly kids: KidCrowd;
  private readonly pets: { readonly crowd: InstancedCrowd; readonly member: CrowdMember; readonly head: Object3D; readonly phase: number }[] = [];
  private readonly sitters: Sitter[] = [];
  private readonly comers: Comer[] = [];
  private readonly rng = new Rng(0x57a2);
  private time = 0;

  constructor(physics: Physics) {
    this.root.name = 'planetarium-audience';
    const { rng } = this;
    const children = PLANETARIUM_TAKEN.filter(({ by }) => by !== 'pet');
    this.kids = new KidCrowd(children.length, { wheelchairs: true, backpacks: false, shadows: false, far: FAR });
    this.root.add(this.kids.crowd.group);
    for (const [index, { seat, by }] of children.entries()) {
      const avatar = this.kids.spawn(
        { skin: rng.pick(KID_SKIN_TONES).colour, hair: crowdHair(index, rng.unit()), outfit: rng.pick(OUTFIT_COLOURS), shoe: rng.pick(SHOE_COLOURS), bag: 0xffffff, clothes: crowdClothes(index) },
        rng.pick(HAIR),
        // The seat's own size of child, as at the banquet (`greatHallBanquet.ts`).
        1,
        rng.int(0, EYE_VARIANT_COUNT - 1),
        undefined,
        undefined,
        seat.kind === 'space',
      );
      const sitter: Sitter = { avatar, seat, phase: rng.range(0, 100), beside: besideOf(seat), mood: -1 };
      sit(avatar.rig, seat);
      if (by === 'comer') {
        this.comers.push({
          ...sitter,
          body: new CrowdBody(physics, { radius: NPC_RADIUS, height: Math.max(avatar.height, 2 * NPC_RADIUS) }, 'child: planetarium'),
          way: wayOut(seat),
          doing: 'sat',
          until: 0,
          next: 0,
          facing: seat.yaw,
          stride: 0,
          gait: 0,
        });
      } else {
        this.sitters.push(sitter);
        // Under her, on the seat, where nobody sees them.
        for (const [part, source] of this.kids.crowd.partSources.entries()) if (source.name === 'hem') avatar.member.shown[part] = 0;
        solidAt(physics, seat, avatar.height, 'child: planetarium', seat.kind === 'space' ? NPC_RADIUS : 0.3);
      }
    }
    for (const { seat, by } of PLANETARIUM_TAKEN) if (by === 'pet') this.seatPet(physics, seat);
    this.settle();
  }

  /** She has come in: everybody sat, and nobody off anywhere for a little while. */
  settle(): void {
    for (const [i, comer] of this.comers.entries()) {
      // One is out already, and comes in while she finds a seat.
      const out = i === 0;
      comer.doing = out ? 'out' : 'sat';
      comer.until = this.time + SOONEST + i * 11;
      this.hold(comer);
    }
    this.update(0, null);
  }

  /** `her`: where she is, room-local, or `null`. */
  update(dt: number, her: Her | null): void {
    this.time += dt;
    for (const sitter of this.sitters) this.watch(sitter);
    for (const comer of this.comers) this.come(comer, dt, her);
    this.kids.crowd.flush();
    for (const { crowd, member, head, phase } of this.pets) {
      const t = this.time + phase;
      head.rotation.x = -0.34 + Math.sin(t * 0.8) * 0.06;
      head.rotation.z = Math.sin(t * 0.55) * 0.16;
      crowd.commit(member);
      crowd.flush();
    }
  }

  /** The meshes it is drawn with, for the checks. */
  get meshes(): readonly InstancedMesh[] {
    return [this.kids.crowd, ...this.pets.map(({ crowd }) => crowd)].flatMap((crowd) => crowd.group.children as InstancedMesh[]);
  }

  /** Where the ones who come and go are, room-local, for the checks. */
  get walking(): readonly { readonly doing: string; readonly x: number; readonly z: number }[] {
    return this.comers.map(({ doing, avatar }) => ({ doing, x: avatar.rig.root.position.x, z: avatar.rig.root.position.z }));
  }

  dispose(): void {
    this.kids.dispose();
    for (const { crowd } of this.pets) crowd.dispose();
    for (const { body } of this.comers) body.dispose();
  }

  private seatPet(physics: Physics, seat: PlanetariumSeat): void {
    const kind = (['kitten', 'bunny', 'mouse'] as const)[this.pets.length % 3] ?? 'kitten';
    const pet = createPet(kind);
    pet.head.name = 'planetarium.pet.head';
    const crowd = new InstancedCrowd(pet.root, 1, { materialsFor: (source) => (Array.isArray(source.material) ? source.material : [source.material]), farToleranceFor: () => FAR.head });
    const member = crowd.spawn();
    member.root.position.set(seat.x, KID_HIP_HEIGHT, seat.z);
    member.root.rotation.y = seat.yaw;
    this.root.add(crowd.group);
    this.pets.push({ crowd, member, head: member.root.getObjectByName('planetarium.pet.head') ?? member.root, phase: this.pets.length * 13.7 });
    solidAt(physics, seat, KID_HIP_HEIGHT + pet.height, 'pet: planetarium');
  }

  /** One sitting child, this frame: up at the dome, pointing something out, or telling her neighbour. */
  private watch(sitter: Sitter): void {
    const { avatar, phase, beside } = sitter;
    const { rig } = avatar;
    const t = this.time + phase;
    const mood = Math.floor(t / MOOD_SECONDS);
    const into = (t % MOOD_SECONDS) / MOOD_SECONDS;
    // One turn in five she points, and one in three, with somebody there, she chats.
    const roll = Math.abs(Math.sin(mood * 78.233 + phase)) * 43758.5453 % 1;
    const chatting = beside !== 0 && roll > 0.66;
    const pointing = roll < 0.2;
    if (mood !== sitter.mood) {
      sitter.mood = mood;
      avatar.setExpression(chatting || pointing || roll > 0.4 ? 'happy' : 'neutral');
    }
    applyFireworksPose(rig, t, pointing ? 'pointing' : 'gazing');
    if (avatar.wheelchair) sitLegsInWheelchair(rig);
    const eased = Math.min(1, Math.min(into, 1 - into) * MOOD_SECONDS * 1.6);
    if (chatting) {
      rig.head.rotation.x += 0.24 * eased + Math.sin(t * 5.2) * 0.05 * eased;
      rig.head.rotation.y = beside * 0.95 * eased;
      rig.rightArm.rotation.x -= (0.35 + 0.3 * Math.sin(t * 3.1)) * eased;
    } else rig.head.rotation.y = Math.sin(t * 0.37) * 0.3;
    this.kids.crowd.commit(avatar.member);
  }

  // ------------------------------------------------------ coming and going

  private hold(comer: Comer): void {
    const { body, avatar, seat, doing } = comer;
    const at = doing === 'out' ? PLANETARIUM_LOBBY : seat;
    body.hold(PLANETARIUM_ORIGIN_X + at.x, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z + at.z);
    // Sat, she is as solid as the rest; out of the door she is not there.
    body.setEnabled(doing !== 'out');
    sit(avatar.rig, seat);
    comer.facing = seat.yaw;
    comer.gait = 0;
  }

  private come(comer: Comer, dt: number, her: Her | null): void {
    const { body, avatar, way, seat } = comer;
    if (comer.doing === 'sat' || comer.doing === 'out') {
      const sat = comer.doing === 'sat';
      if (sat) this.watch(comer);
      else {
        // Nothing of her drawn: outside the door.
        avatar.rig.root.scale.setScalar(0);
        this.kids.crowd.commit(avatar.member);
        avatar.rig.root.scale.setScalar(1);
      }
      const start = sat ? { x: seat.standX, z: seat.standZ } : PLANETARIUM_LOBBY;
      // Not while she is stood where the child would be.
      if (this.time < comer.until || (her && Math.hypot(her.x - start.x, her.z - start.z) < (sat ? MANNERS : DOOR_CLEAR))) return;
      comer.doing = sat ? 'going' : 'coming';
      comer.next = sat ? 1 : way.length - 2;
      comer.facing = sat ? seat.yaw : Math.PI;
      body.setEnabled(true);
      body.putDown(PLANETARIUM_ORIGIN_X + start.x, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z + start.z, 0.4);
      avatar.setExpression('happy');
    }
    const going = comer.doing === 'going';
    const x = body.feet.x - PLANETARIUM_ORIGIN_X;
    const z = body.feet.z - PLANETARIUM_ORIGIN_Z;
    let goal = way[comer.next];
    if (goal && Math.hypot(goal.x - x, goal.z - z) < 0.25) {
      comer.next += going ? 1 : -1;
      goal = way[comer.next];
    }
    if (!goal) {
      comer.doing = going ? 'out' : 'sat';
      comer.mood = -1;
      const [least, most] = going ? OUT : SAT;
      comer.until = this.time + this.rng.range(least, most);
      this.hold(comer);
      this.kids.crowd.commit(avatar.member);
      return;
    }
    const long = Math.max(1e-6, Math.hypot(goal.x - x, goal.z - z));
    const ahead = { x: (goal.x - x) / long, z: (goal.z - z) / long };
    // After her: she never has to walk round one of these.
    const waits = her !== null && Math.hypot(her.x - x, her.z - z) < MANNERS && (her.x - x) * ahead.x + (her.z - z) * ahead.z > -0.2;
    const aside = waits && her ? stepAside(x, z, her) : null;
    const speed = dt <= 0 ? 0 : aside ? ASIDE_SPEED : waits ? 0 : Math.min(WALK_SPEED, long / dt);
    const heading = aside ?? ahead;
    if (dt > 0) body.walk(heading.x * speed, heading.z * speed, dt);
    const towards = waits && her ? Math.atan2(her.x - x, her.z - z) : Math.atan2(ahead.x, ahead.z);
    comer.facing += angleDelta(comer.facing, towards) * Math.min(1, dt * 9);
    comer.gait += ((speed > 0 ? 1 : 0) - comer.gait) * Math.min(1, dt * 8);
    comer.stride += dt * speed * 5.4;
    const { rig } = avatar;
    rig.root.position.set(body.feet.x - PLANETARIUM_ORIGIN_X, body.feet.y - PLANETARIUM_FLOOR_Y, body.feet.z - PLANETARIUM_ORIGIN_Z);
    rig.root.rotation.set(0, comer.facing, 0);
    stroll(rig, comer.stride, comer.gait);
    this.kids.crowd.commit(avatar.member);
  }
}

/**
 * Which way to step for her when she is on her way to her place: back from
 * her, and in front of her to the side it is on already too. Waiting
 * where it stood, in the doorway or a row, it was in her way for good.
 */
function stepAside(x: number, z: number, her: Her): { readonly x: number; readonly z: number } | null {
  if (her.heading === null) return null;
  const [fx, fz] = [Math.sin(her.heading), Math.cos(her.heading)];
  const away = Math.max(1e-6, Math.hypot(x - her.x, z - her.z));
  const [dx, dz] = [(x - her.x) / away, (z - her.z) / away];
  // Beside or behind her: only back from her.
  if (dx * fx + dz * fz < 0) return { x: dx, z: dz };
  const side = dx * fz - dz * fx < 0 ? -1 : 1;
  const [sx, sz] = [side * fz * 0.8 + dx * 0.6, -side * fx * 0.8 + dz * 0.6];
  const long = Math.max(1e-6, Math.hypot(sx, sz));
  return { x: sx / long, z: sz / long };
}

function sit(rig: KidRig, seat: PlanetariumSeat): void {
  rig.root.position.set(seat.x, 0, seat.z);
  rig.root.rotation.set(0, seat.yaw, 0);
}

/** The park children's walk (`NpcCharacter.animate`), without its hops and waves. */
function stroll(rig: KidRig, phase: number, gait: number): void {
  const swing = Math.sin(phase);
  rig.body.position.y = Math.abs(swing) * 0.05 * gait;
  rig.body.rotation.set(-0.1 * gait, 0, swing * 0.045 * gait);
  rig.head.rotation.set(0, 0, -swing * 0.07 * gait);
  rig.leftArm.rotation.set(swing * 0.95 * gait, 0, 0.12 + gait * 0.08);
  rig.rightArm.rotation.set(-swing * 0.95 * gait, 0, -0.12 - gait * 0.08);
  rig.leftLeg.rotation.x = -swing * 0.85 * gait;
  rig.rightLeg.rotation.x = swing * 0.85 * gait;
}

/** Which way the head turns to a child in the next seat of the row: 1 to her left, -1 to her right, 0 for nobody. */
function besideOf(seat: PlanetariumSeat): number {
  let best = 0;
  let near = 1.7;
  for (const { seat: there, by } of PLANETARIUM_TAKEN) {
    const [dx, dz] = [there.x - seat.x, there.z - seat.z];
    const away = Math.hypot(dx, dz);
    if (there === seat || by === 'comer' || away >= near) continue;
    near = away;
    // `facing` turns anticlockwise seen from above, +Z towards +X.
    best = Math.sign(dx * Math.cos(seat.yaw) - dz * Math.sin(seat.yaw));
  }
  return best;
}

/** Down the row to the aisle opposite the door, and out. */
function wayOut(seat: PlanetariumSeat): { readonly x: number; readonly z: number }[] {
  const radius = Math.hypot(seat.standX, seat.standZ);
  const from = Math.atan2(seat.standX, seat.standZ);
  const steps = Math.max(1, Math.ceil(Math.abs(from) / 0.26));
  const round = Array.from({ length: steps + 1 }, (_, i) => {
    const at = from * (1 - i / steps);
    return { x: Math.sin(at) * radius, z: Math.cos(at) * radius };
  });
  return [...round, PLANETARIUM_LOBBY];
}

function solidAt(physics: Physics, seat: PlanetariumSeat, height: number, what: string, radius = 0.3): void {
  physics.addCharacterCollider(
    physics.R.ColliderDesc.capsule(height / 2 - radius, radius).setTranslation(PLANETARIUM_ORIGIN_X + seat.x, PLANETARIUM_FLOOR_Y + height / 2, PLANETARIUM_ORIGIN_Z + seat.z),
    what,
  );
}
