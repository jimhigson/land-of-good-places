/**
 * **How The Adventures of Keeb-Kerb feels — every tuning number, in one place.**
 *
 * Change a number here and the dev server reloads the game with it: a tweak is
 * one line. Plain numbers only, no imports. Speeds are metres per second (one
 * tile is a metre), accelerations metres per second squared, times seconds.
 *
 * The `was` comments are the slower first version, kept so a change can be
 * judged against where it started. Jim, 2 December: *"The whole game also
 * needs to play faster."*
 */
export const TUNING = {
  // ---- walking
  /** Top walking speed. was 4.4 */
  walkSpeed: 6.4,
  /** How fast she gets up to speed, and stops, on the ground. was 34 */
  groundAccel: 70,
  /** …and in the air. was 20 */
  airAccel: 44,

  // ---- jumping
  /** Pull of gravity. Higher is a snappier jump with less hang. was 30 */
  gravity: 56,
  /** Take-off speed: an apex of jumpSpeed² / (2 · gravity), about 2.4 m (was 2.24 m, reached in 0.39 s; now 0.29 s). was 11.6 */
  jumpSpeed: 16.4,
  /** Fastest fall. was 16 */
  maxFall: 24,
  /** A jump still counts this long after walking off an edge. was 0.12 */
  coyote: 0.12,
  /** …and a press this long before landing still jumps. was 0.14 */
  jumpBuffer: 0.14,

  // ---- floating (puffed up)
  /** Walking speed while puffed. was 3.3 */
  puffSpeed: 5.2,
  /** Gravity while puffed: a slow drift down. was 10 */
  puffGravity: 18,
  /** Fastest drift down while puffed. was 2.3 */
  puffMaxFall: 3.2,
  /** Lift from each flap. was 5.4 */
  flapSpeed: 7.4,
  /** Shortest time between flaps. was 0.16 */
  flapCooldown: 0.11,

  // ---- inhaling and spitting
  /** How far in front of the mouth the inhale reaches. was 3.4 */
  inhaleReach: 3.8,
  /** How tall the inhale's reach is. was 1.8 */
  inhaleHeight: 1.9,
  /** How fast a caught creature is pulled in. was 9 */
  inhalePull: 16,
  /** A creature this close to the mouth is swallowed. was 0.55 */
  swallowDistance: 0.55,
  /** A spat star's speed, and how long it flies. was 13 and 0.9 */
  starSpeed: 18,
  starLife: 0.7,
  /** A star's hit radius. was 0.42 */
  starRadius: 0.42,
  /** A puff of air when she lets the float go: speed and life. was 8 and 0.28 */
  puffShotSpeed: 10,
  puffShotLife: 0.24,

  // ---- creatures
  /** Walking creatures' speed. was 1.15 */
  walkerSpeed: 1.5,
  /** Flying creatures' bob height and drift speed. was 0.8 and 1.6 */
  flyerBob: 0.8,
  flyerDrift: 2.1,
  /** A popped or swallowed creature comes back after this long, out of sight. was 7 */
  enemyRespawn: 6,
  /** …and only this far from her. was 7 */
  respawnClearance: 7,

  // ---- bumps and falls (never harsh)
  /** A bump pushes her back this fast, across and up. was 5.5 and 6 */
  bumpSpeedX: 6.5,
  bumpSpeedY: 7,
  /** Blinking time after a bump, when nothing can bump her again. was 1.0 */
  bumpTime: 0.8,
  /** Falling this far below the level bubbles her home… was 3 */
  fallDepth: 3,
  /** …taking this long to float her back. was 0.9 */
  bubbleTime: 0.6,

  // ---- copy abilities (see abilities.ts)
  /** With an ability, holding X this long starts an inhale (a tap uses the ability). */
  holdToInhale: 0.3,
  /** Bubble: speed, life, how fast it rises, and the gap between bubbles. */
  bubbleSpeed: 6.5,
  bubbleLife: 1.2,
  bubbleRise: 0.7,
  bubbleCooldown: 0.25,
  /** Spark: how long a zap lasts, how far it reaches, and the gap between zaps. */
  sparkTime: 0.35,
  sparkRadius: 1.8,
  sparkCooldown: 0.4,
  /** Leaf: how long a spin lasts, its speed, its lift at the start, gravity while spinning (share), gap. */
  leafTime: 0.5,
  leafSpeed: 9.5,
  leafLift: 3,
  leafGravity: 0.2,
  leafCooldown: 0.2,
  /** Boing: the big bounce (share of a jump), the stomp's speed, the shake's reach, the bounce after it (share of a jump). */
  boingJump: 1.35,
  stompSpeed: 22,
  shockRadius: 2.6,
  stompBounce: 0.75,
  /** Boinkers hop this often, this high. */
  hopEvery: 1.1,
  hopSpeed: 7.5,
  /** A dropped ability's star waits this long to be inhaled again, bouncing this much. */
  droppedLife: 8,
  droppedBounce: 0.55,

  // ---- the game around the level
  /** Pause on reaching the goal before the clear card. was 0.9 */
  clearPause: 0.6,
  /**
   * The least time "Hooray!" stays up, from the moment it appears: every press
   * until then is thrown away, so only a deliberate press after it goes on. A
   * child still mashing Jump as she lands on the goal keeps mashing for a
   * second or so: at 0.5 a thumb tapping every 0.2 s went straight through it
   * and the card was gone 0.6 s after it came (re-QA on #795, 3 December).
   * was 0.8, then 0.5
   */
  cardLockout: 1.5,
  /**
   * The same for the finale's card, longer: it is the whole game's payoff, and
   * a jump still being mashed as she reaches the last goal must not close it
   * before she has seen it (QA, 2 December).
   */
  finaleLockout: 2,
  /** Camera lag: seconds to close most of the gap, across, and up or down on the ground and in the air. was 0.18, 0.22, 0.4 */
  cameraLagX: 0.12,
  cameraLagGround: 0.15,
  cameraLagAir: 0.28,

  // ---- ragdoll ears (`earChain.ts`). Jim, 2 December: "if we can, do it - ragdoll ears".
  // Lengths are body widths; each ear is three segments, root to tip.
  /** Pull of gravity on the ears, body widths per s². Under the game's (about 50) so they float up in a jump. */
  earGravity: 30,
  /** How hard the root springs back to where it rests, per s². Higher is stiffer and quicker. */
  earStiffness: 1100,
  /** …and the tip, back to straight. Lower is floppier at the end. */
  earTipStiffness: 800,
  /** How fast a wobble dies, per second. */
  earDrag: 4,
  /** Radians the root can swing from rest, and each joint after it can bend. */
  earRootLimit: 1.1,
  earBendLimit: 0.9,
  /** The inhale's wind, sucking the ears towards her mouth, body widths per s². */
  earInhaleWind: 60,
  /** Each power leans on the ears: times their stiffness, and Boing's times their drag. */
  earBubbleStiffness: 0.85,
  earSparkStiffness: 3.5,
  earLeafStiffness: 1.4,
  earBoingStiffness: 0.7,
  earBoingDrag: 1,

  // ---- personality (`personas.ts`). Jim, 2 December: "boing should be excitable, spark angry etc,
  // their pose and face should represent this". Angles radians (a nod leans her top towards you, a
  // tilt rocks her side to side), heights body widths, times seconds, and a "gap" is the average wait
  // between two idle beats of that kind (each wait is that, give or take 40 %). How far each look
  // leans at rest (its nod and tilt) is the Artist's, beside her model (`keebKerbPersonas.json`).
  /** Base, cheerful and curious: a head tilt this far that changes every gap, a bob, a skip in her step. */
  curiousTilt: 0.1,
  curiousGap: 2.6,
  cheerfulBob: 0.02,
  cheerfulSkip: 0.06,
  /** …and a happy hop this high for a treat (a berry, a checkpoint, a new power). */
  treatHop: 0.25,
  /** Bubble, dreamy and giggly: leans back, drifts side to side, floats higher as she goes, and giggles. */
  bubbleDrift: 0.07,
  bubbleGlide: 0.06,
  giggleGap: 4.5,
  giggleTime: 0.7,
  giggleShake: 0.06,
  /** Spark, cross (never scary): leans in, huffs (swells this much), stomps (squashes this much a step). */
  huffGap: 2.8,
  huffTime: 0.5,
  huffSwell: 0.08,
  stompDepth: 0.09,
  /** After a bump she stays cross this long, stamping on the spot. */
  crossTime: 1.4,
  /** Leaf, calm and shy: head down and to one side, a slow sway, and every gap she hides her face a while. */
  shySway: 0.05,
  peekGap: 3.6,
  peekTime: 1.3,
  peekNod: 0.22,
  /** After a bump she hides like that this long. */
  hideTime: 1.4,
  /** Boing, excitable: can't keep still (a wiggle, a hop every gap), over-bounces on landing, and squeals. */
  boingWiggle: 0.06,
  boingHop: 0.3,
  boingHopGap: 1.1,
  boingHopTime: 0.35,
  boingRebound: 0.45,
  boingReboundTime: 0.9,
  squealHop: 0.9,
  squealTime: 0.55,
} as const;
