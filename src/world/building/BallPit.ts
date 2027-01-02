import { altitudeAt, groundRadiusAt } from '../terrain';
import {
  BufferAttribute,
  BufferGeometry,
  type Camera,
  Color,
  CylinderGeometry,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Sphere,
  TorusGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../../core/palette';
import { heapedBallLevels, LEVEL_SLACK, NOT_IN_SHADOW_MAP, pictureShare, REFERENCE_HEIGHT_PX } from '../../core/detail';
import { isDrawn } from '../../core/drawn';
import { castAndReceive, softMaterial } from './parts';
import { FarHeap, type InHeap } from './ballPitFar';
import { BALL_PIT_COUNT, PLANET_PULL } from '../../core/constants';
import {
  BALL_PIT_DEPTH,
  BALL_PIT_FLOOR_RADIUS,
  BALL_PIT_RIM_RING,
  BALL_PIT_RIM_TOP,
  BALL_PIT_RIM_TUBE,
  BALL_PIT_WALL_FOOT_RADIUS,
  BALL_PIT_WALL_HEIGHT,
  BALL_PIT_WALL_INNER_FOOT_RADIUS,
  BALL_PIT_WALL_SIDES,
  BALL_PIT_WALL_TOP_RADIUS,
} from './ballPitSize';
import { LOOSE_GROUPS, type Collider, type Physics, type RigidBody } from '../../physics/Physics';
import { colliderFor, drawnPieces } from '../../physics/solids';
import { scratchGeo } from '../geo';
import { bendGeometryOntoSphere, bendOntoSphere, isBentOntoSphere, keepRigidOnSphere } from '../geo/warp';
import type { Player } from '../../entities/Player';
import type { Actor, ParkPlayers } from '../players';
import { noteAnswer, readAnswer } from '../prebuilt/answers';
import { BOPS_PER_FRAME, ballVolumeAt, playBallBops, playBallKick } from './ballPitSound';

/** The bowl takes light but does not cast: it sits in its own hole. */
function receiveOnly(mesh: Mesh): Mesh {
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

/** How big a ball is, metres: about the size of her head. */
export const BALL_RADIUS = 0.28;

/**
 * **A ball, as the physics has it: a hollow plastic ball.** Light, so anything
 * moving into it shoves it easily and it leaves faster than what hit it; slowed
 * by the air, so it floats down rather than flying like a cannonball (it falls
 * no faster than 9.81 / 0.4 ≈ 25 m/s, and is a long way off that when it
 * lands); bouncy. Set by eye from frames of her landing off the giant slide.
 */
/** What one weighs, kg: a beach ball's, next to her 21 kg. */
const BALL_MASS = 0.06;
/** How fast the air takes its speed away, per second (Rapier's linear damping): the floatiness. */
const BALL_AIR = 0.4;
/** How fast its spin dies, per second. */
const BALL_SPIN_DAMPING = 0.8;
/** The same out on the grass, which stops a rolling ball: without it they crept over the lawn for good, and none ever slept. */
const GRASS_SPIN_DAMPING = 6;
/** Slower than this, metres a second, for this long, seconds, the grass holds it: or on a hill it would creep down it for good. */
const GRASS_HOLDS = 0.6;
const GRASS_HOLDS_AFTER = 0.5;
/** How far ahead the lawn is looked at for how steeply a ball kicked over it must rise, metres. */
const KICKED_OVER = 4;
/** How much of a hit it gives back. */
const BALL_BOUNCE = 0.7;
/** How much it grips what it rolls on. */
const BALL_GRIP = 0.4;

/**
 * **How much the pit's padded floor grips what lands on it**, and it wins
 * against whatever rubs on it (Rapier's `Max` rule): the slide's own plastic
 * lets her body slip at 0.01 (`SlideBody`), and without this she skidded
 * across the pit's floor on her back as if it were the chute.
 */
const FLOOR_GRIP = 0.9;

/** The floor's height in the pit's own frame (y = 0 is the grass). */
const FLOOR_Y = -BALL_PIT_DEPTH;
/**
 * Facets round the rim's tube: twelve, so a corner of it is its top and no
 * facet lies flat up there. With ten the top was a level band 9 cm wide, 7 cm
 * over the grass, and where a path runs up to the pit that band and the
 * paving shared a plane (`check:coplanar`, seed 3: 0.067 m², 9 mm apart).
 */
const RIM_TUBE_SIDES = 8;

/**
 * **How many frames a pile laid by hand stays awake** before it is put to
 * sleep ({@link BallPit.restAll}): {@link BallPit.update} runs before the
 * frame's step, so the second update after the lay is the first that comes
 * after a step.
 */
const REST_AFTER_UPDATES = 2;
/** How many spots a ball going home tries before it settles into the lowest. */
const PILE_TRIES = 16;
/**
 * **The share of the first layer's points left empty** out towards the
 * floor's edge (past {@link PILE_HOLES_FROM}), so the pit reads as balls and
 * not as a grid; and no ball of the heap leans on a ball beside a gap
 * ({@link layPile}).
 */
const PILE_HOLES = 1 / 8;
/** How far out the first layer may have gaps, metres: the heap stands inside it. */
const PILE_HOLES_FROM = 5.5;
/** How far inside the wall the spawned pile keeps, metres: never touching it. */
const PILE_WALL_GAP = 0.03;
/** The spawned pile's seed. */
const PILE_SEED = 90210;

/**
 * **How far she must be from the pit before a ball that left it is put back**,
 * metres, and then only with none of the pit's balls on screen (see
 * {@link BallPit.update}). Far enough that she has walked away, not just
 * turned round.
 */
const HOME_DISTANCE = 30;
/** Where a ball that went home is put down: somewhere on the pile within this radius of the middle. */
const HOME_RADIUS = 3;
/** How long there must be none in it for it to be empty, seconds. */
export const EMPTY_FOR = 1;
/** How far a ball out on the lawn goes before it is pulled down anew, metres. */
const PULL_ANEW = 0.5;

/**
 * **The balls are drawn in patches of the pit**, each its own instanced mesh
 * with its own bound, so three culls whatever patch is off the screen: an
 * inner and an outer ring, each cut into {@link RING_SECTORS} sectors. As one
 * mesh, a pit half on the screen drew every ball, the half off it too: 486 of
 * 900 balls, 93,312 triangles, at the giant slide's 2 s moment
 * (`check:cull-audit`, the slide). A ball stays in its patch's mesh wherever
 * it rolls; the patch's bound follows it ({@link BallPit.fitBounds}).
 */
const RING_SECTORS = 8;
const BALL_WEDGES = RING_SECTORS * 2;
/** How many balls each patch draws (the last, any fewer). */
const WEDGE_BALLS = Math.ceil(BALL_PIT_COUNT / BALL_WEDGES);

/**
 * **How big a ball is on screen where the heap turns into one painted dome**
 * ({@link FarHeap}): from the first radius down the dome fades in over the
 * balls, and under the second it is drawn alone. In the pixels of
 * `core/detail.ts`, like every other size on screen.
 */
const FAR_FADE_FROM_PX = 9;
const FAR_ALONE_BELOW_PX = 6.5;

/**
 * **When the balls' physics stops** ({@link BallPit.chooseFor}): with the dome
 * drawn alone, with the pit off the screen for this long, seconds, or with her
 * somewhere else altogether. Off the screen it goes on while she is on foot
 * within {@link HOME_DISTANCE}, as the strays do, and whatever she is doing
 * while she is this near the middle, metres: she may turn round, or be about
 * to land in it.
 */
const UNSEEN_FOR = 1;
const ALWAYS_WITHIN = BALL_PIT_WALL_FOOT_RADIUS + 6;
/**
 * **How many balls of a heap laid again are put into the physics a frame**
 * ({@link BallPit.layAgain}), from the bottom up. Fewer each time: the ones
 * already there are pushed about with each lot. At once it was one frame of
 * 10-20 ms; so it is seven of what a stirred heap costs, and then nothing.
 */
const LAID_A_FRAME = [280, 220, 180, 140, 110, 90, 80] as const;

const COLOURS = [
  PALETTE.ballPitA,
  PALETTE.ballPitB,
  PALETTE.ballPitC,
  PALETTE.ballPitD,
  PALETTE.ballPitE,
];

/**
 * **Three of the pit's balls in a little pile**, two and one on top, each
 * touching the others: what the pit is pictured as on the map (Jim, 30 December
 * 2026: *"three balls, not the whole pit"*). `dispose` lets go of the ball.
 */
export function createThreeBalls(): { readonly root: Group; dispose(): void } {
  const root = new Group();
  const ball = heapedBallLevels(BALL_RADIUS);
  const pile = [
    [-1, 0, PALETTE.ballPitD],
    [1, 0, PALETTE.ballPitC],
    [0, Math.sqrt(3), PALETTE.ballPitA],
  ] as const;
  for (const [across, up, colour] of pile) {
    const mesh = new Mesh(ball, softMaterial(colour, 0.42));
    mesh.position.set(across * BALL_RADIUS, up * BALL_RADIUS, 0);
    root.add(mesh);
  }
  return { root, dispose: () => ball.dispose() };
}

const _v = /* @__PURE__ */ new Vector3();
const _q = /* @__PURE__ */ new Quaternion();
const _down = /* @__PURE__ */ new Vector3();
const _sum = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();
const _ahead = /* @__PURE__ */ new Vector3();
const _right = /* @__PURE__ */ new Vector3();
const _way = /* @__PURE__ */ new Vector3();
const _pull = /* @__PURE__ */ new Vector3();
/** How far from its middle a piece of a child on the slide reaches, metres, near enough ({@link BallPit.clearOfPeople}). */
const SLIDER_ROUND = 0.35;
/** Standing still, for a ball put down by hand. */
const _zero = { x: 0, y: 0, z: 0 };
/** Her feet, in the pit's frame, for the kick being asked about. */
const _kickFeet = /* @__PURE__ */ new Vector3();
/** Her forward, level in the pit's frame, for the kick being asked about. */
const _kickDir = /* @__PURE__ */ new Vector3();

/**
 * **A ball hits something** when its velocity changes by more than this in
 * one update, metres a second: well over what the pull alone adds in the
 * longest step (`MAX_STEP`, 0.49 m/s), and under a ball dropped from knee
 * height. A heap jostling settles under it and is quiet.
 */
const HIT_FROM = 1.2;
/** A change this big or bigger is as loud as a hit gets: a ball landing from the top of a kick. */
const HIT_FULL = 6;
/** The hardest of this update's hits, for {@link playBallBops}: how hard (0..1), and which ball. */
const _hitHard = new Array<number>(BOPS_PER_FRAME).fill(0);
const _hitBall = new Array<number>(BOPS_PER_FRAME).fill(0);
/** The same hits as heard: their pitches and how loud, for her where she stands. */
const _hitPitch = new Array<number>(BOPS_PER_FRAME).fill(1);
const _hitVolume = new Array<number>(BOPS_PER_FRAME).fill(0);
const _hitAt = /* @__PURE__ */ new Vector3();
const _seen = /* @__PURE__ */ new Frustum();
const _seenThrough = /* @__PURE__ */ new Matrix4();
const _reach = /* @__PURE__ */ new Sphere();

/**
 * **A kick** (Jim, 14 December 2026: *"while in the ball pit with balls in
 * front, the action label should be 'kick balls' and pressing this should
 * send them flying too"*): which balls it reaches, as a fan in front of her
 * in the pit's frame — from beside her feet to {@link KICK_REACH}
 * along her facing, {@link KICK_HALF_WIDTH_NEAR} either side at her toes
 * widening to {@link KICK_HALF_WIDTH_FAR} at the far end, and up to
 * {@link KICK_HIGH} over her feet, which is the whole heap: kicked from
 * inside it, a ball with balls on top of it goes nowhere unless they go too.
 *
 * **A spray, not a shove.** The first kick sent the 43 balls of a box 1.8 m
 * long each at its own random speed, the nearest hardest: the ones behind ran
 * into the ones in front, the front ones into the heap, and half a metre on
 * they had stopped. From the game's camera that read as a ring round her and
 * a handful of balls lifting, and the coordinator said so. So every ball now
 * leaves at the speed of where it lay, a field that only ever spreads out:
 * the further along, the faster along ({@link KICK_ALONG_NEAR} to
 * {@link KICK_ALONG_FAR}); the higher in the heap, the faster up
 * ({@link KICK_LIFT_LOW} to {@link KICK_LIFT_HIGH}, from
 * {@link KICK_COLUMN_FOOT} under her feet to {@link KICK_COLUMN} over that);
 * the further aside, the faster aside ({@link KICK_FAN} at the fan's edge).
 * No ball is then catching up with another, so they leave as a fountain and
 * only {@link KICK_JITTER} of scatter keeps it from looking drilled.
 *
 * Measured with her 3 m from the middle facing it (parks 2 and 5, then park
 * 9 with the slide's legs in the pit): 144, 151 and 110 balls kicked, 105,
 * 113 and 70 of them higher than the top of her hat, and in 8 or 9 of the
 * first 10 tenths of a second 20 or more were up there at once; they come
 * down a median 1.1-1.6 m and a tenth of them over 5.0-6.4 m from where they
 * lay, a few over the rim. From
 * the rim facing in, uphill into the dome, 57 still go over her head; from
 * the middle facing out, 34 of 140 go over the rim and come home later
 * ({@link update}). `check:ball-pit` holds the count over her head.
 */
const KICK_NEAR = -0.3;
const KICK_REACH = 3.5;
const KICK_HALF_WIDTH_NEAR = 1;
const KICK_HALF_WIDTH_FAR = 2.5;
const KICK_HIGH = 3;
const KICK_ALONG_NEAR = 3;
const KICK_ALONG_FAR = 7;
const KICK_LIFT_LOW = 7;
const KICK_LIFT_HIGH = 13;
const KICK_COLUMN_FOOT = -0.3;
const KICK_COLUMN = 1.8;
const KICK_FAN = 2.5;
const KICK_JITTER = 0.15;
/** A ball on the floor with less than this over it, floor to roof, metres, is pinned: kicked up it goes nowhere ({@link BallPit.wayOut}). */
const PINNED_UNDER = BALL_RADIUS * 2 + 0.06;
/** How far off, metres, there must be room for it, and how many ways are tried. */
const WAY_OUT = [0.6, 1.1] as const;
const WAYS_OUT = 16;

/**
 * The pit of balls the ginormous slide lands in.
 *
 * **Every ball is a real body in the park's physics world** (Jim, 11 December
 * 2026: *"the balls are a perfect use case for a physics engine … there should
 * be no invisible walls and they fly out at will"*): a light sphere the planet
 * pulls on, the air slows and everything else knocks about. Nothing here
 * splashes them: her body arriving off the slide, her wading, a child or a pet
 * walking in, all shove them because all of those are solid in the same world.
 * The bowl is solid as drawn, to everyone: its floor, and its wall and rim as
 * high as they stand — low, so she steps over them ({@link BALL_PIT_RIM_TOP}). So a
 * ball knocked hard enough goes over the rim and onto the grass, and stays
 * there until she has gone ({@link update}).
 *
 * Drawn as {@link BALL_WEDGES} instanced meshes, a patch of the pit to each,
 * posed from the bodies. A settled pile sleeps (Rapier stops stepping it) and
 * costs nothing until something touches it.
 *
 * Local space — the group sits on the `ballPit` anchor, so y = 0 is the grass.
 */
export class BallPit {
  readonly group = new Group();

  /** The balls, a patch of the pit to a mesh: ball `i` is instance `i % WEDGE_BALLS` of patch `floor(i / WEDGE_BALLS)`. */
  private readonly wedges: InstancedMesh[] = [];
  /** Each wedge's bound, in the group's own frame: sized by {@link fitBounds}. */
  private readonly bounds: Sphere[] = [];
  /** Which wedges had a ball move since they were last written. */
  private readonly moved = new Uint8Array(BALL_WEDGES);
  /** Every ball's centre in the group's own frame, as last drawn. */
  private readonly local = new Float32Array(BALL_PIT_COUNT * 3);
  /** The heap clear of the park's solids, as the park file has it; null to lay it ({@link layClear}). */
  private readonly savedPile: string | null;
  /** Whether each ball has left the bowl (and is waiting to be put back). */
  private readonly away = new Uint8Array(BALL_PIT_COUNT);
  /** How long each ball out on the lawn has been slow, seconds ({@link holdInGrass}). */
  private readonly slowFor = new Float32Array(BALL_PIT_COUNT);
  /** Every ball's velocity in the world when {@link update} last read it (or a kick or going home set it): what tells a hit. */
  private readonly lastVelocity = new Float32Array(BALL_PIT_COUNT * 3);
  private awayCount = 0;
  /** The pull on a ball in the bowl; and where each was last given its own, out of it ({@link pullDown}). */
  private readonly pull = new Vector3();
  private readonly pulledAt = new Float32Array(BALL_PIT_COUNT * 2).fill(Number.NaN);
  private physics: Physics | null = null;
  /** The bowl's own solids, its floor and its wall: what a ball is laid against, not kept out of ({@link fitToWorld}). */
  private readonly bowl: Collider[] = [];
  /** How many times {@link update} has run: the frames since the park opened. */
  private updates = 0;
  /** The {@link update} at which the whole pile is put to sleep ({@link restAll}); 0 for none due. */
  private restAt = 0;
  private bodies: RigidBody[] = [];
  /** How many kicks there have been: each one's scatter is its own, and the same on every run ({@link kick}). */
  private kicks = 0;
  /** Body handle to ball index, for the bodies the engine says are awake. */
  private readonly ballOf = new Map<number, number>();
  /** From the world into the group's own frame, and back: the anchor never moves. */
  private readonly toLocal = new Matrix4();
  private readonly toWorld = new Matrix4();
  /** Handed in by `Building.attachPlayer`: how far she is decides when strays go home. */
  private player: Player | null = null;
  /** Every child in the park ({@link attachPlayers}): the balls move round whichever of them is near, and are heard by the nearest. */
  private players: ParkPlayers | null = null;
  /** What another picture than the first saw of the pit last frame, with two players: it is run for every child's view, not player one's alone. */
  private otherSaw = false;
  private otherPx = 0;
  /** Whoever last kicked, of the children: the secret of emptying it is hers. */
  private kicker: Actor | null = null;
  /** Any of the balls drawn (not culled) since the last {@link update}: three calls a mesh's `onBeforeRender` only then. */
  private drawnSinceUpdate = false;
  /** How far one ball's drawn sphere reaches from its centre, as three bounds it. */
  private readonly ballReach: number;
  private readonly floor: Mesh;
  private readonly farHeap: FarHeap;
  /** The heap as the park opens, at rest: what it goes back to if she leaves it tumbling ({@link stopPhysics}). */
  private readonly opening = new Float32Array(BALL_PIT_COUNT * 3);
  /** The balls' physics is stopped: none is stepped, nobody meets them, nothing wakes them. */
  private stopped = false;
  /** Whether something shuts `where`, the pit, off from that camera, in its picture or not. */
  hiddenFrom: (camera: Camera, where: Sphere) => boolean = () => false;
  /** How long the pit has been off the screen, seconds; negative while it is on it. */
  private unseenFor = -1;
  /** Balls still to be put back into the physics, bottom first, and how many lots have been ({@link layAgain}). */
  private toLay: number[] = [];
  private lots = 0;
  /** `Physics.steps` when the last lot went in: the next waits for a step. */
  private laidAt = 0;
  /** How far from the middle the furthest ball is drawn, metres, the rim's outside at the least. */
  private reach = BALL_PIT_RIM_RING + BALL_PIT_RIM_TUBE;
  /** The balls moved since {@link farHeap} was last laid over them. */
  private farStale = false;
  /** How much of the dome shows: 0 the balls alone, 1 the dome alone. */
  private farShare = 0;
  private readonly wall: Mesh;
  private readonly rim: Mesh;

  constructor() {
    this.group.name = 'ball-pit';

    // The scooped floor and a chunky rim to sit on.
    this.floor = receiveOnly(
      new Mesh(
        new CylinderGeometry(BALL_PIT_FLOOR_RADIUS, BALL_PIT_FLOOR_RADIUS * 0.94, 0.3, BALL_PIT_WALL_SIDES),
        softMaterial(PALETTE.stonePinkLight, 0.9),
      ),
    );
    this.floor.position.y = FLOOR_Y - 0.15;
    this.group.add(this.floor);

    // A wall with a thickness (`wallGeometry`): you look into the bowl at its
    // inside, and from the lawn at its outside where it stands proud.
    this.wall = receiveOnly(new Mesh(wallGeometry(), softMaterial(PALETTE.stonePink, 0.88)));
    this.wall.position.y = FLOOR_Y;
    this.group.add(this.wall);

    this.rim = castAndReceive(
      new Mesh(
        new TorusGeometry(BALL_PIT_RIM_RING, BALL_PIT_RIM_TUBE, RIM_TUBE_SIDES, 44),
        softMaterial(PALETTE.markerPink, 0.6),
      ),
    );
    // Sits at the rim of the hole, not inside it — but it never casts either:
    // like the bowl, its shadow would land on a hole nobody can see into.
    this.rim.castShadow = false;
    this.rim.rotation.x = Math.PI / 2; // flat-ok: object-local, in the pit's group, which stands on the sphere
    this.rim.position.y = FLOOR_Y + BALL_PIT_WALL_HEIGHT;
    this.group.add(this.rim);

    // A bowl 17 m across is big enough for Jim's 13 cm rule (`geo/warp.ts`):
    // its wall and rim are bent onto the planet once, here, so the rim lies on
    // the lawn all the way round instead of standing 16 cm proud of it at the
    // edge. **The floor stands whole**, flat, as the heap was built for: four
    // hundred balls are laid on it at rest and pulled straight down the pit's
    // middle, and a floor bent under them (drawn, besides, as straight chords up
    // to 4 cm under the curve) would roll the heap. Flat, it is 0.39 m under the
    // lawn at the wall rather than 0.55, and the bent wall's foot goes down
    // into it there, under its top, where nobody sees it.
    keepRigidOnSphere(this.floor);
    bendOntoSphere(this.group);

    // The balls: instanced meshes, a patch of the pit to each, posed from
    // their bodies. In the pit's own hole (ARCHITECTURE.md: nothing in a hole
    // casts a shadow — there is nothing down there for it to land on), so
    // casting is off; they still receive, so the pile reads as lit rather
    // than flat.
    const ball = heapedBallLevels(BALL_RADIUS);
    this.ballReach = ball.boundingSphere!.center.length() + ball.boundingSphere!.radius;
    const material = softMaterial(0xffffff, 0.42);
    const markDrawn = (): void => {
      this.drawnSinceUpdate = true;
    };
    for (let w = 0; w < BALL_WEDGES; w += 1) {
      const count = Math.min(WEDGE_BALLS, BALL_PIT_COUNT - w * WEDGE_BALLS);
      const wedge = new InstancedMesh(ball, material, count);
      wedge.name = `balls-${w}`;
      wedge.castShadow = false;
      wedge.receiveShadow = true;
      wedge.userData[NOT_IN_SHADOW_MAP] = true;
      wedge.onBeforeRender = markDrawn;
      // Ours, not three's — see `fitBounds`.
      const bound = new Sphere(new Vector3(), 0);
      wedge.boundingSphere = bound;
      this.wedges.push(wedge);
      this.bounds.push(bound);
      this.group.add(wedge);
    }

    const colour = new Color();
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      colour.setHex(COLOURS[i % COLOURS.length] ?? PALETTE.ballPitA);
      this.wedges[Math.floor(i / WEDGE_BALLS)]!.setColorAt(i % WEDGE_BALLS, colour);
    }
    for (const wedge of this.wedges) if (wedge.instanceColor) wedge.instanceColor.needsUpdate = true;

    // The pile as it lies when the park opens: a dome, stacked the way balls
    // stack (`layPile`), so it is at rest as laid and nothing settles at boot.
    this.savedPile = readAnswer<string>('ballPile', (answer) => atob(answer).length === this.local.byteLength) ?? null;
    if (this.savedPile === null) this.lay();
    else new Uint8Array(this.local.buffer).set(Uint8Array.from(atob(this.savedPile), (c) => c.charCodeAt(0)));
    const matrix = new Matrix4();
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      this.wedges[Math.floor(i / WEDGE_BALLS)]!.setMatrixAt(
        i % WEDGE_BALLS,
        matrix.makeTranslation(this.local[i * 3]!, this.local[i * 3 + 1]!, this.local[i * 3 + 2]!),
      );
    }
    for (const wedge of this.wedges) wedge.instanceMatrix.needsUpdate = true;
    this.moved.fill(1);
    this.fitBounds();
    this.farHeap = new FarHeap(this.local, BALL_RADIUS, COLOURS);
    this.group.add(this.farHeap.mesh);
  }

  /**
   * **The balls, the dome that stands for them, or one fading into the other**,
   * for the draw about to happen through `camera`. By the nearest a ball of the
   * heap could be. Nothing is fetched or built the frame she comes near: the
   * balls' places are kept up to date all along.
   *
   * And whether the balls' physics runs, by the same size on the screen
   * (`own`: the game's own view, not a telly's): it stops where the dome is
   * drawn alone, and starts again a little nearer than that. See
   * {@link stopPhysics}.
   */
  chooseFor(camera: Camera, own = true): void {
    if (!isDrawn(this.group)) {
      // Not in this picture at all (it is of a room). With two players another
      // picture may be of the park, and a child may be in the pit: unseen by
      // this one, and the rest of the rule as ever.
      if (own && this.players?.shared) this.runFor(null, 0);
      else if (own) this.stopPhysics();
      return;
    }
    camera.updateWorldMatrix(true, false);
    const at = _v.setFromMatrixPosition(this.group.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    const lens = camera.projectionMatrix.elements;
    // Clip-space w: the depth through a lens, 1 through a flat one.
    const w = lens[11]! * (at.z + this.reach) + lens[15]!;
    const px = w > 1e-6 ? (BALL_RADIUS * lens[5]! * pictureShare() * REFERENCE_HEIGHT_PX) / 2 / w : Infinity;
    if (own) this.runFor(camera, px);
    // Another child's picture: what it sees of the pit counts as much as the first's.
    else if (this.players?.shared) this.noteOther(camera, px);
    const share = Math.min(1, Math.max(0, (FAR_FADE_FROM_PX - px) / (FAR_FADE_FROM_PX - FAR_ALONE_BELOW_PX)));
    if (share === this.farShare) {
      // Laid again while nobody saw it.
      if (share < 1 && this.moved.includes(1)) this.redraw();
      return;
    }
    if (this.farShare === 0 && this.farStale) {
      this.farStale = false;
      this.farHeap.lay();
    }
    this.farShare = share;
    // Balls out on the lawn have no dome to turn into: they shrink away instead ({@link redraw}).
    if (this.awayCount > 0) for (let i = 0; i < BALL_PIT_COUNT; i += 1) if (this.away[i]) this.moved[Math.floor(i / WEDGE_BALLS)] = 1;
    if (share < 1 && this.moved.includes(1)) this.redraw();
    this.farHeap.fade(share);
    for (const wedge of this.wedges) wedge.visible = share < 1;
  }

  /** Whether the balls' physics runs, with a ball `px` big at the nearest through `camera`, her own view. */
  private runFor(camera: Camera | null, px: number): void {
    let seen = this.otherSaw;
    if (camera && !seen) {
      _seen.setFromProjectionMatrix(_seenThrough.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      _reach.center.setFromMatrixPosition(this.group.matrixWorld);
      _reach.radius = this.reach;
      seen = _seen.intersectsSphere(_reach) && !this.hiddenFrom(camera, _reach);
    }
    if (this.otherSaw) {
      px = Math.max(px, this.otherPx);
      this.otherSaw = false;
      this.otherPx = 0;
    }
    if (seen) this.unseenFor = -1;
    else if (this.unseenFor < 0) this.unseenFor = 0;
    const her = this.fromHer();
    if (her < ALWAYS_WITHIN) this.startPhysics();
    else if (!seen) {
      if (her < HOME_DISTANCE && this.someoneOnFootWithin(HOME_DISTANCE)) this.startPhysics();
      else if (this.unseenFor >= UNSEEN_FOR) this.stopPhysics();
    } else if (px < FAR_ALONE_BELOW_PX) this.stopPhysics();
    else if (px > FAR_ALONE_BELOW_PX * LEVEL_SLACK) this.startPhysics();
  }

  /** The pit as another child's picture sees it, for the next {@link runFor}. */
  private noteOther(camera: Camera, px: number): void {
    _seen.setFromProjectionMatrix(_seenThrough.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    _reach.center.setFromMatrixPosition(this.group.matrixWorld);
    _reach.radius = this.reach;
    if (!_seen.intersectsSphere(_reach) || this.hiddenFrom(camera, _reach)) return;
    this.otherSaw = true;
    this.otherPx = Math.max(this.otherPx, px);
  }

  /** A child on her own feet within `reach` metres of the pit's middle, across it. With one player, her. */
  private someoneOnFootWithin(reach: number): boolean {
    const all = this.players?.all;
    if (!all) return this.player?.riding !== true && this.fromHer() < reach;
    for (let i = 0; i < all.length; i += 1) {
      const { player } = all[i]!;
      if (player.riding) continue;
      _v.copy(player.position).applyMatrix4(this.toLocal);
      if (Math.hypot(_v.x, _v.z) < reach) return true;
    }
    return false;
  }

  /** How far the nearest child is from `at`, world metres: what is heard is heard from her. */
  private nearestTo(at: Vector3): number {
    const all = this.players?.all;
    if (!all) return this.player ? this.player.position.distanceTo(at) : Infinity;
    let nearest = Infinity;
    for (let i = 0; i < all.length; i += 1) nearest = Math.min(nearest, all[i]!.player.position.distanceTo(at));
    return nearest;
  }

  /** The balls' physics is stopped ({@link stopPhysics}). */
  get isStopped(): boolean {
    return this.stopped;
  }

  /**
   * **Stops the balls' physics**: nobody meets them any more
   * (`Physics.meetLoose`), so whoever plays in the pit stands on its floor as
   * always and goes through them, and they lie asleep. A heap at rest is left
   * as it lies. One still tumbling, or with balls out on the lawn, is laid
   * again as the park opened ({@link layAgain}): at rest, and all of it home.
   *
   * Jim, 30 December 2026: *"we can stop balls moving when far from them …
   * at the same distance we can stop their physics too"*. Until then only the
   * drawing changed far off, and a child of the crowd landing in the pit cost
   * 5 ms a frame wherever in the park she was.
   */
  private stopPhysics(): void {
    const physics = this.physics;
    if (this.stopped || !physics) return;
    this.stopped = true;
    physics.meetLoose(false);
    if (this.awayCount > 0 || this.bodies.some((body) => !body.isSleeping())) {
      this.sheKicked = false;
      for (const body of this.bodies) body.setEnabled(false);
      this.toLay = Array.from(this.bodies.keys()).sort((a, b) => this.opening[a * 3 + 1]! - this.opening[b * 3 + 1]!);
      this.lots = 0;
      this.laidAt = physics.steps;
      for (let i = 0; i < BALL_PIT_COUNT; i += 1) this.setLocal(i, _v.fromArray(this.opening, i * 3));
      this.moved.fill(1);
      this.lastVelocity.fill(0);
      this.restAt = 0;
    } else this.sleepAll();
  }

  /**
   * **A lot more of the heap back into the physics**, where they lie. Each lot
   * is stepped once awake, so the engine finds what each ball touches
   * ({@link restAll} says why it must), and then sleeps.
   */
  private layAgain(count: number): void {
    for (const i of this.toLay.splice(0, count)) {
      const body = this.bodies[i]!;
      body.setTranslation(this.worldOf(i, _v), false);
      body.setLinvel(_zero, false);
      body.setAngvel(_zero, false);
      if (!Number.isNaN(this.pulledAt[i * 2]!)) {
        body.resetForces(false);
        body.addForce(this.pull, false);
        this.pulledAt.fill(Number.NaN, i * 2, i * 2 + 2);
      }
      body.setEnabled(true);
    }
  }

  /** While it is stopped: the rest of the heap laid, a lot a step, and every ball kept asleep. */
  private keepStopped(physics: Physics): void {
    if (this.toLay.length > 0) {
      if (physics.steps === this.laidAt) return;
      this.laidAt = physics.steps;
      this.sleepAll();
      this.layAgain(LAID_A_FRAME[this.lots] ?? this.toLay.length);
      this.lots += 1;
      return;
    }
    let awake = false;
    physics.world.forEachActiveRigidBody((body) => {
      awake ||= this.ballOf.has(body.handle);
    });
    if (awake) this.sleepAll();
  }

  /** **The balls' physics again**, the balls lying where they are drawn and none of them inside anybody. */
  private startPhysics(): void {
    const physics = this.physics;
    if (!this.stopped || !physics) return;
    this.stopped = false;
    if (this.toLay.length > 0) this.layAgain(this.toLay.length);
    this.clearOfPeople(physics);
    physics.meetLoose(true);
  }

  /**
   * **Every ball somebody is standing in, put on top of the heap**: whoever
   * is in the pit went through the balls while they were stopped, and a ball
   * found inside a body is thrown out of it at metres a second.
   */
  private clearOfPeople(physics: Physics): void {
    const people = this.peopleIn(physics);
    if (people.length === 0) return;
    const inSomebody = (x: number, y: number, z: number): boolean =>
      people.some((one) => Math.hypot(x - one.x, y - Math.min(one.high, Math.max(one.low, y)), z - one.z) < one.radius + BALL_RADIUS);
    const local = this.local;
    const caught: number[] = [];
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) if (inSomebody(local[i * 3]!, local[i * 3 + 1]!, local[i * 3 + 2]!)) caught.push(i);
    if (caught.length === 0) return;
    this.putOnHeap(caught, inSomebody);
  }

  /** Every body in the pit or just over it, in its frame: a line from `low` to `high`, `radius` thick, with its `feet` under that. */
  private peopleIn(physics: Physics): (InHeap & { readonly low: number; readonly high: number; readonly radius: number })[] {
    const people: (InHeap & { low: number; high: number; radius: number })[] = [];
    physics.forEachBodily((collider) => {
      const p = collider.translation();
      _v.set(p.x, p.y, p.z).applyMatrix4(this.toLocal);
      if (Math.hypot(_v.x, _v.z) > BALL_PIT_WALL_FOOT_RADIUS + 1 || Math.abs(_v.y) > BALL_PIT_WALL_HEIGHT + 3) return;
      // A capsule stands along the pit's up, near enough; a slider's pieces are as good as round.
      const capsule = collider.shapeType() === physics.R.ShapeType.Capsule;
      const radius = capsule ? collider.radius() : SLIDER_ROUND;
      const half = capsule ? collider.halfHeight() : 0;
      people.push({ x: _v.x, z: _v.z, low: _v.y - half, high: _v.y + half, radius, feet: _v.y - half - radius });
    });
    return people;
  }

  /**
   * **Makes the pit solid, and its balls bodies**, in the park's physics
   * world. Called once the pit's group is in its place in the park
   * (`Building`), since every body is made where the drawing stands.
   */
  addToWorld(physics: Physics): void {
    this.physics = physics;
    const R = physics.R;
    this.group.updateWorldMatrix(true, true);
    this.toWorld.copy(this.group.matrixWorld);
    this.toLocal.copy(this.toWorld).invert();

    // The floor: what everybody in the pit stands on, as drawn — she wades
    // down onto it, because the drawn grass stops at the bowl's wall
    // (`Garden.ts` cuts it). It reaches the wall's foot, so no gap shows.
    // Made as its hull — the drawn slab is convex, so that is its shape
    // exactly — and not its triangles: four hundred balls rest on it, and a
    // ball on a hull is a fraction of the work of a ball on a triangle mesh.
    const floor = colliderFor(R, drawnPieces(this.floor), 'hull');
    if (floor) {
      this.bowl.push(
        physics.addStatic(
          floor.setFriction(FLOOR_GRIP).setFrictionCombineRule(R.CoefficientCombineRule.Max),
          'ball pit floor',
        ),
      );
    }
    // The wall and its rim, exactly as high as they are drawn, and solid to
    // everyone: the balls are kept in by them and go over them if thrown hard
    // enough, and a child steps over them ({@link BALL_PIT_RIM_TOP}).
    //
    // Closed underneath (`wallUnderside`), so it is a solid with an inside,
    // as drawn. The drawing leaves its underside out because nobody can see
    // it — it lies on the floor's top, and drawing it there would be two faces
    // in one plane — but a shell open along its foot is not the thing drawn:
    // a line run in under its foot met the back of its sloping inside as if
    // that were its outside. That was `check:collider-fit` on park 1,
    // reading the wall 0.17 m off its drawing where collider and drawing
    // agree to the millimetre on every line across them.
    //
    // Bent as the wall was (`bendOntoSphere` above), through the bowl's own
    // frame, where the warp is defined: left flat, the ring stood 0.16 m over
    // the bent wall's foot at its edge, inside the wall, and the shell was open
    // under it again (`check:collider-fit`, park 15: 0.60 m).
    let underside = wallUnderside();
    if (isBentOntoSphere(this.wall.geometry as BufferGeometry)) {
      const toBowl = new Matrix4().copy(this.group.matrixWorld).invert().multiply(this.wall.matrixWorld);
      underside.applyMatrix4(toBowl);
      const bent = bendGeometryOntoSphere(underside, true);
      if (!isBentOntoSphere(bent)) throw new Error('BallPit: the wall is bent onto the planet and its underside is not');
      underside = bent.applyMatrix4(toBowl.invert());
    }
    const wall = colliderFor(
      R,
      [...drawnPieces([this.wall, this.rim]), { geometry: underside, matrix: this.wall.matrixWorld.clone() }],
      'mesh',
    );
    if (wall) this.bowl.push(physics.addStatic(wall, 'ball pit wall', { drawn: [{ object: this.wall }, { object: this.rim }] }));

    // Down, in the world: the pit's own, until a ball has gone far enough for
    // the planet's to have turned ({@link pullDown}).
    this.group.getWorldQuaternion(_q);
    _down.set(0, -1, 0).applyQuaternion(_q); // flat-ok: the pit group's own down, turned onto the sphere by its quaternion
    this.pull.copy(_down).multiplyScalar(BALL_MASS * PLANET_PULL);
    const still = { x: 0, y: 0, z: 0, w: 1 };
    this.bodies = [];
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      this.worldOf(i, _v);
      const desc = R.ColliderDesc.ball(BALL_RADIUS)
        .setMass(BALL_MASS)
        .setRestitution(BALL_BOUNCE)
        .setFriction(BALL_GRIP)
        .setCollisionGroups(LOOSE_GROUPS);
      const { body } = physics.addFreeBody(_v.x, _v.y, _v.z, still, desc, 'a ball');
      body.setLinearDamping(BALL_AIR);
      body.setAngularDamping(BALL_SPIN_DAMPING);
      // The planet's pull: a steady force, set once. Rapier keeps a force
      // until it is reset, and a force does not keep a body awake.
      body.addForce(this.pull, false);
      this.bodies.push(body);
      this.ballOf.set(body.handle, i);
    }
    // Asleep while the rest of the park is built round them: the building asks
    // the engine sixty steps' worth of questions, and awake each step pushed
    // eleven hundred balls about for nothing. They are laid again, awake, when
    // it is done ({@link fitToWorld}). Twice, for the reason given there: the
    // engine wakes a body it has only just been given.
    this.sleepAll();
    physics.stepWorld();
    this.sleepAll();
    this.restAll();
  }

  /** Hands the pit the player: how far she is decides when strays go home. */
  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** Hands the pit every child in the park: its balls are live round whichever is near or looking. */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }

  /**
   * **Lays the opening heap again, clear of every other solid in the park**,
   * once the park's solids are built (`World`, after it builds them): the
   * ginormous slide's chute comes in over the balls, low at its mouth, and a
   * heap four balls deep would stand through it there — a ball laid inside a
   * solid is thrown out of it at the first touch. So the same lay, from the
   * same seed, leaves out every spot where a ball would meet something that
   * stands still other than the bowl itself; the balls go elsewhere on the heap.
   */
  fitToWorld(): void {
    const physics = this.physics;
    if (!physics) return;
    if (this.savedPile === null) this.layClear(physics);
    // Moved, and stopped: the step that built the park's solids found the
    // balls laid inside them and threw them out, and a ball moved on with
    // that speed knocked the whole heap down (parks 0, 5 and 9, where the
    // slide's legs stand in the pit: every ball moved, the furthest 1.5 m).
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      const body = this.bodies[i]!;
      body.setTranslation(this.worldOf(i, _v), true);
      body.setLinvel(_zero, true);
      body.setAngvel(_zero, true);
    }
    this.lastVelocity.fill(0);
    this.opening.set(this.local);
    // Put down by hand, so the queries' tree is rebuilt now rather than at the
    // next step (`Physics.notePlaced`). Left stale, it was not only the balls
    // that went missing: every question asked of the park before its first
    // step lost solids nowhere near the pit — check:collider-fit found 8708
    // fewer sides of the park's solids, and boundary pillars 0.42 m off.
    //
    // That flush is also the heap's one step awake (a microsecond long, and
    // the balls put back exactly where they lay), which is all the engine
    // needs to find which balls touch which ({@link restAll}). So the heap
    // goes to sleep at once, not two frames on: those two frames are stepped at
    // the frame's own length, and the first frames after a load are the
    // longest the game has — up to `MAX_STEP`. On a slow machine a heap four
    // deep stepped that long jostled itself apart: 0.4 m/s on the first step,
    // balls at 16 m/s within the first second, and the whole pile awake for
    // ten seconds at its full cost, with nobody near it (Chrome throttled six
    // times, software GL, park 5).
    //
    // Twice. That step put the balls back where they lay by hand
    // (`Physics.seePlaced`), and the engine takes a body put somewhere in at
    // its next step and wakes it: asleep after one, the heap was awake again
    // at the first step of the game (1057 of 1100 balls, park 5). After a
    // second, there is nothing left for it to take in, and the heap stays
    // asleep until something touches it.
    this.sleepHeap(physics);
    this.restAt = 0;
    this.moved.fill(1);
    this.redraw();
  }

  /** The heap laid where no ball meets a solid that stands still, but the bowl. */
  private layClear(physics: Physics): void {
    const R = physics.R;
    const ball = new R.Ball(BALL_RADIUS);
    const still = { x: 0, y: 0, z: 0, w: 1 };
    const flags =
      R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_KINEMATIC | R.QueryFilterFlags.EXCLUDE_SENSORS;
    const blocked = (x: number, y: number, z: number): boolean => {
      _v.set(x, y, z).applyMatrix4(this.toWorld);
      return physics.world.intersectionWithShape(_v, still, ball, flags, undefined, undefined, undefined, this.notTheBowl) !== null;
    };
    this.lay(blocked);
    noteAnswer('ballPile', btoa(String.fromCharCode(...new Uint8Array(this.local.buffer))));
  }

  private lay(blocked?: Blocked): void {
    layPile(this.local, BALL_RADIUS, PILE_SEED, blocked);
    // Numbered by where they lie, so each patch's balls lie together.
    byPatch(this.local, WEDGE_BALLS * RING_SECTORS);
  }

  /**
   * **Every ball to sleep, so that it stays asleep**: put to sleep, stepped a
   * microsecond (`Physics.flush`), twice — see {@link fitToWorld} for why
   * twice. Not put to sleep and left for the frame's own step: on park 10,
   * after a kick, the strays went home onto the heap and it was put to sleep
   * two frames on, as it then was ({@link restAll}), and the next step — a
   * whole frame long — left a ball lying on the floor marked asleep and
   * falling through the floor (ball 125, 0.28 m over it to 1 m under in 0.7
   * s); 162 more followed it in the next half second, and the heap was awake
   * and falling for good (`check:ball-pit` part 3). Stepped a microsecond
   * straight after, the same heap sleeps and stays where it lay.
   */
  private sleepHeap(physics: Physics): void {
    for (let pass = 0; pass < 2; pass += 1) {
      physics.notePlaced();
      physics.flush();
      this.sleepAll();
    }
  }

  private sleepAll(): void {
    for (const body of this.bodies) body.sleep();
  }

  /**
   * **The whole pile to sleep, once the engine has stepped it** — not now.
   * The engine works out which balls touch which only for balls awake when it
   * steps: put to sleep where it was laid, a heap had no contacts between its
   * balls at all, and when it woke every ball off the floor fell through the
   * ones under it as if they were not there — 48 mm in a tenth of a second —
   * until the engine caught up and threw them back out. Stepped once awake and
   * then put to sleep, the same heap wakes and lies still
   * (`scripts/physics/ball-pit.mts`). Laid at rest, one step moves it nothing.
   * Put to sleep by {@link sleepHeap}, the way it was laid.
   */
  private restAll(): void {
    this.restAt = this.updates + REST_AFTER_UPDATES;
  }

  /**
   * **The balls in front of her that a kick would send flying**: how many,
   * and the middle of them in the world, into `at`. Wherever she is: in the
   * pit, on the lawn beside it, or behind one stray on a path (Jim, 14
   * December 2026: *"should be able to kick balls no matter where they are,
   * not only while they're in the ball pit area"*). `feet` is where she
   * stands, `forward` the way she faces.
   */
  ballsInFront(feet: Vector3, forward: Vector3, at: Vector3): number {
    if (!this.inFront(feet, forward)) return 0;
    let count = 0;
    _sum.set(0, 0, 0);
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      if (!this.kickable(i)) continue;
      count += 1;
      _sum.x += this.local[i * 3]!;
      _sum.y += this.local[i * 3 + 1]!;
      _sum.z += this.local[i * 3 + 2]!;
    }
    if (count > 0) at.copy(_sum.divideScalar(count)).applyMatrix4(this.toWorld);
    return count;
  }

  /**
   * **Kicks the balls in front of her**: every one {@link ballsInFront} counts
   * is sent flying away from her, up and out across the fan — the higher and
   * further it lay, the faster — with a little scatter of its own. They are bodies like any other ball, so they fly,
   * knock others, and go over the rim if they are going fast enough (and
   * home again later, {@link update}). Returns how many flew.
   */
  kick(feet: Vector3, forward: Vector3, hers: boolean | Actor = false, by: Actor | null = null): number {
    if (!this.physics || !this.inFront(feet, forward)) return 0;
    // Too far off to see one fly: the child who kicked is told how many would have.
    if (this.stopped) return this.ballsInFront(feet, forward, _way);
    if (hers) {
      this.sheKicked = true;
      // The last child to kick is the one who emptied it: named as `by`, or as `hers` itself; player one, where nobody is named.
      this.kicker = by ?? (typeof hers === 'object' ? hers : null);
    }
    this.kicks += 1;
    let seed = (PILE_SEED ^ Math.imul(this.kicks, 0x9e3779b1)) >>> 0;
    const random = (): number => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      return mulberry(seed);
    };
    // The pit's up and her forward and right across it, in the world.
    this.group.getWorldQuaternion(_q);
    const up = _up.set(0, 1, 0).applyQuaternion(_q); // flat-ok: the pit group's own up, turned onto the sphere by its quaternion
    const ahead = _ahead.set(_kickDir.x, 0, _kickDir.z).applyQuaternion(_q); // flat-ok: her forward in the pit's own frame, turned onto the sphere
    const right = _right.crossVectors(ahead, up);
    const jitter = (): number => 1 + KICK_JITTER * (random() * 2 - 1);
    let kicked = 0;
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      if (!this.kickable(i)) continue;
      const body = this.bodies[i]!;
      // The field: along with how far along, up with how high, aside with how
      // far aside — each ball as fast as where it lay, so none catches another.
      const along = Math.min(1, this.kickAlong / KICK_REACH);
      const high = Math.min(1, Math.max(0, (this.kickUp - KICK_COLUMN_FOOT) / KICK_COLUMN));
      const speed = (KICK_ALONG_NEAR + (KICK_ALONG_FAR - KICK_ALONG_NEAR) * along) * jitter();
      // Out on the lawn, as much faster up as the hill in front of it rises.
      const lift = (KICK_LIFT_LOW + (KICK_LIFT_HIGH - KICK_LIFT_LOW) * high) * jitter() + (this.away[i] ? speed * this.hillAhead(i, ahead) : 0);
      const spread = KICK_FAN * (this.kickAside / this.kickHalf) * jitter();
      // Under the edge of the slide: out from under it, along the floor.
      if (!this.away[i] && this.local[i * 3 + 1]! < FLOOR_Y + BALL_RADIUS * 1.5 && this.wayOut(i, _way)) {
        // First to where it is not squeezed, or it stays held there: a few frames of its way.
        let out = 0;
        while (out < WAY_OUT[0] && this.roomOver(this.local[i * 3]! + _way.x * out, this.local[i * 3 + 2]! + _way.z * out) < PINNED_UNDER) out += 0.1;
        body.setTranslation(_v.set(this.local[i * 3]! + _way.x * out, FLOOR_Y + BALL_RADIUS, this.local[i * 3 + 2]! + _way.z * out).applyMatrix4(this.toWorld), true);
        body.setLinvel(_way.multiplyScalar(KICK_ALONG_FAR).applyQuaternion(_q), true);
        kicked += 1;
        continue;
      }
      const v = body.linvel();
      const kickedTo = {
        x: v.x + ahead.x * speed + up.x * lift + right.x * spread,
        y: v.y + ahead.y * speed + up.y * lift + right.y * spread,
        z: v.z + ahead.z * speed + up.z * lift + right.z * spread,
      };
      body.setLinvel(kickedTo, true);
      // Sent flying is not a hit: the next update hears only what it meets.
      this.lastVelocity[i * 3] = kickedTo.x;
      this.lastVelocity[i * 3 + 1] = kickedTo.y;
      this.lastVelocity[i * 3 + 2] = kickedTo.z;
      kicked += 1;
    }
    if (kicked > 0 && this.player) playBallKick(ballVolumeAt(this.nearestTo(feet)));
    return kicked;
  }

  /**
   * **A ball squeezed in under something**, where the slide's chute comes down
   * to the floor and there is no room for one: the way to where there is, as
   * near to her kick's as may be, into `way` in the pit's frame. False if it is
   * not. Kicked up like the rest it stayed there for good, and the pit could
   * never be emptied.
   */
  private wayOut(i: number, way: Vector3): boolean {
    const [x, z] = [this.local[i * 3]!, this.local[i * 3 + 2]!];
    if (this.roomOver(x, z) > PINNED_UNDER) return false;
    for (let k = 0; k < WAYS_OUT; k += 1) {
      const turn = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * ((Math.PI * 2) / WAYS_OUT);
      const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
      way.set(_kickDir.x * cos + _kickDir.z * sin, 0, _kickDir.z * cos - _kickDir.x * sin);
      if (WAY_OUT.every((far) => this.roomOver(x + way.x * far, z + way.z * far) > PINNED_UNDER) && this.levelWay(x, z, way)) return true;
    }
    return false;
  }

  /** How far it is from the pit's floor to what stands still over it there, metres; {@link PINNED_UNDER} and more is not told apart. */
  private roomOver(x: number, z: number): number {
    const physics = this.physics!;
    const ray = (this.upRay ??= new physics.R.Ray(_zero, _zero));
    ray.origin = _v.set(x, FLOOR_Y + 0.02, z).applyMatrix4(this.toWorld);
    ray.dir = _up;
    return (this.stopsRay(ray, PINNED_UNDER) ?? Infinity) + 0.02;
  }

  /** How far along `ray` the first thing that stands still is, but the bowl; or null. */
  private stopsRay(ray: InstanceType<Physics['R']['Ray']>, far: number): number | null {
    const { R, world } = this.physics!;
    const flags = R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_KINEMATIC | R.QueryFilterFlags.EXCLUDE_SENSORS;
    return world.castRay(ray, far, true, flags, undefined, undefined, undefined, this.notTheBowl)?.timeOfImpact ?? null;
  }
  /** Nothing that stands still in the way along the floor, as far as the furthest of {@link WAY_OUT}. */
  private levelWay(x: number, z: number, way: Vector3): boolean {
    const far = WAY_OUT[1];
    const ray = this.upRay!;
    ray.origin = _v.set(x, FLOOR_Y + BALL_RADIUS, z).applyMatrix4(this.toWorld);
    ray.dir = _pull.copy(way).applyQuaternion(_q);
    return this.stopsRay(ray, far) === null;
  }
  private upRay: InstanceType<Physics['R']['Ray']> | null = null;
  private readonly notTheBowl = (collider: Collider): boolean => !this.bowl.includes(collider);

  /** Where the last ball {@link kickable} asked about lies from her feet, metres: along her forward, to her right, up. */
  private kickAlong = 0;
  private kickAside = 0;
  private kickUp = 0;
  /** How far either side the fan reaches where that ball lies, metres. */
  private kickHalf = 1;

  /**
   * Sets up {@link kickable} for her standing at `feet` facing `forward`:
   * false only if no ball can be in reach — every ball in the bowl, and her
   * too far from it for a kick to reach the bowl's edge. Until 14 December it
   * was false unless she was down in the pit, under its rim, so a ball kicked
   * over the wall could not be kicked again.
   */
  private inFront(feet: Vector3, forward: Vector3): boolean {
    _kickFeet.copy(feet).applyMatrix4(this.toLocal);
    if (this.awayCount === 0 && Math.hypot(_kickFeet.x, _kickFeet.z) > BALL_PIT_WALL_FOOT_RADIUS + KICK_REACH + BALL_RADIUS) return false;
    _kickDir.copy(forward).transformDirection(this.toLocal);
    const flat = Math.hypot(_kickDir.x, _kickDir.z);
    if (flat < 1e-6) return false;
    _kickDir.set(_kickDir.x / flat, 0, _kickDir.z / flat);
    return true;
  }

  /**
   * Whether ball `i` is in front of her, within a kick ({@link inFront}
   * first): in the bowl or out of it, the same fan. Out on the lawn the
   * pit's frame is still hers to a degree or so (the planet curves 0.3° a
   * metre), so the fan is measured in it wherever she is.
   */
  private kickable(i: number): boolean {
    const ox = this.local[i * 3]! - _kickFeet.x;
    const oy = this.local[i * 3 + 1]! - _kickFeet.y;
    const oz = this.local[i * 3 + 2]! - _kickFeet.z;
    if (oy > KICK_HIGH) return false;
    const along = ox * _kickDir.x + oz * _kickDir.z;
    if (along < KICK_NEAR || along > KICK_REACH) return false;
    // Her right, in the pit's frame: her forward crossed with up.
    const aside = oz * _kickDir.x - ox * _kickDir.z;
    const half = KICK_HALF_WIDTH_NEAR + (KICK_HALF_WIDTH_FAR - KICK_HALF_WIDTH_NEAR) * (along / KICK_REACH);
    if (Math.abs(aside) > half) return false;
    this.kickAlong = along;
    this.kickAside = aside;
    this.kickUp = oy;
    this.kickHalf = half;
    return true;
  }

  /**
   * **Draws the balls where their bodies are**, and puts back the ones that
   * left. Run every frame, wherever she is: only the balls the engine has
   * awake are read, so a sleeping pile costs nothing.
   *
   * **Going home, one rule**: a ball that has left the bowl is put back on
   * the pile on a frame when none of the pit's balls was drawn (three culled
   * the whole bound, or the park is not the space being drawn) **and** she is
   * at least {@link HOME_DISTANCE} from the pit. Nobody sees one vanish, and
   * she does not turn round to find the grass she just played on tidied.
   *
   * **Drawn only where somebody can see it**: the balls' matrices are written
   * only while the pit's space is drawn ({@link isDrawn}). Indoors the bodies
   * still settle and their places are still read, so a ball is still known to
   * be away and still goes home; the patches they moved in are written once,
   * on her first frame back in the park. `check:undrawn-still` found a pile
   * still settling rewriting all sixteen patches on every frame she spent in
   * each room.
   */
  update(dt: number): void {
    const physics = this.physics;
    if (!physics) return;
    this.noteEmpty(dt);
    const drawn = this.drawnSinceUpdate;
    this.drawnSinceUpdate = false;
    this.updates += 1;
    if (this.unseenFor >= 0) this.unseenFor += dt;
    if (this.farShare > 0 && isDrawn(this.group)) this.farHeap.partFor(this.peopleIn(physics));
    if (this.stopped) {
      this.keepStopped(physics);
      return;
    }
    if (this.restAt > 0 && this.updates >= this.restAt) {
      this.restAt = 0;
      this.sleepHeap(physics);
    }

    /** Balls in the bowl the engine still has awake: the pile is still moving. */
    let stirring = 0;
    _hitHard.fill(0);
    physics.world.forEachActiveRigidBody((body) => {
      const i = this.ballOf.get(body.handle);
      if (i === undefined) return;
      const p = body.translation();
      this.setLocal(i, _v.set(p.x, p.y, p.z).applyMatrix4(this.toLocal));
      this.moved[Math.floor(i / WEDGE_BALLS)] = 1;
      if (!this.away[i]) stirring += 1;
      this.noteHit(i, body.linvel());
      if (!this.away[i]) return;
      this.pullDown(i, body, p);
      this.holdInGrass(i, body, dt);
    });
    this.soundHits();

    if (this.awayCount > 0 && !drawn && this.fromHer() >= HOME_DISTANCE) this.bringHome(stirring === 0);
    if (this.farShare < 1 && this.moved.includes(1) && isDrawn(this.group)) this.redraw();
  }

  /**
   * Ball `i` is moving at `v` now: if that is a sudden change from the last
   * update, it hit something — and if it hit harder than one of this update's
   * {@link BOPS_PER_FRAME} hardest so far, it takes that one's place.
   */
  private noteHit(i: number, v: { x: number; y: number; z: number }): void {
    const last = this.lastVelocity;
    const change = Math.hypot(v.x - last[i * 3]!, v.y - last[i * 3 + 1]!, v.z - last[i * 3 + 2]!);
    last[i * 3] = v.x;
    last[i * 3 + 1] = v.y;
    last[i * 3 + 2] = v.z;
    if (change < HIT_FROM) return;
    const hard = Math.min(1, (change - HIT_FROM) / (HIT_FULL - HIT_FROM)) * 0.8 + 0.2;
    let softest = 0;
    for (let k = 1; k < BOPS_PER_FRAME; k += 1) if (_hitHard[k]! < _hitHard[softest]!) softest = k;
    if (hard <= _hitHard[softest]!) return;
    _hitHard[softest] = hard;
    _hitBall[softest] = i;
  }

  /** This update's hardest hits, heard from where she stands: each ball its own pitch. */
  private soundHits(): void {
    const player = this.player;
    if (!player) return;
    let count = 0;
    for (let k = 0; k < BOPS_PER_FRAME; k += 1) {
      const hard = _hitHard[k]!;
      if (hard <= 0) continue;
      const i = _hitBall[k]!;
      const volume = hard * ballVolumeAt(this.nearestTo(this.worldOf(i, _hitAt)));
      // Too far off to hear: not even asked of the audio.
      if (volume < 0.01) continue;
      _hitPitch[count] = 0.8 + ((i * 0.618034) % 1) * 0.45;
      _hitVolume[count] = volume;
      count += 1;
    }
    if (count > 0) playBallBops(_hitPitch, _hitVolume, count);
  }

  /**
   * **The last ball is out**, and has been a moment, so that none was only
   * passing through: a ball over the pit is in it, however high. Of hers it is
   * enough that she kicked: the crowd kicks too, but never empties it.
   */
  private noteEmpty(dt: number): void {
    this.emptyFor = this.sheKicked && this.awayCount === BALL_PIT_COUNT ? this.emptyFor + dt : 0;
    if (this.emptyFor < EMPTY_FOR) return;
    this.sheKicked = false;
    this.onEmptied?.(this.kicker);
  }
  private emptyFor = 0;
  /** She has kicked, since it was last full or empty. */
  private sheKicked = false;
  /** The last ball is out, and a child's kick did it: `by` is the child, or null where nobody was named (player one). */
  onEmptied: ((by: Actor | null) => void) | null = null;

  /** How many balls are out of the bowl now. */
  get ballsAway(): number {
    return this.awayCount;
  }

  /** How many balls the engine has awake now, for whoever measures. */
  get ballsAwake(): number {
    let awake = 0;
    for (const body of this.bodies) if (!body.isSleeping()) awake += 1;
    return awake;
  }

  /** Ball `i`'s centre, in the world. */
  ballPosition(i: number, target: Vector3): Vector3 {
    return this.worldOf(i, target);
  }

  private worldOf(i: number, target: Vector3): Vector3 {
    return target.set(this.local[i * 3]!, this.local[i * 3 + 1]!, this.local[i * 3 + 2]!).applyMatrix4(this.toWorld);
  }

  /** How steeply the lawn rises from ball `i` along `ahead`, metres a metre; downhill, not at all. */
  private hillAhead(i: number, ahead: Vector3): number {
    const { x, z } = this.worldOf(i, _hitAt);
    return Math.max(0, (groundRadiusAt(x + ahead.x * KICKED_OVER, z + ahead.z * KICKED_OVER) - groundRadiusAt(x, z)) / KICKED_OVER);
  }

  /** A ball lying in the grass, or as good as: to sleep there. */
  private holdInGrass(i: number, body: RigidBody, dt: number): void {
    const { x, y, z } = body.linvel();
    const at = this.worldOf(i, _hitAt);
    const slow = Math.hypot(x, y, z) < GRASS_HOLDS && altitudeAt(at.x, at.y, at.z) < BALL_RADIUS * 1.5;
    this.slowFor[i] = slow ? this.slowFor[i]! + dt : 0;
    if (this.slowFor[i]! < GRASS_HOLDS_AFTER) return;
    this.slowFor[i] = 0;
    body.sleep();
  }

  /** Records ball `i` at `at` (the group's frame), and whether that is out of the bowl. */
  private setLocal(i: number, at: Vector3): void {
    this.local[i * 3] = at.x;
    this.local[i * 3 + 1] = at.y;
    this.local[i * 3 + 2] = at.z;
    // Out of the bowl: past its wall's foot, or (never, but not for ever) under its floor.
    const out = Math.hypot(at.x, at.z) > BALL_PIT_WALL_FOOT_RADIUS || at.y < FLOOR_Y - 1 ? 1 : 0;
    if (out !== this.away[i]) {
      this.away[i] = out;
      this.awayCount += out ? 1 : -1;
      this.bodies[i]?.setAngularDamping(out ? GRASS_SPIN_DAMPING : BALL_SPIN_DAMPING);
    }
  }

  /**
   * **Pulls a ball that is out of the bowl to the planet's middle**, from where
   * it has got to. Pulled the pit's way for good, one 30 m off was on a slope of
   * nine degrees: they rolled on over the park, and half of them ended 80 m away.
   */
  private pullDown(i: number, body: RigidBody, p: { readonly x: number; readonly y: number; readonly z: number }): void {
    const at = this.pulledAt;
    if (Math.hypot(p.x - at[i * 2]!, p.z - at[i * 2 + 1]!) < PULL_ANEW) return; // flat-ok: how far, to a few centimetres
    at[i * 2] = p.x;
    at[i * 2 + 1] = p.z;
    body.resetForces(false);
    body.addForce(scratchGeo().setFromWorld(p.x, p.y, p.z).up(_pull).multiplyScalar(-BALL_MASS * PLANET_PULL), false);
  }

  /** How far she is from the pit's middle, across it, metres. */
  private fromHer(): number {
    const all = this.players?.all;
    if (all) {
      // The nearest of the children: with one player, her.
      let nearest = Infinity;
      for (let i = 0; i < all.length; i += 1) {
        _v.copy(all[i]!.player.position).applyMatrix4(this.toLocal);
        nearest = Math.min(nearest, Math.hypot(_v.x, _v.z));
      }
      return nearest;
    }
    const player = this.player;
    if (!player) return Infinity;
    _v.copy(player.position).applyMatrix4(this.toLocal);
    return Math.hypot(_v.x, _v.z);
  }

  /**
   * Every ball that has left the bowl, put down on the pile near the middle:
   * into the lowest of a few spots, as the pile was laid, so it lands at rest.
   *
   * **And the whole pile put to sleep with them only if it was lying still**
   * (`settle`). Put to sleep while it was still moving, a heap four deep is
   * stopped mid-tumble, pressed together, and the next touch wakes it into a
   * blast: on park 4 a child of the crowd waded through it while Eleri rode
   * the slide, a ball went over the wall, and the pile slept at once with her
   * 30 m off — 0.4 s later 558 balls had gone through the floor at 26 m/s.
   * Still moving, the engine is left to settle it and put it to sleep itself.
   */
  private bringHome(settle: boolean): void {
    this.sheKicked = false;
    this.putOnHeap(Array.from(this.bodies.keys()).filter((i) => this.away[i]));
    // Awake, it wakes the pile it is put on, for a step: then all of it sleeps ({@link restAll}).
    if (settle) this.restAll();
    // Written by `update`, once the pit is drawn.
  }

  /** These balls, put down one by one on the rest of the heap near its middle, at rest; and not in a spot that is `taken`. */
  private putOnHeap(balls: readonly number[], taken?: Blocked): void {
    let seed = (PILE_SEED + balls.length * 7919) >>> 0;
    const random = (): number => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      return mulberry(seed);
    };
    const moving = new Set(balls);
    const pile = new PileGrid(this.local, BALL_PIT_COUNT, BALL_RADIUS, (i) => !moving.has(i) && !this.away[i]);
    for (const i of balls) {
      const spot = pile.lowestSpot(PILE_TRIES, random, HOME_RADIUS, taken);
      this.setLocal(i, _v.set(spot.x, spot.y, spot.z));
      this.moved[Math.floor(i / WEDGE_BALLS)] = 1;
      pile.add(i);
      const body = this.bodies[i]!;
      this.worldOf(i, _v);
      body.setTranslation(_v, true);
      body.resetForces(false);
      body.addForce(this.pull, false);
      this.pulledAt.fill(Number.NaN, i * 2, i * 2 + 2);
      body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      this.lastVelocity.fill(0, i * 3, i * 3 + 3);
    }
  }

  /** Writes the matrices of every wedge a ball of moved in, from {@link local}, and fits the bounds. */
  private redraw(): void {
    this.farStale = true;
    for (let w = 0; w < BALL_WEDGES; w += 1) {
      if (!this.moved[w]) continue;
      const wedge = this.wedges[w]!;
      const matrices = wedge.instanceMatrix.array as Float32Array;
      const first = w * WEDGE_BALLS;
      for (let k = 0; k < wedge.count; k += 1) {
        // A ball's matrix is where it lies, and how big: whole, but for a stray as the dome fades in.
        const i = first + k;
        matrices[k * 16] = matrices[k * 16 + 5] = matrices[k * 16 + 10] = this.away[i] ? 1 - this.farShare : 1;
        matrices[k * 16 + 12] = this.local[i * 3]!;
        matrices[k * 16 + 13] = this.local[i * 3 + 1]!;
        matrices[k * 16 + 14] = this.local[i * 3 + 2]!;
      }
      wedge.instanceMatrix.needsUpdate = true;
    }
    this.fitBounds();
  }

  /**
   * **The spheres three culls the balls by, kept true as they move.** three
   * works out an instanced mesh's bound on its first cull and never looks
   * again, and a ball thrown onto the grass is metres past the one it would
   * have cached for the settled pile — the whole pit was then free to be culled
   * with balls on screen (`check:cull-audit`'s stale-bound sweep). So the pit
   * owns its bounds: each wedge's, a sphere round the box its balls lie in,
   * re-measured — one pass, no allocation — only for a wedge a ball of moved
   * in, which is none at all once the pile sleeps.
   */
  private fitBounds(): void {
    for (let w = 0; w < BALL_WEDGES; w += 1) {
      if (!this.moved[w]) continue;
      this.moved[w] = 0;
      const first = w * WEDGE_BALLS;
      const last = first + this.wedges[w]!.count;
      let minX = Infinity;
      let minY = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let maxZ = -Infinity;
      for (let i = first; i < last; i += 1) {
        const x = this.local[i * 3]!;
        const y = this.local[i * 3 + 1]!;
        const z = this.local[i * 3 + 2]!;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        minZ = Math.min(minZ, z);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        maxZ = Math.max(maxZ, z);
      }
      const bound = this.bounds[w]!;
      bound.center.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
      let furthest = 0;
      for (let i = first; i < last; i += 1) {
        const x = this.local[i * 3]! - bound.center.x;
        const y = this.local[i * 3 + 1]! - bound.center.y;
        const z = this.local[i * 3 + 2]! - bound.center.z;
        furthest = Math.max(furthest, x * x + y * y + z * z);
      }
      bound.radius = Math.sqrt(furthest) + this.ballReach;
    }
    this.reach = BALL_PIT_RIM_RING + BALL_PIT_RIM_TUBE;
    if (this.awayCount > 0) for (const { center, radius } of this.bounds) this.reach = Math.max(this.reach, center.length() + radius);
  }
}

/**
 * Renumbers the balls in `local` (x, y, z a ball) by where they lie: the
 * `inner` nearest the middle first, then the rest, each lot by its bearing
 * round the pit — so each patch's balls lie together.
 */
function byPatch(local: Float32Array, inner: number): void {
  const count = local.length / 3;
  const out = (i: number): number => Math.hypot(local[i * 3]!, local[i * 3 + 2]!);
  const bearing = (i: number): number => Math.atan2(local[i * 3 + 2]!, local[i * 3]!);
  const byOut = Array.from({ length: count }, (_, i) => i).sort((a, b) => out(a) - out(b));
  const order = [
    ...byOut.slice(0, inner).sort((a, b) => bearing(a) - bearing(b)),
    ...byOut.slice(inner).sort((a, b) => bearing(a) - bearing(b)),
  ];
  const copy = local.slice();
  order.forEach((from, to) => {
    local[to * 3] = copy[from * 3]!;
    local[to * 3 + 1] = copy[from * 3 + 1]!;
    local[to * 3 + 2] = copy[from * 3 + 2]!;
  });
}

/**
 * **The bowl's wall, as a solid thing with an inside and an outside**: its
 * inner face the slope from the flat floor's edge
 * (`BALL_PIT_WALL_INNER_FOOT_RADIUS`) up and out to `BALL_PIT_WALL_TOP_RADIUS`
 * at its top, which she walks up out of the pit; its outer face upright at the
 * foot's radius (`BALL_PIT_WALL_FOOT_RADIUS`) — the very polygon the lawn's hole is cut round
 * (`cutRoundHole`, corner for corner), so the lawn meets it along its edge —
 * and a top between them, inside the rim's tube. Its own frame, the floor at
 * y = 0. No underside: it stands on the floor.
 *
 * It was one open cone drawn on both sides, which a ray cannot tell the
 * inside of from the outside: `check:collider-fit` read a probe that met its
 * back as one starting inside it, and the wall as 0.21 m off its collider on
 * seed 4 — when the collider is these very triangles (`drawnPieces`).
 */
function wallGeometry(): BufferGeometry {
  const sides = BALL_PIT_WALL_SIDES;
  const foot = BALL_PIT_WALL_FOOT_RADIUS;
  const innerFoot = BALL_PIT_WALL_INNER_FOOT_RADIUS;
  const top = BALL_PIT_WALL_TOP_RADIUS;
  const positions: number[] = [];
  const normals: number[] = [];
  const at = wallCorner;
  const radial = (k: number): [number, number] => {
    const theta = (k / sides) * Math.PI * 2;
    return [Math.sin(theta), Math.cos(theta)];
  };
  // The inner face slopes out towards its top: its normal points in, and up by the slope.
  const lean = (innerFoot - top) / BALL_PIT_WALL_HEIGHT;
  const innerN = (k: number): [number, number, number] => {
    const [x, z] = radial(k);
    const l = Math.hypot(1, lean);
    return [-x / l, -lean / l, -z / l];
  };
  const outerN = (k: number): [number, number, number] => {
    const [x, z] = radial(k);
    return [x, 0, z];
  };
  const upN = (): [number, number, number] => [0, 1, 0];
  /** A quad of four corners, wound to face the way its corners' normals do. */
  const quad = (
    corners: [number, number, number][],
    normalAt: [number, number, number][],
  ): void => {
    const [a, b, c] = corners as [[number, number, number], [number, number, number], [number, number, number]];
    const want = normalAt.reduce((sum, n) => [sum[0]! + n[0], sum[1]! + n[1], sum[2]! + n[2]], [0, 0, 0]);
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [ab[1]! * ac[2]! - ab[2]! * ac[1]!, ab[2]! * ac[0]! - ab[0]! * ac[2]!, ab[0]! * ac[1]! - ab[1]! * ac[0]!];
    const flip = n[0]! * want[0]! + n[1]! * want[1]! + n[2]! * want[2]! < 0;
    const order = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const i of order) {
      positions.push(...corners[i]!);
      normals.push(...normalAt[i]!);
    }
  };
  for (let k = 0; k < sides; k += 1) {
    const k1 = k + 1;
    quad([at(innerFoot, k, 0), at(innerFoot, k1, 0), at(top, k1, BALL_PIT_WALL_HEIGHT), at(top, k, BALL_PIT_WALL_HEIGHT)], [innerN(k), innerN(k1), innerN(k1), innerN(k)]);
    quad([at(foot, k, 0), at(foot, k1, 0), at(foot, k1, BALL_PIT_WALL_HEIGHT), at(foot, k, BALL_PIT_WALL_HEIGHT)], [outerN(k), outerN(k1), outerN(k1), outerN(k)]);
    quad([at(top, k, BALL_PIT_WALL_HEIGHT), at(top, k1, BALL_PIT_WALL_HEIGHT), at(foot, k1, BALL_PIT_WALL_HEIGHT), at(foot, k, BALL_PIT_WALL_HEIGHT)], [upN(), upN(), upN(), upN()]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * A corner of the bowl's wall, in its own frame: `r` from the middle on the
 * `k`th of {@link BALL_PIT_WALL_SIDES} bearings, `y` over the floor. Laid as
 * `CylinderGeometry` lays them (the first on +Z), so the faces stand where the
 * cone's did and where the lawn's hole was cut.
 */
function wallCorner(r: number, k: number, y: number): [number, number, number] {
  const theta = (k / BALL_PIT_WALL_SIDES) * Math.PI * 2;
  return [r * Math.sin(theta), y, r * Math.cos(theta)];
}

/**
 * **The wall's underside**, for its collider only: the ring between its
 * inner and outer foot ({@link wallGeometry}), on the floor, facing down. Not
 * drawn: it lies on the floor's top, where nobody can see it and where it
 * would be a second face in the floor's plane. Index-free, wound to face down.
 */
function wallUnderside(): BufferGeometry {
  const positions: number[] = [];
  for (let k = 0; k < BALL_PIT_WALL_SIDES; k += 1) {
    const a = wallCorner(BALL_PIT_WALL_INNER_FOOT_RADIUS, k, 0);
    const b = wallCorner(BALL_PIT_WALL_INNER_FOOT_RADIUS, k + 1, 0);
    const c = wallCorner(BALL_PIT_WALL_FOOT_RADIUS, k + 1, 0);
    const d = wallCorner(BALL_PIT_WALL_FOOT_RADIUS, k, 0);
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  return geometry;
}

/** The bowl's wall is a polygon: its faces stand at its corners' radius times this. */
const WALL_FACES = Math.cos(Math.PI / BALL_PIT_WALL_SIDES);
/** How steep the bowl's inside is, radians from level: from the floor's edge up to the wall's top. */
const WALL_SLOPE = Math.atan2(
  BALL_PIT_WALL_HEIGHT,
  (BALL_PIT_WALL_TOP_RADIUS - BALL_PIT_WALL_INNER_FOOT_RADIUS) * WALL_FACES,
);

/**
 * **How far from the middle a ball's centre may be at height `y`** in the
 * pit's frame, metres, touching nothing of the bowl and {@link PILE_WALL_GAP}
 * clear of it: clear of its sloping inside, measured square to the slope, and
 * inside the rim's tube once it is up by the rim. Not the floor: whoever asks
 * puts it on the floor or on balls.
 */
function ballRoomAt(y: number, radius: number): number {
  const up = y - FLOOR_Y;
  const slope =
    BALL_PIT_WALL_INNER_FOOT_RADIUS * WALL_FACES + up / Math.tan(WALL_SLOPE) - radius / Math.sin(WALL_SLOPE);
  const rimLow = BALL_PIT_WALL_HEIGHT - BALL_PIT_RIM_TUBE;
  const rim = up + radius > rimLow ? BALL_PIT_RIM_RING - BALL_PIT_RIM_TUBE - radius : Number.POSITIVE_INFINITY;
  return Math.min(slope, rim) - PILE_WALL_GAP;
}

/** One number in [0, 1) from a 32-bit state (mulberry32's output step). */
function mulberry(state: number): number {
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * **Where a ball dropped into the pile comes to rest**: the balls already
 * there, in columns one ball across, so a drop asks only its neighbours.
 */
class PileGrid {
  private readonly cells = new Map<number, number[]>();
  private readonly at: Float32Array;
  private readonly radius: number;
  private readonly cell: number;

  constructor(at: Float32Array, count: number, radius: number, include: (i: number) => boolean) {
    this.at = at;
    this.radius = radius;
    this.cell = radius * 2;
    for (let i = 0; i < count; i += 1) if (include(i)) this.add(i);
  }

  private key(cx: number, cz: number): number {
    return (cx + 512) * 1024 + (cz + 512);
  }

  add(i: number): void {
    const key = this.key(Math.floor(this.at[i * 3]! / this.cell), Math.floor(this.at[i * 3 + 2]! / this.cell));
    let list = this.cells.get(key);
    if (!list) {
      list = [];
      this.cells.set(key, list);
    }
    list.push(i);
  }

  /** How high a ball dropped at `(x, z)` stops: on the floor, or on the highest ball under it. */
  restingY(x: number, z: number): number {
    const reach = this.radius * 2;
    let y = FLOOR_Y + this.radius;
    const cx = Math.floor(x / this.cell);
    const cz = Math.floor(z / this.cell);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const list = this.cells.get(this.key(cx + dx, cz + dz));
        if (!list) continue;
        for (const j of list) {
          const ox = this.at[j * 3]! - x;
          const oz = this.at[j * 3 + 2]! - z;
          const flat = ox * ox + oz * oz;
          if (flat >= reach * reach) continue;
          y = Math.max(y, this.at[j * 3 + 1]! + Math.sqrt(reach * reach - flat));
        }
      }
    }
    return y;
  }

  /** The lowest of `tries` random spots within `within` of the middle (and inside the bowl). */
  lowestSpot(tries: number, random: () => number, within: number, taken?: Blocked): { x: number; y: number; z: number } {
    let best = { x: 0, y: Infinity, z: 0 };
    for (let k = 0; k < tries; k += 1) {
      const angle = random() * Math.PI * 2;
      const out = Math.sqrt(random()) * within;
      const x = Math.cos(angle) * out;
      const z = Math.sin(angle) * out;
      const y = this.restingY(x, z);
      if (out > ballRoomAt(y, this.radius) || taken?.(x, y, z)) continue;
      if (y < best.y) best = { x, y, z };
    }
    // Nowhere inside the bowl at all (it cannot happen with the middle in reach): on top, in the middle.
    if (!Number.isFinite(best.y)) best = { x: 0, y: this.restingY(0, 0), z: 0 };
    return best;
  }
}

/** Whether a ball centred here (the pit's frame) would be inside some other solid of the park. */
type Blocked = (x: number, y: number, z: number) => boolean;

/**
 * **How far apart the layers of a packed heap lie**, metres: each ball in a
 * hollow of the three under it.
 */
const LAYER = BALL_RADIUS * 2 * Math.sqrt(2 / 3);
/**
 * **How far in each layer of the opening heap ends from the one under it**,
 * metres: a dome. Jim, 14 December 2026: *"make the ball initial positions
 * start as domed, with more on the top than in the middle"*, and *"like 4
 * balls deep"*. The first layer covers the floor; each one above ends this
 * much nearer the middle ({@link domeLift}), and how many balls there are
 * ({@link BALL_PIT_COUNT}) is how high it climbs: 1100 lay four layers in the
 * middle 2 m, three out to about 4 m and two out to about 5.7 m. A dome
 * falling away as the square of the distance out (as it first was) spends
 * the same balls on a wide second and third layer and is three deep in the
 * middle.
 */
const DOME_STEP = 1.8;
/**
 * How unevenly the heap's layers end, metres of {@link domeLift}: each spot
 * gets up to this much more or less, so a layer's edge is ragged and not a
 * ring.
 */
const DOME_RAGGED = 0.6 * LAYER;
/** The most layers the heap stands, the first included. */
const PILE_LAYERS = 8;

/** How much a spot `out` metres from the middle is preferred, as height: a layer for every {@link DOME_STEP} in from the floor's edge. */
function domeLift(out: number): number {
  return (LAYER * Math.max(0, BALL_PIT_WALL_INNER_FOOT_RADIUS - out)) / DOME_STEP;
}

/**
 * **The pile as the park opens: a dome, stacked the way balls stack**,
 * written into `into` in the pit's frame, every ball clear of the bowl and of
 * anything `blocked`.
 *
 * Every ball is where it would come to rest, so the heap lies as it is laid:
 * the first layer close-packed on the floor, each ball touching its six
 * neighbours, and every ball above it in a hollow of three touching balls
 * under it, layer on layer the way oranges stack (each layer over the hollows
 * of the one under, `A B C A`). Dropped at random and left where it first
 * touched, a ball sits on the top of another; the physics rolls it off, and a
 * heap laid that way fell from 2.1 m to 1.6 m in its first five seconds, every
 * ball of it awake.
 *
 * A layer's spots are taken lowest first, less {@link domeLift} — so the heap
 * climbs where the dome is highest — with each spot's lift a little off
 * ({@link DOME_RAGGED}) so a layer's edge is ragged; a spot is taken only once
 * all three balls it would sit on are there. Some of the first layer's points
 * are left empty ({@link PILE_HOLES}), and so is a point inside something
 * else (a slide's leg, a post), but none beside a ball that holds another up:
 * the ball on top pushes the three under it apart, and one with a gap beside
 * it would roll into it.
 */
function layPile(into: Float32Array, radius: number, seed: number, blocked?: Blocked): void {
  const count = into.length / 3;
  let state = seed >>> 0;
  const random = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    return mulberry(state);
  };
  const lattice = pileLattice(radius);
  /** Spots by layer and lattice point; the ball there, or -1 for empty, or -2 for a gap left in the first layer. */
  const taken = new Map<string, number>();
  const name = (k: number, i: number, j: number): string => `${k}:${i}:${j}`;
  let laid = 0;
  const put = (k: number, i: number, j: number): void => {
    const at = lattice.at(k, i, j);
    into[laid * 3] = at.x;
    into[laid * 3 + 1] = at.y;
    into[laid * 3 + 2] = at.z;
    taken.set(name(k, i, j), laid);
    laid += 1;
  };

  // The first layer: every point clear of the bowl and of anything blocked,
  // in a random order, a few left as gaps.
  const floor = lattice.points(0);
  for (let n = floor.length - 1; n > 0; n -= 1) {
    const m = Math.floor(random() * (n + 1));
    [floor[n], floor[m]] = [floor[m]!, floor[n]!];
  }
  for (const { i, j } of floor) {
    if (laid >= count) break;
    const at = lattice.at(0, i, j);
    // A point inside something else is a gap too: a post is thinner than a
    // ball, and the balls round it could roll in against it.
    if (blocked?.(at.x, at.y, at.z) || (Math.hypot(at.x, at.z) >= PILE_HOLES_FROM && random() < PILE_HOLES)) {
      taken.set(name(0, i, j), -2);
      continue;
    }
    put(0, i, j);
  }
  // A first-layer ball another may lean on: one with no gap left beside it.
  const firm = (i: number, j: number): boolean => lattice.beside(i, j).every(([a, b]) => taken.get(name(0, a, b)) !== -2);

  // The layers above, spot by spot, lowest under the dome first.
  const spots: { k: number; i: number; j: number; score: number }[] = [];
  for (let k = 1; k < PILE_LAYERS; k += 1) {
    for (const { i, j } of lattice.points(k)) {
      const at = lattice.at(k, i, j);
      spots.push({ k, i, j, score: at.y - domeLift(Math.hypot(at.x, at.z)) + (random() - 0.5) * DOME_RAGGED });
    }
  }
  spots.sort((a, b) => a.score - b.score);
  const held = (k: number, i: number, j: number): boolean =>
    lattice.under(k, i, j).every(([a, b]) => (taken.get(name(k - 1, a, b)) ?? -1) >= 0 && (k > 1 || firm(a, b)));
  const done = new Set<number>();
  while (laid < count) {
    let took = false;
    for (let n = 0; n < spots.length && laid < count; n += 1) {
      if (done.has(n)) continue;
      const { k, i, j } = spots[n]!;
      if (!held(k, i, j)) continue;
      done.add(n);
      const at = lattice.at(k, i, j);
      if (blocked?.(at.x, at.y, at.z)) continue;
      put(k, i, j);
      took = true;
      // Lowest first again: this ball may hold up a spot that scores better.
      break;
    }
    if (!took) throw new Error(`BallPit: nowhere in the bowl for ball ${laid} of ${count}`);
  }
}

/**
 * **The heap's spots**, in the pit's frame: a close-packed lattice of balls
 * `radius` round on the floor, and over it each layer's points above the
 * hollows of the one under, layer `k` a {@link LAYER} higher — only the points
 * where a ball stands clear of the bowl ({@link ballRoomAt}).
 */
function pileLattice(radius: number): {
  at(k: number, i: number, j: number): { x: number; y: number; z: number };
  points(k: number): { i: number; j: number }[];
  under(k: number, i: number, j: number): [number, number][];
  beside(i: number, j: number): [number, number][];
} {
  const spacing = radius * 2;
  // Two steps of the lattice, and a hollow between them: the middle of the
  // triangle (0, a, b). Layer k sits k hollows along, so A B C A.
  const ax = spacing;
  const bx = spacing / 2;
  const bz = (spacing * Math.sqrt(3)) / 2;
  const hx = (ax + bx) / 3;
  const hz = bz / 3;
  const at = (k: number, i: number, j: number): { x: number; y: number; z: number } => {
    const shift = k % 3;
    return { x: i * ax + j * bx + shift * hx, y: FLOOR_Y + radius + k * LAYER, z: j * bz + shift * hz };
  };
  const points = (k: number): { i: number; j: number }[] => {
    const y = FLOOR_Y + radius + k * LAYER;
    const within = ballRoomAt(y, radius);
    if (!(within > 0)) return [];
    const reach = Math.ceil(within / bz) + 2;
    const found: { i: number; j: number }[] = [];
    for (let j = -reach; j <= reach; j += 1) {
      for (let i = -reach * 2; i <= reach * 2; i += 1) {
        const p = at(k, i, j);
        if (Math.hypot(p.x, p.z) <= within) found.push({ i, j });
      }
    }
    return found;
  };
  // The three points of layer k - 1 a ball of layer k sits on: the corners of
  // the triangle round the hollow under it, found as the points that far off.
  const hollow = spacing / Math.sqrt(3);
  const under = (k: number, i: number, j: number): [number, number][] => {
    const p = at(k, i, j);
    const found: [number, number][] = [];
    for (let dj = -2; dj <= 2; dj += 1) {
      for (let di = -2; di <= 2; di += 1) {
        const q = at(k - 1, i + di, j + dj);
        if (Math.abs(Math.hypot(q.x - p.x, q.z - p.z) - hollow) < 1e-6) found.push([i + di, j + dj]);
      }
    }
    return found;
  };
  const beside = (i: number, j: number): [number, number][] => [
    [i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1], [i + 1, j - 1], [i - 1, j + 1],
  ];
  return { at, points, under, beside };
}

/** How many balls one layer of the opening pile holds ({@link layPile}), for whoever sizes the pile. */
export function ballPitLayer(): number {
  return pileLattice(BALL_RADIUS).points(0).length;
}
