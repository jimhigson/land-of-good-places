/**
 * **What a pet might go and look at** — Jim, 25 Dec 2026 (#1057): *"the game
 * should be aware of what things are interesting such as flowers or trees or
 * different amusements"*.
 *
 * Nothing here is a list of places. {@link parkInterests} joins what the park
 * already knows is there: everything that can be tapped or used, indoors and
 * out (`InteractZone`: the rides, stalls, shops, stations, reptiles, beds),
 * every flower the meadow is growing, every tree standing, the fountain, the paddling pools, and
 * the other children. Her pets add each other and her (`Parade`).
 */

export type InterestKind = 'flower' | 'tree' | 'amusement' | 'water' | 'animal' | 'child' | 'pet' | 'her' | 'thing';

/** One thing worth a look. `at` is live: a child's own position, wherever she has got to. */
export interface Interest {
  readonly id: string;
  readonly kind: InterestKind;
  readonly at: Readonly<{ x: number; y: number; z: number }>;
  /** How far out from `at` the thing itself reaches, metres: a pet stands clear of it. */
  readonly radius: number;
}

/** What {@link parkInterests} asks of the park. */
export interface InterestingPark {
  readonly flowers: { forEachBloom(visit: (index: number, x: number, y: number, z: number) => void): void };
  readonly scenery: { readonly foliageOccluders: readonly { readonly footX: number; readonly footZ: number }[] };
  readonly fountain: { readonly centre: Readonly<{ x: number; y: number; z: number }>; readonly rimRadius: number };
  readonly pools: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  readonly npcs: { readonly all: readonly { readonly name: string; readonly position: Readonly<{ x: number; y: number; z: number }> }[] };
}
/** The part of an `InteractZone` this reads. */
interface Zone {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly pickRadius: number;
}

/** What sort of thing a zone is, by its owner's own id for it. Anything new is a `thing`, and still looked at. */
const ZONE_KINDS: readonly (readonly [RegExp, InterestKind | null])[] = [
  // Counted from the meadow and the trees themselves, picked or climbable or not.
  [/^(flower:|tree)/, null],
  [/fountain|paddling|pond/i, 'water'],
  [/^(reptile:(stall|meter)|stall:|shop-|railRace|hotAirBalloon|train-station|trampoline|giantSlide|dodgems|.*-entrance$|frontDoor)/, 'amusement'],
  [/^reptile/, 'animal'],
];

/** A trunk's own reach, and a bloom's, metres. */
const TRUNK = 0.6;
const BLOOM = 0.15;
const CHILD = 0.6;

/**
 * Everything worth a look within `reach` metres of `(x, z)`, into `out`.
 * `known` keeps one object to a thing, so asking again makes nothing new.
 */
export function parkInterests(park: InterestingPark, zones: readonly Zone[], groundAt: (x: number, z: number) => number, known: Map<string, Interest>, x: number, z: number, reach: number, out: Interest[]): void {
  const near = (px: number, pz: number, extra: number): boolean => Math.hypot(px - x, pz - z) < reach + extra;
  const add = (id: string, kind: InterestKind, px: number, py: number, pz: number, radius: number): void => {
    let interest = known.get(id);
    if (!interest || interest.at.x !== px || interest.at.z !== pz) known.set(id, (interest = { id, kind, at: { x: px, y: py, z: pz }, radius }));
    out.push(interest);
  };
  for (const zone of zones) {
    if (!near(zone.x, zone.z, zone.pickRadius)) continue;
    const kind = ZONE_KINDS.find(([id]) => id.test(zone.id));
    if (kind && kind[1] === null) continue;
    add(zone.id, kind?.[1] ?? 'thing', zone.x, zone.y, zone.z, zone.pickRadius * 0.5);
  }
  park.flowers.forEachBloom((index, fx, fy, fz) => {
    if (near(fx, fz, 0)) add(`flower:${String(index)}`, 'flower', fx, fy, fz, BLOOM);
  });
  for (const tree of park.scenery.foliageOccluders) {
    if (near(tree.footX, tree.footZ, 0)) add(`trunk:${tree.footX.toFixed(2)},${tree.footZ.toFixed(2)}`, 'tree', tree.footX, groundAt(tree.footX, tree.footZ), tree.footZ, TRUNK);
  }
  const { centre, rimRadius } = park.fountain;
  if (near(centre.x, centre.z, rimRadius)) add('fountain', 'water', centre.x, centre.y, centre.z, rimRadius);
  for (const pool of park.pools) {
    if (near(pool.x, pool.z, pool.radius)) add(`paddling-pool:${pool.x.toFixed(1)},${pool.z.toFixed(1)}`, 'water', pool.x, groundAt(pool.x, pool.z), pool.z, pool.radius);
  }
  for (const child of park.npcs.all) {
    if (!near(child.position.x, child.position.z, 0)) continue;
    let interest = known.get(`child:${child.name}`);
    if (!interest || interest.at !== child.position) known.set(`child:${child.name}`, (interest = { id: `child:${child.name}`, kind: 'child', at: child.position, radius: CHILD }));
    out.push(interest);
  }
}
