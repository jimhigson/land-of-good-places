import { Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { ViewOnly } from '../../src/game/views/viewOnly';

describe('ViewOnly', () => {
  it('draws each thing in its own picture only, and only if its owner wanted it drawn', () => {
    const only = new ViewOnly();
    const hers = new Object3D();
    const other = new Object3D();
    const away = new Object3D();
    away.visible = false;
    only.only(hers, 0);
    only.only(other, 1);
    only.only(away, 0);

    only.enter(1);
    expect([hers.visible, other.visible, away.visible]).toEqual([false, true, false]);
    only.enter(0);
    expect([hers.visible, other.visible, away.visible]).toEqual([true, false, false]);
    only.leave();
    expect([hers.visible, other.visible, away.visible]).toEqual([true, true, false]);
  });

  it('puts back what the owner left this frame, not what it was when registered', () => {
    const only = new ViewOnly();
    const marker = new Object3D();
    only.only(marker, 0);
    // The owner hides it between frames: a walk has ended.
    marker.visible = false;
    only.enter(1);
    only.enter(0);
    expect(marker.visible).toBe(false);
    only.leave();
    expect(marker.visible).toBe(false);
    // And shows it again.
    marker.visible = true;
    only.enter(1);
    expect(marker.visible).toBe(false);
    only.enter(0);
    expect(marker.visible).toBe(true);
    only.leave();
    expect(marker.visible).toBe(true);
  });

  it('a leave with no picture entered changes nothing', () => {
    const only = new ViewOnly();
    const marker = new Object3D();
    only.only(marker, 1);
    marker.visible = false;
    only.leave();
    expect(marker.visible).toBe(false);
  });
});
