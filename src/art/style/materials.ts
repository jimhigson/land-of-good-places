import {
  BackSide,
  BufferGeometry,
  Color,
  DataTexture,
  Mesh,
  MeshBasicMaterial,
  LinearFilter,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  ShaderChunk,
  UnsignedByteType,
  BufferAttribute,
  type Material,
  type Texture,
} from 'three';
import { shadedOnly } from '../../core/inkLook';
import { ART } from './artPalette';
import { inkFace } from './faceLine';
import { notToon } from './notToon';

/**
 * The house material system for Land of Good Places.
 *
 * ONE decision underpins the whole look: **everything is cartoon-shaded.** Jim,
 * 26 December 2026: *"everything should use cartoon shading with no exceptions."*
 * Every surface is made by {@link toonMaterial}; the ground, water and glass by
 * {@link groundMaterial}, the same shader with its steps blended, because a hard
 * edge sweeping over a 140-metre lawn looks like a fault; and a lamp or a screen
 * is a toon material with `glow`. What is no surface at all is in `notToon.ts`,
 * and `check:all-toon` holds the lot.
 *
 * The ramp is deliberately gentle. Hard two-tone cel shading reads as "anime
 * action", not "soft plush toy": the lit side must stay the true palette colour
 * and the shadow side must stay obviously the same colour, only cosier.
 */

/**
 * The shared toon ramp: four bands, in LINEAR light space.
 *
 * Band boundaries land at N·L = -0.5, 0.0 and +0.5, so a sphere gets a wide lit
 * cap, two thin transition crescents and a soft terminator. Perceived (sRGB)
 * brightness of the bands is roughly 68% / 82% / 94% / 100% — shadows that
 * *shape* the form without ever going murky.
 *
 * Do not darken these. Every time someone drops the first band below ~0.35 the
 * park starts to look like it is under a storm cloud.
 */
export const TOON_RAMP = [0.42, 0.64, 0.85, 1.0] as const;

// =============================================================================
// Ownership: who is allowed to free what.
//
// {@link disposeTree} walks a subtree and frees its GPU resources. That is only
// safe for resources the subtree OWNS. This game leans hard on module-level
// caches — one toon ramp for every material in the park (`toonRamp` below), one
// face per pet species (`sharedFace.ts`), one canvas per wall pattern
// (`core/textures.ts`) — and freeing one of those because a single wearer of it
// was thrown away corrupts every *other* wearer. That is a far worse bug than
// the leak it would be fixing, and it is invisible until something re-renders.
//
// So resources carry their ownership on `userData`:
//
//  - {@link markShared} — "a cache owns me; never free me from a tree walk."
//    Applied at the point of caching, so a new cache cannot forget it by being
//    added somewhere `disposeTree` was never considered.
//  - {@link ownTextures} — "this material owns these textures even though it is
//    not currently pointing at them." The face system needs this: a face patch
//    paints FIVE expression canvases and `material.map` only ever references
//    one of them, so scanning the material's slots finds a fifth of the leak.
//
// Caches free their own resources through their own teardown functions
// (`disposeMaterialCache`, `disposeSharedFaces`), which is the only correct
// place to do it.
// =============================================================================

const SHARED_FLAG = 'lgpShared';
const OWNED_TEXTURES = 'lgpOwnedTextures';

interface HasUserData {
  userData: Record<string, unknown>;
}

/** Marks a cached texture/geometry/material so {@link disposeTree} leaves it alone. */
export function markShared<T extends HasUserData>(resource: T): T {
  resource.userData[SHARED_FLAG] = true;
  return resource;
}

/** True if `resource` belongs to a module-level cache — see {@link markShared}. */
export function isShared(resource: Partial<HasUserData> | null | undefined): boolean {
  return resource?.userData?.[SHARED_FLAG] === true;
}

/**
 * Declares textures a material owns but does not currently reference.
 *
 * Only needed where a material swaps between several textures it alone paid
 * for — expression sets, essentially. A texture that is always in a material
 * slot (`map`, `emissiveMap`, …) needs nothing: {@link disposeTree} finds it by
 * scanning the slots.
 */
export function ownTextures(material: Material, textures: Iterable<Texture>): void {
  (material as unknown as HasUserData).userData[OWNED_TEXTURES] = [...textures];
}

const shownSoon = new WeakMap<Material, readonly Texture[]>();
/** Pictures `material` will be swapped to in play, for the warm-ups to upload with the one it shows (`core/viewWarmup.ts`). */
export function showSoon(material: Material, textures: readonly Texture[]): void {
  shownSoon.set(material, textures);
}
export const texturesShownSoon = (material: Material): readonly Texture[] => shownSoon.get(material) ?? [];

/** three's clone drops the shader's own additions: a face keeps its line (`faceLine.ts`). */
function inkedClone<T extends Material>(material: T): T {
  const clone = material.clone();
  inkFace(clone);
  const soon = shownSoon.get(material);
  if (soon) shownSoon.set(clone, soon);
  return clone;
}

/**
 * **`material.clone()`, without serialising the textures it owns.**
 *
 * `Material.copy` deep-copies `userData` through `JSON.stringify`, and
 * {@link ownTextures} keeps a material's spare textures in there — so a clone
 * of a face material ran `Texture.toJSON` on every expression canvas the face
 * owns, and that encodes each canvas as a PNG (`canvas.toDataURL`). The crowd
 * clones its face material once per expression per eye colour: 152 ms of the
 * great hall banquet's build in Chromium (QA on #759), on the frame she walks
 * into the castle, and the same again for the park's crowd at boot. All of it
 * thrown away: the clone came out holding the PNGs as plain JSON, not as
 * textures, and owning nothing (Node checks saw it as `three`'s "Unable to
 * serialize Texture" warning, which `park-harness.mts` filters).
 *
 * The clone owns none of those textures here either — the original still
 * does, and {@link disposeTree} frees them through it. Every other key of
 * `userData` is copied exactly as `clone()` copies it.
 */
export function cloneMaterial<T extends Material>(material: T): T {
  const data = (material as unknown as HasUserData).userData;
  if (!(OWNED_TEXTURES in data)) return inkedClone(material);
  const owned = data[OWNED_TEXTURES];
  delete data[OWNED_TEXTURES];
  try {
    return inkedClone(material);
  } finally {
    data[OWNED_TEXTURES] = owned;
  }
}

/**
 * **Show `texture` in `material.map` — the one way to swap a face.**
 *
 * `material.needsUpdate = true` does not mean "the map changed". It bumps the
 * material's version, and three.js answers a new version by rebuilding the
 * material's program parameters and cache key (`WebGLPrograms.getParameters`)
 * on its next draw — measured at 9.5 MB/s of garbage and ~0.12 ms a frame in
 * the park, from faces swapping one canvas for another (the 120 fps plan,
 * step 5). Swapping one map for another needs none of that: the renderer
 * re-reads `material.map` into its uniform at the first draw of the material
 * in every render. The shader only changes if the swap changes something it
 * was compiled for — whether there is a map at all, the UV channel it reads,
 * or (for video) its colour space — and only then is the flag set.
 *
 * Swapping to the texture already showing is free, so a caller may call this
 * every frame. (`faceLife.ts` still only swaps on a transition; a blink that
 * never changes the texture should not even get here.)
 */
export function showMap(material: Material & { map: Texture | null }, texture: Texture | null): void {
  const was = material.map;
  if (was === texture) return;
  material.map = texture;
  if (inkFace(material)) material.needsUpdate = true;
  if (
    was === null ||
    texture === null ||
    was.channel !== texture.channel ||
    was.colorSpace !== texture.colorSpace ||
    (was as { isVideoTexture?: boolean }).isVideoTexture !== (texture as { isVideoTexture?: boolean }).isVideoTexture
  ) {
    material.needsUpdate = true;
  }
}

let rampTexture: DataTexture | null = null;

/** The shared 4-step gradient map. Built once, reused by every toon material. */
export function toonRamp(): DataTexture {
  if (rampTexture) return rampTexture;
  const data = new Uint8Array(TOON_RAMP.length);
  for (let i = 0; i < TOON_RAMP.length; i += 1) {
    data[i] = Math.round((TOON_RAMP[i] ?? 1) * 255);
  }
  const texture = new DataTexture(data, TOON_RAMP.length, 1, RedFormat, UnsignedByteType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  // The single most important `markShared` in the game: this one texture is the
  // `gradientMap` of EVERY toon material there is. A `disposeTree` that freed it
  // would blank the whole park's shading, not just the tree it was called on.
  markShared(texture);
  rampTexture = texture;
  return texture;
}

/** Steps between dark and fully lit on the ground, and how much of each step is blend. */
const GROUND_STEPS = 4;
const GROUND_BLEND = 0.7;

let groundRampTexture: DataTexture | null = null;

/**
 * The ground's gradient map: the same idea as {@link toonRamp}, with each step
 * melting into the next. It climbs as the light on the ground really does, so
 * the lawn keeps the brightness of the hour, and no edge runs across it.
 */
function groundRamp(): DataTexture {
  if (groundRampTexture) return groundRampTexture;
  const data = new Uint8Array(128);
  for (let i = 0; i < data.length; i += 1) {
    const facing = Math.max(0, ((i + 0.5) / data.length) * 2 - 1) * GROUND_STEPS;
    const step = Math.floor(facing);
    const t = Math.min(1, Math.max(0, (facing - step - (1 - GROUND_BLEND) / 2) / GROUND_BLEND));
    data[i] = Math.round(((step + t * t * (3 - 2 * t)) / GROUND_STEPS) * 255);
  }
  const texture = new DataTexture(data, data.length, 1, RedFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  groundRampTexture = markShared(texture);
  return texture;
}

/**
 * How much of its colour a lamp, a bulb or a lit sign makes for itself: enough
 * to read as lit after dark, with the rest left for the shading to shape.
 */
export const GLOW = 0.85;

/** How much of the way from the middle of the shadow map to its edge the shadows are whole. */
const SHADOW_FADES_FROM = 0.9;

/**
 * The three things three's toon shader cannot do, as switches in `defines`.
 *
 * `TOON_GLOW`: three adds one `emissive` colour to a whole material, which
 * would wash out a string of bulbs coloured one by one or the picture on a
 * screen. Here `emissive` is the **share** of whatever colour the surface has
 * at that point (paint, picture, vertex and instance colours together) that it
 * gives out, and the light falls on the rest.
 *
 * `TOON_LIFT`: each vertex's `color` has a fourth number, the share of its own
 * paint it gives out besides the light that falls on it, so an inside wall and
 * the stripe on it can be one mesh.
 *
 * `TOON_OWN_SHADE`: a side turned from the sun has its own thing in the way,
 * whatever the shadow map says. The map leaks a pale streak down such a side
 * where the edge of another shadow crosses it.
 */
function teachShaders(): void {
  if (ShaderChunk.emissivemap_fragment.includes('TOON_GLOW')) return;
  ShaderChunk.emissivemap_fragment += '\n#ifdef TOON_LIFT\n\ttotalEmissiveRadiance *= diffuseColor.rgb * diffuseColor.a;\n\tdiffuseColor.a = 1.0;\n#endif';
  ShaderChunk.emissivemap_fragment += '\n#ifdef TOON_GLOW\n\ttotalEmissiveRadiance *= diffuseColor.rgb;\n\tdiffuseColor.rgb *= 1.0 - emissive;\n#endif\n';
  const asks = '? getShadow( directionalShadowMap';
  if (!ShaderChunk.lights_fragment_begin.includes(asks)) throw new Error('toonMaterial: three.js no longer asks for the sun’s shadow the same way');
  ShaderChunk.lights_fragment_begin =
    '#ifdef TOON_OWN_SHADE\n#define TOON_FACING step( 0.0, dot( geometryNormal, directLight.direction ) ) *\n#else\n#define TOON_FACING\n#endif\n' +
    ShaderChunk.lights_fragment_begin.replace(asks, '? TOON_FACING getShadow( directionalShadowMap');
  // The shadows end where the map does: over its last stretch, not on a line.
  // (Not a lamp's own, whose map is all round it.)
  const answer = 'return mix( 1.0, shadow, shadowIntensity );';
  const [flat, round] = ShaderChunk.shadowmap_pars_fragment.split(/(?=float getPointShadow)/, 2) as [string, string?];
  if (!flat.includes(answer) || round === undefined) throw new Error('toonMaterial: three.js no longer answers for a shadow the same way');
  ShaderChunk.shadowmap_pars_fragment =
    flat.replaceAll(
      answer,
      `vec3 fromMiddle = abs( shadowCoord.xyz * 2.0 - 1.0 );
\t\t\tfloat faded = smoothstep( ${SHADOW_FADES_FROM.toFixed(2)}, 1.0, max( fromMiddle.x, max( fromMiddle.y, fromMiddle.z ) ) );
\t\t\treturn mix( 1.0, shadow, shadowIntensity * ( 1.0 - faded ) );`,
    ) + ShaderChunk.shadowmap_pars_fragment.slice(flat.length);
}

/** three's `copy`, and so its `clone`, leaves `defines` behind. */
class ToonMaterial extends MeshToonMaterial {
  override copy(source: this): this {
    super.copy(source);
    this.defines = { ...source.defines };
    return this;
  }
}

export interface ToonOptions {
  /** Optional canvas map (face patches, jumper decals, wall stone…). */
  map?: Texture;
  /** Use for face patches and any cut-out decal. */
  transparent?: boolean;
  /** Self-lit amount — for fairy lights, eyes-in-the-dark, ride bulbs. */
  emissive?: number;
  emissiveIntensity?: number;
  /** Set false for decals that sit on top of another surface. */
  depthWrite?: boolean;
  opacity?: number;
  side?: typeof BackSide | 0 | 2;
  /**
   * A tangent-space normal map — **only** with an ART_DIRECTION §7 exception:
   * the railway bridge's soft stone swells (`src/art/models/bridgeShell.ts`)
   * are the one today. The ramp is hard, so any normal detail becomes a band
   * edge; keep it broad and gentle.
   */
  normalMap?: Texture;
  /**
   * The normal map's strength, `x` and `y`. A mesh with no `tangent` attribute
   * has its tangent frame derived in the shader, and a glTF's UVs run `v` down,
   * so a map authored for one wants `y` negated (`GLTFLoader` does the same).
   */
  normalScale?: readonly [number, number];
  /** Multiply the colour by the mesh's own `color` attribute (per-stone tone, say). */
  vertexColors?: boolean;
  /**
   * Lights itself: the share of its own colour it gives out ({@link GLOW}), for
   * bulbs, lamps, screens and lit signs. Its colour may be changed while it
   * runs, as any material's may. Not with `emissive`, which adds a light of
   * another colour.
   */
  glow?: number;
  /** Each vertex gives out a share of its own paint: the fourth number of a four-number `color` (`world/joinedWalls.ts`). With `vertexColors`. */
  lift?: boolean;
  /** For a long thick wall: the side turned from the sun is in its own shade, with no streaks. */
  ownShade?: boolean;
  /** For what lies flat on another surface: `polygonOffsetFactor` and `Units` both. */
  polygonOffset?: number;
}

/**
 * The default material for every toy object in the park.
 *
 * `MeshToonMaterial` + the shared ramp. No roughness, no metalness, no
 * specular — a toy in this park is matte painted wood, not plastic.
 */
export function toonMaterial(colour: number, options: ToonOptions = {}): MeshToonMaterial {
  teachShaders();
  const material = new ToonMaterial();
  material.color.set(colour);
  material.gradientMap = toonRamp();
  if (options.map) material.map = options.map;
  inkFace(material);
  if (options.normalMap) {
    material.normalMap = options.normalMap;
    if (options.normalScale) material.normalScale.set(options.normalScale[0], options.normalScale[1]);
  }
  if (options.vertexColors) material.vertexColors = true;
  if (options.transparent) {
    material.transparent = true;
    material.depthWrite = options.depthWrite ?? false;
  }
  if (options.depthWrite !== undefined) material.depthWrite = options.depthWrite;
  if (options.opacity !== undefined) material.opacity = options.opacity;
  if (options.emissive !== undefined) {
    material.emissive = new Color(options.emissive);
    material.emissiveIntensity = options.emissiveIntensity ?? 1;
  }
  if (options.glow !== undefined || options.ownShade || options.lift) {
    material.defines = { ...material.defines, ...(options.glow === undefined ? {} : { TOON_GLOW: '' }), ...(options.lift ? { TOON_LIFT: '' } : {}), ...(options.ownShade ? { TOON_OWN_SHADE: '' } : {}) };
  }
  if (options.glow !== undefined) material.emissive.setScalar(options.glow);
  if (options.lift) material.emissive.setScalar(1);
  if (options.side !== undefined) material.side = options.side;
  if (options.polygonOffset !== undefined) {
    material.polygonOffset = true;
    material.polygonOffsetFactor = material.polygonOffsetUnits = options.polygonOffset;
  }
  return material;
}

/** {@link toonMaterial} for lawns, paths, water, glass and wide floors: its steps are blended ({@link groundRamp}). */
export function groundMaterial(colour: number, options: ToonOptions = {}): MeshToonMaterial {
  const material = toonMaterial(colour, options);
  material.gradientMap = groundRamp();
  return material;
}

/**
 * **An experiment: the ground outdoors in crisp steps too** (Jim, 31 December 2026). `?ground=` says how:
 * `grass` (crisp, the lawn's edges made of blades: `world/bandedGround.ts`), `grass-bands` (the same, the shadows' edges plain), `crisp` (the toys' own four steps), `soft` (those, with a narrow blend at each edge), `steps` (the
 * ground's own four, which go down with the hour, unblended) or `blended` (as it was).
 */
type GroundLook = 'grass' | 'grass-bands' | 'crisp' | 'soft' | 'steps' | 'blended';
const GROUND_LOOKS: readonly GroundLook[] = ['grass', 'grass-bands', 'crisp', 'soft', 'steps', 'blended'];
const askedLook = new URLSearchParams(typeof location === 'undefined' ? '' : (location.search ?? '')).get('ground');
export const groundLook: GroundLook = GROUND_LOOKS.find((look) => look === askedLook) ?? 'grass';
/** Half as wide as a `soft` edge, in N·L. */
const SOFT_EDGE = 0.02;
let outdoorRamp: DataTexture | null = null;

/** Lawns, hills, paths and gravel outdoors, in the look `?ground=` asks for. */
export function outdoorGround<T extends MeshToonMaterial>(material: T): T {
  if (groundLook === 'blended') return material;
  if (groundLook === 'crisp' || groundLook === 'grass' || groundLook === 'grass-bands') {
    material.gradientMap = toonRamp();
    return material;
  }
  if (!outdoorRamp) {
    const data = new Uint8Array(1024);
    for (let i = 0; i < data.length; i += 1) {
      const facing = ((i + 0.5) / data.length) * 2 - 1;
      let light = groundLook === 'steps' ? Math.floor(Math.max(0, facing) * GROUND_STEPS + 0.5) / GROUND_STEPS : TOON_RAMP[0];
      if (groundLook === 'soft') {
        for (let step = 1; step < TOON_RAMP.length; step += 1) {
          const t = Math.min(1, Math.max(0, (facing - (step / 2 - 1) + SOFT_EDGE) / (2 * SOFT_EDGE)));
          light += ((TOON_RAMP[step] as number) - (TOON_RAMP[step - 1] as number)) * t * t * (3 - 2 * t);
        }
      }
      data[i] = Math.round(light * 255);
    }
    outdoorRamp = new DataTexture(data, data.length, 1, RedFormat, UnsignedByteType);
    outdoorRamp.minFilter = outdoorRamp.magFilter = groundLook === 'soft' ? LinearFilter : NearestFilter;
    outdoorRamp.generateMipmaps = false;
    outdoorRamp.needsUpdate = true;
    markShared(outdoorRamp);
  }
  material.gradientMap = outdoorRamp;
  return material;
}

/**
 * How fur takes the light, from turned right away to facing it. No bands: hairs at
 * every angle blur the edge a smooth toy has, and hold more shade between them, so
 * its dark side is darker than {@link TOON_RAMP}'s. The last step up is the soft
 * bright edge where the light comes through the tips.
 */
const FUR_RAMP = [0.17, 0.2, 0.26, 0.36, 0.52, 0.72, 0.86, 0.93, 0.97, 1.0] as const;

/**
 * **An experiment: her fur in bands of its own shades, each one's edge made of tufts** (Jim, 31 December 2026:
 * *"and fur textre at the edges for the cat bus"*; `world/entrance/catFur.ts`). `?fur=blended` is as it was.
 */
export const furTufts = new URLSearchParams(typeof location === 'undefined' ? '' : (location.search ?? '')).get('fur') !== 'blended';
/** Which of {@link FUR_RAMP}'s shades are bands: few enough that a tuft of one shows on the next. */
const FUR_BANDS = [0, 0, 2, 2, 4, 4, 6, 6, 9, 9] as const;

let furRampTexture: DataTexture | null = null;

function furRamp(): DataTexture {
  if (furRampTexture) return furRampTexture;
  const texture = new DataTexture(Uint8Array.from(FUR_RAMP, (step, i) => Math.round((furTufts ? FUR_RAMP[FUR_BANDS[i]!]! : step) * 255)), FUR_RAMP.length, 1, RedFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = furTufts ? NearestFilter : LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  furRampTexture = markShared(texture);
  return texture;
}

/** {@link toonMaterial} for a furry coat: more between its lit side and its dark one ({@link FUR_RAMP}), and each corner's own shade (`world/entrance/catFur.ts`). */
export function furMaterial(options: ToonOptions = {}): MeshToonMaterial {
  return asFur(toonMaterial(0xffffff, { ...options, vertexColors: true }));
}

/** The same for a toon material made elsewhere, such as a face's. */
export function asFur(material: MeshToonMaterial): MeshToonMaterial {
  material.gradientMap = furRamp();
  material.vertexColors = true;
  return shadedOnly(material);
}

/**
 * Mixes a colour towards the ink plum and darkens it — the outline colour.
 *
 * Outlines are NEVER black. A black line around a pastel yellow mouse makes it
 * look like clip-art; a dark-plum-yellow line makes it look like it was painted
 * by hand.
 */
export function inkTint(colour: number, amount = 0.62): number {
  return new Color(colour).lerp(new Color(ART.ink), amount).multiplyScalar(0.86).getHex();
}

/**
 * What once made the dark shell round a part. The line is drawn over the whole
 * picture now (`core/inkPass.ts`), so this is three corners in one place,
 * carrying whatever `geometry` carries, and never drawn. It and `addOutline`
 * stay only until those who ask for them have been changed.
 */
export function outlineGeometry(geometry: BufferGeometry, _thickness?: number): BufferGeometry {
  const made = new BufferGeometry();
  for (const [name, { itemSize }] of Object.entries(geometry.attributes)) made.setAttribute(name, new BufferAttribute(new Float32Array(3 * itemSize), itemSize));
  if (geometry.index) made.setIndex([0, 1, 2]);
  made.setDrawRange(0, 0);
  return made;
}

/** Once a dark shell round `mesh`; now a mesh hung on nothing, as {@link outlineGeometry}'s. */
export function addOutline(mesh: Mesh, _thickness?: number, _colour?: number): Mesh {
  return new Mesh(outlineGeometry(mesh.geometry), notToon('ink', new MeshBasicMaterial({ side: BackSide })));
}
export const addSmoothOutline = addOutline;
export const addOutlineOf = (mesh: Mesh, _whole: BufferGeometry, _thickness?: number, _colour?: number): Mesh => addOutline(mesh);

/** Is this mesh an ink outline — an inverted hull, drawn back-faced in a basic material ({@link addOutline})? */
export function isOutlineMesh(mesh: Mesh): boolean {
  return mesh.material instanceof MeshBasicMaterial && mesh.material.side === BackSide;
}

/** Marks a mesh as a solid, shadow-casting part of the world. */
export function solid<T extends Mesh>(mesh: T): T {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Marks a mesh as a decal / shine / glow: lit, but casts and catches nothing. */
export function decal<T extends Mesh>(mesh: T): T {
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/** Frees the shared ramp. Only needed when tearing everything down. */
export function disposeMaterialCache(): void {
  rampTexture?.dispose();
  rampTexture = null;
  groundRampTexture?.dispose();
  groundRampTexture = null;
  furRampTexture?.dispose();
  furRampTexture = null;
}

/** Frees `texture` unless a cache owns it, or this walk has already freed it. */
function disposeTexture(value: unknown, freed: Set<Texture>): void {
  const texture = value as (Texture & { isTexture?: boolean }) | null | undefined;
  if (!texture || texture.isTexture !== true) return;
  if (isShared(texture) || freed.has(texture)) return;
  freed.add(texture);
  texture.dispose();
}

/**
 * Frees a material and every texture it owns.
 *
 * The slots are found by scanning the material's own properties for anything
 * with `isTexture`, rather than by listing `map`, `emissiveMap`, `alphaMap` and
 * the rest by hand: a hand-written list is a list somebody will forget to
 * extend, and the whole reason this function exists is that the old one only
 * ever looked at `map`.
 */
function disposeMaterial(material: Material, freed: Set<Texture>): void {
  if (isShared(material)) return;
  const owned = (material as unknown as HasUserData).userData[OWNED_TEXTURES];
  if (Array.isArray(owned)) for (const texture of owned) disposeTexture(texture, freed);
  for (const value of Object.values(material as unknown as Record<string, unknown>)) {
    disposeTexture(value, freed);
  }
  material.dispose();
}

/**
 * Frees a mesh tree built by an asset factory: geometries, materials, and the
 * materials' textures.
 *
 * **Textures were the missing third of this** until 27 July 2026. The character
 * creator's preview rebuilds its kid from scratch on every single tap — every
 * swatch, every hat, every pet — and each rebuild paints a fresh set of five
 * 512² face canvases (`faces.ts`, `paintExpressions`). Disposing only geometry
 * and materials left all five stranded on the GPU, so a child idly trying on
 * hats could run a phone out of texture memory before ever reaching the park.
 *
 * Shared resources are skipped — see the ownership note at the top of this file.
 * That is not a nicety: the pet models the same preview builds wear a face from
 * `sharedFace.ts`, whose geometry AND textures are cached across every pet in
 * the game, and this function was already freeing that shared geometry.
 */
export function disposeTree(root: { traverse(cb: (o: unknown) => void): void }): void {
  const freed = new Set<Texture>();
  root.traverse((object) => {
    const mesh = object as Partial<Mesh>;
    if (mesh.geometry && !isShared(mesh.geometry)) mesh.geometry.dispose();
    const material = mesh.material as Material | Material[] | undefined;
    if (Array.isArray(material)) for (const one of material) disposeMaterial(one, freed);
    else if (material) disposeMaterial(material, freed);
  });
}
