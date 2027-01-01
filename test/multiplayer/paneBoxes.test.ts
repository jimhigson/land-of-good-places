import { describe, expect, it } from 'vitest';
import { paneBoxes } from '../../src/game/views/paneBoxes';
import { layoutViews } from '../../src/game/views/ViewLayout';

describe('paneBoxes', () => {
  it('one whole pane for one picture, and for two players in one picture', () => {
    for (const kind of ['one', 'merged'] as const) {
      const boxes = paneBoxes(layoutViews(1280, 720, { kind }));
      expect(boxes).toHaveLength(1);
      expect(boxes[0]).toMatchObject({ rect: { x: 0, y: 0, width: 1280, height: 720 }, top: true, right: true, bottom: true, left: true });
    }
  });

  it('two panes tile a landscape screen side by side, each touching the edges it reaches', () => {
    const boxes = paneBoxes(layoutViews(1280, 720, { kind: 'two' }));
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toMatchObject({ rect: { x: 0, y: 0, width: 640, height: 720 }, top: true, left: true, bottom: true, right: false });
    expect(boxes[1]).toMatchObject({ rect: { x: 640, y: 0, width: 640, height: 720 }, top: true, left: false, bottom: true, right: true });
  });

  it('and a portrait one, one above the other', () => {
    const boxes = paneBoxes(layoutViews(720, 1280, { kind: 'two' }));
    expect(boxes[0]).toMatchObject({ rect: { x: 0, y: 0, width: 720, height: 640 }, top: true, left: true, right: true, bottom: false });
    expect(boxes[1]).toMatchObject({ rect: { x: 0, y: 640, width: 720, height: 640 }, top: false, left: true, right: true, bottom: true });
  });

  it('the panes cover the screen exactly, whatever its size', () => {
    for (const [width, height] of [[1280, 720], [720, 1280], [1281, 721], [844, 390], [390, 844], [1000, 1000]] as const) {
      const boxes = paneBoxes(layoutViews(width, height, { kind: 'two' }));
      const area = boxes.reduce((sum, { rect }) => sum + rect.width * rect.height, 0);
      expect(area).toBe(width * height);
      // No two overlap: they are split on one axis, and the second starts where the first ends.
      const [a, b] = boxes;
      const sideBySide = a!.rect.x + a!.rect.width === b!.rect.x && a!.rect.y === b!.rect.y;
      const stacked = a!.rect.y + a!.rect.height === b!.rect.y && a!.rect.x === b!.rect.x;
      expect(sideBySide || stacked).toBe(true);
    }
  });

  it('a half cut again for a map does not reach the edge the map has', () => {
    const boxes = paneBoxes(layoutViews(1280, 720, { kind: 'two', maps: [true, false] }));
    // Player one's picture is the top of her half; her map is under it.
    expect(boxes[0]).toMatchObject({ top: true, left: true, bottom: false, right: false });
    expect(boxes[1]).toMatchObject({ top: true, right: true, bottom: true, left: false });
  });
});
