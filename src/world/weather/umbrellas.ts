import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  TorusGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMaterial } from '../../art/style/materials';
import { clamp01, lerp, smoothstep } from '../../core/mathUtils';
import { UMBRELLA_ARM, UMBRELLA_GRIP } from '../../entities/umbrellaPose';
import { CULLS_ITSELF } from '../cullSquares';

/**
 * **An umbrella over everybody who is out in the rain.** One set of instanced
 * meshes for the whole park — the cloth and the stick — so a crowd of them is
 * two draws, and hers one more: the rainbow one.
 *
 * Each stands in its holder's left hand every frame, from her own arm as posed
 * (`entities/umbrellaPose.ts`), and leans in over her as one piece: cloth and
 * stick are drawn about one axis, from her hand to the middle of the cloth, by
 * one matrix. It is held, so it is not solid.
 */

/** Somebody who could hold one. */
export interface UmbrellaHolder {
  /** Her left arm, on her body: the umbrella leans and bobs with her. */
  readonly leftArm: Object3D;
  readonly room: UmbrellaRoom;
  /** 0 put away, 1 up. */
  readonly up: number;
}

/** Where it goes past her head and whatever is on it, metres on her body before any scale of her own. */
export interface UmbrellaRoom {
  /** How far out from her middle her hand holds it. */
  readonly hand: number;
  /** How far in the stick leans for each metre it goes up. */
  readonly lean: number;
  /** How high its tip is over her feet. */
  readonly tip: number;
}

const RIBS = 8;
const RINGS = 4;
/** The cloth: how far out it reaches, and how deep it is from its tip to its rim. */
const REACH = 1.38;
/** How curved the cloth is: the angle it turns through from tip to rim. */
const CURVE = 1.2;
const DEPTH = 0.5;
/** The stick, from her hand to the middle of the cloth, as drawn; each umbrella is sized to its holder from this. */
const LONG = 2.24;
/** How far past her middle the cloth has to reach, to cover all her head. */
const COVERS = 0.95;
/** Clear air between a hat and the cloth over it. */
const UNDER_CLOTH = 0.12;

/**
 * **Past the widest hair there is**, as her head rolls: her head is wider than
 * her arm is long, so she reaches out this far to hold it, and it leans back
 * in. High enough that her face shows from the park's camera.
 */
export const PAST_HAIR: UmbrellaRoom = { hand: 1.07, lean: 0.25, tip: 3.05 };
/** The tip of a child's umbrella over the top of her, hat and all, metres. */
const OVER_CROWD = 0.65;

/** How a child who may be of any height holds hers: `height` is her top, hat and all, on her body. */
export function crowdRoom(height: number): UmbrellaRoom {
  return { ...PAST_HAIR, tip: Math.max(PAST_HAIR.tip, height + OVER_CROWD) };
}

/** Clear air between the stick's middle and a hat. */
const PAST_HAT = 0.12;
/** How high her hand is, holding one. */
const HAND_UP = 0.9;

/** The room a hat leaves the umbrella: `points` visits it on her body, metres. */
export function roomPast(points: (visit: (point: Vector3) => void) => void): UmbrellaRoom {
  // Only what is at her side, where the stick passes.
  const beside = (visit: (out: number, up: number) => void): void =>
    points(({ x, y, z }) => {
      if (Math.abs(z) < 0.2 && x < 0 && y > HAND_UP + 0.1) visit(PAST_HAT - x, y - HAND_UP);
    });
  let { hand, lean, tip } = PAST_HAIR;
  beside((out) => (hand = Math.max(hand, out)));
  beside((out, up) => (lean = Math.min(lean, (hand - out) / up)));
  // The cloth falls away from its tip, and all the more on her far side for its lean.
  const over = overHer(hand, lean, tip);
  points(({ x, y, z }) => (tip = Math.max(tip, y + UNDER_CLOTH + lean * (x + over) + drop(Math.hypot(x + over, z)))));
  return { hand, lean, tip };
}

/** How far out from her middle the tip is. */
function overHer(room: number, lean: number, tip: number): number {
  return room - lean * (tip - HAND_UP);
}

/** How far under its tip the cloth is, `r` metres out from it. */
function drop(r: number): number {
  const turned = Math.asin(Math.min(1, (r / REACH) * Math.sin(CURVE)));
  return (DEPTH * (1 - Math.cos(turned))) / (1 - Math.cos(CURVE));
}

/** The crowd's colours, all light enough to look cheerful under a grey sky. */
const COLOURS = [0xf2607d, 0xf7a83b, 0xf6d447, 0x63c26b, 0x4fb4dd, 0x9b7be0, 0xf08cc0, 0x43bfae] as const;
const RAINBOW = [0xf25a5a, 0xf98f3c, 0xf9d648, 0x6fcf5f, 0x46c5c0, 0x4f9df0, 0x9a77e6, 0xf07cc2] as const;

const WHITE = new Color(1, 1, 1);
const colour = new Color();
const place = new Matrix4();
const open = new Matrix4();
const hand = new Vector3();
const across = new Vector3();
const along = new Vector3();
const forward = new Vector3();

export class Umbrellas {
  readonly group = new Group();
  private readonly cloth: InstancedMesh;
  private readonly sticks: InstancedMesh;
  private readonly hers: InstancedMesh;
  private readonly all: readonly InstancedMesh[];
  private readonly holderOf: Int32Array;

  private readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.group.name = 'umbrellas';
    this.group.userData[CULLS_ITSELF] = 'umbrellas: placed in hands wherever they are';
    // Every other panel lighter, whatever its colour.
    const cloth = clothGeometry((rib) => (rib % 2 === 0 ? WHITE : colour.setRGB(1.7, 1.7, 1.7)));
    const clothMaterial = toonMaterial(0xffffff, { vertexColors: true, side: DoubleSide });
    this.cloth = this.build('umbrella-cloth', cloth, clothMaterial, capacity);
    this.sticks = this.build('umbrella-sticks', stickGeometry(), toonMaterial(0xfff4e2, { vertexColors: true }), capacity);
    this.hers = this.build('umbrella-rainbow', clothGeometry((rib) => colour.setHex(RAINBOW[rib] ?? 0xffffff)), clothMaterial, 1);
    this.all = [this.cloth, this.sticks, this.hers];
    this.holderOf = new Int32Array(capacity).fill(-1);
  }

  /** Puts one in every hand that has one up. The first holder is her. */
  update(holders: readonly UmbrellaHolder[]): void {
    let crowd = 0;
    let shown = 0;
    let hers = 0;
    let recoloured = false;
    for (let i = 0; i < holders.length && shown < this.capacity; i += 1) {
      const holder = holders[i];
      if (!holder) continue;
      if (holder.up <= 0) {
        reachOut(holder.leftArm, UMBRELLA_GRIP);
        continue;
      }
      const mesh = i === 0 ? this.hers : this.cloth;
      const slot = i === 0 ? hers++ : crowd++;
      if (i !== 0 && this.holderOf[slot] !== i) {
        this.holderOf[slot] = i;
        this.cloth.setColorAt(slot, colour.setHex(COLOURS[(i * 5) % COLOURS.length] ?? 0xffffff));
        recoloured = true;
      }
      this.put(holder, mesh, slot, shown);
      shown += 1;
    }
    this.hers.count = hers;
    this.cloth.count = crowd;
    this.sticks.count = shown;
    for (const mesh of this.all) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    }
    if (recoloured && this.cloth.instanceColor) this.cloth.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of this.all) {
      mesh.geometry.dispose();
      (mesh.material as Material).dispose();
      mesh.dispose();
    }
  }

  private put(holder: UmbrellaHolder, cloth: InstancedMesh, slot: number, stick: number): void {
    const { leftArm, room } = holder;
    const body = leftArm.parent;
    if (!body) return;
    const out = (room.hand + leftArm.position.x) / UMBRELLA_ARM;
    const arm = lerp(UMBRELLA_GRIP, out, smoothstep(0, 0.6, holder.up));
    reachOut(leftArm, arm);
    leftArm.updateMatrix();
    hand.set(0, -arm, 0).applyMatrix4(leftArm.matrix);

    // Along the stick, from her hand to where the middle of the cloth goes.
    const over = overHer(room.hand, room.lean, room.tip);
    along.set(-over, room.tip, 0).sub(hand);
    const size = along.length() / LONG;
    along.normalize();
    forward.set(1, 0, 0).cross(along).normalize();
    across.crossVectors(along, forward);
    const grown = size * clamp01(holder.up * 5);
    body.updateWorldMatrix(true, false);
    place.makeBasis(across.multiplyScalar(grown), along.multiplyScalar(grown), forward.multiplyScalar(grown));
    place.setPosition(hand).premultiply(body.matrixWorld);
    this.sticks.setMatrixAt(stick, place);

    // Opened: the cloth springs out from round the stick, a little past full and back.
    const opened = smoothstep(0.25, 0.85, holder.up);
    const spread = 0.14 + 0.86 * opened + 0.1 * Math.sin(clamp01((holder.up - 0.6) / 0.4) * Math.PI);
    const wide = spread * Math.max(1, (over + COVERS) / (REACH * size));
    const deep = 1.5 - 0.5 * opened;
    cloth.setMatrixAt(slot, place.multiply(open.makeScale(wide, deep, wide).setPosition(0, LONG * (1 - deep), 0)));
  }

  private build(name: string, geometry: BufferGeometry, material: Material, capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.frustumCulled = false;
    // One slot, nowhere, until it rains: the warm-up draws it like everything else.
    mesh.setMatrixAt(0, place.makeScale(0, 0, 0));
    // The same shader for hers as the crowd's, so one program does both.
    for (let i = 0; i < capacity; i += 1) mesh.setColorAt(i, WHITE);
    mesh.count = 1;
    mesh.visible = false;
    this.group.add(mesh);
    return mesh;
  }
}

/** Her sleeve drawn out, and her hand on the end of it, `long` metres from her shoulder. */
function reachOut(arm: Object3D, long: number): void {
  const [sleeve, fist] = arm.children;
  if (!sleeve || !fist || fist.position.y === -long) return;
  const stretch = long / UMBRELLA_GRIP;
  sleeve.position.y *= stretch / sleeve.scale.y;
  sleeve.scale.y = stretch;
  fist.position.y = -long;
}

/** Eight panels, each scooped at its rim, its tip {@link LONG} up +Y and hanging down from it. */
function clothGeometry(panel: (rib: number) => Color): BufferGeometry {
  const at: number[] = [];
  const paint: number[] = [];
  const index: number[] = [];
  const across = 2;
  for (let rib = 0; rib < RIBS; rib += 1) {
    const shade = panel(rib);
    const first = at.length / 3;
    for (let ring = 0; ring <= RINGS; ring += 1) {
      const t = ring / RINGS;
      for (let step = 0; step <= across; step += 1) {
        const angle = ((rib + step / across) / RIBS) * Math.PI * 2;
        // Between ribs the cloth is pulled in and up, most at the rim.
        const slack = step === 1 ? t * t : 0;
        const r = (REACH * Math.sin(t * CURVE)) / Math.sin(CURVE) * (1 - 0.09 * slack);
        const y = (-DEPTH * (1 - Math.cos(t * CURVE))) / (1 - Math.cos(CURVE)) + 0.05 * slack;
        at.push(Math.cos(angle) * r, LONG + y, Math.sin(angle) * r);
        paint.push(shade.r, shade.g, shade.b);
      }
    }
    const row = across + 1;
    for (let ring = 0; ring < RINGS; ring += 1) {
      for (let step = 0; step < across; step += 1) {
        const a = first + ring * row + step;
        index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(paint), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** The stick up +Y from her hand at the origin to the cloth, and under her hand its crook. */
function stickGeometry(): BufferGeometry {
  const below = 0.16;
  const crookWide = 0.1;
  const stick = new CylinderGeometry(0.026, 0.026, LONG + below - 0.01, 7);
  stick.translate(0, (LONG - below - 0.01) / 2, 0);
  const crook = new TorusGeometry(crookWide, 0.036, 6, 12, Math.PI);
  crook.rotateZ(Math.PI);
  crook.translate(crookWide, -below, 0);
  const parts = [paintAll(stick, 0xffffff), paintAll(crook, 0xc98a5a)];
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

function paintAll(geometry: BufferGeometry, hex: number): BufferGeometry {
  colour.setHex(hex);
  const count = geometry.getAttribute('position').count;
  const paint = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colour.toArray(paint, i * 3);
  geometry.setAttribute('color', new BufferAttribute(paint, 3));
  return geometry;
}
