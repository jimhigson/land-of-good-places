import type { Vector3 } from 'three';
import type { KeeperHandle } from '../../art/models/keeper';
import type { InviteStage } from '../petInvite/invites';
import { PET_INVITE } from '../petInvite/invites';
import { saveFlags, type SaveFlags } from '../../state/flags';
import type { Screens } from '../../core/input/Screens';
import { FaceLight } from '../flume/faceLight';
import type { KeeperTalk } from './keeperTalk';

/**
 * **The Space Ferris Wheel's keeper talks to her before she chooses a car.**
 * Jim, 29 Dec 2026: *"Zoom in on the ride keeper talking, introducing it […]
 * Over several messages. Then they ask 'which car style would you like?'"*, and
 * *"the player should run up to the booth first so the camera can show them
 * both talking"*.
 *
 * The scene is `keeperTalk.ts`, in the same file fetched for a pet being asked
 * (`petInvite/scene.ts`), whose way of finding a picture of two people it uses.
 * This is the small part the boot carries.
 */

/** The last thing the keeper says, with the cars. */
export const QUESTION = 'Which car style would you like?';

/** What the keeper is doing in the talk, written by the scene and read by their face (`KeeperFaces.ts`). */
export interface Talker {
  readonly keeper: KeeperHandle;
  /** The words they have up. */
  saying: string | null;
  /** She is in front of them, and has their whole attention. */
  serving: boolean;
  /** A hand held out to her. */
  handing: boolean;
  /** Which way the picture is taken from, from straight ahead of them. */
  towardsCamera: number;
}

/** How much more light there is on the two of them ({@link FaceLight}). */
const FACES_LIT = 1.1;

export interface TalkStage extends InviteStage {
  readonly uiRoot: HTMLElement;
  readonly talker: Talker;
  /** Where she stands to talk: in front of the window, on the side away from the way in. */
  readonly spot: { readonly x: number; readonly z: number };
  /** The way in from there, to the target. */
  readonly wayIn: readonly { readonly x: number; readonly z: number }[];
  /** Takes her along `way`, and her hands may not fight it. */
  walkWay(way: readonly { readonly x: number; readonly y: number; readonly z: number }[], done: () => void): void;
  /** The car she chose is on its way, or the ride is about to have her. */
  boarding(): boolean;
  /** She runs there as a double-tap would take her: she may still change her mind. */
  runTo(x: number, y: number, z: number): void;
  /** How her run is going: `off` when a press or a tap has sent her somewhere else. */
  running(): 'on' | 'done' | 'off';
  /** A hop on the spot. */
  hop(): void;
  /** Something is still covering the park: the picture is not hers to see yet. */
  covered(): boolean;
  /** Whose controls press "Next" and the way out: her own, for a child after player one (`ActorScreen.buttons`). The page's where none is given. */
  readonly buttons?: Screens;
  /** Where it is kept that she has heard it: her own save's, for a child after player one. Player one's where none is given. */
  readonly flags?: SaveFlags;
}

/** Puts the cars up, and says when one is chosen or none is wanted. Returns the way to take them down again. */
export type AskCar = (answered: (chose: boolean) => void) => () => void;

export class BoothTalk {
  private readonly stage: TalkStage;
  private scene: KeeperTalk | null = null;
  private fetching = false;
  /** Counts talks, so that one put away while its file was coming never starts. */
  private asked = 0;
  /** The window looks away from the sun for much of the day. */
  private readonly faces = new FaceLight(FACES_LIT, 0.6, 0.6);

  /** `/ferris?talk=full` or `short`: that one, whatever she has heard. */
  only: 'full' | 'short' | null = null;

  constructor(stage: TalkStage) {
    this.stage = stage;
  }

  /** It has begun, the run up to the booth included. */
  get active(): boolean {
    return this.fetching || this.scene !== null;
  }
  /** The two of them are talking: her presses are for that. */
  get holds(): boolean {
    return this.scene?.holds ?? false;
  }
  /** She is on her way in to her car, by the keeper's leave: she need not stand where she chose it. */
  get walkingIn(): boolean {
    return this.scene?.walkingIn ?? false;
  }
  /** For the checks. */
  get playing(): KeeperTalk | null {
    return this.scene;
  }

  start(ask: AskCar): void {
    // Pressed again as the camera was going home: they talk again.
    if (this.scene?.phase === 'home') this.scene.dispose();
    else if (this.active) return;
    this.scene = null;
    const asked = ++this.asked;
    this.fetching = true;
    const straight = (): void => {
      this.fetching = false;
      if (asked === this.asked) ask(() => {});
    };
    PET_INVITE.load().then((kit) => {
      this.fetching = false;
      if (asked === this.asked && !this.stage.player.riding) this.scene = new kit.KeeperTalk(this.stage, ask, this.only ? this.only === 'short' : (this.stage.flags ?? saveFlags).ferrisTalkHeard);
      // No talk to be had (the file did not come): the cars, as before.
    }, straight);
  }

  /** One frame, after everything else has moved. */
  update(dt: number): void {
    this.faces.update(dt, this.stage.scene, this.holds);
    if (this.scene && !this.scene.update(dt)) this.scene = null;
  }

  /** The camera's part: the focus it wants, or `null`. */
  applyCamera(): Readonly<Vector3> | null {
    return this.scene?.applyCamera() ?? null;
  }

  dispose(): void {
    this.asked += 1;
    this.scene?.dispose();
    this.scene = null;
  }
}
