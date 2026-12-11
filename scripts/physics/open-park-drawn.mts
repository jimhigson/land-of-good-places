/**
 * **Leaning posts: does her body get into the drawn post?**
 *
 * `open-park.mts` calls a walk *through* when her middle reaches an old
 * footprint's middle. The old footprints are plumb: a circle in world x/z,
 * solid straight up. But the park is drawn on a planet, so out at 90 m a post
 * stands along the local up, a third of a radian off world `+Y`, and so does
 * she (the character body stands along `upFor`). The rail race's trestle legs
 * show it most: the old engine walked each leg's lean in world x/z with a
 * chain of plumb circles up to a walker's height, claiming ground 1.2 m from
 * the foot where the drawn leg is over her head. Her middle reaching one of
 * those circles says nothing about the drawing.
 *
 * So this measures against the drawing itself. Every drawn post of the kinds
 * below (cylinders, read from the built scene: their foot, top and radii from
 * the instance matrix and the geometry), walked at from 1.6 to 3.6 m off on
 * eight bearings, straight at its foot, as `open-park.mts` walks. Every frame
 * it measures the gap between her capsule where it really is (its axis from
 * the collider) and the drawn post (a flat-ended cylinder, tapered as drawn):
 * **through** when her body is more than 5 cm inside it. A hull built from the
 * drawing keeps the gap at the controller's skin (the hull is a polygon inside
 * the round cylinder, so up to 1.3 cm more on a six-sided post).
 *
 * Her real pose each frame, not a line between two frames: she slides round a
 * post within a frame, and a straight line between where she started and
 * ended cuts the corner through it (measured: 0.05-0.10 m "into" fence posts
 * at poses Rapier finds clear). Nothing thinner than her can pass between two
 * frames without being inside her on one: she is 1.24 m round and moves
 * 0.12 m a frame.
 *
 * `--control` takes away the solids of the kind being walked at (everything
 * else stays), so every walk that can reach its post must come out through.
 * `--kind=text` picks kinds; `--list` prints each through.
 *
 * Seed 5 (the harness's default park).
 */
import '../headless-canvas.mjs';
import { CylinderGeometry, InstancedMesh, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

const argOf = (name: string): string | undefined => {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found === undefined ? undefined : found.slice(name.length + 3);
};
const CONTROL = process.argv.includes('--control');
const LIST = process.argv.includes('--list');
const KIND = argOf('kind');
const BEARINGS = 8;
const DT = 1 / 60;
const WALK = 7.4;
/** How far into the drawn post her body has to get to count as through. */
const THROUGH = 0.05;

/** A drawn post: its axis from foot to top, and its radius at each end. */
interface Post {
  readonly foot: Vector3;
  readonly top: Vector3;
  readonly footRadius: number;
  readonly topRadius: number;
}

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
const R = physics.R;
park.scene.updateMatrixWorld(true);
physics.flush();

const within = (o: Object3D, test: (name: string) => boolean): boolean => {
  for (let p: Object3D | null = o; p; p = p.parent) if (test(p.name)) return true;
  return false;
};

/** The kinds walked, each with which drawn cylinders are its posts. */
const KINDS: readonly { kind: string; is: (o: Object3D) => boolean }[] = [
  // Only the walk-past ring: the race ring is drawn only while she is riding.
  { kind: 'rail race trestle', is: (o) => o.name === 'railRace:trestle-legs' && o.parent?.name === 'railRace:walk-past-ring' },
  { kind: 'sky cruiser pylon', is: (o) => o.name === 'skyCruiser:pylons' },
  { kind: 'slide leg', is: (o) => o.name === 'ginormous-slide-leg' },
  { kind: 'railway fence post', is: (o) => o instanceof InstancedMesh && o.parent?.name === 'rail-fence' },
  { kind: 'station canopy post', is: (o) => !(o instanceof InstancedMesh) && within(o, (n) => n.startsWith('train-station-')) },
];

function postsOf(is: (o: Object3D) => boolean): Post[] {
  const posts: Post[] = [];
  const m = new Matrix4();
  const scale = new Vector3();
  park.scene.traverse((o) => {
    if (!(o instanceof Mesh) || !(o.geometry instanceof CylinderGeometry) || !is(o)) return;
    const g = o.geometry.parameters;
    const one = (matrix: Matrix4): void => {
      scale.setFromMatrixScale(matrix);
      const r = Math.min(scale.x, scale.z);
      posts.push({
        foot: new Vector3(0, -g.height / 2, 0).applyMatrix4(matrix),
        top: new Vector3(0, g.height / 2, 0).applyMatrix4(matrix),
        footRadius: g.radiusBottom * r,
        topRadius: g.radiusTop * r,
      });
    };
    if (o instanceof InstancedMesh) {
      for (let i = 0; i < o.count; i += 1) {
        o.getMatrixAt(i, m);
        one(m.premultiply(o.matrixWorld));
      }
    } else {
      one(o.matrixWorld);
    }
  });
  return posts;
}

const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'marcher');
const capsule = body.collider.shape as InstanceType<typeof R.Capsule>;

function floorAt(x: number, z: number, guess: number): number {
  const from = { x, y: guess + 3, z };
  const hit = physics.world.castRay(new R.Ray(from, { x: 0, y: -1, z: 0 }), 24, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return hit ? from.y - hit.timeOfImpact : Number.NaN;
}

function clearAt(x: number, y: number, z: number): boolean {
  body.place(x, y + 0.02, z);
  let blocked = false;
  physics.world.intersectionsWithShape(body.collider.translation(), body.collider.rotation(), body.collider.shape, () => {
    blocked = true;
    return false;
  }, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return !blocked;
}

const up = new Vector3();
const p = new Vector3();
const axis = new Vector3();
const v = new Vector3();
/**
 * Signed distance from `point` to the drawn post, a flat-ended cylinder
 * tapering from its foot radius to its top one: negative inside, by the depth
 * to its nearest face.
 */
function toPost(point: Vector3, post: Post): number {
  axis.subVectors(post.top, post.foot);
  const length = axis.length();
  axis.divideScalar(length);
  v.subVectors(point, post.foot);
  const along = v.dot(axis);
  const radial = Math.sqrt(Math.max(0, v.lengthSq() - along * along));
  const r = post.footRadius + (post.topRadius - post.footRadius) * Math.max(0, Math.min(1, along / length));
  const past = along < 0 ? -along : along > length ? along - length : 0;
  if (past === 0) return radial >= r ? radial - r : -Math.min(r - radial, along, length - along);
  return radial <= r ? past : Math.hypot(past, radial - r);
}
/**
 * Gap between her capsule (axis through `middle` along `up`) and the drawn
 * post: negative is how far her body is inside it. Her axis sampled every
 * 2 cm, so it is within a centimetre.
 */
function gap(middle: Vector3, post: Post): number {
  let best = Infinity;
  const n = Math.ceil((2 * capsule.halfHeight) / 0.02);
  for (let i = 0; i <= n; i += 1) {
    p.copy(middle).addScaledVector(up, -capsule.halfHeight + (2 * capsule.halfHeight * i) / n);
    best = Math.min(best, toPost(p, post) - capsule.radius);
  }
  return best;
}

type Outcome = 'clear' | 'through' | 'no floor' | 'no clear start';
const lines: string[] = [];
const throughs: string[] = [];
const middle = new Vector3();
for (const { kind, is } of KINDS) {
  if (KIND !== undefined && !kind.includes(KIND)) continue;
  const disabled: ReturnType<typeof physics.world.getCollider>[] = [];
  if (CONTROL) {
    physics.world.forEachCollider((col) => {
      if (physics.infoOf(col)?.what === kind && col.isEnabled()) {
        col.setEnabled(false);
        disabled.push(col);
      }
    });
    physics.stepWorld();
  }
  const posts = postsOf(is);
  const tally: Record<Outcome, number> = { clear: 0, through: 0, 'no floor': 0, 'no clear start': 0 };
  let deepest = Infinity;
  for (const post of posts) {
    const reach = post.footRadius;
    for (let k = 0; k < BEARINGS; k += 1) {
      const bearing = (k / BEARINGS) * Math.PI * 2 + 0.1;
      let outcome: Outcome = 'no floor';
      let worst = Infinity;
      let where = '';
      for (const off of [reach + 1.6, reach + 2.6, reach + 3.6]) {
        const sx = post.foot.x + Math.sin(bearing) * off;
        const sz = post.foot.z + Math.cos(bearing) * off;
        const floor = floorAt(sx, sz, post.foot.y);
        if (!Number.isFinite(floor)) continue;
        if (!clearAt(sx, floor, sz)) {
          outcome = 'no clear start';
          continue;
        }
        body.place(sx, floor + 0.02, sz);
        physics.stepWorld();
        outcome = 'clear';
        for (let t = 0; t < (off + 2) / WALK; t += DT) {
          const dx = post.foot.x - body.feet.x;
          const dz = post.foot.z - body.feet.z;
          const d = Math.hypot(dx, dz) || 1;
          body.velocity.set((dx / d) * WALK, 0, (dz / d) * WALK);
          body.move(DT);
          physics.step();
          const to = body.collider.translation();
          middle.set(to.x, to.y, to.z);
          const q = body.collider.rotation();
          // flat-ok: her capsule's own axis, turned by her own rotation
          up.set(0, 1, 0).applyQuaternion({ x: q.x, y: q.y, z: q.z, w: q.w } as never);
          const g = gap(middle, post);
          if (g < worst) {
            worst = g;
            where = `feet (${body.feet.x.toFixed(2)}, ${body.feet.y.toFixed(2)}, ${body.feet.z.toFixed(2)})`;
          }
        }
        if (worst < -THROUGH) outcome = 'through';
        break;
      }
      tally[outcome] += 1;
      if (outcome === 'clear' || outcome === 'through') deepest = Math.min(deepest, worst);
      if (outcome === 'through') {
        throughs.push(`${kind}: post foot (${post.foot.x.toFixed(2)}, ${post.foot.y.toFixed(2)}, ${post.foot.z.toFixed(2)}) top (${post.top.x.toFixed(2)}, ${post.top.y.toFixed(2)}, ${post.top.z.toFixed(2)}), bearing ${k}: ${(-worst).toFixed(2)} m into it at ${where}`);
      }
    }
  }
  lines.push(`${kind.padEnd(22)} ${String(posts.length).padStart(4)} posts  clear ${String(tally.clear).padStart(4)}  through ${String(tally.through).padStart(4)}  no floor ${String(tally['no floor']).padStart(3)}  no clear start ${String(tally['no clear start']).padStart(3)}  deepest into a post ${Number.isFinite(deepest) ? `${Math.max(0, -deepest).toFixed(2)} m` : '-'}`);
  for (const col of disabled) col?.setEnabled(true);
  if (CONTROL) physics.stepWorld();
}
console.log(`${CONTROL ? 'CONTROL (the kind walked at taken away)\n' : ''}${lines.join('\n')}`);
if (LIST) for (const t of throughs) console.log('  through:', t);
