import {
  Box3,
  BoxGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  FrontSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakedBodyMaterial } from '../../../art/style/bake';
import { cloneMaterial } from '../../../art/style/materials';
import { PALETTE } from '../../../core/palette';
import { farLevels, levelShape } from '../../../core/detail';
import { simplifyWithin } from '../../../core/instancedLod';

/**
 * **A good on a counter, in as few draws as it can be.** Its painted parts are
 * joined into one mesh with their paint as vertex colour, and only what a
 * colour cannot carry (a painted face, a pattern, a glow) stays a mesh of its
 * own. There are 25 on the mall's counters, and as built they were 290 draws.
 */

/** One material for every good's plain parts, so they are one program. */
let plain: MeshToonMaterial | null = null;
const plainMaterial = (): MeshToonMaterial => (plain ??= lit(bakedBodyMaterial()));

/**
 * How much brighter than its paint a thing on a counter is: it stands in the
 * shade of its stall's roof, and there is no lamp under there to pay for.
 */
const UNDER_THE_ROOF = 1.28;

/** `material`, a fresh one, as lit by a stall that is open. */
export function lit(material: MeshToonMaterial): MeshToonMaterial {
  material.color.multiplyScalar(UNDER_THE_ROOF);
  return material;
}

/** Paint and nothing else: what a vertex colour can say. */
function isPlain(material: Material): material is MeshToonMaterial {
  return (
    material instanceof MeshToonMaterial &&
    !material.map &&
    !material.normalMap &&
    !material.transparent &&
    !material.vertexColors &&
    material.side === FrontSide &&
    material.emissive.getHex() === 0
  );
}

/** Turns every triangle over: a mirrored part's faces look inwards once its matrix is in its corners. */
function turnOver(geometry: BufferGeometry): void {
  for (const attribute of Object.values(geometry.attributes)) {
    const { array, itemSize } = attribute;
    for (let corner = 0; corner < attribute.count; corner += 3) {
      for (let k = 0; k < itemSize; k += 1) {
        const a = (corner + 1) * itemSize + k;
        const b = (corner + 2) * itemSize + k;
        [array[a], array[b]] = [array[b]!, array[a]!];
      }
    }
  }
}

function moved(geometry: BufferGeometry, matrix: Matrix4): BufferGeometry {
  const whole = levelShape(geometry, 0);
  const out = whole.index ? whole.toNonIndexed() : whole.clone();
  out.applyMatrix4(matrix);
  if (matrix.determinant() < 0) turnOver(out);
  return out;
}

function painted(geometry: BufferGeometry, colour: Color): BufferGeometry {
  for (const name of Object.keys(geometry.attributes)) if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
  const { count } = geometry.getAttribute('position');
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colour.toArray(colours, i * 3);
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return geometry;
}

/** {@link moved}, for each part of `root` that is drawn. */
function partsOf(root: Object3D): { readonly geometry: BufferGeometry; readonly material: Material; readonly colour: Color }[] {
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  const parts: { geometry: BufferGeometry; material: Material; colour: Color }[] = [];
  const visit = (node: Object3D): void => {
    if (!node.visible) return;
    if (node instanceof Mesh && node.geometry.drawRange.count > 0) {
      const material = node.material as Material;
      const paint = (material as Partial<MeshToonMaterial>).color ?? new Color(0xffffff);
      const matrix = new Matrix4().multiplyMatrices(toRoot, node.matrixWorld);
      if (node instanceof InstancedMesh) {
        for (let i = 0; i < node.count; i += 1) {
          const own = new Matrix4();
          node.getMatrixAt(i, own);
          const colour = paint.clone();
          if (node.instanceColor) colour.multiply(new Color().fromBufferAttribute(node.instanceColor, i));
          parts.push({ geometry: moved(node.geometry, own.premultiply(matrix)), material, colour });
        }
      } else parts.push({ geometry: moved(node.geometry, matrix), material, colour: paint });
    }
    for (const child of node.children) visit(child);
  };
  visit(root);
  return parts;
}

/**
 * How far a good's shape may stand from its model's, as a share of its radius:
 * two of a phone's pixels where she looks into the stall. Its models are made
 * for a head filling the screen.
 */
const THINNED = 0.015;

/** The same for a hood, metres, and less: it is two skins, and thinned further they meet in one plane. */
const HOOD_THINNED = 0.01;

/** No finer than it is looked at, and cheaper again from across the mall. */
function thinned(geometry: BufferGeometry, within?: number): BufferGeometry {
  if (within !== undefined) return farLevels(simplifyWithin(geometry, within) ?? geometry);
  geometry.computeBoundingSphere();
  return farLevels(simplifyWithin(geometry, geometry.boundingSphere!.radius * THINNED) ?? geometry);
}

/** `model`, as it stands, joined up, and thinned `within` so many metres of its shape if that is said. The meshes own their geometry; `model` is done with. */
export function joinedGood(model: Object3D, within = model.getObjectByName('hoodShell') ? HOOD_THINNED : undefined): Group {
  const group = new Group();
  const body: BufferGeometry[] = [];
  for (const { geometry, material, colour } of partsOf(model)) {
    if (isPlain(material)) body.push(painted(geometry, colour));
    else group.add(new Mesh(thinned(geometry, within), material instanceof MeshToonMaterial ? lit(cloneMaterial(material)) : material));
  }
  if (body.length > 0) {
    const joined = mergeGeometries(body, false);
    if (!joined) throw new Error(`joinedGood: ${model.name} would not join`);
    group.add(new Mesh(thinned(joined, within), plainMaterial()));
  }
  return group;
}

/** The box a joined good fills, in its own frame. */
export function boxOf(good: Group): Box3 {
  const box = new Box3();
  for (const child of good.children) {
    const { geometry } = child as Mesh;
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox!);
  }
  return box;
}

let tick: BufferGeometry | null = null;

/** **"You have one of these"**: a green tick on a little disc, stood before the good. */
export function ownedTick(): Mesh {
  if (!tick) {
    const disc = new CylinderGeometry(0.062, 0.062, 0.02, 16).toNonIndexed();
    disc.rotateX(Math.PI / 2); // flat-ok: stood on its edge, in the stall's own frame
    const stroke = (length: number, turn: number, x: number, y: number): BufferGeometry => {
      const box = new BoxGeometry(length, 0.018, 0.012).toNonIndexed();
      box.rotateZ(turn);
      return box.translate(x, y, 0.014);
    };
    tick = mergeGeometries([
      painted(disc, new Color(PALETTE.markerMint)),
      painted(stroke(0.04, -Math.PI / 4, -0.025, -0.01), new Color(PALETTE.ink)),
      painted(stroke(0.078, Math.PI / 4, 0.014, 0.004), new Color(PALETTE.ink)),
    ]);
    // Leant back to face her.
    tick.rotateX(-0.35);
  }
  return new Mesh(tick, plainMaterial());
}
