import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Player } from '../../src/entities/Player';
import { liftToClear } from '../../src/game/hud/namesApart';
import { SessionScreen } from '../../src/game/session/SessionScreen';
import { wholePicture } from '../../src/game/views/screenClaims';
import { guestProfile } from '../../src/state/profile';
import { gameStore } from '../../src/state/store';
import { hintDeviceOf } from '../../src/ui/useKey';
import { pressAction, takenChip, zonesFor, type InteractZone } from '../../src/world/interact';
import { Busy, ParkPlayers, PerPlayer, type Actor, type ActorParts } from '../../src/world/players';

/**
 * **The seam every subsystem converts on** (`HANDOFF-mp-s2-seam.md`): the
 * park's list of players, state kept for each, who is using what, which zones
 * a child is offered, what has the whole screen, and whose buttons a hint
 * names. All of it plain data: no park, no browser.
 *
 * **Seen red** (1 Jan 2027), each by taking its clause out: `setFirst`
 * making a new actor for a second body ("expected ParkPlayer{…} to be
 * ParkPlayer{…}");
 * `zonesFor` handing a second child every zone ("expected [ 'door',
 * 'flower' ] to deeply equal [ 'flower' ]"); `Busy.take` letting the second
 * taker have it ("expected true to be false"); `wholePicture` not asking for
 * the same vehicle ("expected PerspectiveCamera to be null"); `hintDeviceOf`
 * ignoring the mouse ("expected 'keyboard' to be 'none'").
 */

const body = (x = 0, z = 0): Player => ({ position: new Vector3(x, 0, z) }) as unknown as Player;

const zone = (id: string, everyone: boolean): InteractZone => ({
  id,
  label: id,
  x: 0,
  y: 0,
  z: 0,
  pickRadius: 1,
  standX: 0,
  standZ: 0,
  ...(everyone ? { everyone: true as const } : {}),
  actions: () => pressAction('Do', () => {}),
});

describe('the park\'s list of players', () => {
  it('player one is the same actor whichever body she is given, and state kept for her stays hers', () => {
    const players = new ParkPlayers();
    expect(players.any).toBe(false);
    const standIn = body();
    const first = players.setFirst(standIn);
    const counts = new PerPlayer(() => ({ presses: 0 }));
    counts.of(first).presses = 3;
    const real = body(5, 5);
    expect(players.setFirst(real)).toBe(first);
    expect(players.all.length).toBe(1);
    expect(first.player).toBe(real);
    expect(players.of(real)).toBe(first);
    expect(players.of(standIn)).toBeNull();
    expect(counts.of(first).presses).toBe(3);
  });

  it('a second child is player 1, once, and is told to whoever asked to hear of every child', () => {
    const players = new ParkPlayers();
    const heard: number[] = [];
    const first = players.setFirst(body());
    players.forEachNowAndLater((actor) => heard.push(actor.index));
    expect(heard).toEqual([0]);
    const two = body(3, 0);
    const second = players.add(two);
    expect(second.index).toBe(1);
    expect(players.add(two)).toBe(second);
    expect(heard).toEqual([0, 1]);
    expect(players.shared).toBe(true);
    expect(players.or(undefined)).toBe(first);
    expect(players.or(second)).toBe(second);
    expect(players.at(1)).toBe(second);
    expect(players.nearest(2.5, 0)).toBe(second);
    expect(players.nearest(40, 0, 10)).toBeNull();
    expect(players.anyWithin(3.5, 0, 1)).toBe(true);
  });

  it('a stand-in with no game round her has player one\'s store and nothing else; a seated child has her own', () => {
    const players = new ParkPlayers();
    const first = players.setFirst(body());
    expect(first.store).toBe(gameStore);
    expect(first.controls).toBeNull();
    expect(first.screen).toBeNull();
    expect(first.walkTo(1, 0, 1)).toBe(false);
    const second = players.add(body());
    const hers = guestProfile(2).store;
    players.seat(second, { store: hers, walkTo: () => true } as unknown as ActorParts);
    expect(second.store).toBe(hers);
    expect(second.walkTo(1, 0, 1)).toBe(true);
    expect(first.store).toBe(gameStore);
  });

  it('state is one for each child, made when first asked for', () => {
    const players = new ParkPlayers();
    const first = players.setFirst(body());
    const second = players.add(body());
    let made = 0;
    const seats = new PerPlayer((actor) => ({ seat: actor.index * 10, n: (made += 1) }));
    expect(seats.peek(second)).toBeUndefined();
    expect(seats.of(second).seat).toBe(10);
    expect(seats.of(second)).toBe(seats.of(second));
    expect(made).toBe(1);
    expect(seats.of(first).seat).toBe(0);
    expect(seats.some(players, (state) => state.seat === 10)).toBe(true);
    expect(seats.some(players, (state) => state.seat === 99)).toBe(false);
  });
});

describe('first come, first served', () => {
  it('the first child to take a thing has it until she lets it go', () => {
    const players = new ParkPlayers();
    const one = players.setFirst(body());
    const two = players.add(body());
    const busy = new Busy();
    expect(busy.takenByOther('seat', two)).toBe(false);
    expect(busy.take('seat', one)).toBe(true);
    expect(busy.take('seat', one)).toBe(true);
    expect(busy.take('seat', two)).toBe(false);
    expect(busy.holder('seat')).toBe(one);
    expect(busy.takenByOther('seat', two)).toBe(true);
    expect(busy.takenByOther('seat', one)).toBe(false);
    // Not hers to let go.
    busy.free('seat', two);
    expect(busy.holder('seat')).toBe(one);
    busy.free('seat', one);
    expect(busy.take('seat', two)).toBe(true);
    busy.take('rod', two);
    busy.freeAll(two);
    expect(busy.holder('seat')).toBeNull();
    expect(busy.holder('rod')).toBeNull();
  });

  it('a taken chip says so and does nothing', () => {
    const [chip] = takenChip('Eli is here');
    expect(chip?.taken).toBe(true);
    expect(chip?.label).toBe('Eli is here');
  });
});

describe('which zones a child is offered', () => {
  it('player one, and nobody in particular, every zone; any other child only those that serve everyone', () => {
    const players = new ParkPlayers();
    const one = players.setFirst(body());
    const two = players.add(body());
    const zones = [zone('door', false), zone('flower', true)];
    const out: InteractZone[] = [];
    expect(zonesFor(zones, undefined, out)).toBe(zones);
    expect(zonesFor(zones, one, out)).toBe(zones);
    expect(zonesFor(zones, two, out).map((each) => each.id)).toEqual(['flower']);
  });
});

describe('what has the whole screen', () => {
  const camera = (): PerspectiveCamera => new PerspectiveCamera();

  it('a child\'s own camera is her own half\'s, unless every child is in the same vehicle', () => {
    const train = {};
    const mine = camera();
    const hers = camera();
    const outside = camera();
    expect(wholePicture([{ camera: mine }, null])).toBeNull();
    expect(wholePicture([{ camera: mine, vehicle: train }, null])).toBeNull();
    expect(wholePicture([{ camera: mine, vehicle: train }, { camera: hers, vehicle: {} }])).toBeNull();
    expect(wholePicture([{ camera: mine, vehicle: train }, { camera: hers, vehicle: train }])).toBe(mine);
    expect(wholePicture([{ camera: mine, vehicle: train, outside }, { camera: hers, vehicle: train }])).toBe(outside);
    // For everybody, whoever claimed it.
    expect(wholePicture([null, { camera: hers, whole: true }])).toBe(hers);
    // One player: her claim is her whole picture anyway.
    expect(wholePicture([{ camera: mine, vehicle: train }])).toBeNull();
  });

  it('her screen: the last claim standing has her picture, her pane has her panels, and a panel takes her buttons', () => {
    const owner = { wipe: null, wiping: false };
    const screen = new SessionScreen(owner);
    const page = {} as HTMLElement;
    const pane = {} as HTMLElement;
    screen.page = page;
    expect(screen.overlay()).toBe(page);
    screen.pane = pane;
    expect(screen.overlay()).toBe(pane);

    expect(screen.claim).toBeNull();
    const ride = { camera: camera() };
    const photo = { camera: camera() };
    const offRide = screen.claimCamera(ride);
    const offPhoto = screen.claimCamera(photo);
    expect(screen.claim).toBe(photo);
    offRide();
    expect(screen.claim).toBe(photo);
    offPhoto();
    offPhoto();
    expect(screen.claim).toBeNull();

    expect(screen.controlsTaken).toBe(false);
    let pressed = 0;
    const give = screen.takeControls({ press: () => (pressed += 1) });
    expect(screen.controlsTaken).toBe(true);
    screen.panel?.press?.();
    expect(pressed).toBe(1);
    give();
    expect(screen.controlsTaken).toBe(false);

    // No iris anywhere: the change is made at once. With the whole screen's, through it; with her own half's, through that.
    const order: string[] = [];
    screen.wipe(() => order.push('cut'));
    screen.whole = (midpoint) => {
      order.push('whole');
      midpoint();
    };
    screen.wipe(() => order.push('mid'));
    const half = new SessionScreen({
      wipe: (midpoint) => {
        order.push('half');
        midpoint();
      },
      wiping: true,
    });
    half.whole = screen.whole;
    half.wipe(() => order.push('mid'));
    expect(order).toEqual(['cut', 'whole', 'mid', 'half', 'mid']);
    expect(half.wiping).toBe(true);
  });
});

describe('whose buttons a hint names', () => {
  it('her pad\'s, her keyboard\'s, and none for a mouse or for a child with neither', () => {
    expect(hintDeviceOf({ lastDevice: 'keyboard', mouseInUse: false })).toBe('keyboard');
    expect(hintDeviceOf({ lastDevice: 'gamepad', mouseInUse: false })).toBe('gamepad');
    // Jim, 1 Jan 2027: "for the mouse none since clicking is obvious enough".
    expect(hintDeviceOf({ lastDevice: 'keyboard', mouseInUse: true })).toBe('none');
    expect(hintDeviceOf({ lastDevice: 'gamepad', mouseInUse: true })).toBe('none');
    // Player one of two, with the mouse and a pad she has not touched: the keyboard is the other child's.
    expect(hintDeviceOf({ lastDevice: 'keyboard', mouseInUse: false }, false)).toBe('none');
    expect(hintDeviceOf({ lastDevice: 'gamepad', mouseInUse: false }, false)).toBe('gamepad');
  });
});

describe('two names, both read', () => {
  // Seen red (1 Jan 2027) with `liftToClear` answering 0 always: "expected +0 to be 26".
  it('a name that would lie on the other is raised to sit just over it, and one that is clear is left', () => {
    const own = { left: 100, top: 100, right: 180, bottom: 130 };
    // Clear of it to the side, above and below.
    expect(liftToClear(own, { left: 190, top: 100, right: 270, bottom: 130 }, 4)).toBe(0);
    expect(liftToClear(own, { left: 100, top: 60, right: 180, bottom: 90 }, 4)).toBe(0);
    expect(liftToClear(own, { left: 100, top: 140, right: 180, bottom: 170 }, 4)).toBe(0);
    // On it, a little lower and to the side: up until its foot is the margin over the other's top.
    const other = { left: 120, top: 92, right: 200, bottom: 122 };
    const lift = liftToClear(own, other, 4);
    expect(lift).toBe(26);
    expect(other.bottom - lift + 4).toBe(own.top);
    // Nearer than the margin counts as on it.
    expect(liftToClear(own, { left: 182, top: 100, right: 260, bottom: 130 }, 4)).toBeGreaterThan(0);
  });
});
