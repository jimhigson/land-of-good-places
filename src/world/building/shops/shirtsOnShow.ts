import { BufferGeometry, CanvasTexture, Group, Matrix4, Mesh, PlaneGeometry, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawingCanvas, drawingColours, DRAWN } from '../../../art/models/drawnShirt';
import { stallShape } from '../../../art/models/mallStalls';
import { toonMaterial } from '../../../art/style/materials';
import { paintedTexture } from '../../../core/paintedTexture';
import { Sketch } from '../../../drawShirt/Sketch';
import { DRAWING_H, DRAWING_W, unpackDrawing, type Drawing } from '../../../state/shirtDrawing';
import { onEasel, onRail } from './shirtPlaces';
import { SHIRT_THICK } from './stallSizes';

/**
 * **What is drawn on the T-shirts at the T-shirt stall**: three that somebody
 * has made, on the rail, and hers, on the easel. The four drawings are one
 * picture and one draw; the T-shirt on the easel is another, being whatever
 * colour hers is.
 */
export interface ShirtsOnShow {
  readonly group: Group;
  /** Hers, as it is now. */
  setHers(packed: string, cloth: number): void;
}

/** Pixels to a square: seen from across a counter, and not worn. */
const FINE = 2;
const GLOW = 0.16;
/** Proud of the cloth, as a sign's face is of its board. */
const PROUD = 0.008;

const number = (label: string): number => {
  const i = drawingColours().findIndex((one) => one.label === label);
  if (i < 0) throw new Error(`shirtsOnShow: no colour called ${label}`);
  return i + 1;
};

/** A line through places, as a child draws one. */
function through(sketch: Sketch, places: readonly (readonly [number, number])[], radius: number, colour: string): void {
  places.forEach(([x, y], i) => {
    const [fromX, fromY] = places[Math.max(0, i - 1)]!;
    sketch.line(fromX, fromY, x, y, radius, number(colour));
  });
}
const round = (x: number, y: number, wide: number, from = 0, to = 2 * Math.PI, high = wide): [number, number][] =>
  Array.from({ length: 25 }, (_, i) => [x + wide * Math.cos(from + ((to - from) * i) / 24), y + high * Math.sin(from + ((to - from) * i) / 24)]);

function houseAndSun(): Drawing {
  const sketch = new Sketch(null);
  through(sketch, [[0, 96], [60, 90], [140, 94], [208, 88]], 9, 'Green');
  through(sketch, [[78, 84], [78, 48], [126, 48], [126, 84], [78, 84]], 2.4, 'Plum');
  sketch.fill(100, 66, number('Coral'));
  through(sketch, [[72, 49], [102, 20], [132, 49], [72, 49]], 2.4, 'Plum');
  sketch.fill(102, 38, number('Blue'));
  through(sketch, [[102, 80], [102, 66]], 6, 'Yellow');
  sketch.line(176, 24, 176, 24, 13, number('Yellow'));
  for (let i = 0; i < 8; i += 1) sketch.line(176 + 17 * Math.cos(i * 0.785), 24 + 17 * Math.sin(i * 0.785), 176 + 23 * Math.cos(i * 0.785), 24 + 23 * Math.sin(i * 0.785), 1.8, number('Orange'));
  for (const [x, colour] of [[24, 'Red'], [44, 'Purple'], [156, 'Pink']] as const) {
    through(sketch, [[x, 92], [x, 74]], 1.8, 'Dark green');
    sketch.line(x, 70, x, 70, 7, number(colour));
    sketch.line(x, 70, x, 70, 2.6, number('Yellow'));
  }
  return sketch.drawing;
}

function rainbow(): Drawing {
  const sketch = new Sketch(null);
  ['Red', 'Orange', 'White', 'Green', 'Blue', 'Purple'].forEach((colour, i) => through(sketch, round(104, 88, 74 - i * 9.4, Math.PI, 2 * Math.PI, 72 - i * 9.4), 5, colour));
  for (const x of [32, 176]) for (const [dx, dy] of [[-14, 2], [0, -5], [14, 2]] as const) sketch.line(x + dx, 88 + dy, x + dx, 88 + dy, 11, number('White'));
  return sketch.drawing;
}

function cat(): Drawing {
  const sketch = new Sketch(null);
  for (const side of [-1, 1]) {
    through(sketch, [[104 + side * 36, 44], [104 + side * 32, 10], [104 + side * 10, 28]], 2.6, 'Plum');
  }
  through(sketch, round(104, 58, 42, 0, 2 * Math.PI, 36), 2.6, 'Plum');
  sketch.fill(104, 40, number('Orange'));
  for (const side of [-1, 1]) {
    sketch.fill(104 + side * 29, 22, number('Orange'));
    sketch.line(104 + side * 16, 50, 104 + side * 16, 54, 5, number('Plum'));
    sketch.line(104 + side * 15, 49, 104 + side * 15, 49, 1.7, number('White'));
    through(sketch, [[104, 70], [104 + side * 8, 76], [104 + side * 15, 72]], 1.8, 'Plum');
    for (const up of [-5, 4]) through(sketch, [[104 + side * 34, 66], [104 + side * 62, 66 + up]], 1.6, 'Plum');
  }
  sketch.line(100, 65, 108, 65, 3, number('Pink'));
  return sketch.drawing;
}

export function shirtsOnShow(): ShirtsOnShow {
  const group = new Group();
  group.name = 'shirts-on-show';
  let hers: Drawing | null = null;
  const wide = DRAWING_W * FINE;
  const high = DRAWING_H * FINE;
  const texture: CanvasTexture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = wide * 2;
    canvas.height = high * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('shirtsOnShow: no 2D canvas');
    [houseAndSun(), rainbow(), cat(), hers].forEach((drawing, i) => {
      if (!drawing) return;
      const whole = drawingCanvas(drawing);
      ctx.drawImage(whole, (i % 2) * wide, Math.floor(i / 2) * high, wide, high);
      whole.width = 0;
    });
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;

  const places = [onRail(0), onRail(1), onRail(2), onEasel()];
  const faces = places.map((place, i): BufferGeometry => {
    const face = new PlaneGeometry(DRAWN.wide * 0.94, DRAWN.high * 0.94);
    const uv = face.getAttribute('uv');
    for (let p = 0; p < uv.count; p += 1) uv.setXY(p, ((i % 2) + uv.getX(p)) / 2, (1 - Math.floor(i / 2) + uv.getY(p)) / 2);
    return face.applyMatrix4(place.clone().multiply(new Matrix4().makeTranslation(0, -0.24, SHIRT_THICK / 2 + PROUD)));
  });
  const paint = toonMaterial(0xffffff, { map: texture, glow: GLOW });
  paint.alphaTest = 0.5;
  // Drawn on the cloth, so no line round it: the ink is of what writes its depth.
  paint.depthWrite = false;
  const drawings = new Mesh(mergeGeometries(faces)!, paint);
  drawings.name = 'shirts-drawings';
  drawings.renderOrder = 1;

  const cloth = toonMaterial(0xffffff, { glow: GLOW });
  const shirt = new Mesh(stallShape(0xffffff, [['shirt_flat', onEasel()]]), cloth);
  shirt.name = 'shirt-hers';
  group.add(drawings, shirt);
  return {
    group,
    setHers: (packed, colour) => {
      cloth.color.set(colour);
      hers = unpackDrawing(packed);
      texture.needsUpdate = true;
    },
  };
}
