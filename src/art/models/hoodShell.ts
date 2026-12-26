import { BufferAttribute, BufferGeometry } from 'three';
import { TAU } from '../style/bridge';
import { closeUp } from '../../core/detail';
import { FACE_FILL_INSET } from '../style/faces';

/**
 * The hood shell — the surface every critter hat in this park is cut out of.
 *
 * ## Why this file exists
 *
 * The two animal hats used to be the *creature itself*, shrunk and perched on
 * the wearer's crown: `hats.ts` called `buildRipikaHead()` and
 * `createPuffCreature()` and moved the result up. That is not a hat, it is a
 * second head, and the family read it as uncanny rather than cute — you were
 * wearing a tiny live animal.
 *
 * What a child actually wears is a **character cap**: a crown with panel
 * seams, a peak, a band, sewn-on ears and the animal's face appliquéd onto the
 * front. We studied a real one (a Pikachu snapback) purely for how the *object*
 * works, and three things about it are load-bearing and are why this file has
 * the shape it does:
 *
 * 1. **The face lives on the crown's front wall, entirely above the peak.**
 *    The peak is a separate plane below it. That single relationship is what
 *    makes a character cap read as a hat instead of a head.
 * 2. **The ears are sewn to the top-back of the crown**, placed for silhouette
 *    rather than anatomy, and they lean outward.
 * 3. **Nothing is sculpted.** The face is flat appliqué; the ears are flat
 *    plush paddles. A modelled muzzle immediately reads as a head again.
 *
 * That third rule is about *shape*, and it is unchanged. Where the flat face
 * *lives* did change: it used to be a second, floating patch mesh and it is now
 * painted into the shell's own texture, through the shell's own UV map. See
 * {@link HoodFaceWindow}.
 *
 * None of that is reachable with squashed spheres. A cap crown is a continuous
 * shell whose **hem varies with azimuth** — high at the brow so the face has a
 * wall to sit on, level at the sides so the band grips, and (for a bonnet)
 * dropping into earflaps beside the wearer's ears. So, exactly as with
 * `hairShell.ts` and under the same ART_DIRECTION.md §7 ruling, the surface was
 * modelled in Blender against a reference build of the real kid — the real
 * skull, the real hat anchor, the eye line — and looked at from the front, the
 * side, the back and the game's own 38° camera until it read as a hat. What is
 * ported here is the surface's *definition*, not a mesh dump: the game still
 * builds every vertex at runtime, so `check:assets`, `check:hat-fit` and the
 * shop's display stands keep working in node with no asset pipeline.
 *
 * ## What the surface is
 *
 * A closed two-skinned shell: an ellipsoidal dome above the equator, a
 * near-cylindrical band below it, and a **hem** whose height is a function of
 * azimuth. That one idea gives both hats:
 *
 * - a hem that is high at the front and level round the sides is a **cap**;
 * - a hem that dives into a deep lobe at ±90° is a **bonnet with earflaps**.
 *
 * Because it is one surface, the crown cannot come apart from the band, and a
 * flap cannot float away from the hood.
 *
 * ## Frames and units
 *
 * Everything here is in **head units**, the same units `hats.ts` authors in:
 * the origin is the hat anchor (the crown of the skull) and `hats.ts`'s `fit`
 * group multiplies by `KID_HEAD_SCALE` to get metres. A hood is only ever the
 * right size relative to the head under it, so this is the unit that matters.
 * Forward is `+Z`, so the front of a hood is azimuth `φ = π`.
 */

/** Hem samples run from the back of the hood to dead front, and are mirrored. */
export const HEM_SAMPLES = 13;

export interface HoodShellSpec {
  /**
   * Hem height at each of {@link HEM_SAMPLES} azimuths, from the **back**
   * (index 0) round to dead **front** (index 12), in 15° steps. Mirrored, so a
   * hood is symmetric apart from the things hung on it.
   */
  readonly hem: readonly number[];
  /** Widest radius, at the equator. */
  readonly shellR: number;
  /** The dome's vertical semi-axis. Also where the crown button sits. */
  readonly semiY: number;
  /**
   * The *lower* semi-axis — how fast the shell draws in below the equator.
   * Large means a near-vertical band (a cap); small means a ball.
   */
  readonly semiLow: number;
  /** Front-to-back stretch. A cap is a whisker deeper than it is wide. */
  readonly depth: number;
  /** Shell wall thickness, so the hem has an edge rather than being paper. */
  readonly thick: number;
  /**
   * How far the sides bell out below the equator, as a fraction of the radius.
   *
   * **Not cosmetic.** An earflap has to hang *past* the skull, and the skull is
   * still 0.43 wide at the depth a flap reaches; without this the flap goes
   * straight through the wearer's head. Zero for the cap, which never gets
   * that low.
   */
  readonly flareSide: number;
  /** Over what drop the side flare reaches full. */
  readonly flareSpan: number;
  /** How many panels the crown is sewn from. */
  readonly panels: number;
  /** Panel-seam relief, as a fraction of the radius. */
  readonly seamR: number;
  /**
   * How *sharp* the seams are, and so whether they read as seams at all.
   *
   * At `1` (the default, and what both critter hoods use) the relief is a plain
   * `cos`: the crown swells into broad lobes with the seams as the shallow
   * troughs between them. That is invisible on a hood carrying a face and ears,
   * which is exactly why it was never noticed — and it is not what a seam looks
   * like. A sewn seam is a **narrow crease**, not a wide valley.
   *
   * Above `1` the relief becomes `-((1 + cos)/2)ᵏ`: the panels sit at the
   * nominal radius and a tight groove is pulled in at each seam, `k` setting
   * how tight. The plain cap needs this because the panelling is the only
   * structure it has; a hood with a painted face on the front does not.
   */
  readonly seamSharp: number;
  readonly segments: number;
  readonly rings: number;
}

/** Everything a hood does not care about. */
export const HOOD_SHELL_DEFAULTS = {
  shellR: 0.4,
  semiY: 0.32,
  semiLow: 0.8,
  depth: 1.0,
  thick: 0.05,
  flareSide: 0,
  flareSpan: 0.3,
  panels: 6,
  seamR: 0.018,
  seamSharp: 1,
  segments: 48,
  rings: 14,
} as const satisfies Omit<HoodShellSpec, 'hem'>;

/**
 * The top of the shell is a **shared dome**: the first {@link CAP_SPLIT} of the
 * rings run from the crown down to the handover height at every azimuth alike,
 * and only below that does each azimuth head for its own hem.
 *
 * Same reason `hairShell.ts` has it: spacing rings by each azimuth's own drop
 * puts the first ring 0.36 below the crown at a bonnet's flap and 0.02 below it
 * at the brow, and the fan of triangles round the pole folds back on itself.
 * The handover is clamped above every hem so it stays monotonic.
 */
const CAP_SPLIT = 0.3;
const CAP_Y = 0.35;

/** Azimuth folded into ±π. The hem table is one side; the other is mirrored. */
function fold(phi: number): number {
  return (((phi + Math.PI) % TAU) + TAU) % TAU - Math.PI;
}

/** Catmull–Rom through the hem table, so a hood is thirteen numbers. */
function hemAt(hem: readonly number[], phi: number): number {
  const last = hem.length - 1;
  const a = (Math.abs(fold(phi)) / Math.PI) * last;
  const i = Math.min(Math.floor(a), last - 1);
  const t = a - i;
  const at = (k: number): number => hem[Math.min(Math.max(k, 0), last)] as number;
  const p0 = at(i - 1);
  const p1 = at(i);
  const p2 = at(i + 1);
  const p3 = at(i + 2);
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
  );
}

/**
 * The surface itself: how wide the shell is at a height and azimuth, and where
 * a point on it ends up.
 *
 * Shared so that everything worn **on** a hood — the peak, the hem roll, the
 * face patch, a bib — is placed on the real surface rather than at hand-picked
 * coordinates. `hairShell.ts` learned that one the hard way: half of the messy
 * tufts on `main` were floating in mid-air because they were placed by eye
 * against a shell that had since changed shape.
 */
export function hoodShellSampler(spec: HoodShellSpec) {
  const { shellR, semiY, semiLow, depth, flareSide, flareSpan } = spec;

  const radiusAt = (y: number, phi = 0): number => {
    if (y >= 0) {
      const q = Math.min(y / semiY, 1);
      return shellR * Math.sqrt(Math.max(0, 1 - q * q));
    }
    const q = Math.min(-y / semiLow, 1);
    let r = shellR * Math.sqrt(Math.max(0, 1 - q * q));
    if (flareSide > 0) {
      const s = Math.sin(phi);
      r *= 1 + flareSide * s * s * Math.min(1, -y / flareSpan);
    }
    return r;
  };

  /** A point on the outer skin, at an azimuth and height. */
  const surface = (phi: number, y: number): [number, number, number] => {
    const r = radiusAt(y, phi);
    return [r * Math.sin(phi), y, -r * Math.cos(phi) * depth];
  };

  return { radiusAt, surface, hem: (phi: number) => hemAt(spec.hem, phi) };
}

/**
 * The window of the hood's surface a face is painted into — an azimuth range
 * either side of the front, and a height range.
 *
 * This used to describe a **separate patch mesh** floating a hair off the
 * shell. It does not any more, and the reason is the bug that retired it: a
 * second surface has to be kept in step with the first one by hand, and the
 * patch's triangles were wound the opposite way round from the shell's, so the
 * face pointed at the wearer's skull and `MeshToonMaterial`'s `FrontSide` culled
 * it. Both hood faces were simply never drawn. Nudging the patch further out —
 * the obvious fix — could not have worked, because the patch was not behind
 * anything; it was inside out.
 *
 * So a face window is now a **UV mapping of the shell itself**. There is no
 * second surface to point the wrong way, sink into the crown's panel-seam
 * relief, or drift when the shell's shape is retuned. `hats.ts` paints the
 * hood's base colour as the texture's background and composites the face on
 * top; see `paintFaceOnFill`.
 *
 * `u` runs left→right across the wearer's view (so `phi = π − (u − ½)·2·halfX`,
 * because +x is screen right and `sin` runs the other way) and `v` runs
 * bottom→top to match a `CanvasTexture`'s default `flipY` — the same
 * parameterisation the patch used, so the face lands exactly where it did.
 *
 * **`yHi` must stay below the spec's `semiY`.** The rings fanning off the crown
 * pole all sit above the window, which is what lets them clamp harmlessly to
 * the texture's top border; a window reaching the pole would wrap the face
 * round it. `check:hood-face` asserts it.
 */
export interface HoodFaceWindow {
  /** Half-width of the window, in radians either side of the front. */
  readonly halfX: number;
  /** Bottom and top of the window, in the hood's frame. */
  readonly yLo: number;
  readonly yHi: number;
}

/**
 * Where a point on the hood lands in its face texture.
 *
 * Outside the window this returns UVs outside `[0, 1]`, which clamp to the
 * texture's edge — that is why {@link FACE_FILL_INSET} leaves a border of plain
 * base colour there, and why the whole rest of the hood comes out the right
 * flat colour from the same one texture.
 */
export function hoodFaceUv(win: HoodFaceWindow, phi: number, y: number): [number, number] {
  const span = 1 - 2 * FACE_FILL_INSET;
  const u = 0.5 - (phi - Math.PI) / (2 * win.halfX);
  const v = (y - win.yLo) / (win.yHi - win.yLo);
  return [FACE_FILL_INSET + span * u, FACE_FILL_INSET + span * v];
}

/** How far down from the button the hood's inner skin starts being drawn, as a share of its rings. */
const INNER_FROM = 0.45;

/** What a hood is cut to at every size but close up (`closeUp`, `core/detail.ts`). */
export const HOOD_PLAIN = { segments: 24, rings: 9 } as const;

/** {@link hoodShellGeometry}, with a cheaper cut of the same surface for when her head does not fill the screen. */
export function hoodShellLevels(spec: HoodShellSpec, face?: HoodFaceWindow): BufferGeometry {
  return closeUp(hoodShellGeometry(spec, face), hoodShellGeometry({ ...spec, ...HOOD_PLAIN }, face));
}

/**
 * One hood's shell. Origin is the hat anchor; head units throughout.
 *
 * Pass a {@link HoodFaceWindow} for a hood that carries a painted face, and the
 * outer and inner skins get `uv` coordinates mapping it. Pass nothing — the
 * Cheery Cap — and the geometry is exactly what it always was, vertex for
 * vertex, so a plain hood pays nothing for a feature it does not use.
 */
export function hoodShellGeometry(spec: HoodShellSpec, face?: HoodFaceWindow): BufferGeometry {
  const { depth, thick, panels, seamR, seamSharp, segments, rings } = spec;
  const { radiusAt } = hoodShellSampler(spec);
  const handover = Math.max(CAP_Y * spec.semiY, ...spec.hem);

  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] | null = face ? [] : null;

  /**
   * A UV that runs with azimuth cannot close on itself. If the ring wrapped
   * straight from the last column back to the first, that one quad would
   * interpolate `u` from one end of the texture to the other and smear a
   * squashed copy of the whole face down the back of the hood. So a faced hood
   * is built with one **extra column**, duplicating the first at `φ = 2π` with
   * its own `u` — the same seam split `SphereGeometry` has.
   */
  const columns = face ? segments + 1 : segments;

  // Two poles, not one shared vertex: the outer and inner skins meet there and
  // averaging their normals puts a pinprick of the wrong shade on the button.
  positions.push(0, spec.semiY, 0);
  positions.push(0, spec.semiY - thick * 0.3, 0);
  if (face && uvs) {
    // Above the window, so it clamps to the texture's plain top border — as
    // does every ring in the pole's fan. See `HoodFaceWindow`.
    uvs.push(...hoodFaceUv(face, Math.PI, spec.semiY));
    uvs.push(...hoodFaceUv(face, Math.PI, spec.semiY));
  }
  const OUTER_POLE = 0;
  const FIRST = 2;

  for (let i = 0; i < columns; i += 1) {
    const phi = (i / segments) * TAU;
    const bottom = hemAt(spec.hem, phi);
    // 1 at a seam, 0 in the middle of a panel. See `seamSharp`: raising that to
    // a power turns the broad lobe into a narrow crease without moving the
    // panels themselves, and leaves `seamSharp: 1` byte-identical to the `cos`
    // both critter hoods were approved with.
    const lobe = (1 + Math.cos(panels * phi)) / 2;
    const seam = seamSharp <= 1 ? Math.cos(panels * phi) : -(lobe ** seamSharp);
    for (let j = 1; j <= rings; j += 1) {
      const s = j / rings;
      const y =
        s <= CAP_SPLIT
          ? spec.semiY + (handover - spec.semiY) * (s / CAP_SPLIT)
          : handover + (bottom - handover) * ((s - CAP_SPLIT) / (1 - CAP_SPLIT));
      const amp = seamR * Math.min(1, s / 0.35);
      const r = radiusAt(y, phi) * (1 + amp * seam);
      // The profile's own normal in the (r, y) plane, by finite difference, so
      // the inner skin keeps an even wall thickness on the dome and the band
      // alike.
      const d = 0.005;
      const dr = (radiusAt(y + d, phi) - radiusAt(y - d, phi)) / (2 * d);
      const n = Math.hypot(1, dr);
      const wall = thick * (0.35 + 0.65 * Math.min(1, s / 0.3));
      positions.push(r * Math.sin(phi), y, -r * Math.cos(phi) * depth);
      const ri = r - wall / n;
      positions.push(ri * Math.sin(phi), y + (wall * dr) / n, -ri * Math.cos(phi) * depth);
      if (face && uvs) {
        // The inner skin takes its outer partner's UV rather than one of its
        // own. It faces *inward*, so it is only ever seen from inside the hood
        // where the wearer's head is; and sharing the UV keeps the hem rim —
        // which joins the two skins — from stretching the texture across its
        // own width.
        const uv = hoodFaceUv(face, phi, y);
        uvs.push(...uv, ...uv);
      }
    }
  }

  const vertex = (i: number, j: number, inner: boolean): number =>
    FIRST + (i * rings + (j - 1)) * 2 + (inner ? 1 : 0);

  for (let i = 0; i < segments; i += 1) {
    const k = face ? i + 1 : (i + 1) % segments;
    indices.push(OUTER_POLE, vertex(k, 1, false), vertex(i, 1, false));
    for (let j = 1; j < rings; j += 1) {
      const a = vertex(i, j, false);
      const b = vertex(i, j + 1, false);
      const c = vertex(k, j + 1, false);
      const d = vertex(k, j, false);
      indices.push(a, c, b, a, d, c);
      // The inner skin is seen only from under the hem.
      if (j < rings * INNER_FROM) continue;
      const e = vertex(i, j, true);
      const f = vertex(i, j + 1, true);
      const g = vertex(k, j + 1, true);
      const h = vertex(k, j, true);
      indices.push(e, f, g, e, g, h);
    }
    // The hem rim, joining the two skins. A hood is a painted wooden toy, not a
    // sheet of paper: the edge has to have a width.
    const o = vertex(i, rings, false);
    const oi = vertex(i, rings, true);
    const p = vertex(k, rings, false);
    const pi = vertex(k, rings, true);
    indices.push(o, pi, oi, o, p, pi);
  }

  const geometry = finish(positions, indices);
  if (uvs) {
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    weldSeam(geometry, (j, inner) => [vertex(0, j, inner), vertex(segments, j, inner)], rings);
  }
  return geometry;
}

/**
 * Averages the normals of the split seam's two copies.
 *
 * `computeVertexNormals` averages the faces touching each vertex, and each copy
 * of the seam column only touches the faces on its own side. Left alone, the
 * two halves of the hood meet at slightly different normals and the toon ramp
 * draws a band edge straight down the back of it — and the inverted-hull
 * outline splits along the same line, which is far more obvious. The seam is
 * geometrically continuous; its shading has to be too.
 */
function weldSeam(
  geometry: BufferGeometry,
  pair: (ring: number, inner: boolean) => [number, number],
  rings: number,
): void {
  const normal = geometry.getAttribute('normal') as BufferAttribute;
  for (let j = 1; j <= rings; j += 1) {
    for (const inner of [false, true]) {
      const [a, b] = pair(j, inner);
      const x = (normal.getX(a) + normal.getX(b)) / 2;
      const y = (normal.getY(a) + normal.getY(b)) / 2;
      const z = (normal.getZ(a) + normal.getZ(b)) / 2;
      const length = Math.hypot(x, y, z) || 1;
      normal.setXYZ(a, x / length, y / length, z / length);
      normal.setXYZ(b, x / length, y / length, z / length);
    }
  }
  normal.needsUpdate = true;
}

export interface HoodPeakSpec {
  /** Where the peak springs from, in the hood's frame. */
  readonly y: number;
  /** How far forward it reaches past the crown. */
  readonly length: number;
  /** How far round the hood it is sewn, in radians either side of front. */
  readonly arc: number;
  /** How far its tip dips below its root. */
  readonly drop: number;
  readonly thick: number;
  /** A little outward splay towards the tip, as a fraction. */
  readonly spread: number;
  /** How far inside the crown the peak's root is buried, as a fraction. */
  readonly inset: number;
}

/**
 * The peak.
 *
 * It projects **forward**, not radially. The obvious sweep — take the hem and
 * push every point out along its own radius — produces a sombrero: at ±60° off
 * the front the brim sticks straight out sideways and the hat ends up wider
 * than the child. A real peak reaches furthest at the centre and tapers to
 * nothing where it meets the crown, which is what `sqrt(1 - u²)` below is.
 *
 * Its root is buried `inset` inside the crown rather than sitting flush: flush
 * puts two coplanar surfaces together and leaves a z-fighting notch along the
 * whole join.
 */
export function hoodPeakGeometry(spec: HoodShellSpec, peak: HoodPeakSpec): BufferGeometry {
  const { radiusAt } = hoodShellSampler(spec);
  const rb = radiusAt(peak.y, 0) * peak.inset;
  const nu = 26;
  const nv = 7;
  const positions: number[] = [];
  const indices: number[] = [];

  const at = (u: number, v: number, dy: number): [number, number, number] => {
    const a = u * peak.arc;
    const proj = peak.length * Math.sqrt(Math.max(0, 1 - u * u));
    return [
      -rb * Math.sin(a) * (1 + peak.spread * v),
      peak.y - peak.drop * v * v + dy,
      rb * Math.cos(a) * spec.depth + proj * v,
    ];
  };

  for (const dy of [0, -peak.thick]) {
    for (let j = 0; j <= nv; j += 1) {
      for (let i = 0; i <= nu; i += 1) {
        positions.push(...at(-1 + (2 * i) / nu, j / nv, dy));
      }
    }
  }
  const stride = (nv + 1) * (nu + 1);
  const ix = (skin: number, j: number, i: number): number => skin * stride + j * (nu + 1) + i;
  for (let j = 0; j < nv; j += 1) {
    for (let i = 0; i < nu; i += 1) {
      indices.push(ix(0, j, i), ix(0, j + 1, i), ix(0, j + 1, i + 1));
      indices.push(ix(0, j, i), ix(0, j + 1, i + 1), ix(0, j, i + 1));
      indices.push(ix(1, j, i), ix(1, j + 1, i + 1), ix(1, j + 1, i));
      indices.push(ix(1, j, i), ix(1, j, i + 1), ix(1, j + 1, i + 1));
    }
  }
  // The rims: the tip, and the root where it disappears into the crown.
  for (let i = 0; i < nu; i += 1) {
    indices.push(ix(0, nv, i), ix(1, nv, i + 1), ix(0, nv, i + 1));
    indices.push(ix(0, nv, i), ix(1, nv, i), ix(1, nv, i + 1));
    indices.push(ix(0, 0, i), ix(0, 0, i + 1), ix(1, 0, i + 1));
    indices.push(ix(0, 0, i), ix(1, 0, i + 1), ix(1, 0, i));
  }
  return finish(positions, indices);
}

/** The peak's lining — the same surface again, a whisker under it. */
export function hoodPeakLiningGeometry(
  spec: HoodShellSpec,
  peak: HoodPeakSpec,
): BufferGeometry {
  const { radiusAt } = hoodShellSampler(spec);
  const rb = radiusAt(peak.y, 0) * peak.inset;
  const nu = 26;
  const nv = 7;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= nv; j += 1) {
    const v = j / nv;
    for (let i = 0; i <= nu; i += 1) {
      const u = -1 + (2 * i) / nu;
      const a = u * peak.arc;
      const proj = peak.length * Math.sqrt(Math.max(0, 1 - u * u));
      positions.push(
        -rb * Math.sin(a) * (1 + peak.spread * v) * 0.985,
        peak.y - peak.drop * v * v - peak.thick - 0.005,
        (rb * Math.cos(a) * spec.depth + proj * v) * 0.985,
      );
    }
  }
  for (let j = 0; j < nv; j += 1) {
    for (let i = 0; i < nu; i += 1) {
      const a = j * (nu + 1) + i;
      const b = (j + 1) * (nu + 1) + i;
      const c = (j + 1) * (nu + 1) + i + 1;
      const d = j * (nu + 1) + i + 1;
      indices.push(a, c, b, a, d, c);
    }
  }
  return finish(positions, indices);
}

/**
 * The hem roll — the cap's band, swept along the hood's own hem.
 *
 * A tube rather than a painted stripe, because it is the one part of a hat that
 * has to read from **behind**: the peak and the face say "hat" from the front,
 * and without this the back of a hood is an undifferentiated dome.
 */
export function hoodHemRollGeometry(spec: HoodShellSpec, roll: number): BufferGeometry {
  const { radiusAt, hem } = hoodShellSampler(spec);
  const segments = spec.segments;
  const ring = 10;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < segments; i += 1) {
    const phi = (i / segments) * TAU;
    const y = hem(phi) + roll * 0.35;
    const r = radiusAt(y, phi) - roll * 0.45;
    const cx = r * Math.sin(phi);
    const cz = -r * Math.cos(phi) * spec.depth;
    const nx = Math.sin(phi);
    const nz = -Math.cos(phi);
    for (let m = 0; m < ring; m += 1) {
      const th = (m / ring) * TAU;
      positions.push(
        cx + nx * Math.cos(th) * roll,
        y + Math.sin(th) * roll,
        cz + nz * Math.cos(th) * roll,
      );
    }
  }
  for (let i = 0; i < segments; i += 1) {
    const k = (i + 1) % segments;
    for (let m = 0; m < ring; m += 1) {
      const m2 = (m + 1) % ring;
      indices.push(i * ring + m, k * ring + m, k * ring + m2);
      indices.push(i * ring + m, k * ring + m2, i * ring + m2);
    }
  }
  return finish(positions, indices);
}

/**
 * The Cheery Cap's **panel seams** — six raised, rounded ridges running from
 * just below the crown button down to the hem, one down the centre of each
 * panel boundary. A real six-panel baseball cap is sewn from six curved
 * triangular panels that meet at a button on top; what actually reads as "six
 * panels" from a few metres away is not the panels themselves (a smooth dome
 * and a subtly-creased one look the same in flat toon shading) but the six
 * **seams**, so this hat gets them as their own raised geometry rather than
 * relying on `hoodShellGeometry`'s `seamR`/`seamSharp` relief alone — see
 * {@link CHEERY_HOOD}'s comment for why that relief, alone, was not enough:
 * on a plain, faceless hood it is a few millimetres of bump under a toon ramp
 * with only three or four bands, and it did not read as construction at all.
 *
 * Built the same way {@link hoodHemRollGeometry} sweeps the band: a tube whose
 * centreline sits on the shell's own surface (via {@link hoodShellSampler}),
 * lifted a hair proud of it so it does not z-fight. The difference is which
 * way it sweeps — the hem roll's tube runs *around* the shell at a fixed
 * height; a seam's runs *down* it at a fixed azimuth, so its cross-section is
 * built from the two **horizontal** basis vectors (radially outward, and
 * azimuthal-tangent) rather than the hem roll's (radially outward, vertical) —
 * correct because the path this tube follows is nearly vertical, so the plane
 * perpendicular to it at any point is (to the accuracy a decorative seam
 * needs) the horizontal plane.
 *
 * The six seams are troughs of `hoodShellGeometry`'s own `cos(panels·φ)`
 * relief, at `φ = π/panels + k·2π/panels` — see {@link CHEERY_HOOD}'s
 * `seamSharp`, which pulls the shell in slightly at exactly these azimuths, so
 * the ridge sits right at the crease it is meant to be sewn along rather than
 * floating over the middle of a panel.
 */
export interface HoodPanelSeamsSpec {
  /** Tube radius at the hem end, in head units. */
  readonly tube: number;
  /** How far above the surface the tube's centreline is lifted, as a fraction of radius. */
  readonly lift: number;
  /** Where the seams stop, short of the pole, as a fraction of `semiY` — the crown button covers the rest. */
  readonly topFrac: number;
}

export function hoodPanelSeamsGeometry(spec: HoodShellSpec, seam: HoodPanelSeamsSpec): BufferGeometry {
  const { radiusAt, hem } = hoodShellSampler(spec);
  const { panels, depth, semiY } = spec;
  const steps = 14;
  const ring = 8;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let p = 0; p < panels; p += 1) {
    // The troughs of `cos(panels·φ)` — see `hoodShellGeometry`'s `seam` — are
    // where consecutive panels actually meet.
    const phi = Math.PI / panels + p * (TAU / panels);
    const bottom = hem(phi);
    const top = semiY * seam.topFrac;
    const base = positions.length / 3;
    const nx = Math.sin(phi);
    const nz = -Math.cos(phi);
    const tx = Math.cos(phi);
    const tz = Math.sin(phi);
    for (let k = 0; k <= steps; k += 1) {
      const t = k / steps;
      const y = top + (bottom - top) * t;
      // Thinner near the button, fuller towards the band — a real sewn seam
      // is not a uniform bead, and this is also what lets the six converge
      // near the pole without visibly intersecting each other.
      const radius = seam.tube * (0.45 + 0.55 * t);
      const r = radiusAt(y, phi) * (1 + seam.lift);
      const cx = r * Math.sin(phi);
      const cz = -r * Math.cos(phi) * depth;
      for (let m = 0; m < ring; m += 1) {
        const th = (m / ring) * TAU;
        const ox = Math.cos(th) * radius;
        const oz = Math.sin(th) * radius;
        positions.push(cx + nx * ox + tx * oz, y, cz + nz * ox + tz * oz);
      }
    }
    for (let k = 0; k < steps; k += 1) {
      for (let m = 0; m < ring; m += 1) {
        const m2 = (m + 1) % ring;
        const a = base + k * ring + m;
        const b = base + (k + 1) * ring + m;
        const c = base + (k + 1) * ring + m2;
        const d = base + k * ring + m2;
        indices.push(a, b, c, a, c, d);
      }
    }
    // A small fan cap at the top so the button-end is not an open ring — the
    // bottom is left open, since it disappears into the hem roll and the band
    // painted below it.
    const apex = positions.length / 3;
    positions.push(radiusAt(top, phi) * (1 + seam.lift) * Math.sin(phi), top, -radiusAt(top, phi) * (1 + seam.lift) * Math.cos(phi) * depth);
    for (let m = 0; m < ring; m += 1) {
      const m2 = (m + 1) % ring;
      indices.push(apex, base + m, base + m2);
    }
  }
  return finish(positions, indices);
}

// -----------------------------------------------------------------------------
// `hoodPatchGeometry` and `hoodBibGeometry` used to live here: two little decal
// meshes floating a few millimetres off the shell, one carrying the face and
// one the bonnet's pale bib.
//
// **Both were wound inside out** (mean `normal · outward-radial` of −0.92 and
// −0.998), so both were back-face culled by their own `FrontSide` material and
// neither had ever been drawn in the running game. They are gone rather than
// fixed: a patch mesh has to be kept in step with the surface under it by hand
// — winding, stand-off distance, and the shell's own panel-seam relief all have
// to agree — and there was no reason for either to be a separate surface at
// all. The face and the bib are painted into the shell's own texture through
// {@link HoodFaceWindow}, and `hats.ts` draws the bib with `hoodFaceUv`.
//
// If you are about to add a third thing to the front of a hood, paint it into
// that texture too.
// -----------------------------------------------------------------------------

export interface PlushEarSpec {
  /** Half-width at the base. */
  readonly base: number;
  readonly length: number;
  /** Depth as a fraction of width. Below 1 the ear is a flattened paddle. */
  readonly flat: number;
  /** How far the ear bends over its length, in radians. Bends outward. */
  readonly curve: number;
  /** How much narrower the tip is than the base, 0–1. */
  readonly taper: number;
  /** Where along the ear the contrast tip starts, 0–1. */
  readonly split: number;
}

/**
 * A sewn plush ear, as two geometries: the shaft and its contrast tip.
 *
 * Swept along a **curving** axis rather than built from a cone, for two
 * reasons. A cone has a needle point and sharp is never cute
 * (ART_DIRECTION.md §4); and a real sewn ear flops — the curve is what stops
 * two of these reading as antennae. It is also deliberately *flatter* than the
 * creature's own round ear: this is appliqué, not anatomy, and the flattening
 * is most of what distinguishes a hat's ear from a head's.
 *
 * Authored in its own frame — up is `+y`, the bend goes towards `+x` — for the
 * caller to rotate and place. Mirror the left one by negating `x` and flipping
 * the winding, which {@link mirrorEar} does.
 */
export function plushEarGeometry(ear: PlushEarSpec): {
  shaft: BufferGeometry;
  tip: BufferGeometry;
} {
  const steps = 16;
  const ring = 14;
  const radius = (t: number): number => {
    const r = ear.base * (1 - ear.taper * t);
    // A rounded end rather than a flat cut. The cap starts late so the ear is
    // still fat almost all the way up.
    return t > 0.86 ? r * Math.sqrt(Math.max(0, 1 - ((t - 0.86) / 0.14) ** 2)) : r;
  };

  const axis: [number, number][] = [];
  const dirs: [number, number][] = [];
  let px = 0;
  let py = 0;
  for (let k = 0; k <= steps; k += 1) {
    const t = k / steps;
    const a = ear.curve * t * t;
    axis.push([px, py]);
    dirs.push([Math.sin(a), Math.cos(a)]);
    px += Math.sin(a) * (ear.length / steps);
    py += Math.cos(a) * (ear.length / steps);
  }

  const ringAt = (k: number): number[] => {
    const t = k / steps;
    const r = radius(t);
    const [dx, dy] = dirs[k] as [number, number];
    const [cx, cy] = axis[k] as [number, number];
    const out: number[] = [];
    for (let m = 0; m < ring; m += 1) {
      const th = (m / ring) * TAU;
      out.push(cx + dy * Math.cos(th) * r, cy - dx * Math.cos(th) * r, Math.sin(th) * r * ear.flat);
    }
    return out;
  };

  const build = (k0: number, k1: number): BufferGeometry => {
    const positions: number[] = [];
    const indices: number[] = [];
    for (let k = k0; k <= k1; k += 1) positions.push(...ringAt(k));
    const n = k1 - k0;
    for (let k = 0; k < n; k += 1) {
      for (let m = 0; m < ring; m += 1) {
        const m2 = (m + 1) % ring;
        const a = k * ring + m;
        const b = (k + 1) * ring + m;
        const c = (k + 1) * ring + m2;
        const d = k * ring + m2;
        indices.push(a, b, c, a, c, d);
      }
    }
    const [sx, sy] = axis[k0] as [number, number];
    const start = positions.length / 3;
    positions.push(sx, sy, 0);
    for (let m = 0; m < ring; m += 1) indices.push(start, (m + 1) % ring, m);
    const [ex, ey] = axis[k1] as [number, number];
    const end = positions.length / 3;
    positions.push(ex, ey, 0);
    for (let m = 0; m < ring; m += 1) indices.push(end, n * ring + m, n * ring + ((m + 1) % ring));
    return finish(positions, indices);
  };

  const split = Math.round(ear.split * steps);
  return { shaft: build(0, split), tip: build(split, steps) };
}

/**
 * Mirrors a geometry across X **and flips its winding**.
 *
 * Negating x alone turns every triangle inside out, and inside-out toon
 * geometry lights from the wrong side — the first pair of ears built this way
 * came out looking like they were made of shadow.
 */
export function mirrorEar(geometry: BufferGeometry): BufferGeometry {
  const mirrored = geometry.clone();
  const position = mirrored.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < position.count; i += 1) position.setX(i, -position.getX(i));
  position.needsUpdate = true;
  const index = mirrored.getIndex();
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const b = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, b);
    }
    index.needsUpdate = true;
  }
  mirrored.computeVertexNormals();
  return mirrored;
}

function finish(positions: number[], indices: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// -----------------------------------------------------------------------------
// The two hoods, as hem tables.
//
// Every number is a height in head units in the hood's frame — zero is the hat
// anchor, the crown of the wearer's skull — sampled every 15° from the back of
// the hood round to dead front. Read a row left to right and you are walking
// the hem from the nape to the middle of the brow.
//
// Two heights are load-bearing and were measured off the reference kid in the
// Blender build rather than picked:
//
//  - the **top of the eyes** is 0.28 below the anchor (−0.42 m). Every peak
//    here clears it by at least 0.15, which is the fix for "the peak sits too
//    low"; the front hem is deliberately much higher than the side hem so the
//    peak springs from a brow line rather than from the band.
//  - the **skull is still 0.43 wide** 0.34 below the anchor, which is where
//    the bonnet's earflaps reach. That is what `flareSide` is for.
// -----------------------------------------------------------------------------

/**
 * RiPika's cap: a neat six-panel plush snapback. Level round the sides so the
 * band grips, rising to a high brow that carries the face and the peak.
 */
export const RIPIKA_HOOD: HoodShellSpec = {
  ...HOOD_SHELL_DEFAULTS,
  shellR: 0.385,
  semiY: 0.335,
  semiLow: 0.66,
  depth: 1.04,
  panels: 6,
  seamR: 0.02,
  segments: 48,
  rings: 13,
  hem: [
    -0.2, -0.2, -0.198, -0.196, -0.193, -0.19, -0.186, -0.18, -0.172, -0.163, -0.155, -0.149,
    -0.147,
  ],
};

/**
 * Trilla's bonnet: rounder, softer and lower than the cap, with a deep lobe at
 * ±90° that hangs beside the wearer's ears. Trilla has no ears of its own, so
 * the flaps are what carry the silhouette — and they are the reason this
 * surface is parametric rather than a stack of blobs.
 */
export const TRILLA_HOOD: HoodShellSpec = {
  ...HOOD_SHELL_DEFAULTS,
  shellR: 0.42,
  semiY: 0.3,
  semiLow: 0.95,
  depth: 1.0,
  flareSide: 0.19,
  flareSpan: 0.28,
  panels: 8,
  seamR: 0.01,
  segments: 52,
  rings: 16,
  hem: [
    -0.222, -0.23, -0.248, -0.276, -0.318, -0.352, -0.362, -0.33, -0.262, -0.2, -0.166, -0.146,
    -0.14,
  ],
};

/**
 * The Cheery Cap — the plain one, and the reason this file is not just about
 * critters.
 *
 * It was the last hat still made the old way: a squashed sphere with a
 * half-cylinder disc glued on the front as a "peak". Same diagnosis as the two
 * hoods (no crown structure, no seams, no band, the peak fused into the dome),
 * with none of the animal theme to distract from it — so it gets the same
 * anatomy, and nothing else. No face, no ears. **This is the baseline every
 * cap-shaped hat in the park is measured against**, so it is deliberately
 * generic, and every departure from the RiPika cap below is a considered one:
 *
 * - **A shallower crown** (`semiY` 0.245 against the RiPika cap's 0.335). That
 *   cap's tall dome is paid for by the ears standing on it; with nothing up
 *   there a dome that tall reads as a bonnet. A cap is wider than it is tall.
 * - **Straighter sides** (`semiLow` 0.92 against 0.66), so the crown does not
 *   overhang its own band. The bulge is what made the first pass look like a
 *   mushroom, and at `0.92` the band still lands within 3 mm of the skull's own
 *   width at that height, so it grips exactly as before.
 * - **Creased seams** rather than lobes (`seamSharp`), because the six panels
 *   are the only structure this hat has.
 *
 * The hem is nearly level — a cap's sweatband is — rising only 0.037 towards
 * the brow, which is what keeps the peak clear of the wearer's eyes.
 */
export const CHEERY_HOOD: HoodShellSpec = {
  ...HOOD_SHELL_DEFAULTS,
  shellR: 0.385,
  semiY: 0.245,
  semiLow: 0.92,
  depth: 1.06,
  panels: 6,
  seamR: 0.045,
  seamSharp: 6,
  segments: 64,
  rings: 14,
  hem: [
    -0.205, -0.205, -0.204, -0.202, -0.2, -0.197, -0.193, -0.188, -0.182, -0.177, -0.172, -0.169,
    -0.168,
  ],
};

/**
 * The Cheery Cap's peak.
 *
 * `arc` and `inset` are the two that were tuned by eye and are worth keeping.
 * The RiPika cap's peak wraps 60° either side of the front with its root only
 * just inside the crown, and that is fine *there* because the painted face
 * covers the wrap. On a bare crown the same peak reads as a bowl the cap is
 * sitting in — from the game's own 38° camera it swept right round the front
 * and stopped looking like a peak at all. Pulling the arc in to 50° and burying
 * the root deeper (`inset` 0.84) hides the flanks inside the crown, so only the
 * part that is actually a bill comes out.
 *
 * `length` is up to 0.165 to buy back the forward reach the deeper inset costs;
 * peak-to-crown still lands on the reference's 0.39 ratio, and `check:hat-fit`
 * measures the whole hat at 1.09× the bare head against its 1.15 limit.
 */
export const CHEERY_PEAK: HoodPeakSpec = {
  y: -0.086,
  length: 0.165,
  arc: 0.88,
  drop: 0.05,
  thick: 0.036,
  spread: 0.1,
  inset: 0.84,
};

export const RIPIKA_PEAK: HoodPeakSpec = {
  y: -0.086,
  length: 0.145,
  arc: 1.05,
  drop: 0.055,
  thick: 0.038,
  spread: 0.1,
  inset: 0.9,
};

/**
 * Trilla's brim.
 *
 * `y` is 0.028 higher than the hem it springs from *and* than the first version
 * of it, for a reason worth writing down: at −0.128 the whole peak sat inside
 * the hem roll's tube (the roll spans ±0.036 about −0.127) and simply could not
 * be seen. A brim has to clear its own band.
 */
export const TRILLA_PEAK: HoodPeakSpec = {
  y: -0.1,
  length: 0.14,
  arc: 0.8,
  drop: 0.038,
  thick: 0.034,
  spread: 0.1,
  inset: 0.88,
};
