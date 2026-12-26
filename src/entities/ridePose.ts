import { CAMERA_PITCH_DEGREES } from '../core/constants';
import { DEG, lerp } from '../core/mathUtils';
import { KID_REST_GAZE_PITCH } from '../art/models/kid';

/**
 * **How a rider is posed — the one definition, for everything that carries one.**
 *
 * Lifted out of `Player.ts` on 7 August 2026, and the reason is the cat bus.
 *
 * `BusJourney` seats twelve children on the ride to the park, and it had grown
 * its own way of doing it: `seat.add(kid.root)` and nothing else, so twelve
 * children rode the whole way **standing bolt upright** with the seat cushions
 * passing through their shins. That is this repo's most expensive bug shape
 * (CLAUDE.md, *"Two definitions of one thing, kept in step by hand"*) — except
 * that here the second definition was not even a copy of the first, it was the
 * absence of one, which is worse, because there was nothing to notice had
 * drifted.
 *
 * The obvious fix — import `applyRidePose` from `Player.ts` — **cannot be
 * done**, and the reason is worth recording so nobody tries it again.
 * `Player.ts` imports `world/terrain`, which imports `PARK_BOUNDARY`. The whole
 * design of the ride is that it draws *before the park has been solved*
 * (`HANDOFF-cat-bus-stage-b.md`), so pulling the park's boundary into its module
 * graph would undo the loading screen it exists to be.
 *
 * Hence a leaf module. It reaches only `core/constants`, `core/mathUtils` and
 * `art/models/kid` — the same shelf `BusJourney` already lives on — and
 * `Player.ts` re-exports every name from here, so nothing that imported these
 * from `Player.ts` (`scripts/check-climb-wave.mts`, most of all) had to change.
 *
 * The seated and reclined postures live together here for the reason the
 * original extraction gives below: a ride names its posture, and this decides
 * what that means.
 */

/**
 * How a rider holds herself: sitting up in a seat, lying back on a slide, or
 * **on her own two feet, walking**, while something else decides where she goes.
 *
 * `'walking'` is not a ride in the ordinary sense — nothing is carrying her. It
 * is for a scripted sequence that moves her through the world under its own
 * choreography (the cat-bus arrival walks her off the bus and into the park)
 * while she keeps the ordinary walk cycle she would have if she were driving
 * herself. It borrows the *riding* machinery only for what riding already means
 * here: input, collision and gravity stop applying, so a script can put her
 * exactly where it wants her without fighting the movement code.
 *
 * `'sleeping'` is **flat on her back in a bed**, which is not the same shape as
 * `'reclined'` and cannot be a tuning of it — see
 * {@link applySleepingRidePose}.
 *
 * `'dining'` is **sitting at a table, eating**, and nothing is carrying her at
 * all: it is here rather than in the great hall's own file for the reason this
 * file exists — see {@link applyDiningPose}.
 *
 * `'listening'` is **sitting on a cushion at story time, hands in her lap,
 * looking up at whoever is reading** — the library's rug (#718), worn by the
 * player on a cushion and by the library's children alike. The dining pose's
 * skeleton with the eating taken out; see {@link applyListeningPose}.
 *
 * `'hanging'` is **under a parachute**: both hands out on its straps, legs
 * dangling and kicking a little, looking down at the park she is floating
 * over — see {@link applyHangingPose}.
 *
 * `'falling'` is **falling through the air before the parachute opens**: arms
 * and legs out like a star; whoever drops her lays her on her front
 * (`ParachuteJump`). See {@link applyFallingPose}.
 *
 * `'watching'` is **sat on the hotel suite's sofa with the telly's remote held
 * up in her left hand** (Jim, 20 Dec 2026: a 3D remote *"held in the actual
 * player's hand"*): the listening pose, her left arm raised out in front of
 * her; see {@link applyWatchingPose}.
 *
 * `'braced'` and `'thrilled'` are **the big rides** (#1073): sat back holding
 * on to the bar, and both arms thrown up over a drop or upside down.
 *
 * The five {@link FireworksPosture}s are **watching the fireworks** (issue
 * #1043), on a picnic bench or on her feet: see {@link applyFireworksPose}.
 */
export type RidePosture =
  | 'seated'
  | 'reclined'
  | 'walking'
  | 'sleeping'
  | 'dining'
  | 'listening'
  | 'watching'
  | 'hanging'
  | 'falling'
  | 'braced'
  | 'thrilled'
  | FireworksPosture;

/** What a child watching fireworks does: look up, point one out, clap, gasp, or throw both arms up. */
export type FireworksPosture = 'gazing' | 'pointing' | 'clapping' | 'gasping' | 'cheering';

/**
 * How far back a reclining rider lies, in radians about her own left-right axis.
 *
 * Negative is backwards — **measured on the built rig rather than reasoned
 * about**, because this codebase reads both ways (the flower pick and the run
 * lean both treat negative `rotation.x` as *forward*). Building a kid and asking
 * where her head ends up settles it: at -1.35 the head sits 1.33 m behind the
 * feet and 0.30 m above them.
 *
 * Not the grown-up's flat `-PI/2`. That puts the head at floor level, which for
 * a child on a slide means riding the whole way looking at the sky with her face
 * in the trough. This leaves her propped just enough to see where she is going.
 *
 * **Exported, because it is the one description of how a body lies on the
 * chute.** Jim, 1 September 2026, having watched the pets follow her down:
 * *"they should ride behind them, lying down like the player"*. A companion is
 * not a `RidePoseTarget` — it has no arms to throw back and no waist to curl —
 * so it cannot wear {@link applyReclinedRidePose}; what it shares with her is
 * the **angle**, and that is what travels. `slide/petRiders.ts` puts it into
 * every companion's seat and `ParadeMember.updateOnSlide` turns the body by it,
 * so "lying down on the slide" means exactly one thing for everybody on the
 * slide. Retune this and the whole line retunes with her, which is the only way
 * a second description of a reclining body can never appear.
 */
export const RIDE_RECLINE = -1.35;

/**
 * How far back a **sleeping** rider lies: all the way, flat on her back.
 *
 * The quarter turn, deliberately, and not {@link RIDE_RECLINE}: a bed is not a
 * chute, and the propped-up slide angle is what stuck a napping child's elbows
 * and knees out through the bedclothes. The same quarter turn a pet is laid
 * down with in its own bed (`ParadeMember`'s `BED_POSE_X`) — one idea of
 * "lying down" across the two things that do it. See
 * {@link applySleepingRidePose}.
 */
const SLEEP_RECLINE = -Math.PI / 2;

/**
 * The waving arm, up a tree — see {@link Player.setClimbWave}.
 *
 * The same numbers the crowd waves with (`NpcCharacter.animate`), so one
 * gesture reads across the whole park. Exported because `check:climb-wave`
 * poses a real kid with them to measure how high the hand actually gets: that
 * is what decides whether the wave clears the leaves, and it is not something
 * this file can know on its own.
 */
export const CLIMB_WAVE_ARM_X = -2.45;
/**
 * The lateral swing, and the whole of what was wrong with the first attempt.
 *
 * The crowd waves with this **negative** (`NpcCharacter.animate`), which tucks
 * the hand *inward*, across the body. On the ground that is fine — you see the
 * whole child. Up a tree an inward hand lands squarely behind her own skull and
 * hair: QA measured the wave 0% visible on every climbable tree, blocked by her
 * own head, with zero foliage in the way.
 *
 * That was measured when only her head and waving arm were drawn up a tree.
 * **The whole child is drawn now** (Jim, 6 August: *"just include the whole
 * body"* — see `world/TreeClimbing.ts`), which gives the hand *more* to hide
 * behind rather than less, so the outward swing matters at least as much as it
 * did. `check:climb-wave` re-measures it on the real rig every build, so this
 * paragraph is history rather than a live claim about what is on screen.
 *
 * Swinging it **out** instead puts the hand clear of her silhouette. Swept
 * (`check:climb-wave --sweep`) rather than guessed: +1.25 is the peak across
 * every lift angle, and the ±{@link WAVE_WAGGLE} wag keeps it inside 0.83–1.67,
 * which stays visible throughout rather than flickering behind her head at one
 * end of the wag.
 *
 * The lift ({@link CLIMB_WAVE_ARM_X}) is unchanged and still the crowd's, so
 * the gesture remains recognisably the park's own wave — only its direction
 * changed.
 */
export const CLIMB_WAVE_ARM_Z = 1.25;
/** How far the hand wags either side of {@link CLIMB_WAVE_ARM_Z}. */
export const WAVE_WAGGLE = 0.42;

/**
 * How far she rocks side to side while waving, in radians.
 *
 * **This is the part of the wave you can actually see**, and it is a rotation
 * for a measured reason. QA's third pass found the 0.3 m hoist contributes
 * *nothing* on screen and in fact nets negative: the follow camera tracks
 * `player.position` (`Game.ts` -> `IsoCamera.update`, `focus.y` damped) and
 * climbs with her, eating most of it, while turning to camera swings her
 * off-axis head under an isometric projection — measured, she ends some waves
 * ~3 px *lower* against the scenery than she started.
 *
 * A camera that follows position can cancel a translation. It cannot cancel a
 * rotation. Rocking `body` swings her head *and* her waving arm together —
 * and her head is ~25x the screen area of her hand, so this moves far more
 * pixels than the arm ever can.
 *
 * Amplitude chosen by measuring screen-space excursion at play scale
 * (`check:climb-wave --motion`), not from world-space geometry, because
 * world-space motion is exactly what turned out not to reach the screen.
 */
export const CLIMB_WAVE_LEAN = 0.16;

/** Rock rate, rad/s. Half the hand's wag, so the body sways under a faster wave. */
export const CLIMB_WAVE_LEAN_RATE = 5.5;

/**
 * How far {@link applyRidePose} pitches the body forward — "holding on".
 *
 * Named rather than written inline because {@link CLIMB_WAVE_HEAD_PITCH} has to
 * subtract it: the head hangs off the body, so where her face ends up pointing
 * is this plus whatever the neck does. Two numbers that must agree, in one
 * expression each.
 */
const RIDE_POSE_BODY_PITCH = 0.3;

/**
 * The neck angle that points her face **at the camera** while she waves.
 *
 * Jim, 5 August: *"the character should look slightly upwards too — straight
 * towards the camera."* She was not. Measured on a really-built kid, mid-wave,
 * her gaze left the face at **2.14° below** the horizon while the camera sat
 * **38° above** her — she was waving at a point some 40° under the viewer's
 * feet, which is exactly the "waving past you rather than at you" he saw.
 *
 * Solved, not tuned. Gaze is exactly linear in the two joints above the eyes
 * (`KID_REST_GAZE_PITCH − body.rotation.x − head.rotation.x`, verified to 4
 * decimal places by `check:climb-wave`), so the angle that lands the gaze on
 * the camera falls straight out of rearranging that for `head.rotation.x`.
 *
 * **Derived from the camera, deliberately.** `CAMERA_PITCH_DEGREES` is the only
 * thing that decides where the viewer is; pitch the park's camera tomorrow and
 * her face follows it. A hard-coded angle here would be right for exactly one
 * value of that constant and silently wrong for every other.
 *
 * The camera being **orthographic** is what makes one constant enough: every
 * ray is parallel, so "the direction to the camera" is the same everywhere in
 * the park and does not depend on which tree she climbed or how far away she is.
 *
 * It works out at **−40.1°**, and the reason that used to be free has since
 * been retired. It was: `hidePlayerBody` left only her head and waving arm
 * drawn, so the shoulders a neck angle would be read against were inside the
 * leaves and nothing on screen could see it as a joint. **The whole child is
 * drawn up a tree now** (Jim, 6 August), so those shoulders are on screen and
 * the 40° *is* now a visible neck.
 *
 * Left at 40.1° deliberately, not by oversight: it is the angle that actually
 * points her face at the camera, which is the thing Jim asked for and which
 * `check:climb-wave` measures at 0.00° off. He asked for the body with *"no
 * other change needed"*, and he has seen it in the game. If it ever reads as
 * craning, the honest lever is to give some of the pitch back to the torso —
 * `RIDE_POSE_BODY_PITCH` leans her forward 0.3 rad, and every radian taken out
 * of that is a radian the neck no longer has to find — **not** to detune the
 * aim, which would put her back to waving past the player.
 */
export const CLIMB_WAVE_HEAD_PITCH =
  KID_REST_GAZE_PITCH - RIDE_POSE_BODY_PITCH - CAMERA_PITCH_DEGREES * DEG;

/** The limbs {@link applyRidePose} moves. `CharacterModel` satisfies this. */
export interface RidePoseTarget {
  /** Turned as a whole to lie her down; see {@link applyRidePose}'s recline. */
  readonly root: { rotation: { x: number } };
  /**
   * `position.y` and `scale` are the listening pose's: it pins the body to
   * rest so her hips stay on the cushion — see {@link applyListeningPose}.
   */
  readonly body: { rotation: { x: number; z: number }; position: { y: number }; scale: { set(x: number, y: number, z: number): unknown } };
  /** `z` is the sleeping pose's own lolled head — see {@link applySleepingRidePose}. */
  readonly head: { rotation: { x: number; z: number } };
  readonly leftArm: { rotation: { x: number; z: number } };
  readonly rightArm: { rotation: { x: number; z: number } };
  readonly leftLeg: { rotation: { x: number } };
  readonly rightLeg: { rotation: { x: number } };
}

/**
 * The pose worn on any ride — "holding on, delighted" — with the tree-climb
 * wave blended over it, or **lying on her back** if that is what the ride asked
 * for.
 *
 * Extracted from `Player.update`'s riding branch so that
 * `scripts/check-climb-wave.mts` can pose a kid **exactly** as the game does.
 * It used to be inline, and a check that re-implements a pose is a check that
 * can pass a pose the game never renders — which is the precise way the first
 * version of this wave shipped invisible.
 *
 * **Both postures live here, in one function, for that same reason.** The
 * reclined pose arrived on the ginormous slide branch as a second private
 * method on `Player`, which would have left `check:climb-wave` posing a kid
 * through this function and `check:slide-rider` posing one through a different
 * one — two definitions of "how a rider is posed", and the seated one already
 * has a note above it about exactly that failure. A ride names its posture and
 * this decides what that means.
 *
 * **Called from the end of {@link Player.animate}, not after it.** Extracting it
 * left the *call* in `update`, one line after `animate` returned, and that made
 * it the last writer of `body.rotation.x` for every ride in the park — so the
 * Rail Race's pose, which is applied at the end of `animate` and which owns that
 * property, was computed correctly and then overwritten before it was ever
 * drawn. The pose that runs last wins; this one must not be it. See the call
 * site for the full account.
 */
export function applyRidePose(
  model: RidePoseTarget,
  climbWave: number,
  elapsed: number,
  posture: RidePosture = 'seated',
): void {
  // A scripted walk wears **no** ride pose. `Player.animate` has just written a
  // complete walk cycle from the gait, and the whole point of the posture is to
  // keep it: overlaying "holding on, delighted" here would throw her arms back
  // over her head while she strolls off a bus. Returning early rather than
  // falling through to the seated branch is what stops that — a posture this
  // function does not recognise would otherwise be silently posed as seated,
  // which is exactly the class of bug the note above is about.
  if (posture === 'walking') return;
  // `body.rotation.z` is zeroed on **both** paths, so read the note below once:
  // it flushes the roll `Player.animate` writes from the gait.
  if (posture === 'reclined') {
    applyReclinedRidePose(model);
    return;
  }
  if (posture === 'sleeping') {
    applySleepingRidePose(model);
    return;
  }
  if (posture === 'dining') {
    applyDiningPose(model, elapsed);
    return;
  }
  if (posture === 'listening') {
    applyListeningPose(model, elapsed);
    return;
  }
  if (posture === 'hanging') {
    applyHangingPose(model, elapsed);
    return;
  }
  if (posture === 'falling') {
    applyFallingPose(model, elapsed);
    return;
  }
  if (posture === 'watching') {
    applyWatchingPose(model, elapsed);
    return;
  }
  if (posture === 'gazing' || posture === 'pointing' || posture === 'clapping' || posture === 'gasping' || posture === 'cheering') {
    applyFireworksPose(model, elapsed, posture);
    return;
  }
  if (posture === 'braced' || posture === 'thrilled') {
    applyThrillPose(model, elapsed, posture === 'thrilled');
    return;
  }
  // Upright again, in case the last ride laid her down. The recline turns
  // `root`, which nothing else in the seated pose touches, so without this she
  // would board the ferris wheel still flat on her back.
  model.root.rotation.x = 0;
  model.leftArm.rotation.x = -2.5;
  model.rightArm.rotation.x = -2.5;
  model.leftArm.rotation.z = 0.5;
  model.rightArm.rotation.z = -0.5;
  model.body.rotation.x = RIDE_POSE_BODY_PITCH;
  // Zeroed for *every* ride, not only a climb, and deliberately: this function
  // writes a complete pose rather than a patch, so nothing the walk cycle left
  // behind can leak into it. The walk cycle above this in `Player.animate` sets
  // `body.rotation.z` from the gait; a rider who boarded mid-stride would
  // otherwise keep a frozen sliver of that roll for as long as the ride lasted.
  // The climb's own rock is written back over this a few lines down.
  model.body.rotation.z = 0;
  model.leftLeg.rotation.x = -0.7;
  model.rightLeg.rotation.x = -0.55;
  // Same arm and the same waggle as the crowd's wave (`NpcCharacter.animate`),
  // so one gesture reads across the whole park.
  if (climbWave > 0) {
    const waggle = Math.sin(elapsed * 11) * WAVE_WAGGLE;
    model.rightArm.rotation.x = lerp(-2.5, CLIMB_WAVE_ARM_X, climbWave);
    model.rightArm.rotation.z = lerp(-0.5, CLIMB_WAVE_ARM_Z + waggle, climbWave);
    // The rock. See CLIMB_WAVE_LEAN — this, not the hoist, is the motion that
    // reaches the screen, because the follow camera cannot cancel a rotation.
    model.body.rotation.z = Math.sin(elapsed * CLIMB_WAVE_LEAN_RATE) * CLIMB_WAVE_LEAN * climbWave;
    // Chin up, at the camera. See CLIMB_WAVE_HEAD_PITCH — she was waving at the
    // ground in front of the viewer before this.
    //
    // Added to whatever `Player.animate` just wrote rather than assigned over
    // it, so her idle breathing still moves her head while she waves. That is
    // safe against accumulating frame on frame precisely because `animate`
    // *assigns* `head.rotation.x` afresh every single frame before this runs.
    model.head.rotation.x += CLIMB_WAVE_HEAD_PITCH * climbWave;
  }
}

/**
 * **On her back, feet first — the way a child actually goes down a slide.**
 *
 * Jim, having ridden the chase camera: *"the caracter just kind of stands up —
 * I think they should lie on their back instead"*. She had been bolt upright
 * the whole way down since the ride existed; first person hid it, and the chase
 * camera is what finally showed it.
 *
 * A **pose, not a deformation**. The kid is fourteen flat rigid parts and there
 * is no skinning anywhere in this pipeline — no `SkinnedMesh`, no `Bone`, and
 * all three Blender exporters pass `export_skins=False` — so lying her down is a
 * matter of turning groups that already exist, and needs no Blender work at all.
 *
 * The recline goes on `root` rather than on `body`, because there is **no knee
 * in the rig** and the hips hang off `body`: bending at the waist would fold her
 * in half and leave her legs standing up. Turning the whole model about its own
 * origin — which is at her feet — swings her back and down while her feet stay
 * put on the chute, which is exactly what lying on a slide looks like. It is the
 * same thing `GROWN_UP_RECLINE` does to the grown-up riding in front of her.
 *
 * The sign was **measured on the real rig**, not reasoned about, because the
 * codebase reads both ways: the flower pick and the run lean both take
 * *negative* `rotation.x` as forward, while the grown-up's recline is negative
 * too. Building a kid and asking where her head ended up settles it — at `-1.35`
 * her head sits 1.33 m behind her feet and 0.30 m off the floor.
 *
 * **No climb wave here.** You cannot wave from up a tree while lying in a chute;
 * the two states cannot co-occur, so blending one over the other would be
 * writing a case that no game state can reach and no check can exercise.
 */
function applyReclinedRidePose(model: RidePoseTarget): void {
  model.root.rotation.x = RIDE_RECLINE;
  // Arms up. She is on her back going down a slide; this is the whole point of
  // the shot. Less thrown back than the seated pose, which at -2.5 would put
  // them straight out behind her head once the torso is down.
  model.leftArm.rotation.x = -1.95;
  model.rightArm.rotation.x = -1.9;
  model.leftArm.rotation.z = 0.55;
  model.rightArm.rotation.z = -0.48;
  // **Propped up off the back of her head, so she lies ON the slide.** `body`
  // pivots at her feet (her hips hang off it — see above), so this is not a
  // curl but a share of the recline, and its sign is forwards: it sits her up
  // by 0.21 rad from `RIDE_RECLINE`. It was `-0.12`, commented as "chest lifted
  // off the trough", which in fact laid her *further* back — and her head is
  // the biggest thing on her. Measured on the rig, lift solved so her lowest
  // vertex clears the drawn trough by 2 cm (`Player.restingUnderside`):
  //
  //   body   lift   head gap  back gap  feet gap
  //   -0.12  0.72   0.02      0.39      0.60    her head in the floor, or
  //                                             lifted clear and floating
  //    0.14  0.26   0.02      0.06      0.17
  //    0.21  0.18   0.02      0.02      0.10    back and head both resting
  //    0.30  0.12   0.07      0.02      0.06    sitting up, head off the floor
  //
  // 0.21 is where the back of her head and her back rest on the floor
  // together, which is what lying in a slide looks like.
  model.body.rotation.x = 0.21;
  // Zeroed for the same reason the seated pose zeroes it — `Player.animate`
  // runs immediately before this and writes the gait's roll into it, so a rider
  // who boarded mid-stride would otherwise keep a frozen sliver of that lean for
  // the whole descent. This line came from merging #215, whose extraction of the
  // seated pose is what made the omission visible.
  model.body.rotation.z = 0;
  // Nearly straight, and not quite matching — ART_DIRECTION.md's "nothing is
  // plumb". A seated -0.7 here would stick her knees in the air.
  model.leftLeg.rotation.x = -0.16;
  model.rightLeg.rotation.x = -0.1;
  // Chin towards her chest, which from flat on her back means looking **down the
  // slide at her own feet** — the direction she is travelling. Without it she
  // rides the whole way staring at the sky.
  model.head.rotation.x = -0.45;
}

/**
 * **Asleep in a bed** — flat on her back, arms at her sides, under the covers.
 *
 * Jim, live play, 21 Aug 2026, on the hotel suite's nap: *"the player's
 * character doesn't close their eyes when in bed, and clips into the sheets"*
 * — the body poking out through a quilt that is supposed to be draped over
 * it.
 *
 * **Why this is its own posture and not a number tweak to
 * {@link applyReclinedRidePose}.** That pose is the *slide's*: it is
 * deliberately propped up at {@link RIDE_RECLINE} (−1.35, not flat) so she can
 * see where she is going, with her arms thrown back over her head and her
 * knees bent — a whole shape built around riding a chute. Measured on the real
 * rig in the suite's own bed, that shape put her forearms at y = 1.28 m and
 * her knees at y = 1.05 m against a quilt whose top face is at 0.97 m: elbows
 * and knees sticking straight up through the bedclothes, exactly what was
 * reported. Retuning the slide's recline to fix a bed would break the slide,
 * and re-using it for the bed is what caused this; so a bed says what a bed
 * means, the same way a pet's own bed has its own pose
 * (`ParadeMember`'s `BED_POSE_X`/`BED_POSE_Y`).
 *
 * **Flat, at −π/2**, which is the same quarter turn a pet is laid down with,
 * and what the grown-up's `GROWN_UP_RECLINE` already uses. The
 * turn is on `root` for the reason {@link applyReclinedRidePose} gives at
 * length: the rig has no knee and the hips hang off `body`, so bending
 * anywhere but the model's own origin folds her in half. Her origin is at her
 * feet, so this swings her whole length back along −Z from wherever her feet
 * were put — which is why `Hotel.nap` puts her feet at the *foot* of the bed
 * and lets this lay her out towards the pillow.
 *
 * Everything else here is "and lying still": the arms come down (the slide's
 * −1.95 is what stuck them through the quilt), the legs go straight, the waist
 * unbends, and the head stops looking at its own feet. The one flourish is a
 * small roll of the head onto one side — ART_DIRECTION.md's "nothing is
 * plumb", and it is what stops a sleeping child reading as a laid-out plank.
 */
function applySleepingRidePose(model: RidePoseTarget): void {
  model.root.rotation.x = SLEEP_RECLINE;
  // Arms down by her sides and tucked in a little, so they lie *along* her
  // under the quilt rather than out across it.
  model.leftArm.rotation.x = -0.06;
  model.rightArm.rotation.x = 0.04;
  model.leftArm.rotation.z = 0.14;
  model.rightArm.rotation.z = -0.11;
  // Flat out. The waist is unbent (the slide's own -0.12 chest lift would
  // raise her ribs into the bedclothes) and the roll is flushed for the same
  // reason every other posture here flushes it: `Player.animate` writes the
  // gait's lean into it a moment before this runs.
  model.body.rotation.x = 0;
  model.body.rotation.z = 0;
  // Legs straight and **toes pointed**, which is +x here: the rig's shoe
  // sticks out in front of the shin, and flat on her back "in front" is
  // straight up, so the slide's own small negative stood her feet up out of
  // the bedclothes (measured: shoe tops at 1.01 m against a 0.97 m quilt).
  // Not quite matching each other — "nothing is plumb".
  model.leftLeg.rotation.x = 0.1;
  model.rightLeg.rotation.x = 0.15;
  // Chin neutral: flat on her back that is a face pointing at the ceiling,
  // which is the whole of what "in bed" looks like from the park's camera.
  model.head.rotation.x = 0;
  // Lolled onto one side, asleep.
  model.head.rotation.z = 0.13;
}

/**
 * How far the eating arm swings, from resting by the plate to the mouth.
 *
 * **Both ends measured on the real rig**, not chosen: at −1.15 the hand sits at
 * y = 0.59 m, just over a {@link CASTLE_TABLE_TOP} of 0.675 m and beside her own
 * plate; at −2.50 it is at y = 0.98 m, level with her chin. The sign is the
 * measured one — a *negative* `rotation.x` on an arm pivot swings the hand
 * forward and up (at −1.5 the hand moves to z = +0.32), which is the opposite
 * of what `body.rotation.x` does with the same sign. Reasoning about it was
 * never going to settle it; this file's own reclined pose says as much.
 */
const DINING_ARM_DOWN = -1.15;
const DINING_ARM_TO_MOUTH = -2.5;

/**
 * **She does not lean over her dinner, and the reason is her toes.**
 *
 * The obvious pose leans a diner forward at the waist. It was written, built
 * and measured, and it does not work: the rig's legs hang off `body`, and her
 * whole model pivots about an origin **at her feet**, so tipping `body` forward
 * by 0.12 rad swings the front of her shoe — 0.283 m ahead of that origin —
 * down through the floor by `0.283 × sin(0.12)` = **34 mm**. Measured on the
 * built banquet: the lowest drawn point of a leaning diner was 37.6 mm below
 * the floor of the storey, against 7 mm (the shoe's own sole) sitting upright.
 *
 * There is no lean that avoids this, only smaller amounts of it, because the
 * pivot is under her heels rather than at her hips. She therefore sits upright,
 * and the "looking at my dinner" read is bought entirely with
 * `head.rotation.x`, which turns the head about a joint at y = 1.36 m and
 * touches her feet not at all.
 *
 * Kept as a named constant at zero rather than deleted, because the next person
 * to look at this pose will reach for a lean, and a zero with this note on it is
 * the cheapest way to answer them.
 */
const DINING_LEAN = 0;

/**
 * **Sitting at a table, eating** — issue #413's banquet in the castle's great
 * hall.
 *
 * ## Why this is a posture here and not a pose in the hall's own file
 *
 * Because of the cat bus. This file's header is the account: twelve children
 * rode the whole way to the park standing bolt upright with the seat cushions
 * through their shins, because `BusJourney` had grown its own idea of "seated"
 * rather than naming a posture and letting one place decide what it meant. Two
 * dozen children at a banquet is the same shape of thing at twice the count,
 * and putting the pose in `greatHallBanquet.ts` would make it the second
 * private definition of how a child sits down in this game. It is also what
 * lets `check:castle` measure the pose **the game actually renders** rather
 * than one written a second time inside the check.
 *
 * ## Why it is not `'seated'`
 *
 * `'seated'` is *holding on, delighted* — a fairground pose, arms thrown back
 * at −2.5 — and, decisively, it puts the legs at −0.7 and −0.55. **The rig has
 * no knee**, so a leg rotated about the hip does not bend, it swings the whole
 * leg: at −0.7 the foot lifts to y = −0.046 from a hip pivot at 0.36 m, and
 * more to the point it swings 0.176 m out in front of her. On a ride that is
 * invisible, because a gondola encloses her. At a bench it is a child sitting
 * with her legs stuck out in the air.
 *
 * So this posture's whole load-bearing line is `rotation.x = 0` on both legs.
 * The Artist cut the bench to 0.360 m because that is `KID_HIP_HEIGHT` exactly
 * and therefore the one seat height at which a **vertical** leg lands a foot on
 * the floor; a pose that rotates the leg throws that away. `check:castle`
 * measures every diner's feet against the floor for exactly this reason.
 *
 * ## The eating
 *
 * One arm rests by the plate; the other lifts to her mouth and comes back down,
 * with a small chew on the head at the top of the lift. `elapsed` is expected
 * to carry the diner's **own phase** already added in — the same trick
 * `CastleFire` uses to stop five storeys of flame pulsing in lockstep — so
 * twenty-four children at a table are not one child rendered twenty-four times.
 */
export function applyDiningPose(model: RidePoseTarget, elapsed: number): void {
  // Upright, in case the last thing that posed this rig laid it down.
  model.root.rotation.x = 0;

  // **The line the whole posture is for.** See this function's header: a
  // rotated leg on a knee-less rig is a foot in the air.
  model.leftLeg.rotation.x = 0;
  model.rightLeg.rotation.x = 0;

  model.body.rotation.x = DINING_LEAN;
  // Flushed for the reason every posture in this file flushes it: whatever
  // wrote a walk cycle a moment ago left the gait's roll in here.
  model.body.rotation.z = 0;

  // 0 at the plate, 1 at the mouth. Two frequencies with no common period, so
  // the mouthful is never quite the same length twice and a row of children
  // never falls into step.
  const bite = (Math.sin(elapsed * 1.7) * 0.62 + Math.sin(elapsed * 0.9) * 0.38 + 1) / 2;

  // The left hand stays by the plate, with the smallest counter-motion so she
  // is not a statue with one moving part.
  model.leftArm.rotation.x = DINING_ARM_DOWN + Math.sin(elapsed * 1.3) * 0.06;
  model.leftArm.rotation.z = 0.2;

  // The right one eats.
  model.rightArm.rotation.x = lerp(DINING_ARM_DOWN, DINING_ARM_TO_MOUTH, bite);
  // Tucked further across her chest the higher it goes, so the hand arrives at
  // her mouth rather than beside her ear.
  model.rightArm.rotation.z = lerp(-0.15, -0.45, bite);

  // Chin down towards the plate, with a chew on top of it while the hand is up.
  model.head.rotation.x = 0.16 + Math.sin(elapsed * 5.3) * 0.035 * bite;
  model.head.rotation.z = 0;
}

/**
 * How far forward a listener's arms reach, so her hands rest in her lap.
 *
 * **Measured on the real rig**, the way {@link DINING_ARM_DOWN} was: a
 * `CharacterModel` built at the origin, posed by {@link applyListeningPose}
 * through 25 phases of its sway, and both hands' lowest drawn (non-outline)
 * vertices read back. At −0.95 they sit at **y = 0.398–0.418 m**, just over a
 * `KID_HIP_HEIGHT` cushion top of 0.36 m, and **z = 0.239–0.265 m** forward of
 * the hip pivot (which is at y 0.360, z 0.000): in her lap, in front of her,
 * rather than hanging by her sides. The control — the same pose with the arms
 * left hanging at 0 — puts the hand at y 0.280, z 0.000, beside her hips and
 * below the cushion top, so the measurement can tell the two apart. Her lowest
 * drawn vertex is the shoe sole at 0.0035 m: legs vertical, feet on the floor.
 */
const LISTEN_ARM_X = -0.95;

/**
 * Her chin, tipped **up** at whoever is reading. Negative is chin up — the
 * opposite sign to the dining pose's `+0.16`, which is chin down at the plate.
 */
const LISTEN_CHIN = -0.08;

/**
 * **Sitting on a story cushion, listening** — the library's story time (#718).
 *
 * The dining pose's skeleton with the eating taken out, and here rather than in
 * the library's own files for the reason this whole file exists: a second
 * private definition of "a child sitting down" is how the cat bus shipped
 * twelve children standing through their seats. One posture serves the player
 * on her cushion and the library's three children on theirs.
 *
 * **The load-bearing line is the same one the dining pose has:** both legs at
 * `rotation.x = 0`. The rig has no knee, so a rotated leg is a foot in the air;
 * the cushion is cut to `KID_HIP_HEIGHT` precisely so that a *vertical* leg
 * lands a foot on the floor from it. The root sits at the floor, never on the
 * cushion top — the dining rule.
 *
 * She sits upright ({@link DINING_LEAN}, zero, for the reason given there —
 * any lean swings her toes through the floor), her hands meet in her lap (arms
 * forward by {@link LISTEN_ARM_X} and tucked inward by 0.3), and her chin tips
 * up at the reader by {@link LISTEN_CHIN}. Two small, unrelated sways — the
 * arms at 1.3 and 1.1 rad/s, the chin at 1.3 — so she is not a statue.
 *
 * `elapsed` is expected to carry the sitter's **own phase** already added in,
 * exactly as {@link applyDiningPose} expects, so a row of listeners on the rug
 * does not breathe in lockstep.
 */
export function applyListeningPose(model: RidePoseTarget, elapsed: number): void {
  // Upright, in case the last thing that posed this rig laid it down.
  model.root.rotation.x = 0;

  // **The line the whole posture is for** — see the header and
  // `applyDiningPose`'s: a rotated leg on a knee-less rig is a foot in the air.
  model.leftLeg.rotation.x = 0;
  model.rightLeg.rotation.x = 0;

  model.body.rotation.x = DINING_LEAN;
  // Flushed for the reason every posture in this file flushes it: whatever
  // wrote a walk cycle a moment ago left the gait's roll in here.
  model.body.rotation.z = 0;

  // **Her hips stay on the cushion.** Her legs hang from her body, so anything
  // that moves the body moves the hip pivot off the seat and the soles off the
  // floor — and `Player.animate` writes the idle breath (±0.014 m on
  // `body.position.y`) and the stride's squash (`body.scale`) every frame,
  // riding or not. Measured on the real player by check:library's SIT before
  // these two lines: her hip 14.0 mm off the cushion's top and her soles
  // 17.5 mm off the floor, against tolerances of 3 and 15. So the posture pins
  // the body to rest — what `NpcCharacter.animate` already does before folding
  // any posture — and her life is the sway below.
  model.body.position.y = 0;
  model.body.scale.set(1, 1, 1);

  // Hands in her lap: forward, and tucked in towards each other.
  model.leftArm.rotation.x = LISTEN_ARM_X + Math.sin(elapsed * 1.3) * 0.04;
  model.rightArm.rotation.x = LISTEN_ARM_X + Math.sin(elapsed * 1.1 + 1) * 0.04;
  model.leftArm.rotation.z = 0.3;
  model.rightArm.rotation.z = -0.3;

  // Chin up, at the reader.
  model.head.rotation.x = LISTEN_CHIN + Math.sin(elapsed * 1.3) * 0.03;
  model.head.rotation.z = 0;
}

/**
 * **Under a parachute** (Jim, 21 Dec 2026: jump out of the hot air balloon,
 * *"pets get them too"*): both hands out holding the straps that
 * run from the pack on her back up past her head, legs hanging straight down and kicking a little, alternately,
 * as a child dangling does, and her chin down at the park she is floating over.
 *
 * Her arms are short and her head is big: her hands reach the straps out
 * beside her cheeks (`parachutePackDimensions.ts`'s `PACK_RISER`), not over
 * her head. The body is pinned to rest for the reason {@link
 * applyListeningPose} pins it: nothing else here should breathe or squash her
 * while she hangs.
 */
export function applyHangingPose(model: RidePoseTarget, elapsed: number): void {
  model.root.rotation.x = 0;
  model.body.rotation.x = 0.04;
  model.body.rotation.z = Math.sin(elapsed * 1.1) * 0.03;
  model.body.position.y = 0;
  model.body.scale.set(1, 1, 1);
  model.leftArm.rotation.x = HANG_ARM_X;
  model.rightArm.rotation.x = HANG_ARM_X;
  model.leftArm.rotation.z = -HANG_ARM_OUT;
  model.rightArm.rotation.z = HANG_ARM_OUT;
  const kick = Math.sin(elapsed * HANG_KICK_RATE) * HANG_KICK;
  model.leftLeg.rotation.x = kick;
  model.rightLeg.rotation.x = -kick;
  model.head.rotation.x = HANG_CHIN;
  model.head.rotation.z = 0;
}

/**
 * **Falling, spread out like a star** (Jim, 26 Dec 2026: free fall *"with real
 * physics"* before the parachute opens): arms out and up, legs apart, all of
 * them shaking in the wind, her chin up to look where she is going.
 */
export function applyFallingPose(model: RidePoseTarget, elapsed: number): void {
  const shake = Math.sin(elapsed * 17) * 0.07;
  model.root.rotation.x = 0;
  model.body.rotation.x = -0.1;
  model.body.rotation.z = Math.sin(elapsed * 5) * 0.03;
  model.body.position.y = 0;
  model.body.scale.set(1, 1, 1);
  model.leftArm.rotation.x = 0.25;
  model.rightArm.rotation.x = 0.25;
  model.leftArm.rotation.z = -1.9 + shake;
  model.rightArm.rotation.z = 1.9 + shake;
  model.leftLeg.rotation.x = 0.3 + shake;
  model.rightLeg.rotation.x = 0.3 - shake;
  model.head.rotation.x = 0.3;
  model.head.rotation.z = 0;
}

/** Her arms out to the sides and up to the straps, radians about the shoulder… */
const HANG_ARM_OUT = 2.1;
/** …and back a little, where the straps run. */
const HANG_ARM_X = 0.35;
/** The dangling kick: how far each leg swings, radians, and how fast, radians a second. */
const HANG_KICK = 0.16;
const HANG_KICK_RATE = 2.4;
/** Chin down at the park below, radians (positive tips it up, as the flight pose's does). */
const HANG_CHIN = -0.18;

/**
 * Her left arm, held up and out in front of her with the telly's remote in
 * that hand: forward (negative `x` is forward, {@link LISTEN_ARM_X}'s sign) to
 * a little above level, and turned in (`z`) a little, so the hand is just to
 * her side of her middle. Tuned against the watching view itself (`SuiteTv`):
 * turned in further, the remote stood square in front of the middle of her
 * pets' row and hid a small one; turned out, on a phone held upright, it went
 * so far to the side the view had to widen to keep it.
 */
export const WATCH_REMOTE_ARM_X = -2.2;
export const WATCH_REMOTE_ARM_Z = 0.2;

/**
 * **Sat watching the hotel telly, the remote held up** — the listening pose,
 * with her left arm raised to hold it out in front of her where she, and the
 * view from her eyes, can see its buttons. Still, not swaying: the remote is
 * what she taps, and a target that drifts is harder for a small finger.
 */
export function applyWatchingPose(model: RidePoseTarget, elapsed: number): void {
  applyListeningPose(model, elapsed);
  model.leftArm.rotation.x = WATCH_REMOTE_ARM_X;
  model.leftArm.rotation.z = WATCH_REMOTE_ARM_Z;
}

/** Sat in a big ride's car (#1073): hands on the bar, or both arms up and out where they show past her head. */
function applyThrillPose(model: RidePoseTarget, elapsed: number, up: boolean): void {
  const shake = up ? Math.sin(elapsed * 14) * 0.16 : 0;
  model.root.rotation.x = 0;
  model.body.rotation.x = up ? -0.08 : 0.12;
  model.body.rotation.z = up ? Math.sin(elapsed * 7) * 0.05 : 0;
  model.head.rotation.x = up ? -0.16 : 0;
  model.head.rotation.z = 0;
  model.leftArm.rotation.x = up ? -2.75 : -1.25;
  model.rightArm.rotation.x = up ? -2.75 : -1.25;
  model.leftArm.rotation.z = up ? -0.95 + shake : 0.12;
  model.rightArm.rotation.z = up ? 0.95 + shake : -0.12;
  model.leftLeg.rotation.x = up ? -1.0 : -0.7;
  model.rightLeg.rotation.x = up ? -0.85 : -0.55;
}

/** Her chin, up at the sky, radians. */
const GAZE_CHIN = -0.3;

/**
 * **Watching the fireworks** (issue #1043) — the listening pose, whose legs
 * are straight down whether she is on a bench or on her feet, with her chin up
 * at the sky and her arms telling what she thinks of it. The bench children,
 * the standing ones and the player all wear it.
 */
export function applyFireworksPose(model: RidePoseTarget, elapsed: number, posture: FireworksPosture): void {
  applyListeningPose(model, elapsed);
  model.head.rotation.x = GAZE_CHIN + Math.sin(elapsed * 0.9) * 0.05;
  model.head.rotation.z = Math.sin(elapsed * 0.6) * 0.07;
  switch (posture) {
    case 'gazing':
      return;
    case 'pointing':
      // One arm up at the sky, jabbing at it a little; the other in her lap.
      // Out to the side, here and in the cheer: straight up, a short arm is lost inside her head.
      model.rightArm.rotation.x = -2.3 + Math.sin(elapsed * 5) * 0.08;
      model.rightArm.rotation.z = 0.95 + Math.sin(elapsed * 5) * 0.12;
      return;
    case 'clapping': {
      // Hands out in front, together and apart.
      const apart = 0.5 + 0.5 * Math.sin(elapsed * 13);
      model.leftArm.rotation.x = -1.5;
      model.rightArm.rotation.x = -1.5;
      model.leftArm.rotation.z = 0.62 - apart * 0.5;
      model.rightArm.rotation.z = -0.62 + apart * 0.5;
      return;
    }
    case 'gasping':
      // Both hands up by her cheeks, head back.
      model.leftArm.rotation.x = -2.05;
      model.rightArm.rotation.x = -2.05;
      model.leftArm.rotation.z = -0.35;
      model.rightArm.rotation.z = 0.35;
      model.head.rotation.x = GAZE_CHIN - 0.12;
      model.head.rotation.z = 0;
      return;
    case 'cheering': {
      // Both arms thrown up and waving, rocking side to side.
      const wave = Math.sin(elapsed * 9) * 0.28;
      model.leftArm.rotation.x = -2.75;
      model.rightArm.rotation.x = -2.75;
      model.leftArm.rotation.z = -0.95 + wave;
      model.rightArm.rotation.z = 0.95 + wave;
      model.body.rotation.z = Math.sin(elapsed * 4.5) * 0.06;
      return;
    }
  }
}
