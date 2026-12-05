/**
 * The claw machine's colours (#825): one row per node of `clawMachine.glb`,
 * palette names only (ART_DIRECTION §5), in the shape of the arcade's
 * `arcadeStyles.ts`. The `.glb` carries shape only. `claw_machine_export.py`
 * asserts that every node has a row here and every row has a node, and
 * `claw_machine_render.py` paints the review renders from this file.
 */
import { PALETTE } from '../../core/palette';
import { ART } from '../style/artPalette';

export interface ClawNodeStyle {
  readonly colour: number;
  /** Inverted-hull ink outline thickness, metres. */
  readonly outline?: number;
  /** Self-lit: drawn at full colour whatever the light. */
  readonly glow?: true;
  /** Carries UVs for a canvas, as the arcade's painted nodes do (`planarUvCanvasTexture`). */
  readonly painted?: true;
  /** See-through, at this opacity: the glass panes and their shine. Draw them after the rest, without writing depth. */
  readonly opacity?: number;
}

export const CLAW_MACHINE_STYLES: Readonly<Record<string, ClawNodeStyle>> = {
  body: { colour: PALETTE.markerPink, outline: 0.02 },
  trim: { colour: PALETTE.markerLemon, outline: 0.014 },
  art: { colour: PALETTE.markerLemon, outline: 0.012 },
  panel: { colour: PALETTE.markerSky, outline: 0.016 },
  // The shaft and the button stand flush on the panel, so an ink hull's foot
  // lies a few millimetres under the panel's face (`check:coplanar`): no ink,
  // as the arcade cabinets' sticks and buttons have none (`arcadeStyles.ts`).
  joystick: { colour: ART.castleSteel },
  'joystick-base': { colour: ART.castleSteel },
  'joystick-ball': { colour: ART.jumperRed, outline: 0.012 },
  'drop-button': { colour: PALETTE.markerLemon },
  'coin-slot': { colour: PALETTE.flowerRed, glow: true },
  'chute-flap': { colour: PALETTE.markerSky, outline: 0.01 },
  hollow: { colour: PALETTE.ink },
  'pit-floor': { colour: PALETTE.markerLilac },
  chute: { colour: PALETTE.markerMint, outline: 0.01 },
  'glass-front': { colour: PALETTE.glassTint, opacity: 0.12 },
  'glass-back': { colour: PALETTE.glassTint, opacity: 0.12 },
  'glass-left': { colour: PALETTE.glassTint, opacity: 0.12 },
  'glass-right': { colour: PALETTE.glassTint, opacity: 0.12 },
  shine: { colour: PALETTE.waterFoam, glow: true, opacity: 0.35 },
  lamp: { colour: PALETTE.fairyWarm, glow: true },
  'rails-z': { colour: ART.castleSteel, outline: 0.008 },
  'rail-x': { colour: PALETTE.markerLemon, outline: 0.01 },
  carriage: { colour: PALETTE.markerMint, outline: 0.01 },
  'claw-cable': { colour: ART.castleSteel },
  claw: { colour: PALETTE.markerPink, outline: 0.01 },
  'claw-prong-0': { colour: ART.castleSteel, outline: 0.008 },
  'claw-prong-1': { colour: ART.castleSteel, outline: 0.008 },
  'claw-prong-2': { colour: ART.castleSteel, outline: 0.008 },
  marquee: { colour: PALETTE.skySunsetTop, outline: 0.018 },
  'marquee-panel': { colour: PALETTE.signBoard, glow: true, painted: true },
  'marquee-stars': { colour: PALETTE.flowerYellow, glow: true },
  'bulbs-a': { colour: PALETTE.fairyWarm, glow: true },
  'bulbs-b': { colour: PALETTE.fairyWarm, glow: true },
  topper: { colour: PALETTE.flowerYellow, outline: 0.014 },
  'prize-capsule-top': { colour: PALETTE.markerPink, outline: 0.006 },
  'prize-capsule-bottom': { colour: PALETTE.blossomWhite, outline: 0.006 },
  'prize-pile-top-0': { colour: PALETTE.markerSky, outline: 0.006 },
  'prize-pile-top-1': { colour: PALETTE.markerPink, outline: 0.006 },
  'prize-pile-top-2': { colour: PALETTE.markerMint, outline: 0.006 },
  'prize-pile-top-3': { colour: PALETTE.markerLemon, outline: 0.006 },
  'prize-pile-bottom': { colour: PALETTE.blossomWhite, outline: 0.006 },
};
