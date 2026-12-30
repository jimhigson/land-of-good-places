import { Box3, Color, Group, InstancedMesh, LatheGeometry, Matrix4, Sphere, Vector2, Vector3, type Object3D } from 'three';
import { BALLOON_KINDS, createBalloon, TOY_BALLOONS_GLB, type BalloonKind, type ToyBalloons } from '../../../art/models/balloons';
import { ANIMAL_BALLOON, BALLOON_SCALE, BALLOON_SHAPE } from '../../../art/models/balloonShape';
import { toonMaterial } from '../../../art/style/materials';
import { PALETTE } from '../../../core/palette';
import { BalloonBunch, SAIL, TetheredBalloon, type BalloonSize, type BunchAir } from '../../../entities/balloonBunch';
import { BalloonStrings } from '../../../entities/balloonString';
import { draughtAt, type Wind } from '../../wind';
import { ballAt, boxPart, type ShotPart } from '../../stallShot';
import { joinedGood, lit } from './goods';

/**
 * **The big bunch the balloon seller has in one fist** (Jim, 27 Dec 2026: *"the
 * baloon salesperson should be holding a large collection of balloons, modelled
 * with physics"*): plain round ones, and one of each of those that are sold.
 *
 * The same physics as the balloons in her own hand (`entities/balloonBunch.ts`),
 * with a shopkeeper's hand for hers, in the stall's own metres. Not for sale.
 */

/** How many of them are plain; with one of each character that makes the bunch. */
const PLAIN = 10;
/** The snake is sold in the Reptile House, and not here. */
const CHARACTERS = BALLOON_KINDS.filter((kind) => kind !== 'snake');
const COLOURS = [PALETTE.markerPink, PALETTE.markerLemon, PALETTE.markerSky, PALETTE.markerMint, PALETTE.markerLilac];
/** How big they are against the ones on the counter's own scale. */
const SIZE = 0.46;
/** How far a character's shape may stand from its model's, metres of the model: it is drawn at half the size of the ones for sale. */
const FINE = 0.02;
/** From the fist to a knot, metres: the shortest, and how much longer the longest is, so they lie in layers. */
const STRING = 0.5;
const LONGER = 0.6;
/** The name board ends here, along the counter: they keep to the outside of it. */
export const BUNCH_KEEPS_PAST = 1.78;
/** Tenths of a second it has hung there before it is first seen. */
const SETTLING = 20;
/** …and behind whoever is at the counter. */
const BUNCH_KEEPS_BEHIND = 0.95;
/** She is further than this from it: it hangs as it is, metres. */
const ASLEEP = 30;

/** Bound to hold it whatever it does: every string pulled out straight, any way. */
const REACH = STRING + LONGER + 2 * ANIMAL_BALLOON.radius;

function plainShape(): LatheGeometry {
  const { radius, middle, tall } = BALLOON_SHAPE;
  const round = [0.32, 0.95, 1.6, 2.35].map((a) => new Vector2(Math.sin(a) * radius, middle - Math.cos(a) * radius * tall));
  const shape = new LatheGeometry([new Vector2(0.06, 0), new Vector2(0.03, 0.045), ...round, new Vector2(0, middle + radius * tall)], 9);
  shape.scale(BALLOON_SCALE * SIZE, BALLOON_SCALE * SIZE, BALLOON_SCALE * SIZE);
  return shape;
}

export class BalloonSellersBunch {
  readonly group = new Group();
  readonly bunch = new BalloonBunch();

  private readonly plain = new InstancedMesh(plainShape(), lit(toonMaterial(0xffffff)), PLAIN);
  private readonly round: TetheredBalloon[] = [];
  private readonly characters: { readonly kind: BalloonKind; drawn: Object3D | null; readonly body: TetheredBalloon }[] = [];
  private readonly strings = new BalloonStrings(PLAIN + CHARACTERS.length, 2);
  private readonly air: BunchAir;
  private readonly matrix = new Matrix4();
  private readonly one = new Vector3(1, 1, 1);

  /** `hand`: the fist, in the space this group is put in; whoever moves it moves the vector. `head`: the seller's, which they keep off. */
  constructor(hand: Vector3, head: Vector3) {
    this.group.name = 'balloon-sellers-bunch';
    const up = new Vector3(0, 1, 0); // flat-ok: the stall's own frame, which stands upright
    this.air = { hand, up, wind: new Vector3(), eddies: 1, head, headTop: head, headRadius: 0.4, her: null, facing: 0 };
    const count = PLAIN + CHARACTERS.length;
    const colour = new Color();
    for (let i = 0; i < count; i += 1) {
      const size: BalloonSize = {
        radius: ANIMAL_BALLOON.radius * SIZE,
        neck: ANIMAL_BALLOON.neck * SIZE,
        string: STRING + (((i * 5) % count) / count) * LONGER,
      };
      const body = new TetheredBalloon(size, i * 2.1);
      const wall = body.walls[0]!;
      Object.assign(wall, { x: BUNCH_KEEPS_PAST, y: 0, z: 0, nx: 1, ny: 0, nz: 0 });
      Object.assign(body.walls[1]!, { x: 0, y: 0, z: BUNCH_KEEPS_BEHIND, nx: 0, ny: 0, nz: -1 });
      this.bunch.balloons.push(body);
      // Every third one is a character, so they are all through the bunch.
      const kind = i % 3 === 1 ? CHARACTERS[this.characters.length] : undefined;
      if (!kind) {
        this.plain.setColorAt(this.round.length, colour.setHex(COLOURS[this.round.length % COLOURS.length]!));
        this.round.push(body);
        continue;
      }
      this.characters.push({ kind, drawn: null, body });
    }
    this.plain.name = 'balloon-sellers-bunch:plain';
    this.plain.boundingSphere = new Sphere(hand.clone(), REACH);
    this.group.add(this.plain, this.strings.mesh);
    for (let i = 0; i < SETTLING; i += 1) this.step(0.1);
    if (TOY_BALLOONS_GLB.loaded) this.furnish(TOY_BALLOONS_GLB.loaded);
    this.update(0, 0, 0);
  }

  /** The characters among them, once their model is here: with the castle's inside at the latest. */
  furnish(toys: ToyBalloons): void {
    for (const character of this.characters) {
      if (character.drawn) continue;
      const drawn = joinedGood(createBalloon(toys, character.kind, { includeString: false }).root, FINE);
      drawn.scale.multiplyScalar(SIZE);
      character.drawn = drawn;
      this.group.add(drawn);
    }
  }

  /** All of it, to be looked at: in the picture, and not behind the seller or her. */
  part(): ShotPart {
    this.group.updateWorldMatrix(true, false);
    const box = new Box3();
    const sight = this.bunch.balloons.map((balloon) => {
      const middle = balloon.middle(new Vector3());
      box.expandByPoint(middle);
      return this.group.localToWorld(middle);
    });
    const wide = ANIMAL_BALLOON.radius * SIZE * 1.15 * this.group.getWorldScale(new Vector3()).x;
    box.expandByScalar(ANIMAL_BALLOON.radius * SIZE);
    return { ...boxPart('the bunch', this.group.matrixWorld, box.min, box.max, 0.7, false), sight, bulks: sight.map((at) => ballAt(at, wide, wide)) };
  }

  /** `away`: how far off she is, metres. */
  update(dt: number, elapsed: number, away: number): void {
    if (away > ASLEEP) return;
    const { air, bunch, plain, matrix } = this;
    draughtAt(elapsed, 0, wind);
    air.wind.set(wind.x * SAIL, 0, wind.z * SAIL);
    this.step(dt);
    for (let i = 0; i < PLAIN; i += 1) {
      const { knot, turn } = this.round[i]!;
      plain.setMatrixAt(i, matrix.compose(knot, turn, this.one));
    }
    plain.instanceMatrix.needsUpdate = true;
    for (const { drawn, body } of this.characters) {
      if (!drawn) continue;
      drawn.position.copy(body.knot);
      drawn.quaternion.copy(body.turn);
    }
    this.strings.draw(bunch.balloons);
  }

  private step(dt: number): void {
    // Put up afresh, a balloon forgets what it was up against.
    for (const balloon of this.bunch.balloons) balloon.wallCount = 2;
    this.bunch.update(dt, this.air, roomEnough);
  }
}

const wind: Wind = { x: 0, z: 0 };
const roomEnough = (): number => 10;
