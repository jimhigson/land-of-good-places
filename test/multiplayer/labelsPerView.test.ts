import { Group, PerspectiveCamera, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { IsoCamera as IsoCameraType } from '../../src/core/IsoCamera';
import { LABEL_ENTRY_CUSHION_PX, LABEL_HOLD_SECONDS, LabelManager, type LabelView } from '../../src/ui/LabelManager';
import type { NameLabel as NameLabelType } from '../../src/ui/NameLabel';
import type { ViewLabels as ViewLabelsType } from '../../src/game/hud/viewLabels';
import type { PlayerSessions } from '../../src/game/session/PlayerSessions';
import type { GameViews } from '../../src/game/views/GameViews';
import type { RenderView } from '../../src/game/views/RenderView';
import { busyPicture, digest, ScriptedLabel, VIEW } from './labelScenario';

const SECOND: LabelView = { camera: new PerspectiveCamera(), width: 640, height: 720, slot: 1 };

describe('LabelManager, one picture', () => {
  it('tells every label exactly what it told it before there were pictures to choose between', () => {
    // 9,612 verdicts over 240 frames of forty labels, 1,738 of them "shown", and this digest: written down
    // from the manager as it was before this change (origin/mp/s1-seam), run on this same scenario.
    const log = busyPicture(new LabelManager());
    expect(log.filter((line) => line.endsWith(':1')).length).toBe(1738);
    expect(digest(log)).toBe('9612:4634a9d3');
  });
});

describe('LabelManager, two pictures', () => {
  it('one label is up in one picture and down in the other', () => {
    const log: string[] = [];
    const manager = new LabelManager();
    const chip = manager.add(new ScriptedLabel('chip', 'door', 'callToAction', log).at(100, 100));
    // Clear of the chip in the first picture; under it in the second.
    const name = manager.add(new ScriptedLabel('name', 'child', 'name', log).at(300, 300).at(110, 105, 80, 30, 1));
    manager.resolve(VIEW, 1 / 60);
    manager.resolve(SECOND, 1 / 60);
    expect(manager.verdictOf(name, 0)).toBe('shown');
    expect(manager.verdictOf(name, 1)).toBe('overlap');
    expect(manager.verdictOf(chip, 0)).toBe('shown');
    expect(manager.verdictOf(chip, 1)).toBe('shown');
    // After both, the labels hold the first picture's verdict, as a frame with one picture leaves them.
    expect(name.granted).toBe(true);
    manager.apply(1);
    expect(name.granted).toBe(false);
    expect(chip.granted).toBe(true);
    manager.apply(0);
    expect(name.granted).toBe(true);
  });

  it('the one label a scene of player one\'s leaves up is the only one in her picture, and not in the other child\'s', () => {
    // Seen red with `solo` asked in every picture: "expected 'unwanted' to be 'shown'".
    const manager = new LabelManager();
    const bubble = manager.add(new ScriptedLabel('bubble', 'keeper', 'speech', []).at(10, 10));
    const name = manager.add(new ScriptedLabel('name', 'child', 'name', []).at(300, 300));
    manager.solo = bubble;
    manager.resolve(VIEW, 1 / 60);
    manager.resolve(SECOND, 1 / 60);
    expect([manager.verdictOf(name, 0), manager.verdictOf(bubble, 0)]).toEqual(['unwanted', 'shown']);
    expect(manager.verdictOf(name, 1)).toBe('shown');
  });

  it('resolving another picture tells the labels nothing: only the first picture and apply do', () => {
    const log: string[] = [];
    const manager = new LabelManager();
    manager.add(new ScriptedLabel('a', 'a', 'name', log).at(10, 10));
    manager.add(new ScriptedLabel('b', 'b', 'name', log).at(300, 300));
    log.length = 0;
    manager.resolve(VIEW, 1 / 60);
    expect(log).toEqual(['a:1', 'b:1']);
    manager.resolve(SECOND, 1 / 60);
    expect(log).toEqual(['a:1', 'b:1']);
    manager.apply(1);
    expect(log).toEqual(['a:1', 'b:1', 'a:1', 'b:1']);
  });

  it('a label that lost in one picture is held off in that picture only', () => {
    const log: string[] = [];
    const manager = new LabelManager();
    manager.add(new ScriptedLabel('chip', 'door', 'callToAction', log).at(100, 100));
    const name = manager.add(new ScriptedLabel('name', 'child', 'name', log).at(300, 300).at(110, 105, 80, 30, 1));
    const frame = (dt: number): void => {
      manager.resolve(VIEW, dt);
      manager.resolve(SECOND, dt);
    };
    frame(1 / 60);
    expect(manager.verdictOf(name, 1)).toBe('overlap');
    // It moves well clear in the second picture: still held there, and never down in the first.
    name.at(300, 400, 80, 30, 1);
    frame(1 / 60);
    expect(manager.verdictOf(name, 1)).toBe('hold');
    expect(manager.verdictOf(name, 0)).toBe('shown');
  });

  it('the clock is the frame\'s: a hold lasts as long with two pictures as with one', () => {
    const framesHeld = (pictures: 1 | 2): number => {
      const log: string[] = [];
      const manager = new LabelManager();
      manager.add(new ScriptedLabel('chip', 'door', 'callToAction', log).at(100, 100));
      const name = manager.add(new ScriptedLabel('name', 'child', 'name', log).at(110, 105));
      const frame = (): void => {
        manager.resolve(VIEW, 0.05);
        if (pictures === 2) manager.resolve(SECOND, 0.05);
      };
      frame();
      expect(manager.verdictOf(name, 0)).toBe('overlap');
      name.at(300, 400);
      let frames = 0;
      do {
        frame();
        frames += 1;
      } while (manager.verdictOf(name, 0) !== 'shown' && frames < 100);
      return frames;
    };
    const one = framesHeld(1);
    expect(one).toBe(Math.ceil(LABEL_HOLD_SECONDS / 0.05));
    expect(framesHeld(2)).toBe(one);
  });

  it('a label for one picture alone is not wanted in another, and makes no room there', () => {
    const log: string[] = [];
    const manager = new LabelManager();
    const chip = manager.add(new ScriptedLabel('chip', 'door', 'callToAction', log).at(100, 100));
    const name = manager.add(new ScriptedLabel('name', 'child', 'name', log).at(110, 105));
    manager.only(chip, 0);
    manager.resolve(VIEW, 1 / 60);
    manager.resolve(SECOND, 1 / 60);
    expect(manager.verdictOf(chip, 0)).toBe('shown');
    expect(manager.verdictOf(chip, 1)).toBe('unwanted');
    expect(manager.verdictOf(name, 0)).toBe('overlap');
    expect(manager.verdictOf(name, 1)).toBe('shown');
    // Said before the second picture existed, or after: the same.
    const late = manager.add(new ScriptedLabel('late', 'thing', 'callToAction', log).at(400, 400));
    manager.only(late, 1);
    manager.resolve(VIEW, 1 / 60);
    manager.resolve(SECOND, 1 / 60);
    expect(manager.verdictOf(late, 0)).toBe('unwanted');
    expect(manager.verdictOf(late, 1)).toBe('shown');
  });

  // Seen red (1 Jan 2027) with `apply` and `resolve` telling a one-picture label every picture's verdict, as they
  // did: "expected false to be true" (a second child's chips, put away every frame).
  it('a label for the second picture alone is told that picture\'s verdict and no other\'s', () => {
    const log: string[] = [];
    const manager = new LabelManager();
    const chip = manager.add(new ScriptedLabel('chip', 'flower', 'callToAction', log).at(100, 100));
    manager.only(chip, 1);
    log.length = 0;
    const frame = (): void => {
      manager.resolve(VIEW, 1 / 60);
      manager.resolve(SECOND, 1 / 60);
      // As each picture is drawn, and the first again after the last (`ViewLabels.enter`, `leave`).
      manager.apply(0);
      manager.apply(1);
      manager.apply(0);
    };
    frame();
    expect(chip.granted).toBe(true);
    frame();
    // Never told "down" by the picture it is not for, in the frame or between frames.
    expect(log.every((line) => line === 'chip:1')).toBe(true);
    // One picture of both children: it is the first picture's from then on.
    manager.only(chip, 0);
    manager.resolve(VIEW, 1 / 60);
    expect(chip.granted).toBe(true);
    expect(manager.verdictOf(chip, 0)).toBe('shown');
  });

  it('two players\' names: both up side by side, and in her own picture her own stays when one covers the other', () => {
    const log: string[] = [];
    const manager = new LabelManager();
    const first = manager.add(new ScriptedLabel('player', 'player', 'playerName', log).at(100, 100));
    // Ten pixels under it: nearer than the room a crowd's name needs to come up, further than the margin.
    const second = manager.add(new ScriptedLabel('player', 'player:1', 'playerName', log).at(100, 140));
    expect(140 - 130).toBeLessThan(LABEL_ENTRY_CUSHION_PX);
    manager.favour(first, 0);
    manager.favour(second, 1);
    const frame = (): void => {
      manager.resolve(VIEW, 1 / 60);
      manager.resolve(SECOND, 1 / 60);
    };
    frame();
    expect([manager.verdictOf(first, 0), manager.verdictOf(second, 0)]).toEqual(['shown', 'shown']);
    expect([manager.verdictOf(first, 1), manager.verdictOf(second, 1)]).toEqual(['shown', 'shown']);
    // One child behind the other: the names lie on each other.
    second.at(105, 104).at(105, 104, 80, 30, 1);
    frame();
    expect([manager.verdictOf(first, 0), manager.verdictOf(second, 0)]).toEqual(['shown', 'overlap']);
    expect([manager.verdictOf(first, 1), manager.verdictOf(second, 1)]).toEqual(['overlap', 'shown']);
  });

  it('a label added or taken away after the second picture exists is kept in step in both', () => {
    const log: string[] = [];
    const manager = new LabelManager();
    const a = manager.add(new ScriptedLabel('a', 'a', 'name', log).at(10, 10));
    manager.resolve(VIEW, 1 / 60);
    manager.resolve(SECOND, 1 / 60);
    const b = manager.add(new ScriptedLabel('b', 'b', 'name', log).at(300, 300));
    manager.resolve(VIEW, 1 / 60);
    manager.resolve(SECOND, 1 / 60);
    expect(manager.verdictOf(b, 1)).toBe('shown');
    manager.remove(a);
    manager.resolve(VIEW, 1 / 60);
    manager.resolve(SECOND, 1 / 60);
    expect(manager.statesOf(1).map((state) => state.label)).toEqual([b]);
    expect(manager.verdictOf(a, 1)).toBeUndefined();
  });
});

describe('ViewLabels: a name is the same size in a half whatever the other child\'s zoom', () => {
  let IsoCamera: typeof IsoCameraType;
  let NameLabel: typeof NameLabelType;
  let ViewLabels: typeof ViewLabelsType;

  beforeAll(async () => {
    const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
    await import(/* @vite-ignore */ HEADLESS_CANVAS);
    ({ IsoCamera } = await import('../../src/core/IsoCamera'));
    ({ NameLabel } = await import('../../src/ui/NameLabel'));
    ({ ViewLabels } = await import('../../src/game/hud/viewLabels'));
  });

  /** Two children four metres apart, a follow camera each, a half of a 1280 by 720 screen each. */
  function rig(): {
    cameras: IsoCameraType[];
    names: NameLabelType[];
    crowd: NameLabelType;
    manager: LabelManager;
    labels: ViewLabelsType;
    /** One frame: every owner sizes its label as it does in the game, then the labels are decided. `fitted`: with this change. */
    frame(fitted: boolean): void;
    /** How tall a label is in a picture, pixels, as the manager measured it. */
    tall(label: NameLabelType, slot: number): number;
  } {
    const places = [new Vector3(0, 0, 0), new Vector3(4, 0, 0)];
    const cameras = places.map((place) => {
      const camera = new IsoCamera();
      camera.resize(640, 720);
      camera.snapTo(place);
      return camera;
    });
    const manager = new LabelManager();
    const names = places.map((place, index) => {
      const label = new NameLabel({ id: 'player', item: index === 0 ? 'player' : `player:${index}`, kind: 'playerName' }, index === 0 ? 'Eleri' : 'Wren');
      const body = new Group();
      body.position.copy(place);
      label.sprite.position.y = 2.2;
      body.add(label.sprite);
      body.updateMatrixWorld(true);
      return manager.add(label);
    });
    // A child of the crowd between them, named as the crowd names: for player one's camera.
    const crowd = manager.add(new NameLabel({ id: 'npc-name:Ines', item: 'npc:Ines', kind: 'name' }, 'Ines'));
    const stand = new Group();
    stand.position.set(2, 0, -3);
    crowd.sprite.position.y = 2.2;
    stand.add(crowd.sprite);
    stand.updateMatrixWorld(true);

    const players = places.map((position, index) => ({ label: names[index]!, position, keepNameInView: () => undefined }));
    const all = players.map((player, index) => ({ index, player, camera: cameras[index]! }));
    const sessions = { all, first: all[0]!, at: (index: number) => all[index] ?? null } as unknown as PlayerSessions;
    const rects = [
      { x: 0, y: 0, width: 640, height: 720 },
      { x: 640, y: 0, width: 640, height: 720 },
    ];
    const views = {
      count: 2,
      at: (index: number) => ({ index, follow: cameras[index]!, camera: cameras[index]!.camera, rect: rects[index]! }) as unknown as RenderView,
    } as unknown as GameViews;
    const labels = new ViewLabels(manager, sessions, views);
    const plain: LabelView[] = [0, 1].map((slot) => ({ camera: cameras[slot]!.camera, width: 640, height: 720, slot }));
    return {
      cameras,
      names,
      crowd,
      manager,
      labels,
      frame(fitted) {
        for (const camera of cameras) camera.update({ dt: 1 / 60, elapsed: 0, frame: 0 } as never, camera.focusPoint, new Vector3(), undefined, 1.2, 0);
        // As `Player.animate` and the crowd do: each child's own name for her own camera, the crowd's for player one's.
        names.forEach((label, index) => label.updateScreenSize(cameras[index]!.worldUnitsPerPixel, 0));
        crowd.updateScreenSize(cameras[0]!.worldUnitsPerPixel, 3);
        for (const camera of cameras) camera.camera.updateMatrixWorld(true);
        if (fitted) labels.resolve(1 / 60);
        else for (const view of plain) manager.resolve(view, 1 / 60);
      },
      tall(label, slot) {
        const state = manager.statesOf(slot).find((one) => one.label === label)!;
        return state.rect.bottom - state.rect.top;
      },
    };
  }

  /** Player one's zoom, settled. */
  function zoom(camera: IsoCameraType, to: number): void {
    camera.snapZoomTarget(to);
  }

  it('player one zooms out and in: her name, and a crowd child\'s, keep their size in player two\'s half', () => {
    const r = rig();
    r.frame(true);
    const before = { name: r.tall(r.names[0]!, 1), crowd: r.tall(r.crowd, 1), own: r.tall(r.names[0]!, 0) };
    expect(before.name).toBeGreaterThan(20);
    zoom(r.cameras[0]!, 0.5);
    r.frame(true);
    const out = { name: r.tall(r.names[0]!, 1), crowd: r.tall(r.crowd, 1), own: r.tall(r.names[0]!, 0) };
    zoom(r.cameras[0]!, 1.9);
    r.frame(true);
    const inn = { name: r.tall(r.names[0]!, 1), crowd: r.tall(r.crowd, 1), own: r.tall(r.names[0]!, 0) };
    process.stderr.write(
      `[labelsPerView] player one's name in player two's half: ${before.name.toFixed(2)} px, zoomed out ${out.name.toFixed(2)}, zoomed in ${inn.name.toFixed(2)}; a crowd name there: ${before.crowd.toFixed(2)}, ${out.crowd.toFixed(2)}, ${inn.crowd.toFixed(2)}\n`,
    );
    // To a twentieth of a pixel: player two's own camera is still settling by hundredths between the frames.
    expect(out.name).toBeCloseTo(before.name, 1);
    expect(inn.name).toBeCloseTo(before.name, 1);
    expect(out.crowd).toBeCloseTo(before.crowd, 1);
    expect(inn.crowd).toBeCloseTo(before.crowd, 1);
    // And in her own half it is the size it always was there too: a name is a size on the screen.
    expect(out.own).toBeCloseTo(before.own, 1);
    expect(inn.own).toBeCloseTo(before.own, 1);
  });

  it('the control: without the fitting, her zoom shows in the other half (the fault Jim saw)', () => {
    const r = rig();
    r.frame(false);
    // Each child's own name was sized by her own camera alone, so player two's in player one's half is the one that moves.
    const before = { crowd: r.tall(r.crowd, 1), second: r.tall(r.names[1]!, 0) };
    zoom(r.cameras[0]!, 0.5);
    r.frame(false);
    const out = { crowd: r.tall(r.crowd, 1), second: r.tall(r.names[1]!, 0) };
    process.stderr.write(`[labelsPerView] control, unfitted: a crowd name in player two's half ${before.crowd.toFixed(2)} -> ${out.crowd.toFixed(2)} px; player two's name in player one's half ${before.second.toFixed(2)} -> ${out.second.toFixed(2)} px\n`);
    expect(Math.abs(out.crowd - before.crowd)).toBeGreaterThan(5);
    expect(Math.abs(out.second - before.second)).toBeGreaterThan(5);
  });

  it('as each picture is drawn the labels are that picture\'s size, and the first picture\'s again after the last', () => {
    const r = rig();
    zoom(r.cameras[0]!, 0.5);
    r.frame(true);
    const sizeFor = (slot: number): number => r.tall(r.names[0]!, slot) * r.cameras[slot]!.worldUnitsPerPixel;
    const view = (index: number): RenderView => ({ index, follow: r.cameras[index]!, camera: r.cameras[index]!.camera }) as unknown as RenderView;
    const { sprite } = r.names[0]!;
    const atRest = sprite.scale.y;
    r.labels.enter(1, view(1));
    const inSecond = sprite.scale.y;
    r.labels.enter(0, view(0));
    const inFirst = sprite.scale.y;
    r.labels.leave();
    expect(sprite.scale.y).toBeCloseTo(atRest, 9);
    expect(inFirst).toBeCloseTo(atRest, 9);
    // Zoomed out, a pixel of player one's picture is more of the world: her name is a bigger thing in the scene for it.
    expect(inFirst / inSecond).toBeCloseTo(r.cameras[0]!.worldUnitsPerPixel / r.cameras[1]!.worldUnitsPerPixel, 6);
    expect(inFirst).toBeGreaterThan(inSecond * 1.5);
    expect(sizeFor(0)).toBeGreaterThan(0);
  });

  it('a name its owner has put away stays away in every picture', () => {
    const r = rig();
    r.frame(true);
    expect(r.manager.verdictOf(r.names[0]!, 1)).toBe('shown');
    for (const camera of r.cameras) camera.camera.updateMatrixWorld(true);
    r.names.forEach((label, index) => label.updateScreenSize(r.cameras[index]!.worldUnitsPerPixel, 0));
    // A ride has her: her name is put away, after she was posed.
    r.names[0]!.withhold();
    r.labels.resolve(1 / 60);
    expect(r.manager.verdictOf(r.names[0]!, 0)).toBe('unwanted');
    expect(r.manager.verdictOf(r.names[0]!, 1)).toBe('unwanted');
    expect(r.manager.verdictOf(r.names[1]!, 1)).toBe('shown');
  });
});
