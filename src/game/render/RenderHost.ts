import type { Object3D, PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import type { ShaderWarmup, WarmVariant } from '../../boot/shaderWarmup';
import type { Engine } from '../../core/Engine';
import type { IsoCamera } from '../../core/IsoCamera';
import type { RevealHold } from '../../core/viewWarmup';
import type { Player } from '../../entities';
import type { MiniGameHost } from '../../minigames';
import type { Sky, World } from '../../world';
import type { ItemCull } from '../../world/itemCull';
import type { GameViews } from '../views/GameViews';

/**
 * **What drawing a frame asks of the game**: the things it draws, and the
 * few questions only `Game` can answer about this frame. Handed over once,
 * so the drawing (`game/render/`) never reaches up into `Game`, and `Game`
 * does not carry the drawing's code.
 *
 * The plain members are made once and never change. The methods are asked
 * every frame, because what they answer does: a ride takes the view, a
 * selfie is begun, the culler arrives late.
 */
export interface RenderHost {
  readonly engine: Engine;
  readonly world: World;
  readonly sky: Sky;
  /** Her own follow camera. */
  readonly camera: IsoCamera;
  readonly miniGames: MiniGameHost;
  /**
   * **Each picture's own curtain game** (`game/stalls/booths.ts`): with two
   * players (`each`) a child's game is drawn in her own picture and the park
   * in the other's. `at(0)` is {@link miniGames}.
   */
  readonly booths: { readonly each: boolean; at(index: number): MiniGameHost | null };
  /** Every open library book, each over its own child's part of the screen (`game/tools/readers.ts`): one, over the whole of it, with one player. */
  readonly bookReader: { render(renderer: WebGLRenderer): void };
  readonly parkWarmup: ShaderWarmup;
  readonly revealHold: RevealHold;
  readonly player: Player;
  /** The screen's pictures of the park, and where each goes. */
  readonly views: GameViews;

  /** What the park is drawn through: a picture's camera, a selfie's, a ride's, or her own. */
  view(): PerspectiveCamera;
  /** A ride's camera with the view instead of her own, or null (`Game.cameraOverride`). */
  rideView(): PerspectiveCamera | null;
  /** The camera of a photo being taken or posed for, or null: a curtain game is drawn through it. */
  photoView(): PerspectiveCamera | null;
  /** A picture being taken this very draw (`Game.picture`): how tall it is, pixels. Null on the screen. */
  pictureTall(): number | null;
  /** How much of the screen a selfie's picture has, as shares of its width and height, or null for all of it. */
  between(): { readonly wide: number; readonly tall: number } | null;
  /**
   * With more than one picture on the screen: how much of picture `index`
   * its child's own selfie has, as {@link between} is for the whole screen.
   * Absent or null: all of it.
   */
  betweenOf?(index: number): { readonly wide: number; readonly tall: number } | null;
  /** Something covers the canvas from edge to edge: it keeps its last picture. */
  covered(): boolean;
  /** The item culler, once it has loaded. */
  itemCull(): ItemCull | null;
  /** What goes wherever she goes, whole: a warm-up compiles it whatever it is doing now. */
  travelling(): readonly Object3D[];
  /** Her dissolve for the suite's telly, to be warmed under the hotel's lights. */
  tvFade(): WarmVariant;
  /** Which space the child that picture `index` of the screen is of stands in (`world/spaces.ts`). Picture 0 is player one's. */
  spaceOf(index: number): string;
  /** Where that child is. The same vector every frame. */
  positionOf(index: number): Readonly<Vector3>;
}
