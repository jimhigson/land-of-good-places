// THROWAWAY (branch throwaway/f-cost): what the whole-screen edge finder costs in the real game. Never merge.
import {
  BackSide, Color, DepthTexture, Mesh, MeshNormalMaterial, MeshToonMaterial, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  UnsignedIntType, Vector2, WebGLRenderTarget, type Camera, type Light, type Material, type Object3D, type PerspectiveCamera, type WebGLRenderer,
} from 'three';
import { ART } from '../art/style/artPalette';
import { isOutlineMesh } from '../art/style/materials';

const LAYER = 29;
export type InkMode = 'off' | 'nohulls' | 'half' | 'full' | 'soft' | 'smooth';
const FINE: Record<InkMode, number> = { off: 0, nohulls: 0, half: 0.5, full: 1, soft: 1, smooth: 2 };

class HiddenMaterial extends MeshNormalMaterial {
  readonly part = { value: new Vector2() };
  constructor(id: number, side: Material['side'], batch: boolean) {
    super({ side, blending: NoBlending });
    this.part.value.set((id % 255) / 255, (1 + (Math.floor(id / 255) % 253)) / 255);
    if (id === 0) this.part.value.set(0, 0);
    if (batch) this.defines = { ...(this.defines ?? {}), BATCH_COLOUR: '' };
  }
  override customProgramCacheKey(): string { return 'hidden'; }
  override onBeforeCompile(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, unknown> }): void {
    shader.uniforms['part'] = this.part;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `#ifdef BATCH_COLOUR
        attribute vec3 color;
        #endif
        flat varying vec2 vPart; uniform vec2 part;
        void main() {
        vPart = part;
        #ifdef BATCH_COLOUR
        if (part.y > 0.0) vPart = fract(part + vec2(dot(color, vec3(3.1, 7.7, 5.3)), dot(color, vec3(11.9, 2.3, 17.1)))) * 0.98 + 0.01;
        #endif`);
    const at = shader.fragmentShader.lastIndexOf('}');
    shader.fragmentShader = shader.fragmentShader.slice(0, at).replace('void main() {', 'flat varying vec2 vPart;\nvoid main() {') + `
      vec3 hn = normalize(normal); hn /= abs(hn.x) + abs(hn.y) + abs(hn.z);
      vec2 oct = hn.z >= 0.0 ? hn.xy : (1.0 - abs(hn.yx)) * vec2(hn.x >= 0.0 ? 1.0 : -1.0, hn.y >= 0.0 ? 1.0 : -1.0);
      gl_FragColor = vec4(oct * 0.5 + 0.5, vPart); }`;
  }
}

export class InkPass {
  mode: InkMode = 'off';
  /** Milliseconds the last pass took to submit. */
  private target: WebGLRenderTarget | null = null;
  private parts: { mesh: Mesh; hidden: Material }[] = [];
  private hulls: Mesh[] = [];
  private age = 1e9;
  private readonly made = new Map<Mesh, { was: Material; hidden: Material }>();
  private readonly quad = new Scene();
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly composites = new Map<string, ShaderMaterial>();
  private readonly face = new Mesh(new PlaneGeometry(2, 2));
  private ids = 0;

  constructor() {
    this.face.frustumCulled = false;
    this.quad.add(this.face);
  }

  /** Before the main pass: today's hulls off when another line stands in for them. */
  before(scene: Object3D): void {
    if (this.age++ > 90) { this.age = 0; this.list(scene); }
    const seen = this.mode === 'off';
    for (const hull of this.hulls) hull.visible = seen;
  }

  private list(scene: Object3D): void {
    this.parts = [];
    for (const hull of this.hulls) hull.visible = true;
    this.hulls = [];
    scene.traverse((node) => {
      if ((node as Light).isLight) { node.layers.enable(LAYER); return; }
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material;
      if (Array.isArray(material)) return;
      if (isOutlineMesh(mesh)) { if (mesh.visible) this.hulls.push(mesh); return; }
      if (material.transparent || !material.depthWrite || !material.depthTest || !mesh.layers.isEnabled(0)) { mesh.layers.disable(LAYER); return; }
      mesh.layers.enable(LAYER);
      let made = this.made.get(mesh);
      if (!made || made.was !== material) {
        const inked = material instanceof MeshToonMaterial;
        if (inked) this.ids += 1;
        made = { was: material, hidden: new HiddenMaterial(inked ? this.ids : 0, material.side ?? BackSide, inked && mesh.geometry.getAttribute('color') !== undefined && mesh.geometry.getAttribute('color').itemSize === 3) };
        this.made.set(mesh, made);
      }
      this.parts.push({ mesh, hidden: made.hidden });
    });
  }

  /** After the main pass, while its culling still stands. */
  after(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
    const fine = FINE[this.mode];
    if (fine === 0) { if (this.target) { this.target.depthTexture?.dispose(); this.target.dispose(); this.target = null; } return; }
    const size = renderer.getDrawingBufferSize(new Vector2());
    const [w, h] = [Math.round(size.x * fine), Math.round(size.y * fine)];
    if (!this.target || this.target.width !== w || this.target.height !== h) {
      this.target?.depthTexture?.dispose();
      this.target?.dispose();
      this.target = new WebGLRenderTarget(w, h, { minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
      this.target.depthTexture = new DepthTexture(w, h, UnsignedIntType);
    }
    const was = this.parts.map(({ mesh }) => mesh.material);
    for (const { mesh, hidden } of this.parts) mesh.material = hidden;
    const mask = camera.layers.mask;
    camera.layers.set(LAYER);
    const auto = renderer.shadowMap.autoUpdate;
    const needs = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    const [clear, alpha] = [renderer.getClearColor(new Color()), renderer.getClearAlpha()];
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(this.target);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear, alpha);
    renderer.shadowMap.autoUpdate = auto;
    renderer.shadowMap.needsUpdate = needs;
    camera.layers.mask = mask;
    this.parts.forEach(({ mesh }, i) => { mesh.material = was[i]!; });

    let composite = this.composites.get(this.mode);
    if (!composite) this.composites.set(this.mode, (composite = makeComposite(this.mode)));
    const u = composite.uniforms;
    u['hidden']!.value = this.target.texture;
    u['deep']!.value = this.target.depthTexture;
    (u['size']!.value as Vector2).copy(size);
    const lens = camera as PerspectiveCamera;
    (u['range']!.value as Vector2).set(lens.near, lens.far);
    u['lens']!.value = camera.projectionMatrix.elements[5]!;
    this.face.material = composite;
    renderer.render(this.quad, this.flat);
  }
}

function makeComposite(mode: InkMode): ShaderMaterial {
  const fine = FINE[mode];
  return new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    defines: { SAMPLES: Math.max(1, fine), ...(mode === 'soft' ? { SOFT: '' } : {}) },
    uniforms: { hidden: { value: null }, deep: { value: null }, size: { value: new Vector2() }, range: { value: new Vector2() }, lens: { value: 1 }, ink: { value: new Color(ART.ink) } },
    vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 at; uniform sampler2D hidden, deep; uniform vec2 size, range; uniform float lens; uniform vec3 ink;
      float away(vec2 p) { float d = texture2D(deep, p).x; return range.x * range.y / (range.y - d * (range.y - range.x)); }
      vec3 facing(vec2 e) { e = e * 2.0 - 1.0; vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); return normalize(n); }
      float edge(vec2 p) {
        vec4 h0 = texture2D(hidden, p); float z0 = away(p); vec3 n0 = facing(h0.xy);
        float most = 0.00325 * size.y * 0.5;
        float nearest = z0; float differs = 0.0;
        for (int k = 0; k < 8; k++) {
          float t = float(k) * 0.7854; vec2 q = p + vec2(cos(t), sin(t)) * most / size;
          vec4 h = texture2D(hidden, q); nearest = min(nearest, away(q));
          if (any(notEqual(h.zw, h0.zw)) || dot(facing(h.xy), n0) < 0.819) differs = 1.0;
        }
        if (differs == 0.0 && z0 - nearest < 0.1 * z0) return 0.0;
        float half_ = 0.007 * lens / nearest * size.y * 0.5;
        float least = 0.0009 * size.y * 0.5;
        float strength = clamp(half_ / least, 0.0, 1.0);
        half_ = clamp(half_, least, most);
        #ifdef SOFT
          // The share of a small disc that lies across an edge, turned into cover:
          // smooth along a slanted edge though every sample is a whole pixel.
          float reach = half_ + 0.75; float across = 0.0;
          for (int k = 0; k < 24; k++) {
            float r = sqrt((float(k) + 0.5) / 24.0); float t = float(k) * 2.39996;
            vec2 q = p + vec2(cos(t), sin(t)) * r * reach / size;
            vec4 h = texture2D(hidden, q); float z = away(q);
            bool edge_ = any(greaterThan(abs(h.zw - h0.zw), vec2(0.002))) || dot(facing(h.xy), n0) < 0.819 || abs(z - z0) > 0.03 * min(z, z0);
            if (edge_ && (z < z0 ? h.w : h0.w) > 0.0) across += 1.0;
          }
          return strength * smoothstep(0.0, 0.16, across / 24.0);
        #endif
        for (int k = 0; k < 8; k++) {
          float t = float(k) * 0.7854 + 0.39; vec2 q = p + vec2(cos(t), sin(t)) * half_ / size;
          vec4 h = texture2D(hidden, q); float z = away(q);
          bool other = any(greaterThan(abs(h.zw - h0.zw), vec2(0.002)));
          bool turned = dot(facing(h.xy), n0) < 0.819;
          bool step_ = abs(z - z0) > 0.03 * min(z, z0);
          if ((other || turned || step_) && (z < z0 ? h.w : h0.w) > 0.0) return strength;
        }
        return 0.0;
      }
      void main() {
        float sum = 0.0;
        #if SAMPLES == 1
          sum = edge(at);
        #else
          for (int x = 0; x < SAMPLES; x++) for (int y = 0; y < SAMPLES; y++) sum += edge(at + (vec2(float(x), float(y)) + 0.5 - float(SAMPLES) * 0.5) / float(SAMPLES) / size);
          sum /= float(SAMPLES * SAMPLES);
        #endif
        if (sum <= 0.0) discard;
        gl_FragColor = vec4(ink, sum);
        #include <colorspace_fragment>
      }`,
  });
}
