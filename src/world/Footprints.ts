import { type BufferGeometry, CircleGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, type MeshToonMaterial, Vector3 } from 'three';
import { PALETTE } from '../core/palette';
import type { Parade } from '../entities/parade/Parade';
import { feetOnGround, grassAt } from './bareLawn';
import { CULLS_ITSELF } from './cullSquares';
import { lyingSnow } from './lyingSnow';
import { terrainNormal } from './terrain';
import { groundMaterial } from '../art/style/materials';

/**
 * **Footprints in the snow**, behind her and behind her pets (Jim,
 * 25 Dec 2026: *"should leave footprints up to a certain max number"*).
 *
 * One instanced mesh of {@link MAX_PRINTS}, allocated once and written round
 * and round: when it is full, the oldest print goes as a new one arrives. A
 * print is made for every step's worth of ground somebody covers, left foot
 * then right, and only on bare lawn: never on the paving, nor in the air, nor on
 * anything stood on above the ground. They go with the snow as it melts. It lies in the plane of the ground there.
 */

const MAX_PRINTS = 400;
/** Further than this in one frame is a teleport, not a step, metres. */
const TOO_FAR = 3;
/** Clear of the lawn, metres; the material's offset does the rest at a distance. */
const LIFT = 0.012;
/** There has to be this much snow lying for a foot to leave a print in it. As it melts they go one by one, the last with this little. */
const ENOUGH = 0.9;
const GONE = 0.45;

/** A pair of feet: how far apart its prints are, how far each is to its side, and how big. Metres. */
export interface Feet {
  readonly step: number;
  readonly stance: number;
  readonly length: number;
  readonly width: number;
  /** Both sides at once, all along: a pair of wheels. */
  readonly both?: boolean;
}

/** What is trodden on. */
export interface PrintGround {
  /** How much there is of it to leave a print in, 0 to 1 ({@link ENOUGH}, {@link GONE}). */
  lying(): number;
  /** Whether whoever is stood at `who` leaves one at a place by them. */
  takes(who: Readonly<Vector3>, x: number, z: number): boolean;
  normal(x: number, z: number, target: Vector3): void;
}
const LAWN: PrintGround = { lying: () => lyingSnow.value, takes: (who, x, z) => feetOnGround(who) && grassAt(x, z), normal: terrainNormal };
export const HERS: Feet = { step: 0.62, stance: 0.17, length: 0.36, width: 0.22 };
export const A_PETS: Feet = { step: 0.4, stance: 0.11, length: 0.17, width: 0.15 };

/** Where somebody's last print was, and which foot made it. */
interface Trail {
  x: number;
  z: number;
  side: 1 | -1;
}

const _up = /* @__PURE__ */ new Vector3();
const _ahead = /* @__PURE__ */ new Vector3();
const _right = /* @__PURE__ */ new Vector3();
const _matrix = /* @__PURE__ */ new Matrix4();

const NO_PARADES: readonly Parade[] = [];

export class Footprints {
  readonly group = new Group();
  private readonly mesh: InstancedMesh<BufferGeometry, MeshToonMaterial>;
  /** Her line, once there is one (`World.attachParade`). */
  parade: Parade | null = null;

  private readonly trails = new WeakMap<Readonly<Vector3>, Trail>();
  private next = 0;
  /** How many there are, of which the thinning snow still shows some. */
  private made = 0;

  private readonly ground: PrintGround;

  /** `shape`: a print a metre long and wide, lying in x/z with its toes to +z; a plain foot, if not said. */
  constructor(ground: PrintGround = LAWN, colour: number = PALETTE.snowPrint, shape?: BufferGeometry) {
    this.ground = ground;
    // Lying in its own x/z plane, a metre long and wide, facing +y.
    const print = shape ?? new CircleGeometry(0.5, 12).rotateX(-Math.PI / 2); // flat-ok: the print's own frame, laid along the ground's normal by `press`
    const material = groundMaterial(colour, { polygonOffset: -2 });
    this.mesh = new InstancedMesh(print, material, MAX_PRINTS);
    this.group.name = 'footprints';
    this.group.add(this.mesh);
    this.mesh.name = 'footprint';
    this.group.userData[CULLS_ITSELF] = 'footprints: rewritten as she walks';
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.receiveShadow = true;
    // They are wherever she has been; a box round them would have to be remade with every step.
    this.mesh.frustumCulled = false;
  }

  update(player: Readonly<Vector3>, players: readonly { readonly position: Readonly<Vector3> }[] | null = null, otherParades: readonly Parade[] = NO_PARADES): void {
    if (!this.settle()) return;
    this.follow(player, HERS);
    // Every other child on foot leaves her own.
    if (players) for (let i = 1; i < players.length; i += 1) this.follow(players[i]!.position, HERS);
    if (this.parade) for (const pet of this.parade.standing()) this.follow(pet, A_PETS);
    // The lines of the children after her (`World.attachVisitorParade`): their pets leave prints too.
    for (let i = 0; i < otherParades.length; i += 1) for (const pet of otherParades[i]!.standing()) this.follow(pet, A_PETS);
  }

  /** Every frame, before anybody is followed: whether there is enough lying for a new print. */
  settle(): boolean {
    const lying = this.ground.lying();
    if (lying <= GONE) this.made = this.next = 0;
    this.mesh.count = Math.ceil(this.made * Math.min(1, (lying - GONE) / (ENOUGH - GONE)));
    // The mesh's own, never the group's: see `Snowfall.update`.
    this.mesh.visible = this.mesh.count > 0;
    return lying >= ENOUGH;
  }

  /** Somebody walks: `who` is known by that object from frame to frame. */
  follow(who: Readonly<Vector3>, feet: Feet): void {
    const trail = this.trails.get(who);
    if (!trail) {
      this.trails.set(who, { x: who.x, z: who.z, side: 1 });
      return;
    }
    const dx = who.x - trail.x;
    const dz = who.z - trail.z;
    const walked = Math.hypot(dx, dz);
    if (walked < feet.step) return;
    trail.x = who.x;
    trail.z = who.z;
    if (walked > TOO_FAR) return;
    trail.side = trail.side === 1 ? -1 : 1;
    this.press(who, dx / walked, dz / walked, trail.side, feet);
    if (feet.both) this.press(who, dx / walked, dz / walked, -trail.side, feet);
  }

  private press(who: Readonly<Vector3>, aheadX: number, aheadZ: number, side: number, feet: Feet): void {
    const x = who.x - aheadZ * feet.stance * side;
    const z = who.z + aheadX * feet.stance * side;
    if (!this.ground.takes(who, x, z)) return;

    this.ground.normal(x, z, _up);
    // Which way she is going, along the slope of the ground.
    _ahead.set(aheadX, 0, aheadZ);
    _ahead.addScaledVector(_up, -_ahead.dot(_up)).normalize();
    _right.crossVectors(_up, _ahead);
    // The plane she is stood on, carried across to the foot.
    const y = who.y - (_up.x * (x - who.x) + _up.z * (z - who.z)) / _up.y;
    _matrix.makeBasis(_right.multiplyScalar(feet.width), _up, _ahead.multiplyScalar(feet.length));
    _matrix.setPosition(x + _up.x * LIFT, y + _up.y * LIFT, z + _up.z * LIFT);

    this.mesh.setMatrixAt(this.next, _matrix);
    this.mesh.instanceMatrix.addUpdateRange(this.next * 16, 16);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.next = (this.next + 1) % MAX_PRINTS;
    if (this.made < MAX_PRINTS) this.made += 1;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
