import {
  BufferGeometry, Color, CustomBlending, DepthTexture, Fog, Float32BufferAttribute, Group, Mesh, NearestFilter, NoBlending, OneFactor, ShaderMaterial, Sphere,
  OneMinusSrcAlphaFactor, UnsignedIntType, Vector2, WebGLRenderTarget, AddEquation,
  type BatchedMesh, type Camera, type InstancedMesh, type Material, type Object3D, type PerspectiveCamera, type Scene, type Side, type SkinnedMesh, type WebGLRenderer,
} from 'three';
import { notToon } from '../art/style/notToon';
import { INK_COLOUR, INK_FAINTEST, INK_FOLD, INK_WEIGHT, INK_WIDTH_GLSL, LAID, COPIES_TOO_SMALL_FOR_INK, inkCopies, inkMetres, inkPartOf, inkShownOf, inkSmallest, inkView, laidOf, outlineStaysOn, isShadedOnly, noInkOf } from './inkLook';
import { CULLS_ITSELF } from '../world/cullSquares';
import { BEND_NORMAL, BEND_PARS, BEND_POSITION, bendUniforms, TUFT_LEAN } from './bladeBend';
import { pictureOrigin, pictureSize, pictureSlot } from './pictureView';
import { RainbowBand } from './rainbowBand';

/**
 * **The ink line: one owner, for the whole screen.**
 *
 * Nothing in the park carries an outline of its own. Just before a view's first
 * solid thing is drawn, everything solid in it is drawn once more into a hidden
 * picture — which way each surface faces, which part it belongs to, and how far
 * away it is. After the solid things and before the see-through ones, a line is
 * drawn wherever that picture changes from one pixel to the next: round every
 * thing, along every fold, and where two parts meet.
 *
 * The order in a frame is: hidden picture, solid scene, sky, lines, **weather**
 * ({@link WEATHER_ORDER}), then glass, water and labels. {@link InkPass.depth}
 * is how far everything is, and any later full-screen effect may read it:
 * no second drawing of the scene is needed.
 *
 * **What is got out of her way keeps its lines** (`outlineStays`). It has a
 * hidden picture to itself, taken only while there is something in it, so that
 * she keeps her own lines behind it; its lines are drawn after the glass and
 * water, where nothing solid stands nearer.
 */

/** Where in the see-through queue the lines go: before everything. */
const INK_ORDER = -1e9;
/** The `renderOrder` for the `Group` of a full-screen effect that lies over the lines and under glass and labels. */
export const WEATHER_ORDER = -1e8;

/** Where the lines of what is got out of her way go: over water and glass, under the rainbow and labels. */
const GHOST_ORDER = 2;

/** What a drawn thing is, as far as the hidden picture's program cares. */
const Kind = { Plain: 0, Instanced: 1, Batched: 2, Skinned: 3 } as const;
type Kind = (typeof Kind)[keyof typeof Kind];

const _sphere = /* @__PURE__ */ new Sphere();
const _size = /* @__PURE__ */ new Vector2();
const _origin = /* @__PURE__ */ new Vector2();
const _clear = /* @__PURE__ */ new Color();

export class InkPass {
  /** How many things the last hidden picture drew. */
  drawn = 0;
  /** Set by an effect that reads {@link depth}: far things are then kept in it, though their lines have faded. */
  keepFar = false;
  /**
   * The hidden pictures: one for each view of the screen (`pictureView.ts`),
   * each the size of its own view, so two of different sizes are not resized
   * twice a frame. One view, or a picture drawn into a target, has only the
   * first. The shaders are shared by them all.
   */
  private readonly targets: (WebGLRenderTarget | null)[] = [null];
  /** Which of {@link targets} the picture being drawn is. */
  private slot = 0;
  private readonly hidden = new Map<number, ShaderMaterial>();
  private readonly first: Mesh;
  private readonly lines: Mesh;
  private readonly composite = inkMaterial();
  /** The same again for what is drawn as its outline alone: one for each view, as {@link targets}, made when a view first has such a thing. */
  private readonly ghosts: (WebGLRenderTarget | null)[] = [null];
  private readonly ghostComposite = inkMaterial(true);
  private readonly ghostLines: Mesh;
  private readonly ghostItems: Item[] = [];
  readonly root = new Group();
  /** The rainbow round whatever is lit, from the same shaders. */
  readonly rainbow = new RainbowBand(this.root);
  private armed: Camera | null = null;
  private backdrop: () => void = () => undefined;
  private behind: () => void = () => undefined;

  constructor() {
    const screen = new BufferGeometry();
    screen.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const nothing = new BufferGeometry();
    nothing.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
    nothing.setDrawRange(0, 0);
    // Solid, so it is in the solid queue; first of all, so the hidden picture is taken before anything is on the screen.
    const cue = notToon('ink', new ShaderMaterial({ depthTest: false, depthWrite: false, colorWrite: false, vertexShader: 'void main(){ gl_Position = vec4(2.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.0); }' }));
    this.first = new Mesh(nothing, cue);
    this.lines = new Mesh(screen, this.composite);
    this.ghostLines = new Mesh(screen.clone(), this.ghostComposite);
    this.ghostLines.name = 'inkPassOutlines';
    // A group of its own: the pass's is drawn before everything see-through, name tags go over this.
    const late = new Group();
    this.ghostLines.renderOrder = GHOST_ORDER;
    this.first.name = 'inkPassCue';
    this.lines.name = 'inkPassLines';
    this.root.name = 'inkPass';
    this.root.renderOrder = INK_ORDER;
    for (const mesh of [this.first, this.lines, this.ghostLines]) {
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.raycast = () => undefined;
      // The ferris car's second view draws a layer of its own.
      mesh.layers.enableAll();
      (mesh === this.ghostLines ? late : this.root).add(mesh);
    }
    this.root.add(late);
    this.root.userData[CULLS_ITSELF] = 'ink lines: the whole screen, always';
    this.root.visible = false;
    this.first.onBeforeRender = (renderer, view, camera) => { if (camera !== this.armed) return; this.picture(renderer, view as Scene, camera); this.backdrop(); };
    // The first of the see-through queue: all the solid things are drawn.
    this.lines.onBeforeRender = (_renderer, _view, camera) => { if (camera === this.armed) this.behind(); };
  }

  /** How far away every solid thing is, as the hidden picture has it: a depth buffer, `1` where there is only sky. Null before the first frame. */
  get depth(): DepthTexture | null { return this.targets[this.slot]?.depthTexture ?? null; }

  /** The bytes the hidden picture holds. */
  get bytes(): number {
    let bytes = 0;
    for (const target of [...this.targets, ...this.ghosts]) if (target) bytes += target.width * target.height * 8;
    return bytes;
  }

  /**
   * Draws `scene` with its lines. `backdrop` clears the screen for it, once the
   * hidden picture is taken: nothing may touch the screen before that, or a
   * phone must put its half-drawn screen away and fetch it back. `behind` paints
   * what lies behind it all, the sky, where the solid things have left room.
   */
  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, backdrop: () => void = () => undefined, behind: () => void = () => undefined): void {
    this.armed = camera;
    this.slot = pictureSlot(renderer);
    this.backdrop = backdrop;
    this.behind = behind;
    if (this.root.parent !== scene) scene.add(this.root);
    this.root.visible = true;
    this.rainbow.prepare(scene, this.slot);
    try { renderer.render(scene, camera); } finally { this.armed = null; this.root.visible = false; }
  }

  /**
   * Compiles what the hidden picture and the lines will want for `objects`, so
   * that no shader is made in play. Returns the materials, to wait for.
   */
  warm(renderer: WebGLRenderer, objects: readonly Object3D[], scene: Scene, camera: Camera): Material[] {
    const wanted = new Map<Material, [Mesh, Material]>();
    for (const object of objects) {
      const mesh = object as Mesh;
      if (!mesh.isMesh || mesh === this.ghostLines || this.root.children.includes(mesh)) continue;
      for (const own of [mesh.material].flat() as Material[]) {
        const hidden = this.material(mesh, mesh.geometry, own.side);
        if (!wanted.has(hidden)) wanted.set(hidden, [mesh, hidden]);
      }
    }
    const before = renderer.getRenderTarget();
    const used = new Set<Material>();
    const compile = (meshes: readonly Mesh[]): void => {
      const list = { traverse: (visit: (object: Object3D) => void) => meshes.forEach(visit), traverseVisible: () => undefined } as unknown as Object3D;
      for (const material of renderer.compile(list, camera, scene) ?? []) used.add(material);
    };
    // Compiled as they are drawn: into a target, which is another program from the screen's.
    renderer.setRenderTarget(this.targets[0] ?? this.sized(0, 1, 1));
    try {
      compile(this.rainbow.passes);
      for (const [mesh, hidden] of wanted.values()) {
        const own = mesh.material;
        mesh.material = hidden;
        try { compile([mesh]); } finally { mesh.material = own; }
        // three leaves a compiled material unmarked until it is first drawn, and
        // then looks its shader up again, by the number of lamps lit among the
        // rest: one first drawn after dark was made anew, in play. This one is
        // the same under any lamps, so it is marked as looked up now.
        (renderer.properties.get(hidden) as { __version?: number }).__version = hidden.version;
      }
    } finally {
      renderer.setRenderTarget(before);
    }
    compile([this.first, this.lines, this.ghostLines, this.rainbow.mesh]);
    return [...used];
  }

  private picture(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
    const lens = camera as PerspectiveCamera;
    const fog = scene.fog instanceof Fog ? scene.fog : null;
    // Where the last of a line has faded, through this lens and this haze.
    const tall = lens.projectionMatrix.elements[5]!;
    const metres = inkMetres(tall);
    const reach = Math.min((metres * tall) / (INK_WEIGHT.least * INK_FAINTEST), fog?.far ?? 1e9);
    const smallest = inkSmallest(tall);
    const before = renderer.getRenderTarget();
    // As big as the picture: the target's, or this view's part of the screen.
    pictureSize(renderer, _size);
    pictureOrigin(renderer, _origin);
    const slot = pictureSlot(renderer);
    const target = this.sized(slot, _size.x, _size.y);
    const lists = renderer.renderLists.get(scene, 0);
    this.ghostItems.length = 0;
    for (const item of lists.transparent as unknown as Item[]) if (outlineStaysOn(item.material) && (item.object as Mesh).isMesh) this.ghostItems.push(item);
    renderer.getClearColor(_clear);
    const alpha = renderer.getClearAlpha();
    target.scissorTest = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    renderer.clear(true, true, false);
    // Only part of the picture is being drawn on: only that part of this, and as much round it as a line looks across.
    // The screen's scissor is in the canvas's pixels and this picture starts at its view's own corner.
    if (!before && renderer.getScissorTest()) {
      renderer.getScissor(target.scissor).multiplyScalar(renderer.getPixelRatio());
      const x = target.scissor.x - _origin.x;
      // flat-ok: a scissor's corner in the canvas's pixels, not a height in the park.
      const y = target.scissor.y - _origin.y;
      const { z, w } = target.scissor;
      const left = Math.max(0, Math.floor(x) - LINE_LOOKS);
      const foot = Math.max(0, Math.floor(y) - LINE_LOOKS);
      const right = Math.ceil(x + z) + LINE_LOOKS;
      const top = Math.ceil(y + w) + LINE_LOOKS;
      // A view among others is scissored to the whole of itself: all of this picture, then.
      if (left > 0 || foot > 0 || right < _size.x || top < _size.y) {
        target.scissor.set(left, foot, right - left, top - foot);
        target.scissorTest = true;
        renderer.setRenderTarget(target);
      }
    }
    const view: View = { renderer, scene, camera, tall, reach, smallest };
    inkCopies.smallest = this.keepFar ? 0 : smallest;
    let drawn = 0;
    for (const item of lists.opaque as unknown as Item[]) {
      const { material } = item;
      if (!material.depthWrite || !material.depthTest || !material.colorWrite) continue;
      if (this.hide(item, view)) drawn += 1;
    }
    inkCopies.smallest = 0;
    this.drawn = drawn;
    this.rainbow.picture(renderer, scene, camera, _size, before ? 0 : renderer.getPixelRatio(), target.depthTexture!, (object, geometry, side) => this.material(object, geometry, side), slot);
    const ghosts = this.ghostItems.length > 0;
    // This view's own, as the first is: what hides her in one half is not in the other's.
    let outlines = this.ghosts[slot] ?? null;
    if (ghosts) {
      outlines = this.sized(slot, _size.x, _size.y, this.ghosts);
      outlines.scissor.copy(target.scissor);
      outlines.scissorTest = target.scissorTest;
      renderer.setRenderTarget(outlines);
      renderer.clear(true, true, false);
      for (const item of this.ghostItems) this.hide(item, view);
    }
    this.ghostItems.length = 0;
    this.ghostLines.geometry.setDrawRange(0, ghosts ? 3 : 0);
    renderer.setClearColor(_clear, alpha);
    renderer.setRenderTarget(before);

    for (const [{ uniforms: u }, of] of [[this.composite, target], [this.ghostComposite, outlines ?? target]] as const) {
      u['hidden']!.value = of.texture;
      u['deep']!.value = of.depthTexture;
      (u['size']!.value as Vector2).copy(_size);
      (u['range']!.value as Vector2).set(lens.near, lens.far);
      (u['mist']!.value as Vector2).set(fog?.near ?? 1e8, fog?.far ?? 1e9);
      u['reach']!.value = reach;
    }
    this.ghostComposite.uniforms['solid']!.value = target.depthTexture;
    inkView.lens.value.set(tall, _size.y / 2);
    inkView.weight.value.set(metres, INK_WEIGHT.least, INK_WEIGHT.most);
  }

  /** Draws one thing into the hidden picture that is set; false if it is too far off or too small to have a line. */
  private hide({ object, geometry, material, group }: Item, { renderer, scene, camera, tall, reach, smallest }: View): boolean {
    if (object === this.first || !(object as Mesh).isMesh) return false;
    object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
    const kind = kindOf(object);
    if (!this.keepFar) {
      if (smallest > 0 && object.userData[COPIES_TOO_SMALL_FOR_INK] === true) return false;
      const sphere = (object as InstancedMesh).boundingSphere ?? geometry.boundingSphere;
      if (sphere) {
        const { center, radius } = _sphere.copy(sphere).applyMatrix4(object.modelViewMatrix);
        const away = -center.z;
        if (away - radius > reach || (away > radius && radius * tall < smallest * away)) return false;
      }
    }
    object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
    if (kind === Kind.Batched) object.onBeforeRender(renderer, scene, camera, geometry, material, group);
    const laid = laidOf(material);
    const inked = noInkOf(material) === null && laid === null;
    const draw = this.material(object, geometry, material.side);
    // A part made of several colours is several parts: a merged mesh carries its parts' colours.
    draw.uniforms['byColour']!.value = inked && !isShadedOnly(material) && (geometry.getAttribute('color')?.itemSize ?? 0) >= 3 ? 1 : 0;
    const mixed = inked ? Math.imul(inkPartOf(object), 40503) & 0xffff : 0;
    // What is laid in the ground must win over it here as it does on the screen.
    draw.polygonOffset = material.polygonOffset;
    draw.polygonOffsetFactor = material.polygonOffsetFactor;
    draw.polygonOffsetUnits = material.polygonOffsetUnits;
    // A thing fading in says how much of its line is there, in place of half its number (`FADING`).
    const shown = inked ? inkShownOf(material) : 1;
    (draw.uniforms['part']!.value as Vector2).set(laid ? LAID[laid] : shown < 1 ? shown : (mixed & 255) / 255, shown < 1 ? 2 - (mixed % 3) / 255 : inked ? (1 + ((mixed >> 8) % 255)) / 255 : 0);
    draw.uniformsNeedUpdate = true;
    renderer.renderBufferDirect(camera, scene, geometry, draw, object, group);
    return true;
  }

  private sized(slot: number, width: number, height: number, kept: (WebGLRenderTarget | null)[] = this.targets): WebGLRenderTarget {
    let target = kept[slot] ?? null;
    if (!target) {
      target = hiddenTarget(width, height);
      kept[slot] = target;
    } else if (target.width !== width || target.height !== height) target.setSize(width, height);
    return target;
  }

  /**
   * What `object` is drawn into the hidden picture with. One for each kind of
   * thing the renderer writes a different shader for, and never one between two:
   * going from one kind to the other it would look the shader up again, by the
   * number of lamps lit among the rest, and make a new one in play at dusk.
   */
  private material(object: Object3D, geometry: BufferGeometry, side: Side): ShaderMaterial {
    const { instanceColor, _colorsTexture } = object as { instanceColor?: unknown; _colorsTexture?: unknown };
    const morphs = geometry.morphAttributes.position?.length ?? 0;
    const bends = geometry.attributes[TUFT_LEAN] !== undefined;
    const key = kindOf(object) + side * 4 + (instanceColor ? 16 : 0) + (_colorsTexture ? 32 : 0) + (geometry.attributes['normal'] ? 64 : 0) + (geometry.morphAttributes.normal ? 128 : 0) + (bends ? 256 : 0) + morphs * 512;
    let material = this.hidden.get(key);
    if (!material) this.hidden.set(key, (material = hiddenMaterial(side, bends)));
    return material;
  }

  /** Lets the hidden picture and the scene go, and keeps the shaders: for a pass that draws a picture now and then. */
  rest(): void {
    this.rainbow.letGo();
    this.root.removeFromParent();
    for (const kept of [this.targets, this.ghosts]) {
      for (let slot = 0; slot < kept.length; slot += 1) {
        const target = kept[slot];
        target?.depthTexture?.dispose();
        target?.dispose();
        kept[slot] = null;
      }
    }
  }

  dispose(): void {
    this.rest();
    this.rainbow.dispose();
    for (const material of this.hidden.values()) material.dispose();
    this.composite.dispose();
    this.ghostComposite.dispose();
    this.ghostLines.geometry.dispose();
    this.lines.geometry.dispose();
    this.first.geometry.dispose();
    (this.first.material as Material).dispose();
  }
}

/** One thing in a renderer's list, and what it is drawn into the hidden picture for. */
interface Item { readonly object: Object3D; readonly geometry: BufferGeometry; readonly material: Material; readonly group: never }
interface View { readonly renderer: WebGLRenderer; readonly scene: Scene; readonly camera: Camera; readonly tall: number; readonly reach: number; readonly smallest: number }

function hiddenTarget(width: number, height: number): WebGLRenderTarget {
  const target = new WebGLRenderTarget(width, height, { minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
  target.depthTexture = new DepthTexture(width, height, UnsignedIntType);
  return target;
}

/** A part's second byte is never above 252 of 255 but for a thing fading in, whose first byte is then how much of its line shows. */
const FADING = '0.9915';

/** Which way a surface faces, in two bytes, and which part it is, in two more. `bends`: grass, bent as its own shader bends it (`bladeBend.ts`). */
function hiddenMaterial(side: Side, bends = false): ShaderMaterial {
  return notToon('ink', new ShaderMaterial({
    side,
    blending: NoBlending,
    // `lit`: where in depth the rainbow's thing starts and how deep it is, when only that is wanted (`rainbowBand.ts`).
    uniforms: { part: { value: new Vector2() }, byColour: { value: 0 }, lit: { value: new Vector2() }, ...(bends ? bendUniforms() : {}) },
    vertexShader: /* glsl */ `
      #include <common>
      #include <batching_pars_vertex>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      attribute vec3 color;
      uniform vec2 part;
      uniform float byColour;
      varying vec3 vFacing;
      flat varying vec2 vPart;
      ${bends ? BEND_PARS : ''}
      void main() {
        #include <morphinstance_vertex>
        #include <batching_vertex>
        #include <beginnormal_vertex>
        ${bends ? BEND_NORMAL : ''}
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        ${bends ? BEND_POSITION : ''}
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vFacing = transformedNormal;
        vec2 own = byColour * vec2(dot(color, vec3(3.1, 7.7, 5.3)), dot(color, vec3(11.9, 2.3, 17.1)));
        #ifdef USE_INSTANCING
          own += vec2(dot(instanceMatrix[3].xyz, vec3(0.618, 0.414, 0.732)), dot(instanceMatrix[3].xyz, vec3(0.324, 0.755, 0.570)));
        #endif
        #ifdef USE_BATCHING
          own += vec2(dot(batchingMatrix[3].xyz, vec3(0.618, 0.414, 0.732)), dot(batchingMatrix[3].xyz, vec3(0.324, 0.755, 0.570)));
        #endif
        vPart = part.y > 1.5 ? vec2(part.x, part.y - 1.0) : part.y > 0.0 ? vec2(fract(part.x + own.x), 0.01 + 0.98 * fract(part.y + own.y)) : part;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vFacing;
      flat varying vec2 vPart;
      uniform vec2 lit;
      void main() {
        if (lit.y > 0.0) { gl_FragColor = vec4(clamp((1.0 / gl_FragCoord.w - lit.x) / lit.y, 0.0, 0.996)); return; }
        vec3 n = normalize(vFacing);
        ${bends ? '' : `#ifdef DOUBLE_SIDED
          if (!gl_FrontFacing) n = -n;
        #endif`}
        n /= abs(n.x) + abs(n.y) + abs(n.z);
        vec2 folded = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
        gl_FragColor = vec4(folded * 0.5 + 0.5, vPart);
      }`,
  }));
}

/** Draws the lines of a hidden picture. `ghosts`: of the one of what is drawn as its outline alone, where nothing in the other stands nearer. */
function inkMaterial(ghosts = false): ShaderMaterial {
  return notToon('ink', new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: {
      hidden: { value: null }, deep: { value: null }, size: { value: new Vector2() }, range: { value: new Vector2() }, mist: { value: new Vector2() }, reach: { value: 0 },
      lens: inkView.lens, weight: inkView.weight, ...(ghosts ? { solid: { value: null } } : {}), ink: { value: new Color(INK_COLOUR) },
    },
    vertexShader: 'varying vec2 at; void main(){ at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 at;
      uniform sampler2D hidden, deep;
      ${ghosts ? 'uniform sampler2D solid;' : ''}
      uniform vec2 size, range, mist, lens;
      uniform vec3 weight, ink;
      uniform float reach;
      ${INK_WIDTH_GLSL}
      float metres(float d) { return range.x * range.y / (range.y - d * (range.y - range.x)); }
      float away(vec2 p) { return metres(texture2D(deep, p).x); }
      vec3 facing(vec2 e) {
        e = e * 2.0 - 1.0;
        vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
        if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
        return normalize(n);
      }
      vec4 h0; vec3 n0; float z0; float shown = 1.0;
      // Whether a line lies between here and there: another part, a fold of 44 degrees or a step in distance.
      bool parted(vec2 p, float z) {
        vec4 h = texture2D(hidden, p);
        bool other = any(greaterThan(abs(h.zw - h0.zw), vec2(0.002)));
        // Neither has a line of its own: the edge of a path on the grass, or nothing.
        if (h.w == 0.0 && h0.w == 0.0) return other;
        bool line = (other || dot(facing(h.xy), n0) < ${INK_FOLD} || abs(z - z0) > 0.03 * min(z, z0)) && (z < z0 ? h.w : h0.w) > 0.0;
        if (line && h.w > ${FADING}) shown = min(shown, h.z);
        return line;
      }
      bool parted(vec2 p) { return parted(p, away(p)); }
      // The share of a disc cut off by a straight edge this far from its middle, in radii.
      float slice(float x) { return (acos(x) - x * sqrt(1.0 - x * x)) * 0.31831; }
      void main() {
        z0 = away(at);
        vec2 spots[8]; float zs[8];
        float nearest = z0;
        float most = weight.z * lens.y + 1.0;
        for (int k = 0; k < 8; k++) {
          float t = float(k) * 0.7854;
          spots[k] = at + vec2(cos(t), sin(t)) * most / size;
          zs[k] = away(spots[k]);
          nearest = min(nearest, zs[k]);
        }
        if (nearest >= reach) discard;
        ${ghosts ? 'if (metres(texture2D(solid, at).x) < nearest - 0.05) discard;' : ''}
        h0 = texture2D(hidden, at);
        n0 = facing(h0.xy);
        if (h0.w > ${FADING}) shown = h0.z;
        bool any_ = false;
        for (int k = 0; k < 8; k++) if (parted(spots[k], zs[k])) { any_ = true; break; }
        if (!any_) discard;
        vec2 wide = inkWidth(nearest, lens.x, lens.y, weight);
        // The share of a small disc that lies across an edge, as cover: smooth
        // along a slanted edge, though each look is at one whole pixel.
        int looks = wide.x > 1.5 ? 24 : 16;
        float across = 0.0;
        for (int k = 0; k < looks; k++) {
          float r = sqrt((float(k) + 0.5) / float(looks));
          float t = float(k) * 2.39996;
          if (parted(at + vec2(cos(t), sin(t)) * r * (wide.x + 1.0) / size)) across += 1.0;
        }
        float cover = smoothstep(slice((wide.x + 0.6) / (wide.x + 1.0)), slice(max(wide.x - 0.6, 0.0) / (wide.x + 1.0)), across / float(looks));
        if (cover <= 0.0) discard;
        // Inside a part hardly wider than its own lines (a foot, an ear's tip,
        // a finger) the ink keeps to the outside, or it would fill the part in.
        if (h0.w > 0.0) {
          float room = 1.0;
          for (int k = 0; k < 4; k++) {
            float t = float(k) * 0.7854;
            vec2 way = vec2(cos(t), sin(t)) * wide.x / size;
            if (parted(at + way * 2.5) && parted(at - way * 2.5)) room = min(room, 0.0);
            else if (parted(at + way * 4.0) && parted(at - way * 4.0)) room = min(room, 0.5);
          }
          cover *= mix(0.25, 1.0, room);
        }
        // It goes into the haze as the thing it is on does.
        cover *= wide.y * (1.0 - smoothstep(mist.x, mist.y, nearest));
        cover *= shown;
        gl_FragColor = vec4(ink, 1.0);
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * cover, cover);
      }`,
  }));
}

const kindOf = (object: Object3D): Kind =>
  (object as SkinnedMesh).isSkinnedMesh ? Kind.Skinned : (object as BatchedMesh).isBatchedMesh ? Kind.Batched : (object as InstancedMesh).isInstancedMesh ? Kind.Instanced : Kind.Plain;

/** Furthest a line looks for the edge it is on, screen pixels, and a little over: `inkLook.ts`'s heaviest line on the tallest screen, four times its half. */
const LINE_LOOKS = 24;

/** One for the screen and one for each picture drawn into a target, so that a telly's never resizes the screen's. */
const passes = new WeakMap<WebGLRenderer | WebGLRenderTarget, InkPass>();

/** The pass `renderer`'s picture is drawn with — the screen's, or the one for the target it is drawing into . */
export function inkPassOf(renderer: WebGLRenderer): InkPass {
  const into = renderer.getRenderTarget() as WebGLRenderTarget | null;
  const found = passes.get(into ?? renderer);
  if (found) return found;
  const pass = new InkPass();
  passes.set(into ?? renderer, pass);
  into?.addEventListener('dispose', () => {
    pass.dispose();
    passes.delete(into);
  });
  return pass;
}

/** `renderer.render`, with the ink line: how every picture of the toy world is drawn. `backdrop` and `behind` as {@link InkPass.render}. */
export function renderInked(renderer: WebGLRenderer, scene: Scene, camera: Camera, backdrop?: () => void, behind?: () => void): void {
  inkPassOf(renderer).render(renderer, scene, camera, backdrop, behind);
}
