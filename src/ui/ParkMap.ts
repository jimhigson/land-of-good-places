import { Vector3, type Object3D, type WebGLRenderer } from 'three';
import { terrainHeight } from '../world/terrain';
import { PALETTE, hexToCss } from '../core/palette';
import { ART } from '../art/style/artPalette';
import { minTextPx, uiUnitPx } from '../core/uiScale';
import { gameStore } from '../state';
import { ANCHORS_BY_ID } from '../world/anchors';
import { PARK_BOUNDARY } from '../world/boundary';
import { PARK_LAYOUT } from '../world/parkLayout';
import { PLAZA, type RouteDefinition } from '../world/paths';
import { ROUTES, routeCurve } from '../world/pathGraph';
import { STALLS } from '../minigames';
import { ENTRANCE_GATE_HALF_WIDTH } from '../world/entrance/layout';
import { CAT_BUS_LENGTH, CAT_BUS_ROUTE_NUMBER } from '../world/entrance/catBus';
import type { ControlOwner } from '../core/input/Controls';
import type { PlayerControls } from '../core/input/PlayerControls';
import { capture, wheelNotches } from '../core/input/PointerControls';
import { completesTap, tapCandidate, tapDriftedTooFar, type TapCandidate } from '../core/input/tapGesture';
import { MAP_PALETTE, drawGroundShadow, drawIcon, drawPicture, drawShadowUnder, mapIconLinePx, mapLabelFont, paintMapName } from './parkMapArt';
import { MapChildren, childFacePicture, type FacePicture, type MapBox, type MapChild } from './parkMapChildren';
import { focusRing } from './focusRing';
import { iconLabel } from './Hud';
import { pictureSilhouette, recordSilhouette, type Silhouette } from './canvasSilhouette';
import { OutlinedPicture } from './inkOutline';
import { BatchedSources, ModelIconCache, type ModelIcon } from './modelIcon';
import { DRAWN_ON_THE_MAP, drawnMapPicture } from './drawnMapPicture';
import { mapPictureOf } from './parkMapModels';
import { parkMapFeatures, type MapFeature } from './parkMapContent';
import {
  clampMapView,
  MAP_MIN_ZOOM,
  defaultMapView,
  fitUnderButtons,
  type MapFit,
  frameHalfExtent,
  outdoorParkMapProjection,
  pannedBy,
  zoomedAboutPoint,
  type MapProjection,
  type MapView,
} from './parkMapProjection';
import type { World } from '../world/World';
import type { Player } from '../entities/Player';
import type { LeavableBuilding, WayOut } from '../world/wayOut';
import { iconEl, iconSvg } from '../core/icons';
import type { MapMarker, MapTab, ParkMapList } from './ParkMapList';
import type { HintDevice } from './useKey';

/**
 * The park map — GAME_DESIGN.md #24, and the tap-to-travel half of it, #30d.
 *
 * **Half the screen, beside the game** (Jim, 16 December 2026: *"Map should
 * split the screen 50/50 about its longest axis, with the map taking half and
 * the game in the other half, no borders, edge-to-edge, with an 'x' button to
 * close the map."*). Opened by a HUD pill, the `M` key or Select on a pad, it takes
 * the right half of a landscape screen or the bottom half of a portrait one,
 * and the park keeps running in the other half — her camera and the whole HUD
 * drawn for that half, not squashed into it. The split is CSS alone
 * (`.parkmap` in `style.css`): `#app`, which holds the game's canvas and its
 * HUD, shrinks to its half while the map is open, and `Engine` already resizes
 * the renderer and every camera to `#app`. So a rotation re-splits by itself,
 * and the slide in and out (*"the map coming out should animate, not just
 * appear"*) is two CSS transitions on that one flag: the map's own, and
 * `#app`'s, which `Game` redraws the park through at every size it passes.
 *
 * It draws the park **from the same data everything else in the game is built from** —
 * `world/anchors.ts`'s plots, `world/paths.ts`'s route control points, the
 * solved train loop, the fairground stalls — rather than a hand-drawn picture.
 * Move an anchor, re-route the train, and the map simply draws it in its new
 * place next time it opens: there is nothing here for a builder to remember to
 * update.
 *
 * **One view, wherever she is** (#789). The whole park from above — paths, the
 * fountain plaza, every ride plot, the train loop and its stations, the stalls,
 * and a marker for her showing position and facing. Out in the park the marker
 * is her own feet; **inside a building it is that building's door**, where she
 * will be standing the moment she picks somewhere to go. Jim, 2 December 2026:
 * *"the map should work when inside a building, meaning when selecting from the
 * map the player is instantly outside the building they were in (at the door)
 * and walks to the chosen destination."* There used to be a second, indoor
 * view — the castle's floor plan, a floor at a time — and nothing in any other
 * building; a pick on the park from a hotel room walked nowhere.
 *
 * Tapping a reachable spot sends the character there, the map staying open
 * beside her (Jim, 16 December 2026), through
 * `TapNavigator.navigateTo` — the same walk everything else in the game uses,
 * not a second movement system. From inside a building she is first taken out
 * through its own front door (`ParkMapDeps.leaveBuilding`: the door's own
 * change of space, behind its iris), and the walk starts from the doormat once
 * that iris has opened on her. A
 * tap off the edge of the park politely refuses with a little wobble — decided
 * before she is taken out, so a refused pick never moves her. **Nothing inside
 * the park is refused** (Jim, 26 December 2026: *"There should be almost nowhere
 * that's not walkable"*): on a wall, a tree or the railway she walks to the
 * nearest place beside it she can get to; on a ride's picture, to its way in.
 *
 * **A tap that lands on an attraction uses it** (GitHub issue #309): a ride, a
 * stall, the hotel lobby, a garden cart. `Game.attractionNear` is tried first:
 * if the tap lands on a registered `InteractZone`, she walks to its stand point
 * and uses it on arrival — the ordinary walk-up-and-press-E flow, not a second
 * one.
 *
 * **One half has the controls, and it is outlined** (Jim, 25 December 2026: *"the
 * map button switching first to the map, then game with map showing, then game
 * only"*, and *"The focused one outlined while the map is open"*). See
 * {@link ParkMap.press} and {@link ParkMap.control}. A mouse and fingers act on
 * whatever is under them, and pressing a half gives it the controls. Drawn only
 * while the map was opened with a controller's button (Jim, 27 December 2026:
 * *"otherwise, it should have no border"*): see {@link ParkMap.openMap}.
 *
 * **Two tabs, Map and List** (Jim, 30 December 2026). The same attractions, A to
 * Z, their pictures and names gliding between their places here and their rows
 * there: `ParkMapList.ts`, fetched the first time the map opens. The map opens
 * on Map every time; indoors the list is the same park's, since the map is.
 *
 * **It pauses nothing.** The park plays on beside it — she can walk, hop and
 * tap in her half while her marker moves on the map (redrawn only when it has
 * moved; see {@link update}). What it does instead is get out of the way: it
 * will not open while something else has stopped the park (a shop, the
 * Cute-o-dex…) or has her (a ride, a mini-game, a book), and it shuts itself
 * the frame either starts — the same rule that takes the ☰ menu away (#404).
 */

const PLAYER_MARKER_COLOUR = PALETTE.markerPink;

/**
 * Names for the two booths whose own copy lives inside a three.js module
 * (`world/FacePaintStall.ts`, `world/KeychainShop.ts`) as an interact-zone
 * label rather than in a data table the map can read. Map captions, in the
 * same spirit as the map's other captions — short enough to sit under a small
 * picture on a phone. Everything else on the map gets its name from the owner
 * that already holds it, joined on id in {@link featureCopy}.
 */
const MAP_ONLY_TITLES: Readonly<Record<string, string>> = {
  facePaint: 'Face Painting',
  keychain: 'Keyrings',
  chips: 'Chips',
};

/**
 * How many of the park's real trees to draw.
 *
 * The park plants hundreds; drawing all of them would bury the attractions in
 * foliage and lose the reference's "generous empty lawn between attractions"
 * composition entirely. So the biggest ones are drawn — a real subset of real
 * trees, chosen by the radius the park itself gave them, never a scatter of
 * invented ones. Which trees appear is therefore still a fact about the park.
 */
const MAP_TREE_COUNT = 26;

/**
 * Closest two drawn trees may be, in metres of park.
 *
 * Chosen so 26 trees can still be found on every seed while spreading them
 * right across an ~80 m park rather than clumping wherever the foliage scatter
 * rolled its biggest canopies.
 */
const MAP_TREE_SPACING_M = 11;

/**
 * How big each kind of thing is drawn, in `uiUnitPx()` units.
 *
 * A hierarchy rather than one size: the castle and the hotel are the landmarks
 * a child orients by and are drawn biggest, rides next, small furniture
 * smallest. In `uiUnitPx` so the whole map grows with GAME_DESIGN.md's
 * UI-SCALE rule — the icons get bigger on a phone exactly as the text does,
 * rather than staying a fixed pixel size that only suits a desktop.
 *
 * Note these are *drawing* sizes and deliberately not the attraction's true
 * footprint: the reference's idiom is a chunky recognisable object, and a
 * to-scale plan view of a ticket booth is a dot nobody can read. The
 * **position** stays exact — which is the half that has to be true for the map
 * to be navigable, and the half `check:park-map` pins.
 */
const FEATURE_ICON_SIZE: Readonly<Record<MapFeature['kind'], number>> = {
  castle: 4.4,
  anchor: 3.4,
  stall: 2.9,
  ride: 3.4,
  fountain: 2.4,
  station: 2.2,
  // The gate and the bus are the way in, so they are drawn at ride size rather
  // than furniture size — a child looking for "where I came in" should find it
  // as easily as she finds a ride.
  gate: 3.2,
  catBus: 3.2,
};

/**
 * The most park, in metres, any one picture may cover.
 *
 * **Why a second limit exists.** `FEATURE_ICON_SIZE` is in `uiUnitPx()`, which
 * tracks the *screen* so icons stay tappable and legible under GAME_DESIGN.md's
 * UI-SCALE rule. The map's `scale` tracks the *canvas*. Those two are
 * independent, and on a small canvas they diverge badly: measured in review of
 * PR #353, one stall icon covered 18 m of park on a desktop and **47 m** in
 * phone landscape. At 47 m everything overlapped everything, `drawLabel`
 * discarded the losers, and a phone drew 4 of 14 names — a picture with no
 * name, against Jim's explicit "(still labelled)".
 *
 * So an icon is the smaller of "what the screen wants" and "what the park can
 * spare". These figures are the real thing's own rough extent: the castle is a
 * genuinely large building, a station hut is small.
 */
const FEATURE_ICON_MAX_METRES: Readonly<Record<MapFeature['kind'], number>> = {
  castle: 27,
  anchor: 20,
  stall: 15,
  // The Sky Cruiser's station: deck, stairs and landing, about 11 m end to end.
  ride: 15,
  fountain: 13,
  station: 11,
  // These two are the only entries taken from the thing itself rather than
  // estimated, because both are already measured constants: the arch is
  // `ENTRANCE_GATE_HALF_WIDTH` either side of centre, and the bus is
  // `CAT_BUS_LENGTH` long. A picture no wider than the real thing cannot
  // over-claim ground, which is what this cap is for.
  gate: ENTRANCE_GATE_HALF_WIDTH * 2,
  catBus: CAT_BUS_LENGTH,
};

/** An icon's drawn size: legible on the screen, honest about the park. */
export function featureIconPx(kind: MapFeature['kind'], scale: number): number {
  return Math.min(FEATURE_ICON_SIZE[kind] * uiUnitPx(), FEATURE_ICON_MAX_METRES[kind] * scale);
}

/**
 * How near a building's drawing — its picture's paint, or the worn grass of
 * its plot — a tap still counts as on it, in CSS pixels. A finger's centre is
 * not a pixel-perfect pointer: a touch lands on a whole pixel (QA's WebKit
 * taps a hair inside the castle's plot arrived 0.1 m outside it), and the
 * anti-aliased rim a child sees as a picture's edge is about a pixel wide.
 */
const BUILDING_TAP_SLOP_PX = 2;
/** The same for a picture, whose ink line is part of what she sees: a tap on that is on it. */
const pictureTapSlop = (): number => Math.max(BUILDING_TAP_SLOP_PX, mapIconLinePx());

/**
 * Pixels along the longer side of each picture rendered from a real model
 * (`modelIcon.ts`). The biggest picture the map draws is the castle's, about
 * five `uiUnitPx` across, at up to two device pixels to the CSS pixel: this
 * covers that with room to spare, and is drawn down from there.
 */
const MAP_PICTURE_PX = 256;

/** Where a feature's picture goes on the canvas, and the picture. */
interface PicturePlacement {
  /** The feature's own spot. */
  readonly fx: number;
  readonly fy: number;
  /** Its drawing size, {@link featureIconPx}. */
  readonly size: number;
  /** Its picture made from its real model, or `null` for the drawn fallback. */
  readonly picture: ModelIcon | null;
  /** The rectangle the picture fills, centred on the spot. */
  readonly box: LabelBox;
}

/**
 * Which vector drawing a feature gets when it has no model to picture — the
 * trees, and a fallback. Stations and the fountain share one each.
 */
export function iconKey(feature: MapFeature): string {
  if (feature.kind === 'station') return 'station';
  if (feature.kind === 'fountain') return 'fountain';
  return feature.id;
}

export interface ParkMapDeps {
  readonly world: World;
  readonly player: Player;
  /**
   * The game's renderer, which draws each building's picture from its real
   * model the first time the map needs it (`modelIcon.ts`).
   */
  readonly renderer: WebGLRenderer;
  /** Walk the character to a world point — wraps `TapNavigator.navigateTo`. */
  walkTo(x: number, y: number, z: number): void;
  /** Walks her to the spot, or to the nearest place to it she can get to (`TapNavigator.navigateNear`). */
  walkNear(x: number, z: number): void;
  /** True while something else already owns the screen (a ride, a mini-game). */
  blocked(): boolean;
  /**
   * GitHub issue #309: the attraction (ride, stall, the hotel lobby, a garden
   * cart…) a tap landed on, as **what using it does** — walk her to its stand
   * point and use it on arrival, the same walk-up-and-press-E plumbing a chip
   * commit already uses — or `null` for anything that isn't a real, usable
   * attraction, so the ordinary walk and plain walk below still
   * run for open ground. Not run here: from inside a building it is run once
   * she is out of the door (#789). Wraps `Game.attractionNear`.
   */
  attractionAt(x: number, y: number, z: number): (() => void) | null;
  /**
   * **Where she is in the park, as the map draws and plans from it** (#789):
   * her own feet and facing out in the park; inside a building, the door she
   * would walk out of (`LeavableBuilding.wayOut`), with `inside` set. `null`
   * when she is somewhere with no way into the park at all, which the map says
   * rather than guesses at.
   */
  whereInPark(): ParkStand | null;
  /**
   * Out of the building she is in, through its own front door, behind its own
   * iris — then `then`, once she is outside (`LeavableBuilding.leaveNow`).
   * False, with nothing done, when it cannot happen now.
   */
  leaveBuilding(then: () => void): boolean;
  /**
   * **Where she is walking to**, while she is (`TapNavigator.destination`):
   * drawn on the map as a rainbow ring under her marker, so a pick — or any
   * walk — shows where it is going while she goes (Jim, 19 December 2026:
   * *"the current destination should be highlighted"*). `null`, or absent,
   * for none.
   */
  destination?(): Readonly<{ x: number; z: number }> | null;
  /**
   * A child's face, instead of the picture of her own head the renderer makes —
   * for a check with no renderer (`check:park-map`).
   */
  readonly faceOf?: (child: MapChild) => FacePicture;
  /** Fetches the tabs and the list. Absent, for a check with no page: a map with neither. */
  readonly loadList?: () => Promise<typeof import('./ParkMapList')>;
}

/**
 * {@link ParkMapDeps.whereInPark}'s answer: a park spot, and the building she
 * is in when it is that building's door rather than her feet (`null` outside).
 */
export interface ParkStand extends WayOut {
  readonly inside: LeavableBuilding | null;
}

/** A part of the page, CSS pixels from its top-left corner: where one child's map goes with two players ({@link ParkMap.inPane}). */
export interface MapPane {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Where a place name ended up on the canvas, so the next one can avoid it. */
type LabelBox = MapBox;

/** A name that found room: where it goes, and the box it reserved. */
interface LabelPlacement {
  readonly lines: readonly string[];
  readonly px: number;
  readonly py: number;
  readonly size: number;
  readonly lineHeight: number;
  readonly box: LabelBox;
}

/** What was picked: the park point, and what stands or is pictured there. */
interface Picked {
  readonly x: number;
  readonly z: number;
  readonly tapped: { readonly building: LeavableBuilding; readonly onGround: boolean } | null;
  /** The picture it was on, if not a building's. */
  readonly picture: string | null;
}

/** A canvas a part of the map is kept on between redraws. */
interface MapLayer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
}

function mapLayer(): MapLayer {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ParkMap: 2D canvas context unavailable');
  return { canvas, ctx };
}

/** How far her marker's dot and beak reach from its middle, and the destination ring from its own, CSS pixels. */
const MARKER_RADIUS_PX = 16;
const DESTINATION_RADIUS_PX = 18;

function boxRound(px: number, py: number, radius: number): MapBox {
  return { left: px - radius, right: px + radius, top: py - radius, bottom: py + radius };
}

/** How fast a stick pushed all the way moves the pointer over the map: this much of the map's diagonal a second. */
const POINTER_SPEED = 0.4;

/** How near the map's edge its pointer may go, CSS pixels. */
const POINTER_INSET_PX = 14;

export class ParkMap implements ControlOwner {
  readonly name = 'parkMap';
  private readonly root: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly canvasWrap: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly closeButton: HTMLButtonElement;
  /**
   * **The map as last drawn, without the people.** The park plays on while the
   * map is open, so her marker and the children's faces move every frame they
   * walk; repainting the whole map for that (the lawn, every path, every
   * picture, every name placed) would spend a phone's frame on things that have
   * not moved. So the drawing is kept here once, in two layers with the faces
   * between them — the ground, and every ride's picture and name over it — and
   * a frame somebody moved is these copied back plus the people ({@link compose}).
   */
  private readonly ground: MapLayer;
  private readonly things: MapLayer;
  /** The children of the park's crowd, as little faces — `parkMapChildren.ts`. */
  private readonly children: MapChildren;
  /** What a child's name must be clear of: the names, the pictures, and {@link markerBoxes}. */
  private readonly takenByOthers: readonly (readonly MapBox[])[];
  /** Round her marker and the destination ring as last painted. */
  private readonly markerBoxes: MapBox[] = [];
  /**
   * The building she was in last frame (`null` in the park) — see
   * {@link update}: going into one shuts the map.
   */
  private lastInside: LeavableBuilding | null = null;
  /** Where the marker was last painted, in canvas pixels, or `null` for none. */
  private markerDrawn: { readonly px: number; readonly py: number; readonly facing: number } | null = null;
  /** Where the destination ring was last painted, in canvas pixels, or `null` for none. */
  private destinationDrawn: { readonly px: number; readonly py: number } | null = null;
  private readonly resizeObserver: ResizeObserver;

  private open = false;
  /** While open: the map has the controls, rather than the game beside it. */
  private mapHasControls = false;
  /**
   * **What the stick, the arrows and the zoom buttons are pointing at**, in
   * world metres: the middle of the map, except where the map can go no
   * further and the pointer goes on to the edge without it. `null` until they
   * are used, and again once a finger or the mouse moves the map.
   */
  private pointing: { x: number; z: number } | null = null;
  private readonly pointer: HTMLElement;
  private readonly tabs: HTMLElement;
  /** The tabs and the list, once fetched. */
  private list: ParkMapList | null = null;
  private listLoading = false;
  /** Opened on the list, before it was here to show. */
  private listWanted = false;
  /** The attractions' pictures and names are the list's to move, so the canvas is painted without them. */
  private lifted = false;
  /** Where each name was written, by its feature's id. */
  private readonly labelled = new Map<string, LabelPlacement>();
  /**
   * Counts the picks the map has acted on, so **the latest one wins**. A pick
   * from inside waits for the door's iris to open before its walk starts; by
   * then she is in the park, and the map can be opened and picked from again.
   * That later pick starts at once, and the earlier one's walk, arriving when
   * the iris opens, must not then replace it.
   */
  private picks = 0;

  private projection: MapProjection = frameHalfExtent(1, 1, 1, 1);
  private scale = 1;

  /**
   * How far in the child has zoomed and what she is looking at (#359).
   *
   * `null` means "not chosen yet" — the first render frames the whole park via
   * `defaultMapView`, which needs a canvas size and so cannot be settled in a
   * field initialiser. Reset to `null` on close, so the map always opens
   * showing the whole park rather than wherever she left it: a six-year-old
   * who opens the map to find out where she is wants the overview, and a map
   * that reopens zoomed into a corner reads as broken.
   */
  private view: MapView | null = null;

  /** Live pointers on the map canvas, for drag-to-pan and pinch-to-zoom. */
  private readonly mapPointers = new Map<number, { x: number; y: number }>();
  /** Finger separation when the current pinch began, in canvas pixels. */
  private pinchStartDistance = 0;
  /** Zoom when the current pinch began — pinch is relative to it, not cumulative. */
  private pinchStartZoom = 1;
  /**
   * Set once a gesture has moved far enough to be a drag rather than a tap.
   *
   * Without this, panning the map would also walk the child to wherever her
   * finger came to rest — the tap-to-walk plumbing of #309/#315 fires on
   * pointer *up*. The threshold is in CSS pixels and generous, because a
   * six-year-old's tap is not still.
   */
  private gestureMoved = false;
  /**
   * Where and when the current one-finger gesture began, for the drag-slop and
   * time tests. In canvas pixels, and a `TapCandidate` so the canvas answers
   * "was that a tap?" with `tapGesture.ts`'s definition rather than a second
   * one — it used to use 8 px and no time limit at all while tap-to-walk in the
   * park used 18 px and 600 ms.
   */
  private gestureStart: TapCandidate | null = null;
  /** Features on screen at the current zoom — the honest label denominator. */
  private visibleFeatureCount = 0;
  /**
   * Which names were painted, and which were dropped, on the last render.
   *
   * Both lists come from the renderer's own placement loop, so QA reads names
   * off the DOM rather than eyeballing a screenshot: "four attractions lose
   * their labels" is only actionable if it says *which* four. Counting painted
   * text runs from outside cannot do it — a long name is drawn as two lines.
   */
  private drawnLabelNames: string[] = [];
  private missingLabelNames: string[] = [];
  /** Where the whole park goes, clear of the buttons; and what it was worked out for. */
  private fit!: MapFit;
  private fittedTo = '';
  private canvasCssWidth = 0;
  private canvasCssHeight = 0;
  /** Rebuilt every render; see `placeLabel`. */
  private readonly labelBoxes: LabelBox[] = [];
  /**
   * The pictures' solid cores, so no name is written across one. For the
   * labels only: a box is not the picture, and a tap is never asked of one —
   * see {@link pictures}.
   */
  private readonly iconBoxes: LabelBox[] = [];
  /** The pictures whole, which a child's name — the least of the names — keeps clear of. */
  private readonly pictureBoxes: MapBox[] = [];
  /**
   * **Every picture on the map, in the order drawn**, with what it covers —
   * its silhouette, recorded from the very fills that painted it
   * (`canvasSilhouette.ts`) — and the building with a door it is the picture
   * of, if any. A tap on the picture is a tap on that building (see
   * {@link buildingTapped}). Rebuilt every render.
   *
   * It used to be a hand-kept box, the picture's "solid core", and the
   * castle's tower roofs and the hotel's canopy and flag were drawn outside it:
   * taps on them walked her round behind the building (#794's third QA round).
   */
  private readonly pictures: { readonly id: string; readonly building: LeavableBuilding | null; readonly silhouette: Silhouette }[] = [];
  /**
   * **Every building's picture, made from its real model** (Jim, 19 December
   * 2026: *"a flat version of the real model is perfect"*), once each, the
   * first time the map draws it — see {@link modelPicture}.
   */
  private readonly modelPictures = new ModelIconCache();
  /** Those drawn by hand, decoded long before she can open the map. */
  private readonly drawnPictures = new Map<string, ModelIcon>();
  /** The same, with the icons' ink line round each. */
  private readonly outlinedPictures = new Map<ModelIcon, OutlinedPicture>();
  /** Where the static batches are, per graph a model hangs in, walked once each. */
  private readonly batchedByTop = new Map<Object3D, BatchedSources>();
  /** Milliseconds spent rendering pictures in the render under way, for QA (`dataset.pictureMs`). */
  private pictureMs = 0;

  private readonly deps: ParkMapDeps;

  constructor(container: HTMLElement, deps: ParkMapDeps) {
    this.deps = deps;
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'pill pill--icon pill--map';
    iconLabel(this.button, 'Open the park map');
    this.button.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('map')}</span>`;
    this.button.addEventListener('click', () => {
      this.button.blur();
      this.toggle();
    });
    // Into the HUD's top row, with the other buttons — see `ui/Hud.ts`.
    (container.querySelector('.hud-menu') ?? container).append(this.button);

    for (const [id, name] of Object.entries(DRAWN_ON_THE_MAP)) void drawnMapPicture(name, MAP_PICTURE_PX).then((picture) => picture && this.drawnPictures.set(id, picture));

    this.root = document.createElement('div');
    this.root.className = 'parkmap';
    this.root.dataset.open = 'false';

    this.canvasWrap = document.createElement('div');
    this.canvasWrap.className = 'parkmap-canvas-wrap';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'parkmap-canvas';
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('ParkMap: 2D canvas context unavailable');
    this.ctx = ctx;
    // **Tap fires on pointer *up*, not down (#359).** It used to fire on
    // `pointerdown`, which cannot coexist with drag-to-pan: the walk would be
    // committed before the child had moved her finger far enough for the
    // gesture to be recognised as a pan. `onCanvasPointerUp` runs the same tap
    // handler, but only when the gesture never became a drag.
    this.canvas.addEventListener('pointerdown', (event) => this.onCanvasPointerDown(event));
    this.canvas.addEventListener('pointermove', (event) => this.onCanvasPointerMove(event));
    this.canvas.addEventListener('pointerup', (event) => this.onCanvasPointerUp(event));
    this.canvas.addEventListener('pointercancel', (event) => this.onCanvasPointerLost(event));
    // `{ passive: false }`: the wheel must zoom the map, never scroll the page
    // behind it. Scoped to the map's own canvas, so the shop and the Cute-o-dex
    // keep scrolling normally — the same rule `PointerControls` follows.
    this.canvas.addEventListener('wheel', (event) => this.onCanvasWheel(event), { passive: false });
    this.canvasWrap.append(this.canvas);

    this.ground = mapLayer();
    this.things = mapLayer();
    this.children = new MapChildren(deps.world.npcs.children, deps.faceOf ?? ((child) => childFacePicture(deps.renderer, child)));
    this.takenByOthers = [this.labelBoxes, this.iconBoxes, this.pictureBoxes, this.markerBoxes];

    // **The ✕, and the only way to close the map by pointer.** There is no
    // margin round the map any more to tap "outside" of — it runs edge to edge
    // — so the button is the whole of it, in the map's own corner, inside the
    // notch and the rounded corners (`env(safe-area-inset-*)` in `style.css`).
    // A real `<button>`, so the HIGHLIGHT RULE's rainbow and tap flash cover it.
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'shop-close parkmap-close';
    close.setAttribute('aria-label', 'Close the map');
    close.textContent = '✕';
    close.addEventListener('click', () => {
      close.blur();
      this.close();
    });
    this.closeButton = close;

    // The tabs' place, kept from the start so the map does not move when they come.
    this.tabs = document.createElement('div');
    this.tabs.className = 'parkmap-tabs';
    this.canvasWrap.append(this.tabs);
    this.pointer = document.createElement('div');
    this.pointer.className = 'parkmap-pointer';
    this.pointer.hidden = true;
    this.pointer.innerHTML = iconSvg('aim');
    this.canvasWrap.append(this.pointer);

    this.root.append(this.canvasWrap, close, focusRing());
    // **Beside the game, not over it** — a sibling of `#app` (the game's canvas
    // and its HUD), so `#app` can shrink to its half while this takes the other.
    // Inside `#ui-root` it would shrink with the game.
    const app = container.closest('#app');
    (app?.parentElement ?? document.body).append(this.root);
    app?.append(focusRing());

    // Redrawn for whatever size its half is: on opening, on a rotation, on a
    // window resized. Observed on the canvas's own box rather than the window,
    // because the split moves it without the window changing size at all.
    this.resizeObserver = new ResizeObserver(() => this.onResize());
    this.resizeObserver.observe(this.canvasWrap);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** With two players: where on the page this child's map goes ({@link inPane}). */
  private paneWhere: (() => MapPane | null) | null = null;
  private paneAt = '';

  /**
   * **With two players, her map is in her own half** (Jim, 1 Jan 2027: *"If
   * either player opens the map in split screen, it should split on the
   * other axis too"*): not half the window beside the game, but the part of
   * the page `where` gives, asked as the map opens and every frame it is
   * open (`game/views/ViewLayout.ts` divides her half again). `#app` keeps
   * the whole window (`style.css`, `[data-pane]`).
   */
  inPane(where: () => MapPane | null): void {
    this.paneWhere = where;
    this.root.dataset.pane = 'true';
  }

  private hints: HintDevice | null = null;

  /**
   * **Whose buttons its hints name**, with two players: the map is beside
   * the game and not inside her pane, so the nearest thing above it that
   * says which device (`ui/useKey.ts`) would be the page, which is player
   * one's. Asked every frame; written only on a change. Never called with
   * one player, whose map reads the page.
   */
  hintsFor(device: HintDevice): void {
    if (device === this.hints) return;
    this.hints = device;
    this.root.dataset.input = device;
  }

  /** Puts it where its pane is now. Written only when that changes. */
  private layPane(): void {
    const rect = this.paneWhere?.();
    if (!rect) return;
    const now = `${rect.x},${rect.y},${rect.width},${rect.height}`;
    if (now === this.paneAt) return;
    this.paneAt = now;
    const { style } = this.root;
    style.left = `${rect.x}px`;
    style.top = `${rect.y}px`;
    style.width = `${rect.width}px`;
    style.height = `${rect.height}px`;
  }

  /** The map has the controls: the stick, the zoom and the buttons are its, not the game's. */
  get focused(): boolean {
    return this.open && this.mapHasControls;
  }

  /** The on-screen button: open, or shut. */
  toggle(): void {
    if (this.open) this.close();
    else this.openMap();
  }

  /** The map button on a pad or a keyboard, in turn: the map, the game with the map showing, the game alone. */
  press(byController: boolean): void {
    if (!this.open) this.openMap(byController);
    else if (this.mapHasControls) this.focus(false);
    else this.close();
  }

  /** A finger or the mouse came down somewhere: that half has the controls. */
  pressedOn(target: EventTarget | null): void {
    if (this.open) this.focus(this.holds(target));
  }

  private focus(map: boolean): void {
    this.mapHasControls = map;
    this.root.dataset.focus = map ? 'map' : 'game';
    if (map) return;
    this.point(null);
    this.list?.light(null);
  }

  /**
   * **The controls, once a frame, while they are the map's**: the stick or
   * arrows move the pointer and the map with it, the zoom buttons zoom about
   * it, A or Space walks her to it (E, Enter and Y come through
   * `InteractRouter`'s claim, to {@link pickPointed}), and Escape or B shuts
   * the map. She stands still.
   */
  control(input: PlayerControls, dt: number): boolean {
    if (!this.focused) return false;
    if (input.justPressed('menu') || input.justPressed('cancel')) {
      this.close();
      return true;
    }
    if (this.list?.control(input, dt)) return true;
    const zoom = input.zoomStep(dt);
    if (input.moveAmount > 0 || zoom !== 0) {
      const reach = POINTER_SPEED * Math.hypot(this.canvasCssWidth, this.canvasCssHeight) * dt;
      this.steer(input.moveX * reach, -input.moveY * reach, Math.exp(zoom));
    }
    if (input.justPressed('jump')) this.pickPointed();
    return true;
  }

  /** From the map to the list or back: F, or X on a pad. */
  turnOver(): void {
    if (this.focused) this.list?.turnOver(true);
  }

  /** Walks her to what the pointer is on, or presses the tab or the row that is lit; the first press only brings the pointer out. */
  pickPointed(): void {
    if (this.list?.press()) return;
    if (!this.pointing) {
      this.point(this.firstPointing());
      return;
    }
    const [px, py] = this.planeToCanvas(this.pointing.x, this.pointing.z);
    const tab = this.list?.pointAt(px, py);
    if (tab) {
      this.point(null);
      tab.click();
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    this.pickAt(px, py, rect.left + px, rect.top + py);
  }

  /** Moves the pointer by canvas pixels and the zoom by a factor, and the view after them. */
  private steer(dx: number, dy: number, factor: number): void {
    const from = this.pointing ?? this.firstPointing();
    const [px, py] = this.planeToCanvas(from.x, from.z);
    const inset = (at: number, size: number): number => Math.min(size - POINTER_INSET_PX, Math.max(POINTER_INSET_PX, at));
    const [x, z] = this.canvasToPlane(inset(px + dx, this.canvasCssWidth), inset(py + dy, this.canvasCssHeight));
    const before = this.currentView();
    const next = clampMapView({ zoom: before.zoom * factor, centreX: x, centreZ: z }, this.canvasCssWidth, this.canvasCssHeight, this.fit);
    if (next.zoom !== before.zoom || next.centreX !== before.centreX || next.centreZ !== before.centreZ) this.setView(next);
    this.point({ x, z });
  }

  /** Where the pointer comes out: on her, with the whole park in view, or else the middle of what is. */
  private firstPointing(): { x: number; z: number } {
    const view = this.currentView();
    const her = view.zoom <= MAP_MIN_ZOOM ? this.deps.whereInPark() : null;
    return her ? { x: her.x, z: her.z } : { x: view.centreX, z: view.centreZ };
  }

  private point(at: { x: number; z: number } | null): void {
    this.pointing = at;
    this.pointer.hidden = at === null;
    if (!at) {
      this.list?.pointAt(-1, -1);
      return;
    }
    const [px, py] = this.planeToCanvas(at.x, at.z);
    this.pointer.style.transform = `translate(${px}px, ${py}px)`;
    this.list?.pointAt(px, py);
  }

  /** The children's faces, one job each, for a cover to make before the map is ever opened. */
  faceJobs(): readonly (() => void)[] {
    return this.children.faceJobs();
  }

  /**
   * **Whether a pointer event is the map's.** `PointerControls` listens on the
   * whole window, so the park's own pinch and drag-to-look would otherwise see
   * fingers that came down on the map beside it.
   */
  holds(target: EventTarget | null): boolean {
    return target instanceof Node && this.root.contains(target);
  }

  /** `byController`: a controller's button opened it, so the half with the controls is outlined until it shuts. `tab`: what it opens on. */
  openMap(byController = false, tab: MapTab = 'map'): void {
    if (this.open || this.mustShut()) return;

    this.open = true;
    this.root.dataset.outlined = String(byController);
    this.root.dataset.open = 'true';
    this.focus(true);
    this.button.dataset.active = 'true';
    this.layPane();
    // Opened inside a building, it stays open there — see `update`.
    this.lastInside = this.deps.whereInPark()?.inside ?? null;
    this.children.reset();
    this.lifted = false;
    this.list?.reset();
    // Drawn now, on the opening frame: the split is laid out the moment
    // `data-open` changes, and measuring the canvas below forces that layout.
    this.render();
    this.listWanted = tab === 'list';
    if (this.list) this.showWantedList();
    else this.fetchList();
  }

  private fetchList(): void {
    if (this.listLoading || !this.deps.loadList) return;
    this.listLoading = true;
    this.deps
      .loadList()
      .then(({ ParkMapList }) => {
        this.list = new ParkMapList({
          root: this.root,
          wrap: this.canvasWrap,
          bar: this.tabs,
          canvas: this.canvas,
          markers: () => this.markers(),
          lift: (up) => {
            this.lifted = up;
            this.render();
          },
          drawFallback: (ctx, id, cx, cy, size) => {
            const feature = this.features().find((each) => each.id === id);
            if (feature) drawPicture(ctx, iconKey(feature), cx, cy, size, this.featureCopy(feature).accent);
          },
          pick: (id, clientX, clientY) => this.pickFeature(id, clientX, clientY),
        });
        if (this.open) this.showWantedList();
      })
      .catch((error: unknown) => {
        this.listLoading = false;
        console.error('Land of Good Places: the map has no list, because it could not be fetched', error);
      });
  }

  private showWantedList(): void {
    if (this.listWanted) this.list?.show('list', false, true);
    this.listWanted = false;
  }

  /** Every attraction on the map, wherever it has got to, with its name where it was written. */
  private markers(): readonly MapMarker[] {
    return this.features().map((feature) => {
      const { box, picture } = this.pictureAt(feature);
      return { id: feature.id, name: this.featureCopy(feature).label, box, picture, label: this.labelled.get(feature.id) ?? null };
    });
  }

  /**
   * Every frame, from `Game.tick`. Shuts the map the frame something else
   * takes the park ({@link mustShut}), or the frame she goes into a building;
   * otherwise moves her marker and the children's faces if anybody has moved.
   *
   * **Into a building, the map slides away** (Jim, 16 December 2026: *"the map
   * indoors should slide out of view too, ie auto-close when entering a
   * building (but be able to open again)"*). Read off where she is, as
   * everything else here is — the building she is in this frame against the
   * one she was in last frame — so every door is covered without any door
   * knowing. Opened again inside, it stays open there and works as it always
   * has from indoors (#789); going from room to room of the same building is
   * not going into one; coming out leaves it as it was.
   */
  update(): void {
    if (!this.open) return;
    if (this.mustShut()) {
      this.close();
      return;
    }
    this.layPane();
    const at = this.deps.whereInPark();
    if (at) {
      const wentIn = at.inside !== null && at.inside !== this.lastInside;
      this.lastInside = at.inside;
      if (wentIn) {
        this.close();
        return;
      }
    }
    this.list?.prepare();
    if (!this.list || this.list.atMap) this.refreshPeople(at);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.root.dataset.open = 'false';
    this.button.dataset.active = 'false';
    // Next open frames the whole park again (#359). A child opening the map
    // wants to know where she is; reopening zoomed into the corner she left it
    // in reads as the map being broken. Gesture state goes with it, so a
    // finger lifted outside the canvas cannot leave a pinch half-started.
    this.view = null;
    this.focus(false);
    this.mapPointers.clear();
    this.pinchStartDistance = 0;
    this.gestureMoved = false;
    this.gestureStart = null;
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.root.remove();
    this.button.remove();
  }

  // -------------------------------------------------------------- internals

  /**
   * **Not now** — something else has stopped the park (a shop, the
   * Cute-o-dex, the look overlay; the map itself never does), or has her (a
   * ride, a mini-game, a book: `ParkMapDeps.blocked`, the menu's own #404
   * question). The map is beside a game she is playing, and in either case
   * she is not playing it.
   */
  private mustShut(): boolean {
    return (gameStore.get().paused && !this.staysThroughPause) || this.deps.blocked();
  }

  /**
   * With two players the real pause stops both children where they are and
   * puts nothing away: the child whose map this is may not be the one who
   * pressed it, and it is there again when the park carries on
   * (`game/menus/PlayerMenus.ts`). False with one player, as ever.
   */
  staysThroughPause = false;

  /** Redraws for a new size — but not for the observer's report of the size it was just drawn at. */
  private onResize(): void {
    if (!this.open) return;
    const rect = this.canvasWrap.getBoundingClientRect();
    if (rect.width === this.canvasCssWidth && rect.height === this.canvasCssHeight) return;
    this.render();
    this.list?.resized();
  }

  // --------------------------------------------------------- pan and zoom

  /** Canvas-relative pixel for a pointer event. */
  private canvasPoint(event: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  /** The live view, framing the whole park until the child moves it. */
  private currentView(): MapView {
    if (!this.view) this.view = defaultMapView(this.canvasCssWidth, this.canvasCssHeight, this.fit);
    return this.view;
  }

  private setView(next: MapView): void {
    this.view = clampMapView(next, this.canvasCssWidth, this.canvasCssHeight, this.fit);
    this.render();
  }

  /** {@link setView}, for a finger, a mouse or its wheel: the pointer is the sticks', and goes. */
  private setViewByHand(next: MapView): void {
    this.point(null);
    this.setView(next);
  }

  private onCanvasPointerDown(event: PointerEvent): void {
    // Sliding away, it is not the map any more: a finger on it must not pick.
    // (`pointer-events: none` in `style.css` already says so; this is the map's
    // own word on it, for a press that arrives by any other road.)
    if (!this.open) return;
    // Via `PointerControls.capture`, which swallows the `NotFoundError` a
    // released or synthesised pointer throws. Called raw it threw for the
    // reviewer of #372, and because it was the first line the rest of this
    // handler never ran — a pan or pinch silently failed to start.
    capture(this.canvas, event.pointerId, true);
    this.mapPointers.set(event.pointerId, this.canvasPoint(event));
    if (this.mapPointers.size === 1) {
      this.gestureMoved = false;
      const point = this.canvasPoint(event);
      this.gestureStart = tapCandidate(point.x, point.y, event.timeStamp);
    }
    if (this.mapPointers.size === 2) {
      // Two fingers: a pinch, and neither finger is a tap any more.
      this.gestureMoved = true;
      this.pinchStartDistance = this.pointerSeparation();
      this.pinchStartZoom = this.currentView().zoom;
    }
  }

  private onCanvasPointerMove(event: PointerEvent): void {
    const previous = this.mapPointers.get(event.pointerId);
    if (!previous) return;
    const point = this.canvasPoint(event);
    this.mapPointers.set(event.pointerId, point);

    if (this.mapPointers.size >= 2) {
      const distance = this.pointerSeparation();
      if (this.pinchStartDistance > 0 && distance > 0) {
        const centre = this.pointerCentre();
        this.setViewByHand(
          zoomedAboutPoint(
            this.currentView(),
            this.pinchStartZoom * (distance / this.pinchStartDistance),
            centre.x,
            centre.y,
            this.canvasCssWidth,
            this.canvasCssHeight,
            this.fit,
          ),
        );
      }
      return;
    }

    const dx = point.x - previous.x;
    const dy = point.y - previous.y;
    if (Math.hypot(dx, dy) > 0 && !this.gestureMoved) {
      // Measured from where the gesture started, not summed per frame, so a
      // slow drift over many small moves still becomes a drag.
      const start = this.gestureStart ?? tapCandidate(previous.x, previous.y);
      if (tapDriftedTooFar(start, point.x, point.y)) this.gestureMoved = true;
    }
    if (this.gestureMoved) {
      this.setViewByHand(pannedBy(this.currentView(), dx, dy, this.canvasCssWidth, this.canvasCssHeight, this.fit));
    }
  }

  private onCanvasPointerUp(event: PointerEvent): void {
    const wasDrag = this.gestureMoved;
    const hadTwo = this.mapPointers.size >= 2;
    const started = this.gestureStart;
    const point = this.canvasPoint(event);
    this.onCanvasPointerLost(event);
    // A tap only when this gesture never became a pan or a pinch, and only
    // when down-and-up make a definite tap by `tapGesture.ts`'s one definition.
    // `hadTwo` covers lifting one finger of a pinch: the second lift must not
    // walk her.
    if (wasDrag || hadTwo) return;
    if (started && !completesTap(started, point.x, point.y, event.timeStamp)) return;
    this.onCanvasTap(event);
  }

  private onCanvasPointerLost(event: PointerEvent): void {
    this.mapPointers.delete(event.pointerId);
    capture(this.canvas, event.pointerId, false);
    if (this.mapPointers.size < 2) this.pinchStartDistance = 0;
    if (this.mapPointers.size === 0) this.gestureStart = null;
  }

  private onCanvasWheel(event: WheelEvent): void {
    // Always, so the page never scrolls under a wheel that landed on the map.
    event.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    // One notch is a fixed ratio rather than a fixed step, so zooming feels
    // the same at every level — the same reason the camera's own zoom damps.
    // `wheelNotches` from PointerControls, not a hand-divided deltaY: it is
    // the one owner of "how much is one notch", including the deltaMode
    // normalisation a line-mode (Firefox) or page-mode wheel needs.
    const factor = Math.exp(wheelNotches(event) * 0.2);
    this.setViewByHand(
      zoomedAboutPoint(
        this.currentView(),
        this.currentView().zoom * factor,
        event.clientX - rect.left,
        event.clientY - rect.top,
        this.canvasCssWidth,
        this.canvasCssHeight,
        this.fit,
      ),
    );
  }

  private pointerSeparation(): number {
    const [a, b] = [...this.mapPointers.values()];
    if (!a || !b) return 0;
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  private pointerCentre(): { x: number; y: number } {
    const [a, b] = [...this.mapPointers.values()];
    if (!a || !b) return { x: this.canvasCssWidth / 2, y: this.canvasCssHeight / 2 };
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  // ------------------------------------------------------------------ tap

  private onCanvasTap(event: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pickAt(event.clientX - rect.left, event.clientY - rect.top, event.clientX, event.clientY);
  }

  /**
   * **A pick on the map at canvas pixel `(px, py)`** — the whole of what a tap
   * does; `clientX/Y` is only where a refusal is shown.
   *
   * Decided first, acted on second, so a pick that is going to be refused is
   * refused **before** anything moves her: from inside a building a tap on a
   * wall must not throw her out of the door to do nothing. Asked as if she
   * stood where the map shows her — her own feet, or (inside) the door she is
   * about to come out of — which is what makes the map work indoors exactly as
   * it does outdoors (#789).
   */
  private pickAt(px: number, py: number, clientX: number, clientY: number): void {
    const [x, z] = this.canvasToPlane(px, py);
    const tapped = this.buildingTapped(px, py, x, z);
    this.pick({ x, z, tapped, picture: tapped ? null : this.pictureTapped(px, py) }, clientX, clientY);
  }

  /** **A pick from the list**: a tap on the middle of that attraction's picture, wherever the map has got to. */
  private pickFeature(id: string, clientX: number, clientY: number): void {
    const feature = this.features().find((each) => each.id === id);
    if (!feature) return;
    const { x, z } = feature;
    const building = this.leavableOn(feature);
    this.pick({ x, z, tapped: building && { building, onGround: true }, picture: building ? null : id }, clientX, clientY);
  }

  private pick({ x: wx, z: wz, tapped, picture }: Picked, clientX: number, clientY: number): void {
    const from = this.deps.whereInPark();
    if (!from) {
      console.error(
        'Land of Good Places: the map was asked for a walk from a place with no way into the park ' +
          '(World.buildingOf / LeavableBuilding.wayOut) — refused rather than guessed at.',
      );
      this.showRefusal(clientX, clientY, "Can't get out from here!");
      return;
    }
    // **A tap on a building is a tap on its door** (#794's re-QA, #810). On the
    // one she is in, it is refused before anything else is asked: it can only
    // mean "here", and taken it walked her out of the door and in again, or
    // out and round to the back.
    if (tapped && tapped.building === from.inside) {
      this.showRefusal(clientX, clientY, "You're already here!");
      return;
    }
    // **A tap on a ride boarded from a deck is a tap on the deck** — the
    // Skyride's, the Rail Race's: up in the air over the spot tapped, so the
    // floor under it is the lawn or a wall, and the pick walked her under the
    // platform or was refused. Up to it by the stairs, or by the lift for her
    // in her wheelchair (`world/lift/RideLifts.ts`). On a ride with a ticket
    // booth it is a tap on the booth.
    const deck = picture === null ? null : this.deps.world.rideDeck(picture);
    // Issue #309: the attraction first, so a tap that lands on one walks her
    // there and uses it. **Asked at the ground under the finger**: her own
    // height is no guide to it, the park's edge being 25 m lower than its
    // middle on the planet's curve. A building's own entrance is
    // one (the hotel's covers its whole tower): she walks up and goes in.
    // Elsewhere on a building, she walks to its doormat — its `wayOut`, the
    // spot its door puts her on — never to the tapped point inside its shell,
    // which the router can only get her "close to", round the back.
    // **On a building's picture but not its ground**, the park point under the
    // finger is only where the paint happens to fall — the castle's tower roofs
    // stand over the lawn behind it — so nothing there is asked: the tap is
    // the building's, and she goes to its door.
    const door = tapped?.building.wayOut() ?? null;
    const go =
      (deck ? (this.deps.attractionAt(deck.x, deck.y, deck.z) ?? (() => this.deps.walkTo(deck.x, deck.y, deck.z))) : null) ??
      (tapped && !tapped.onGround ? null : this.deps.attractionAt(wx, terrainHeight(wx, wz), wz)) ??
      (door
        ? () => this.deps.walkTo(door.x, door.y, door.z)
        : null) ??
      (picture === null ? null : this.toEntrance(picture)) ??
      (PARK_BOUNDARY.contains(wx, wz)
          ? () => this.deps.walkNear(wx, wz)
          : null);
    if (!go) {
      this.showRefusal(clientX, clientY, "Can't walk there!");
      return;
    }
    // **The map stays open** (Jim, 16 December 2026: *"clicking on the map
    // shouldn't close it any more"*). It sits beside the park now, so she
    // watches herself set off in one half and her marker move in the other.
    // ✕, Select, M and Esc/B shut it, and so does going into a building (`update`).
    if (!from.inside) {
      this.picks += 1;
      go();
      return;
    }
    // Out through her own front door first — the door's own change of space,
    // behind its iris — and the walk starts from the doormat once it has opened,
    // unless a later pick has been made by then.
    const pick = this.picks + 1;
    const goUnlessSuperseded = (): void => {
      if (pick === this.picks) go();
    };
    if (!this.deps.leaveBuilding(goUnlessSuperseded)) {
      this.showRefusal(clientX, clientY, 'Not just now!');
      return;
    }
    this.picks = pick;
  }

  /**
   * **Where a park point is drawn on the screen, in client pixels** — or `null`
   * while the map is shut. For a check that taps the map the way a finger does
   * (`check:map-indoors`), through the same projection the map draws with,
   * rather than a second copy of it.
   */
  clientPointOf(x: number, z: number): { readonly x: number; readonly y: number } | null {
    if (!this.open) return null;
    const rect = this.canvas.getBoundingClientRect();
    const [px, py] = this.planeToCanvas(x, z);
    return { x: rect.left + px, y: rect.top + py };
  }

  /**
   * **The building whose plot or picture a tap landed on**, or `null` — what a
   * child means by "I tapped the castle" — and whether it was on its ground.
   * Its ground first: the worn-grass footprint the map draws under it, from
   * `anchors.ts` at the spot the map draws it ({@link onBuildingGround}). Then
   * the picture on top under the finger, as last drawn: the pictures are
   * deliberately not to scale, and stand well past their plots. Each within
   * {@link BUILDING_TAP_SLOP_PX} of what is drawn. A picture drawn over a
   * building's is what she tapped, and is not the building.
   */
  private buildingTapped(
    px: number,
    py: number,
    x: number,
    z: number,
  ): { readonly building: LeavableBuilding; readonly onGround: boolean } | null {
    const ground = this.onBuildingGround(x, z, BUILDING_TAP_SLOP_PX / this.scale);
    if (ground) return { building: ground, onGround: true };
    for (let i = this.pictures.length - 1; i >= 0; i -= 1) {
      const picture = this.pictures[i];
      if (!picture?.silhouette.contains(px, py, pictureTapSlop())) continue;
      return picture.building ? { building: picture.building, onGround: false } : null;
    }
    return null;
  }

  /** The id of the picture on top under the finger, or `null`. */
  private pictureTapped(px: number, py: number): string | null {
    for (let i = this.pictures.length - 1; i >= 0; i -= 1) {
      const picture = this.pictures[i];
      if (picture?.silhouette.contains(px, py, pictureTapSlop())) return picture.id;
    }
    return null;
  }

  /** What a tap on the picture of a ride, a stall or a station does: use it, or walk to its way in. `null` for any other picture. */
  private toEntrance(id: string): (() => void) | null {
    const feature = this.features().find((each) => each.id === id);
    const use = feature ? this.deps.attractionAt(feature.x, terrainHeight(feature.x, feature.z), feature.z) : null;
    if (use) return use;
    const entry = PARK_LAYOUT.entries.get(id);
    if (!entry) return null;
    const { entranceX: x, entranceZ: z } = entry;
    return this.deps.attractionAt(x, terrainHeight(x, z), z) ?? (() => this.deps.walkNear(x, z));
  }

  /**
   * **The building whose ground `(x, z)` is on**, or `null`: inside the
   * footprint its plot declares (`anchors.ts`), centred where the map draws it
   * (`parkMapContent.ts`; the castle at its facade, not its plot) — the same
   * shape and place the map paints as worn grass. A building's ground is never
   * open ground: everything inside its walls is a hollow middle the collision
   * world does not push a probe out of (#810), and the play space behind the
   * door is somewhere else entirely. `slop` widens it by that many metres all
   * round, for a finger.
   */
  private onBuildingGround(x: number, z: number, slop = 0): LeavableBuilding | null {
    for (const feature of this.features()) {
      const building = this.leavableOn(feature);
      const anchor = building ? ANCHORS_BY_ID[feature.id as keyof typeof ANCHORS_BY_ID] : undefined;
      if (!building || !anchor) continue;
      const dx = x - feature.x;
      const dz = z - feature.z;
      const footprint = anchor.footprint;
      const on =
        footprint.kind === 'circle'
          ? Math.hypot(dx, dz) <= footprint.radius + slop
          : Math.abs(dx) <= footprint.halfX + slop && Math.abs(dz) <= footprint.halfZ + slop;
      if (on) return building;
    }
    return null;
  }

  /** The building with a door that a map feature is the plot of — `World.leavableBuildings`, joined on the anchor id. */
  private leavableOn(feature: MapFeature): LeavableBuilding | null {
    if (feature.kind !== 'castle' && feature.kind !== 'anchor') return null;
    return this.deps.world.leavableBuildings.find((each) => each.anchor === feature.id)?.building ?? null;
  }

  private showRefusal(clientX: number, clientY: number, message: string): void {
    const rect = this.canvasWrap.getBoundingClientRect();
    const chip = document.createElement('div');
    chip.className = 'parkmap-refuse';
    chip.style.left = `${clientX - rect.left}px`;
    chip.style.top = `${clientY - rect.top}px`;
    chip.replaceChildren(iconEl('none'), ` ${message}`);
    this.canvasWrap.append(chip);
    chip.addEventListener('animationend', () => chip.remove());
    window.setTimeout(() => chip.remove(), 900);
  }

  // --------------------------------------------------------------- drawing

  private syncCanvasSize(): void {
    const rect = this.canvasWrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvasCssWidth = Math.max(1, rect.width);
    this.canvasCssHeight = Math.max(1, rect.height);
    this.canvas.width = Math.max(1, Math.round(this.canvasCssWidth * dpr));
    this.canvas.height = Math.max(1, Math.round(this.canvasCssHeight * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * World metres -> canvas CSS pixels.
   *
   * Delegates to the live `MapProjection` rather than repeating its arithmetic.
   * These two used to be a second copy of `toCanvas`/`toPlane` — correct, but
   * the same shape of thing as the bug this whole PR is about, and the check
   * measures the projection, so the renderer had better be using it.
   */
  private planeToCanvas(x: number, z: number): [number, number] {
    const [px, py] = this.projection.toCanvas(x, z);
    return [px, py];
  }

  private canvasToPlane(px: number, py: number): [number, number] {
    const [x, z] = this.projection.toPlane(px, py);
    return [x, z];
  }

  private render(): void {
    // Fresh page, fresh list of where the labels ended up (see `placeLabel`).
    this.labelBoxes.length = 0;
    this.iconBoxes.length = 0;
    this.pictureBoxes.length = 0;
    this.pictures.length = 0;
    this.syncCanvasSize();
    // Reserved as pictures are, so no name is written under a button, and
    // measured as laid out, so they follow `style.css`.
    const wrap = this.canvasWrap.getBoundingClientRect();
    for (const button of [this.closeButton, this.tabs]) {
      const box = button.getBoundingClientRect();
      if (box.width === 0) continue;
      this.iconBoxes.push({ left: box.left - wrap.left, right: box.right - wrap.left, top: box.top - wrap.top, bottom: box.bottom - wrap.top });
    }
    this.pictureMs = 0;
    const fittedTo = JSON.stringify([this.canvasCssWidth, this.canvasCssHeight, uiUnitPx(), this.iconBoxes, this.features().length]);
    if (fittedTo !== this.fittedTo) {
      this.fittedTo = fittedTo;
      this.fit = fitUnderButtons(this.canvasCssWidth, this.canvasCssHeight, this.iconBoxes, (scale) =>
        this.features().map((feature) => ({ x: feature.x, z: feature.z, ...this.pictureReach(feature, scale) })),
      );
    }

    // The viewport, from `parkMapProjection.ts` — the one owner of the
    // world-to-canvas transform, and the thing #234 was a bug in. Outdoors it
    // frames the real boundary's own extent, so nothing the park generated can
    // fall off the edge of the map whatever shape the seed rolled.
    const projection = outdoorParkMapProjection(this.canvasCssWidth, this.canvasCssHeight, this.currentView(), this.fit);
    this.projection = projection;
    this.scale = projection.scale;

    // The ground, kept; then everything standing on it, kept on its own.
    this.renderGround();
    this.keepAs(this.ground);
    this.ctx.clearRect(0, 0, this.canvasCssWidth, this.canvasCssHeight);
    this.renderThings();
    this.keepAs(this.things);
    // What the pictures cost, on the render that made them (the first, as a
    // rule), and how many are of real models — read off the DOM by QA.
    if (this.pictureMs > 0) this.canvas.dataset.pictureMs = this.pictureMs.toFixed(1);
    this.canvas.dataset.modelPictures = String(this.features().filter((each) => this.modelPicture(each)).length);
    // The people go on last — see `ground`.
    this.children.follow(this.projection, this.currentView().zoom, performance.now(), true);
    this.compose(this.deps.whereInPark());
    // On its spot still, on a canvas of a new size.
    if (this.pointing) this.point(this.pointing);
    // How many names actually got placed, for QA to read off the DOM.
    // Counting painted text runs from outside over-counts, because a long name
    // is drawn as two lines — which is exactly how a "9 of 14" was reported to
    // a reviewer who had correctly measured 8.
    this.canvas.dataset.labelCount = String(this.labelBoxes.length);
    // So QA can report counts against the zoom they were measured at.
    this.canvas.dataset.zoom = this.currentView().zoom.toFixed(3);
    // The denominator, from the same list the renderer drew — so "11 of 16" is
    // two numbers read off the DOM rather than one read and one remembered.
    // The remembered one is what went wrong last time.
    this.canvas.dataset.featureCount = String(this.visibleFeatureCount);
    // By name, so a report can say which attraction lost its name rather than
    // only how many did.
    this.canvas.dataset.labelNames = JSON.stringify(this.drawnLabelNames);
    this.canvas.dataset.missingLabels = JSON.stringify(this.missingLabelNames);
  }

  /** Copies the canvas, as it is painted now, into `layer`. */
  private keepAs(layer: MapLayer): void {
    // Sized as the canvas is, which also wipes what it held.
    layer.canvas.width = this.canvas.width;
    layer.canvas.height = this.canvas.height;
    layer.ctx.drawImage(this.canvas, 0, 0);
  }

  /**
   * **The map with everybody on it**: the ground, the children's faces, every
   * ride's picture and name over them, the children's names where there is
   * room, and her own marker on top of it all.
   */
  private compose(at: ParkStand | null): void {
    this.copyBack(this.ground);
    this.children.paintFaces(this.ctx);
    this.copyBack(this.things);
    this.placeMarker(at);
    this.children.paintNames(this.ctx, this.takenByOthers);
    this.paintMarker(at);
  }

  private copyBack(layer: MapLayer): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer.canvas, 0, 0);
    ctx.restore();
  }

  private renderGround(): void {
    const ctx = this.ctx;
    const w = this.canvasCssWidth;
    const h = this.canvasCssHeight;
    ctx.clearRect(0, 0, w, h);

    // --- the paper the park is drawn on -------------------------------------
    ctx.fillStyle = MAP_PALETTE.paper;
    ctx.fillRect(0, 0, w, h);

    // --- the lawn: the park's REAL outline ----------------------------------
    // `PARK_BOUNDARY.outline()` is the same 512-point closed polygon the
    // terrain, the boundary wall and the player's clamp are all built from —
    // so the island of grass on this map is the shape of the park that was
    // generated, not a circle standing in for one (issues #234, #334).
    const outline = PARK_BOUNDARY.outline();
    ctx.save();
    ctx.beginPath();
    const [o0x, o0z] = outline[0] ?? [0, 0];
    const [os0, os1] = this.planeToCanvas(o0x, o0z);
    ctx.moveTo(os0, os1);
    for (let i = 1; i < outline.length; i += 1) {
      const [ox, oz] = outline[i] as readonly [number, number];
      const [opx, opy] = this.planeToCanvas(ox, oz);
      ctx.lineTo(opx, opy);
    }
    ctx.closePath();
    // A soft drop shadow under the whole island, so the lawn sits on the
    // paper the same way each object sits on the lawn.
    ctx.save();
    ctx.translate(0, Math.max(2, 0.12 * uiUnitPx()));
    ctx.fillStyle = 'rgba(58, 51, 64, 0.10)';
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = MAP_PALETTE.lawn;
    ctx.fill();
    ctx.strokeStyle = MAP_PALETTE.lawnEdge;
    ctx.lineWidth = Math.max(2, 0.14 * uiUnitPx());
    ctx.stroke();
    // Everything else is clipped to the lawn, so a path or a tree can never
    // spill onto the paper outside the park.
    ctx.clip();

    // --- the real trees, thinned to the biggest few -------------------------
    for (const tree of this.mapTrees()) {
      const [tx, ty] = this.planeToCanvas(tree.x, tree.z);
      drawIcon(ctx, 'tree', tx, ty, 1.5 * uiUnitPx(), MAP_PALETTE.lawnDeep);
    }

    // --- paths, rebuilt from the same control points the real path network
    // uses (world/pathGraph.ts), so this can never draw a path that has moved,
    // now as the reference's broad cream ribbons.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const route of ROUTES) this.strokeRoute(route);

    // --- the fountain plaza, a wider circle of the same paving --------------
    const [px, py] = this.planeToCanvas(PLAZA.x, PLAZA.z);
    ctx.fillStyle = MAP_PALETTE.path;
    ctx.beginPath();
    ctx.arc(px, py, PLAZA.radius * this.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = MAP_PALETTE.pathEdge;
    ctx.lineWidth = Math.max(1.5, 0.08 * uiUnitPx());
    ctx.stroke();

    // --- the train loop -----------------------------------------------------
    const trainRoute = this.deps.world.train.route;
    const trainPoints: [number, number][] = [];
    const trainProbe = new Vector3();
    for (let i = 0; i < 140; i += 1) {
      trainRoute.pointAt((i / 140) * trainRoute.length, trainProbe);
      trainPoints.push([trainProbe.x, trainProbe.z]);
    }
    this.strokeCurvePoints(trainPoints, true, MAP_PALETTE.grey, 1.8, [7, 6]);

    ctx.restore();
  }

  private renderThings(): void {
    const ctx = this.ctx;

    // --- every attraction: its own little picture, and its name -------------
    // Positions come from `parkMapContent.ts` and nowhere else, so what is
    // drawn here is exactly what `check:park-map` measures.
    // Two passes, and the order matters. Every picture is drawn first, then
    // every name on top — drawing each name straight after its own picture
    // let the *next* attraction's picture paint over the last one's name, so
    // "The Castle" read as "The C" behind the ball pit. Labels are also the
    // thing that must stay legible when the park is crowded, so they get the
    // last word on every pixel they need.
    const features = this.features();

    // A ride's real footprint, as a patch of worn grass under its picture.
    // The picture is a chunky storybook object and deliberately not to scale;
    // this is, so the ground the ride actually occupies is on the map even
    // where the icon over-covers or under-covers it.
    ctx.save();
    // Faint, not solid: this is a hint that the ride occupies ground, not a
    // shape competing with the picture standing on it. Drawn opaque it read
    // as a rendering glitch — a dark square with a ride sitting in it.
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = MAP_PALETTE.lawnDeep;
    for (const feature of features) {
      if (feature.kind !== 'anchor' && feature.kind !== 'castle') continue;
      const anchor = ANCHORS_BY_ID[feature.id as keyof typeof ANCHORS_BY_ID];
      if (!anchor) continue;
      const [ax, ay] = this.planeToCanvas(feature.x, feature.z);
      ctx.beginPath();
      if (anchor.footprint.kind === 'circle') {
        ctx.ellipse(ax, ay, anchor.footprint.radius * this.scale, anchor.footprint.radius * this.scale, 0, 0, Math.PI * 2);
      } else {
        // Square to the world, so turned with the map (`MapProjection.turn`):
        // the patch stays under the ground the ride stands on, and under the
        // finger `onBuildingGround` measures in world metres.
        const halfW = anchor.footprint.halfX * this.scale;
        const halfH = anchor.footprint.halfZ * this.scale;
        const radius = Math.min(halfW, halfH) * 0.35;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(this.projection.turn);
        if (ctx.roundRect) ctx.roundRect(-halfW, -halfH, halfW * 2, halfH * 2, radius);
        else ctx.rect(-halfW, -halfH, halfW * 2, halfH * 2);
        ctx.restore();
      }
      ctx.fill();
    }
    ctx.restore();

    const placed: { id: string; px: number; py: number; size: number; label: string }[] = [];
    // Counted, not assumed: how many features are actually on screen at this
    // zoom. `dataset.featureCount` reports this rather than the whole park, so
    // "11 of 16" zoomed out and "5 of 5" zoomed in are both honest — a
    // denominator that ignored the viewport would make every zoomed-in reading
    // look like a failure while the child could in fact read every name in
    // front of her. This is the number #359 is actually about.
    let visibleFeatures = 0;
    for (const feature of features) {
      const at = this.pictureAt(feature);
      const { fx, fy, size, box } = at;
      const { label } = this.featureCopy(feature);
      // Off-screen once zoomed in. Skipped entirely rather than drawn into the
      // void: an icon box outside the canvas can still block a label that
      // wanted to sit near the edge, so leaving them in would cost names for
      // pictures nobody can see.
      if (box.right < 0 || box.left > this.canvasCssWidth || box.bottom < 0 || box.top > this.canvasCssHeight) {
        continue;
      }
      visibleFeatures += 1;
      if (this.lifted) {
        if (at.picture) drawShadowUnder(ctx, fx, box.bottom, box.right - box.left);
        else drawGroundShadow(ctx, fx, fy, size);
      } else this.pictures.push({ id: feature.id, building: this.leavableOn(feature), silhouette: this.paintPictureAt(ctx, feature, at, true) });
      // Reserve the picture's own box, so a *later* name cannot be written
      // across it — labels used to test only against other labels, which is
      // why "The Castle" painted straight over the Ball Pit.
      // The picture's solid core only. A sprite's box is mostly air at the
      // corners, and reserving the whole of it starved the labels: measured at
      // 7 names of 14 on a desktop, worse than the bug being fixed.
      const boxW = box.right - box.left;
      const boxH = box.bottom - box.top;
      const core: LabelBox = {
        left: box.left + boxW * 0.2,
        right: box.right - boxW * 0.2,
        top: box.top + boxH * 0.08,
        bottom: box.bottom - boxH * 0.1,
      };
      this.iconBoxes.push(core);
      this.pictureBoxes.push(box);
      placed.push({ id: feature.id, px: fx, py: fy, size, label });
    }
    this.visibleFeatureCount = visibleFeatures;
    // Under the picture by preference, above it if that spot is taken, then
    // marching outward until the paper runs out — see `labelCandidates`. A
    // name that still cannot be placed is dropped rather than written over
    // something, and is reported by name in `dataset.missingLabels`.
    this.drawnLabelNames = [];
    this.missingLabelNames = [];
    this.labelled.clear();
    const placements: { placement: LabelPlacement; anchorX: number; anchorY: number }[] = [];
    for (const item of placed) {
      let placement: LabelPlacement | null = null;
      for (const [lx, ly] of this.labelCandidates(item)) {
        placement = this.placeLabel(item.label, lx, ly);
        if (placement) break;
      }
      if (placement) {
        placements.push({ placement, anchorX: item.px, anchorY: item.py });
        this.labelled.set(item.id, placement);
      }
      (placement ? this.drawnLabelNames : this.missingLabelNames).push(item.label);
    }
    // Every leader first, then every name — so no line can be stroked across a
    // finished name. See `placeLabel`.
    for (const { placement, anchorX, anchorY } of placements) {
      this.drawLabelLeader(placement, anchorX, anchorY);
    }
    if (!this.lifted) for (const { placement } of placements) this.paintLabel(placement);
  }

  /**
   * **Her marker, on the map as it stands.** Her own feet, or — inside a
   * building — its door, where she will be standing the moment she picks
   * somewhere (#789). Nothing at all from a place with no way into the park: a
   * marker there would be a guess.
   */
  private paintMarker(at: ParkStand | null): void {
    // Where she is going goes down first, so her own marker is always on top
    // of it when she arrives.
    const to = this.destinationDrawn;
    if (to) this.drawDestinationMarker(to.px, to.py);
    if (at) this.drawPlayerMarker(at.x, at.z, at.facing);
  }

  /** Where {@link paintMarker} is about to put her and her destination, for the names to keep clear of. */
  private placeMarker(at: ParkStand | null): void {
    this.markerBoxes.length = 0;
    const to = this.deps.destination?.() ?? null;
    this.destinationDrawn = null;
    if (to) {
      const [px, py] = this.planeToCanvas(to.x, to.z);
      this.destinationDrawn = { px, py };
      this.markerBoxes.push(boxRound(px, py, DESTINATION_RADIUS_PX));
    }
    this.markerDrawn = null;
    if (at) {
      const [px, py] = this.planeToCanvas(at.x, at.z);
      this.markerDrawn = { px, py, facing: at.facing };
      this.markerBoxes.push(boxRound(px, py, MARKER_RADIUS_PX));
    }
  }

  /**
   * **Somebody has moved: the map without the people, copied back, and everybody
   * where they are now.** Nothing is done for a move smaller than half a canvas
   * pixel or a turn too small to see, as most of the park is a long way across
   * a map.
   */
  private refreshPeople(at: ParkStand | null): void {
    const childrenMoved = this.children.follow(this.projection, this.currentView().zoom, performance.now(), false);
    if (childrenMoved || this.markerMoved(at)) this.compose(at);
  }

  private markerMoved(at: ParkStand | null): boolean {
    const was = this.markerDrawn;
    const to = this.deps.destination?.() ?? null;
    const wasTo = this.destinationDrawn;
    let destinationSame = !to && !wasTo;
    if (to && wasTo) {
      const [dx, dy] = this.planeToCanvas(to.x, to.z);
      destinationSame = Math.abs(dx - wasTo.px) < 0.5 && Math.abs(dy - wasTo.py) < 0.5;
    }
    if (!at && !was && destinationSame) return false;
    if (at && was && destinationSame) {
      const [px, py] = this.planeToCanvas(at.x, at.z);
      const turned = Math.abs(Math.atan2(Math.sin(at.facing - was.facing), Math.cos(at.facing - was.facing)));
      if (Math.abs(px - was.px) < 0.5 && Math.abs(py - was.py) < 0.5 && turned < 0.02) return false;
    }
    return true;
  }

  /**
   * Where a name may go, best spot first.
   *
   * Under the picture, then over it, then shouldered left and right — and then
   * the same six rungs again, stepped further and further out until the
   * candidates have reached the edge of the canvas.
   *
   * **The far rungs are how the map uses the paper it has.** The projection is
   * uniform (a metre across is a metre down, and it must stay that way or every
   * bearing on the map becomes a lie), so on a portrait phone the park is
   * width-limited and the canvas is left with large blank bands: measured at
   * 390x844, the park draws 380x336 px inside a 380x693 px canvas — **357 px,
   * 52% of the paper, empty**. There is no honest way to fill that with *park*
   * — filling the height would mean showing 92 m of a 190 m-wide park, so half
   * the park would be off the map at the default zoom, which is the opposite of
   * what a map is for. But there is an honest way to fill it with **names**,
   * which is the thing that was actually scarce: a name that has nowhere to sit
   * beside its picture goes out into the band, with a leader line back to the
   * picture it belongs to (see `placeLabel`).
   *
   * The ladder is generated rather than listed so its reach follows the canvas.
   * It used to be twelve hand-written positions stopping two steps out, which
   * on a portrait phone stopped well short of the empty band.
   */
  private labelCandidates(item: { px: number; py: number; size: number }): readonly (readonly [
    number,
    number,
  ])[] {
    const below = item.py + item.size * 0.46;
    const above = item.py - item.size * 0.44 - minTextPx() * 1.2;
    const shoulder = item.size * 0.55;
    const step = minTextPx() * 1.35;
    // Sideways as well as up and down, because which way the paper is spare
    // depends on the screen: a portrait phone leaves 357 px of band above and
    // below the park, and a landscape phone leaves 320 px to its left and
    // right (park drawn 306x270 in a 626x270 canvas). A ladder that only
    // marched vertically used the first and ignored the second.
    const sideStep = step * 1.6; // names are wider than they are tall
    // Enough rungs to cross the canvas from anywhere in it; `placeLabel` clamps
    // anything that overshoots, so an over-long ladder costs a few failed
    // collision tests and nothing else.
    const rungs = Math.max(2, Math.ceil(Math.max(this.canvasCssHeight / step, this.canvasCssWidth / sideStep)));
    const out: (readonly [number, number])[] = [];
    for (let rung = 0; rung <= rungs; rung += 1) {
      const drop = rung * step;
      const push = shoulder + rung * sideStep;
      out.push(
        [item.px, below + drop],
        [item.px, above - drop],
        [item.px - shoulder, below + drop],
        [item.px + shoulder, below + drop],
        [item.px - shoulder, above - drop],
        [item.px + shoulder, above - drop],
        // Level with the picture and pushed out to the side — the rung that
        // reaches a landscape phone's spare paper.
        [item.px - push, item.py - minTextPx() * 0.6],
        [item.px + push, item.py - minTextPx() * 0.6],
      );
    }
    return out;
  }

  /**
   * **A feature's picture, made from the model the park draws it with** — once,
   * the first time it is asked for, and kept (`modelIcon.ts`, `parkMapModels.ts`).
   * `null` for a feature with no model to picture, which is drawn from the
   * vector kit instead; a model that fails to render says so in the console
   * and falls back the same way, rather than leaving a hole in the map.
   */
  private modelPicture(feature: MapFeature): ModelIcon | null {
    const drawn = this.drawnPictures.get(feature.id);
    if (drawn) return drawn;
    return this.modelPictures.get(feature.id, () => {
      const started = performance.now();
      try {
        return mapPictureOf(this.deps.world, feature, this.deps.renderer, MAP_PICTURE_PX, (root) => this.batchedFor(root));
      } catch (error) {
        console.error(`Land of Good Places: the map could not draw ${feature.id} from its model`, error);
        return null;
      } finally {
        this.pictureMs += performance.now() - started;
      }
    });
  }

  /** The static batches of the graph `root` hangs in, walked once per graph. */
  private batchedFor(root: Object3D): BatchedSources {
    const top = BatchedSources.topOf(root);
    let batched = this.batchedByTop.get(top);
    if (!batched) {
      batched = new BatchedSources(top);
      this.batchedByTop.set(top, batched);
    }
    return batched;
  }

  /**
   * Where a feature's picture goes: centred on its spot, fitted inside its
   * drawing size with its own proportions kept — a tall castle stays tall, a
   * wide station stays wide.
   */
  private pictureAt(feature: MapFeature): PicturePlacement {
    const [fx, fy] = this.planeToCanvas(feature.x, feature.z);
    const size = featureIconPx(feature.kind, this.scale);
    const { halfWidth, halfHeight } = this.pictureReach(feature, this.scale);
    return {
      fx,
      fy,
      size,
      picture: this.modelPicture(feature),
      box: { left: fx - halfWidth, right: fx + halfWidth, top: fy - halfHeight, bottom: fy + halfHeight },
    };
  }

  /** How far a feature's picture reaches from its spot, with the map drawn at `scale`. */
  private pictureReach(feature: MapFeature, scale: number): { halfWidth: number; halfHeight: number } {
    const size = featureIconPx(feature.kind, scale);
    const picture = this.modelPicture(feature);
    const fit = picture ? size / Math.max(picture.canvas.width, picture.canvas.height) : 1;
    return { halfWidth: picture ? (picture.canvas.width * fit) / 2 : size / 2, halfHeight: picture ? (picture.canvas.height * fit) / 2 : size / 2 };
  }

  /**
   * **Paints a feature's picture at its place on the map**, into any context
   * drawn in the map's own CSS-pixel coordinates, and answers what it covers.
   * With `withShadow` false it is the thing alone, without the lawn's shadow
   * under it. The one painter of a picture: the map draws through it, and so
   * does `check:map-indoors`, which finds the points on a building's picture
   * by painting it alone.
   */
  paintFeature(ctx: CanvasRenderingContext2D, feature: MapFeature, withShadow = true): Silhouette {
    return this.paintPictureAt(ctx, feature, this.pictureAt(feature), withShadow);
  }

  private paintPictureAt(
    ctx: CanvasRenderingContext2D,
    feature: MapFeature,
    at: PicturePlacement,
    withShadow: boolean,
  ): Silhouette {
    if (!at.picture) {
      const { accent } = this.featureCopy(feature);
      if (withShadow) return drawIcon(ctx, iconKey(feature), at.fx, at.fy, at.size, accent);
      return recordSilhouette(ctx, (recording) => drawPicture(recording, iconKey(feature), at.fx, at.fy, at.size, accent));
    }
    const { left, right, top, bottom } = at.box;
    if (withShadow) drawShadowUnder(ctx, at.fx, bottom, right - left);
    ctx.save();
    // Drawn several times smaller than it was rendered: the browser's better
    // downscale, so a thin railing does not shimmer into dots.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    this.outlinedOf(at.picture).draw(ctx, left, top, right - left, bottom - top, mapIconLinePx());
    ctx.restore();
    return pictureSilhouette(at.picture, left, top, right - left, bottom - top);
  }

  private outlinedOf(picture: ModelIcon): OutlinedPicture {
    let outlined = this.outlinedPictures.get(picture);
    if (!outlined) this.outlinedPictures.set(picture, (outlined = new OutlinedPicture(picture.canvas)));
    return outlined;
  }

  /** The map's features for the park as it stands — see `parkMapContent.ts`. */
  private features(): readonly MapFeature[] {
    const fountain = this.deps.world.fountain;
    return parkMapFeatures({
      stations: this.deps.world.train.stations.map((station) => ({
        id: `station:${station.name}`,
        x: station.standX,
        z: station.standZ,
      })),
      fountain: { x: fountain.centre.x, z: fountain.centre.z },
      cruiserStation: this.deps.world.coaster.stationAt(),
      railRaceStation: this.deps.world.railRace.stationAt(),
      balloonDeck: this.deps.world.balloon ? { x: this.deps.world.balloon.site.x, z: this.deps.world.balloon.site.z } : null,
      picnicArea: this.deps.world.fireworks?.area.middle ?? null,
    });
  }

  /**
   * The biggest {@link MAP_TREE_COUNT} trees the park actually planted.
   *
   * Sorted by the radius the foliage scatter gave each one, so the map shows
   * the landmarks a child would steer by rather than every shrub. Real trees
   * throughout — the abandoned `stylized-map` branch scattered invented ones,
   * which is a picture of a park rather than a picture of *this* park.
   */
  private mapTrees(): readonly { readonly x: number; readonly z: number }[] {
    // Biggest first, but never two within `MAP_TREE_SPACING_M` of each other.
    // Taking the top 26 by radius alone was spatially biased: wherever the
    // scatter happened to roll big trees, the map grew a forest, and the rest
    // of the park was bare lawn (found in review of PR #353). Enforcing a
    // spacing spreads them over the park while still only ever drawing trees
    // the park really planted.
    const chosen: { readonly x: number; readonly z: number }[] = [];
    const bySize = [...this.deps.world.scenery.foliageOccluders].sort((a, b) => b.radius - a.radius);
    for (const tree of bySize) {
      if (chosen.length >= MAP_TREE_COUNT) break;
      const clear = chosen.every(
        (other) => Math.hypot(other.x - tree.x, other.z - tree.z) >= MAP_TREE_SPACING_M,
      );
      if (clear) chosen.push({ x: tree.x, z: tree.z });
    }
    return chosen;
  }

  /**
   * A feature's name and accent colour, from whichever module already owns
   * them — never restated here. The join is on `id`, so a renamed ride is
   * renamed on the map with no second edit. Only the map leaves off a leading
   * "The" (Jim, 27 December 2026: *"remove all "The" from the map"*).
   */
  private featureCopy(feature: MapFeature): { label: string; accent: string } {
    const { label, accent } = this.ownersCopy(feature);
    return { label: label.replace(/^the /i, ''), accent };
  }

  private ownersCopy(feature: MapFeature): { label: string; accent: string } {
    if (feature.kind === 'castle' || feature.kind === 'anchor') {
      const anchor = ANCHORS_BY_ID[feature.id as keyof typeof ANCHORS_BY_ID];
      if (anchor) return { label: anchor.signTitle, accent: hexToCss(anchor.accent) };
    }
    if (feature.kind === 'stall') {
      const stall = STALLS.find((candidate) => candidate.id === feature.id);
      if (stall) return { label: stall.title, accent: hexToCss(stall.accent) };
      const title = MAP_ONLY_TITLES[feature.id];
      if (title) return { label: title, accent: MAP_PALETTE.mustard };
    }
    // The Skyride, drawn on its station: it has no booth to borrow a title from
    // (Jim, 17 Dec 2026), and its station's sign says SKYRIDE — the one name a
    // child reads for it everywhere (Jim, 18 Dec 2026: "always call it Skyride").
    if (feature.kind === 'ride') {
      if (feature.id === 'railRace') return { label: 'Rail Race', accent: MAP_PALETTE.mustard };
      if (feature.id === 'hotAirBalloon') return { label: 'Hot Air Balloon', accent: MAP_PALETTE.mustard };
      if (feature.id === 'fireworks') return { label: 'Fireworks', accent: MAP_PALETTE.mustard };
      return { label: 'Skyride', accent: hexToCss(PALETTE.markerSky) };
    }
    if (feature.kind === 'station') {
      // `parkMapContent` carries the id it was handed; the name is after the
      // one colon it was built with.
      return { label: feature.id.slice('station:'.length), accent: MAP_PALETTE.grey };
    }
    if (feature.kind === 'fountain') return { label: 'Fountain', accent: MAP_PALETTE.water };
    if (feature.kind === 'gate') return { label: 'Gates', accent: MAP_PALETTE.stone };
    // The bus's own owned strings are its destination blind ("Land of Good
    // Places" — the park's name, useless as a caption on a map *of* the park)
    // and its route number, which is joined in here rather than restated.
    if (feature.kind === 'catBus') {
      return { label: `Cat Bus ${CAT_BUS_ROUTE_NUMBER}`, accent: MAP_PALETTE.mustard };
    }
    return { label: feature.id, accent: MAP_PALETTE.mustard };
  }

  private strokeRoute(route: RouteDefinition): void {
    // The one owner of the drawn shape — the map strokes what the park paves.
    const curve = routeCurve(route);
    const samples = Math.max(16, Math.round(curve.getLength() / 1.2));
    const points: [number, number][] = [];
    for (let i = 0; i <= samples; i += 1) {
      const t = i / samples;
      const p = curve.getPoint(t);
      points.push([p.x, p.z]);
    }
    // A broad cream ribbon with a soft edge under it — the reference's
    // connective tissue. Two strokes rather than a stroke-and-fill so the
    // ribbon keeps a constant width along the whole curve; the widths are the
    // route's own `width`, so a path the park paved wider is drawn wider.
    this.strokeCurvePoints(points, route.closed, MAP_PALETTE.pathEdge, route.width * 1.02);
    this.strokeCurvePoints(points, route.closed, MAP_PALETTE.path, route.width * 0.82);
  }

  private strokeCurvePoints(
    points: readonly (readonly [number, number])[],
    closed: boolean,
    colour: string,
    metreWidth: number,
    dash?: readonly number[],
  ): void {
    if (points.length < 2) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(1.5, metreWidth * this.scale);
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    const [firstX, firstZ] = points[0] ?? [0, 0];
    const [startX, startY] = this.planeToCanvas(firstX, firstZ);
    ctx.moveTo(startX, startY);
    for (const [x, z] of points.slice(1)) {
      const [px, py] = this.planeToCanvas(x, z);
      ctx.lineTo(px, py);
    }
    if (closed) ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * A place name under a pin.
   *
   * Two things changed here for GAME_DESIGN.md's TEXT RULE. The size is now
   * `minTextPx()` rather than 11px — and note the old font string named a CSS
   * custom property, which a canvas cannot resolve, so the whole declaration
   * was being rejected and these were painting at the 2D context's 10px
   * default. Second, at a readable size the names are wide enough to collide,
   * so a name that would land on top of one already drawn is dropped: its pin
   * and glyph are still there, and an unreadable pile of overlapping words
   * helps nobody. Draw order is therefore priority order — the big attractions
   * in `ANCHORS` are drawn before the smaller features.
   */
  /**
   * Where a name would go, if it fits — measured and reserved, not painted.
   *
   * Split from the painting (see {@link paintLabel}) so the outdoor map can do
   * **all** its placement first, then every leader line, then every name last.
   * Drawn in one pass instead, a later attraction's leader line was stroked
   * across an earlier attraction's finished name: measured on an 844x390
   * phone, The Spooky House's leader took the final "l" off "Space Ferris
   * Wheel". Text last means nothing can be drawn over it.
   *
   * Returns `null` when the name would land on top of something already there;
   * its picture is still drawn, and an unreadable pile of overlapping words
   * helps nobody. Draw order is priority order — the big attractions in
   * `ANCHORS` are placed before the smaller features.
   */
  private placeLabel(text: string, px: number, py: number): LabelPlacement | null {
    const ctx = this.ctx;
    ctx.save();
    const size = minTextPx();
    ctx.font = mapLabelFont(size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const lines = this.wrapLabel(text, size);
    const lineHeight = size * 1.15;
    const halfWidth = Math.max(...lines.map((line) => ctx.measureText(line).width)) / 2 + 2;
    const height = lineHeight * lines.length;
    ctx.restore();

    // Keep the whole name on the canvas. An attraction near the park's edge
    // sits near the canvas edge too, and a centred label then runs off the
    // side — "Sunny Side Halt" lost its last word this way.
    px = Math.min(
      Math.max(px, halfWidth + 2),
      Math.max(halfWidth + 2, this.canvasCssWidth - halfWidth - 2),
    );
    py = Math.min(Math.max(py, 0), Math.max(0, this.canvasCssHeight - height));

    const box: LabelBox = {
      left: px - halfWidth,
      right: px + halfWidth,
      top: py,
      bottom: py + height,
    };
    const collides = [...this.labelBoxes, ...this.iconBoxes].some(
      (other) =>
        box.left < other.right &&
        box.right > other.left &&
        box.top < other.bottom &&
        box.bottom > other.top,
    );
    if (collides) return null;
    this.labelBoxes.push(box);
    return { lines, px, py, size, lineHeight, box };
  }

  /**
   * A leader line from a picture to the name that had to go and sit out in the
   * spare paper, drawn only when the name is far enough away that which
   * picture it belongs to is not already obvious — a line under a name tucked
   * beneath its own icon is clutter.
   *
   * Stops at the **nearest point on the name's box**, so it never runs into
   * the words, and it is stroked before any text is painted.
   */
  private drawLabelLeader(placement: LabelPlacement, anchorX: number, anchorY: number): void {
    const { box, size } = placement;
    const nearX = Math.min(Math.max(anchorX, box.left), box.right);
    const nearY = Math.min(Math.max(anchorY, box.top), box.bottom);
    if (Math.hypot(nearX - anchorX, nearY - anchorY) <= size) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(3, 0.16 * uiUnitPx());
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    ctx.lineTo(nearX, nearY);
    ctx.stroke();
    ctx.strokeStyle = MAP_PALETTE.grey;
    ctx.lineWidth = Math.max(1.2, 0.06 * uiUnitPx());
    ctx.stroke();
    ctx.restore();
  }

  /** Paints a name that {@link placeLabel} already found room for. */
  private paintLabel(placement: LabelPlacement): void {
    paintMapName(this.ctx, placement.lines, placement.px, placement.py, placement.size, placement.lineHeight);
  }

  /**
   * Breaks a long name onto two lines when it is wide for the canvas.
   *
   * On a portrait phone the map is only ~325 px across, and "Space Ferris
   * Wheel" at the TEXT rule's minimum size is most of that — so laid out on
   * one line, most names overlapped something and were dropped, measured at 4
   * of 14 painted. Split at the space nearest the middle, a name is about half
   * as wide and fits beside its neighbours. Nothing is abbreviated: a
   * six-year-old gets the whole name either way, which is the point of Jim's
   * "(still labelled)".
   */
  private wrapLabel(text: string, size: number): readonly string[] {
    const ctx = this.ctx;
    const maxWidth = this.canvasCssWidth * 0.34;
    if (ctx.measureText(text).width <= maxWidth) return [text];
    const words = text.split(' ');
    if (words.length < 2) return [text];
    // The split closest to halfway, so neither line is a stray word.
    let best = 1;
    let bestGap = Infinity;
    for (let i = 1; i < words.length; i += 1) {
      const left = ctx.measureText(words.slice(0, i).join(' ')).width;
      const right = ctx.measureText(words.slice(i).join(' ')).width;
      const gap = Math.abs(left - right);
      if (gap < bestGap) {
        bestGap = gap;
        best = i;
      }
    }
    void size;
    return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
  }

  /**
   * The destination: the park's rainbow (`ART.rainbow`, the hop ring's and the
   * beacon's) as a ring of bands round a cream middle with a lemon dot — the
   * world's beacon seen from above.
   */
  private drawDestinationMarker(px: number, py: number): void {
    const ctx = this.ctx;
    const bands = ART.rainbow;
    const outer = 15;
    const inner = 8;
    const width = (outer - inner) / bands.length;
    ctx.save();
    ctx.translate(px, py);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 0, outer + 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = width + 0.6;
    for (let i = 0; i < bands.length; i += 1) {
      ctx.strokeStyle = hexToCss(bands[bands.length - 1 - i] ?? 0xffffff);
      ctx.beginPath();
      ctx.arc(0, 0, outer - width * (i + 0.5), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = hexToCss(PALETTE.blossomWhite);
    ctx.beginPath();
    ctx.arc(0, 0, inner, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hexToCss(PALETTE.markerLemon);
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawPlayerMarker(planeX: number, planeZ: number, facing: number): void {
    const [px, py] = this.planeToCanvas(planeX, planeZ);
    // Forward on the ground plane, matching the (sin, cos) convention every
    // yaw in this game uses (see `anchors.ts`'s `signYaw` doc) — and then onto
    // the page through the projection, a metre ahead of her, so it turns with
    // the map. `(dx, dz)` is that direction on the canvas, unit length.
    const [aheadX, aheadY] = this.planeToCanvas(planeX + Math.sin(facing), planeZ + Math.cos(facing));
    const ahead = Math.hypot(aheadX - px, aheadY - py) || 1;
    const dx = (aheadX - px) / ahead;
    const dz = (aheadY - py) / ahead;

    const ctx = this.ctx;
    ctx.save();
    ctx.translate(px, py);

    // A little cone of facing, so which way she is looking reads at a glance:
    // centred on the beak's own direction.
    const coneAngle = Math.atan2(dz, dx);
    ctx.fillStyle = 'rgba(255, 143, 192, 0.35)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 24, coneAngle - 0.5, coneAngle + 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = hexToCss(PLAYER_MARKER_COLOUR);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // A little beak pointing the way she is facing.
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(dx * 15, dz * 15);
    ctx.lineTo(dz * 5, -dx * 5);
    ctx.lineTo(-dz * 5, dx * 5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }
}
