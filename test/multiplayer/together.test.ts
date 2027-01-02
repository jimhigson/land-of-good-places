import '../../scripts/headless-dom.mjs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_ZOOM_MIN } from '../../src/core/constants';
import type { Engine } from '../../src/core/Engine';
import { IsoCamera } from '../../src/core/IsoCamera';
import type { FrameContext } from '../../src/core/types';
import type { PlayerSession } from '../../src/game/session/PlayerSession';
import type { PlayerSessions } from '../../src/game/session/PlayerSessions';
import { GameViews } from '../../src/game/views/GameViews';
import { BLEND_SECONDS, Together } from '../../src/game/views/Together';
import { HOLD_SECONDS } from '../../src/game/views/togetherRule';

/**
 * **The real `Together`, `GameViews` and two real follow cameras**, run as
 * the game's frame runs them: the rule, then player one's camera on whatever
 * it is given to follow, then player two's on her.
 */

const DT = 1 / 60;
const ZERO = new Vector3();

interface Child {
  camera: IsoCamera;
  player: { position: Vector3; velocity: Vector3; framePath: undefined; topHeight: number; flightHeight: number };
  space: string;
  devices: { keyboard: boolean; mouse: boolean; gamepad: number | 'first' | false };
  index: number;
  /** Her own camera claim (`SessionScreen`): none here, but for the test that makes one. */
  screen: { claim: object | null };
}

function rig(width = 1280, height = 720, secondKeyboard = true, split: 'straight' | 'angled' = 'straight') {
  const child = (index: number, x: number): Child => ({
    camera: new IsoCamera(),
    player: { position: new Vector3(x, 0, 0), velocity: ZERO, framePath: undefined, topHeight: 1.6, flightHeight: 0 },
    space: 'garden',
    devices: index === 0 ? { keyboard: false, mouse: true, gamepad: 'first' } : { keyboard: secondKeyboard, mouse: false, gamepad: false },
    index,
    screen: { claim: null },
  });
  const a = child(0, 0);
  const b = child(1, 1.6);
  const all = [a, b];
  const sessions = { all, first: a, at: (i: number) => all[i] ?? null } as unknown as PlayerSessions;
  const engine = { width, height } as Engine;
  const views = new GameViews(engine, a.camera, () => null, false);
  (a as unknown as PlayerSession).view = views.at(0);
  (b as unknown as PlayerSession).view = views.addPlayer(b.camera, () => null, split);
  a.camera.snapToPlayer(a.player.position);
  b.camera.snapToPlayer(b.player.position);
  const uiRoot = document.createElement('div');
  // The stand-in page has `append` alone.
  (uiRoot as unknown as { prepend: unknown }).prepend = uiRoot.append.bind(uiRoot);
  const together = new Together(sessions, views, engine, uiRoot);
  const context = { dt: DT } as FrameContext;
  let whole = false;
  const frame = (): void => {
    // The game writes player one's camera's claim afresh each frame, before this: nothing claims it here.
    a.camera.clearFocusOverride();
    const subject = together.frame(whole, DT) ?? a.player;
    a.camera.update(context, subject.position, subject.velocity, subject.framePath, subject.topHeight, subject.flightHeight);
    b.camera.update(context, b.player.position, b.player.velocity, b.player.framePath, b.player.topHeight, b.player.flightHeight);
  };
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) frame();
  };
  /** Where `point` is on the screen, page pixels, in picture `index` as it is laid out now. */
  const onScreen = (index: number, point: Vector3): { x: number; y: number } => {
    const view = views.at(index);
    const camera = view.follow.camera;
    camera.updateMatrixWorld(true);
    const ndc = point.clone().project(camera);
    const { rect } = view;
    return { x: rect.x + ((ndc.x + 1) / 2) * rect.width, y: rect.y + ((1 - ndc.y) / 2) * rect.height };
  };
  const mode = (): unknown => together.report().mode;
  const line = (uiRoot as unknown as { children: HTMLElement[] }).children[0] ?? null;
  return { a, b, views, together, frame, run, onScreen, mode, line, setWhole: (value: boolean) => (whole = value), across: a.camera.screenRightAxis };
}

/** Walks player two along the screen's own right until `done`, a step a frame; the frames it took. */
function walk(r: ReturnType<typeof rig>, metresPerSecond: number, done: () => boolean, most = 60): number {
  const step = new Vector3();
  let frames = 0;
  while (!done() && frames < most / DT) {
    step.copy(r.across).setY(0).normalize().multiplyScalar(metresPerSecond * DT);
    r.b.player.position.add(step);
    r.frame();
    frames += 1;
  }
  return frames;
}

describe('two children, one picture when close', () => {
  it('starts as one picture of both, with a half of the screen each for their buttons', () => {
    const r = rig();
    r.run(1.5);
    expect(r.mode()).toBe('joined');
    expect(r.views.joined).toBe(true);
    expect(r.views.split).toBe(false);
    expect(r.views.count).toBe(1);
    expect(r.views.at(0).rect).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    expect(r.views.panes.views).toEqual([
      { x: 0, y: 0, width: 640, height: 720 },
      { x: 640, y: 0, width: 640, height: 720 },
    ]);
    // Both in the picture, either side of its middle, at the ordinary framing.
    const one = r.onScreen(0, r.a.player.position);
    const two = r.onScreen(0, r.b.player.position);
    expect(one.x).toBeLessThan(640);
    expect(two.x).toBeGreaterThan(640);
    expect((one.x + two.x) / 2).toBeCloseTo(640, 0);
    expect(r.a.camera.zoom).toBeCloseTo(1, 2);
    // The line is put away at the edge.
    expect(r.line?.dataset.shown).toBe('false');
  });

  it('zooms out as player two walks away, keeps both in the picture, and splits only at the furthest-out zoom', () => {
    const r = rig();
    r.run(1.5);
    let least = 1;
    let outside = 0;
    walk(r, 6, () => {
      if (r.mode() !== 'joined') return true;
      least = Math.min(least, r.a.camera.zoom);
      for (const child of [r.a, r.b]) {
        const at = r.onScreen(0, child.player.position);
        // flat-ok: pixels of the screen, not heights in the park.
        if (at.x < 0 || at.x > 1280 || at.y < 0 || at.y > 720) outside += 1;
      }
      return false;
    });
    expect(r.mode()).toBe('splitting');
    expect(outside).toBe(0);
    // It had all but reached the furthest-out zoom before it gave up.
    expect(least).toBeLessThan(CAMERA_ZOOM_MIN * 1.1);
    expect(r.views.split).toBe(true);
    expect(r.line?.dataset.shown).toBe('true');
    expect(r.line?.dataset.axis).toBe('columns');
  });

  it('splits without a jump: on the first frame of two pictures each child is where she was in the one', () => {
    const r = rig();
    r.run(1.5);
    const before = { a: { x: 0, y: 0 }, b: { x: 0, y: 0 } };
    walk(r, 6, () => {
      if (r.mode() !== 'joined') return true;
      before.a = r.onScreen(0, r.a.player.position);
      before.b = r.onScreen(0, r.b.player.position);
      return false;
    });
    // Player two took one more step (0.1 m, a pixel or two at this zoom) between the two frames.
    const one = r.onScreen(0, r.a.player.position);
    const two = r.onScreen(1, r.b.player.position);
    // flat-ok: pixels of the screen, not heights in the park.
    expect(Math.hypot(one.x - before.a.x, one.y - before.a.y)).toBeLessThan(6);
    // flat-ok: pixels of the screen, as above.
    expect(Math.hypot(two.x - before.b.x, two.y - before.b.y)).toBeLessThan(6);
    // Each in her own half.
    expect(one.x).toBeLessThan(640);
    expect(two.x).toBeGreaterThan(640);

    // And no frame of the change moves a child far across the screen.
    let most = 0;
    let lastA = one;
    let lastB = two;
    for (let t = 0; t < BLEND_SECONDS + 0.5; t += DT) {
      r.frame();
      const nowA = r.onScreen(0, r.a.player.position);
      const nowB = r.onScreen(1, r.b.player.position);
      // flat-ok: pixels of the screen, as above.
      most = Math.max(most, Math.hypot(nowA.x - lastA.x, nowA.y - lastA.y), Math.hypot(nowB.x - lastB.x, nowB.y - lastB.y));
      lastA = nowA;
      lastB = nowB;
    }
    expect(most).toBeLessThan(40);
    // The change is over: each camera on its own child, at her own zoom.
    expect(r.mode()).toBe('split');
    expect(Math.abs(lastA.x - 320)).toBeLessThan(40);
    expect(Math.abs(lastB.x - 960)).toBeLessThan(40);
    expect(r.a.camera.zoom).toBeCloseTo(1, 2);
    expect(r.b.camera.zoom).toBeCloseTo(1, 2);
    expect(r.b.camera.claimed).toBe(false);
  });

  it('joins again when she walks back, without a jump, starting at the furthest-out zoom and coming in no closer than the ordinary framing', () => {
    const r = rig();
    r.run(1.5);
    walk(r, 6, () => r.mode() !== 'joined');
    r.run(HOLD_SECONDS + 1);
    expect(r.mode()).toBe('split');
    walk(r, -6, () => r.mode() === 'joining');
    expect(r.mode()).toBe('joining');
    expect(r.line?.dataset.shown).toBe('false');
    // Still two pictures while the cameras travel.
    expect(r.views.split).toBe(true);
    let lastA = r.onScreen(0, r.a.player.position);
    let lastB = r.onScreen(1, r.b.player.position);
    let most = 0;
    let frames = 0;
    while (r.mode() === 'joining' && frames < 200) {
      r.frame();
      frames += 1;
      const nowA = r.onScreen(0, r.a.player.position);
      const nowB = r.onScreen(r.views.count - 1, r.b.player.position);
      // flat-ok: pixels of the screen, as above.
      most = Math.max(most, Math.hypot(nowA.x - lastA.x, nowA.y - lastA.y), Math.hypot(nowB.x - lastB.x, nowB.y - lastB.y));
      lastA = nowA;
      lastB = nowB;
    }
    expect(frames).toBeLessThanOrEqual(Math.ceil(BLEND_SECONDS / DT) + 1);
    expect(r.mode()).toBe('joined');
    expect(r.views.joined).toBe(true);
    // The frame that became one picture is in that count: nobody jumped.
    expect(most).toBeLessThan(40);
    // Just joined: far out.
    expect(r.a.camera.zoom).toBeLessThan(CAMERA_ZOOM_MIN * 1.3);
    // Back side by side: the ordinary framing, and no closer.
    walk(r, -6, () => r.b.player.position.distanceTo(r.a.player.position) < 2);
    r.run(2);
    expect(r.mode()).toBe('joined');
    expect(r.a.camera.zoom).toBeCloseTo(1, 2);
  });

  it('keeps a zoom a child chose while joined, either child, and gives each her own zoom back at the split', () => {
    const r = rig();
    r.a.camera.snapZoomTarget(1.4);
    r.b.camera.snapZoomTarget(0.8);
    r.run(1.5);
    // Joined: the shared framing, not player one's own.
    expect(r.a.camera.zoom).toBeCloseTo(1, 2);
    expect(r.together.report().chosen).toBe(false);
    // Player one pulls out.
    r.a.camera.nudgeZoom(-0.3);
    r.run(1);
    expect(r.together.report().chosen).toBe(true);
    expect(r.a.camera.zoom).toBeCloseTo(0.7, 2);
    // Player two, on her own controls, pulls out further: the same picture's zoom.
    r.b.camera.nudgeZoom(-0.1);
    r.run(1);
    expect(r.a.camera.zoom).toBeCloseTo(0.63, 2);
    // It is kept as they move about near each other.
    walk(r, 6, () => r.b.player.position.distanceTo(r.a.player.position) > 12);
    r.run(1);
    expect(r.a.camera.zoom).toBeCloseTo(0.63, 2);
    // Walked apart: it gives way only to keep both in, and at the split each has her own again.
    walk(r, 6, () => r.mode() !== 'joined');
    r.run(BLEND_SECONDS + 0.5);
    expect(r.mode()).toBe('split');
    expect(r.a.camera.zoom).toBeCloseTo(1.4, 2);
    expect(r.b.camera.zoom).toBeCloseTo(0.8, 2);
    // Joined again: what was chosen is forgotten.
    r.run(HOLD_SECONDS);
    walk(r, -6, () => r.mode() === 'joined');
    expect(r.together.report().chosen).toBe(false);
  });

  it('splits at once when one goes into another space, and gives the whole screen up to whatever asks for it', () => {
    const r = rig();
    r.run(1.5);
    r.b.space = 'hotel:lobby';
    r.frame();
    expect(r.views.split).toBe(true);
    expect(r.mode()).toBe('splitting');
    // However close they stand, never joined across spaces.
    r.run(HOLD_SECONDS + 2);
    expect(r.mode()).toBe('split');
    r.b.space = 'garden';
    r.run(HOLD_SECONDS + BLEND_SECONDS + 0.2);
    expect(r.mode()).toBe('joined');

    r.setWhole(true);
    r.frame();
    expect(r.views.count).toBe(1);
    expect(r.views.joined).toBe(false);
    expect(r.line?.hidden).toBe(true);
    r.setWhole(false);
    r.frame();
    expect(r.mode()).toBe('joined');
  });

  // Seen red (1 Jan 2027) with the claims left out of `apart` in `Together.frame`: "expected 'joined' to be 'splitting'".
  it('splits while either child\'s own picture is claimed by a camera of hers (a ride, a card), and joins again after', () => {
    const r = rig();
    r.run(1.5);
    expect(r.mode()).toBe('joined');
    r.b.screen.claim = {};
    r.frame();
    expect(r.mode()).toBe('splitting');
    r.run(HOLD_SECONDS + 2);
    expect(r.mode()).toBe('split');
    r.b.screen.claim = null;
    r.run(HOLD_SECONDS + BLEND_SECONDS + 0.2);
    expect(r.mode()).toBe('joined');
  });

  it('splits while either child has her book open over her own half, so the other is never under it, and joins again after', () => {
    const r = rig();
    r.run(1.5);
    expect(r.mode()).toBe('joined');
    r.views.panelOpen = true;
    r.frame();
    expect(r.mode()).toBe('splitting');
    r.run(HOLD_SECONDS + 2);
    expect(r.mode()).toBe('split');
    // Each child is in her own half, which is where her book is.
    expect(r.onScreen(0, r.a.player.position).x).toBeLessThan(640);
    expect(r.onScreen(1, r.b.player.position).x).toBeGreaterThan(640);
    r.views.panelOpen = false;
    r.run(HOLD_SECONDS + BLEND_SECONDS + 0.2);
    expect(r.mode()).toBe('joined');
  });

  /**
   * Found by playing it, 1 Jan 2027: player one stepped onto the castle's
   * slide from the roof garden, which takes her to the park behind her iris,
   * her camera with her; player two's half was cut from that picture, 1,285 m
   * from her, and was sky until its camera had come back (1.7 s, with a long
   * frame in it). Seen red without the test of the shared camera's reach:
   * `frame 0 after the split: expected 1279.475134769998 to be less than 0.5`.
   */
  it('a child whose shared camera went off with the other: her own half is on her from its first frame', () => {
    const r = rig();
    r.run(1.5);
    expect(r.mode()).toBe('joined');
    // Player one, her space and the camera that was the shared one: all in the park, as the slide's start leaves them.
    r.a.player.position.set(1285, 0, 0);
    r.a.space = 'park';
    r.a.camera.snapToPlayer(r.a.player.position);
    r.frame();
    expect(r.mode()).not.toBe('joined');
    expect(r.views.split).toBe(true);
    for (let i = 0; i < 30; i += 1) {
      const from = r.b.camera.focusPoint.clone().sub(r.b.camera.aimFor(r.b.player.position, new Vector3()));
      expect(from.length(), `frame ${i} after the split`).toBeLessThan(0.5);
      r.frame();
    }
  });

  it('is two pictures always where player two has only the touch screen', () => {
    const r = rig(1280, 720, false);
    r.run(3);
    expect(r.mode()).toBe('split');
    expect(r.views.split).toBe(true);
  });

  it('splits top and bottom on a tall screen, without a jump', () => {
    const r = rig(720, 1280);
    r.run(1.5);
    expect(r.mode()).toBe('joined');
    const before = { a: { x: 0, y: 0 }, b: { x: 0, y: 0 } };
    walk(r, 6, () => {
      if (r.mode() !== 'joined') return true;
      before.a = r.onScreen(0, r.a.player.position);
      before.b = r.onScreen(0, r.b.player.position);
      return false;
    });
    expect(r.line?.dataset.axis).toBe('rows');
    expect(r.views.at(1).rect).toEqual({ x: 0, y: 640, width: 720, height: 640 });
    // Player one is in the top half's part of the old picture or not in it at all; player two the same for the bottom.
    const one = r.onScreen(0, r.a.player.position);
    const two = r.onScreen(1, r.b.player.position);
    // flat-ok: pixels of the screen, as above.
    if (before.a.y < 640) expect(Math.hypot(one.x - before.a.x, one.y - before.a.y)).toBeLessThan(8);
    // flat-ok: pixels of the screen, as above.
    if (before.b.y >= 640) expect(Math.hypot(two.x - before.b.x, two.y - before.b.y)).toBeLessThan(8);
    // flat-ok: pixels of the screen, as above.
    expect(before.a.y < 640 || before.b.y >= 640).toBe(true);
    r.run(BLEND_SECONDS + 0.5);
    expect(r.mode()).toBe('split');
  });

  // --- mp/s3-angled: the line lies across the way between the children ---------------------------------

  it('angled: the line lies across the way between them, and each child is in the middle of her own part', () => {
    const r = rig(1280, 720, true, 'angled');
    r.run(1.5);
    expect(r.mode()).toBe('joined');
    walk(r, 6, () => r.mode() === 'split');
    r.run(BLEND_SECONDS + 1.5);
    expect(r.mode()).toBe('split');
    const angle = r.views.angled!;
    expect(angle).not.toBeNull();
    // Each picture is laid over the whole screen, and drawn only over the box round its own child's part.
    expect(r.views.at(0).rect).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    expect(r.views.at(1).rect).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    expect(r.views.at(0).clip).toBe(angle.regions[0].box);
    // She walked off to the right of the screen: the line's way is to the right, and her part is the right-hand one.
    expect(Math.abs(angle.angle)).toBeLessThan(0.05);
    for (let i = 0; i < 2; i += 1) {
      const child = i === 0 ? r.a : r.b;
      const at = r.onScreen(i, child.player.position);
      expect(angle.ownerAt(at.x, at.y)).toBe(i);
      // Her feet near the middle of her part (the camera looks at her chest, a little above them).
      const { middle } = angle.regions[i]!;
      expect(Math.abs(at.x - middle.x)).toBeLessThan(40);
      expect(Math.abs(at.y - middle.y)).toBeLessThan(90); // flat-ok: pixels on the screen.
      // Her pane is in a corner of the display on her own side.
      const pane = r.views.panes.views[i]!;
      expect(angle.ownerAt(pane.x + pane.width / 2, pane.y + pane.height / 2)).toBe(i);
    }
    expect(r.line?.dataset.angled).toBe('true');
  });

  it('angled: the line turns as she walks round, and never spins', () => {
    const r = rig(1280, 720, true, 'angled');
    r.run(1.5);
    walk(r, 6, () => r.mode() === 'split');
    r.run(BLEND_SECONDS + 1.5);
    const angle = r.views.angled!;
    // Player two walks an eighth of the way round player one, down the screen, far enough off to stay in two pictures.
    const centre = r.a.player.position.clone();
    const radius = 100;
    const down = r.a.camera.screenUpAxis.clone().setY(0).normalize().multiplyScalar(-1);
    const right = r.across.clone().setY(0).normalize();
    let fastest = 0;
    let last = angle.angle;
    for (let i = 0; i <= 600; i += 1) {
      const turn = (i / 600) * (Math.PI / 4);
      r.b.player.position.copy(centre).addScaledVector(right, radius * Math.cos(turn)).addScaledVector(down, radius * Math.sin(turn));
      r.frame();
      if (!r.views.angled) break;
      fastest = Math.max(fastest, Math.abs(angle.angle - last) / DT);
      last = angle.angle;
    }
    r.run(2);
    expect(r.mode()).toBe('split');
    // The way to her is down the screen now: her part is the lower one.
    expect(angle.angle).toBeGreaterThan(0.25);
    const two = r.onScreen(1, r.b.player.position);
    expect(angle.ownerAt(two.x, two.y)).toBe(1);
    expect(fastest).toBeLessThan(2.7);
  });

  it('angled: the split and the join are still one picture cut in two, with no jump', () => {
    const r = rig(1280, 720, true, 'angled');
    r.run(1.5);
    const before = { a: { x: 0, y: 0 }, b: { x: 0, y: 0 } };
    walk(r, 6, () => {
      if (r.mode() !== 'joined') return true;
      before.a = r.onScreen(0, r.a.player.position);
      before.b = r.onScreen(0, r.b.player.position);
      return false;
    });
    expect(r.mode()).toBe('splitting');
    // The frame the screen splits: each child where she was in the one picture.
    const one = r.onScreen(0, r.a.player.position);
    const two = r.onScreen(1, r.b.player.position);
    expect(Math.hypot(one.x - before.a.x, one.y - before.a.y)).toBeLessThan(8); // flat-ok: pixels on the screen.
    expect(Math.hypot(two.x - before.b.x, two.y - before.b.y)).toBeLessThan(8); // flat-ok: pixels on the screen.
    // And no frame of the change moves either far.
    let last = [one, two];
    let most = 0;
    for (let t = 0; t < BLEND_SECONDS + 0.5; t += DT) {
      r.frame();
      const now = [r.onScreen(0, r.a.player.position), r.onScreen(1, r.b.player.position)];
      for (let i = 0; i < 2; i += 1) most = Math.max(most, Math.hypot(now[i]!.x - last[i]!.x, now[i]!.y - last[i]!.y)); // flat-ok: pixels on the screen.
      last = now;
    }
    expect(r.mode()).toBe('split');
    expect(most).toBeLessThan(40);
  });

  it('angled: something that needs a rectangle turns the line straight, and the screen is two halves again', () => {
    const r = rig(1280, 720, true, 'angled');
    r.run(1.5);
    walk(r, 6, () => r.mode() === 'split');
    r.run(BLEND_SECONDS + 1);
    // Down the screen a way, so the line is well off straight.
    const down = r.a.camera.screenUpAxis.clone().setY(0).normalize().multiplyScalar(-40);
    r.b.player.position.add(down);
    r.run(3);
    expect(r.views.angled).not.toBeNull();
    expect(Math.abs(r.views.angle!.angle)).toBeGreaterThan(0.3);
    const before = r.onScreen(1, r.b.player.position);
    // Player two opens her map.
    r.views.setMaps(false, true);
    r.frame();
    // Not at once: the line turns first.
    expect(r.views.angled).not.toBeNull();
    let most = 0;
    let last = before;
    for (let t = 0; t < 1; t += DT) {
      r.frame();
      const now = r.onScreen(1, r.b.player.position);
      most = Math.max(most, Math.hypot(now.x - last.x, now.y - last.y)); // flat-ok: pixels on the screen.
      last = now;
    }
    expect(r.views.angled).toBeNull();
    expect(r.views.layout.maps[1]).not.toBeNull();
    expect(r.views.at(0).rect).toEqual({ x: 0, y: 0, width: 640, height: 720 });
    // Shut again: the line goes back to lying across the way between them.
    r.views.setMaps(false, false);
    r.run(2);
    expect(r.views.angled).not.toBeNull();
    expect(Math.abs(r.views.angle!.angle)).toBeGreaterThan(0.3);
  });

  it('angled: a tall screen splits with no jump too, each child as big as in her half', () => {
    const r = rig(720, 1280, true, 'angled');
    r.run(1.5);
    const before = { a: { x: 0, y: 0 }, b: { x: 0, y: 0 } };
    walk(r, 6, () => {
      if (r.mode() !== 'joined') return true;
      before.a = r.onScreen(0, r.a.player.position);
      before.b = r.onScreen(0, r.b.player.position);
      return false;
    });
    const one = r.onScreen(0, r.a.player.position);
    const two = r.onScreen(1, r.b.player.position);
    expect(Math.hypot(one.x - before.a.x, one.y - before.a.y)).toBeLessThan(8); // flat-ok: pixels on the screen.
    expect(Math.hypot(two.x - before.b.x, two.y - before.b.y)).toBeLessThan(8); // flat-ok: pixels on the screen.
    r.run(BLEND_SECONDS + 1.5);
    expect(r.mode()).toBe('split');
    // As many metres to the pixel as her half of the straight split has.
    const straight = rig(720, 1280);
    straight.run(1.5);
    walk(straight, 6, () => straight.mode() === 'split');
    straight.run(BLEND_SECONDS + 1.5);
    expect(r.b.camera.worldUnitsPerPixel).toBeCloseTo(straight.b.camera.worldUnitsPerPixel, 4);
  });
});
