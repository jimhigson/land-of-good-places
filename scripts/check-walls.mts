/**
 * **`check:walls`: no wall indoors passes through another.** Jim, 29 Dec 2026,
 * of the hotel suite: *"these need to be a mesh where the walls are all the
 * same mesh, not cuboids overlapping each other, same general rule as has been
 * mentioned many times"*.
 *
 * Every room of the built game is asked, by `spaceAt`, two things about the
 * walls drawn in it, as they are drawn:
 *
 * - **pairs**: how many pairs of separate skins fill some of the same room;
 * - **buried**: how much of their faces lies inside a wall, where nobody can
 *   see it, in square metres. This is what two boxes pushed together or end to
 *   end leave behind, in one mesh or in two.
 *
 * Joined with `world/joinedWalls.ts`, both are nothing. {@link STILL_BOXES} is
 * what is left to do. It may only go down: when a room gets better, take its
 * line down with it. **Never add a line or raise a number.**
 *
 * A wall is a mesh named as one, or drawn by a solid named as one, so a new
 * wall is found by whichever it has. One whose own `visible` is false is a near wall
 * the camera looks through, never drawn, and is left out.
 *
 *   pnpm run check:walls              # every room
 *   pnpm run check:walls -- --list    # and each pair found
 */
import './headless-canvas.mjs';
import { Mesh, Vector3, type Object3D } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { allSkins, buriedArea, overlapOf, pathOf, type Skin } from './lib/wallShells.mts';
import { SPACE_GARDEN, spaceAt } from '../src/world/spaces.ts';
import { upAt } from '../src/world/terrain.ts';

/** Rooms whose walls are still boxes, and what they measure. May only go down. */
const STILL_BOXES: Readonly<Record<string, { readonly pairs: number; readonly buried: number }>> = {
  arcade: { pairs: 8, buried: 24.7 },
  'garden: spooky house': { pairs: 1, buried: 43.1 },
  library: { pairs: 0, buried: 146.1 },
  reptileHouse: { pairs: 0, buried: 4.1 },
};

/** Rooms a child can be in that must have walls to ask about, or the check is blind. */
const ROOMS = ['arcade', 'castle.hall', 'castle.mall', 'castle.roof', 'hotel.breakfast', 'hotel.corridor', 'hotel.garden', 'hotel.lobby', 'hotel.ocean', 'hotel.suite', 'library', 'planetarium', 'reptileHouse'];

const NAMED = /(^|[.\-_:])(walls?|partition|parapet|lintel)([A-Z.\-_:]|$)|^arcade-room-shell-body$|^trim-\d+$/;
/** Things on or against a wall: lamps, windows, and the great hall's chimneypiece. */
const NOT_WALLS = /wall-lamp|window|hearth/;

const park = buildHeadlessPark();
const { scene } = park;
const { physics } = park.world;
scene.updateMatrixWorld(true);
physics.flush();
const drawnAsWall = new Set<Object3D>();
physics.world.forEachCollider((collider) => {
  const info = physics.infoOf(collider);
  if (info && /\b(wall|partition)\b/.test(info.what)) for (const { object } of info.drawn ?? []) object.traverse((part) => drawnAsWall.add(part));
});

const middle = new Vector3();
const rooms = new Map<string, Skin[]>();
let unseen = 0;
for (const skin of allSkins(scene, (mesh) => (NAMED.test(mesh.name) && !NOT_WALLS.test(mesh.name)) || drawnAsWall.has(mesh))) {
  skin.box.getCenter(middle);
  let space: string = spaceAt(middle.x, middle.z);
  // The haunted house and Keeb-Kerb's stand in the park; everything else out there is not a room.
  if (space === SPACE_GARDEN) {
    const house = /spooky|keeb/i.exec(pathOf(skin.mesh));
    if (!house) continue;
    space = `garden: ${house[0].toLowerCase()} house`;
  }
  if (!skin.mesh.visible) { unseen += 1; continue; }
  const list = rooms.get(space);
  if (list) list.push(skin);
  else rooms.set(space, [skin]);
}

const problems: string[] = [];
for (const room of ROOMS) if (!rooms.has(room)) problems.push(`${room}: no wall found, so nothing was measured`);
for (const [room, walls] of [...rooms].sort(([a], [b]) => a.localeCompare(b))) {
  const found: string[] = [];
  let volume = 0;
  for (let i = 0; i < walls.length; i += 1) for (let j = i + 1; j < walls.length; j += 1) {
    const overlap = overlapOf(walls[i]!, walls[j]!);
    if (!overlap) continue;
    volume += overlap.volume;
    overlap.box.getCenter(middle);
    found.push(`${walls[i]!.name} and ${walls[j]!.name}, ${overlap.volume.toFixed(3)} m³ round (${middle.x.toFixed(1)}, ${middle.y.toFixed(1)}, ${middle.z.toFixed(1)})`);
  }
  const solidWalls = walls.filter(({ mesh }) => ![mesh.material].flat().every((material) => material.transparent));
  const buriedIn = new Map<string, number>();
  for (const wall of walls) {
    // A wall seen through hides nothing: the stone under a pane is seen through it.
    // A house in the garden leans with the planet; a room indoors is built upright.
    wall.box.getCenter(middle);
    const up = room.startsWith('garden') ? upAt(middle.x, middle.y, middle.z) : new Vector3(0, 1, 0);
    const area = buriedArea(wall, solidWalls, up);
    buriedIn.set(wall.name, (buriedIn.get(wall.name) ?? 0) + area);
  }
  const buried = [...buriedIn.values()].reduce((sum, area) => sum + area, 0);
  const triangles = walls.reduce((sum, wall) => sum + wall.triangles.length / 9, 0);
  const meshes = new Set(walls.map((wall) => wall.mesh)).size;
  const allowed = STILL_BOXES[room] ?? { pairs: 0, buried: 0 };
  console.log(`${room}: ${walls.length} skin(s) in ${meshes} mesh(es), ${triangles} triangles; ${found.length} pair(s) overlap, ${volume.toFixed(2)} m³; ${buried.toFixed(1)} m² of face inside a wall`);
  if (process.argv.includes('--list')) {
    for (const line of found) console.log(`    ${line}`);
    for (const [name, area] of buriedIn) console.log(`    ${name}: ${area.toFixed(1)} m² of it inside a wall`);
  }
  if (found.length > allowed.pairs) problems.push(`${room}: ${found.length} pair(s) of walls pass through each other, ${allowed.pairs} allowed: ${found.slice(0, 4).join('; ')}`);
  if (buried > allowed.buried + 0.05) problems.push(`${room}: ${buried.toFixed(1)} m² of wall is drawn inside another wall, ${allowed.buried} allowed`);
  if (found.length < allowed.pairs || buried < allowed.buried - 0.15) problems.push(`${room} is better than its line in STILL_BOXES (${found.length} pairs, ${buried.toFixed(1)} m²): take the line down to that`);
}
for (const room of Object.keys(STILL_BOXES)) if (!rooms.has(room)) problems.push(`${room} is in STILL_BOXES and has no walls: take the line out`);
process.stderr.write(`check:walls: ${unseen} never-drawn near wall(s) left out; still boxes: ${Object.keys(STILL_BOXES).join(', ') || 'none'}\n`);
if (problems.length > 0) {
  console.error(`check:walls: ${problems.length} problem(s). Join the walls with src/world/joinedWalls.ts.\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('check:walls: no wall passes through another but for the rooms listed');
process.exit(0);
