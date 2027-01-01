import { Vector3, type Object3D } from 'three';
import { ACTION_PRIORITY, type InteractZone, type ZoneAction } from './interact';
import { catalogueThing, type IconThing } from '../ui/thingIcon';
import { gameStore, walksInParade, type CharacterStore } from '../state';

/**
 * **"RiPika return!", on the action button** (Jim, 25 Dec 2026:
 * *"when looking at a pet from a few metres away, there should be the option
 * to put them in the backpack … it should be a low priority one"*).
 *
 * This decides only which companion she is looking at. That it gives way to
 * everything else, and waits for her to have finished pressing things, is
 * `Selection`'s rule for every low priority action; how the companion goes
 * away is `Parade.putInBackpack`, the same as a tap on it.
 *
 * **One, held steadily.** She picks one by keeping it within
 * {@link PICK_ANGLE} for {@link PICK_SECONDS}, so a turn past several offers
 * none of them; and it is hers until she has clearly looked away or left it —
 * the wider {@link KEEP_ANGLE} and {@link KEEP_REACH} — however the others
 * mill about in front of it.
 */

/** How near it must be to be picked, and how far away it may get before it is let go, metres. */
export const PICK_REACH = 4;
const KEEP_REACH = 5;
/** How squarely she must face it to pick it, and how far off that she may turn before letting go, radians. */
export const PICK_ANGLE = 0.6;
const KEEP_ANGLE = 1.15;
/** Of two she faces about equally, the nearer: a metre counts as this many radians off. */
const NEARER = 0.1;
/** How long she must have been looking at it, seconds. */
const PICK_SECONDS = 0.25;
/** The most it may be above or below her, metres: on the floor she is on. */
const SAME_FLOOR = 1.8;

/** One of her companions, as `ParadeMember` is. */
export interface HandyPet {
  readonly uid: string;
  readonly itemId: string;
  readonly displayName: string;
  readonly height: number;
  readonly root: Object3D;
}

export interface PetPromptDeps {
  readonly player: { readonly position: Readonly<Vector3>; readonly group: Object3D; readonly riding: boolean; readonly isFlying: boolean };
  /** Her companions that could be put away right now: `Parade`. */
  readonly parade: { eachHandy(visit: (pet: HandyPet) => void): void; putInBackpack(uid: string): void };
}

/** A companion as {@link PetPrompt.pointedAt} says it: kept, and moved along with it. */
type PointedZone = { -readonly [K in keyof InteractZone]: InteractZone[K] };

export class PetPrompt {
  private readonly deps: PetPromptDeps;
  private looking: string | null = null;
  private lookedFor = 0;
  /** The chip's one action, kept while it is the same companion's. */
  private action: { readonly uid: string; readonly list: readonly ZoneAction[] } | null = null;

  // This frame's sweep of the line — see {@link consider}.
  private readonly forward = new Vector3();
  private readonly up = new Vector3();
  private readonly to = new Vector3();
  private kept: HandyPet | null = null;
  private best: HandyPet | null = null;
  private bestScore = Infinity;

  constructor(deps: PetPromptDeps) {
    this.deps = deps;
  }

  /** The companion she is looking at, as a thing to use, or nothing. Once a frame. */
  zones(dt: number): readonly InteractZone[] {
    const { player, parade } = this.deps;
    this.kept = null;
    this.best = null;
    this.bestScore = Infinity;
    if (!player.riding && !player.isFlying) {
      this.forward.set(0, 0, 1).applyQuaternion(player.group.quaternion); // flat-ok: her model's own forward (+Z), turned by her pose
      this.up.set(0, 1, 0).applyQuaternion(player.group.quaternion); // flat-ok: her model's own up, turned by her pose
      parade.eachHandy(this.consider);
    }

    const pet = (this.kept ?? this.best) as HandyPet | null;
    if (!pet) {
      this.looking = null;
      this.lookedFor = 0;
      return [];
    }
    if (pet.uid !== this.looking) {
      this.looking = pet.uid;
      this.lookedFor = 0;
    }
    this.lookedFor += dt;
    if (this.lookedFor < PICK_SECONDS) return [];
    return [this.zoneFor(pet)];
  }

  private readonly consider = (pet: HandyPet): void => {
    this.to.copy(pet.root.position).sub(this.deps.player.position);
    const rise = this.to.dot(this.up);
    if (Math.abs(rise) > SAME_FLOOR) return;
    this.to.addScaledVector(this.up, -rise);
    const away = this.to.length();
    const angle = away > 1e-3 ? this.to.angleTo(this.forward) : 0;
    const mine = pet.uid === this.looking;
    // Held only once picked: until then she must keep looking squarely at it.
    const held = mine && this.lookedFor >= PICK_SECONDS;
    if (away > (held ? KEEP_REACH : PICK_REACH) || angle > (held ? KEEP_ANGLE : PICK_ANGLE)) return;
    if (mine) this.kept = pet;
    else if (angle + away * NEARER < this.bestScore) {
      this.best = pet;
      this.bestScore = angle + away * NEARER;
    }
  };

  /**
   * Every companion that could be put away, for a mouse to point at: a click on
   * one does what a tap on it does. The same list and the same zones each time.
   */
  pointedAt(): readonly InteractZone[] {
    this.inView.length = 0;
    const { player, parade } = this.deps;
    if (!player.riding && !player.isFlying) parade.eachHandy(this.point);
    return this.inView;
  }

  private readonly inView: PointedZone[] = [];
  private readonly pointed = new Map<string, PointedZone>();
  private readonly point = (pet: HandyPet): void => {
    let zone = this.pointed.get(pet.uid);
    if (!zone || zone.highlight?.object !== pet.root) {
      const { root } = pet;
      // Picked by a ball round it: a box would be measured again at every step it takes.
      zone = { ...this.zoneFor(pet), pickRadius: Math.max(0.35, pet.height * 0.6), pickParts: [], highlight: { object: root } };
      this.pointed.set(pet.uid, zone);
    }
    const { player } = this.deps;
    zone.x = pet.root.position.x;
    zone.y = pet.root.position.y;
    zone.z = pet.root.position.z;
    zone.standX = player.position.x;
    zone.standZ = player.position.z;
    this.inView.push(zone);
  };

  private putAway(pet: HandyPet): readonly ZoneAction[] {
    return [
      {
        id: 'pet-in-backpack',
        label: `${pet.displayName} return!`,
        glyph: 'paw',
        thing: catalogueThing(pet.itemId),
        priority: ACTION_PRIORITY.low,
        run: () => this.deps.parade.putInBackpack(pet.uid),
      },
    ];
  }

  private zoneFor(pet: HandyPet): InteractZone {
    const { position } = this.deps.player;
    if (this.action?.uid !== pet.uid) this.action = { uid: pet.uid, list: this.putAway(pet) };
    const actions = this.action.list;
    return {
      id: `pet:${pet.uid}`,
      label: pet.displayName,
      x: pet.root.position.x,
      y: pet.root.position.y,
      z: pet.root.position.z,
      pickRadius: Math.max(0.6, pet.height),
      // In reach from wherever she can see it: nobody walks to it first.
      standX: position.x,
      standZ: position.z,
      highlight: { object: pet.root },
      actions: () => actions,
    };
  }
}

/**
 * The pictures of every companion she owns — whole for the chip, its head for
 * `ui/PetMenu.ts` — made behind a cover, as `chipThings` are, never mid-walk.
 * Player one's, where no store is given; a child after her asks for her own
 * (`game/session/sessionPets.ts`).
 */
export function companionThings(store: CharacterStore = gameStore): IconThing[] {
  const things: IconThing[] = [];
  for (const item of store.get().inventory) {
    const thing = walksInParade(item.kind) ? catalogueThing(item.id) : null;
    if (thing) things.push(thing);
    if (thing?.kind === 'item') things.push({ kind: 'petHead', item: thing.item });
  }
  return things;
}
