// THROWAWAY: ways (b) and (c) of the ink line, one scene draw into our own multisampled buffer, to cost them.
import { AddEquation, BufferGeometry, Color, DepthTexture, Float32BufferAttribute, Fog, Mesh, NearestFilter, OrthographicCamera, Scene, ShaderMaterial, SRGBColorSpace, UnsignedIntType, Vector2, WebGLRenderTarget, type Camera, type PerspectiveCamera, type WebGLRenderer } from 'three';
import { ART } from '../art/style/artPalette';
import { INK_WIDTH, INK_WIDTH_GLSL } from './inkPass';
void AddEquation;
export const WAY = typeof location === 'undefined' ? null : (new URLSearchParams(location.search).get('ink') as 'b' | 'c' | 'plain' | null);
const HASH = 'fract(vec2(dot(modelMatrix[3].xyz, vec3(0.618, 0.414, 0.732)), dot(modelMatrix[3].xyz, vec3(0.324, 0.755, 0.57))) + own)';
/** Every program made gets the second output: what a real build would do by hand to each material and shader. */
export function hookShaders(gl: WebGL2RenderingContext): void {
  if (WAY !== 'b' && WAY !== 'c') return;
  const own = gl.shaderSource.bind(gl);
  gl.shaderSource = (shader, source) => {
    const at = source.lastIndexOf('}');
    if (gl.getShaderParameter(shader, gl.SHADER_TYPE) === gl.VERTEX_SHADER) {
      if (source.includes('uniform mat4 modelMatrix')) {
        source = source.slice(0, at).replace('void main()', 'flat out highp vec2 vPart_;\nvoid main()') + 'vec2 own = vec2(0.0);\n#ifdef USE_INSTANCING\nown += vec2(dot(instanceMatrix[3].xyz, vec3(0.618,0.414,0.732)), dot(instanceMatrix[3].xyz, vec3(0.324,0.755,0.57)));\n#endif\n vPart_ = ' + HASH + ';}';
      }
    } else if (source.includes('out highp vec4 pc_fragColor;')) {
      const toon = source.includes('#define TOON');
      const opaque = source.includes('#define OPAQUE');
      if (WAY === 'b') {
        const value = toon && opaque ? 'vec3 hn = normalize(normal); hn /= abs(hn.x)+abs(hn.y)+abs(hn.z); highp vec2 fo = hn.z >= 0.0 ? hn.xy : (1.0-abs(hn.yx))*vec2(hn.x>=0.0?1.0:-1.0, hn.y>=0.0?1.0:-1.0); pc_hidden = vec4(fo*0.5+0.5, vPart_.x, 0.02+0.98*vPart_.y);' : 'pc_hidden = vec4(0.5, 0.5, 0.0, 0.0);';
        source = source.slice(0, at).replace('out highp vec4 pc_fragColor;', 'out highp vec4 pc_fragColor;\nlayout(location = 1) out highp vec4 pc_hidden;\n' + (toon ? 'flat in highp vec2 vPart_;' : '')) + value + '}';
      } else if (opaque) {
        source = source.slice(0, at).replace('out highp vec4 pc_fragColor;', 'out highp vec4 pc_fragColor;\n' + (toon ? 'flat in highp vec2 vPart_;' : '')) + (toon ? 'pc_fragColor.a = 0.1 + 0.9 * vPart_.x;' : 'pc_fragColor.a = 0.0;') + '}';
      }
    }
    own(shader, source);
  };
}
let target: WebGLRenderTarget | null = null;
const size = new Vector2();
const quad = new Scene();
const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
let material: ShaderMaterial | null = null;
export const oneDraw = { get bytes(): number { return target ? target.width * target.height * (WAY === 'b' ? 60 : 40) : 0; }, lines: true };
export function begin(renderer: WebGLRenderer): void {
  renderer.getDrawingBufferSize(size);
  if (!target) {
    target = new WebGLRenderTarget(size.x, size.y, { samples: 4, count: WAY === 'b' ? 2 : 1, minFilter: NearestFilter, magFilter: NearestFilter, colorSpace: SRGBColorSpace });
    if (WAY === 'b') target.textures[1]!.colorSpace = '';
    for (const t of target.textures) t.internalFormat = 'RGBA8';
    (target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    target.depthTexture = new DepthTexture(size.x, size.y, UnsignedIntType);
  } else if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
  renderer.setRenderTarget(target);
}
/** The sky is drawn without a resolve of its own. */
export function unresolved(draw: () => void): void { const n = target!.samples; target!.samples = 0; try { draw(); } finally { target!.samples = n; } }
export function end(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
  renderer.setRenderTarget(null);
  if (!material) {
    const screen = new BufferGeometry();
    screen.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    material = new ShaderMaterial({ transparent: true, blending: 0, depthTest: false, depthWrite: false, toneMapped: false, defines: WAY === 'b' ? { NORMALS: '' } : {},
      uniforms: { picture: { value: null }, hidden: { value: null }, deep: { value: null }, size: { value: new Vector2() }, range: { value: new Vector2() }, mist: { value: new Vector2() }, lens: { value: 1 }, ink: { value: new Color(ART.ink).convertLinearToSRGB() } },
      vertexShader: 'varying vec2 at; void main(){ at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 at; uniform sampler2D picture, hidden, deep; uniform vec2 size, range, mist; uniform float lens; uniform vec3 ink;
        ${INK_WIDTH_GLSL}
        float away(vec2 p) { float d = texture2D(deep, p).x; return range.x * range.y / (range.y - d * (range.y - range.x)); }
        vec3 facing(vec2 e) { e = e * 2.0 - 1.0; vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); return normalize(n); }
        bool parted(vec2 q, float z, vec4 h0, vec3 n0, float z0) {
          #ifdef NORMALS
            vec4 h = texture2D(hidden, q);
            return (any(greaterThan(abs(h.zw - h0.zw), vec2(0.01))) || dot(facing(h.xy), n0) < 0.819 || abs(z - z0) > 0.03 * min(z, z0)) && (z < z0 ? h.w : h0.w) > 0.0;
          #else
            float h = texture2D(picture, q).a;
            if ((abs(h - h0.a) > 0.01 || abs(z - z0) > 0.03 * min(z, z0)) && (z < z0 ? h : h0.a) > 0.05) return true;
            // One over the distance runs straight across a flat face, so a bend in it is a fold.
            float back = away(2.0 * at - q);
            vec2 d = (q - at) * size;
            float slope = abs(1.0 / z + 1.0 / back - 2.0 / z0) * z0 / length(d) * lens * size.y * 0.5;
            return h0.a > 0.05 && slope > 0.7;
          #endif
        }
        // The share of a disc cut off by a straight edge this far from its middle, in radii.
      float slice(float x) { return (acos(x) - x * sqrt(1.0 - x * x)) / 3.14159265; }
      float line(vec2 p) {
          float halfHeight = size.y * 0.5; float most = ${INK_WIDTH.most} * halfHeight + 0.75; float z0 = away(p); float nearest = z0; vec2 spots[8]; float zs[8];
          for (int k = 0; k < 8; k++) { float t = float(k) * 0.7854; spots[k] = p + vec2(cos(t), sin(t)) * most / size; zs[k] = away(spots[k]); nearest = min(nearest, zs[k]); }
          if (nearest >= mist.y) return 0.0;
          vec4 h0 = texture2D(HID, p); vec3 n0 = facing(h0.xy); bool any_ = false;
          for (int k = 0; k < 8; k++) if (parted(spots[k], zs[k], h0, n0, z0)) { any_ = true; break; }
          if (!any_) return 0.0;
          vec2 wide = inkWidth(nearest, lens, halfHeight);
          float strength = wide.y * (1.0 - smoothstep(mist.x, mist.y, nearest)); int looks = wide.x > 1.5 ? 24 : 16; float across = 0.0;
          for (int k = 0; k < looks; k++) { float r = sqrt((float(k) + 0.5) / float(looks)); float t = float(k) * 2.39996; vec2 q = p + vec2(cos(t), sin(t)) * r * (wide.x + 1.0) / size; if (parted(q, away(q), h0, n0, z0)) across += 1.0; }
          return strength * smoothstep(slice((wide.x + 0.6) / (wide.x + 1.0)), slice(max(wide.x - 0.6, 0.0) / (wide.x + 1.0)), across / float(looks));
        }
        void main() { gl_FragColor = vec4(mix(texture2D(picture, at).rgb, ink, LINES), 1.0); }`.replace('HID', WAY === 'b' ? 'hidden' : 'picture').replace('LINES', WAY === 'plain' ? '0.0' : 'line(at)') });
    const face = new Mesh(screen, material); face.frustumCulled = false; quad.add(face);
  }
  const u = material.uniforms; const lens = camera as PerspectiveCamera; const fog = scene.fog as Fog;
  u['picture']!.value = target!.textures[0]; u['hidden']!.value = target!.textures[1] ?? null; u['deep']!.value = target!.depthTexture;
  (u['size']!.value as Vector2).copy(size); (u['range']!.value as Vector2).set(lens.near, lens.far); (u['mist']!.value as Vector2).set(fog.near, fog.far); u['lens']!.value = lens.projectionMatrix.elements[5]!;
  renderer.render(quad, flat);
}
