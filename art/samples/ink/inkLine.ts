import { BackSide, BufferAttribute, BufferGeometry, Matrix3, MeshBasicMaterial, Vector3, type ColorRepresentation, type Matrix4 } from 'three';

/**
 * **The ink line** the sample page tries out (techniques B to E). Nothing in the game uses it.
 *
 * A part's ink is one mesh, drawn once, holding two things:
 *
 * - **a shell**: the part's shape with one direction for each *point*, so it
 *   does not come apart at a hard edge as one pushed along split normals does.
 *   Drawn back-faced, it shows as the line round the outside;
 * - **ribbons**: a strip along every sharp edge of the part, and along every
 *   line where it passes through a neighbour (`inkJoins.ts`). These are the
 *   lines *inside* the model, which a shell cannot draw.
 *
 * The line's width is settled in the shader, between a least and a most size on
 * the screen, so it neither vanishes far away nor swells close up. Nothing here
 * needs a second pass or a screen-sized buffer.
 *
 * The shell's own points are stored already pushed out by the line, so what
 * measures a hull on the CPU (`check:coplanar`, `outlineHiddenFaces.ts`) and
 * what draws it in a plain material still see one; a ribbon is stored flat,
 * with no area, until the shader opens it.
 *
 * The `ink` attribute: `x` is the line's width in the part's own metres; `y` is
 * how far a shell's point goes for one width (1, or more at a corner), or
 * {@link RIBBON_LEFT} / {@link RIBBON_RIGHT} for the two sides of a ribbon,
 * whose `normal` is the way along it.
 */
const RIBBON_LEFT = -1;
const RIBBON_RIGHT = -2;

/** Two sides meeting at more than this turn make a sharp edge: cos 35°. */
const SHARP = 0.819;
/** How far a corner may be pushed, in widths: past this it would be a spike. */
const LONGEST_CORNER = 2;
/** Points this close are one point, in metres. */
const WELD = 1e-4;

/** The narrowest and widest a line is drawn, in half-heights of the view. */
const NARROWEST = 0.0018;
const WIDEST = 0.0065;
/** A far-off line is held up to the narrowest, but never past this many times its own width. */
const MOST_SWELL = 3;

/** Ribbons to add to a part's ink: the two ends of each, in the part's own frame, six numbers a ribbon. */
export type InkRibbons = readonly number[];

/** The ink of `source`, `width` metres wide. */
export function inkGeometry(source: BufferGeometry, width: number, sharpEdges = true): BufferGeometry {
  const position = source.getAttribute('position');
  const normal = source.getAttribute('normal');
  if (!position || !normal) return source.clone();
  const index = source.index;
  const corners = index ? index.count : position.count;
  const { pointOf, first } = weld(source);
  const points = first.length;

  // Every way a side faces at each point, as a list a point: `next` chains them.
  const facing: number[] = [];
  const next: number[] = [];
  const head = new Int32Array(points).fill(-1);
  const addSide = (point: number, x: number, y: number, z: number): void => {
    const length = Math.hypot(x, y, z);
    if (length < 1e-9) return;
    const [nx, ny, nz] = [x / length, y / length, z / length]; // flat-ok: a mesh normal's own components
    for (let at = head[point]!; at >= 0; at = next[at]!) {
      if (facing[at * 3]! * nx + facing[at * 3 + 1]! * ny + facing[at * 3 + 2]! * nz > 0.999) return;
    }
    facing.push(nx, ny, nz);
    next.push(head[point]!);
    head[point] = next.length - 1;
  };
  for (let i = 0; i < position.count; i += 1) addSide(pointOf[i]!, normal.getX(i), normal.getY(i), normal.getZ(i));

  // Every edge, by its two points: sharp if the sides on it face apart, a rim if it has only one.
  const met = new Map<number, number>();
  const ribbons: number[] = [];
  const at = (i: number): number => (index ? index.getX(i) : i);
  const apart = (a: number, b: number): boolean =>
    normal.getX(a) * normal.getX(b) + normal.getY(a) * normal.getY(b) + normal.getZ(a) * normal.getZ(b) < SHARP;
  const shell: number[] = [];
  for (let t = 0; t + 2 < corners; t += 3) {
    shell.push(pointOf[at(t)]!, pointOf[at(t + 1)]!, pointOf[at(t + 2)]!);
    for (let k = 0; k < 3; k += 1) {
      const [a, b] = [at(t + k), at(t + ((k + 1) % 3))];
      const [p, q] = [pointOf[a]!, pointOf[b]!];
      if (p === q) continue;
      const key = Math.min(p, q) * points + Math.max(p, q);
      const other = met.get(key);
      if (other === undefined) {
        met.set(key, t * 3 + k);
        continue;
      }
      if (other < 0) continue;
      met.set(key, -1);
      const [ot, ok] = [Math.floor(other / 9) * 3, other % 3];
      const [c, d] = [at(ot + ok), at(ot + ((ok + 1) % 3))];
      const [atP, atQ] = pointOf[c] === p ? [c, d] : [d, c];
      if (sharpEdges && apart(a, atP) && apart(b, atQ)) {
        const [i, j] = [first[p]!, first[q]!];
        ribbons.push(position.getX(i), position.getY(i), position.getZ(i), position.getX(j), position.getY(j), position.getZ(j));
      }
    }
  }
  // Where a surface just stops (the bottom of a hat), its rim faces outwards too.
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (const only of met.values()) {
    if (only < 0) continue;
    const [t, k] = [Math.floor(only / 9) * 3, only % 3];
    const [i, j] = [at(t + k), at(t + ((k + 1) % 3))];
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, j).sub(a);
    c.fromBufferAttribute(position, at(t + ((k + 2) % 3))).sub(a);
    c.addScaledVector(b, -c.dot(b) / Math.max(b.lengthSq(), 1e-12));
    addSide(pointOf[i]!, -c.x, -c.y, -c.z); // flat-ok: away from the triangle, in the mesh's own frame
    addSide(pointOf[j]!, -c.x, -c.y, -c.z); // flat-ok: as above
  }

  const positions = new Float32Array(points * 3);
  const normals = new Float32Array(points * 3);
  const ink = new Float32Array(points * 2);
  for (let point = 0; point < points; point += 1) {
    const reach = outward(facing, next, head[point]!, a);
    const i = first[point]!;
    positions[point * 3] = position.getX(i) + a.x * reach * width;
    positions[point * 3 + 1] = position.getY(i) + a.y * reach * width;
    positions[point * 3 + 2] = position.getZ(i) + a.z * reach * width;
    a.toArray(normals, point * 3);
    ink[point * 2] = width;
    ink[point * 2 + 1] = reach;
  }
  return withRibbons({ position: positions, normal: normals, ink, index: shell }, ribbons, width);
}

/** `geometry`'s ink with a ribbon more for each line in `joins`, as a new geometry. */
export function inkWithRibbons(geometry: BufferGeometry, joins: InkRibbons, width: number): BufferGeometry {
  const array = (name: string): ArrayLike<number> => geometry.getAttribute(name).array;
  return withRibbons({ position: array('position'), normal: array('normal'), ink: array('ink'), index: geometry.index!.array }, joins, width);
}

function withRibbons(
  has: { readonly position: ArrayLike<number>; readonly normal: ArrayLike<number>; readonly ink: ArrayLike<number>; readonly index: ArrayLike<number> },
  ribbons: InkRibbons,
  width: number,
): BufferGeometry {
  const strips = ribbons.length / 6;
  const points = has.position.length / 3;
  const count = points + strips * 4;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const ink = new Float32Array(count * 2);
  const triangles = new (count > 65535 ? Uint32Array : Uint16Array)(has.index.length + strips * 6);
  positions.set(has.position);
  normals.set(has.normal);
  ink.set(has.ink);
  triangles.set(has.index);
  const way = new Vector3();
  for (let strip = 0; strip < strips; strip += 1) {
    const o = strip * 6;
    way.set(ribbons[o + 3]! - ribbons[o]!, ribbons[o + 4]! - ribbons[o + 1]!, ribbons[o + 5]! - ribbons[o + 2]!).normalize();
    const v = points + strip * 4;
    for (let k = 0; k < 4; k += 1) {
      const far = k > 1;
      for (let axis = 0; axis < 3; axis += 1) positions[(v + k) * 3 + axis] = ribbons[o + axis + (far ? 3 : 0)]!;
      // Each end's own way is towards the other, so left at one end is right at the other.
      way.toArray(normals, (v + k) * 3);
      if (far) for (let axis = 0; axis < 3; axis += 1) normals[(v + k) * 3 + axis]! *= -1;
      ink[(v + k) * 2] = width;
      ink[(v + k) * 2 + 1] = k === 0 || k === 3 ? RIBBON_LEFT : RIBBON_RIGHT;
    }
    triangles.set([v, v + 2, v + 1, v + 2, v + 3, v + 1], has.index.length + strip * 6);
  }
  const made = new BufferGeometry();
  made.setAttribute('position', new BufferAttribute(positions, 3));
  made.setAttribute('normal', new BufferAttribute(normals, 3));
  made.setAttribute('ink', new BufferAttribute(ink, 2));
  made.setIndex(new BufferAttribute(triangles, 1));
  made.computeBoundingSphere();
  return made;
}

/** Which way a point goes, into `out`, for the sides in its list to clear by one width; returns how many widths. */
function outward(facing: readonly number[], next: readonly number[], head: number, out: Vector3): number {
  out.set(0, 0, 0);
  for (let at = head; at >= 0; at = next[at]!) {
    out.x += facing[at * 3]!;
    out.y += facing[at * 3 + 1]!; // flat-ok: a mesh normal's own component
    out.z += facing[at * 3 + 2]!;
  }
  if (out.lengthSq() < 1e-6) {
    if (head < 0) return 1;
    out.fromArray(facing, head * 3);
  }
  out.normalize();
  let least = 1;
  for (let at = head; at >= 0; at = next[at]!) {
    least = Math.min(least, facing[at * 3]! * out.x + facing[at * 3 + 1]! * out.y + facing[at * 3 + 2]! * out.z);
  }
  return least > 0.95 ? 1 : Math.min(LONGEST_CORNER, 1 / Math.max(least, 1e-3));
}

/** Which point each vertex is at, and the first vertex at each. */
function weld(source: BufferGeometry): { pointOf: Uint32Array; first: number[] } {
  const position = source.getAttribute('position');
  let size = 16;
  while (size < position.count * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const cells = new Int32Array(position.count * 3);
  const pointOf = new Uint32Array(position.count);
  const first: number[] = [];
  for (let i = 0; i < position.count; i += 1) {
    const x = Math.round(position.getX(i) / WELD);
    const y = Math.round(position.getY(i) / WELD);
    const z = Math.round(position.getZ(i) / WELD);
    let slot = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    for (;;) {
      const point = table[slot]!;
      if (point < 0) {
        table[slot] = first.length;
        cells.set([x, y, z], first.length * 3);
        pointOf[i] = first.length;
        first.push(i);
        break;
      }
      if (cells[point * 3] === x && cells[point * 3 + 1] === y && cells[point * 3 + 2] === z) {
        pointOf[i] = point;
        break;
      }
      slot = (slot + 1) & (size - 1);
    }
  }
  return { pointOf, first };
}

const _point = new Vector3();
const _way = new Vector3();
const _turn = new Matrix3();

/**
 * Carries ink through `matrix`, in place, and returns it. `applyMatrix4` alone
 * would leave the line's width in the old metres and squash the shell's push
 * along with the shape.
 */
export function placeInk(geometry: BufferGeometry, matrix: Matrix4): BufferGeometry {
  const ink = geometry.getAttribute('ink') as BufferAttribute | undefined;
  if (!ink) return geometry.applyMatrix4(matrix);
  const position = geometry.getAttribute('position') as BufferAttribute;
  const normal = geometry.getAttribute('normal') as BufferAttribute;
  const volume = matrix.determinant();
  const scale = Math.cbrt(Math.abs(volume));
  _turn.getNormalMatrix(matrix);
  for (let i = 0; i < position.count; i += 1) {
    const width = ink.getX(i);
    const reach = ink.getY(i);
    _point.fromBufferAttribute(position, i);
    _way.fromBufferAttribute(normal, i);
    if (reach > 0) {
      _point.addScaledVector(_way, -width * reach).applyMatrix4(matrix);
      _way.applyMatrix3(_turn).normalize();
      _point.addScaledVector(_way, width * scale * reach);
    } else {
      _point.applyMatrix4(matrix);
      _way.transformDirection(matrix);
      // A caller that turns a mirrored shape's triangles back the right way round turns the ribbons' too.
      if (volume < 0) ink.setY(i, reach === RIBBON_LEFT ? RIBBON_RIGHT : RIBBON_LEFT);
    }
    position.setXYZ(i, _point.x, _point.y, _point.z);
    normal.setXYZ(i, _way.x, _way.y, _way.z);
    ink.setX(i, width * scale);
  }
  position.needsUpdate = normal.needsUpdate = ink.needsUpdate = true;
  geometry.boundingBox = null;
  geometry.computeBoundingSphere();
  return geometry;
}

/** The line's size, for a view that is not the whole screen (the sample pages). */
export const inkScale = { value: 1 };

/**
 * What ink is drawn in. A `MeshBasicMaterial` in everything but where its
 * points go, so fog, instancing, skinning and vertex colours work as they do
 * there; a geometry with no `ink` is drawn as it is.
 */
export class InkMaterial extends MeshBasicMaterial {
  constructor(colour: ColorRepresentation = 0xffffff, options: { vertexColors?: boolean } = {}) {
    super({ color: colour, side: BackSide, vertexColors: options.vertexColors ?? false });
  }

  override customProgramCacheKey(): string {
    return 'ink';
  }

  override onBeforeCompile(shader: { vertexShader: string; uniforms: Record<string, unknown> }): void {
    shader.uniforms['inkScale'] = inkScale;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 ink;\nuniform float inkScale;')
      // Skinned or instanced, MeshBasicMaterial leaves the normal behind: the line needs it.
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 inkWay = normal;
        if (ink.y > 0.0) transformed -= normal * ink.x * ink.y;`)
      .replace('#include <project_vertex>', `
        mat3 inkTurn = mat3(1.0);
        #ifdef USE_SKINNING
          mat4 inkBones = mat4(0.0);
          inkBones += skinWeight.x * boneMatX;
          inkBones += skinWeight.y * boneMatY;
          inkBones += skinWeight.z * boneMatZ;
          inkBones += skinWeight.w * boneMatW;
          inkWay = (bindMatrixInverse * inkBones * bindMatrix * vec4(inkWay, 0.0)).xyz;
        #endif
        #ifdef USE_INSTANCING
          inkTurn = mat3(instanceMatrix);
        #endif
        #include <project_vertex>
        if (ink.x > 0.0) {
          mat3 inkModel = mat3(modelViewMatrix) * inkTurn;
          float inkVolume = determinant(inkModel);
          float inkWide = ink.x * pow(abs(inkVolume), 1.0 / 3.0);
          float inkUnit = inkScale * gl_Position.w / projectionMatrix[1][1];
          inkWide = clamp(inkWide, min(${MOST_SWELL.toFixed(1)} * inkWide, ${NARROWEST} * inkUnit), ${WIDEST} * inkUnit);
          if (ink.y > 0.0) {
            // The normal matrix, up to a scale: the cofactors, signed for a mirrored part.
            vec3 inkOut = normalize(sign(inkVolume) * (cross(inkModel[1], inkModel[2]) * inkWay.x + cross(inkModel[2], inkModel[0]) * inkWay.y + cross(inkModel[0], inkModel[1]) * inkWay.z));
            // Across the view only, and never less than one width where the edge leans towards the eye.
            float inkFlat = length(inkOut.xy);
            mvPosition.xy += inkOut.xy / max(inkFlat, 1e-4) * inkWide * max(ink.y * inkFlat, 1.0) * smoothstep(0.0, 0.25, inkFlat);
          } else {
            vec3 inkAlong = normalize(inkModel * inkWay);
            vec2 inkSeen = isPerspectiveMatrix(projectionMatrix) ? inkAlong.xy * -mvPosition.z + mvPosition.xy * inkAlong.z : inkAlong.xy;
            inkSeen /= max(length(inkSeen), 1e-6);
            float inkSide = (ink.y > -1.5 ? 0.5 : -0.5) * sign(inkVolume);
            // Towards the eye a little, or the two faces it lies between would each hide half of it.
            if (isPerspectiveMatrix(projectionMatrix)) mvPosition.xyz *= 1.0 - 2.5 * inkWide / max(-mvPosition.z, inkWide * 5.0);
            else mvPosition.z += inkWide;
            mvPosition.xy += (vec2(-inkSeen.y, inkSeen.x) * inkSide - inkSeen * 0.35) * inkWide;
          }
          gl_Position = projectionMatrix * mvPosition;
        }`);
  }
}
