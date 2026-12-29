import { BufferGeometry, CanvasTexture, Group, Matrix4, Mesh, PlaneGeometry, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHEST, drawingCanvas, DRAWN_SCALE, WORN } from '../../../art/models/drawnShirt';
import { stallShape } from '../../../art/models/mallStalls';
import { toonMaterial } from '../../../art/style/materials';
import { paintedTexture } from '../../../core/paintedTexture';
import { CHEST_SQUARES } from '../../../state/shirtDrawing';
import { WORN_CHEST, wornDrawing } from '../../../art/models/shirtCut';
import { onEasel, onRail } from './shirtPlaces';
import { SHIRT_DRAWINGS } from './shirtDrawings';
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

export function shirtsOnShow(): ShirtsOnShow {
  const group = new Group();
  group.name = 'shirts-on-show';
  let hers: ReturnType<typeof wornDrawing> = null;
  const wide = CHEST_SQUARES.w * FINE;
  const high = CHEST_SQUARES.h * FINE;
  const texture: CanvasTexture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = wide * 2;
    canvas.height = high * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('shirtsOnShow: no 2D canvas');
    [...SHIRT_DRAWINGS.map(wornDrawing), hers].forEach((drawing, i) => {
      if (!drawing) return;
      // These hang in the shop's own cut: her chest is what is seen of them.
      const whole = drawingCanvas([drawing[0]!], WORN);
      const { x, y } = WORN_CHEST;
      const { w, h } = CHEST_SQUARES;
      ctx.drawImage(whole, x * DRAWN_SCALE, y * DRAWN_SCALE, w * DRAWN_SCALE, h * DRAWN_SCALE, (i % 2) * wide, Math.floor(i / 2) * high, wide, high);
      whole.width = 0;
    });
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;

  const places = [onRail(0), onRail(1), onRail(2), onEasel()];
  const faces = places.map((place, i): BufferGeometry => {
    const face = new PlaneGeometry(CHEST.wide * 0.94, CHEST.high * 0.94);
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
      hers = wornDrawing(packed);
      texture.needsUpdate = true;
    },
  };
}
