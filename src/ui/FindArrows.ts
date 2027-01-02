import './findArrows.css';
import { Vector3 } from 'three';
import { box, dot, drawingSvg, INK, line, shape } from '../core/icons';
import { PALETTE } from '../core/palette';
import { kidLookOf } from '../entities/kidLook';
import { TargetFinder, type FindWays } from '../game/session/findTarget';
import { playerColourCss } from '../game/session/playerColours';
import type { PlayerSession } from '../game/session/PlayerSession';
import { sideOf } from '../game/views/angledRule';
import { clearOfHer, edgeSpot, placeInPicture, regionSpot, seenIn, wayOnScreen, type EdgeSpot } from '../game/views/findArrow';
import type { GameViews } from '../game/views/GameViews';
import type { ViewRect } from '../game/views/ViewLayout';
import { SPACE_GARDEN } from '../world/spaces';
import { INDOOR_UP, upAt } from '../world/terrain';
import { thingIcon, thingKey, type IconThing } from './thingIcon';

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/** A door standing open a crack, in the family of `core/icons.ts`: the same door the mouse's "go in" cursor has, without its arrow. */
const DOOR = drawingSvg(
  box(6, 2, 12.5, 20, 1.6, INK) + shape('M8 3.800 16.500 2.600v18.800L8 20.200z', hex(PALETTE.wood)) + line('M10.100 6.800 14.300 6.200v5l-4.200.4z', INK, 1) + dot(9.900, 13.200, 1),
);

/** The pointer: a fat arrowhead, in the colour of the child it points to. */
const pointer = (colour: string): string =>
  `<svg viewBox="0 0 15 11" aria-hidden="true" focusable="false"><path d="M1.500 1.300 13.500 5.500 1.500 9.700 4 5.500z" fill="${colour}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

/** She is in the picture inside this much of its half-width and half-height: the badge goes. Outside the whole of it, the badge comes. Between, it stays as it is. */
const SEEN_INSIDE = 0.9;
/** The badge is moved only when it has moved this far, pixels, or turned this far, radians. */
const MOVED_PX = 0.5;
const TURNED = (0.5 * Math.PI) / 180;
/** Room between the badge's ring and the edge of her half for its pointer and a little air, pixels, and how far over a door it sits. */
const EDGE_MARGIN = 24;
/** On an angled screen, the badge is at least this far from the middle of her part, where she and her name are, CSS px. */
const HER_ROOM = 150;
const OVER_DOOR = 56;
/** Straight down the screen, as a page turns things. */
const DOWN = Math.PI / 2;

interface Badge {
  readonly viewer: PlayerSession;
  readonly other: PlayerSession;
  readonly root: HTMLElement;
  readonly face: HTMLElement;
  readonly way: HTMLElement;
  readonly finder: TargetFinder;
  /** What the face was last drawn from, and whether her look may have changed since. */
  faceKey: string;
  faceStale: boolean;
  stopWatching: () => void;
  shown: boolean;
  /** It is sitting over a door that is in the picture. */
  over: boolean;
  kind: string;
  x: number;
  y: number;
  angle: number;
  /** Half the badge's side and the clear air, pixels: measured when the layout changes. */
  inset: number;
}

const _me = /* @__PURE__ */ new Vector3();
const _target = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();
const _right = /* @__PURE__ */ new Vector3();
const _upAxis = /* @__PURE__ */ new Vector3();
const _way = { x: 1, y: 0 };
const _at = { x: 0, y: 0 };
const _spot: EdgeSpot = { x: 0, y: 0, angle: 0 };
const _pane: { x: number; y: number; width: number; height: number } = { x: 0, y: 0, width: 1, height: 1 };

/**
 * **The way to the other child, at the edge of each half.** Jim, 1 Jan 2027:
 * *"Each half has an arrow at its edge towards the other player. Indoors the
 * arrow points at the door of the building she is in."*
 *
 * One badge in each player's pane: the other child's face (her own, as the
 * game draws her) ringed in her colour, with a pointer on the side it points
 * and a small door when it is a door she is pointed at. It sits where the
 * way to her leaves the picture, and fades away as she comes into it. A door
 * that is in the picture has the badge over it, pointing down at it.
 *
 * Made only with two players. Nothing is written to the page in a frame in
 * which the badge has not moved half a pixel or turned half a degree.
 */
export class FindArrows {
  private readonly badges: Badge[] = [];
  private readonly views: GameViews;
  private measuredAt = -1;

  /** `panes`: each player's pane, in the players' order. `ways`: what the park knows of its doors. */
  constructor(sessions: readonly PlayerSession[], panes: readonly HTMLElement[], views: GameViews, ways: FindWays) {
    this.views = views;
    for (const viewer of sessions) {
      const other = sessions.find((one) => one !== viewer);
      const pane = panes[viewer.index];
      if (!other || !pane) continue;
      const root = document.createElement('div');
      root.className = 'find-arrow';
      root.setAttribute('aria-hidden', 'true');
      root.dataset.show = 'false';
      root.style.setProperty('--find-colour', playerColourCss(other.index));
      const way = document.createElement('div');
      way.className = 'find-arrow__way';
      way.innerHTML = pointer(playerColourCss(other.index));
      const face = document.createElement('div');
      face.className = 'find-arrow__face';
      const door = document.createElement('div');
      door.className = 'find-arrow__door';
      door.innerHTML = DOOR;
      root.append(way, face, door);
      // Under everything else in her pane: her own shut iris covers it.
      pane.prepend(root);
      const badge: Badge = {
        viewer,
        other,
        root,
        face,
        way,
        finder: new TargetFinder(ways),
        faceKey: '',
        faceStale: true,
        stopWatching: () => undefined,
        shown: false,
        over: false,
        kind: '',
        x: NaN,
        y: NaN,
        angle: NaN,
        inset: 42,
      };
      // The store tells a new listener at once: only after the badge is made.
      badge.stopWatching = other.profile.store.subscribe(() => (badge.faceStale = true));
      this.badges.push(badge);
    }
  }

  /**
   * Once a frame, after every follow camera has moved. `covered(index)`:
   * something is over player `index`'s picture (her own iris, or the whole
   * screen's), so there is nothing to point out.
   */
  update(covered: (index: number) => boolean): void {
    const { views } = this;
    const measure = views.revision !== this.measuredAt;
    this.measuredAt = views.revision;
    for (const badge of this.badges) {
      const { viewer, other } = badge;
      if (badge.faceStale) this.drawFace(badge);
      const view = views.split ? viewer.view : null;
      const target = view && !covered(viewer.index) ? badge.finder.find(viewer, other) : null;
      if (!view || !target) {
        this.show(badge, false);
        continue;
      }
      if (measure) badge.inset = badge.root.offsetWidth / 2 + EDGE_MARGIN;
      const camera = view.camera;
      camera.updateMatrixWorld();
      _target.set(target.x, target.y, target.z);
      const door = target.kind === 'door';
      // In the picture: gone for the other child (she can be seen), over it for a door.
      // Each way only well past the edge, so that a child walking along it does not make the badge blink.
      const edge = (door ? !badge.over : badge.shown) ? 1 - SEEN_INSIDE : 0;
      const rect = view.rect;
      // On an angled screen her picture is laid over the whole of it and her pane is only her corner: in her picture means on her side of the line.
      const angle = views.angled;
      const part = angle ? views.panes.views[viewer.index]! : rect;
      const inside = seenIn(camera, _target, edge, edge) && (!angle || (placeInPicture(camera, _target, rect.width, rect.height, _at) && views.holds(viewer.index, _at.x, _at.y)));
      badge.over = inside && door;
      if (inside && !door) {
        this.show(badge, false);
        continue;
      }
      _pane.width = rect.width;
      _pane.height = rect.height;
      // The badge is in her pane: placed from the pane's own corner.
      const left = rect.x - part.x;
      const top = rect.y - part.y; // flat-ok: pixels on the screen.
      if (inside && placeInPicture(camera, _target, rect.width, rect.height, _at)) {
        this.move(badge, left + clamp(_at.x, badge.inset, rect.width - badge.inset), top + clamp(_at.y - OVER_DOOR, badge.inset, rect.height - badge.inset), DOWN);
      } else if (angle) {
        const { position } = viewer.player;
        _me.set(position.x, position.y + 1, position.z);
        if (viewer.space === SPACE_GARDEN) upAt(position.x, position.y, position.z, _up);
        else _up.copy(INDOOR_UP);
        _right.setFromMatrixColumn(camera.matrixWorld, 0);
        _upAxis.setFromMatrixColumn(camera.matrixWorld, 1);
        wayOnScreen(_me, _target, _up, _right, _upAxis, _way);
        // Where the way to her leaves this child's own part: at the line between them, or the screen's edge.
        const { middle } = angle.regions[viewer.index]!;
        const out = viewer.index === 0 ? 1 : -1;
        const toLine = -out * sideOf(middle.x, middle.y, rect.width, rect.height, angle.angle);
        regionSpot(_way.x, _way.y, middle.x, middle.y, rect.width, rect.height, toLine, out * Math.cos(angle.angle), out * Math.sin(angle.angle), badge.inset, _spot);
        clearOfHer(_spot, middle.x, middle.y, -Math.sin(angle.angle), Math.cos(angle.angle), HER_ROOM);
        this.move(badge, left + _spot.x, top + _spot.y, _spot.angle);
      } else {
        const { position } = viewer.player;
        _me.set(position.x, position.y + 1, position.z);
        if (viewer.space === SPACE_GARDEN) upAt(position.x, position.y, position.z, _up);
        else _up.copy(INDOOR_UP);
        _right.setFromMatrixColumn(camera.matrixWorld, 0);
        _upAxis.setFromMatrixColumn(camera.matrixWorld, 1);
        // The same place keeps the way it last pointed.
        wayOnScreen(_me, _target, _up, _right, _upAxis, _way);
        edgeSpot(_way.x, _way.y, _pane as ViewRect, badge.inset, _spot);
        this.move(badge, _spot.x, _spot.y, _spot.angle);
      }
      if (badge.kind !== target.kind) {
        badge.kind = target.kind;
        badge.root.dataset.kind = target.kind;
      }
      this.show(badge, true);
    }
  }

  dispose(): void {
    for (const badge of this.badges) {
      badge.stopWatching();
      badge.root.remove();
    }
    this.badges.length = 0;
  }

  private show(badge: Badge, shown: boolean): void {
    if (badge.shown === shown) return;
    badge.shown = shown;
    badge.root.dataset.show = String(shown);
  }

  private move(badge: Badge, x: number, y: number, angle: number): void {
    if (!(Math.abs(x - badge.x) < MOVED_PX && Math.abs(y - badge.y) < MOVED_PX)) {
      badge.x = x;
      badge.y = y;
      badge.root.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
    if (!(Math.abs(turn(angle - badge.angle)) < TURNED)) {
      badge.angle = angle;
      badge.way.style.transform = `rotate(${angle.toFixed(4)}rad)`;
    }
  }

  /** The other child's face, as she looks now: made again only when her look has changed. */
  private drawFace(badge: Badge): void {
    badge.faceStale = false;
    const thing: IconThing = { kind: 'kid', look: kidLookOf(badge.other.profile.store.get()) };
    const key = thingKey(thing);
    if (key === badge.faceKey) return;
    badge.faceKey = key;
    badge.face.replaceChildren(thingIcon(thing, 'kid', 'big'));
  }
}

const clamp = (value: number, least: number, most: number): number => Math.min(Math.max(least, most), Math.max(least, value));

/** An angle's difference brought into -π..π. */
function turn(angle: number): number {
  return angle - Math.round(angle / (2 * Math.PI)) * 2 * Math.PI;
}
