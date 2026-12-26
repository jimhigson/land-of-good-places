import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  TorusGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inkTint, outlineGeometry, toonMaterial } from '../../art/style/materials';
import { ART } from '../../art/style/artPalette';
import { clamp01, smoothstep } from '../../core/mathUtils';
import { UMBRELLA_GRIP } from '../../entities/umbrellaPose';
import { CULLS_ITSELF } from '../cullSquares';

/**
 * **An umbrella over everybody who is out in the rain.** One set of instanced
 * meshes for the whole park — the cloth, its ink line and the stick — so a
 * crowd of them is three draws, and hers one more: the rainbow one.
 *
 * Each is put in its holder's left hand every frame, from her own arm as posed
 * (`entities/umbrellaPose.ts`), its cloth just clear of the top of her
 * whatever hat she has on. It is held, so it is not solid.
 */

/** Somebody who could hold one. */
export interface UmbrellaHolder {
  readonly root: Object3D;
  readonly leftArm: Object3D;
  /** The top of her, hat and all, metres over her feet. */
  readonly top: number;
  /** How wide her hat is, from its middle to its brim, metres; nought for none. */
  readonly brim: number;
  /** In a wheelchair, with both hands on the wheels: it is hooked on the chair's side instead. */
  readonly inChair: boolean;
  /** 0 put away, 1 up. */
  readonly up: number;
}

const RIBS = 8;
const RINGS = 4;
/** The cloth: how far out it reaches, and how deep it is from its tip to its rim. */
const REACH = 1.38;
/** How curved the cloth is: the angle it turns through from tip to rim. */
const CURVE = 1.2;
const DEPTH = 0.5;
/** The lowest the rim hangs, metres over her feet, so her face shows from the park's camera; and how far over a tall hat's tip. */
const RIM = 2.4;
const OVER_HAT = 0.05;
/**
 * **The stick stands clear of her head**, which is wider than her arm is long:
 * straight up this far to her side, her hand on the far end of its crook. Clear
 * of the widest hair there is (0.91 m, the messy one) as her head rolls, and of
 * a wider brim by {@link PAST_BRIM}. The cloth is hung off its middle, so it is
 * still over her.
 */
const STICK_OUT = 1.05;
const PAST_BRIM = 0.12;
const CLOTH_OUT = 0.36;
/** On the side of a wheelchair, metres from her feet. */
const CHAIR_GRIP = new Vector3(-0.66, 0.6, 0);
/** How far out the crook is drawn, and the stick's length its curve is drawn round for. */
const CROOK = 0.36;
const STICK_LONG = 1.9;

/** The crowd's colours, all light enough to look cheerful under a grey sky. */
const COLOURS = [0xf2607d, 0xf7a83b, 0xf6d447, 0x63c26b, 0x4fb4dd, 0x9b7be0, 0xf08cc0, 0x43bfae] as const;
const RAINBOW = [0xf25a5a, 0xf98f3c, 0xf9d648, 0x6fcf5f, 0x46c5c0, 0x4f9df0, 0x9a77e6, 0xf07cc2] as const;

const WHITE = new Color(1, 1, 1);
const colour = new Color();
const rootTurn = new Matrix4();
const place = new Matrix4();
const hand = new Vector3();
const feet = new Vector3();
const up = new Vector3();
const right = new Vector3();
const on = new Vector3();
const grip = new Vector3();
const size = new Vector3();

export class Umbrellas {
  readonly group = new Group();
  private readonly cloth: InstancedMesh;
  private readonly ink: InstancedMesh;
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
    this.ink = this.build('umbrella-ink', outlineGeometry(cloth, 0.022), new MeshBasicMaterial({ color: inkTint(ART.ink), side: BackSide }), capacity);
    this.sticks = this.build('umbrella-sticks', stickGeometry(), toonMaterial(0xfff4e2, { vertexColors: true }), capacity);
    this.hers = this.build('umbrella-rainbow', clothGeometry((rib) => colour.setHex(RAINBOW[rib] ?? 0xffffff)), clothMaterial, 1);
    this.all = [this.cloth, this.ink, this.sticks, this.hers];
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
      if (!holder || holder.up <= 0) continue;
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
    this.ink.count = shown;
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
    const { root, leftArm } = holder;
    leftArm.updateWorldMatrix(true, false);
    feet.setFromMatrixPosition(root.matrixWorld);
    if (holder.inChair) hand.copy(CHAIR_GRIP).applyMatrix4(root.matrixWorld);
    else hand.set(0, -UMBRELLA_GRIP, 0).applyMatrix4(leftArm.matrixWorld);
    const scale = root.matrixWorld.getMaxScaleOnAxis();

    // Stood as she stands and faced as she faces.
    rootTurn.extractRotation(root.matrixWorld);
    right.setFromMatrixColumn(rootTurn, 0);
    up.setFromMatrixColumn(rootTurn, 1);
    on.setFromMatrixColumn(rootTurn, 2);
    grip.subVectors(hand, feet);
    const gripUp = up.dot(grip);
    const gripOut = -right.dot(grip);
    const gripOn = on.dot(grip);

    // Opened: the cloth springs out from the stick, a little past full and back.
    const out = smoothstep(0.25, 0.85, holder.up);
    const spread = 0.14 + 0.86 * out + 0.1 * Math.sin(clamp01((holder.up - 0.6) / 0.4) * Math.PI);
    const grown = clamp01(holder.up * 5);
    const stickOut = Math.max(STICK_OUT * scale, holder.brim + PAST_BRIM);
    // Shut it is furled round its stick; open, it is over her.
    const clothOut = stickOut + (CLOTH_OUT * scale - stickOut) * out;
    const tip = Math.max(RIM * scale, holder.top + OVER_HAT) + DEPTH * scale;
    const stickTop = tip - drop((stickOut - clothOut) / scale) * scale - 0.03;

    // The stick, its crook reaching in to her hand.
    this.at(gripUp, stickOut, gripOn);
    const reach = ((stickOut - gripOut) / CROOK) * grown;
    place.copy(rootTurn).scale(size.set(reach, (stickTop - gripUp) * grown, grown)).setPosition(hand);
    this.sticks.setMatrixAt(stick, place);

    this.at(gripUp + (tip - gripUp) * grown, clothOut, gripOn * (1 - out));
    const wide = scale * grown * spread;
    place.copy(rootTurn).scale(size.set(wide, scale * grown * (1.5 - 0.5 * out), wide)).setPosition(hand);
    cloth.setMatrixAt(slot, place);
    this.ink.setMatrixAt(stick, place);
  }

  /** Puts {@link hand} this far up from her feet, out to the umbrella's side and forward. */
  private at(high: number, outwards: number, forward: number): void {
    hand.copy(feet).addScaledVector(up, high).addScaledVector(right, -outwards).addScaledVector(on, forward);
  }

  private build(name: string, geometry: BufferGeometry, material: Material, capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.frustumCulled = false;
    // One slot, nowhere, until it rains: the warm-up draws it like everything else.
    mesh.setMatrixAt(0, place.makeScale(0, 0, 0));
    // The same shader for hers as the crowd's, so one program does both.
    if (material instanceof MeshBasicMaterial === false) for (let i = 0; i < capacity; i += 1) mesh.setColorAt(i, WHITE);
    mesh.count = 1;
    mesh.visible = false;
    this.group.add(mesh);
    return mesh;
  }
}

/** How far under its tip the cloth is, `r` metres out from it. */
function drop(r: number): number {
  const turned = Math.asin(Math.min(1, (Math.abs(r) / REACH) * Math.sin(CURVE)));
  return (DEPTH * (1 - Math.cos(turned))) / (1 - Math.cos(CURVE));
}

/** Eight panels, each scooped at its rim, tip at the origin and hanging down −Y. */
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
        at.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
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

/**
 * One metre of stick up +Y, stretched to fit, and under it the crook: a half
 * ring that comes up in her hand, {@link CROOK} in from the stick.
 */
function stickGeometry(): BufferGeometry {
  // Wide enough across that the crook's own stretch does not show in it.
  const stick = new CylinderGeometry(0.026, 0.026, 1, 7);
  stick.translate(0, 0.5, 0);
  const crook = new TorusGeometry(CROOK / 2, 0.036, 6, 12, Math.PI);
  crook.rotateZ(Math.PI);
  crook.translate(CROOK / 2, 0, 0);
  crook.scale(1, 1 / STICK_LONG, 1);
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
