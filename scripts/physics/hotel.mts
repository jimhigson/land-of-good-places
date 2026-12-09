/**
 * **The hotel, solid as drawn: walked at, stood in, and walked through** (#891).
 *
 * The Rapier character body (`CharacterBody`) in the physics world the
 * hotel's builders made from their drawings, seed 5's real park. Each section
 * prints its numbers, and each has a control that shows it can fail:
 *
 * 1. **Floors** — every half metre of every room and lift alcove has a floor
 *    she stands on. A column with no floor is dropped into: a gap narrower
 *    than her (the lift car's sill) holds her, a hole does not.
 * 2. **Marches** — she is walked at every solid the hotel's builders made
 *    (every one but the floors), from eight bearings, as `marches.mts` does,
 *    and judged so a thin solid can fail. Until #891 it marched at the old
 *    engine's solids, to find the drawing a solid was missing from; the old
 *    ones are gone, so the solid it marches at is the physics one, and what
 *    it asks is whether that solid keeps her out of itself and its drawing:
 *    - `through`: her axis inside the solid's own shape (or within 0.15 m of
 *      its middle), between its base and top, **and her body is in drawn
 *      geometry** — rays from her axis, shorter than her radius, hit a drawn
 *      mesh. That is a drawing she walked into: the failure.
 *    - `in shape, clear of drawing`: inside the solid's shape, but clear of
 *      every drawn mesh — the solid claims room the drawing does not fill.
 *    - `onto`: standing on something that is not a floor; `under`: below a
 *      banded solid (the privacy lid, a lintel); `stopped`: never inside its
 *      footprint, or inside its bounds and never in its shape.
 *    - `off its floor`: no start on the floor the solid stands on (a wall
 *      between rooms has the void on one side); `no floor`: a start inside a
 *      room with nothing under it at all.
 *    `--control` switches off every collider but the floors: every walk that
 *    starts must come out `through`, `past old edge` or `under`.
 * 3. **Doorways** — every doorway, five offsets across it: partition doors
 *    both ways to `DOORWAY_THROUGH_DEPTH`; outer doors into the band that
 *    takes her on (the front door, the suite's doors, every lift car). A
 *    lift's doors are walked open, as the lift opens them to draw her in;
 *    shut, they must stop her short of the wall. The locked suite door stops
 *    her inside its refusal band, not its portal; with the lock gone she
 *    crosses the portal.
 * 4. **Where she is asked to stand** — every interact zone in every room: a
 *    flood over the physics world from the room's way in (floor to floor up
 *    steps she can take) comes within the zone's reach. Controls: with every
 *    solid off, every zone is reached; with the suite bathroom's doorway
 *    walled, its zone is not. Stand spots newly inside a solid are listed.
 * 5. **The staircase** — she climbs each flight along the router's own
 *    connector paths, lobby floor to landing to gallery; and from the middle
 *    of each curved flight she walks out sideways, to see which sides hold.
 * 6. **The balustrades** — from a metre in on the landing and gallery she
 *    walks out over every guarded edge and stays on the deck. Control: with
 *    the balustrades off she falls.
 * 7. **The tower** — in the tower's own frame (the park is a planet; up
 *    leans): marched at from 32 bearings she gets no closer than the drawing
 *    allows and walks back out of every notch; from the doormat she crosses
 *    the front door's band.
 * 8. **Drawn, not solid** — every mesh in the hotel and the tower that no
 *    solid was made from and that stands where her body would be.
 *
 * Options: `--control` (section 2 only), `--kind=text`, `--list`.
 */
import '../headless-canvas.mjs';
import { Box3, DoubleSide, Mesh, Object3D, Quaternion, Raycaster, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { Physics, type Collider } from '../../src/physics/Physics.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { isOutlineMesh } from '../../src/art/style/materials.ts';
import { colliderBounds } from '../lib/hotelProbe.mts';
import {
  DOORWAY_THROUGH_DEPTH,
  hotelDoorBands,
  LIFT_ALCOVE_DEPTH,
  LOBBY,
  mezzanineGuardedEdges,
  mezzanineWalkConnectors,
  ROOMS,
  SUITE,
  SUITE_DOOR_WIDTH,
  type HotelRoom,
} from '../../src/world/hotel/layout.ts';
import { STAIR_RAIL_RADIUS } from '../../src/art/models/hotelAssets.ts';
import { bandContains, type PortalBand } from '../../src/world/tapSpacing.ts';
import { reachDistance, standRadiusOf, type InteractZone } from '../../src/world/interact.ts';
import { TOWER_DOOR_BAND_OUTER } from '../../src/world/hotel/towerDimensions.ts';
import { upFor } from '../../src/world/up.ts';

const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const flag = (name: string): boolean => process.argv.includes(`--${name}`);
const CONTROL = flag('control');
const LIST = flag('list');
const KIND = arg('kind');
const DT = 1 / 60;
const WALK = 7.4;
const H = KID_HEIGHT;
/** The solids a body stands on: kept in the control. */
const FLOOR_KINDS = new Set(['ground', 'hotel floor', 'hotel gallery deck', 'hotel landing', 'hotel stair', 'hotel lift car']);

// Section 8 needs to know what every solid was made from: listen as they are made.
const madeFrom = new Set<Object3D>();
{
  const proto = Physics.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  for (const method of ['solid', 'movingSolid', 'solidInstances'] as const) {
    const original = proto[method]!;
    proto[method] = function (this: unknown, ...args: unknown[]) {
      const drawn = args[0] as Object3D | readonly Object3D[];
      for (const object of Array.isArray(drawn) ? drawn : [drawn]) madeFrom.add(object as Object3D);
      if (method === 'movingSolid' && args[3]) for (const part of [args[3]].flat() as Object3D[]) madeFrom.add(part);
      return original.apply(this, args);
    };
  }
}

const park = quietly(() => buildHeadlessPark());
const world = park.world;
const physics = world.physics;
physics.flush();
const R = physics.R;
const problems: string[] = [];
const notes: string[] = [];
const say = (line: string): void => console.log(line);

const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: H }, 'hotel probe');
const whatOf = (c: Collider | null): string => (c ? (physics.infoOf(c)?.what ?? '?') : 'nothing');
const isFloor = (c: Collider): boolean => FLOOR_KINDS.has(physics.infoOf(c)?.what ?? '');
const notMe = (c: Collider): boolean => c.handle !== body.collider.handle;

/** Every collider but the floors (and her) switched off or back on. */
function nonFloors(enabled: boolean): void {
  physics.world.forEachCollider((c) => {
    if (notMe(c) && !isFloor(c)) c.setEnabled(enabled);
  });
  physics.stepWorld();
}
if (CONTROL) nonFloors(false);

// ------------------------------------------------------------------ helpers

const up = new Vector3();
/**
 * The first floor below `(x, fromY, z)` along her own down, within `depth`:
 * its height, or NaN. Only a face turned up is a floor — a ray that starts
 * inside a slab meets its underside first, and that is not somewhere to stand.
 */
function floorBelow(x: number, fromY: number, z: number, depth: number): number {
  upFor(x, fromY, z, up);
  let travelled = 0;
  for (let i = 0; i < 8 && travelled < depth; i += 1) {
    const origin = { x: x - up.x * travelled, y: fromY - up.y * travelled, z: z - up.z * travelled };
    const hit = physics.world.castRayAndGetNormal(new R.Ray(origin, { x: -up.x, y: -up.y, z: -up.z }), depth - travelled, false, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (c) => isFloor(c) && c.isEnabled());
    if (!hit) return Number.NaN;
    travelled += hit.timeOfImpact;
    if (hit.normal.x * up.x + hit.normal.y * up.y + hit.normal.z * up.z > 0.3) return fromY - up.y * travelled;
    travelled += 0.01;
  }
  return Number.NaN;
}

/** Every floor in the column at `(x, z)` from `top` down, highest first. */
function floorsIn(x: number, z: number, top: number): number[] {
  const out: number[] = [];
  let from = top;
  for (let i = 0; i < 5; i += 1) {
    const y = floorBelow(x, from, z, from + 40);
    if (!Number.isFinite(y)) break;
    out.push(y);
    from = y - 0.05;
  }
  return out;
}

/** The first solid her capsule meets with her feet at `(x, y, z)`, or null when she fits. */
function blockerAt(x: number, y: number, z: number, skip?: (c: Collider) => boolean): Collider | null {
  body.place(x, y + 0.03, z);
  let met: Collider | null = null;
  physics.world.intersectionsWithShape(
    body.collider.translation(),
    body.collider.rotation(),
    body.collider.shape,
    (c) => {
      if (skip && skip(c)) return true;
      met = c;
      return false;
    },
    R.QueryFilterFlags.EXCLUDE_SENSORS,
    undefined,
    body.collider,
  );
  return met;
}

/** Put down at `(x, z)` on the floor plane where no floor was found, does she stay up (a gap narrower than her) or fall? */
function holdsHer(x: number, z: number): boolean {
  if (blockerAt(x, 0.05, z, isFloor)) return true;
  body.place(x, 0.05, z);
  for (let t = 0; t < 1; t += DT) {
    body.velocity.set(0, 0, 0);
    body.move(DT);
    physics.step();
  }
  // flat-ok: the hotel's rooms are indoor spaces: flat, up is +Y
  return body.feet.y > -0.5;
}

/** What her body, a little fattened, is against where she stands now, besides the floor under her: a collider's kind. */
function touching(): string {
  let what = 'nothing';
  physics.world.intersectionsWithShape(
    body.collider.translation(),
    body.collider.rotation(),
    new R.Capsule(Math.max(0, H / 2 - PLAYER_RADIUS), PLAYER_RADIUS + 0.06),
    (c) => {
      if (c === body.ground || (body.ground && c.handle === body.ground.handle)) return true;
      what = whatOf(c);
      return false;
    },
    R.QueryFilterFlags.EXCLUDE_SENSORS,
    undefined,
    body.collider,
  );
  // Nothing else: what she stands on is what stopped her (a stair's next riser).
  return what === 'nothing' && body.ground ? whatOf(body.ground) : what;
}

/** Walks her for `seconds` along `dir`, or at `toward`; `each` returning true stops her. */
function walk(seconds: number, dir: { x: number; y?: number; z: number } | null, toward: { x: number; z: number } | null, each?: () => boolean): void {
  for (let t = 0; t < seconds; t += DT) {
    let dx = dir ? dir.x : toward!.x - body.feet.x;
    let dy = dir ? (dir.y ?? 0) : 0;
    let dz = dir ? dir.z : toward!.z - body.feet.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    dx /= d;
    dy /= d;
    dz /= d;
    body.velocity.set(dx * WALK, dy * WALK, dz * WALK);
    body.move(DT);
    physics.step();
    if (each && each()) return;
  }
}

/** Is `(x, z)` on some hotel room's floor plan (inside its walls, or its lift alcove)? */
function roomAt(x: number, z: number, margin = 0): HotelRoom | null {
  for (const room of ROOMS) {
    const lx = x - room.originX;
    const lz = z - room.originZ;
    if (Math.abs(lx) <= room.halfX - margin && Math.abs(lz) <= room.halfZ - margin) return room;
    if (room.liftZ !== null && lx >= -room.halfX - LIFT_ALCOVE_DEPTH + margin && lx <= -room.halfX && Math.abs(lz - room.liftZ) <= 1.7 - margin) return room;
  }
  return null;
}

// What is drawn: every visible mesh of the hotel and its tower, outlines aside,
// made double-sided so a ray from inside a closed shape finds its walls.
const interior = (world.hotel as unknown as { interior: { hotelRoot: Object3D } }).interior;
const towerRoot = (world.hotel as unknown as { tower: { root: Object3D } }).tower.root;
const drawnMeshes: Mesh[] = [];
for (const root of [interior.hotelRoot, towerRoot]) {
  root.updateWorldMatrix(true, true);
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || isOutlineMesh(mesh)) return;
    // The hotel's root is hidden while she is outside; below it, hidden is hidden.
    let shown = true;
    for (let o: Object3D | null = mesh; o && o !== root; o = o.parent) if (!o.visible) shown = false;
    if (!shown) return;
    for (const material of [mesh.material].flat()) material.side = DoubleSide;
    drawnMeshes.push(mesh);
  });
}
const raycaster = new Raycaster();
/** Is any drawn mesh inside her body, standing as she is? Rays out from her axis at three heights, a little shorter than her radius there. */
function bodyInDrawing(): Mesh | null {
  for (const h of [0.3, 1.0, 1.8]) {
    const fromCap = h < PLAYER_RADIUS ? PLAYER_RADIUS - h : h > H - PLAYER_RADIUS ? h - (H - PLAYER_RADIUS) : 0;
    const reach = Math.sqrt(Math.max(0, PLAYER_RADIUS ** 2 - fromCap ** 2)) - 0.06;
    const origin = new Vector3(body.feet.x, body.feet.y + h, body.feet.z);
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2;
      raycaster.set(origin, new Vector3(Math.sin(a), 0, Math.cos(a)));
      raycaster.far = reach;
      const hit = raycaster.intersectObjects(drawnMeshes, false)[0];
      if (hit) return hit.object as Mesh;
    }
  }
  return null;
}
const pathName = (object: Object3D): string => {
  const names: string[] = [];
  for (let o: Object3D | null = object; o && names.length < 4; o = o.parent) if (o.name) names.push(o.name);
  return names.join(' < ') || '(unnamed)';
};

// ----------------------------------------------------------- 1. the floors

if (!CONTROL) {
  let points = 0;
  let inSolid = 0;
  const narrow: string[] = [];
  const holes: string[] = [];
  for (const room of ROOMS) {
    const top = room.wallHeight + 2;
    const columns: [number, number][] = [];
    for (let lx = -room.halfX + 0.35; lx <= room.halfX - 0.35; lx += 0.5) {
      for (let lz = -room.halfZ + 0.35; lz <= room.halfZ - 0.35; lz += 0.5) columns.push([lx, lz]);
    }
    if (room.liftZ !== null) {
      for (let lx = -room.halfX - LIFT_ALCOVE_DEPTH + 0.4; lx < -room.halfX + 0.35; lx += 0.25) {
        for (let lz = room.liftZ - 1.2; lz <= room.liftZ + 1.2; lz += 0.4) columns.push([lx, lz]);
      }
    }
    for (const [lx, lz] of columns) {
      points += 1;
      const x = room.originX + lx;
      const z = room.originZ + lz;
      if (floorsIn(x, z, top).some((y) => Math.abs(y) < 0.4)) continue;
      // Nothing to stand on here: can she be here at all, and if so does she fall?
      if (blockerAt(x, 0.05, z, isFloor)) {
        inSolid += 1;
        continue;
      }
      holdsHer(x, z);
      const where = `${room.space} local (${lx.toFixed(2)}, ${lz.toFixed(2)})`;
      // flat-ok: the hotel's rooms are indoor spaces: flat, up is +Y
      if (body.feet.y < -0.5) holes.push(`${where}: she fell to ${body.feet.y.toFixed(2)}`);
      else narrow.push(`${where}: held at ${body.feet.y.toFixed(2)} on ${whatOf(body.ground)}`);
    }
  }
  say(`1. floors: ${points} points over ${ROOMS.length} rooms and their lift alcoves; ${holes.length} holes she falls through, ${narrow.length} gaps narrower than her that hold her, ${inSolid} inside a solid where she cannot be`);
  if (LIST) for (const line of narrow) say(`     narrow: ${line}`);
  if (holes.length) problems.push(`floors: ${holes.length} holes: ${holes.slice(0, 8).join('; ')}`);
  if (narrow.length) notes.push(`${narrow.length} floor points are gaps narrower than her (the lift sill), e.g. ${narrow[0]}`);
}

// ----------------------------------------------------------- 2. the marches

type Outcome = 'stopped' | 'onto' | 'over' | 'under' | 'in shape, clear of drawing' | 'through' | 'no floor' | 'off its floor' | 'no clear start';
const OUTCOMES: readonly Outcome[] = ['stopped', 'onto', 'over', 'under', 'in shape, clear of drawing', 'through', 'no floor', 'off its floor', 'no clear start'];
{
  /** One hotel solid, as the marches read it: the collider, what it says it is, and its world bounds. */
  interface Marched {
    readonly collider: Collider;
    readonly kind: string;
    readonly bounds: Box3;
  }
  const solids: Marched[] = [];
  physics.world.forEachCollider((c) => {
    const info = physics.infoOf(c);
    if (!info || info.owner !== 'hotel' || !notMe(c) || FLOOR_KINDS.has(info.what) || physics.moverOf(c)) return;
    if (KIND !== undefined && !info.what.includes(KIND)) return;
    const bounds = colliderBounds(c);
    if (bounds) solids.push({ collider: c, kind: info.what, bounds });
  });
  const byKind = new Map<string, Marched[]>();
  for (const s of solids) {
    const list = byKind.get(s.kind || '(no kind)') ?? [];
    list.push(s);
    byKind.set(s.kind || '(no kind)', list);
  }
  const sum = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>;
  const throughs: string[] = [];
  const pastEdge = new Map<string, string[]>();
  const noFloors: string[] = [];
  /** What she stopped against, by kind: in the control, only floors' own sides may stop her. */
  const stoppedBy = new Map<string, number>();
  const stoppedFree: string[] = [];
  /** What she stood on when she got onto a solid. */
  const ontoWhat = new Map<string, number>();
  const at = (): string => `(${body.feet.x.toFixed(2)}, ${body.feet.y.toFixed(2)}, ${body.feet.z.toFixed(2)})`;
  for (const [kind, list] of [...byKind].sort((a, b) => a[0].localeCompare(b[0]))) {
    const tally = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>;
    for (const s of list) {
      const { bounds, collider } = s;
      const cx = (bounds.min.x + bounds.max.x) / 2;
      const cz = (bounds.min.z + bounds.max.z) / 2;
      const reach = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z) / 2;
      const base = bounds.min.y; // flat-ok: a hotel solid's own world bounds: they place her start and say onto/over/under; the verdict is her body's penetration of the solid
      const top = bounds.max.y; // flat-ok: as `base` above, the solid's own top
      // The floor the solid stands on: the first under a little over its
      // base, so a solid sunk into its slab still finds the slab's top.
      const from = base + 0.6;
      const levels = [floorBelow(cx, from, cz, from + 40)];
      for (const level of levels)
      for (let b = 0; b < 8; b += 1) {
        const a = (b / 8) * Math.PI * 2 + 0.1;
        let outcome: Outcome = 'off its floor';
        let bare = '';
        for (const off of [reach + 1.6, reach + 2.6, reach + 3.6]) {
          const sx = cx + Math.sin(a) * off;
          const sz = cz + Math.cos(a) * off;
          // A floor within a step or two of the solid's own: anything lower is another storey.
          const floor = Number.isFinite(level) ? floorBelow(sx, level + 1, sz, 2) : Number.NaN;
          if (!Number.isFinite(floor)) {
            const room = roomAt(sx, sz, PLAYER_RADIUS);
            if (outcome === 'off its floor' && room && floorsIn(sx, sz, room.wallHeight + 2).length === 0 && !holdsHer(sx, sz)) {
              outcome = 'no floor';
              bare = `${kind} at (${cx.toFixed(2)}, ${cz.toFixed(2)}) from (${sx.toFixed(2)}, ${sz.toFixed(2)})`;
            }
            continue;
          }
          if (blockerAt(sx, floor, sz)) {
            outcome = 'no clear start';
            continue;
          }
          body.place(sx, floor + 0.02, sz);
          outcome = 'stopped';
          let drawnIn: Mesh | null = null;
          walk((off + reach + 2) / WALK + 0.5, null, { x: cx, z: cz }, () => {
            const x = body.feet.x;
            const z = body.feet.z;
            if (x < bounds.min.x || x > bounds.max.x || z < bounds.min.z || z > bounds.max.z) return false;
            if (body.feet.y + H <= base + 0.05) {
              if (outcome === 'stopped') outcome = 'under';
              return false;
            }
            if (body.feet.y >= top - 0.1) {
              // Above it: on it, or on a floor over it (the gallery over a column).
              if (outcome === 'stopped' && body.ground && !isFloor(body.ground)) ontoWhat.set(whatOf(body.ground), (ontoWhat.get(whatOf(body.ground)) ?? 0) + 1);
              if (outcome === 'stopped') outcome = body.ground && !isFloor(body.ground) ? 'onto' : 'over';
              return false;
            }
            // Her axis in the solid's own shape, at her middle or her knee (a
            // low solid is under her middle), or at its very middle.
            const inShape = [body.feet.y + H / 2, body.feet.y + 0.3].some((y) => collider.containsPoint({ x, y, z }));
            if (!(inShape || Math.hypot(x - cx, z - cz) < 0.15)) return false;
            if (body.grounded && body.ground && !isFloor(body.ground)) {
              if (outcome !== 'onto') ontoWhat.set(whatOf(body.ground), (ontoWhat.get(whatOf(body.ground)) ?? 0) + 1);
              outcome = 'onto';
              return false;
            }
            drawnIn = bodyInDrawing();
            outcome = drawnIn ? 'through' : 'in shape, clear of drawing';
            return true;
          });
          if (outcome === 'stopped') {
            const by = touching();
            stoppedBy.set(by, (stoppedBy.get(by) ?? 0) + 1);
            if (by === 'nothing') stoppedFree.push(`${kind} at (${cx.toFixed(2)}, ${cz.toFixed(2)}) reach ${reach.toFixed(2)} base ${base.toFixed(2)} top ${top.toFixed(2)}, bearing ${b}: she ended at ${at()} on ${whatOf(body.ground)}, ${Math.hypot(body.feet.x - cx, body.feet.z - cz).toFixed(2)} m from its middle`);
          }
          if (outcome === 'through') throughs.push(`${kind} at (${cx.toFixed(2)}, ${cz.toFixed(2)}), bearing ${b}: her body at ${at()} is in ${pathName(drawnIn!)}`);
          if (outcome === 'in shape, clear of drawing') {
            const lines = pastEdge.get(kind) ?? [];
            lines.push(`at (${cx.toFixed(2)}, ${cz.toFixed(2)}) reach ${reach.toFixed(2)}, ${(top - level).toFixed(2)} m tall, bearing ${b}: clear of the drawing at ${at()}`);
            pastEdge.set(kind, lines);
          }
          break;
        }
        if (outcome === 'no floor') noFloors.push(bare);
        tally[outcome] += 1;
      }
    }
    for (const o of OUTCOMES) sum[o] += tally[o];
    say(`   ${kind.padEnd(26)} ${String(list.length).padStart(4)}  ${OUTCOMES.map((o) => `${o} ${String(tally[o]).padStart(3)}`).join('  ')}`);
  }
  say(`2. ${CONTROL ? 'CONTROL, every collider but the floors off: ' : ''}marches at ${solids.length} hotel solids in ${byKind.size} kinds: ${OUTCOMES.map((o) => `${o} ${sum[o]}`).join(', ')}`);
  say(`     stopped by: ${[...stoppedBy].sort((a, b) => b[1] - a[1]).map(([what, n]) => `${what} ${n}`).join(', ') || 'nothing'}`);
  say(`     onto: ${[...ontoWhat].sort((a, b) => b[1] - a[1]).map(([what, n]) => `${what} ${n}`).join(', ') || 'nothing'}`);
  if (LIST) for (const line of stoppedFree) say(`     stopped against nothing: ${line}`);
  if (!CONTROL || LIST) for (const line of throughs) say(`     THROUGH ${line}`);
  for (const [kind, lines] of pastEdge) {
    say(`     in the shape of ${kind}, clear of its drawing: ${lines.length}`);
    if (LIST) for (const line of lines) say(`       ${line}`);
  }
  if (noFloors.length) problems.push(`marches: ${noFloors.length} starts inside a room had no floor at all: ${noFloors.slice(0, 6).join('; ')}`);
  if (solids.length === 0) problems.push('marches: no hotel solid to march at — the section is blind');
  if (CONTROL) {
    const byNonFloor = [...stoppedBy].filter(([what]) => !FLOOR_KINDS.has(what)).reduce((n, [, count]) => n + count, 0);
    if (byNonFloor + sum.onto > 0) problems.push(`CONTROL: ${byNonFloor} walks stopped by something not a floor and ${sum.onto} got onto something, with every solid but the floors off — the march sees something that is not a solid`);
    if (sum.through === 0) problems.push('CONTROL: no walk put her body in a drawn mesh with nothing solid — the drawing test cannot see a missing solid');
  } else if (sum.through > 0) {
    problems.push(`marches: ${sum.through} walks put her body inside a drawn mesh`);
  }
}

if (!CONTROL) {
  // --------------------------------------------------------- 3. the doorways

  type HotelDoorKind = ReturnType<typeof hotelDoorBands>[number]['kind'];
  interface Crossing {
    readonly what: string;
    readonly room: HotelRoom;
    readonly axis: 'x' | 'z';
    readonly wall: number;
    readonly along: number;
    readonly half: number;
    /** +1 when out of the room is towards +axis; 0 for an inner doorway (both ways). */
    readonly out: 1 | -1 | 0;
    /** For an outer door: the band that takes her on, and how far past the wall she must get. */
    readonly band?: HotelDoorKind;
    readonly past?: number;
  }
  const crossings: Crossing[] = [];
  for (const room of ROOMS) {
    let liftDone = false;
    for (const side of ['north', 'south', 'east', 'west'] as const) {
      const gap = room.gaps[side];
      if (!gap) continue;
      const alongZ = side === 'east' || side === 'west';
      const mid = (gap[0] + gap[1]) / 2;
      const lift = side === 'west' && room.liftZ !== null && Math.abs(mid - room.liftZ) < 0.5;
      liftDone ||= lift;
      const band: HotelDoorKind = lift ? 'lift' : room === LOBBY ? 'exit' : room === SUITE ? 'corridor-door' : 'suite-portal';
      crossings.push({
        what: `${room.space} ${side} ${lift ? 'lift' : 'door'}`,
        room,
        axis: alongZ ? 'x' : 'z',
        wall: alongZ ? room.originX + (side === 'west' ? -room.halfX : room.halfX) : room.originZ + (side === 'north' ? -room.halfZ : room.halfZ),
        along: (alongZ ? room.originZ : room.originX) + mid,
        half: lift ? 1.0 : (gap[1] - gap[0]) / 2,
        out: side === 'west' || side === 'north' ? -1 : 1,
        band,
        past: lift ? 1.5 : 0,
      });
    }
    if (room.liftZ !== null && !liftDone) {
      crossings.push({ what: `${room.space} lift`, room, axis: 'x', wall: room.originX - room.halfX, along: room.originZ + room.liftZ, half: 1.0, out: -1, band: 'lift', past: 1.5 });
    }
    for (const run of room.partitions ?? []) {
      for (const at of run.doors) {
        crossings.push({
          what: `${room.space} doorway at ${run.along === 'x' ? 'z' : 'x'} = ${run.at}, ${at}`,
          room,
          axis: run.along === 'x' ? 'z' : 'x',
          wall: (run.along === 'x' ? room.originZ : room.originX) + run.at,
          along: (run.along === 'x' ? room.originX : room.originZ) + at,
          half: SUITE_DOOR_WIDTH / 2,
          out: 0,
        });
      }
    }
  }

  // A lift's doors: shut across the car whenever she can walk up to them,
  // opened by the lift as it draws her in (`HotelLift`), so walked open.
  const alcoves = (interior as unknown as { alcoves: { room: unknown; alcove: { setOpen(open01: number): void } }[] }).alcoves;
  const liftDoorsOpen = (c: Crossing, open: boolean): void => {
    if (c.band !== 'lift') return;
    const alcove = alcoves.find((a) => a.room === c.room)?.alcove;
    if (!alcove) throw new Error(`no lift alcove for ${c.what}`);
    alcove.setOpen(open ? 1 : 0);
    physics.step();
  };

  /** Walks her through `c` towards `sign` at `offset` across: how far past the wall plane she got, and whether she was ever in its band. A lift's doors are opened for it. */
  let lastBlocker = 'no floor';
  function crossing(c: Crossing, sign: 1 | -1, offset: number, liftShut = false): { reached: number; inBand: boolean } | null {
    liftDoorsOpen(c, !liftShut);
    try {
      return crossingAsItStands(c, sign, offset);
    } finally {
      liftDoorsOpen(c, false);
    }
  }
  function crossingAsItStands(c: Crossing, sign: 1 | -1, offset: number): { reached: number; inBand: boolean } | null {
    const along = c.along + offset;
    for (const approach of [1.6, 1.1, 2.2, 0.8, 2.8, 3.4]) {
      const sx = c.axis === 'x' ? c.wall - sign * approach : along;
      const sz = c.axis === 'z' ? c.wall - sign * approach : along;
      const floor = floorBelow(sx, 2, sz, 3);
      if (!Number.isFinite(floor)) continue;
      const blocker = blockerAt(sx, floor, sz);
      if (blocker) {
        lastBlocker = whatOf(blocker);
        continue;
      }
      const bands = c.band ? hotelDoorBands(c.room).filter((band) => band.kind === c.band) : [];
      body.place(sx, floor + 0.02, sz);
      let reached = -Infinity;
      let inBand = false;
      walk((approach + 2.4) / WALK + 0.4, c.axis === 'x' ? { x: sign, z: 0 } : { x: 0, z: sign }, null, () => {
        reached = Math.max(reached, ((c.axis === 'x' ? body.feet.x : body.feet.z) - c.wall) * sign);
        inBand ||= bands.some((band) => bandContains(band, body.feet.x, body.feet.z));
        // flat-ok: the hotel's rooms are indoor spaces: flat, up is +Y
        return body.feet.y < -1;
      });
      return { reached, inBand };
    }
    return null;
  }

  // The suite's lock is its own test, below: out of the way for the doorways.
  const locks: Collider[] = [];
  physics.world.forEachCollider((c) => {
    if (whatOf(c) === 'suite door (locked)') locks.push(c);
  });
  const lockOn = (on: boolean): void => {
    for (const c of locks) c.setEnabled(on);
    physics.stepWorld();
  };
  lockOn(false);
  let walked = 0;
  const shut: string[] = [];
  const unstarted: string[] = [];
  for (const c of crossings) {
    const usable = Math.max(0, c.half - PLAYER_RADIUS - 0.05);
    const offsets = usable === 0 ? [0] : [-usable, -usable / 2, 0, usable / 2, usable];
    for (const sign of c.out === 0 ? ([1, -1] as const) : ([c.out] as const)) {
      for (const offset of offsets) {
        walked += 1;
        const result = crossing(c, sign, offset);
        const where = `${c.what} ${sign > 0 ? '+' : '-'}${c.axis}, ${offset.toFixed(2)} across`;
        if (!result) unstarted.push(`${where}: every start 0.8–3.4 m back is in ${lastBlocker}`);
        else if (c.out === 0 && result.reached < DOORWAY_THROUGH_DEPTH - 0.05) shut.push(`${where}: ${result.reached.toFixed(2)} m past it, wants ${DOORWAY_THROUGH_DEPTH}`);
        else if (c.out !== 0 && (!result.inBand || result.reached < (c.past ?? 0))) shut.push(`${where}: ${result.reached.toFixed(2)} m past the wall (wants ${c.past}), ${result.inBand ? 'in' : 'never in'} its ${c.band} band`);
      }
    }
  }
  lockOn(true);
  say(`3. doorways: ${crossings.length} doorways (${crossings.filter((c) => c.out !== 0).length} outer), ${walked} walks through them, ${shut.length} short, ${unstarted.length} with nowhere clear to start`);
  for (const line of unstarted) say(`     not walked: ${line}`);
  // Every doorway must have been walked at its middle, both ways for an inner one.
  for (const c of crossings) {
    const middle = unstarted.filter((line) => line.startsWith(`${c.what} `) && line.includes(' 0.00 across'));
    if (middle.length) problems.push(`doorway: ${c.what} could not be walked even at its middle: ${middle.join('; ')}`);
  }
  for (const line of shut) problems.push(`doorway: ${line}`);

  // The lifts' doors shut: every car's middle walk must stop short of the wall.
  for (const c of crossings.filter((c) => c.band === 'lift')) {
    const result = crossing(c, c.out === 0 ? 1 : c.out, 0, true);
    say(`   ${c.what}, its doors shut: she ${result ? `stops ${(-result.reached).toFixed(2)} m short of the wall plane` : 'has nowhere to start'}`);
    if (!result || result.reached >= 0) problems.push(`${c.what}: with its doors shut she still gets ${result?.reached.toFixed(2)} m past the wall — the doors do not close the car`);
  }

  {
    const door = crossings.find((c) => c.band === 'suite-portal')!;
    const refusal = hotelDoorBands(door.room).find((band) => band.kind === 'suite-door')!;
    const locked = crossing(door, 1, 0);
    const inRefusal = bandContains(refusal, body.feet.x, body.feet.z);
    const inPortal = locked?.inBand ?? true;
    lockOn(false);
    const open = crossing(door, 1, 0);
    lockOn(true);
    say(`   the suite door: ${locks.length} lock solid; locked, she stops ${locked?.reached.toFixed(2)} m from the wall plane (refusal band ${inRefusal ? 'yes' : 'NO'}, portal ${inPortal ? 'YES' : 'no'}); unlocked she gets ${open?.reached.toFixed(2)} m past it (portal ${open?.inBand ? 'yes' : 'NO'})`);
    if (locks.length !== 1 || !inRefusal || inPortal || !open?.inBand) problems.push('the suite door: locked it does not hold her in the refusal band, or unlocked it does not let her through the portal');
  }

  // ------------------------------------------- 4. where she is asked to stand

  const stub = {
    position: new Vector3(),
    get previousPosition() {
      return stub.position;
    },
    riding: false,
    model: { setExpression: () => {} },
    teleportTo(x: number, y: number, z: number) {
      stub.position.set(x, y, z);
    },
  };
  const rooms = interior as unknown as { attachPlayer(p: never): void; adoptRestoredPlayer(): void; interactZones(): InteractZone[] };
  rooms.attachPlayer(stub as never);
  /** Where a room is entered: in front of its lift, or by its door from the corridor. */
  const wayIn = (room: HotelRoom): { x: number; z: number } => ({ x: room.originX - room.halfX + 2, z: room.originZ + (room.liftZ ?? 0) });
  const zonesOf = (room: HotelRoom): InteractZone[] => {
    const entry = wayIn(room);
    stub.position.set(entry.x, 0, entry.z);
    rooms.adoptRestoredPlayer();
    return rooms.interactZones().filter((zone) => roomAt(zone.reachX ?? zone.standX, zone.reachZ ?? zone.standZ) === room || roomAt(zone.standX, zone.standZ) === room);
  };
  const GRID = 0.25;
  const stepHeight = body.rules.stepHeight;

  /** Every place she can stand that she can walk to from the room's way in. */
  function flood(room: HotelRoom): { x: number; y: number; z: number }[] {
    const top = room.wallHeight + 1;
    const keyOf = (i: number, j: number, y: number): string => `${i},${j},${Math.round(y * 4)}`;
    const columns = new Map<string, number[]>();
    const column = (i: number, j: number): number[] => {
      const k = `${i},${j}`;
      let floors = columns.get(k);
      if (!floors) {
        const x = room.originX + i * GRID;
        const z = room.originZ + j * GRID;
        floors = roomAt(x, z) === room ? floorsIn(x, z, top) : [];
        columns.set(k, floors);
      }
      return floors;
    };
    const fits = new Map<string, boolean>();
    const fitsAt = (i: number, j: number, y: number): boolean => {
      const k = keyOf(i, j, y);
      let fit = fits.get(k);
      if (fit === undefined) {
        fit = blockerAt(room.originX + i * GRID, y, room.originZ + j * GRID) === null;
        fits.set(k, fit);
      }
      return fit;
    };
    const entry = wayIn(room);
    const ei = Math.round((entry.x - room.originX) / GRID);
    const ej = Math.round((entry.z - room.originZ) / GRID);
    const reached = new Map<string, { x: number; y: number; z: number }>();
    const queue: [number, number, number][] = [];
    for (const y of column(ei, ej)) {
      if (!fitsAt(ei, ej, y)) continue;
      queue.push([ei, ej, y]);
      reached.set(keyOf(ei, ej, y), { x: room.originX + ei * GRID, y, z: room.originZ + ej * GRID });
    }
    while (queue.length) {
      const [i, j, y] = queue.pop()!;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        for (const ny of column(i + di, j + dj)) {
          if (Math.abs(ny - y) > stepHeight) continue;
          const k = keyOf(i + di, j + dj, ny);
          if (reached.has(k) || !fitsAt(i + di, j + dj, ny)) continue;
          // The stride between: her body at the higher of the two, halfway.
          if (blockerAt(room.originX + (i + di / 2) * GRID, Math.max(y, ny), room.originZ + (j + dj / 2) * GRID)) continue;
          reached.set(k, { x: room.originX + (i + di) * GRID, y: ny, z: room.originZ + (j + dj) * GRID });
          queue.push([i + di, j + dj, ny]);
        }
      }
    }
    return [...reached.values()];
  }

  /** The real world's floods, kept for section 8: where she can stand in each room. */
  const standable = new Map<HotelRoom, { x: number; y: number; z: number }[]>();
  function judgeZones(label: string, only?: (zone: InteractZone) => boolean, keep = false): { zones: number; unreached: string[] } {
    let zones = 0;
    let worst = 0;
    let worstId = '';
    const unreached: string[] = [];
    for (const room of ROOMS) {
      const places = flood(room);
      if (keep) standable.set(room, places);
      for (const zone of zonesOf(room)) {
        if (only && !only(zone)) continue;
        zones += 1;
        let nearest = Infinity;
        for (const place of places) nearest = Math.min(nearest, reachDistance(zone, place.x, place.z));
        if (nearest > worst) {
          worst = nearest;
          worstId = zone.id;
        }
        if (nearest > standRadiusOf(zone)) unreached.push(`${room.space} '${zone.id}': the nearest she can get is ${nearest.toFixed(2)} m, its reach is ${standRadiusOf(zone)}`);
      }
    }
    say(`   ${label}: ${zones} zones, ${unreached.length} out of her reach; the furthest any is from where she can stand: ${worst.toFixed(2)} m ('${worstId}')`);
    return { zones, unreached };
  }

  const reachable = judgeZones('4. where she is asked to stand', undefined, true);
  for (const line of reachable.unreached) problems.push(`zone: ${line}`);
  {
    // A stand spot inside something solid: a seat she is sat *into*, a bed
    // she lies in — or somewhere she is asked to stand and cannot. Until #891
    // each was told apart by whether the old engine had a solid there too;
    // it holds nothing of the hotel now, so every one is listed, by what.
    let asked = 0;
    const inside: string[] = [];
    for (const room of ROOMS) {
      for (const zone of zonesOf(room)) {
        if (roomAt(zone.standX, zone.standZ) !== room) continue;
        asked += 1;
        const floors = floorsIn(zone.standX, zone.standZ, room.wallHeight + 1);
        const floor = floors.find((y) => y <= zone.y + 0.5) ?? floors[floors.length - 1] ?? 0;
        const met = blockerAt(zone.standX, floor, zone.standZ);
        if (!met) continue;
        inside.push(`'${zone.id}' stands her in ${whatOf(met)} at (${zone.standX.toFixed(2)}, ${floor.toFixed(2)}, ${zone.standZ.toFixed(2)})`);
      }
    }
    say(`   stand spots: ${asked} asked; ${inside.length} inside a solid (a seat or a bed she is put into is one)`);
    for (const line of inside) say(`     ${line}`);
    if (inside.length) notes.push(`${inside.length} zone stand spots are inside a solid: ${inside.join('; ')}`);
  }
  {
    nonFloors(false);
    const open = judgeZones('   control, every collider but the floors off');
    nonFloors(true);
    if (open.unreached.length) problems.push(`zone control: ${open.unreached.length} zones unreached with nothing solid — the flood is not reading the physics world`);
    const door = SUITE.partitions?.flatMap((run) => (run.along === 'z' ? run.doors.map((at) => ({ x: SUITE.originX + run.at, z: SUITE.originZ + at })) : []))[0];
    if (!door) {
      problems.push('zone control: the suite has no bathroom doorway to wall up');
    } else {
      const wall = physics.addStatic(R.ColliderDesc.cuboid(0.3, 2, SUITE_DOOR_WIDTH / 2 + 0.5).setTranslation(door.x, 1.5, door.z), 'control wall');
      physics.stepWorld();
      const walled = judgeZones(`   control, the suite bathroom doorway at (${door.x.toFixed(2)}, ${door.z.toFixed(2)}) walled`, (zone) => zone.id.includes('bathroom') && roomAt(zone.standX, zone.standZ) === SUITE);
      physics.remove(wall);
      physics.stepWorld();
      if (walled.zones === 0 || walled.unreached.length !== walled.zones) problems.push(`zone control: with its doorway walled, ${walled.zones - walled.unreached.length} of ${walled.zones} suite bathroom zones were still reached — the flood walks through walls`);
    }
  }

  // ----------------------------------------------------- 5. the staircase

  {
    const plan = LOBBY.mezzanine!;
    const climbs: string[] = [];
    for (const [index, path] of mezzanineWalkConnectors(plan).entries()) {
      const first = path[0]!;
      const last = path[path.length - 1]!;
      const sx = LOBBY.originX + first.x;
      const sz = LOBBY.originZ + first.z;
      body.place(sx, floorBelow(sx, first.y + 1, sz, 2) + 0.02, sz);
      for (const point of path.slice(1)) {
        const px = LOBBY.originX + point.x;
        const pz = LOBBY.originZ + point.z;
        walk(2, null, { x: px, z: pz }, () => Math.hypot(body.feet.x - px, body.feet.z - pz) < 0.2);
      }
      const off = Math.hypot(body.feet.x - LOBBY.originX - last.x, body.feet.z - LOBBY.originZ - last.z);
      const line = `flight ${index}, ${first.y.toFixed(2)} → ${last.y.toFixed(2)} m: she ends at ${body.feet.y.toFixed(2)} m, ${off.toFixed(2)} m from its top`;
      climbs.push(line);
      // flat-ok: the hotel's stairs are indoors: flat, up is +Y
      if (Math.abs(body.feet.y - last.y) > 0.15 || off > 0.5) problems.push(`stairs: ${line}`);
    }
    say(`5. the staircase: ${climbs.join('; ')}`);
    // Sideways off each curved flight, from the middle of a tread, both ways.
    const sides = { inner: { held: 0, off: [] as string[] }, outer: { held: 0, off: [] as string[] } };
    for (const stair of plan.stairs) {
      const sweep = stair.toAngle - stair.fromAngle;
      const mid = (stair.innerRadius + stair.outerRadius) / 2;
      for (const t of [0.2, 0.4, 0.6, 0.8]) {
        const angle = stair.fromAngle + sweep * t;
        const radial = { x: -Math.sin(angle), z: Math.cos(angle) };
        const x = LOBBY.originX + stair.centreX + radial.x * mid;
        const z = LOBBY.originZ + stair.centreZ + radial.z * mid;
        const tread = floorBelow(x, 6, z, 7);
        for (const side of ['inner', 'outer'] as const) {
          body.place(x, tread + 0.02, z);
          const s = side === 'outer' ? 1 : -1;
          walk(0.8, { x: radial.x * s, z: radial.z * s }, null);
          const drop = tread - body.feet.y;
          if (drop > 0.7) sides[side].off.push(`${stair.toAngle > 0 ? 'east' : 'west'} flight ${(t * 100).toFixed(0)}% up (tread ${tread.toFixed(2)} m): she drops ${drop.toFixed(2)} m`);
          else sides[side].held += 1;
        }
      }
    }
    say(`   off the side of a curved flight: outer side held ${sides.outer.held} of ${sides.outer.held + sides.outer.off.length}; inner side held ${sides.inner.held} of ${sides.inner.held + sides.inner.off.length}`);
    for (const line of sides.inner.off) say(`     inner: ${line}`);
    for (const line of sides.outer.off) problems.push(`stairs: off the outer balustrade, ${line}`);
    if (sides.inner.off.length) notes.push(`the curved flights' inner side is drawn as a curb with no balustrade: she steps off it ${sides.inner.off.length} of ${sides.inner.held + sides.inner.off.length} times (the old engine had an undrawn wall there to handrail height)`);
  }

  // ---------------------------------------------------- 6. the balustrades

  {
    const plan = LOBBY.mezzanine!;
    const edges = mezzanineGuardedEdges(plan, STAIR_RAIL_RADIUS);
    const walkOut = (): { walks: number; fell: string[] } => {
      let walks = 0;
      const fell: string[] = [];
      for (const edge of edges) {
        const count = Math.max(2, Math.ceil(Math.hypot(edge.x2 - edge.x1, edge.z2 - edge.z1) / 1.5));
        for (let k = 0; k <= count; k += 1) {
          const t = (k + 0.5) / (count + 1);
          const ex = LOBBY.originX + edge.x1 + (edge.x2 - edge.x1) * t;
          const ez = LOBBY.originZ + edge.z1 + (edge.z2 - edge.z1) * t;
          const sx = ex - edge.outwardX * 1.4;
          const sz = ez - edge.outwardZ * 1.4;
          const floor = floorBelow(sx, edge.deckHeight + 0.5, sz, 1);
          if (!Number.isFinite(floor) || Math.abs(floor - edge.deckHeight) > 0.1 || blockerAt(sx, floor, sz, isFloor)) continue;
          walks += 1;
          body.place(sx, floor + 0.02, sz);
          walk(1.2, { x: edge.outwardX, z: edge.outwardZ }, null);
          if (body.feet.y < edge.deckHeight - 0.3) fell.push(`${edge.what} at (${ex.toFixed(2)}, ${ez.toFixed(2)}): fell to ${body.feet.y.toFixed(2)} m`);
        }
      }
      return { walks, fell };
    };
    const held = walkOut();
    nonFloors(false);
    const control = walkOut();
    nonFloors(true);
    say(`6. the balustrades: ${held.walks} walks out over a guarded edge, ${held.fell.length} fell; control with every collider but the floors off: ${control.fell.length} of ${control.walks} fell`);
    for (const line of held.fell) problems.push(`balustrade: ${line}`);
    if (control.walks === 0 || control.fell.length < control.walks / 2) problems.push(`balustrade control: only ${control.fell.length} of ${control.walks} fell with the balustrades off — the walk does not reach the edge`);
  }

  // ------------------------------------------------------------- 7. the tower

  {
    // The tower's own frame: it stands on its plot, leaned to the planet's up there.
    towerRoot.updateWorldMatrix(true, false);
    const O = towerRoot.getWorldPosition(new Vector3());
    const q = towerRoot.getWorldQuaternion(new Quaternion());
    // flat-ok: the tower's own +Y, turned by its own quaternion
    const U = new Vector3(0, 1, 0).applyQuaternion(q);
    const F = new Vector3(0, 0, 1).applyQuaternion(q);
    const S = new Vector3(1, 0, 0).applyQuaternion(q);
    const flat = (p: Vector3): { r: number; bearing: number } => {
      const d = p.clone().sub(O);
      d.addScaledVector(U, -d.dot(U));
      return { r: d.length(), bearing: (Math.atan2(d.dot(S), d.dot(F)) * 180) / Math.PI };
    };
    const groundAt = (p: Vector3): number => {
      const from = p.clone().addScaledVector(U, 10);
      const hit = physics.world.castRay(new R.Ray(from, { x: -U.x, y: -U.y, z: -U.z }), 30, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, isFloor);
      return hit ? 10 - hit.timeOfImpact : Number.NaN;
    };
    const at = (r: number, deg: number): Vector3 => {
      const a = (deg * Math.PI) / 180;
      return O.clone().addScaledVector(F, Math.cos(a) * r).addScaledVector(S, Math.sin(a) * r);
    };
    const doorSector = 35;
    const run = (): { marched: number; nearDoor: number; nearElse: number; elseBearing: number; stuck: string[] } => {
      const result = { marched: 0, nearDoor: Infinity, nearElse: Infinity, elseBearing: 0, stuck: [] as string[] };
      for (let b = 0; b < 32; b += 1) {
        const deg = (b / 32) * 360 + 3;
        const start = at(16, deg);
        const ground = groundAt(start);
        if (!Number.isFinite(ground)) continue;
        start.addScaledVector(U, ground + 0.02);
        if (blockerAt(start.x, start.y, start.z)) continue;
        result.marched += 1;
        body.place(start.x, start.y, start.z);
        const inward = O.clone().sub(start);
        inward.addScaledVector(U, -inward.dot(U)).normalize();
        walk(3, inward, null, () => {
          const { r, bearing } = flat(body.feet);
          if (Math.abs(((bearing + 540) % 360) - 180) <= doorSector) result.nearDoor = Math.min(result.nearDoor, r);
          else if (r < result.nearElse) {
            result.nearElse = r;
            result.elseBearing = bearing;
          }
          return false;
        });
        walk(3, inward.clone().negate(), null);
        const out = flat(body.feet).r;
        if (out < 9) result.stuck.push(`bearing ${deg.toFixed(0)}°: walking back out she gets only ${out.toFixed(2)} m from the middle`);
      }
      return result;
    };
    const real = run();
    const doorBand = (world.hotel as unknown as { towerDoorBand(): PortalBand }).towerDoorBand();
    const mat = at(TOWER_DOOR_BAND_OUTER + 3, 0);
    mat.addScaledVector(U, groundAt(mat) + 0.02);
    body.place(mat.x, mat.y, mat.z);
    let inBand = false;
    walk(2, F.clone().negate(), null, () => {
      inBand ||= bandContains(doorBand, body.feet.x, body.feet.z);
      return false;
    });
    const doorStop = flat(body.feet).r;
    say(`7. the tower: ${real.marched} of 32 marches; nearest to its middle within ${doorSector}° of the door ${real.nearDoor.toFixed(2)} m, elsewhere ${real.nearElse.toFixed(2)} m (bearing ${real.elseBearing.toFixed(0)}°); ${real.stuck.length} could not walk back out. From the doormat she ${inBand ? 'crosses' : 'NEVER reaches'} the door's band and stops ${doorStop.toFixed(2)} m from the middle`);
    for (const line of real.stuck) problems.push(`tower: ${line}`);
    if (!inBand) problems.push("tower: from the doormat she never reaches the front door's band");
    if (real.nearElse < 2.5) problems.push(`tower: away from the door she got ${real.nearElse.toFixed(2)} m from the tower's middle`);
    // Control: the tower off, she walks to its middle.
    const tower: Collider[] = [];
    physics.world.forEachCollider((c) => {
      if (whatOf(c) === 'hotel tower') tower.push(c);
    });
    for (const c of tower) c.setEnabled(false);
    physics.stepWorld();
    const control = run();
    for (const c of tower) c.setEnabled(true);
    physics.stepWorld();
    say(`   control, the tower off: nearest away from the door ${control.nearElse.toFixed(2)} m`);
    if (control.nearElse > 1) problems.push(`tower control: with the tower off she still got no nearer than ${control.nearElse.toFixed(2)} m — the march is not walking at it`);
  }

  // ------------------------------------------------------ 8. drawn, not solid

  {
    const covered = (mesh: Object3D): boolean => {
      for (let o: Object3D | null = mesh; o; o = o.parent) if (madeFrom.has(o)) return true;
      return false;
    };
    // People and pets are bodies, not scenery: step 4's, and the staff are not solid by design.
    const isCharacter = (mesh: Object3D): boolean => {
      for (let o: Object3D | null = mesh; o; o = o.parent) if (o.name === 'kid' || o.name === 'shopkeeper' || o.name.startsWith('pet.')) return true;
      return false;
    };
    /** How deep a drawn mesh comes inside her body, at the worst place she can stand: the rays of `bodyInDrawing`, against it alone. */
    const intrusion = (mesh: Mesh, box: Box3, places: readonly { x: number; y: number; z: number }[]): { depth: number; place: { x: number; y: number; z: number } } | null => {
      let worst: { depth: number; place: { x: number; y: number; z: number } } | null = null;
      for (const place of places) {
        if (place.x < box.min.x - PLAYER_RADIUS || place.x > box.max.x + PLAYER_RADIUS || place.z < box.min.z - PLAYER_RADIUS || place.z > box.max.z + PLAYER_RADIUS) continue;
        // flat-ok: a prop's box inside the hotel, an indoor space: flat, up is +Y
        if (place.y > box.max.y || place.y + H < box.min.y) continue;
        for (const h of [0.15, 0.3, 0.6, 1.0, 1.4, 1.8]) {
          const fromCap = h < PLAYER_RADIUS ? PLAYER_RADIUS - h : h > H - PLAYER_RADIUS ? h - (H - PLAYER_RADIUS) : 0;
          const radius = Math.sqrt(Math.max(0, PLAYER_RADIUS ** 2 - fromCap ** 2));
          const origin = new Vector3(place.x, place.y + h, place.z);
          for (let k = 0; k < 16; k += 1) {
            const a = (k / 16) * Math.PI * 2;
            raycaster.set(origin, new Vector3(Math.sin(a), 0, Math.cos(a)));
            raycaster.far = radius - 0.06;
            const hit = raycaster.intersectObject(mesh, false)[0];
            if (hit && (!worst || radius - hit.distance > worst.depth)) worst = { depth: radius - hit.distance, place };
          }
        }
      }
      return worst;
    };
    const groups = new Map<string, { count: number; deepest: number; example: string }>();
    const people = new Map<string, number>();
    let unreachable = 0;
    const box = new Box3();
    const size = new Vector3();
    for (const mesh of drawnMeshes) {
      if (covered(mesh)) continue;
      box.setFromObject(mesh);
      box.getSize(size);
      const centre = box.getCenter(new Vector3());
      const room = roomAt(centre.x, centre.z);
      if (!room) continue;
      if (isCharacter(mesh)) {
        let who = '?';
        for (let o: Object3D | null = mesh; o && who === '?'; o = o.parent) if (o.name === 'kid' || o.name === 'shopkeeper' || o.name.startsWith('pet.')) who = o.name;
        people.set(who, (people.get(who) ?? 0) + 1);
        continue;
      }
      const worst = intrusion(mesh, box, standable.get(room) ?? []);
      if (!worst) {
        unreachable += 1;
        continue;
      }
      const { place, depth } = worst;
      const name = pathName(mesh);
      const group = groups.get(name) ?? { count: 0, deepest: 0, example: '' };
      group.count += 1;
      if (depth > group.deepest) {
        group.deepest = depth;
        // flat-ok: a prop's box inside the hotel, an indoor space, printed for the report
        group.example = `${room.space}, drawn ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)} m at (${centre.x.toFixed(2)}, ${centre.z.toFixed(2)}), ${size.x.toFixed(2)}×${size.y.toFixed(2)}×${size.z.toFixed(2)}; ${depth.toFixed(2)} m into her body standing at (${place.x.toFixed(2)}, ${place.y.toFixed(2)}, ${place.z.toFixed(2)})`;
      }
      groups.set(name, group);
    }
    const count = [...groups.values()].reduce((n, g) => n + g.count, 0);
    say(`8. drawn, not solid: ${count} meshes in ${groups.size} kinds come inside her body somewhere she can stand, with no solid made from them (${unreachable} more no solid but out of her reach; people and pets aside: ${[...people].map(([who, n]) => `${who} ${n}`).join(', ')})`);
    for (const [name, g] of [...groups].sort((a, b) => b[1].deepest - a[1].deepest)) say(`     ${String(g.count).padStart(3)}× ${name}, up to ${g.deepest.toFixed(2)} m into her; deepest: ${g.example}`);
  }
}

body.dispose();
for (const line of notes) console.log(`NOTE: ${line}`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const line of problems) console.log(`  - ${line}`);
  process.exitCode = 1;
} else {
  console.log('\nno problems');
}
