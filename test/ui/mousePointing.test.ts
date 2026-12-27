import '../../scripts/headless-dom.mjs';
import { Vector3, type Object3D } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { IsoCamera } from '../../src/core/IsoCamera';
import type { FrameContext } from '../../src/core/types';
import { ACTION_PRIORITY, type InteractZone } from '../../src/world/interact';
import { Selection } from '../../src/world/Selection';

/**
 * **What is chosen, with a mouse and the arrows** (Jim, 27 Dec 2026), on the real
 * `Selection` and the park's own camera; only the zones are stand-ins, put where
 * they are on the screen. A real mouse on the real game is `check:mouse-hover`.
 */

const DT = 1 / 60;
type At = readonly [x: number, y: number];

/** The hat stall's three steps as a wide screen shows them, from the running game. */
const HATS: Readonly<Record<string, At>> = {
  party: [-0.46, -0.44],
  crown: [-0.09, -0.35],
  bobble: [0.21, -0.25],
  sun: [-0.66, -0.03],
  cap: [-0.29, 0.11],
  flower: [0.01, 0.05],
  ripika: [-0.65, 0.56],
  puff: [-0.32, 0.56],
};

class Rig {
  readonly player = { position: new Vector3(), riding: false };
  readonly camera = new IsoCamera();
  readonly canvas = { dataset: {} as Record<string, string> };
  readonly ran: string[] = [];
  zones: InteractZone[] = [];
  companions: InteractZone[] = [];
  choosing = false;
  walking = false;
  walkedTo: At | null = null;
  hidden = false;
  readonly selection: Selection;

  constructor() {
    this.camera.camera.updateMatrixWorld(true);
    this.selection = new Selection(this.player as never, this.camera, this.canvas as unknown as HTMLCanvasElement, {
      zones: () => this.zones,
      blocked: () => false,
      walkTo: (x, _y, z) => {
        this.walkedTo = [x, z];
        this.walking = true;
      },
      walking: () => this.walking,
      flash: () => undefined,
      choosing: () => this.choosing,
      pointedAtOnly: () => this.companions,
      hides: (_ray, _reach, _thing: Object3D | null) => this.hidden,
    });
  }

  /** A thing at a place on the screen, `reach` metres from which she can use it. */
  put(id: string, [x, y]: At, more: Partial<InteractZone> = {}): InteractZone {
    const at = new Vector3(x, y, 0.5).unproject(this.camera.camera);
    const from = this.camera.camera.getWorldPosition(new Vector3());
    at.sub(from).normalize().multiplyScalar(20).add(from);
    const zone = { id, label: id, x: at.x, y: at.y, z: at.z, pickRadius: 0.3, standX: at.x, standZ: at.z, standRadius: 0.1, actions: () => [{ id, label: id, run: () => void this.ran.push(id) }], ...more };
    this.zones.push(zone);
    return zone;
  }

  hats(): void {
    this.choosing = true;
    this.player.riding = true;
    for (const [id, at] of Object.entries(HATS)) this.put(id, at, { selectableWhileRiding: true });
  }

  step(frames = 1): string | null {
    for (let i = 0; i < frames; i += 1) this.selection.update({ dt: DT } as FrameContext);
    return this.selection.selected?.id ?? null;
  }

  /** The mouse goes to the middle of a thing (a zone's ball stands half its size over it), or to a place. */
  mouse(to: string | At): string | null {
    const [x, y] = this.where(to);
    this.selection.setCursor(x, y);
    return this.step();
  }

  click(on: string | At): boolean {
    const [x, y] = this.where(on);
    this.selection.setCursor(x, y);
    const did = this.selection.handleClick(x, y);
    this.step();
    return did;
  }

  private where(to: string | At): At {
    if (typeof to !== 'string') return to;
    const zone = [...this.zones, ...this.companions].find(({ id }) => id === to)!;
    const at = new Vector3(zone.x, zone.y + zone.pickRadius * 0.5, zone.z).project(this.camera.camera);
    return [at.x, at.y];
  }

  arrow(dx: number, dy: number): string | null {
    this.selection.step(dx, dy, true);
    return this.step();
  }

  get hand(): boolean {
    return this.canvas.dataset['hover'] === 'true';
  }
}

let rig: Rig;
beforeEach(() => {
  rig = new Rig();
});

describe('at a stall', () => {
  beforeEach(() => rig.hats());

  it('the mouse chooses whatever it is over, and leaving it alone keeps that', () => {
    for (const hat of Object.keys(HATS)) {
      expect(rig.mouse(hat)).toBe(hat);
      expect(rig.hand).toBe(true);
    }
    expect(rig.mouse([0.95, -0.95])).toBe('puff');
    expect(rig.hand).toBe(false);
  });

  it('the arrows move it as the things lie, up and down the steps', () => {
    rig.mouse('party');
    expect(rig.arrow(1, 0)).toBe('crown');
    expect(rig.arrow(1, 0)).toBe('bobble');
    expect(rig.arrow(0, -1)).toBe('flower');
    expect(rig.arrow(-1, 0)).toBe('cap');
    expect(rig.arrow(0, -1)).toBe('puff');
    expect(rig.arrow(-1, 0)).toBe('ripika');
    expect(rig.arrow(0, 1)).toBe('sun');
    expect(rig.arrow(0, 1)).toBe('party');
  });

  it('a mouse at rest does not take it back, though the view drifts; moved, it does', () => {
    rig.mouse('cap');
    expect(rig.arrow(1, 0)).toBe('flower');
    rig.camera.camera.position.x += 0.001;
    rig.camera.camera.updateMatrixWorld(true);
    expect(rig.step(120)).toBe('flower');
    expect(rig.hand).toBe(false);
    expect(rig.mouse('sun')).toBe('sun');
  });

  it('the first arrow goes on from the one already lit', () => {
    // Nearest her, so lit with nothing pressed.
    const nearest = rig.zones.find(({ id }) => id === 'party')!;
    rig.player.position.set(nearest.x, nearest.y, nearest.z);
    expect(rig.step()).toBe('party');
    expect(rig.arrow(1, 0)).toBe('crown');
  });

  it('a click takes it at once', () => {
    expect(rig.click('sun')).toBe(true);
    expect(rig.ran).toEqual(['sun']);
  });

  it('a tap still only chooses', () => {
    const at = new Vector3(rig.zones[3]!.x, rig.zones[3]!.y + 0.15, rig.zones[3]!.z).project(rig.camera.camera);
    expect(rig.selection.handleTap(at.x, at.y)).toBe(true);
    expect(rig.step()).toBe('sun');
    expect(rig.ran).toEqual([]);
    expect(rig.hand).toBe(false);
  });
});

describe('in the park', () => {
  beforeEach(() => {
    const beside = rig.put('beside', [0, 0]);
    rig.player.position.set(beside.x, beside.y, beside.z);
    rig.put('far', [0.6, 0.4]);
  });

  it('what the mouse is over wins while it is over it, and what she stands at comes straight back', () => {
    expect(rig.step()).toBe('beside');
    expect(rig.mouse('far')).toBe('far');
    expect(rig.selection.inReach).toBe(false);
    expect(rig.hand).toBe(true);
    expect(rig.mouse([-0.9, -0.9])).toBe('beside');
    expect(rig.hand).toBe(false);
  });

  it('a click walks her there, names it on the way, and does it when she arrives', () => {
    expect(rig.click('far')).toBe(true);
    expect(rig.walkedTo).not.toBeNull();
    expect(rig.ran).toEqual([]);
    expect(rig.mouse([-0.9, -0.9])).toBe('far');
    const { x, y, z } = rig.zones[1]!;
    rig.player.position.set(x, y, z);
    rig.walking = false;
    rig.step();
    expect(rig.ran).toEqual(['far']);
  });

  it('a click on nothing is nobody\'s', () => {
    expect(rig.click([-0.9, -0.9])).toBe(false);
  });

  it('nothing behind a wall, and nothing that cannot be done now', () => {
    rig.hidden = true;
    expect(rig.mouse('far')).toBe('beside');
    expect(rig.click('far')).toBe(false);
    rig.hidden = false;
    rig.zones[1] = { ...rig.zones[1]!, actions: () => [] };
    expect(rig.mouse('far')).toBe('beside');
    expect(rig.hand).toBe(false);
  });

  it('stays while the mouse is on its chip', () => {
    rig.mouse('far');
    rig.selection.holdCursor();
    expect(rig.step(30)).toBe('far');
    rig.selection.clearCursor();
    expect(rig.step()).toBe('beside');
  });

  it('sleeps while the keys walk her and it lies still, and with a controller at once', () => {
    rig.mouse('far');
    rig.selection.restPointerWalking();
    expect(rig.step()).toBe('far');
    rig.step(60);
    rig.selection.restPointerWalking();
    expect(rig.step()).toBe('beside');
    rig.mouse([0.1, 0.9]);
    expect(rig.mouse('far')).toBe('far');
    rig.selection.restPointer();
    expect(rig.step()).toBe('beside');
    // The browser saying again where it is is no move of it.
    expect(rig.mouse('far')).toBe('beside');
  });

  it('points at a companion, at once', () => {
    const pet = rig.put('pet', [-0.5, 0.3]);
    rig.zones.pop();
    rig.companions = [{ ...pet, actions: () => [{ id: 'pet', label: 'pet', priority: ACTION_PRIORITY.low, run: () => void rig.ran.push('pet') }] }];
    expect(rig.mouse('pet')).toBe('pet');
    rig.companions[0] = { ...rig.companions[0]!, standX: rig.player.position.x, standZ: rig.player.position.z, y: rig.player.position.y };
    expect(rig.click('pet')).toBe(true);
    expect(rig.ran).toEqual(['pet']);
  });
});
