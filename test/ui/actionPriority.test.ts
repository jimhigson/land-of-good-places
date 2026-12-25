import '../../scripts/headless-dom.mjs';
import { Group, Vector3 } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { InputSystem } from '../../src/core/input/InputSystem';
import { IsoCamera } from '../../src/core/IsoCamera';
import type { FrameContext } from '../../src/core/types';
import { ActionChips } from '../../src/ui/ActionChips';
import { ACTION_PRIORITY, pickInteractZone, type InteractZone, type ZoneAction } from '../../src/world/interact';
import { InteractRouter } from '../../src/world/InteractRouter';
import { liftPressClaim } from '../../src/world/lift/liftPress';
import { PetPrompt, type HandyPet } from '../../src/world/PetPrompt';
import { LOW_PRIORITY_GUARD, LOW_PRIORITY_WAIT, Selection } from '../../src/world/Selection';

/**
 * **The action button's priorities (#1058)**, on the real `InputSystem`,
 * `Selection`, `InteractRouter`, `ActionChips` and `PetPrompt`, stepped in
 * `Game`'s order. Every press is a real `keydown`, every chip is read off the
 * button that was drawn. Only the park is a stand-in: her pose, the zones
 * round her, and who is in her line.
 */

const DT = 1 / 60;

interface FakePet extends HandyPet {
  readonly root: Group;
}

class Rig {
  readonly player = {
    position: new Vector3(),
    group: new Group(),
    topHeight: 1.6,
    riding: false,
    isFlying: false,
    model: {},
  };
  readonly input = new InputSystem();
  private readonly keys = new EventTarget();
  private readonly host = document.createElement('div');
  blocked = false;
  /** She is at a ride lift's doors, and its panel is up. */
  liftPanelUp = false;
  /** What is around her besides her pets. */
  things: InteractZone[] = [];
  pets: FakePet[] = [];
  readonly ran: string[] = [];
  readonly putAway: string[] = [];
  private readonly prompt = new PetPrompt({
    player: this.player,
    parade: {
      eachHandy: (visit) => this.pets.forEach(visit),
      putInBackpack: (uid) => {
        this.putAway.push(uid);
        this.pets = this.pets.filter((pet) => pet.uid !== uid);
      },
    },
  });
  readonly selection: Selection;
  private readonly router: InteractRouter;
  private readonly chips: ActionChips;
  private frame = 0;

  constructor() {
    const camera = new IsoCamera();
    let zones: readonly InteractZone[] = [];
    let zonesAt = -1;
    this.selection = new Selection(this.player as never, camera, { dataset: {} } as unknown as HTMLCanvasElement, {
      zones: () => {
        if (zonesAt !== this.frame) {
          zonesAt = this.frame;
          zones = [...this.things, ...this.prompt.zones(DT)];
        }
        return zones;
      },
      blocked: () => this.blocked,
      walkTo: () => undefined,
      walking: () => false,
      flash: () => undefined,
    });
    const panel = {
      rig: this,
      get awaitingPress(): boolean {
        return this.rig.liftPanelUp;
      },
      pressFocused: () => void this.ran.push('Lift panel'),
    };
    this.router = new InteractRouter(
      [liftPressClaim('lift', panel, (id) => id.startsWith('lift:'), this.selection, () => this.player.riding)],
      this.selection,
    );
    this.chips = new ActionChips(this.host, this.selection, () => camera.camera, () => this.player.riding, this.player);
    this.input.attach(this.keys as unknown as Window);
  }

  step(seconds = DT): void {
    for (let left = seconds; left > 1e-9; left -= DT) {
      this.frame += 1;
      const context = { dt: DT, elapsed: this.frame * DT, frame: this.frame, input: this.input } as unknown as FrameContext;
      this.input.update();
      this.selection.update(context);
      this.router.update(context);
      this.chips.update(context);
      this.chips.grant(true);
    }
  }

  press(code = 'KeyE'): void {
    for (const type of ['keydown', 'keyup']) {
      const event = new Event(type, { cancelable: true });
      Object.defineProperty(event, 'code', { value: code });
      Object.defineProperty(event, 'repeat', { value: false });
      this.keys.dispatchEvent(event);
    }
    this.step();
  }

  private get row(): { dataset: { show: string }; children: { children: unknown[] }[] } {
    return (this.host as unknown as { children: { dataset: { show: string }; children: { children: unknown[] }[] }[] }).children[0]!;
  }

  /** The words on the chips drawn right now. */
  get shown(): string[] {
    if (this.row.dataset.show !== 'true') return [];
    return this.row.children[0]!.children.map((chip) => (chip as { getAttribute(name: string): string }).getAttribute('aria-label'));
  }

  tapChip(at = 0): void {
    (this.row.children[0]!.children[at] as { click(): void }).click();
    this.step();
  }

  /** Turns her to face `degrees` (0 is +Z, as `/spawn`'s `facing`). */
  face(degrees: number): void {
    this.player.group.rotation.y = (degrees * Math.PI) / 180;
  }

  act(label: string, priority?: number): ZoneAction {
    return { id: label, label, ...(priority === undefined ? {} : { priority }), run: () => this.ran.push(label) };
  }

  /** Something `away` metres along +X, offering `actions`. */
  thing(id: string, away: number, actions: ZoneAction[], more: Partial<InteractZone> = {}): InteractZone {
    return { id, label: id, x: away, y: 0, z: 0, pickRadius: 1, standX: away, standZ: 0, actions: () => actions, ...more };
  }

  pet(name: string, degrees: number, away = 2.5): FakePet {
    const root = new Group();
    const turn = (degrees * Math.PI) / 180;
    root.position.set(Math.sin(turn) * away, 0, Math.cos(turn) * away);
    return { uid: name, itemId: `none.${name}`, displayName: name, height: 0.8, root };
  }
}

const SETTLE = LOW_PRIORITY_WAIT + LOW_PRIORITY_GUARD + 0.5;
const PUT = (name: string): string => `${name} return!`;

let rig: Rig;
beforeEach(() => {
  rig = new Rig();
});

describe("E at a ride lift's top door, on the ride's own platform", () => {
  const ride = (): InteractZone => rig.thing('skyCruiser-car', 1, [rig.act('Ride Skyride')], { selectRank: 1 });
  const lift = (): InteractZone => rig.thing('lift:top', 0, [rig.act('Call the lift')]);

  it('does what the chip says while the ride is in, not what the lift would', () => {
    rig.liftPanelUp = true;
    rig.things = [lift(), ride()];
    rig.step(SETTLE);
    expect(rig.shown).toEqual(['Ride Skyride']);
    rig.press();
    expect(rig.ran).toEqual(['Ride Skyride']);
  });

  it("presses the lift's panel when the chip is the lift's own, or there is none", () => {
    rig.liftPanelUp = true;
    rig.things = [lift()];
    rig.step(SETTLE);
    expect(rig.shown).toEqual(['Call the lift']);
    rig.press();
    rig.things = [];
    rig.step(SETTLE);
    rig.press();
    expect(rig.ran).toEqual(['Lift panel', 'Lift panel']);
  });

  it('presses the panel once the lift has her', () => {
    rig.things = [lift(), ride()];
    rig.step(SETTLE);
    rig.liftPanelUp = true;
    rig.player.riding = true;
    rig.press();
    expect(rig.ran).toEqual(['Lift panel']);
  });
});

describe('a low priority action', () => {
  const low = (): InteractZone => rig.thing('low', 0, [rig.act('Low', ACTION_PRIORITY.low)], { selectRank: 5 });
  const ordinary = (): InteractZone => rig.thing('stall', 2.5, [rig.act('Play'), rig.act('Look')], { selectRank: -1 });

  it('shows, and takes the key, when nothing else is on offer', () => {
    rig.things = [low()];
    rig.step(SETTLE);
    expect(rig.shown).toEqual(['Low']);
    rig.press();
    expect(rig.ran).toEqual(['Low']);
  });

  it('gives way at once to an ordinary one that arrives, though nearer and better ranked itself', () => {
    rig.things = [low()];
    rig.step(SETTLE);
    rig.things = [low(), ordinary()];
    rig.step();
    expect(rig.shown).toEqual(['Play', 'Look']);
    rig.press();
    expect(rig.ran).toEqual(['Play']);
  });

  it('never shows while an ordinary one was there first, and takes neither chip nor key', () => {
    rig.things = [ordinary()];
    rig.step(SETTLE);
    rig.things = [low(), ordinary()];
    for (let i = 0; i < 5; i += 1) {
      rig.step(SETTLE);
      expect(rig.shown).toEqual(['Play', 'Look']);
      rig.press();
      rig.selection.handleInteractSecondPress();
    }
    expect(new Set(rig.ran)).toEqual(new Set(['Play', 'Look']));
  });

  it('appears once the ordinary one has gone', () => {
    rig.things = [low(), ordinary()];
    rig.step(SETTLE);
    rig.things = [low()];
    rig.step(LOW_PRIORITY_WAIT - 0.1);
    expect(rig.shown).toEqual([]);
    rig.step(0.2);
    expect(rig.shown).toEqual(['Low']);
  });

  it('is left out of a zone that has something better to offer', () => {
    rig.things = [rig.thing('both', 0, [rig.act('Low', ACTION_PRIORITY.low), rig.act('Play')])];
    rig.step(SETTLE);
    expect(rig.shown).toEqual(['Play']);
    rig.selection.handleInteractSecondPress();
    expect(rig.ran).toEqual([]);
  });

  it('does not take the button from something far off that she tapped, and cannot be tapped itself', () => {
    const far = rig.thing('far', 12, [rig.act('Far')]);
    rig.things = [low(), far];
    rig.step(SETTLE);
    expect(rig.shown).toEqual(['Low']);
    const camera = (rig.selection as unknown as { camera: IsoCamera }).camera;
    camera.camera.updateMatrixWorld();
    const at = new Vector3(far.x, 0.5, far.z).project(camera.camera);
    expect(rig.selection.handleTap(at.x, at.y)).toBe(true);
    rig.step(SETTLE);
    expect(rig.shown).toEqual(['Far']);
    // Nor when it turns up after the tap, as a pet does when she turns round.
    rig.things = [far];
    rig.step(SETTLE);
    rig.selection.handleTap(at.x, at.y);
    rig.things = [low(), far];
    rig.step(SETTLE);
    expect(rig.shown).toEqual(['Far']);
    const onLow = new Vector3(0, 0.5, 0).project(camera.camera);
    expect(rig.selection.handleTap(onLow.x, onLow.y)).toBe(false);
    expect(pickInteractZone([low()], 0, 0, 0)).toBeNull();
  });

  it('never lands under a finger that is still pressing', () => {
    let picked = false;
    const flower = rig.thing('flower', 0, [{ id: 'primary', label: 'Pick', run: () => void (picked = true) }]);
    rig.things = [low(), flower];
    rig.step(0.2);
    rig.press();
    expect(picked).toBe(true);
    rig.things = [low()];
    // Mashing E, once every 0.4 s, for 8 s.
    for (let i = 0; i < 20; i += 1) {
      rig.step(0.4);
      expect(rig.shown).toEqual([]);
      rig.press();
    }
    expect(rig.ran).toEqual([]);
    // And one press that comes down just as it appears.
    for (let i = 0; i < 200 && rig.shown.length === 0; i += 1) rig.step();
    expect(rig.shown).toEqual(['Low']);
    rig.press();
    expect(rig.ran).toEqual([]);
    rig.step(LOW_PRIORITY_GUARD);
    rig.press();
    expect(rig.ran).toEqual(['Low']);
  });

  it('waits again after a panel or a ride', () => {
    rig.things = [low()];
    rig.step(SETTLE);
    rig.blocked = true;
    rig.step(0.5);
    rig.blocked = false;
    rig.step(LOW_PRIORITY_WAIT / 2);
    expect(rig.shown).toEqual([]);
    rig.step(LOW_PRIORITY_WAIT);
    expect(rig.shown).toEqual(['Low']);
  });
});

describe('the pet prompt', () => {
  it('names the pet she is facing, not the nearest one', () => {
    rig.pets = [rig.pet('Near', 120, 1), rig.pet('Facing', 5, 3.5), rig.pet('Beside', -80, 1.5), rig.pet('Nearly', 25, 1.5)];
    rig.step(SETTLE);
    expect(rig.shown).toEqual([PUT('Facing')]);
    rig.press();
    expect(rig.putAway).toEqual(['Facing']);
  });

  it('names the nearer of two she faces equally', () => {
    rig.pets = [rig.pet('Second', 0, 3.6), rig.pet('First', 3, 1.4)];
    rig.step(SETTLE);
    expect(rig.shown).toEqual([PUT('First')]);
  });

  it('works by a press on the chip', () => {
    rig.pets = [rig.pet('Bunny', 0)];
    rig.step(SETTLE);
    rig.tapChip();
    expect(rig.putAway).toEqual(['Bunny']);
  });

  it('is not offered too far off, behind her, on another floor, on a ride or in the air', () => {
    const none = (): void => {
      rig.step(SETTLE);
      expect(rig.shown).toEqual([]);
    };
    rig.pets = [rig.pet('Far', 0, 6)];
    none();
    rig.pets = [rig.pet('Behind', 180)];
    none();
    rig.pets = [rig.pet('Upstairs', 0)];
    rig.pets[0]!.root.position.y = 2.1;
    none();
    rig.pets = [rig.pet('Bunny', 0)];
    rig.player.riding = true;
    none();
    rig.player.riding = false;
    rig.player.isFlying = true;
    none();
    rig.player.isFlying = false;
    rig.step(SETTLE);
    expect(rig.shown).toEqual([PUT('Bunny')]);
  });

  it('holds one steadily as they mill about, and lets go when she looks away', () => {
    rig.pets = [rig.pet('A', 0), rig.pet('B', 40)];
    rig.step(SETTLE);
    const seen = new Set<string>();
    for (let i = 0; i < 600; i += 1) {
      // A wanders 45 degrees each way; B crosses right in front of her.
      const a = Math.sin(i / 25) * 0.78;
      const b = Math.cos(i / 20) * 0.7;
      rig.pets[0]!.root.position.set(Math.sin(a) * 3, 0, Math.cos(a) * 3);
      rig.pets[1]!.root.position.set(Math.sin(b) * 2, 0, Math.cos(b) * 2);
      rig.step();
      seen.add(rig.shown.join());
    }
    expect([...seen]).toEqual([PUT('A')]);
    rig.face(180);
    rig.step();
    expect(rig.shown).toEqual([]);
  });

  it('offers none of those she turns quickly past', () => {
    rig.pets = [40, 80, 120, 160].map((at) => rig.pet(`at${at}`, at));
    rig.face(-60);
    rig.step(SETTLE);
    for (let at = -60; at < 260; at += 6) {
      rig.face(at);
      rig.step();
      expect(rig.shown).toEqual([]);
    }
  });

  it('puts away one pet for a run of presses, not the whole line', () => {
    rig.pets = [rig.pet('A', 0), rig.pet('B', 5, 3), rig.pet('C', -5, 3.5)];
    rig.step(SETTLE);
    for (let i = 0; i < 12; i += 1) {
      rig.press();
      rig.step(0.3);
    }
    expect(rig.putAway).toEqual(['A']);
  });
});
