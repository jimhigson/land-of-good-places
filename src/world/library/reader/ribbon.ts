import { type BufferAttribute, Mesh, type MeshToonMaterial, PlaneGeometry } from 'three';
import { PALETTE } from '../../../core/palette';
import { dipAt, smootherstep } from './pageCurl';
import { READER_BOARD_OVERHANG, READER_PAGE_WIDTH } from './readerAssets';

/**
 * **The ribbon sewn into the head of the long book's spine.**
 *
 * While she turns pages it is laid over the top of the book, out of the way of
 * the words. When she leaves, and until she turns the first page the next time,
 * it lies down the page she is on, close to the spine, its end hanging out
 * below the covers. Between the two it swings over, its end trailing.
 */
const WIDTH = 0.015;
/** How far its end hangs out below the page. */
const TAIL = 0.058;
/** Its middle, out from the spine when it is down: clear of the words. */
const FROM_SPINE = 0.0125;
/** How far it stands over the top of the covers when it is up. */
const OVER = 0.02;
/** How much of its length is seen when it is up: the rest hangs down behind. */
const SEEN_UP = 0.7;
const ROWS = 32;
/** Seconds it takes to go over, or to be laid down. */
export const RIBBON_SECONDS = 0.24;
/** How far its end lags behind the rest of it. */
const TRAIL = 0.45;
/** Clear of the paper it lies on. */
const ABOVE = 0.0012;
/** The room it needs over the top of the book, metres. */
export const RIBBON_ROOM = OVER + WIDTH + 0.012;

export class Ribbon {
  readonly mesh: Mesh<PlaneGeometry, MeshToonMaterial>;
  /** 0 laid down the page, 1 up over the top. */
  private at = 0;
  /** Which way it is wanted. */
  up = false;

  private readonly pageH: number;

  /** For a page `pageH` tall. */
  constructor(material: MeshToonMaterial, pageH: number) {
    this.pageH = pageH;
    material.color.setHex(PALETTE.flowerRed);
    this.mesh = new Mesh(new PlaneGeometry(WIDTH, pageH, 2, ROWS), material);
    this.mesh.name = 'reader.ribbon';
    this.mesh.frustumCulled = false;
  }

  /** It has got where it is wanted. */
  get settled(): boolean {
    return this.at === (this.up ? 1 : 0);
  }

  /** 0 laid down the page, 1 up over the top. */
  get raised(): number {
    return this.at;
  }

  /** Moves it on, over a page of side `side` lying at `z` that slopes `dip` into the spine. */
  update(dt: number, side: -1 | 1, z: number, dip: number, top: number): void {
    const to = this.up ? 1 : 0;
    const step = dt / RIBBON_SECONDS;
    this.at = to > this.at ? Math.min(to, this.at + step) : Math.max(to, this.at - step);
    this.write(side, z, dip, top);
  }

  private write(side: -1 | 1, z: number, dip: number, top: number): void {
    const { at } = this;
    const position = this.mesh.geometry.getAttribute('position') as BufferAttribute;
    const length = (this.pageH + TAIL) * (1 + (SEEN_UP - 1) * at);
    const step = length / ROWS;
    const rise = (READER_BOARD_OVERHANG + OVER) / length;
    let x = side * FROM_SPINE * (1 - at);
    let y = this.pageH;
    for (let row = 0; row <= ROWS; row += 1) {
      const along = row / ROWS;
      const swung = smootherstep(Math.min(1, Math.max(0, at * (1 + TRAIL) - TRAIL * along)));
      // Up from the spine, over to the right in a round corner, then along the top in a lazy wave.
      const corner = smootherstep(along / (rise * 1.7));
      const upward = (Math.PI / 2) * (1 - corner) + Math.sin(along * 15) * 0.16 * corner;
      const heading = -Math.PI / 2 + (upward + Math.PI / 2) * swung;
      const [ax, ay] = [-Math.sin(heading), Math.cos(heading)];
      const lying = z - dip * dipAt(x, READER_PAGE_WIDTH) + ABOVE;
      const height = lying + (Math.max(top, z) + ABOVE - lying) * swung + Math.sin(Math.PI * swung) * 0.05;
      for (let across = -1; across <= 1; across += 1) {
        // The end is cut to a swallow's tail.
        const cut = row === ROWS && across !== 0 ? WIDTH * 0.6 : 0;
        position.setXYZ(
          row * 3 + across + 1,
          x + (across * WIDTH * ax) / 2 + Math.cos(heading) * cut,
          y + (across * WIDTH * ay) / 2 + Math.sin(heading) * cut,
          height,
        );
      }
      x += Math.cos(heading) * step;
      y += Math.sin(heading) * step;
    }
    position.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
