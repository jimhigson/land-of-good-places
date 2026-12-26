import { BufferAttribute, BufferGeometry, Color, Mesh, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { PALETTE } from '../../core/palette';
import olderRoomUrl from '../assets/olderRoom.glb?url';
import { ART } from '../style/artPalette';
import { readGlbParts } from '../style/glb';
import { solid, toonMaterial } from '../style/materials';

/**
 * **The older readers' room's own pieces** (`world/library/olderRoom.ts`): the
 * window seat, the night window over it and the globe — Sculta models
 * (`art/sculta/older_room.sculta`, `pnpm run sculpt:older-room`), each one mesh
 * with its colours in its corners, so a piece is one draw call.
 *
 * In the reading room's lazy chunk, like everything else in there.
 */

const parts = readGlbParts(modelBytes(olderRoomUrl));

/** Every node's colour. */
const COLOURS: Readonly<Record<string, number>> = {
  seat_box: PALETTE.wood,
  seat_lid: PALETTE.woodLight,
  seat_cushion: ART.castleTapestry,
  seat_pillow_a: PALETTE.markerLemon,
  seat_pillow_b: PALETTE.markerSky,
  window_frame: PALETTE.woodLight,
  window_night: PALETTE.spookyPurpleDeep,
  window_moon: PALETTE.markerLemon,
  window_stars: ART.cream,
  globe_sea: PALETTE.waterDeep,
  globe_land: PALETTE.leafDeep,
  globe_stand: PALETTE.wood,
};

/** The nodes named, merged into one mesh in their own frame. */
function piece(name: string, nodes: readonly string[], material: Material): Mesh {
  const geometries = nodes.map((node) => {
    const part = parts.get(node);
    const colour = COLOURS[node];
    if (!part || colour === undefined) throw new Error(`olderRoom: '${node}' is ${part ? 'not coloured' : 'not in olderRoom.glb'}`);
    const position = part.geometry.getAttribute('position');
    const placed = new Float32Array(position.count * 3);
    const colours = new Float32Array(position.count * 3);
    const paint = new Color(colour);
    const at = new Vector3();
    for (let i = 0; i < position.count; i += 1) {
      at.fromBufferAttribute(position, i).add(part.position).toArray(placed, i * 3);
      paint.toArray(colours, i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(placed, 3));
    geometry.setAttribute('normal', part.geometry.getAttribute('normal').clone());
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    geometry.setIndex(part.geometry.getIndex());
    return geometry;
  });
  const merged = mergeGeometries(geometries);
  if (!merged) throw new Error(`olderRoom: ${name}'s parts would not merge`);
  const mesh = solid(new Mesh(merged, material));
  mesh.name = `library.older.${name}`;
  return mesh;
}

/** The window seat, its back on `z = 0` and its foot on the floor, facing +Z. */
export const createWindowSeat = (): Mesh => piece('windowSeat', ['seat_box', 'seat_lid', 'seat_cushion', 'seat_pillow_a', 'seat_pillow_b'], toonMaterial(0xffffff, { vertexColors: true, glow: 0.25 }));

/** The night window over it, on the wall's face at `z = 0`: its frame, and its sky, which gives its own light. */
export const createNightWindow = (): { readonly frame: Mesh; readonly sky: Mesh } => ({
  frame: piece('windowFrame', ['window_frame'], toonMaterial(0xffffff, { vertexColors: true })),
  sky: piece('windowSky', ['window_night', 'window_moon', 'window_stars'], toonMaterial(0xffffff, { vertexColors: true, glow: 0.8 })),
});

/** The globe, on the floor. */
export const createGlobe = (): Mesh => piece('globe', ['globe_sea', 'globe_land', 'globe_stand'], toonMaterial(0xffffff, { vertexColors: true, glow: 0.25 }));
