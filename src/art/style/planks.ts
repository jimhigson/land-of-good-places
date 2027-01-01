import { BufferAttribute, type BufferGeometry, type MeshToonMaterial, Vector3 } from 'three';
import { BOARD_EDGE, courses, type EdgeKind, raggedEdges } from './raggedEdges';

/** How much darker a gap is than its boards wherever the light is the same, and a board here and there than the rest. */
const GAP_HINT = 0.14;
const BOARD_HINT = 0.05;

/** Which way boards run on a thing, by its own axes: a way one metre long. */
export type BoardWay = readonly [x: number, y: number, z: number];
export const BOARDS_X: BoardWay = [1, 0, 0];
export const BOARDS_Y: BoardWay = [0, 1, 0];
export const BOARDS_Z: BoardWay = [0, 0, 1];

const _out = /* @__PURE__ */ new Vector3();
const _along = /* @__PURE__ */ new Vector3();
const _over = /* @__PURE__ */ new Vector3();
const _at = /* @__PURE__ */ new Vector3();

/**
 * Lays boards on `geometry`, all flat sides, for a {@link planked} material: its `uv` is then metres along them and across. They
 * go with it however it is turned, bent onto the planet or merged. On a side square to `way` they are level.
 */
export function boarded<T extends BufferGeometry>(geometry: T, way: BoardWay): T {
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 1) {
    _out.fromBufferAttribute(normal, i);
    _along.set(...way);
    if (Math.abs(_along.dot(_out)) > 0.8) _along.set(way[1] ? 1 : -way[2], 0, way[1] ? 0 : way[0]);
    _over.crossVectors(_out, _along).normalize();
    _along.crossVectors(_over, _out);
    _at.fromBufferAttribute(position, i);
    uv.set([_at.dot(_along), _at.dot(_over)], i * 2);
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return geometry;
}

/**
 * **Boards told by where light turns to shade** (Jim, 31 December 2026: *"the platforms for rides should use shaders to
 * manipulate their cell-shaded lighting to suggest planks of wood floors"*). Of `material`'s own colour, whatever it is: a
 * ride's paint is painted boards. In the open and in deep shadow there is a hint of the gaps and no more. Snow covers it. Its geometry must be {@link boarded}.
 */
export const planked = <T extends MeshToonMaterial>(material: T): T => told(material, BOARD_EDGE, 'vUv');

/** The same for pink blocks: a wall's `uv` is 1 for this many metres along it and up it, and has two courses of three. */
export const STONE_REPEATS = { wide: 1.7, tall: 0.62 } as const;
const BLOCK_EDGE = courses('blocks', STONE_REPEATS.wide / 3, STONE_REPEATS.tall / 2);
export const blocked = <T extends MeshToonMaterial>(material: T): T => told(material, BLOCK_EDGE, `vUv * vec2(${STONE_REPEATS.wide.toFixed(2)}, ${STONE_REPEATS.tall.toFixed(2)})`);

function told<T extends MeshToonMaterial>(material: T, kind: EdgeKind, at: string): T {
  // three only hands on the `uv` of a material with a map, unless told.
  material.defines = { ...material.defines, USE_UV: '' };
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      diffuseColor.rgb *= 1.0 - smoothstep(4.0, 8.0, ${kind.size.toFixed(2)} / edgePixel) * dot(edgeBoard, vec2(${GAP_HINT}, ${BOARD_HINT}));`,
    ).replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      // Under snow there are no boards.
      if (snowTop.x > 0.0) edgeHeight = mix(edgeHeight, 1.0, snowCover);`,
    );
  };
  material.customProgramCacheKey = () => `${key} hints`;
  raggedEdges(material, { at, kind });
  return material;
}
