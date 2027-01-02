import { Matrix4, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { TapPoint } from '../../src/core/input/PointerControls';
import type { TapDestination } from '../../src/entities/TapNavigator';
import { doorEntered, doorPointedAt, doorWalk, DOOR_HEIGHT, DOOR_SLACK, type ClickDoor } from '../../src/game/pointer/clickDoors';
import {
  cursorForZone,
  newClickIntent,
  performClick,
  resolveClick,
  type AnywherePress,
  type ClickDeps,
  type ClickDoes,
  type CursorKind,
} from '../../src/game/pointer/clickIntent';
import { BADGED_SCALE, CURSOR_PX, CURSORS, cursorHotSpot, cursorProperty, cursorSheet, cursorSvg, cursorValue, DRAWN_CURSORS, MouseCursor, PARK_CURSORS, playerBadge } from '../../src/game/pointer/cursors';
import { ASK_EVERY_MS, ASK_STILL_MS, HoverIntent } from '../../src/game/pointer/HoverIntent';
import type { InteractZone, ZoneAction } from '../../src/world/interact';
import type { PortalBand } from '../../src/world/tapSpacing';

/**
 * **The mouse's cursor says what a click will do** (Jim, 1 Jan 2027), so the
 * two must be one decision. This holds them together on a park made of
 * switches: each thing a press can do is a flag on {@link Park}, and every
 * doing is written down in `did`.
 */
const zone = (id: string, label: string, more: Partial<ZoneAction> & { verb?: string } = {}): InteractZone => {
  const { verb, ...action } = more;
  return {
    id,
    label: id,
    x: 0,
    y: 0,
    z: 0,
    pickRadius: 1,
    standX: 0,
    standZ: 0,
    ...(verb === undefined ? {} : { verb }),
    actions: () => [{ id: 'primary', label, run: () => {}, ...action }],
  } as InteractZone;
};

const band = (centreX: number, centreZ: number, more: Partial<PortalBand> = {}): PortalBand => ({
  what: 'a door',
  centreX,
  centreZ,
  halfAlong: 0.5,
  halfAcross: 1,
  yaw: 0,
  y: 0,
  ...more,
});

/** A door in the park at (20, 0), its band a metre deep and two wide, on ground at height 0. */
const PARK_DOOR: ClickDoor = { band: band(20, 0), outdoors: true, floorY: 0 };

class Park {
  ignored = false;
  anywhere: AnywherePress | null = null;
  remote: { pointing: boolean } | null = null;
  parachuting = false;
  /** Where the ground under the mouse is, or null for none. */
  ground: { x: number; y: number; z: number; kind?: 'fly'; reach?: number; through?: true } | null = { x: 3, y: 0, z: 4 };
  /** What the mouse is on. */
  thing: InteractZone | null = null;
  pet: string | null = null;
  slide: Vector3 | null = null;
  riding = false;
  /** Where she stands: in front of the park's door, ten metres back from it. */
  her = new Vector3(20, 0, -10);
  doors: ClickDoor[] = [PARK_DOOR];
  /** The ray through the mouse. Straight down on the origin unless a test aims it. */
  // flat-ok: a stand-in mouse ray over a stand-in flat world; the test has no planet.
  ray = new Ray(new Vector3(0, 50, 0), new Vector3(0, -1, 0));
  hidden = false;
  /** Does her route map reach the doorway. */
  reachable = true;
  readonly did: string[] = [];
  /** How many times the ground was looked for: the dear part. */
  picks = 0;

  readonly deps: ClickDeps = {
    ignored: () => this.ignored,
    anywhere: () => this.anywhere,
    doAnywhere: (which) => void this.did.push(`anywhere ${which}`),
    remote: () => (this.remote ? { pointing: () => this.remote?.pointing === true, tap: () => void this.did.push('remote tap') } : null),
    parachuting: () => this.parachuting,
    parachuteSpot: (_point, out) => {
      if (this.ground) out.set(this.ground.x, this.ground.y, this.ground.z);
      return this.ground !== null;
    },
    steerParachute: (x, z) => void this.did.push(`steer ${x},${z}`),
    zoneClicked: () => this.thing,
    zoneHovered: () => this.thing,
    zoneTapped: () => this.thing,
    primaryOf: (of) => of.actions?.()[0] ?? null,
    clickZone: (on) => void this.did.push(`click ${on?.id ?? 'nothing'}`),
    tapZone: (on) => void this.did.push(`select ${on?.id ?? 'nothing'}`),
    petAt: () => this.pet,
    putAway: (uid) => void this.did.push(`put away ${uid}`),
    slideTop: () => this.slide,
    takesTaps: () => !this.riding,
    tapDestination: (_point, out: TapDestination) => {
      this.picks += 1;
      if (!this.ground) return false;
      out.kind = this.ground.kind ?? 'walk';
      out.x = this.ground.x;
      out.y = this.ground.y;
      out.z = this.ground.z;
      out.reach = this.ground.reach ?? 50;
      out.through = this.ground.through === true;
      return true;
    },
    walkTap: () => void this.did.push('tap'),
    walkTo: (x, y, z) => void this.did.push(`walk to ${x},${y},${z}`),
    aimAt: () => void this.did.push('aim'),
    doors: () => this.doors,
    ray: () => this.ray,
    hides: () => this.hidden,
    canWalkTo: () => this.reachable,
    her: () => this.her,
    furthest: 90,
    pressed: (always) => void this.did.push(always ? 'pressed' : 'pressed unless a ride has the picture'),
  };

  /** The mouse resting at the middle of her picture. */
  hover(ndcX = 0, ndcY = 0): { does: ClickDoes; cursor: CursorKind; spot: boolean } {
    const { does, cursor, spot } = resolveClick(this.deps, { owner: 0, ndcX, ndcY }, true, newClickIntent());
    return { does, cursor, spot };
  }

  /** A press there, resolved and done, as `Game`'s tap handler does it. */
  press(mouse = true, ndcX = 0, ndcY = 0): ClickDoes {
    const point: TapPoint = { owner: 0, ndcX, ndcY, doubleTap: false, ...(mouse ? { mouse: true } : {}) };
    const intent = resolveClick(this.deps, point, false, newClickIntent());
    performClick(this.deps, point, intent);
    return intent.does;
  }
}

/** The mouse over the park's door as it is drawn, a metre up it, from in front and above. */
function aimAtDoor(park: Park): void {
  park.ray = new Ray(new Vector3(20, 11, -10), new Vector3(0, -1, 1).normalize());
  // The ray goes on through the door and lands on the porch floor behind it.
  park.ground = { x: 20, y: 0, z: 1, reach: Math.hypot(11, 11) };
}

interface Case {
  readonly what: string;
  set(park: Park): void;
  readonly does: ClickDoes;
  readonly cursor: CursorKind;
  readonly spot?: true;
  /** What a click of the mouse there does, in the order it does it. */
  readonly did: readonly string[];
}

const CASES: readonly Case[] = [
  { what: 'open ground', set: () => {}, does: 'walk', cursor: 'walk', spot: true, did: ['click nothing', 'tap'] },
  { what: 'the sky, or a roof she cannot reach', set: (park) => (park.ground = null), does: 'nothing', cursor: 'none', did: ['click nothing', 'tap'] },
  { what: 'somewhere to fly to', set: (park) => (park.ground = { x: 1, y: 9, z: 1, kind: 'fly' }), does: 'fly', cursor: 'walk', spot: true, did: ['click nothing', 'tap'] },
  { what: 'ground in a doorway', set: (park) => (park.ground = { x: 20.4, y: 0, z: 0.3 }), does: 'door', cursor: 'door', did: ['click nothing', `walk to 20,0,${DOOR_SLACK - 0.5}`] },
  { what: 'a door as it is drawn', set: aimAtDoor, does: 'door', cursor: 'door', did: ['click nothing', `walk to 20,0,${DOOR_SLACK - 0.5}`] },
  { what: "the floor of a room's way out", set: (park) => (park.ground = { x: 600, y: 0, z: 627, through: true }), does: 'door', cursor: 'door', did: ['click nothing', 'tap'] },
  {
    what: 'the floor of a doorway indoors',
    set: (park) => {
      park.doors = [{ band: band(3, 4), outdoors: false, floorY: 0 }];
    },
    does: 'door',
    cursor: 'door',
    did: ['click nothing', 'tap'],
  },
  { what: 'a stall', set: (park) => (park.thing = zone('stall:chips', 'Get some chips!', { glyph: 'chips' })), does: 'zone', cursor: 'use', did: ['click stall:chips', 'pressed'] },
  { what: 'somebody to talk to', set: (park) => (park.thing = zone('grownUp', 'Ask them along', { glyph: 'kid' })), does: 'zone', cursor: 'talk', did: ['click grownUp', 'pressed'] },
  { what: 'a ride', set: (park) => (park.thing = zone('railRace:platform', 'The Rail Race!', { glyph: 'cart' })), does: 'zone', cursor: 'ride', did: ['click railRace:platform', 'pressed'] },
  { what: 'a house to go into', set: (park) => (park.thing = zone('stall:keebHouse', 'Come in!', { glyph: 'house' })), does: 'zone', cursor: 'door', did: ['click stall:keebHouse', 'pressed'] },
  { what: 'one of her pets', set: (park) => (park.pet = 'pet-7'), does: 'pet', cursor: 'use', did: ['click nothing', 'put away pet-7', 'pressed unless a ride has the picture'] },
  { what: 'the slide on the castle roof', set: (park) => (park.slide = new Vector3(5, 12, 6)), does: 'slide', cursor: 'walk', spot: true, did: ['click nothing', 'walk to 5,12,6'] },
  { what: 'the park, from a ride', set: (park) => (park.riding = true), does: 'busy', cursor: 'plain', did: ['click nothing', 'tap'] },
  { what: 'anywhere, asleep', set: (park) => (park.anywhere = 'wake'), does: 'wake', cursor: 'getUp', did: ['anywhere wake'] },
  { what: 'anywhere, up a tree', set: (park) => (park.anywhere = 'comeDown'), does: 'comeDown', cursor: 'comeDown', did: ['anywhere comeDown'] },
  { what: 'anywhere, in a close-up', set: (park) => (park.anywhere = 'skip'), does: 'skip', cursor: 'skip', did: ['anywhere skip'] },
  { what: 'a button of the telly remote', set: (park) => (park.remote = { pointing: true }), does: 'remote', cursor: 'use', did: ['remote tap'] },
  { what: 'the telly picture', set: (park) => (park.remote = { pointing: false }), does: 'remoteNothing', cursor: 'plain', did: ['remote tap'] },
  { what: 'the park, under a parachute', set: (park) => (park.parachuting = true), does: 'steer', cursor: 'steer', did: ['steer 3,4'] },
  {
    what: 'nothing, under a parachute',
    set: (park) => {
      park.parachuting = true;
      park.ground = null;
    },
    does: 'steerNothing',
    cursor: 'none',
    did: [],
  },
  { what: 'anything, with an invite up', set: (park) => (park.ignored = true), does: 'ignored', cursor: 'none', did: [] },
];

describe('what a click would do', () => {
  for (const { what, set, does, cursor, spot, did } of CASES) {
    it(`the mouse on ${what}: the cursor is "${cursor}", and the click does that`, () => {
      const park = new Park();
      set(park);
      expect(park.hover()).toEqual({ does, cursor, spot: spot === true });
      expect(park.did).toEqual([]); // asking did nothing
      expect(park.press()).toBe(does);
      expect(park.did).toEqual(did);
    });
  }

  it('the first that applies is the one: asleep over a stall, a click wakes her', () => {
    const park = new Park();
    park.thing = zone('stall:chips', 'Get some chips!');
    park.anywhere = 'wake';
    expect(park.hover().cursor).toBe('getUp');
    park.press();
    expect(park.did).toEqual(['anywhere wake']);
  });

  it('a thing beats the ground under it, a door behind it and a pet on it', () => {
    const park = new Park();
    aimAtDoor(park);
    park.pet = 'pet-7';
    park.thing = zone('stall:chips', 'Get some chips!');
    expect(park.hover().does).toBe('zone');
  });

  it('a finger on a thing selects it and walks nowhere; on nothing, it walks', () => {
    const park = new Park();
    park.thing = zone('stall:chips', 'Get some chips!');
    expect(park.press(false)).toBe('select');
    expect(park.did).toEqual(['select stall:chips', 'aim', 'pressed unless a ride has the picture']);
    park.did.length = 0;
    park.thing = null;
    expect(park.press(false)).toBe('walk');
    expect(park.did).toEqual(['select nothing', 'tap']);
  });

  it('a finger on a pet puts it away before anything is selected', () => {
    const park = new Park();
    park.thing = zone('stall:chips', 'Get some chips!');
    park.pet = 'pet-7';
    expect(park.press(false)).toBe('pet');
    expect(park.did).toEqual(['put away pet-7', 'pressed unless a ride has the picture']);
  });
});

describe("the other player's half", () => {
  for (const [ndcX, ndcY] of [
    [1.4, 0],
    [-1.01, 0.2],
    [0, 1.8],
    [0.3, -1.2],
  ] as const) {
    it(`the mouse at ${ndcX}, ${ndcY} of her own picture: "no action", no spot, and a click does nothing`, () => {
      const park = new Park();
      park.thing = zone('stall:chips', 'Get some chips!');
      expect(park.hover(ndcX, ndcY)).toEqual({ does: 'otherView', cursor: 'none', spot: false });
      expect(park.press(true, ndcX, ndcY)).toBe('otherView');
      expect(park.did).toEqual([]);
      expect(park.picks).toBe(0);
    });
  }

  it('the very edge of her own picture is still hers', () => {
    expect(new Park().hover(1, -1).does).toBe('walk');
  });
});

describe('a door', () => {
  it('the ground in its band is the door; the ground beside it is not', () => {
    expect(doorEntered([PARK_DOOR], 20.9, -0.4)).toBe(PARK_DOOR);
    expect(doorEntered([PARK_DOOR], 21.1, 0)).toBeNull();
    expect(doorEntered([PARK_DOOR], 20, 0.6)).toBeNull();
  });

  it('a band turned a quarter is as deep across as it was along', () => {
    const turned: ClickDoor = { band: band(0, 0, { yaw: Math.PI / 2, halfAlong: 2, halfAcross: 0.5 }), outdoors: true, floorY: 0 };
    expect(doorEntered([turned], 1.9, 0)).toBe(turned);
    expect(doorEntered([turned], 0, 1.9)).toBeNull();
  });

  it('pointed at as drawn: the ray through the doorway, met where it comes in', () => {
    const ray = new Ray(new Vector3(20, 11, -10), new Vector3(0, -1, 1).normalize());
    const met = doorPointedAt([PARK_DOOR], ray, Infinity);
    expect(met?.band).toBe(PARK_DOOR.band);
    // In through the front of the doorway, half a metre out from its middle and 1.5 m up.
    expect(met?.near).toBeCloseTo(9.5 * Math.SQRT2, 6);
    expect(1.5).toBeLessThan(DOOR_HEIGHT);
  });

  it('not over its top, not beside it, not from ground in front of it, and not a door indoors', () => {
    const slope = new Vector3(0, -1, 1).normalize();
    expect(doorPointedAt([PARK_DOOR], new Ray(new Vector3(20, 11, -7), slope), Infinity)).toBeNull();
    expect(doorPointedAt([PARK_DOOR], new Ray(new Vector3(21.2, 11, -10), slope), Infinity)).toBeNull();
    expect(doorPointedAt([PARK_DOOR], new Ray(new Vector3(20, 11, -10), slope), 5)).toBeNull();
    expect(doorPointedAt([{ ...PARK_DOOR, outdoors: false }], new Ray(new Vector3(20, 11, -10), slope), Infinity)).toBeNull();
  });

  it('she is walked far enough into its band that she cannot stop short of it, from whichever side she comes', () => {
    const at = new Vector3();
    // A metre deep: what it lacks of an arrival's slack, past its middle.
    doorWalk(PARK_DOOR, 20, -10, at);
    expect(at.toArray()).toEqual([20, 0, DOOR_SLACK - 0.5]);
    expect(at.z - DOOR_SLACK).toBeGreaterThanOrEqual(-0.5);
    doorWalk(PARK_DOOR, 23, 6, at);
    expect(at.toArray()).toEqual([20, 0, 0.5 - DOOR_SLACK]);
    // A deep band: its middle, and no further.
    doorWalk({ band: band(20, 0, { halfAlong: 1.35 }), floorY: 3 }, 20, -10, at);
    expect(at.toArray()).toEqual([20, 3, 0]);
    // A band turned an eighth: along its own axis.
    doorWalk({ band: band(0, 0, { yaw: Math.PI / 4, halfAlong: 0.3 }), floorY: 2 }, -5, -5, at);
    expect(at.x).toBeCloseTo((DOOR_SLACK - 0.3) * Math.SQRT1_2, 9);
    expect(at.z).toBeCloseTo((DOOR_SLACK - 0.3) * Math.SQRT1_2, 9);
  });

  it('a door hidden behind its own building is not pointed at, and one too far to walk to is not', () => {
    const park = new Park();
    aimAtDoor(park);
    park.hidden = true;
    expect(park.hover().does).toBe('walk');
    park.hidden = false;
    park.her = new Vector3(20, 0, -100);
    expect(park.hover().does).toBe('walk');
  });

  it('a doorway her route map does not reach is not a door: the click would leave her at its step', () => {
    const park = new Park();
    aimAtDoor(park);
    park.reachable = false;
    expect(park.hover()).toEqual({ does: 'walk', cursor: 'walk', spot: true });
    expect(park.press()).toBe('walk');
    expect(park.did).toEqual(['click nothing', 'tap']);
  });
});

describe('which cursor a thing gets', () => {
  const cases: readonly [string, string, Partial<ZoneAction> & { verb?: string }, CursorKind][] = [
    ['stall:keebHouse', 'Come in!', { glyph: 'house' }, 'door'],
    ['suite-door', 'Go in — this is yours!', { glyph: 'star' }, 'door'],
    ['grownUp', 'Ask them along', { glyph: 'kid' }, 'talk'],
    ['owl', 'Talk', {}, 'talk'],
    ['dragon', 'Say hi', {}, 'talk'],
    ['desk', 'Check in here!', { glyph: 'key' }, 'talk'],
    ['lift-0', 'Call the lift', { glyph: 'lift' }, 'ride'],
    ['stall:dodgems', 'Dodgems!', { glyph: 'car' }, 'ride'],
    ['stall:spaceFerrisWheel', 'Space Ferris Wheel', { glyph: 'ferris' }, 'ride'],
    ['hotAirBalloon-basket', 'Ride Balloon', { glyph: 'balloon', verb: 'Ride' }, 'ride'],
    ['flower:12', 'Pick the flower!', { glyph: 'flower' }, 'use'],
    ['shop-toy', 'See the toys!', { glyph: 'bag' }, 'use'],
    ['tree-3', 'Climb the tree!', { glyph: 'tree' }, 'use'],
    ['toilets', 'Use the toilet', { glyph: 'toilet' }, 'use'],
    ['wildPet:axolotl', 'Invite to join', { glyph: 'paw' }, 'use'],
  ];
  for (const [id, label, more, cursor] of cases) {
    it(`${id}, "${label}": ${cursor}`, () => {
      const of = zone(id, label, more);
      expect(cursorForZone(of, of.actions?.()[0] ?? null)).toBe(cursor);
    });
  }
});

describe('the cursor on the canvas', () => {
  /** A canvas that counts what is written to its `data-click`. */
  const canvas = (): { dataset: { click?: string }; writes: number } => {
    const held: { click?: string } = {};
    const counted = {
      writes: 0,
      dataset: new Proxy(held, {
        set(target, key, value) {
          counted.writes += 1;
          return Reflect.set(target, key, value);
        },
        deleteProperty(target, key) {
          counted.writes += 1;
          return Reflect.deleteProperty(target, key);
        },
      }),
    };
    return counted;
  };

  it('is written when the answer changes and not when it is the same', () => {
    const target = canvas();
    const cursor = new MouseCursor(target);
    for (let frame = 0; frame < 500; frame += 1) cursor.show('walk');
    expect(target.writes).toBe(1);
    expect(target.dataset.click).toBe('walk');
    for (let frame = 0; frame < 500; frame += 1) cursor.show('door');
    expect(target.writes).toBe(2);
    cursor.show('plain');
    cursor.show('plain');
    expect(target.writes).toBe(3);
    expect('click' in target.dataset).toBe(false);
  });

  it('a plain cursor from the start writes nothing', () => {
    const target = canvas();
    new MouseCursor(target).show('plain');
    expect(target.writes).toBe(0);
  });

  it('every cursor there is has a drawing, no bigger than a browser will draw, and points inside itself', () => {
    expect([...DRAWN_CURSORS].sort()).toEqual(['aim', 'arrow', 'comeDown', 'door', 'getUp', 'grab', 'grabbing', 'none', 'press', 'ride', 'skip', 'steer', 'talk', 'text', 'use', 'walk']);
    expect(CURSOR_PX).toBeLessThanOrEqual(32);
    for (const kind of DRAWN_CURSORS) {
      expect(cursorSvg(kind)).toContain(`width="${CURSOR_PX}" height="${CURSOR_PX}"`);
      const [x, y] = cursorHotSpot(kind);
      expect(x).toBeLessThan(CURSOR_PX);
      expect(y).toBeLessThan(CURSOR_PX);
    }
  });

  it('every cursor the park can ask for is one the sheet has a rule for', () => {
    const asked: Exclude<CursorKind, 'plain'>[] = ['none', 'walk', 'door', 'talk', 'use', 'ride', 'getUp', 'comeDown', 'skip', 'steer'];
    expect([...PARK_CURSORS].sort()).toEqual([...asked].sort());
    const css = cursorSheet('canvas#game-canvas', {});
    for (const kind of asked) expect(css).toContain(`canvas#game-canvas[data-click='${kind}']{cursor:${cursorValue(kind)};}`);
  });

  it('a cursor is one custom property, with the browser\u2019s own behind it', () => {
    expect(cursorProperty('press')).toBe('--cursor-press');
    expect(cursorProperty('comeDown')).toBe('--cursor-come-down');
    expect(cursorValue('press')).toBe('var(--cursor-press,pointer)');
    expect(cursorValue('arrow')).toBe('var(--cursor-arrow,default)');
    expect(cursorValue('text')).toBe('var(--cursor-text,text)');
    expect(cursorValue('none')).toBe('var(--cursor-none,not-allowed)');
    expect(cursorValue('walk')).toBe('var(--cursor-walk,default)');
  });

  it('the sheet: a picture at two sizes with its hot spot, one size where the browser takes no image-set, nothing for one not drawn', () => {
    const pictures = { walk: { one: 'data:one', two: 'data:two' }, press: { any: 'data:svg' } };
    const css = cursorSheet('canvas#game-canvas', pictures);
    expect(css).toContain('--cursor-walk:image-set(url("data:one") 1x,url("data:two") 2x) 2 2,default;');
    expect(css).toContain('--cursor-press:url("data:svg") 14 5,pointer;');
    expect(css).not.toContain('--cursor-door:');
    expect(cursorSheet('canvas#game-canvas', pictures, false)).toContain('--cursor-walk:url("data:one") 2 2,default;');
    expect(CURSORS.none.hotSpot).toEqual([16, 16]);
  });

  it('with a tag under it a cursor is drawn smaller about its hot spot, so it points at the same place', () => {
    for (const kind of DRAWN_CURSORS) {
      const [x, y] = cursorHotSpot(kind);
      expect(cursorSvg(kind, 32, true)).toContain(`<g transform="translate(${x} ${y}) scale(${BADGED_SCALE}) translate(${-x} ${-y})">`);
      expect(cursorSvg(kind, 32, false)).not.toContain(`scale(${BADGED_SCALE})`);
    }
    expect(playerBadge(0).text).toBe('P1');
    expect(playerBadge(1).text).toBe('P2');
    expect(playerBadge(0).colour).not.toBe(playerBadge(1).colour);
  });
});

describe('the hover', () => {
  function rig(): { park: Park; hover: HoverIntent; cursor: MouseCursor; view: Matrix4; state: { idle: boolean; steering: boolean }; frames(count: number, dt?: number): void } {
    const park = new Park();
    const cursor = new MouseCursor({ dataset: {} });
    const view = new Matrix4();
    const state = { idle: false, steering: false };
    let frame = 0;
    // The real clock, at 120 frames a second whatever the park's own clock is doing.
    const hover = new HoverIntent({ clicks: park.deps, cursor, idle: () => state.idle, steering: () => state.steering, view: () => ({ matrixWorld: view }), now: () => (frame * 1000) / 120 });
    let elapsed = 0;
    const frames = (count: number, dt = 1 / 120): void => {
      for (let each = 0; each < count; each += 1) {
        frame += 1;
        elapsed += dt;
        hover.update({ dt, elapsed } as never);
      }
    };
    return { park, hover, cursor, view, state, frames };
  }

  it('says nothing until the mouse is on the park, then at once', () => {
    const { park, hover, cursor, frames } = rig();
    frames(10);
    expect(cursor.kind).toBe('plain');
    expect(park.picks).toBe(0);
    hover.hover({ owner: 0, ndcX: 0.2, ndcY: 0.1 });
    frames(1);
    expect(cursor.kind).toBe('walk');
    expect(hover.group.visible).toBe(true);
    expect(hover.group.position.toArray()).toEqual([3, 0, 4]);
  });

  it('looks for the ground a few times a second, not every frame', () => {
    const { park, hover, view, frames } = rig();
    hover.hover({ owner: 0, ndcX: 0, ndcY: 0 });
    frames(1);
    expect(park.picks).toBe(1);
    // Mouse and picture both still, for a second: four times more.
    expect(ASK_STILL_MS).toBe(240);
    frames(120);
    expect(park.picks).toBe(5);
    park.picks = 0;
    // The mouse moving every frame, for a second: thirty times.
    expect(ASK_EVERY_MS).toBe(33);
    for (let each = 0; each < 120; each += 1) {
      hover.hover({ owner: 0, ndcX: each / 1000, ndcY: 0 });
      frames(1);
    }
    expect(park.picks).toBe(30);
    // Her picture moving every frame, the mouse still.
    park.picks = 0;
    for (let each = 0; each < 120; each += 1) {
      view.elements[12] = each;
      frames(1);
    }
    expect(park.picks).toBe(30);
  });

  it('the cursor follows what the mouse is on, and the spot is only for a walk', () => {
    const { park, hover, cursor, frames } = rig();
    hover.hover({ owner: 0, ndcX: 0, ndcY: 0 });
    frames(1);
    park.thing = zone('grownUp', 'Ask them along');
    hover.hover({ owner: 0, ndcX: 0.1, ndcY: 0 });
    frames(4);
    expect(cursor.kind).toBe('talk');
    frames(240);
    expect(hover.group.visible).toBe(false);
  });

  it("over the other player's picture: no action and no spot, even with the mouse at rest", () => {
    const { park, hover, cursor, state, frames } = rig();
    hover.hover({ owner: 0, ndcX: 0, ndcY: 0 });
    frames(1);
    state.idle = true; // as `Selection` is once it has been told the mouse is not on her park
    hover.hover({ owner: 0, ndcX: 1.5, ndcY: 0 });
    frames(4);
    expect(cursor.kind).toBe('none');
    expect(hover.intent.does).toBe('otherView');
    frames(240);
    expect(hover.group.visible).toBe(false);
    expect(park.picks).toBe(1);
  });

  it('goes when the mouse leaves, when she uses the keys or a pad, and while the park stands still', () => {
    const { hover, cursor, state, frames } = rig();
    const on = (): void => {
      hover.hover({ owner: 0, ndcX: 0, ndcY: 0 });
      frames(30);
      expect(cursor.kind).toBe('walk');
      expect(hover.group.visible).toBe(true);
    };
    on();
    hover.hover(null);
    frames(1);
    expect(cursor.kind).toBe('plain');
    frames(240);
    expect(hover.group.visible).toBe(false);

    on();
    // Walking with the keys: the cursor still says what a click would do, the spot goes.
    state.steering = true;
    frames(240);
    expect(cursor.kind).toBe('walk');
    expect(hover.group.visible).toBe(false);
    state.steering = false;

    on();
    // A controller, or the keys with the mouse long still: it is not pointing.
    state.idle = true;
    frames(240);
    expect(cursor.kind).toBe('plain');
    expect(hover.group.visible).toBe(false);
    state.idle = false;

    on();
    // A menu has stopped the park: the spot goes at once.
    frames(1, 0);
    expect(hover.group.visible).toBe(false);
  });
});
