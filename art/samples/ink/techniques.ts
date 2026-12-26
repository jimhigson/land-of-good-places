import {
  BackSide, Box3, BufferAttribute, Color, DoubleSide, HalfFloatType, InstancedMesh, Mesh, MeshBasicMaterial, MeshNormalMaterial, MeshToonMaterial, NearestFilter,
  NoToneMapping, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderTarget, DepthTexture,
  type BufferGeometry, type Camera, type Material, type Object3D, type PerspectiveCamera, type WebGLRenderer,
} from 'three';
import { ART } from '../../../src/art/style/artPalette';
import { isOutlineMesh } from '../../../src/art/style/materials';
import { inkModel } from './inkJoins';
import { InkMaterial, inkGeometry, inkScale } from './inkLine';

/** The outline techniques the sample page compares, each drawn from the same models with the same line widths and colours. */
export const TECHNIQUES = {
  today: 'Today',
  A: 'A  Joined-up shell',
  B: 'B  A + steady width on screen',
  C: 'C  B + lines on sharp inside edges',
  D: 'D  C on every part',
  E: 'E  D + lines where parts meet',
  F: 'F  Whole-screen edge finder',
  F2: 'F, with its edges smoothed',
  book: "The Cute-o-dex's own line today",
} as const;
export type Technique = keyof typeof TECHNIQUES;

/** Swaps every ink line under `root` for the technique's. Lines merged into one mesh with others (lamp posts, door frames) are left as they are. */
export function restyle(root: Object3D, technique: Technique): void {
  if (technique === 'today' || technique === 'book') return;
  const inks: Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh && isOutlineMesh(node)) inks.push(node);
  });
  for (const ink of inks) {
    if (technique === 'F' || technique === 'F2') {
      ink.visible = false;
      continue;
    }
    const width = ink.geometry.userData['inkWidth'] as number | undefined;
    if (width === undefined || ink instanceof InstancedMesh || !(ink.parent instanceof Mesh)) continue;
    ink.geometry = inkGeometry(shapeOf(ink.parent, ink.geometry, width), width, technique !== 'A' && technique !== 'B');
    if (technique !== 'A') ink.material = new InkMaterial((ink.material as MeshBasicMaterial).color.getHex());
  }
  if (technique === 'D' || technique === 'E') inkModel(root, { joins: technique === 'E' });
}

/** What a line was drawn round: its own part, or, for a line round several cut pieces, the line's shape drawn back in. */
function shapeOf(part: Mesh, hull: BufferGeometry, width: number): BufferGeometry {
  const back = hull.clone();
  const [position, normal] = [back.getAttribute('position') as BufferAttribute, back.getAttribute('normal') as BufferAttribute];
  for (let i = 0; i < position.count; i += 1) {
    position.setXYZ(i, position.getX(i) - normal.getX(i) * width, position.getY(i) - normal.getY(i) * width, position.getZ(i) - normal.getZ(i) * width);
  }
  const [whole, own] = [new Box3().setFromBufferAttribute(position), new Box3().setFromBufferAttribute(part.geometry.getAttribute('position') as BufferAttribute)];
  return whole.min.distanceTo(own.min) + whole.max.distanceTo(own.max) < 1e-3 ? part.geometry : back;
}

/** F: the models drawn again into three buffers (colour, facing, part), and a line wherever a neighbour differs. */
export class EdgeFinder {
  private readonly colour: WebGLRenderTarget;
  private readonly facing: WebGLRenderTarget;
  private readonly part: WebGLRenderTarget;
  private readonly material: ShaderMaterial;
  private readonly quad = new Scene();
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly swaps = new Map<string, Material>();
  /** Draws the last pass took. */
  draws = 0;

  /** `fine` buffer points a pixel each way: 1, or 2 for smoothed edges. */
  constructor(private readonly width: number, private readonly height: number, private readonly fine: number) {
    const make = (type?: typeof HalfFloatType): WebGLRenderTarget =>
      new WebGLRenderTarget(width * fine, height * fine, { minFilter: NearestFilter, magFilter: NearestFilter, ...(type ? { type } : {}) });
    this.colour = make(HalfFloatType);
    this.facing = make();
    this.facing.depthTexture = new DepthTexture(width * fine, height * fine);
    this.part = make();
    this.material = new ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      defines: { FINE: fine },
      uniforms: {
        colour: { value: this.colour.texture }, facing: { value: this.facing.texture }, deep: { value: this.facing.depthTexture }, part: { value: this.part.texture },
        size: { value: new Vector2(width, height) }, range: { value: new Vector2() }, lens: { value: 1 }, scale: inkScale, inkColour: { value: new Color(ART.ink) },
      },
      vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 at;
        uniform sampler2D colour, facing, deep, part;
        uniform vec2 size, range; uniform float lens, scale; uniform vec3 inkColour;
        float away(vec2 p) { float d = texture2D(deep, p).x; return d >= 1.0 ? 1e4 : range.x * range.y / (range.y - d * (range.y - range.x)); }
        vec4 edge(vec2 p) {
          float z0 = away(p); vec4 i0 = texture2D(part, p); vec3 n0 = texture2D(facing, p).xyz * 2.0 - 1.0;
          float most = 0.00325 * scale * size.y * 0.5;
          float nearest = z0;
          for (int k = 0; k < 8; k++) { float t = float(k) * 0.7854; nearest = min(nearest, away(p + vec2(cos(t), sin(t)) * most / size)); }
          // Half a line of 14 mm each side of the edge, held between the same least and most as the others, and fading once it would be thinner.
          float half_ = 0.007 * lens / nearest * size.y * 0.5;
          float least = 0.0009 * scale * size.y * 0.5;
          float strength = clamp(half_ / least, 0.0, 1.0);
          half_ = clamp(half_, least, most);
          float found = 0.0; float front = z0; vec2 from = p;
          for (int ring = 1; ring < 3; ring++) for (int k = 0; k < 8; k++) {
            float t = float(k) * 0.7854 + float(ring) * 0.39; vec2 q = p + vec2(cos(t), sin(t)) * half_ * float(ring) * 0.5 / size;
            float z = away(q); vec4 i = texture2D(part, q); vec3 n = texture2D(facing, q).xyz * 2.0 - 1.0;
            bool other = distance(i.rgb, i0.rgb) > 0.002;
            bool turned = dot(normalize(n + 1e-4), normalize(n0 + 1e-4)) < 0.819;
            bool step_ = abs(z - z0) > 0.06 * lens * 0.2 + 0.03 * min(z, z0);
            if (!(other || turned || step_)) continue;
            bool theirs = z < front; vec4 on = theirs ? i : i0;
            if (on.a < 0.5 && (theirs ? i0.a : i.a) < 0.5) continue;
            found = 1.0;
            if (theirs) { front = z; from = q; }
          }
          if (texture2D(part, from).a < 0.5) found = 0.0;
          return vec4(mix(texture2D(colour, from).rgb, inkColour, 0.62) * 0.86 * found, found) * strength;
        }
        void main() {
          vec4 sum = vec4(0.0);
          for (int x = 0; x < FINE; x++) for (int y = 0; y < FINE; y++) sum += edge(at + (vec2(float(x), float(y)) + 0.5 - float(FINE) * 0.5) / float(FINE) / size);
          sum /= float(FINE * FINE);
          if (sum.a <= 0.0) discard;
          gl_FragColor = vec4(sum.rgb / sum.a, sum.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new Mesh(new PlaneGeometry(2, 2), this.material);
    mesh.frustumCulled = false;
    this.quad.add(mesh);
  }

  private swap(kind: string, mesh: Mesh, make: () => Material): Material {
    const key = `${kind}:${(mesh.material as Material).uuid}`;
    let material = this.swaps.get(key);
    if (!material) this.swaps.set(key, (material = make()));
    return material;
  }

  draw(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera & Camera): void {
    const [tone, background, auto, fog] = [renderer.toneMapping, scene.background, renderer.autoClear, scene.fog];
    const shadows = renderer.shadowMap.autoUpdate;
    const clear = renderer.getClearColor(new Color());
    const clearAlpha = renderer.getClearAlpha();
    renderer.toneMapping = NoToneMapping;
    renderer.shadowMap.autoUpdate = false;
    scene.background = null;
    scene.fog = null;
    renderer.setClearColor(0, 0);
    renderer.autoClear = true;
    let id = 0;
    this.draws = 0;
    const pass = (target: WebGLRenderTarget, kind: string, make: (mesh: Mesh, was: Material, inked: boolean) => Material): void => {
      const kept: [Mesh, Material | Material[], boolean][] = [];
      id = 0;
      scene.traverse((node) => {
        const mesh = node as Mesh;
        if (!mesh.material) return;
        kept.push([mesh, mesh.material, mesh.visible]);
        const one = Array.isArray(mesh.material) ? null : mesh.material;
        if (!mesh.isMesh || !one || one.transparent || !one.depthWrite || isOutlineMesh(mesh) || one instanceof ShaderMaterial) mesh.visible = false;
        else mesh.material = make(mesh, one, one instanceof MeshToonMaterial);
        id += 1;
      });
      // A hidden part must not take the parts that hang from it with it.
      for (const [mesh, , seen] of kept) if (seen && !mesh.visible && mesh.children.length > 0) {
        mesh.visible = true;
        mesh.material = this.swap('nothing', mesh, () => new MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
      }
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      this.draws = renderer.info.render.calls;
      for (const [mesh, was, seen] of kept) [mesh.material, mesh.visible] = [was, seen];
      void kind;
    };
    pass(this.colour, 'colour', (mesh, was) => this.swap('colour', mesh, () => {
      const w = was as MeshToonMaterial;
      return new MeshBasicMaterial({ color: w.color ?? new Color(1, 1, 1), map: w.map ?? null, vertexColors: w.vertexColors, side: w.side });
    }));
    pass(this.facing, 'facing', (mesh, was) => this.swap('facing', mesh, () => new MeshNormalMaterial({ side: was.side })));
    pass(this.part, 'part', (mesh, was, inked) => {
      const n = id + 1;
      return this.swap(`part${n}`, mesh, () => new MeshBasicMaterial({ color: new Color().setRGB((n % 251) / 251, (Math.floor(n / 251) % 251) / 251, 0.5), opacity: inked ? 1 : 0, transparent: false, side: was.side === BackSide ? BackSide : was.side ?? DoubleSide, premultipliedAlpha: false, ...(inked ? {} : { onBeforeCompile: hollow }) } as object));
    });
    renderer.setRenderTarget(null);
    renderer.toneMapping = tone;
    scene.background = background;
    scene.fog = fog;
    renderer.setClearColor(clear, clearAlpha);
    renderer.shadowMap.autoUpdate = shadows;
    (this.material.uniforms['range']!.value as Vector2).set(camera.near, camera.far);
    this.material.uniforms['lens']!.value = camera.projectionMatrix.elements[5]!;
    renderer.autoClear = false;
    renderer.render(this.quad, this.flat);
    renderer.autoClear = auto;
  }

  /** What the shipping form of this would hold: colour, facing-and-part and depth, four bytes a point each. */
  bytes(width = this.width, height = this.height): number {
    return width * height * this.fine * this.fine * 12;
  }
}

/** Opaque materials write alpha 1: this one says "no ink here" with 0. */
function hollow(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.0;');
}
