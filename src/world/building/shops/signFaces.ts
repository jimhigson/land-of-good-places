import type { Mesh } from 'three';
import { FACE_PROUD, nameBoardFace, nameBoardTexture } from '../../../art/models/nameBoard';
import { SHOP_SCALE, type ShopUnitDefinition } from '../layout';
import { boardPicture, warmBoardPictures } from './boardPictures';
import { BOARD_HEIGHT, BOARD_THICK, BOARD_WIDTH } from './stallSizes';

/** The stall's name and two of its things, painted: on the front of its sign, and the same behind. */
export function signFaces(unit: ShopUnitDefinition): Mesh[] {
  const [left, right] = unit.pictures;
  const width = BOARD_WIDTH * SHOP_SCALE;
  const height = BOARD_HEIGHT * SHOP_SCALE;
  const texture = nameBoardTexture({
    name: unit.sells,
    colour: unit.accent,
    width,
    height,
    pictureHigh: 0.86,
    left: () => boardPicture(left),
    right: () => boardPicture(right),
  });
  warmBoardPictures([...new Set(unit.pictures)], texture);
  const front = nameBoardFace(texture, width, height);
  front.scale.setScalar(1 / SHOP_SCALE);
  front.position.set(0, BOARD_HEIGHT / 2, BOARD_THICK / 2 + FACE_PROUD / SHOP_SCALE);
  const back = front.clone();
  back.position.z *= -1;
  back.rotation.y = Math.PI;
  return [front, back];
}
