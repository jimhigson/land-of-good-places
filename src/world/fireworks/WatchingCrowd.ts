import { Quaternion, Vector3 } from 'three';
import { Rng } from '../../core/mathUtils';
import { CROWD_BACKPACK_KINDS } from '../../art/models/backpacks';
import { CROWD_HAIR_STYLES } from '../../art/models/hair';
import { KID_HEAD_HEIGHT, KID_SKIN_TONES } from '../../art/models/kid';
import { BAG_COLOURS, OUTFIT_COLOURS, SHOE_COLOURS, crowdClothes, crowdHair } from '../../art/models/kidLooks';
import { CROWD_SHOE_KINDS } from '../../art/models/shoes';
import { sitLegsInWheelchair } from '../../art/models/wheelchair';
import { EYE_VARIANT_COUNT, KidCrowd, type KidAvatar } from '../../entities/npc/kidCrowd';
import { applyFireworksPose, type FireworksPosture } from '../../entities/ridePose';
import { crowdRoom, holdUmbrella, PAST_HAIR } from '../../entities/umbrellaPose';
import { faceOnGround } from '../up';
import type { RainAudience } from '../weather/show';
import type { PicnicArea, PicnicPlace } from './PicnicArea';
import type { Shot } from './programme';

/**
 * **All the children watching the fireworks together** — one crowd of the
 * park's own people builder (`KidCrowd`), so their hats, wheelchairs and looks
 * are the park's, on every bench but hers and standing all round.
 *
 * Built the first time she watches, and drawn only while a show is on.
 */

/** Of the standing children, how many of the first places have a wheelchair in them. */
const WHEELCHAIRS = 3;
/** A jump: how high, metres, and how many a second. */
const JUMP = 0.34;
const JUMPS_A_SECOND = 1.7;

/** From the middle of a cloth, metres: whoever is nearer than this is out of the rain, and no two middles are nearer than the second. */
const SHELTERS = 1.25;
const CLOTHS_APART = 1.7;
/** Room for the stick beside whoever sits or stands on that side, metres. */
const STICK_CLEAR = 0.5;
/** They are held at any height within this, metres, so that where two overlap one is over the other. */
const HEIGHTS = 0.5;

interface Watcher {
  readonly avatar: KidAvatar;
  readonly place: PicnicPlace;
  readonly standing: boolean;
  /** Her own beat, so no two clap together. */
  readonly phase: number;
  /** 0..1, hers for the whole show: who jumps, and who does what. */
  readonly keen: number;
  /** How she stands on the ground there: a posture writes the root's angles, so it is put back after each. */
  readonly turn: Quaternion;
  mood: FireworksPosture | null;
  /** Her own size; and not there just now ({@link WatchingCrowd.makeRoom}). */
  readonly size: number;
  away: boolean;
  /** How far up her umbrella is, if she has one. */
  umbrella: number;
}

const HEAD = /* @__PURE__ */ new Vector3();

export class WatchingCrowd {
  private readonly kids: KidCrowd;
  private readonly watchers: Watcher[] = [];
  /** Who holds an umbrella when it rains (`weather/show.ts`). */
  readonly umbrellas: RainAudience['holders'];

  /** `taken`: the seats the players have, which no child of the crowd sits in: hers, and a second child's beside her. */
  constructor(area: PicnicArea, taken: readonly PicnicPlace[] = [area.herSeat]) {
    const seats = area.seats.filter((seat) => !taken.includes(seat));
    const places = [...seats, ...area.standing];
    this.kids = new KidCrowd(places.length, { wheelchairs: true });
    this.kids.crowd.group.name = 'fireworks:children';
    const rng = new Rng(0x10434);
    places.forEach((place, index) => {
      const standing = index >= seats.length;
      const wheelchair = standing && index - seats.length < WHEELCHAIRS;
      const avatar = this.kids.spawn(
        {
          skin: rng.pick(KID_SKIN_TONES).colour,
          hair: crowdHair(index, rng.unit()),
          outfit: rng.pick(OUTFIT_COLOURS),
          shoe: rng.pick(SHOE_COLOURS),
          bag: rng.pick(BAG_COLOURS),
          clothes: crowdClothes(index),
        },
        rng.pick(CROWD_HAIR_STYLES),
        // On a bench a child is the bench's own size (`greatHallBanquet.ts`); on her feet she may be her own.
        standing && !wheelchair ? rng.range(0.86, 1.04) : 1,
        rng.int(0, EYE_VARIANT_COUNT - 1),
        rng.pick(CROWD_BACKPACK_KINDS),
        rng.pick(CROWD_SHOE_KINDS),
        wheelchair,
      );
      const { root } = avatar.rig;
      root.position.set(place.x, place.y, place.z);
      // Nobody stands quite square to the show.
      faceOnGround(root, place.facing + (standing ? rng.range(-0.22, 0.22) : 0));
      avatar.setExpression('happy');
      this.watchers.push({ avatar, place, standing, phase: rng.range(0, 40), keen: rng.unit(), turn: root.quaternion.clone(), mood: null, size: root.scale.y, away: false, umbrella: 0 });
    });
    this.umbrellas = this.sharedBy(area.herSeat);
  }

  /**
   * **One umbrella between those it covers**, as friends share one: hers
   * first, then whoever is still in the rain and has her left side free. Each
   * is over open grass or her own bench, never a stick through a neighbour.
   */
  private sharedBy(her: PicnicPlace): RainAudience['holders'] {
    const everybody = [her, ...this.watchers.map(({ place }) => place)];
    const over: PicnicPlace[] = [her];
    const from = (a: PicnicPlace, b: { readonly x: number; readonly z: number }): number => Math.hypot(a.x - b.x, a.z - b.z); // flat-ok: neighbours on one lawn
    const sheltered = (place: PicnicPlace): boolean => over.some((one) => from(one, place) < SHELTERS);
    const chosen: Watcher[] = [];
    for (const apart of [CLOTHS_APART, SHELTERS]) {
      for (const watcher of this.watchers) {
        const { place } = watcher;
        const hand = { x: place.x - Math.cos(place.facing) * PAST_HAIR.hand, z: place.z + Math.sin(place.facing) * PAST_HAIR.hand };
        if (sheltered(place) || over.some((one) => from(one, place) < apart) || everybody.some((one) => from(one, hand) < STICK_CLEAR)) continue;
        over.push(place);
        chosen.push(watcher);
      }
    }
    return chosen.map((watcher) => {
      const { rig, height } = watcher.avatar;
      const room = crowdRoom(height / rig.root.scale.y + watcher.keen * HEIGHTS);
      return {
        leftArm: rig.leftArm,
        room,
        get up() {
          return watcher.umbrella;
        },
        set up(up: number) {
          watcher.umbrella = up;
        },
      };
    });
  }

  get group(): KidCrowd['crowd']['group'] {
    return this.kids.crowd.group;
  }

  /** Whoever `blocks` says is in the way, by where her head is, is not there until told otherwise: for a picture cut to, close among them. */
  makeRoom(blocks: ((head: Vector3) => boolean) | null): void {
    for (const watcher of this.watchers) {
      const { rig } = watcher.avatar;
      watcher.away = blocks?.(HEAD.set(0, KID_HEAD_HEIGHT, 0).multiplyScalar(watcher.size).applyQuaternion(watcher.turn).add(rig.root.position)) ?? false;
      rig.root.scale.setScalar(watcher.away ? 1e-4 : watcher.size);
    }
  }

  get count(): number {
    return this.watchers.length;
  }

  /** One frame of watching: `intoShot` is seconds since the shot began, `elapsed` the show's own clock. */
  update(shot: Shot, elapsed: number): void {
    for (const watcher of this.watchers) {
      const { avatar, standing, phase, keen } = watcher;
      const { rig } = avatar;
      const mood = shot.moods[Math.floor(keen * 7919) % shot.moods.length]!;
      if (mood !== watcher.mood) {
        watcher.mood = mood;
        avatar.setExpression(mood === 'gasping' || mood === 'gazing' ? 'neutral' : 'happy');
      }
      applyFireworksPose(rig, elapsed + phase, mood);
      rig.root.quaternion.copy(watcher.turn);
      if (avatar.wheelchair) sitLegsInWheelchair(rig);
      else if (standing) {
        const jumps = keen < shot.jumping ? Math.abs(Math.sin((elapsed + phase) * Math.PI * JUMPS_A_SECOND)) : 0;
        rig.body.position.y = jumps * JUMP;
      }
      holdUmbrella(rig, watcher.umbrella);
      this.kids.crowd.commit(avatar.member);
    }
    this.kids.crowd.flush();
  }

  dispose(): void {
    this.kids.dispose();
  }
}
