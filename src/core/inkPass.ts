import {
  BufferGeometry, Color, CustomBlending, DepthTexture, DoubleSide, Fog, Float32BufferAttribute, Group, Mesh, NearestFilter, NoBlending, OneFactor, ShaderMaterial, Sphere,
  SrcAlphaFactor, UnsignedIntType, Vector2, WebGLRenderTarget, ZeroFactor, AddEquation,
  type BatchedMesh, type Camera, type InstancedMesh, type Material, type Object3D, type PerspectiveCamera, type Scene, type Side, type SkinnedMesh, type Texture, type WebGLRenderer,
} from 'three';
import { ART } from '../art/style/artPalette';
import { CULLS_ITSELF } from '../world/cullSquares';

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
 * The order in a frame is: hidden picture, solid scene, lines, **weather**
 * ({@link WEATHER_ORDER}), then glass, water and labels. {@link InkPass.depth}
 * is how far everything is, and any later full-screen effect may read it:
 * no second drawing of the scene is needed.
 */

/** Where in the see-through queue the lines go: before everything. */
const INK_ORDER = -1e9;
/** The `renderOrder` for the `Group` of a full-screen effect that lies over the lines and under glass and labels. */
export const WEATHER_ORDER = -1e8;

/** How the line looks. */
export interface InkLook {
  /** What the line is drawn in. */
  colour: number;
  /** How much of the surface's own colour shows through it: 0 is solid ink, and more is a darker shade of what it lies on. */
  keep: number;
}

export const INK_BLACK: Readonly<InkLook> = { colour: ART.ink, keep: 0 };

/** Half a line's width in metres on the thing, held between a least and a most on the screen (in half screen heights). */
export const INK_WIDTH = { metres: 0.007, least: 0.0009, most: 0.00325 } as const;

/**
 * A line that ought to be this share of the thinnest that can be drawn is not
 * drawn at all, and fades in from there: so it is also where the hidden picture
 * may stop, and nothing pops ({@link inkReach}).
 */
const INK_FAINTEST = 0.15;
/** Metres from the eye at which the last of a line has faded, through a lens this long (`projectionMatrix[5]`). */
export const inkReach = (lens: number): number => (INK_WIDTH.metres * lens) / (INK_WIDTH.least * INK_FAINTEST);

/** GLSL: half a line's width in pixels at `away` metres, and how strongly it is drawn once it can get no thinner. */
export const INK_WIDTH_GLSL = /* glsl */ `
  vec2 inkWidth(float away, float lens, float halfHeight) {
    float wide = ${INK_WIDTH.metres} * lens / away * halfHeight;
    float least = ${INK_WIDTH.least} * halfHeight;
    return vec2(clamp(wide, least, ${INK_WIDTH.most} * halfHeight), clamp((wide / least - ${INK_FAINTEST}) / ${1 - INK_FAINTEST}, 0.0, 1.0));
  }`;

/** What a drawn thing is, as far as the hidden picture's program cares. */
const Kind = { Plain: 0, Instanced: 1, Batched: 2, Skinned: 3 } as const;
type Kind = (typeof Kind)[keyof typeof Kind];

export interface InkOptions {
  /** 1 is a hidden pixel for every pixel of the screen. */
  scale: number;
  /** Lines fade out by this many metres from the eye; `Infinity` leaves it to the fog. */
  reach: number;
  /** Things wholly beyond `reach` are left out of the hidden picture. */
  cut: boolean;
  /** 2x2 hidden pixels a pixel and four looks, or one look at a disc. */
  disc: boolean;
  /** Skip pixels with nothing within reach near them. */
  early: boolean;
  /** TRIAL (a): painted features are parts of their own in the hidden picture. */
  regions?: boolean;
}

const _sphere = /* @__PURE__ */ new Sphere();
const _size = /* @__PURE__ */ new Vector2();
const _clear = /* @__PURE__ */ new Color();

export class InkPass {
  readonly options: InkOptions = { scale: 1, reach: Infinity, cut: false, disc: true, early: true };
  /** Off is today's picture with no hidden drawing at all. */
  enabled = true;
  /** How many things the last hidden picture drew. */
  drawn = 0;
  look: Readonly<InkLook> = INK_BLACK;
  private target: WebGLRenderTarget | null = null;
  private readonly hidden = new Map<number, ShaderMaterial>();
  private readonly first: Mesh;
  private readonly lines: Mesh;
  private composite: ShaderMaterial;
  private compositeKey = '';
  /** The height lines are a share of, when a picture is a piece of a taller screen. */
  screenHeight = 0;
  readonly root = new Group();
  private armed: Camera | null = null;
  private backdrop: () => void = () => undefined;

  constructor(scene: Scene) {
    const screen = new BufferGeometry();
    screen.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const nothing = new BufferGeometry();
    nothing.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
    nothing.setDrawRange(0, 0);
    this.composite = inkMaterial(this.options);
    this.compositeKey = `${this.options.disc}${this.options.early}`;
    // Solid, so it is in the solid queue; first of all, so the hidden picture is taken before anything is on the screen.
    const cue = new ShaderMaterial({ depthTest: false, depthWrite: false, colorWrite: false, vertexShader: 'void main(){ gl_Position = vec4(2.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.0); }' });
    this.first = new Mesh(nothing, cue);
    this.lines = new Mesh(screen, this.composite);
    this.first.name = 'inkPassCue';
    this.lines.name = 'inkPassLines';
    this.root.name = 'inkPass';
    this.root.renderOrder = INK_ORDER;
    for (const mesh of [this.first, this.lines]) {
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.raycast = () => undefined;
      this.root.add(mesh);
    }
    this.root.userData[CULLS_ITSELF] = 'ink lines: the whole screen, always';
    this.root.visible = false;
    this.first.onBeforeRender = (renderer, view, camera) => { if (camera !== this.armed) return; this.picture(renderer, view as Scene, camera); this.backdrop(); };
    scene.add(this.root);
  }

  /** How far away every solid thing is, as the hidden picture has it: a depth buffer, `1` where there is only sky. Null before the first frame. */
  get depth(): DepthTexture | null { return this.target?.depthTexture ?? null; }

  /** The bytes the hidden picture holds. */
  get bytes(): number { return this.target ? this.target.width * this.target.height * 8 : 0; }

  /** Draws `render`'s one view with its lines. Any other view of the scene drawn at other times has none. */
  during(camera: Camera, render: () => void, backdrop: () => void = () => undefined): void {
    this.backdrop = backdrop;
    if (!this.enabled) backdrop();
    this.armed = this.enabled ? camera : null;
    this.root.visible = this.enabled;
    if (!this.enabled && this.target) { this.target.depthTexture?.dispose(); this.target.dispose(); this.target = null; }
    try { render(); } finally { this.armed = null; this.root.visible = false; }
  }

  private picture(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
    const { scale, cut } = this.options;
    const fogFar = scene.fog instanceof Fog ? scene.fog.far : Infinity;
    const reach = Math.min(this.options.reach, cut ? Math.min(inkReach((camera as PerspectiveCamera).projectionMatrix.elements[5]!), fogFar) : Infinity);
    renderer.getDrawingBufferSize(_size);
    const target = this.sized(Math.max(1, Math.round(_size.x * scale)), Math.max(1, Math.round(_size.y * scale)));
    const before = renderer.getRenderTarget();
    renderer.getClearColor(_clear);
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    renderer.clear(true, true, false);
    const list = renderer.renderLists.get(scene, 0).opaque;
    let drawn = 0;
    for (const item of list) {
      const { object, geometry, material, group } = item as unknown as { object: Object3D; geometry: BufferGeometry; material: Material; group: never };
      if (object === this.first || !(object as Mesh).isMesh || !material.depthWrite || !material.depthTest || !material.colorWrite) continue;
      object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
      const kind: Kind = (object as SkinnedMesh).isSkinnedMesh ? Kind.Skinned : (object as BatchedMesh).isBatchedMesh ? Kind.Batched : (object as InstancedMesh).isInstancedMesh ? Kind.Instanced : Kind.Plain;
      if (cut) {
        const sphere = (object as InstancedMesh).boundingSphere ?? geometry.boundingSphere;
        if (sphere && -_sphere.copy(sphere).applyMatrix4(object.modelViewMatrix).center.z - _sphere.radius > reach) continue;
      }
      object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
      if (kind === Kind.Batched) object.onBeforeRender(renderer, scene, camera, geometry, material, group);
      const colour = geometry.getAttribute('color');
      const inked = (material as { isMeshToonMaterial?: boolean }).isMeshToonMaterial === true;
      const field = this.options.regions ? fieldOf(material) : null;
      const draw = this.material(kind, material.side, inked && colour !== undefined && colour.itemSize === 3, field, false);
      const mixed = inked ? Math.imul(object.id, 40503) & 0xffff : 0;
      (draw.uniforms['part']!.value as Vector2).set((mixed & 255) / 255, inked ? (1 + ((mixed >> 8) % 255)) / 255 : 0);
      draw.uniformsNeedUpdate = true;
      renderer.renderBufferDirect(camera, scene, geometry, draw, object, group);
      drawn += 1;
    }
    if (this.options.regions) for (const item of renderer.renderLists.get(scene, 0).transparent) {
      const { object, geometry, material, group } = item as unknown as { object: Object3D; geometry: BufferGeometry; material: Material; group: never };
      const field = fieldOf(material);
      if (!field) continue;
      object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
      object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
      const draw = this.material((object as InstancedMesh).isInstancedMesh ? Kind.Instanced : Kind.Plain, material.side, false, field, true);
      (draw.uniforms['part']!.value as Vector2).set(0.3, 0.6);
      draw.uniformsNeedUpdate = true;
      renderer.renderBufferDirect(camera, scene, geometry, draw, object, group);
      drawn += 1;
    }
    this.drawn = drawn;
    renderer.setClearColor(_clear, alpha);
    renderer.setRenderTarget(before);

    const key = `${this.options.disc}${this.options.early}`;
    if (key !== this.compositeKey) { this.composite.dispose(); this.composite = this.lines.material = inkMaterial(this.options); this.compositeKey = key; }
    const u = this.composite.uniforms;
    const lens = camera as PerspectiveCamera;
    u['hidden']!.value = target.texture;
    u['deep']!.value = target.depthTexture;
    (u['size']!.value as Vector2).copy(_size);
    u['tall']!.value = this.screenHeight || _size.y;
    (u['range']!.value as Vector2).set(lens.near, lens.far);
    u['lens']!.value = lens.projectionMatrix.elements[5]!;
    u['reach']!.value = Math.min(reach, 1e9);
    const fog = scene.fog instanceof Fog ? scene.fog : null;
    (u['mist']!.value as Vector2).set(Math.min(fog?.near ?? 1e8, this.options.reach * 0.6), Math.min(fog?.far ?? 1e9, this.options.reach));
    (u['ink']!.value as Color).setHex(this.look.colour);
    u['keep']!.value = this.look.keep;
  }

  private sized(width: number, height: number): WebGLRenderTarget {
    if (!this.target) {
      this.target = new WebGLRenderTarget(width, height, { minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
      this.target.depthTexture = new DepthTexture(width, height, UnsignedIntType);
    } else if (this.target.width !== width || this.target.height !== height) this.target.setSize(width, height);
    return this.target;
  }

  private material(kind: Kind, side: Side, batch: boolean, field: Texture | null = null, only = false): ShaderMaterial {
    const key = kind * 8 + side * 2 + (batch ? 1 : 0) + (field ? 64 : 0) + (only ? 128 : 0);
    let material = this.hidden.get(key);
    if (!material) this.hidden.set(key, (material = hiddenMaterial(side, batch, field !== null, only)));
    if (field) material.uniforms['field']!.value = field;
    return material;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    for (const material of this.hidden.values()) material.dispose();
    this.composite.dispose();
    this.lines.geometry.dispose();
    this.first.geometry.dispose();
    (this.first.material as Material).dispose();
  }
}

/** Which way a surface faces, in two bytes, and which part it is, in two more. */
const fieldOf = (material: Material): Texture | null => ((material as { map?: Texture | null }).map?.userData['field'] as Texture | undefined) ?? null;

function hiddenMaterial(side: Side, byColour: boolean, regions = false, only = false): ShaderMaterial {
  return new ShaderMaterial({
    side,
    blending: NoBlending,
    defines: { ...(byColour ? { BY_COLOUR: '' } : {}), ...(regions ? { REGIONS: '' } : {}), ...(only ? { REGIONS_ONLY: '' } : {}), ...(side === DoubleSide ? { BOTH_SIDES: '' } : {}) },
    uniforms: { part: { value: new Vector2() }, field: { value: null } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <batching_pars_vertex>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      #ifdef BY_COLOUR
        attribute vec3 color;
      #endif
      uniform vec2 part;
      varying vec3 vFacing;
      varying vec2 vAt;
      flat varying vec2 vPart;
      void main() {
        vAt = uv;
        #include <morphinstance_vertex>
        #include <batching_vertex>
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vFacing = transformedNormal;
        vPart = part;
        vec2 own = vec2(0.0);
        #ifdef BY_COLOUR
          own += vec2(dot(color, vec3(3.1, 7.7, 5.3)), dot(color, vec3(11.9, 2.3, 17.1)));
        #endif
        #ifdef USE_INSTANCING
          own += vec2(dot(instanceMatrix[3].xyz, vec3(0.618, 0.414, 0.732)), dot(instanceMatrix[3].xyz, vec3(0.324, 0.755, 0.570)));
        #endif
        if (part.y > 0.0) vPart = vec2(fract(part.x + own.x), 0.01 + 0.98 * fract(part.y + own.y));
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vFacing;
      varying vec2 vAt;
      flat varying vec2 vPart;
      uniform sampler2D field;
      void main() {
        vec2 who = vPart;
        #ifdef REGIONS
          bool inside = texture2D(field, vAt).g > 0.5;
          #ifdef REGIONS_ONLY
            if (!inside) discard;
          #endif
          if (inside) who.x = fract(who.x + 0.37);
        #endif
        vec3 n = normalize(vFacing);
        #ifdef BOTH_SIDES
          if (!gl_FrontFacing) n = -n;
        #endif
        n /= abs(n.x) + abs(n.y) + abs(n.z);
        vec2 folded = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
        gl_FragColor = vec4(folded * 0.5 + 0.5, who);
      }`,
  });
}

function inkMaterial(options: InkOptions): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: SrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    defines: { ...(options.disc ? { DISC: '' } : {}), ...(options.early ? { EARLY: '' } : {}) },
    uniforms: {
      hidden: { value: null }, deep: { value: null }, size: { value: new Vector2() }, range: { value: new Vector2() }, mist: { value: new Vector2() }, reach: { value: 0 },
      lens: { value: 1 }, tall: { value: 1 }, ink: { value: new Color() }, keep: { value: 0 },
    },
    vertexShader: 'varying vec2 at; void main(){ at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 at;
      uniform sampler2D hidden, deep;
      uniform vec2 size, range, mist; uniform float reach;
      uniform float lens, keep, tall;
      uniform vec3 ink;
      ${INK_WIDTH_GLSL}
      float away(vec2 p) { float d = texture2D(deep, p).x; return range.x * range.y / (range.y - d * (range.y - range.x)); }
      vec3 facing(vec2 e) {
        e = e * 2.0 - 1.0;
        vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
        if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
        return normalize(n);
      }
      // Whether a line lies between here and there: another part, a fold of 35 degrees or a step in distance.
      bool parted(vec4 h, float z, vec4 h0, vec3 n0, float z0) {
        bool other = any(greaterThan(abs(h.zw - h0.zw), vec2(0.002)));
        return (other || dot(facing(h.xy), n0) < 0.819 || abs(z - z0) > 0.03 * min(z, z0)) && (z < z0 ? h.w : h0.w) > 0.0;
      }
      // The share of a disc cut off by a straight edge this far from its middle, in radii.
      float slice(float x) { return (acos(x) - x * sqrt(1.0 - x * x)) / 3.14159265; }
      float line(vec2 p) {
        float halfHeight = tall * 0.5;
        float most = ${INK_WIDTH.most} * halfHeight + 0.75;
        float z0 = away(p);
        vec2 spots[8]; float zs[8];
        float nearest = z0;
        for (int k = 0; k < 8; k++) {
          float t = float(k) * 0.7854;
          spots[k] = p + vec2(cos(t), sin(t)) * most / size;
          zs[k] = away(spots[k]);
          nearest = min(nearest, zs[k]);
        }
        #ifdef EARLY
          if (nearest >= reach) return 0.0;
        #endif
        vec4 h0 = texture2D(hidden, p);
        vec3 n0 = facing(h0.xy);
        bool any_ = false;
        for (int k = 0; k < 8; k++) if (parted(texture2D(hidden, spots[k]), zs[k], h0, n0, z0)) { any_ = true; break; }
        if (!any_) return 0.0;
        vec2 wide = inkWidth(nearest, lens, halfHeight);
        // It goes into the haze as the thing it is on does.
        float strength = wide.y * (1.0 - smoothstep(mist.x, mist.y, nearest));
        #ifdef DISC
          // The share of a small disc that lies across an edge, as cover: smooth
          // along a slanted edge, though each look is at one whole pixel. Far
          // off the line is a pixel or two across and needs fewer looks.
          int looks = wide.x > 1.5 ? 24 : 16;
          float across = 0.0;
          for (int k = 0; k < looks; k++) {
            float r = sqrt((float(k) + 0.5) / float(looks));
            float t = float(k) * 2.39996;
            vec2 q = p + vec2(cos(t), sin(t)) * r * (wide.x + 1.0) / size;
            if (parted(texture2D(hidden, q), away(q), h0, n0, z0)) across += 1.0;
          }
          return strength * smoothstep(slice((wide.x + 0.6) / (wide.x + 1.0)), slice(max(wide.x - 0.6, 0.0) / (wide.x + 1.0)), across / float(looks));
        #else
          for (int k = 0; k < 8; k++) {
            float t = float(k) * 0.7854 + 0.39;
            vec2 q = p + vec2(cos(t), sin(t)) * wide.x / size;
            if (parted(texture2D(hidden, q), away(q), h0, n0, z0)) return strength;
          }
          return 0.0;
        #endif
      }
      void main() {
        #ifdef DISC
          float cover = line(at);
        #else
          float cover = 0.25 * (line(at + vec2(-0.25, -0.25) / size) + line(at + vec2(0.25, -0.25) / size) + line(at + vec2(-0.25, 0.25) / size) + line(at + vec2(0.25, 0.25) / size));
        #endif
        if (cover <= 0.0) discard;
        gl_FragColor = vec4(ink, 1.0);
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * cover * (1.0 - keep), 1.0 - cover * (1.0 - keep));
      }`,
  });
}
