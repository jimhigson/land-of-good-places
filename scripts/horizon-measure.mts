/**
 * **Horizon measurement — how much of what passes the frustum is behind the
 * planet's curve?** A measurement, not a check: nothing here culls anything.
 *
 * Drives a **production build** headless (`vite build`, `vite preview`), reads
 * the scene and camera the game's main pass really draws with, and — with the
 * planet as an exact sphere — asks, for every triangle three.js would submit
 * after its own frustum culling:
 *
 * - **(a) per item**: an item (one instance of an `InstancedMesh`, one crowd
 *   child, one plain mesh) is hidden iff *every* vertex of it is below the
 *   horizon;
 * - **(b) per triangle**: a triangle is hidden iff all three of its vertices
 *   are (the upper bound).
 *
 * "Below the horizon" for a vertex P, camera E, centre C, radius R: the segment
 * E→P passes through the sphere. Two forms are reported, because they differ
 * on purpose:
 *
 * - **curve** (the headline): P is first lifted to the surface if it is under
 *   it, then the segment must dip *inside* the sphere strictly between E and P.
 *   This is the line of sight over the curve of the ball.
 * - **naive**: the segment touches the sphere's interior anywhere, endpoint
 *   included — so a vertex a few centimetres under the sphere next to her
 *   reads hidden. That is buried geometry, not horizon, and the terrain is not
 *   the sphere, so a culler must not use it. Reported only to show the gap.
 *
 * No hook into the game: three.js announces every renderer to
 * `window.__THREE_DEVTOOLS__`, so an init script listens for them, wraps
 * `render`, and freezes `requestAnimationFrame` straight after a main pass —
 * the scene is then exactly as that pass drew it.
 *
 * The planet radius is a parameter because the page cannot be asked for it:
 * pass the one the build was made with, and the ground-mesh control below
 * prints how far the drawn ground sits from that sphere, so a mismatch shows.
 *
 * ```
 * GROUND_SPHERE_RADIUS = 198 in src/core/constants.ts (local, for the 0.9× planet), then
 * pnpm exec vite build --outDir /tmp/dist198
 * pnpm exec vite preview --outDir /tmp/dist198 --port 5987 --strictPort
 * node scripts/horizon-measure.mts --url http://127.0.0.1:5987 --radius 198 --out /tmp/hz --mode measure
 * ```
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i]!.replace(/^--/, ''), process.argv[i + 1] ?? '');
const BASE = args.get('url') ?? 'http://127.0.0.1:5987';
const RADIUS = Number(args.get('radius') ?? '198');
const OUT = args.get('out') ?? '/tmp/hz';
const MODE = args.get('mode') ?? 'measure';
const SEED = args.get('seed') ?? '5';
const ONLY = args.get('only');
const QUERY = args.get('query') ?? '';
const SAMPLE_MS = Number(args.get('sample-ms') ?? '3000');
mkdirSync(OUT, { recursive: true });

/** A spot: where she stands, which way she faces, and whether she is walking when the frame is taken. */
interface Spot {
  name: string;
  x: number;
  z: number;
  facing: number;
  walkMs?: number;
  overlay?: boolean;
}
const SPOTS: Spot[] = JSON.parse(args.get('spots') ?? '[]');

/** Installed before any page script: catches renderers, records each frame's passes, and can freeze the loop. */
function pageHooks(): void {
  const w = window as Any;
  const hz: Any = (w.__hz = { frozen: false, freezeReq: false, measureReq: null, measured: null, held: [], frame: [], frameT: -1, main: null, mains: 0, renderers: [], gpu: { on: false, ext: null, gl: null, active: null, pending: [], ms: [] } });
  const dev = new EventTarget();
  dev.addEventListener('observe', (e: Any) => {
    const r = e.detail;
    if (!r || !r.isWebGLRenderer) return;
    hz.renderers.push(r);
    const original = r.render;
    r.__hzOriginalRender = original;
    r.render = function (scene: Any, camera: Any) {
      const g = hz.gpu;
      const isMain = r.getRenderTarget() === null && camera.isPerspectiveCamera && scene.isScene && scene.children.length >= 20;
      // GPU time: one TIME_ELAPSED query from the frame's first draw to the end of its main pass (shadow pass inside it).
      if (g.on && !hz.frozen && g.active === null && g.gl === r.getContext()) {
        g.active = g.gl.createQuery();
        g.gl.beginQuery(g.ext.TIME_ELAPSED_EXT, g.active);
      }
      const result = original.call(this, scene, camera);
      if (hz.frozen) return result;
      const call = { renderer: r, scene, camera };
      hz.frame.push(call);
      if (isMain) {
        if (g.active !== null && g.gl === r.getContext()) {
          g.gl.endQuery(g.ext.TIME_ELAPSED_EXT);
          g.pending.push(g.active);
          g.active = null;
        }
        hz.main = { ...call, before: hz.frame.slice(0, -1) };
        hz.mains += 1;
        // Measured inside the pass: whatever the game swapped in for it is still in place.
        if (hz.measureReq) {
          hz.measured = w.__hzMeasure(hz.measureReq);
          hz.measureReq = null;
        }
        if (hz.freezeReq) {
          hz.freezeReq = false;
          hz.frozen = true;
        }
      }
      return result;
    };
  });
  w.__THREE_DEVTOOLS__ = dev;
  hz.gpuStart = () => {
    const r = hz.main?.renderer;
    if (!r) return 'no renderer';
    const gl = r.getContext();
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return 'no EXT_disjoint_timer_query_webgl2';
    Object.assign(hz.gpu, { on: true, ext, gl, ms: [], pending: [] });
    return 'ok';
  };
  hz.gpuPoll = () => {
    const g = hz.gpu;
    if (!g.on) return;
    const gl = g.gl;
    while (g.pending.length > 0) {
      const q = g.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const disjoint = gl.getParameter(g.ext.GPU_DISJOINT_EXT);
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
      if (!disjoint) g.ms.push(ns / 1e6);
      gl.deleteQuery(q);
      g.pending.shift();
    }
  };
  const raf = w.requestAnimationFrame.bind(w);
  w.requestAnimationFrame = (cb: Any) =>
    raf((t: number) => {
      if (hz.frozen) {
        hz.held.push(cb);
        return;
      }
      if (t !== hz.frameT) {
        hz.frameT = t;
        hz.frame = [];
        hz.gpuPoll();
      }
      cb(t);
    });
  hz.resume = () => {
    hz.frozen = false;
    const held = hz.held;
    hz.held = [];
    for (const cb of held) w.requestAnimationFrame(cb);
  };
}

/**
 * Runs in the page, on the frozen frame. Walks the main pass's scene exactly
 * as three's `projectObject` does, counts the triangles three would submit,
 * and runs the horizon test per item and per triangle for every sphere in
 * `spheres`. Self-contained: everything three it needs comes off the objects.
 */
function measureInPage(opts: Any): Any {
  const w = window as Any;
  const hz = w.__hz;
  const { scene, camera, renderer } = hz.main;
  const spheres: { label: string; R: number; cy: number }[] = opts.spheres;
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  const Matrix4 = camera.matrixWorld.constructor;
  const Vector3 = camera.position.constructor;

  // --- three's frustum, extracted as Frustum.setFromProjectionMatrix does.
  const pv = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
  const me = pv;
  const planes = [
    [me[3] - me[0], me[7] - me[4], me[11] - me[8], me[15] - me[12]],
    [me[3] + me[0], me[7] + me[4], me[11] + me[8], me[15] + me[12]],
    [me[3] + me[1], me[7] + me[5], me[11] + me[9], me[15] + me[13]],
    [me[3] - me[1], me[7] - me[5], me[11] - me[9], me[15] - me[13]],
    [me[3] - me[2], me[7] - me[6], me[11] - me[10], me[15] - me[14]],
    [me[3] + me[2], me[7] + me[6], me[11] + me[10], me[15] + me[14]],
  ].map(([a, b, c, d]) => {
    const l = Math.hypot(a, b, c);
    return [a / l, b / l, c / l, d / l];
  });
  const sphereIn = (s: Any, m: Any): boolean => {
    const e = m.elements;
    const cx = e[0] * s.center.x + e[4] * s.center.y + e[8] * s.center.z + e[12];
    const cy = e[1] * s.center.x + e[5] * s.center.y + e[9] * s.center.z + e[13];
    const cz = e[2] * s.center.x + e[6] * s.center.y + e[10] * s.center.z + e[14];
    const sx = e[0] * e[0] + e[1] * e[1] + e[2] * e[2];
    const sy = e[4] * e[4] + e[5] * e[5] + e[6] * e[6];
    const sz = e[8] * e[8] + e[9] * e[9] + e[10] * e[10];
    const r = s.radius * Math.sqrt(Math.max(sx, sy, sz));
    for (const [a, b, c, d] of planes) if (a * cx + b * cy + c * cz + d < -r) return false;
    return true;
  };

  const nameOf = (o: Any): string => {
    const parts: string[] = [];
    for (let n = o; n && n !== scene; n = n.parent) parts.push(n.name || n.type);
    return parts.reverse().join('/');
  };

  // --- the walk: projectObject, for Mesh and Sprite (lines and points draw no triangles).
  const drawn: Any[] = [];
  const walk = (o: Any): void => {
    if (o.visible === false) return;
    if ((o.layers.mask & camera.layers.mask) !== 0) {
      if (o.isSprite) {
        if (!o.frustumCulled || sphereIn({ center: { x: 0, y: 0, z: 0 }, radius: Math.SQRT1_2 }, o.matrixWorld)) {
          if (o.material.visible) drawn.push(o);
        }
      } else if (o.isMesh) {
        let ok = true;
        if (o.frustumCulled) {
          if (o.boundingSphere !== undefined) {
            if (o.boundingSphere === null) o.computeBoundingSphere();
            ok = sphereIn(o.boundingSphere, o.matrixWorld);
          } else {
            if (o.geometry.boundingSphere === null) o.geometry.computeBoundingSphere();
            ok = sphereIn(o.geometry.boundingSphere, o.matrixWorld);
          }
        }
        if (ok) drawn.push(o);
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(scene);

  // --- what three submits: triangle index ranges per drawn mesh, and instances.
  const rangesOf = (o: Any): number[][] => {
    const g = o.geometry;
    const index = g.index;
    const position = g.attributes.position;
    if (!position) return [];
    const dataCount = index !== null ? index.count : position.count;
    const rs = g.drawRange.start;
    const re = Math.min(dataCount, g.drawRange.start + g.drawRange.count);
    const out: number[][] = [];
    const pushRange = (material: Any, s: number, e: number) => {
      if (!material || material.visible === false || material.wireframe === true) return;
      const a = Math.max(s, rs, 0);
      const b = Math.min(e, re, dataCount);
      if (b > a) out.push([a, b - ((b - a) % 3)]);
    };
    if (o.isSprite) return [[0, 6]];
    if (Array.isArray(o.material)) {
      for (const group of g.groups) pushRange(o.material[group.materialIndex], group.start, group.start + group.count);
    } else {
      // A single material over a grouped geometry draws the whole draw range.
      pushRange(o.material, 0, Infinity);
    }
    return out;
  };
  const instancesOf = (o: Any): number => {
    if (o.isInstancedMesh) return o.count;
    if (o.geometry.isInstancedBufferGeometry) return Math.min(o.geometry.instanceCount, o.geometry._maxInstanceCount ?? Infinity);
    return 1;
  };

  // --- category of an object, by its name path.
  const RULES: [string, RegExp][] = opts.rules.map(([k, s]: [string, string]) => [k, new RegExp(s, 'i')]);
  const categoryOf = (path: string): string => {
    for (const [k, re] of RULES) if (re.test(path)) return k;
    return 'other';
  };
  const isCrowd = (path: string): boolean => new RegExp(opts.crowd, 'i').test(path);

  // --- local vertex positions, cached per geometry.
  const localCache = new Map<Any, Float32Array>();
  const localOf = (g: Any): Float32Array => {
    let a = localCache.get(g);
    if (a) return a;
    const p = g.attributes.position;
    a = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 1) {
      a[i * 3] = p.getX(i);
      a[i * 3 + 1] = p.getY(i);
      a[i * 3 + 2] = p.getZ(i);
    }
    localCache.set(g, a);
    return a;
  };

  const E = new Vector3().setFromMatrixPosition(camera.matrixWorld);
  const dir = new Vector3();
  camera.getWorldDirection(dir);

  // Per sphere: flags bit0 = curve-hidden, bit1 = naive-hidden.
  const flagFor = (S: { R: number; cy: number }) => {
    const R = S.R;
    const R2 = R * R * (1 - 1e-9);
    const fx = E.x, fy = E.y - S.cy, fz = E.z;
    return (px: number, py: number, pz: number): number => {
      // naive: closest approach of E→P to C, t clamped to [0, 1].
      let dx = px - E.x, dy = py - E.y, dz = pz - E.z;
      let dd = dx * dx + dy * dy + dz * dz;
      let t = dd > 0 ? -(fx * dx + fy * dy + fz * dz) / dd : 0;
      let tc = t < 0 ? 0 : t > 1 ? 1 : t;
      let qx = fx + tc * dx, qy = fy + tc * dy, qz = fz + tc * dz;
      const naive = qx * qx + qy * qy + qz * qz < R2 ? 2 : 0;
      // curve: lift P to the surface if under it, then the dip must be strictly inside the segment.
      const ox = px, oy = py - S.cy, oz = pz;
      const rp = Math.sqrt(ox * ox + oy * oy + oz * oz);
      let lx = px, ly = py, lz = pz;
      if (rp < R && rp > 0) {
        const k = R / rp;
        lx = ox * k;
        ly = oy * k + S.cy;
        lz = oz * k;
      }
      dx = lx - E.x; dy = ly - E.y; dz = lz - E.z;
      dd = dx * dx + dy * dy + dz * dz;
      t = dd > 0 ? -(fx * dx + fy * dy + fz * dz) / dd : 0;
      let curve = 0;
      if (t > 0 && t < 1) {
        qx = fx + t * dx; qy = fy + t * dy; qz = fz + t * dz;
        if (qx * qx + qy * qy + qz * qz < R2) curve = 1;
      }
      return curve | naive;
    };
  };
  const tests = spheres.map(flagFor);

  const m = new Matrix4();
  const inst = new Matrix4();
  const zeroInstance = (e: Any): boolean => e[0] === 0 && e[1] === 0 && e[2] === 0 && e[4] === 0 && e[5] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0 && e[10] === 0;

  // Result accumulators per sphere.
  const blank = () => ({ itemAon: 0, itemsHiddenOn: 0, itemOnTris: 0, triBon: 0, triOn: 0, itemA: 0, itemAnaive: 0, triB: 0, triBnaive: 0, byCatA: {} as Any, byCatB: {} as Any, items: 0, itemsHidden: 0 });
  const acc = spheres.map(blank);
  const drawnByCat: Any = {};
  let drawnTris = 0;
  let drawCalls = 0;
  const perObject: Any[] = [];
  const crowdParts: Any[] = []; // instance-level records, grouped into children afterwards
  // Overlay bookkeeping, for the first sphere only: which items are curve-hidden.
  const overlay: Any[] = [];
  // Controls: nearest item, farthest low hidden item.
  const itemProbe: Any[] = [];
  const add = (o: Any, k: string, n: number) => (o[k] = (o[k] ?? 0) + n);

  for (const o of drawn) {
    const path = nameOf(o);
    const cat = categoryOf(path);
    const ranges = rangesOf(o);
    let triPer = 0;
    for (const [a, b] of ranges) triPer += (b - a) / 3;
    const nInst = instancesOf(o);
    if (triPer === 0 || nInst === 0) continue;
    drawCalls += ranges.length;
    const total = triPer * nInst;
    drawnTris += total;
    add(drawnByCat, cat, total);
    const crowd = o.isInstancedMesh && isCrowd(path);
    const rec0: Any = { path, cat, type: o.type, tris: triPer, instances: nInst, total, crowd, hidA: 0, hidB: 0 };
    perObject.push(rec0);
    if (o.isSprite) {
      // Two triangles round its centre: tested by its centre and its four corners (scale only, no rotation).
      const c = new Vector3().setFromMatrixPosition(o.matrixWorld);
      const sx = o.scale.x / 2, sy = o.scale.y / 2;
      const pts = [[0, 0], [-sx, -sy], [sx, -sy], [sx, sy], [-sx, sy]].map(([u, v]) => [c.x + u, c.y + v, c.z]);
      tests.forEach((test, si) => {
        let all = 3;
        for (const p of pts) all &= test(p[0]!, p[1]!, p[2]!);
        const A = acc[si]!;
        A.items += 1;
        if (all & 1) { A.itemA += 2; A.triB += 2; A.itemsHidden += 1; add(A.byCatA, cat, 2); add(A.byCatB, cat, 2); }
        if (all & 2) { A.itemAnaive += 2; A.triBnaive += 2; }
      });
      continue;
    }
    const g = o.geometry;
    const local = localOf(g);
    const index = g.index ? g.index.array : null;
    const vCount = local.length / 3;
    const flags = new Uint8Array(vCount);
    const outcode = new Uint8Array(vCount);
    const world = new Float32Array(vCount * 3);
    for (let i = 0; i < nInst; i += 1) {
      if (o.isInstancedMesh) {
        inst.fromArray(o.instanceMatrix.array, i * 16);
        if (zeroInstance(inst.elements)) {
          // Submitted, but drawn as nothing: counted as drawn, and as hidden by neither test.
          continue;
        }
        m.multiplyMatrices(o.matrixWorld, inst);
      } else {
        m.copy(o.matrixWorld);
      }
      const e = m.elements;
      if (o.isSkinnedMesh || (o.morphTargetInfluences && o.morphTargetInfluences.some((x: number) => x !== 0))) {
        const v = new Vector3();
        for (let k = 0; k < vCount; k += 1) {
          o.getVertexPosition(k, v);
          v.applyMatrix4(o.matrixWorld);
          world[k * 3] = v.x; world[k * 3 + 1] = v.y; world[k * 3 + 2] = v.z;
        }
      } else {
        for (let k = 0; k < vCount; k += 1) {
          const x = local[k * 3]!, y = local[k * 3 + 1]!, z = local[k * 3 + 2]!;
          world[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
          world[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          world[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
      }
      // Which frustum planes each vertex is outside of: a triangle (or item) is off the screen iff all its vertices share one.
      let itemOut = 63;
      for (let k = 0; k < vCount; k += 1) {
        let oc = 0;
        const x = world[k * 3]!, y = world[k * 3 + 1]!, z = world[k * 3 + 2]!;
        for (let pi = 0; pi < 6; pi += 1) {
          const pl = planes[pi]!;
          if (pl[0] * x + pl[1] * y + pl[2] * z + pl[3] < 0) oc |= 1 << pi;
        }
        outcode[k] = oc;
      }
      // Item-level geometry for the probes and the crowd's grouping: centroid, top altitude, distance.
      let cxs = 0, cys = 0, czs = 0, n = 0, maxAlt = -Infinity, minDist = Infinity;
      for (let si = 0; si < tests.length; si += 1) {
        const test = tests[si]!;
        for (let k = 0; k < vCount; k += 1) flags[k] = test(world[k * 3]!, world[k * 3 + 1]!, world[k * 3 + 2]!);
        let itemAll = 3;
        let triHidden = 0, triHiddenNaive = 0, triHiddenOn = 0, triOn = 0;
        for (const [a, b] of ranges) {
          for (let t = a; t < b; t += 3) {
            const i0 = index ? index[t] : t, i1 = index ? index[t + 1] : t + 1, i2 = index ? index[t + 2] : t + 2;
            const f = flags[i0] & flags[i1] & flags[i2];
            const off = outcode[i0] & outcode[i1] & outcode[i2];
            if (si === 0) itemOut &= outcode[i0] & outcode[i1] & outcode[i2];
            itemAll &= f;
            if (f & 1) triHidden += 1;
            if (f & 1 && !off) triHiddenOn += 1;
            if (!off) triOn += 1;
            if (f & 2) triHiddenNaive += 1;
            if (si === 0) {
              for (const vi of [i0, i1, i2]) {
                const px = world[vi * 3]!, py = world[vi * 3 + 1]!, pz = world[vi * 3 + 2]!;
                cxs += px; cys += py; czs += pz; n += 1;
                const alt = Math.hypot(px, py - spheres[0]!.cy, pz) - spheres[0]!.R;
                if (alt > maxAlt) maxAlt = alt;
                const dist = Math.hypot(px - E.x, py - E.y, pz - E.z);
                if (dist < minDist) minDist = dist;
              }
            }
          }
        }
        const A = acc[si]!;
        if (si === 0) {
          rec0.hidB += triHidden;
          if (!crowd && itemAll & 1) rec0.hidA += triPer;
        }
        A.triB += triHidden;
        A.triBon += triHiddenOn;
        A.triOn += triOn;
        A.triBnaive += triHiddenNaive;
        add(A.byCatB, cat, triHidden);
        if (crowd) {
          // grouped into children below
        } else {
          A.items += 1;
          if (itemAll & 1) { A.itemA += triPer; A.itemsHidden += 1; add(A.byCatA, cat, triPer); if (itemOut === 0) { A.itemAon += triPer; A.itemsHiddenOn += 1; } }
          if (itemOut === 0) A.itemOnTris += triPer;
          if (itemAll & 2) A.itemAnaive += triPer;
        }
        if (crowd) {
          let rec = crowdParts.find((r: Any) => r.o === o && r.i === i);
          if (!rec) {
            rec = { o, i, tris: triPer, cat, hidden: [] as number[], c: [cxs / n, cys / n, czs / n] };
            crowdParts.push(rec);
          }
          rec.hidden[si] = itemAll;
        }
        if (si === 0) {
          const item = { path, cat, instance: o.isInstancedMesh ? i : -1, tris: triPer, centre: [cxs / n, cys / n, czs / n], topAltitude: maxAlt, nearest: minDist, hidden: itemAll };
          itemProbe.push(item);
          if (itemAll & 1) overlay.push({ o, i: o.isInstancedMesh ? i : -1, crowd });
        }
      }
    }
  }

  // --- the crowd: one item per child. Parts are joined into a child when their centres sit within 0.45 m across the ground.
  const parent = crowdParts.map((_: Any, i: number) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let a = 0; a < crowdParts.length; a += 1) {
    for (let b = a + 1; b < crowdParts.length; b += 1) {
      const p = crowdParts[a].c, q = crowdParts[b].c;
      if (Math.hypot(p[0] - q[0], p[2] - q[2]) < 0.45 && Math.abs(p[1] - q[1]) < 2) parent[find(a)] = find(b);
    }
  }
  const children = new Map<number, Any[]>();
  crowdParts.forEach((r: Any, i: number) => {
    const k = find(i);
    if (!children.has(k)) children.set(k, []);
    children.get(k)!.push(r);
  });
  spheres.forEach((_s, si) => {
    const A = acc[si]!;
    for (const parts of children.values()) {
      A.items += 1;
      let all = 3;
      let tris = 0;
      for (const r of parts) { all &= r.hidden[si]; tris += r.tris; }
      if (all & 1) { A.itemA += tris; A.itemsHidden += 1; add(A.byCatA, 'crowd', tris); }
      if (all & 2) A.itemAnaive += tris;
    }
  });

  hz.overlay = overlay;
  // The boundary wall's reach on each bearing (0 = +Z, 90 = +X), to place spots by.
  const boundary: Any = {};
  if (opts.boundary) {
    scene.traverse((o: Any) => {
      if (!o.isMesh || !/boundary-wall/.test(nameOf(o))) return;
      const local = localOf(o.geometry);
      const n = o.isInstancedMesh ? o.count : 1;
      for (let i = 0; i < n; i += 1) {
        if (o.isInstancedMesh) { inst.fromArray(o.instanceMatrix.array, i * 16); m.multiplyMatrices(o.matrixWorld, inst); } else m.copy(o.matrixWorld);
        const e = m.elements;
        for (let k = 0; k < local.length; k += 3) {
          const x = local[k]!, y = local[k + 1]!, z = local[k + 2]!;
          const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
          const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
          const b = Math.round(((Math.atan2(wx, wz) * 180) / Math.PI + 360) % 360 / 15) * 15 % 360;
          const d = Math.hypot(wx, wz);
          boundary[b] = Math.min(boundary[b] ?? Infinity, d);
        }
      }
    });
  }
  const alt = (S: Any) => Math.hypot(E.x, E.y - S.cy, E.z) - S.R;
  perObject.sort((a: Any, b: Any) => b.total - a.total);
  // Probes: nearest item; farthest-down item hidden (low top altitude, far away).
  const near = itemProbe.reduce((best: Any, it: Any) => (best && best.nearest <= it.nearest ? best : it), null);
  const hiddenLow = itemProbe.filter((it: Any) => it.hidden & 1).sort((a: Any, b: Any) => a.topAltitude - b.topAltitude || b.nearest - a.nearest);
  return {
    camera: {
      position: [E.x, E.y, E.z],
      direction: [dir.x, dir.y, dir.z],
      fov: camera.fov,
      aspect: camera.aspect,
      near: camera.near,
      far: camera.far,
      altitude: spheres.map((S) => alt(S)),
    },
    drawnTris,
    drawCalls,
    boundary,
    drawnObjects: drawn.length,
    drawnByCat,
    crowdParts: crowdParts.length,
    crowdChildren: children.size,
    spheres: spheres.map((S, si) => ({ ...S, ...acc[si] })),
    top: opts.dumpTop ? perObject.slice(0, opts.dumpTop) : undefined,
    topHidden: [...perObject].sort((a: Any, b: Any) => b.hidB - a.hidB).filter((x: Any) => x.hidB > 0).slice(0, 15).map((x: Any) => ({ path: x.path, cat: x.cat, instances: x.instances, total: x.total, hidA: x.hidA, hidB: x.hidB })),
    probes: {
      nearest: near,
      hiddenLowest: hiddenLow.slice(0, 3),
      hiddenCount: hiddenLow.length,
      items: itemProbe.length,
    },
    info: (() => {
      // Control: three's own count of the same frame, shadow pass held off.
      const sm = renderer.shadowMap;
      const auto = sm.autoUpdate, needs = sm.needsUpdate;
      sm.autoUpdate = false;
      sm.needsUpdate = false;
      const autoReset = renderer.info.autoReset;
      renderer.info.autoReset = true;
      renderer.__hzOriginalRender.call(renderer, scene, camera);
      const r = { triangles: renderer.info.render.triangles, calls: renderer.info.render.calls };
      sm.autoUpdate = auto;
      sm.needsUpdate = needs;
      renderer.info.autoReset = autoReset;
      return r;
    })(),
  };
}

/**
 * Runs in the page: draws the frozen frame again with every curve-hidden item
 * in flat red. `xray` draws the red over everything (depth test off), so it
 * shows *where* the hidden items are; without it the red is depth-tested and
 * the ground should cover it. `lift` raises the camera that many metres along
 * the local up and turns it to face the hidden items' centroid.
 */
function overlayInPage(opts: { xray: boolean; lift: number; cy: number; none?: boolean; turn?: boolean; fov?: number }): Any {
  const w = window as Any;
  const hz = w.__hz;
  const { scene, camera, renderer, before } = hz.main;
  const render = (s: Any, c: Any) => renderer.__hzOriginalRender.call(renderer, s, c);
  // The plain Mesh class: the commonest constructor among non-instanced, non-skinned meshes.
  let BasicCtor: Any = null;
  const ctorCount = new Map<Any, number>();
  scene.traverse((o: Any) => {
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh) ctorCount.set(o.constructor, (ctorCount.get(o.constructor) ?? 0) + 1);
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const mat of mats) if (mat.type === 'MeshBasicMaterial' && !BasicCtor) BasicCtor = mat.constructor;
  });
  const MeshCtor = [...ctorCount.entries()].sort((x, y) => y[1] - x[1])[0]![0];
  const red = new BasicCtor({ color: 0xff0000, fog: false, depthTest: !opts.xray, depthWrite: !opts.xray, side: 2 });
  red.depthFunc = 3; // LessEqualDepth: a red copy at the same depth as the original still wins.
  const overlayScene = new scene.constructor();
  const M = camera.matrixWorld.constructor;
  const tmp = new M();
  // One plain mesh per hidden item, at the item's world matrix (instance matrices folded in).
  for (const item of opts.none ? [] : hz.overlay) {
    const mesh = new MeshCtor(item.o.geometry, red);
    mesh.matrixAutoUpdate = false;
    if (item.i < 0) mesh.matrix.copy(item.o.matrixWorld);
    else {
      tmp.fromArray(item.o.instanceMatrix.array, item.i * 16);
      mesh.matrix.multiplyMatrices(item.o.matrixWorld, tmp);
    }
    mesh.frustumCulled = false;
    overlayScene.add(mesh);
  }
  let cam = camera;
  if (opts.lift || opts.turn) {
    cam = new camera.constructor(opts.fov ?? camera.fov, camera.aspect, camera.near, camera.far);
    const V = camera.position.constructor;
    const p = new V().setFromMatrixPosition(camera.matrixWorld);
    const up = new V(p.x, p.y - opts.cy, p.z).normalize();
    // Centroid of the hidden items, to look at.
    const c = new V();
    let n = 0;
    const t = new V();
    for (const item of hz.overlay) {
      if (item.i < 0) t.setFromMatrixPosition(item.o.matrixWorld);
      else {
        tmp.fromArray(item.o.instanceMatrix.array, item.i * 16);
        tmp.premultiply(item.o.matrixWorld);
        t.setFromMatrixPosition(tmp);
      }
      c.add(t);
      n += 1;
    }
    c.divideScalar(Math.max(1, n));
    const lifted = p.clone().addScaledVector(up, opts.lift);
    cam.position.copy(lifted);
    cam.up.copy(up);
    cam.lookAt(c);
    cam.far = Math.max(cam.far, 3000);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  }
  // Seen from 200 m up, the park's fog would wash the red out: the lifted view is drawn without it.
  const fog = scene.fog;
  if (opts.lift) scene.fog = null;
  const autoClear = renderer.autoClear;
  renderer.autoClear = false;
  const sm = renderer.shadowMap;
  const auto = sm.autoUpdate;
  sm.autoUpdate = false;
  renderer.clear(true, true, true);
  for (const call of before) if (call.renderer === renderer) render(call.scene, cam === camera ? call.camera : call.camera);
  renderer.clearDepth();
  render(scene, cam);
  render(overlayScene, cam);
  // Pure-red pixels, counted off the drawn frame (the overlay is the only flat 255,0,0 in it).
  const gl = renderer.getContext();
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  const px = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let redPixels = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i]! > 230 && px[i + 1]! < 40 && px[i + 2]! < 40) redPixels += 1;
  const png = renderer.domElement.toDataURL('image/png');
  scene.fog = fog;
  renderer.autoClear = autoClear;
  sm.autoUpdate = auto;
  red.dispose();
  return { png, items: hz.overlay.length, redPixels };
}

const browser = await chromium.launch({
  headless: true,
  args: process.env.SWIFTSHADER ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
await context.addInitScript(`(${pageHooks.toString()})(); window.__hzMeasure = ${measureInPage.toString()};`);

const RULES: [string, string][] = JSON.parse(
  args.get('rules') ??
    JSON.stringify([
      ['crowd', '^npcs/crowd'],
      ['ball pit', 'ball-?pit'],
      ['flowers', 'flower'],
      ['bushes', 'bush|hedge'],
      ['lamps & lights', 'lamp|fairy|light|bulb'],
      ['trees', 'tree|canopy|trunk|foliage'],
      ['wall', 'boundary|stone-wall|wall-|perimeter'],
      ['track', 'railRace|park-train|skyCruiser|rail|track|sleeper|trestle'],
      ['ground & paths', 'terrain|path|kerb|road|ground|grass|paving|planet'],
      ['buildings', 'castle|hotel|library|reptile|building|shop|stall|house|roof|arcade|station|cart|slide|fountain|entrance|ferris'],
    ]),
);
const CROWD = args.get('crowd') ?? '^npcs/crowd';
const spheres = [{ label: `R=${RADIUS}`, R: RADIUS, cy: -RADIUS }];
if (args.get('control-huge')) spheres.push({ label: 'R=1e7 (control)', R: 1e7, cy: -1e7 });

const results: Any[] = [];
for (const spot of SPOTS) {
  if (ONLY && !ONLY.split(',').includes(spot.name)) continue;
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const url = `${BASE}/spawn?seed=${SEED}&pos=${spot.x},${spot.z}&facing=${spot.facing}&perf=1${QUERY ? `&${QUERY}` : ''}`;
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#hud-menu .pill--map', { state: 'visible', timeout: 300000 });
  await page.waitForFunction(() => (window as Any).__hz.mains > 30, null, { timeout: 300000, polling: 500 });
  await page.waitForTimeout(3000);
  if (spot.walkMs) {
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(spot.walkMs);
  }
  // Timing: the game's own per-frame record (`?perf=1`) and a GPU timer query per frame.
  const gpuState = await page.evaluate(() => {
    const w = window as Any;
    w.__perf?.reset();
    return w.__hz.gpuStart();
  });
  await page.waitForTimeout(SAMPLE_MS);
  const timing = await page.evaluate(() => {
    const w = window as Any;
    w.__hz.gpuPoll();
    const frames = (w.__perf?.frames() ?? []).filter((f: Any) => !f.held);
    const median = (xs: number[]) => {
      const a = [...xs].sort((p, q) => p - q);
      return a.length ? a[Math.floor(a.length / 2)]! : NaN;
    };
    const gpu = w.__hz.gpu.ms as number[];
    w.__hz.gpu.on = false;
    return {
      frames: frames.length,
      cpuMs: median(frames.map((f: Any) => f.cpu)),
      cpuMeanMs: frames.reduce((a: number, f: Any) => a + f.cpu, 0) / Math.max(1, frames.length),
      intervalMs: median(frames.map((f: Any) => f.interval)),
      frameDraws: median(frames.map((f: Any) => f.draws)),
      frameTris: median(frames.map((f: Any) => f.tris)),
      gpuFrames: gpu.length,
      gpuMs: median(gpu),
      gpuMeanMs: gpu.reduce((a, b) => a + b, 0) / Math.max(1, gpu.length),
      cull: w.__perf?.context().itemCull ?? null,
    };
  });
  await page.evaluate((opts: Any) => {
    const hz = (window as Any).__hz;
    hz.measureReq = opts;
    hz.freezeReq = true;
  }, { spheres, rules: RULES, crowd: CROWD, dumpTop: MODE === 'explore' ? 60 : 0, boundary: MODE === 'explore' });
  await page.waitForFunction(() => (window as Any).__hz.frozen, null, { timeout: 60000, polling: 50 });
  const r = await page.evaluate(() => (window as Any).__hz.measured);
  r.timing = { ...timing, gpuState };
  if (spot.walkMs) await page.keyboard.up('ArrowUp');
  r.spot = spot;
  r.url = url;
  r.bootMs = Date.now() - t0;
  r.errors = errors;
  // What the game itself put on the screen, culler and all (the loop is held on that frame).
  await page.screenshot({ path: `${OUT}/${spot.name}-game.png` });
  // The screenshot of the game's own frame, for the record.
  const shot = (await page.evaluate(overlayInPage, { xray: false, lift: 0, cy: -RADIUS, none: true })).png;
  writeFileSync(`${OUT}/${spot.name}-frame.png`, Buffer.from(shot.split(',')[1]!, 'base64'));
  if (spot.overlay) {
    for (const [tag, o] of [
      ['frame-plain', { xray: false, lift: 0, cy: -RADIUS, none: true }],
      ['red-depth', { xray: false, lift: 0, cy: -RADIUS }],
      ['red-xray', { xray: true, lift: 0, cy: -RADIUS }],
      ['red-lift200', { xray: false, lift: 200, cy: -RADIUS, fov: 50 }],
      ['red-turned-depth', { xray: false, lift: 0, cy: -RADIUS, turn: true, fov: 50 }],
      ['red-turned-xray', { xray: true, lift: 0, cy: -RADIUS, turn: true, fov: 50 }],
    ] as const) {
      const ov = await page.evaluate(overlayInPage, o);
      writeFileSync(`${OUT}/${spot.name}-${tag}.png`, Buffer.from(ov.png.split(',')[1]!, 'base64'));
      r[`overlay-${tag}`] = { items: ov.items, redPixels: ov.redPixels, file: `${OUT}/${spot.name}-${tag}.png` };
      console.log(`${spot.name} ${tag}: ${ov.items} hidden items drawn red, ${ov.redPixels} red pixels -> ${OUT}/${spot.name}-${tag}.png`);
    }
  }
  results.push(r);
  console.error(`${spot.name}: drawn ${r.drawnTris} (three says ${r.info.triangles}), boot ${(r.bootMs / 1000).toFixed(0)} s`);
  await page.close();
}
writeFileSync(`${OUT}/results-${MODE}.json`, JSON.stringify(results, null, 1));
await browser.close();

// --- the table.
const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
for (const r of results) {
  const c = r.camera;
  console.log(
    `\n${r.spot.name}  pos=(${c.position.map((v: number) => v.toFixed(1)).join(', ')}) dir=(${c.direction.map((v: number) => v.toFixed(2)).join(', ')}) fov=${c.fov} far=${c.far} altitude=${c.altitude[0].toFixed(2)} m`,
  );
  console.log(`  drawn ${r.drawnTris} tris, ${r.drawCalls} draws (three's info: ${r.info.triangles} tris, ${r.info.calls} calls); ${r.drawnObjects} objects`);
  const tm = r.timing;
  console.log(`  frame (perf, ${tm.frames} frames, median): cpu ${tm.cpuMs.toFixed(2)} ms (mean ${tm.cpuMeanMs.toFixed(2)}), interval ${tm.intervalMs.toFixed(2)} ms, ${tm.frameDraws} draws, ${tm.frameTris} tris incl. shadow+sky; cull ${JSON.stringify(tm.cull)}; gpu ${tm.gpuState}: ${tm.gpuFrames} frames, median ${tm.gpuMs.toFixed(3)} ms (mean ${tm.gpuMeanMs.toFixed(3)})`);
  for (const s of r.spheres) {
    console.log(
      `  ${s.label}: per-item ${s.itemA} (${pct(s.itemA, r.drawnTris)}) [${s.itemsHidden}/${s.items} items]; per-tri ${s.triB} (${pct(s.triB, r.drawnTris)}); naive per-item ${s.itemAnaive} (${pct(s.itemAnaive, r.drawnTris)}), naive per-tri ${s.triBnaive} (${pct(s.triBnaive, r.drawnTris)})`,
    );
  }
  const s0 = r.spheres[0];
  const cats = Object.keys(r.drawnByCat).sort((a, b) => r.drawnByCat[b] - r.drawnByCat[a]);
  console.log('  by category (drawn / hidden per-item / hidden per-tri): ' + cats.map((k) => `${k} ${r.drawnByCat[k]}/${s0.byCatA[k] ?? 0}/${s0.byCatB[k] ?? 0}`).join('; '));
  console.log(`  crowd: ${r.crowdParts} part instances grouped into ${r.crowdChildren} children`);
  const probe = (it: Any) => {
    if (!it) return 'none';
    const R = s0.R, cy = s0.cy;
    const E = r.camera.position;
    const P = it.centre;
    const ang = Math.acos(((E[0] * P[0]) + (E[1] - cy) * (P[1] - cy) + E[2] * P[2]) / (Math.hypot(E[0], E[1] - cy, E[2]) * Math.hypot(P[0], P[1] - cy, P[2])));
    const h = r.camera.altitude[0];
    const limit = Math.acos(R / (R + h)) + Math.acos(R / (R + Math.max(0, it.topAltitude)));
    return `${it.path}#${it.instance} top ${it.topAltitude.toFixed(2)} m, ${it.nearest.toFixed(1)} m away, arc ${(ang * R).toFixed(1)} m vs analytic horizon-plus-top ${(limit * R).toFixed(1)} m -> analytic ${ang > limit ? 'HIDDEN' : 'visible'}, instrument ${it.hidden & 1 ? 'HIDDEN' : 'visible'}`;
  };
  console.log(`  on screen (per-item frustum test): ${s0.itemOnTris} tris in items touching the view; hidden AND on screen per-item ${s0.itemAon} (${pct(s0.itemAon, r.drawnTris)}) [${s0.itemsHiddenOn} items]; per-tri: ${s0.triOn} tris touch the view, hidden AND on screen ${s0.triBon} (${pct(s0.triBon, r.drawnTris)})`);
  console.log(`  probe near: ${probe(r.probes.nearest)}`);
  for (const it of r.probes.hiddenLowest) console.log(`  probe hidden-low: ${probe(it)}`);
  for (const t of r.topHidden ?? []) console.log(`    hidden ${String(t.hidA).padStart(7)} item / ${String(t.hidB).padStart(7)} tri of ${String(t.total).padStart(7)}  ${t.cat.padEnd(14)} x${t.instances} ${t.path}`);
  if (r.boundary && Object.keys(r.boundary).length) console.log('  boundary inner reach by bearing: ' + Object.entries(r.boundary).map(([b, d]: Any) => `${b}:${d.toFixed(0)}`).join(' '));
  if (r.top) for (const t of r.top) console.log(`    ${String(t.total).padStart(8)}  ${t.cat.padEnd(9)} ${t.type} x${t.instances}  ${t.path}`);
}
