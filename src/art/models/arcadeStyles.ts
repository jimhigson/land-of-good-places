/**
 * **The arcade's colours (#791) — one row per node in `arcade.glb` and
 * `arcadeRoom.glb`, and the only place those colours are named.**
 *
 * A leaf (palette imports only), so the Engineer's loader, the checks and the
 * Blender review renders (`art/blend/arcade_render.py`, which parses this
 * file) all read one table. The `.glb`s carry shape only — no material, no
 * vertex colour — exactly as the library and Reptile House kits do; the loader
 * bakes each asset's parts into one vertex-coloured toon mesh, one outline
 * shell and one glow mesh (`doorFrames.ts`'s `bakeFrame`,
 * `libraryRoomAssets.ts`'s `bakeModel`), so a node is a colour role, never a
 * draw call.
 *
 * Retune a colour here, never beside the loader. Keep each row on one line in
 * this shape (`'node': { colour: PALETTE.x, ... }`): the render script's regex
 * reads it.
 *
 * - `outline`: inverted-hull thickness in metres, silhouette parts only.
 * - `glow`: self-lit — a lamp, a screen, a sign. Casts and catches no shadow.
 * - `painted`: the node ships UVs (0..1 across its face, v from the top) for a
 *   canvas the game draws — a screen, a marquee title. Its colour is what
 *   shows until something is painted on it.
 * - `recolour`: a generic cabinet's body or trim — the loader may paint it
 *   per slot from {@link ARCADE_CABINET_LIVERIES} for variety.
 */
import { PALETTE } from '../../core/palette';
import { ART } from '../style/artPalette';

export interface ArcadeNodeStyle {
  readonly colour: number;
  readonly outline?: number;
  readonly glow?: true;
  readonly painted?: true;
  readonly recolour?: 'body' | 'trim';
}

/** The exterior, `arcade.glb`. */
export const ARCADE_EXTERIOR_STYLES: Readonly<Record<string, ArcadeNodeStyle>> = {
  'ext-body': { colour: PALETTE.trampolinePad, outline: 0.03 },
  'ext-trim': { colour: PALETTE.markerLemon, outline: 0.02 },
  'ext-side-art': { colour: PALETTE.markerPink, outline: 0.016 },
  'ext-deck': { colour: PALETTE.markerMint, outline: 0.03 },
  'ext-stick': { colour: ART.castleSteel, outline: 0.02 },
  'ext-stick-ball': { colour: ART.jumperRed, outline: 0.025 },
  'ext-button-a': { colour: PALETTE.markerPink, outline: 0.02 },
  'ext-button-b': { colour: PALETTE.markerSky, outline: 0.02 },
  'ext-button-c': { colour: PALETTE.markerLemon, outline: 0.02 },
  'ext-bezel': { colour: PALETTE.ink, outline: 0.02 },
  'ext-screen': { colour: PALETTE.skySunsetTop, glow: true, painted: true },
  'ext-pixels-star': { colour: PALETTE.markerLemon, glow: true },
  'ext-pixels-heart': { colour: PALETTE.fairyPink, glow: true },
  'ext-marquee': { colour: PALETTE.ink, outline: 0.02 },
  'ext-letters': { colour: PALETTE.markerPink, outline: 0.02, glow: true },
  'ext-bulbs-a': { colour: PALETTE.fairyWarm, glow: true },
  'ext-bulbs-b': { colour: PALETTE.fairyWarm, glow: true },
  'ext-neon': { colour: PALETTE.fairyMint, glow: true },
  'ext-door-frame': { colour: PALETTE.markerLemon, outline: 0.02 },
  'ext-door': { colour: PALETTE.markerSky, outline: 0.02 },
  'ext-door-windows': { colour: PALETTE.buildingWindowWarm, glow: true },
  'ext-coin-lamps': { colour: PALETTE.flowerRed, glow: true },
  'ext-windows': { colour: PALETTE.buildingWindowWarm, glow: true },
  'ext-topper': { colour: PALETTE.flowerYellow, outline: 0.03 },
  'ext-stripe-a': { colour: PALETTE.markerPink },
  'ext-stripe-b': { colour: PALETTE.markerLemon },
  'ext-stripe-c': { colour: PALETTE.markerMint },
  'ext-stripe-d': { colour: PALETTE.markerSky },
};

/** The room, `arcadeRoom.glb`'s `room-*` nodes. */
export const ARCADE_ROOM_STYLES: Readonly<Record<string, ArcadeNodeStyle>> = {
  'room-floor': { colour: PALETTE.skySunsetTop },
  'room-door-frame': { colour: PALETTE.markerLemon, outline: 0.02 },
  'room-confetti-a': { colour: PALETTE.markerPink },
  'room-confetti-b': { colour: PALETTE.markerLemon },
  'room-confetti-c': { colour: PALETTE.markerMint },
  'room-wall-n': { colour: ART.miniLilac },
  'room-wall-e': { colour: ART.miniLilac },
  'room-wall-s': { colour: ART.miniLilac },
  'room-wall-w': { colour: ART.miniLilac },
  'room-neon-pink': { colour: PALETTE.fairyPink, glow: true },
  'room-neon-blue': { colour: PALETTE.fairyBlue, glow: true },
  'room-lamps': { colour: ART.castleSteel, outline: 0.016 },
  'room-lamp-glow': { colour: PALETTE.fairyWarm, glow: true },
};

/** The cabinets, `arcadeRoom.glb`'s `cab-*` nodes: Keeb-Kerb's, then the three generic shapes. */
export const ARCADE_CABINET_STYLES: Readonly<Record<string, ArcadeNodeStyle>> = {
  'cab-keeb-body': { colour: PALETTE.markerSky, outline: 0.02 },
  'cab-keeb-trim': { colour: PALETTE.flowerYellow, outline: 0.014 },
  'cab-keeb-bezel': { colour: PALETTE.ink },
  'cab-keeb-screen': { colour: PALETTE.skySunsetTop, glow: true, painted: true },
  'cab-keeb-marquee': { colour: PALETTE.signBoard, glow: true, painted: true },
  'cab-keeb-panel': { colour: PALETTE.markerPink, outline: 0.014 },
  'cab-keeb-stick': { colour: ART.castleSteel },
  'cab-keeb-ball': { colour: ART.jumperRed, outline: 0.012 },
  'cab-keeb-buttons': { colour: PALETTE.markerLemon },
  'cab-keeb-art': { colour: PALETTE.flowerYellow, outline: 0.012 },
  'cab-keeb-bubbles': { colour: PALETTE.bubbleSkin, outline: 0.012 },
  'cab-keeb-topper': { colour: PALETTE.flowerYellow, outline: 0.02, glow: true },
  'cab-a-body': { colour: PALETTE.markerPink, outline: 0.02, recolour: 'body' },
  'cab-a-trim': { colour: PALETTE.markerLemon, outline: 0.014, recolour: 'trim' },
  'cab-a-bezel': { colour: PALETTE.ink },
  'cab-a-screen': { colour: PALETTE.skySunsetTop, glow: true, painted: true },
  'cab-a-marquee': { colour: PALETTE.signBoard, glow: true, painted: true },
  'cab-a-panel': { colour: PALETTE.markerLilac, outline: 0.014 },
  'cab-a-stick': { colour: ART.castleSteel },
  'cab-a-ball': { colour: ART.jumperRed, outline: 0.012 },
  'cab-a-buttons': { colour: PALETTE.markerSky },
  'cab-a-art': { colour: PALETTE.markerLemon, outline: 0.012 },
  'cab-b-body': { colour: PALETTE.markerMint, outline: 0.02, recolour: 'body' },
  'cab-b-trim': { colour: PALETTE.markerPink, outline: 0.014, recolour: 'trim' },
  'cab-b-bezel': { colour: PALETTE.ink },
  'cab-b-screen': { colour: PALETTE.skySunsetTop, glow: true, painted: true },
  'cab-b-marquee': { colour: PALETTE.signBoard, glow: true, painted: true },
  'cab-b-panel': { colour: PALETTE.markerSky, outline: 0.014 },
  'cab-b-stick': { colour: ART.castleSteel },
  'cab-b-ball': { colour: PALETTE.markerLemon, outline: 0.012 },
  'cab-b-buttons': { colour: PALETTE.markerPink },
  'cab-b-art': { colour: PALETTE.markerSky, outline: 0.012 },
  'cab-c-body': { colour: PALETTE.markerLemon, outline: 0.02, recolour: 'body' },
  'cab-c-trim': { colour: PALETTE.markerSky, outline: 0.014, recolour: 'trim' },
  'cab-c-bezel': { colour: PALETTE.ink },
  'cab-c-screen': { colour: PALETTE.skySunsetTop, glow: true, painted: true },
  'cab-c-marquee': { colour: PALETTE.signBoard, glow: true, painted: true },
  'cab-c-panel': { colour: PALETTE.markerPink, outline: 0.014 },
  'cab-c-stick': { colour: ART.castleSteel },
  'cab-c-ball': { colour: PALETTE.markerMint, outline: 0.012 },
  'cab-c-buttons': { colour: PALETTE.markerLilac },
  'cab-c-art': { colour: PALETTE.markerPink, outline: 0.012 },
};

/**
 * Optional per-slot liveries for the generic cabinets (body, trim), so seven
 * cabinets from three shapes never stand two alike side by side. Keyed by
 * `ARCADE_CABINET_SLOTS` id; a slot not listed keeps its shape's own colours.
 */
export const ARCADE_CABINET_LIVERIES: Readonly<Record<string, { readonly body: number; readonly trim: number }>> = {
  'north-4': { body: PALETTE.markerLilac, trim: PALETTE.markerMint },
  'west-2': { body: PALETTE.flowerRed, trim: PALETTE.markerLemon },
};
