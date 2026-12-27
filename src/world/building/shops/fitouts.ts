import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../../../core/palette';
import { TAU } from '../../../core/mathUtils';
import { interiorMaterial } from '../parts';
import { toonMaterial } from '../../../art/style/materials';
import { COUNTER_TOP_Y } from './kiosk';
import type { ShopId } from './catalogue';

/**
 * What stands on each shop's counter that is **not** for sale: the candy floss
 * machine, the freezer, the nest. The goods are `MallStall.ts`'s, from the
 * catalogue, so nothing here can advertise what the counter does not sell.
 *
 * Unit-local space throughout: +Z into the room, y = 0 on the deck, the counter
 * front at z ≈ 1.15 and the shelves at z ≈ −0.05.
 */
export interface Fitout {
  readonly detail: Group;
  readonly update: (dt: number, elapsed: number) => void;
}

const NO_UPDATE = (): void => {};

/** A plain instanced-mesh helper: same geometry, per-instance colour. */
function colouredInstances(
  geometry: SphereGeometry | CylinderGeometry,
  colours: readonly number[],
  place3: (index: number, position: Vector3, scale: Vector3, rotation: Quaternion) => void,
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, toonMaterial(0xffffff), colours.length);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const scale = new Vector3(1, 1, 1);
  const position = new Vector3();
  const colour = new Color();
  colours.forEach((hex, index) => {
    rotation.identity();
    scale.set(1, 1, 1);
    position.set(0, 0, 0);
    place3(index, position, scale, rotation);
    matrix.compose(position, rotation, scale);
    mesh.setMatrixAt(index, matrix);
    mesh.setColorAt(index, colour.setHex(hex));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function fitting(geometry: BoxGeometry | SphereGeometry | CylinderGeometry | TorusGeometry, colour: number): Mesh {
  const mesh = new Mesh(geometry, interiorMaterial(colour, 0.7));
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

// --------------------------------------------------------------- balloons

function balloonShop(): Fitout {
  const detail = new Group();
  // The weight that stops three balloons walking off with the counter.
  const weight = fitting(new CylinderGeometry(0.18, 0.22, 0.14, 10), PALETTE.markerSky);
  weight.position.set(-0.36, 0.26, 0.52);
  detail.add(weight);
  return { detail, update: NO_UPDATE };
}

// -------------------------------------------------------------- candy floss

function candyFlossShop(): Fitout {
  const detail = new Group();

  // The machine: a drum with a spinning head in the middle of a wide bowl. On
  // the counter between the shopkeeper and the candy floss, in front of neither.
  const at = { x: 0.5, z: 1.1 };
  const bowl = fitting(new CylinderGeometry(0.29, 0.23, 0.2, 16), PALETTE.buildingWall);
  bowl.position.set(at.x, COUNTER_TOP_Y + 0.1, at.z);
  detail.add(bowl);

  const rim = fitting(new TorusGeometry(0.29, 0.04, 6, 16), PALETTE.blossomPink);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(at.x, COUNTER_TOP_Y + 0.2, at.z);
  detail.add(rim);

  const spinner = fitting(new CylinderGeometry(0.09, 0.09, 0.18, 10), PALETTE.markerPink);
  spinner.position.set(at.x, COUNTER_TOP_Y + 0.21, at.z);
  detail.add(spinner);

  const fluff = new Mesh(
    new SphereGeometry(0.17, 10, 5),
    toonMaterial(PALETTE.blossomPink, { transparent: true, opacity: 0.75, depthWrite: false }),
  );
  fluff.castShadow = false;
  fluff.receiveShadow = false;
  fluff.position.set(at.x, COUNTER_TOP_Y + 0.27, at.z);
  fluff.scale.set(1, 0.6, 1);
  detail.add(fluff);

  return {
    detail,
    update: (_dt, elapsed) => {
      spinner.rotation.y = elapsed * 3.4;
      fluff.rotation.y = -elapsed * 1.4;
      fluff.scale.set(1 + Math.sin(elapsed * 2.6) * 0.06, 0.6, 1 + Math.cos(elapsed * 2.6) * 0.06);
    },
  };
}

// ---------------------------------------------------------------- ice cream

function iceCreamShop(): Fitout {
  const detail = new Group();

  // The freezer: five tubs of colourful scoops sunk into the counter top. Tubs
  // and scoops are one instanced mesh each, with per-instance colour.
  const tubColours = [PALETTE.buildingWall, PALETTE.buildingWall, PALETTE.buildingWall, PALETTE.buildingWall, PALETTE.buildingWall];
  const scoopColours = [
    PALETTE.markerPink,
    PALETTE.flowerYellow,
    PALETTE.markerMint,
    PALETTE.markerSky,
    PALETTE.markerLilac,
  ];
  // From beside the shopkeeper to the end of the counter, behind the cones.
  const tubX = (index: number): number => 0.58 - index * 0.52;
  const tubZ = 0.92;

  detail.add(
    colouredInstances(new CylinderGeometry(0.21, 0.19, 0.2, 10), tubColours, (index, position) => {
      position.set(tubX(index), COUNTER_TOP_Y + 0.02, tubZ);
    }),
  );
  detail.add(
    colouredInstances(new SphereGeometry(0.17, 10, 5), scoopColours, (index, position, scale) => {
      position.set(tubX(index), COUNTER_TOP_Y + 0.13, tubZ);
      scale.set(1, 0.66, 1);
    }),
  );

  return { detail, update: NO_UPDATE };
}

// ------------------------------------------------------------ surprise eggs

function surpriseEggShop(): Fitout {
  const detail = new Group();

  // The nest: a shallow basket of woven-looking rings.
  const basket = fitting(new CylinderGeometry(0.62, 0.46, 0.26, 16), PALETTE.wood);
  basket.position.set(-1.0, COUNTER_TOP_Y + 0.13, 0.98);
  detail.add(basket);

  const basketRim = fitting(new TorusGeometry(0.62, 0.06, 6, 16), PALETTE.woodLight);
  basketRim.rotation.x = Math.PI / 2;
  basketRim.position.set(-1.0, COUNTER_TOP_Y + 0.26, 0.98);
  detail.add(basketRim);

  // Six eggs in the nest as ONE instanced mesh with per-instance colour, and
  // their spots as a second. Six modelled eggs would be thirty draw calls for
  // six copies of the same 13 cm object.
  const shells = [
    PALETTE.stonePinkLight,
    PALETTE.markerLemon,
    PALETTE.markerMint,
    PALETTE.markerSky,
    PALETTE.markerLilac,
    PALETTE.blossomWhite,
  ];
  const eggAt = (index: number, position: Vector3): void => {
    const angle = (index / shells.length) * TAU;
    const ring = index % 2 === 0 ? 0.3 : 0.16;
    position.set(-1.0 + Math.cos(angle) * ring, COUNTER_TOP_Y + 0.3, 0.98 + Math.sin(angle) * ring * 0.7);
  };

  const eggs = colouredInstances(new SphereGeometry(0.115, 10, 5), shells, (index, position, scale, rotation) => {
    eggAt(index, position);
    scale.set(1, 1.3, 1);
    rotation.setFromAxisAngle(new Vector3(0, 0, 1), (index % 3) * 0.16 - 0.16);
  });
  detail.add(eggs);

  const spotColours = shells.map(() => PALETTE.markerPink);
  const spots = colouredInstances(new SphereGeometry(0.032, 8, 5), spotColours, (index, position, scale) => {
    eggAt(index, position);
    position.z += 0.1;
    position.y += 0.04;
    scale.set(1, 1, 0.5);
  });
  detail.add(spots);

  return { detail, update: NO_UPDATE };
}

/** The shops with something on the counter that is not for sale. */
const BUILDERS: Readonly<Partial<Record<ShopId, () => Fitout>>> = {
  balloon: balloonShop,
  candyFloss: candyFlossShop,
  iceCream: iceCreamShop,
  surpriseEgg: surpriseEggShop,
};

/** One shop's {@link Fitout}: an empty group for one with nothing but its goods. */
export function buildFitout(shopId: string): Fitout {
  return BUILDERS[shopId as ShopId]?.() ?? { detail: new Group(), update: NO_UPDATE };
}
