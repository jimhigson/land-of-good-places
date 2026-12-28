import { CylinderGeometry, Group, Mesh, Vector3, type Box3, type BufferGeometry, type Material, type Object3D } from 'three';
import { SAUCE_COLOURS } from '../../art/models/chipStallStyles';
import { BOTTLE_HIGH, TOPPINGS, type Squeezes, type Topping } from '../../art/models/saucePlan';
import { dripLength, dripOf, DRIPS, sauceAt, SauceShape } from '../../art/models/sauceShape';
import { oneColour } from '../../art/style/joinedParts';
import { solid } from '../../art/style/materials';
import type { IconName } from '../../core/icons';
import { playShake, playSquirt } from '../../ui/chime';
import { highlightObject } from '../highlight';
import type { StallThing } from '../StallView';

/**
 * **Putting the sauce on, and the salt**: three bottles and a shaker beside her
 * open carton. Each press has one hop over it, be squeezed, and go back; what comes out is
 * `art/models/sauceShape.ts`'s. Every press counts at once, and never waits
 * for the one before to be seen: the more there are to come, the faster they go.
 */
export const SAUCE_NAMES = { ketchup: 'Ketchup', mayo: 'Mayo', spicy: 'Spicy Sauce', salt: 'Salt' } as const satisfies Record<Topping, string>;
export const SAUCE_ICONS = { ketchup: 'ketchup', mayo: 'mayo', spicy: 'spicySauce', salt: 'salt' } as const satisfies Record<Topping, IconName>;

/** Seconds: a bottle's way over or back, and a squeeze of it. */
const HOP = 0.26;
const SQUEEZE = 0.6;
/** How much faster for each still to come, and the fastest. */
const HURRY = 0.8;
const FASTEST = 14;
/** Up from under the counter, one after another. */
const RISE = 0.34;
const RISE_APART = 0.09;
const HOP_HIGH = 0.22;
/** Upside down, and its foot away over its own side; the end of its nozzle over the chips. */
const TIPPED = 2.55;
const NOZZLE_OVER = 0.07;
/** Salt, from higher, up and down as often as this. */
const SALT_OVER = 0.24;
const SHAKEN = 3;
const SALT_AT: Readonly<Vector3> = new Vector3(0, 0.33, 0); // flat-ok: the carton's own frame
/** A drip: how it runs, metres a second a second, and how the sauce drags at it. */
const HEAVY = 1.6;
const DRAG = 9;

/** Where each stands, and its box there, in the stall's frame. */
export interface BottlePlace {
  readonly sauce: Topping;
  readonly at: Readonly<Vector3>;
}
export interface Bottle extends StallThing {
  readonly sauce: Topping;
  readonly drawn: Mesh;
  /** It, as it stands at home, to be chosen by: never drawn. */
  readonly home: Mesh;
  /** 0 at home, 1 over the carton. */
  over: number;
}

export class SauceStep {
  /** Beside the carton, in the stall's own frame. */
  readonly group = new Group();
  bottles: readonly Bottle[] = [];
  /** What she has put on, in order. */
  private put: Topping[] = [];
  /** How many of them are on the chips. */
  private done = 0;
  /** How much of the next is out of its bottle, 0 to 1. */
  private coming = 0;
  private readonly runs: number[] = new Array<number>(DRIPS).fill(0);
  private readonly speeds: number[] = new Array<number>(DRIPS).fill(0);
  private risen = 0;
  private opened = false;
  private readonly sauce: Mesh;
  private readonly shape = new SauceShape();
  /** From the nozzle to the chips. */
  private readonly thread: Mesh;
  private threadOf: Topping | null = null;
  private readonly target = new Vector3();
  private readonly aside = new Vector3();
  /** The carton she has: its sauce goes on {@link drawn}. */
  private readonly root: Object3D;
  private readonly drawn: Object3D;
  private readonly paint: Material;

  constructor(carton: { readonly root: Object3D; readonly drawn: Object3D }, paint: Material) {
    this.root = carton.root;
    this.drawn = carton.drawn;
    this.paint = paint;
    this.group.name = 'chips-sauces';
    this.sauce = new Mesh(this.shape.geometry, paint);
    this.sauce.name = 'chips-sauce';
    this.sauce.receiveShadow = true;
    this.thread = new Mesh(new CylinderGeometry(0.011, 0.011, 1, 5, 1, true), paint);
    this.thread.name = 'chips-sauce-thread';
    this.thread.visible = false;
    this.group.add(this.thread);
  }

  /** The bottles, once their shapes are here. */
  stand(shapeOf: (sauce: Topping) => BufferGeometry, places: readonly BottlePlace[], thing: (place: BottlePlace, root: Group, box: Box3) => StallThing): void {
    if (this.bottles.length > 0) return;
    this.bottles = places.map((place) => {
      const shape = shapeOf(place.sauce);
      shape.computeBoundingBox();
      const drawn = solid(new Mesh(shape, this.paint));
      const root = new Group();
      root.name = `sauce:${place.sauce}`;
      root.position.copy(place.at);
      root.add(drawn);
      const home = new Mesh(shape, this.paint);
      home.visible = false;
      home.position.copy(place.at);
      this.group.add(root, home);
      return { ...thing(place, root, shape.boundingBox!), sauce: place.sauce, drawn, home, pickAt: highlightObject(home), over: 0 };
    });
    this.show();
  }

  /** The bottles come up, and the carton is bare. */
  begin(): void {
    this.opened = true;
    this.risen = 0;
    this.put = [];
    this.done = this.coming = 0;
    this.runs.fill(0);
    this.speeds.fill(0);
    this.drawn.add(this.sauce);
    this.shape.lay([]);
    for (const bottle of this.bottles) bottle.over = 0;
    this.show();
  }

  /** The bottles go; the sauce with them, until the next carton. */
  end(): void {
    this.opened = false;
    this.sauce.removeFromParent();
    this.show();
  }

  /** They are up. A press before that counts, and is seen then. */
  get ready(): boolean {
    return this.opened && this.bottles.length > 0 && this.risen >= RISE + RISE_APART * (TOPPINGS.length - 1);
  }

  get squeezes(): Squeezes {
    return this.put;
  }

  /** What is drawn of it, triangles. */
  get triangles(): number {
    return this.shape.triangles;
  }

  squeeze(sauce: Topping): void {
    if (this.opened) this.put.push(sauce);
  }

  /** All she asked for is on the chips now. */
  finish(): void {
    this.done = this.put.length;
    this.coming = 0;
    for (let i = 0; i < DRIPS; i += 1) this.runs[i] = dripLength(i);
    this.shape.lay(this.put);
    this.thread.visible = false;
  }

  /** `turned`: the way the bottles look, as the cartons do. */
  update(dt: number, turned: number): void {
    if (!this.opened || this.bottles.length === 0) return;
    this.risen += dt;
    const waiting = this.put.length - this.done;
    const speed = Math.min(FASTEST, 1 + Math.max(0, waiting - 1) * HURRY);
    let changed = this.run(dt);
    let left = dt * speed;
    while (left > 0 && this.ready && this.done < this.put.length) {
      const next = this.put[this.done]!;
      const bottle = this.bottles.find(({ sauce }) => sauce === next)!;
      if (bottle.over < 1) {
        const step = Math.min(left, (1 - bottle.over) * HOP);
        bottle.over = Math.min(1, bottle.over + step / HOP + 1e-6);
        left -= step;
        continue;
      }
      if (this.coming === 0) (next === 'salt' ? playShake : playSquirt)();
      const step = Math.min(left, (1 - this.coming) * SQUEEZE);
      this.coming += step / SQUEEZE + 1e-6;
      left -= step;
      changed = true;
      if (this.coming < 1) continue;
      this.coming = 0;
      if (next !== 'salt') this.fall(this.saucesTo(this.done));
      this.done += 1;
    }
    const now = this.put[this.done];
    for (const bottle of this.bottles) if (bottle.sauce !== now) bottle.over = Math.max(0, bottle.over - (dt * speed) / HOP);
    // Once a frame, however many came out in it.
    if (changed) this.shape.lay(this.put.slice(0, this.done + (this.coming > 0 ? 1 : 0)), { last: Math.min(1, this.coming || 1), runs: this.runs });
    this.pose(turned);
  }

  /** How many of the first `n` are sauce: a rope each. */
  private saucesTo(n: number): number {
    let many = 0;
    for (let i = 0; i < n; i += 1) if (this.put[i] !== 'salt') many += 1;
    return many;
  }

  /** A new one starts where the last one there did. */
  private fall(i: number): void {
    const place = dripOf(i);
    if (place < 0) return;
    this.runs[place] = 0.005;
    this.speeds[place] = 0;
  }

  /** The drips run down as thick sauce does: pulled, dragged at, and thinner the further they have come. */
  private run(dt: number): boolean {
    let moved = false;
    for (let i = 0; i < DRIPS; i += 1) {
      const long = dripLength(i);
      if (this.runs[i]! <= 0 || this.runs[i]! >= long) continue;
      const left = 1 - this.runs[i]! / long;
      this.speeds[i]! += (HEAVY * left - DRAG * this.speeds[i]!) * Math.min(dt, 0.05);
      this.runs[i] = Math.min(long, this.runs[i]! + Math.max(0.004, this.speeds[i]!) * dt);
      moved = true;
    }
    return moved;
  }

  private pose(turned: number): void {
    const squeezing = this.coming > 0 && this.done < this.put.length;
    const now = this.put[this.done];
    if (now === 'salt') this.target.copy(SALT_AT);
    else sauceAt(now ? this.saucesTo(this.done) : Math.max(0, this.saucesTo(this.done) - 1), squeezing ? Math.min(1, this.coming) : 0, this.target);
    this.drawn.updateMatrix();
    this.target.applyMatrix4(this.drawn.matrix).add(this.root.position);
    let from: Bottle | null = null;
    this.bottles.forEach((bottle, i) => {
      const { drawn, over, sauce } = bottle;
      const up = Math.min(1, Math.max(0, (this.risen - i * RISE_APART) / RISE));
      const t = over * over * (3 - 2 * over);
      const tip = -Math.sign(this.root.position.x - bottle.root.position.x || 1) * TIPPED * t;
      const high = BOTTLE_HIGH[sauce];
      // Its nozzle over the chips, wherever its foot has to go for that.
      this.aside.set(-Math.sin(tip) * high, Math.cos(tip) * high, 0);
      drawn.position.copy(this.target).sub(bottle.root.position).sub(this.aside);
      const mine = squeezing && sauce === now;
      drawn.position.y += sauce === 'salt' ? SALT_OVER + (mine ? Math.sin(this.coming * Math.PI * 2 * SHAKEN) * 0.05 : 0) : NOZZLE_OVER; // flat-ok: the stall's own frame
      drawn.position.multiplyScalar(t);
      // Up past its place and back, from under the counter.
      drawn.position.y += Math.sin(over * Math.PI) * HOP_HIGH + (Math.sin(up * Math.PI * 0.72) / Math.sin(Math.PI * 0.72) - 1) * high; // flat-ok: the stall's own frame
      drawn.rotation.set(0, turned * (1 - t), tip);
      const pressed = mine && sauce !== 'salt' ? Math.sin(Math.min(1, this.coming * 1.15) * Math.PI) : 0;
      drawn.scale.set(1 - 0.16 * pressed, 1, 1 - 0.16 * pressed);
      if (mine && sauce !== 'salt') from = bottle;
    });
    this.thread.visible = from !== null;
    if (!from) return;
    const { sauce } = from as Bottle;
    if (sauce !== 'salt' && this.threadOf !== sauce) {
      this.threadOf = sauce;
      this.thread.geometry.setAttribute('color', oneColour(this.thread.geometry.getAttribute('position').count, SAUCE_COLOURS[sauce]));
    }
    this.thread.position.copy(this.target);
    this.thread.position.y += NOZZLE_OVER / 2; // flat-ok: the stall's own frame
    this.thread.scale.y = NOZZLE_OVER + 0.02;
  }

  private show(): void {
    this.group.visible = this.opened;
  }
}
