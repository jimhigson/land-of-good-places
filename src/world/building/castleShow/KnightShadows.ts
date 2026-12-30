import { DoubleSide, InstancedMesh, Matrix4, OrthographicCamera, Scene, ShaderMaterial, Vector3, type WebGLRenderer } from 'three';
import { notToon } from '../../../art/style/notToon';
import { HALL_CASTS, hallLight, hallShade } from '../../../core/hallLightShader';
import { showThing } from './props';

/**
 * **The shadow of each lit knight**, on the stage and up the wall behind him, his
 * wave in it (Jim, 30 December 2026: *"doesn't have shadows cast by the knights.
 * Let's add that"*).
 *
 * One small picture of him as his own lamp sees him: how much of him is in the way,
 * and how far from the lamp he is. `core/hallLightShader.ts` asks it of that lamp's
 * light and of no other. Drawn only for a picture with the hall in it and a knight
 * lit, and of nothing but him: two draws. Two of them fit, side by side, for one's
 * light going as the next one's comes.
 */
export class KnightShadows {
  /** Which knights are in it now. */
  readonly of: number[] = [];
  private readonly scene = new Scene();
  /** The shader puts everything in its place itself: any camera will do. */
  private readonly camera = new OrthographicCamera();
  private readonly parts: readonly InstancedMesh[];
  private ready = false;
  private stale = false;

  constructor() {
    const material = asTheLampSees();
    this.parts = (['knight', 'arm'] as const).map((thing) => {
      const mesh = new InstancedMesh(showThing(thing), material, HALL_CASTS);
      mesh.name = `castle-show:shadow-${thing}`;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
      return mesh;
    });
  }

  /** For a new picture: nobody yet. */
  none(): void {
    this.of.length = 0;
    hallLight.cast.x = hallLight.cast.y = -1;
    this.stale = false;
  }

  /** `knight`, in the light of the hall's spot number `spot`: a lamp at `at`, pointing `way`, half its spread `spread`; all in the root's frame, as are his `body` and `arm`. */
  add(knight: number, spot: number, at: Vector3, way: Vector3, spread: number, body: Matrix4, arm: Matrix4): void {
    const slot = this.of.length;
    if (slot >= HALL_CASTS) return;
    this.of.push(knight);
    // Across, up and away from the lamp: what is at the edge of its light is as far across as it is away.
    const wide = 1 / Math.tan(spread + 0.03);
    _across.set(way.z, 0, -way.x).normalize();
    _up.crossVectors(way, _across);
    const to = hallLight.castTo[slot]!.set(
      _across.x * wide, _across.y * wide, _across.z * wide, -_across.dot(at) * wide,
      _up.x * wide, _up.y * wide, _up.z * wide, -_up.dot(at) * wide,
      way.x, way.y, way.z, -way.dot(at),
      0, 0, 0, 1,
    );
    [body, arm].forEach((placed, i) => {
      const mesh = this.parts[i]!;
      mesh.setMatrixAt(slot, _placed.multiplyMatrices(to, placed));
      mesh.count = slot + 1;
      mesh.instanceMatrix.needsUpdate = true;
    });
    hallLight.cast.setComponent(slot, spot);
    this.stale = true;
  }

  /** Draws it, if there is anybody new to draw; and once for nobody, as the park gets ready, so that nothing is left to compile. */
  draw(renderer: WebGLRenderer): void {
    if (this.ready && !this.stale) return;
    if (!this.ready) for (const mesh of this.parts) mesh.count = Math.max(1, mesh.count);
    this.ready = true;
    this.stale = false;
    const before = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(hallShade);
    renderer.setClearAlpha(0);
    renderer.clear(true, true, false);
    renderer.render(this.scene, this.camera);
    renderer.setClearAlpha(alpha);
    renderer.setRenderTarget(before);
  }
}

const _across = new Vector3();
const _up = new Vector3();
const _placed = new Matrix4();

/** Him as his lamp sees him, in his own half of the picture. */
function asTheLampSees(): ShaderMaterial {
  return notToon('unseen', new ShaderMaterial({
    name: 'castle-show-shadow',
    side: DoubleSide,
    vertexShader: /* glsl */ `
      varying float away;
      void main() {
        vec3 at = (instanceMatrix * vec4(position, 1.0)).xyz;
        away = at.z;
        gl_Position = vec4((at.x + (float(gl_InstanceID) * 2.0 - ${(HALL_CASTS - 1).toFixed(1)}) * at.z) / ${HALL_CASTS.toFixed(1)}, at.y, at.z * (at.z / 8.0 - 1.0), at.z);
      }`,
    fragmentShader: /* glsl */ `
      varying float away;
      void main() {
        gl_FragColor = vec4(1.0, away, 0.0, 1.0);
      }`,
  }));
}
