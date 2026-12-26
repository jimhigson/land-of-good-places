import { BackSide, CircleGeometry, Color, ConeGeometry, DirectionalLight, Group, HemisphereLight, InstancedMesh, MathUtils, Matrix4, Mesh, PerspectiveCamera, Quaternion, Scene, SphereGeometry, Vector3 } from 'three';
import { outfitToDraw, measurePetFit, wearOutfit } from '../../art/models/petClothes';
import { FIGURE_KIT } from '../../art/models/pets';
import { hasWalk, type AssetHandle } from '../../art/style/asset';
import type { Expression } from '../../art/style/faces';
import { toonMaterial } from '../../art/style/materials';
import { PALETTE } from '../../core/palette';
import { createKidWithLook, kidLookOf } from '../../entities/kidLook';
import { gameStore, walksInParade } from '../../state';
import { playBreathIn, playBurp, playEatingSound, playGulp, playOpenChime, playSurpriseChime } from '../../ui/chime';
import { shopItem } from '../../world/building/shops/catalogue';
import { KEEB_KERB_PET } from '../../world/building/shops/keebKerbPet';
import type { MiniGame, MiniGameContext, MiniGameFrame } from '../types';
import { createDinnerProps } from './props';
import { AT, CLOTH_FLIGHT, flights, LINES, MENUS, swell, through } from './script';
import { cameraShot } from './shots';
import { SEAT_HEIGHT, STOOL_HEIGHT, TABLE_HEIGHT } from './sizes';
import { createSayBubble } from './say';

/**
 * **Dinner at Keeb-Kerb's**: a scene she watches (Jim, 26 Dec 2026: *"this house
 * scene should be a non-interactive scripted event that happens inside the
 * house"*). He lays on a feast, has one little taste, and breathes in the lot,
 * tablecloth and all. Then he finds the biscuit he had hidden, and they share it.
 *
 * What happens when is `script.ts`; where it is seen from, `shots.ts`. The
 * curtain, the way out and coming back to the doorstep are the mini-games' own
 * (`MiniGameHost`).
 */

const ROOM_RADIUS = 5.6;
/** She sits on one side of the table, he stands on his stool at the other, both turned a little to the camera. */
const HER_X = -2.15;
const HIS_X = 2.05;
const TO_CAMERA = 0.4;
/** How wide he is, metres, before dinner, and how much bigger after. */
const HIS_WIDTH = 1.4;
const GROWS = 0.32;
const DISH_SCALE = 1.12;
/** Round the table: how far out the dishes stand, and her plate. */
const DISH_RING = 1.02;
/** Room for this many of her pets, behind the table where they are seen. */
const PET_SPOTS = [
  [-1.15, -2.15],
  [0.35, -2.4],
  [-2.75, -1.75],
] as const;
const STREAKS = 16;

/** Another menu each time. */
let visits = 0;

interface Guest {
  readonly handle: AssetHandle;
  readonly x: number;
  readonly z: number;
  face: Expression | null;
}

export async function createKeebDinner(): Promise<MiniGame> {
  const state = gameStore.get();
  // Not her own Keeb-Kerb: he is the host, and there is one of him.
  const out = state.inventory
    .filter((item) => walksInParade(item.kind) && item.following && item.uid !== state.carriedUid && item.id !== KEEB_KERB_PET.id)
    .slice(0, PET_SPOTS.length);
  const [kit] = await Promise.all([FIGURE_KIT.load(), ...out.map((item) => shopItem(item.id)?.body?.load())]);
  const asset = await kit.loadKeebKerbAsset('hero');

  const scene = new Scene();
  scene.background = new Color(PALETTE.keebPlaster);
  const camera = new PerspectiveCamera(40, 1, 0.1, 60);
  const props = createDinnerProps();
  const spare: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(made: T): T => {
    spare.push(made);
    return made;
  };

  // ---- the room
  scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.wood, 1.25));
  const key = new DirectionalLight(PALETTE.sunDay, 1.9);
  key.position.set(-3, 7, 6);
  scene.add(key);
  const fire = new DirectionalLight(PALETTE.fairyWarm, 0.6);
  fire.position.set(6, 2, -3);
  scene.add(fire);
  const wall = new Mesh(own(new SphereGeometry(ROOM_RADIUS, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2)), own(toonMaterial(PALETTE.keebPlasterLight, { side: BackSide, glow: 0.4 })));
  // Taller than it is round, and the floor runs on towards us: a phone held
  // upright looks in from outside, and must not see past the edges.
  wall.scale.y = 1.7;
  const floor = new Mesh(own(new CircleGeometry(ROOM_RADIUS * 4, 40)), own(toonMaterial(PALETTE.woodLight)));
  floor.rotation.x = -Math.PI / 2;
  scene.add(wall, floor);
  const put = (name: string, x: number, y: number, z: number, yaw = 0): Group => {
    const thing = props.make(name);
    thing.position.set(x, y, z);
    thing.rotation.y = yaw;
    scene.add(thing);
    return thing;
  };
  /** Against the wall, `bearing` round from the back, facing in. */
  const onWall = (name: string, bearing: number, y: number, from: number): Group => put(name, Math.sin(bearing) * from, y, -Math.cos(bearing) * from, -bearing);
  put('rug', 0, 0, 0);
  put('table', 0, 0, 0);
  put('chair', HER_X - 0.05, 0, 0, Math.PI / 2 - TO_CAMERA);
  put('stool', HIS_X, 0, 0);
  onWall('oven', 0.62, 0, 4.3);
  onWall('window', -0.42, 1.25, 5.25);
  onWall('shelf', -1.12, 1.9, 4.95);
  onWall('shelf', 0.08, 2.35, 4.75);
  const lamp = put('lamp', 0, 3.15, 0);

  // ---- the feast
  const menu = MENUS[visits % MENUS.length]!;
  visits += 1;
  const top = TABLE_HEIGHT + 0.03;
  const cloth = put('cloth', 0, 0, 0);
  const plateAt = new Vector3(-1.02, top, 0.12);
  const plate = put('plate', plateAt.x, top, plateAt.z);
  const feast: { readonly thing: Group; readonly home: Vector3 }[] = [];
  const lay = (name: string, x: number, y: number, z: number, yaw: number): void => {
    const thing = put(name, x, y, z, yaw);
    thing.scale.setScalar(DISH_SCALE);
    feast.push({ thing, home: thing.position.clone() });
  };
  menu.round.forEach((dish, i) => {
    const round = ((i + 1) / 8) * Math.PI * 2;
    lay(dish, -Math.cos(round) * DISH_RING, top, Math.sin(round) * DISH_RING, i * 0.7);
  });
  lay(menu.middle, 0.05, top, 0, 0.3);
  lay(menu.hers, plateAt.x, top + 0.04, plateAt.z, 0);
  const going = flights(feast.length);

  // ---- him
  const him = kit.createKeebKerbGlbFigure(asset, { outlines: true, earPhysics: kit.TUNING });
  him.setSize(HIS_WIDTH);
  him.root.position.set(HIS_X, STOOL_HEIGHT + 0.05, 0);
  him.root.rotation.y = -Math.PI / 2 + TO_CAMERA;
  scene.add(him.root);
  const mouth = new Vector3();

  // ---- her
  const her = createKidWithLook(kidLookOf(state));
  her.root.rotation.y = Math.PI / 2 - TO_CAMERA;
  scene.add(her.root);
  her.root.updateMatrixWorld(true);
  const hips = her.limbs.leftLeg.getWorldPosition(new Vector3()).y;
  const herSeat = SEAT_HEIGHT - hips + 0.12;
  her.root.position.set(HER_X, herSeat, 0);
  let herFace: Expression | null = null;

  // ---- her pets
  const guests: Guest[] = out.flatMap((item, i): Guest[] => {
    const handle = shopItem(item.id)?.model();
    if (!handle) return [];
    const outfit = outfitToDraw(item.outfit);
    const fit = outfit ? measurePetFit(item.id, handle) : null;
    if (fit && outfit) wearOutfit(fit, outfit);
    const [x, z] = PET_SPOTS[i]!;
    put('stool', x, 0, z);
    scene.add(handle.root);
    return [{ handle, x, z, face: null }];
  });

  // ---- the biscuit, and the air rushing in
  const left = put('lefthalf', 0, 0, 0);
  const right = put('righthalf', 0, 0, 0);
  const streaks = new InstancedMesh(own(new ConeGeometry(0.02, 1, 5)), own(toonMaterial(0xffffff, { glow: 0.85 })), STREAKS);
  streaks.frustumCulled = false;
  scene.add(streaks);

  let context: MiniGameContext | null = null;
  let say: ReturnType<typeof createSayBubble> | null = null;
  let aspect = 1;
  let last = -1;
  const crown = new Vector3();
  const matrix = new Matrix4();
  const at3 = new Vector3();
  const size3 = new Vector3();
  const lean = new Quaternion();
  const inward = new Vector3();
  const up = new Vector3(0, 1, 0);

  const faceOf = (at: number): Expression => {
    const blinking = at % 3.3 > 3.18;
    if (at < AT.taste) return blinking ? 'blink' : at > AT.tada ? 'happy' : 'neutral';
    if (at < AT.full + 1) return 'surprised';
    if (at < AT.hidden) return blinking ? 'blink' : 'sad';
    return blinking ? 'blink' : 'happy';
  };

  const pose = (at: number, dt: number): void => {
    const breath = Math.max(swell(at, AT.taste - 0.1, AT.taste + 0.75, 0.25, 0.1), swell(at, AT.breathe, CLOTH_FLIGHT.to, 0.5, 0.12));
    const stuffed = MathUtils.smoothstep(at, AT.breathe, AT.full) * (1 - 0.45 * MathUtils.smoothstep(at, AT.burp, AT.oops));
    // ---- him
    const gulp = going.reduce((most, flight) => Math.max(most, swell(at, flight.to, flight.to + 0.16, 0.06, 0.1)), swell(at, CLOTH_FLIGHT.to, CLOTH_FLIGHT.to + 0.3, 0.08, 0.2));
    const pleased = swell(at, AT.tada, AT.hungry, 0.3) + swell(at, AT.hidden, AT.end + 9, 0.3);
    const burp = swell(at, AT.burp, AT.burp + 0.5, 0.08, 0.3);
    const munching = swell(at, AT.munch, AT.end + 9, 0.2);
    him.setSize(HIS_WIDTH * (1 + GROWS * stuffed));
    him.root.position.y = STOOL_HEIGHT + 0.05 + pleased * Math.abs(Math.sin(at * 5.2)) * 0.12;
    him.root.position.x = HIS_X - breath * 0.12;
    him.pose({
      time: at,
      dt,
      stride: 0,
      inhale: Math.max(breath, burp),
      full: Math.min(1, stuffed + gulp * 0.4 + munching * Math.abs(Math.sin(at * 9)) * 0.5),
      puff: stuffed * 0.55 * (1 - burp * 0.6),
      squash: gulp * 0.8 + burp,
      nod: breath * -0.12 + swell(at, AT.oops - 0.6, AT.hidden, 0.4) * 0.22 + swell(at, AT.eyeing, AT.taste, 0.4) * 0.16,
      grin: pleased > 0 ? 1 : 0,
      earRaise: [pleased * 0.35, pleased * 0.35],
      earDroop: swell(at, AT.oops, AT.hidden, 0.4),
      expression:
        at < AT.eyeing ? 'gleeful'
        : at < AT.taste ? 'dreamy'
        : at < AT.breathe ? 'happy'
        : at < AT.burp ? 'full'
        : at < AT.plate ? 'surprised'
        : at < AT.hidden ? 'shy'
        : 'gleeful',
    });
    him.root.updateMatrixWorld(true);
    const grown = HIS_WIDTH * (1 + GROWS * stuffed);
    him.root.localToWorld(mouth.set(0, him.rig.middle * grown - 0.12, 0.48 * grown));
    him.root.localToWorld(crown.set(0, him.rig.height * grown + 0.25, 0));

    // ---- everything he eats
    going.forEach((flight, k) => {
      const { thing, home } = feast[k]!;
      const u = through(flight, at);
      thing.visible = u < 1;
      fly(thing, home, u, k, DISH_SCALE);
      // A tremble before it goes, once he is breathing in.
      if (u === 0 && at > AT.breathe) {
        thing.position.x += Math.sin(at * 41 + k * 2) * 0.015;
        thing.rotation.z = Math.sin(at * 37 + k) * 0.06;
      }
    });
    const clothGone = through(CLOTH_FLIGHT, at);
    cloth.visible = clothGone < 1;
    fly(cloth, ORIGIN, clothGone, 0.5, 1);
    // Her plate is left behind, spinning down on to the bare table.
    const drop = MathUtils.clamp((at - CLOTH_FLIGHT.from) / 0.9, 0, 1);
    plate.position.y = drop === 0 ? top : TABLE_HEIGHT + Math.abs(Math.sin(drop * Math.PI * 2)) * 0.22 * (1 - drop);
    plate.rotation.set(Math.sin(at * 26) * 0.2 * (drop > 0 ? 1 - drop : 0), drop * 5, 0);

    // ---- the biscuit: up from behind him, snapped, and one half across to her
    const found = MathUtils.smootherstep(at, AT.hidden, AT.hidden + 0.8);
    left.visible = right.visible = found > 0;
    if (found > 0) {
      const parted = MathUtils.smoothstep(at, AT.snap, AT.snap + 0.25) * 0.14;
      const across = MathUtils.smootherstep(at, AT.share, AT.munch);
      const bites = at < AT.munch ? 1 : Math.max(0.0001, 1 - Math.floor((at - AT.munch) / 0.6 + 1) / 4);
      const lift = Math.sin(found * Math.PI) * 0.55;
      at3.set(MathUtils.lerp(HIS_X + 0.4, HIS_X - 1.2, found), MathUtils.lerp(1.5, 1.42, found) + lift, MathUtils.lerp(-0.6, 0.62, found));
      for (const half of [left, right]) {
        half.rotation.set(1.15, 0, 0);
        half.scale.setScalar(1.35 * found);
        half.position.copy(at3);
      }
      right.position.x += parted;
      left.position.x -= parted;
      left.position.lerp(size3.set(HER_X + 0.72, 1.62, 0.42), across);
      left.position.y += Math.sin(across * Math.PI) * 0.4;
      right.position.lerp(mouth, swell(at, AT.munch - 0.4, AT.end + 9, 0.4) * 0.72);
      left.scale.multiplyScalar(bites);
      right.scale.multiplyScalar(bites);
    }

    // ---- her: leant back from the wind, then down at her empty plate
    const wind = swell(at, AT.breathe + 0.2, CLOTH_FLIGHT.to, 0.5, 0.2);
    const sad = swell(at, AT.plate, AT.hidden + 0.2, 0.5);
    const eager = swell(at, AT.hungry, AT.eyeing, 0.25);
    const eating = swell(at, AT.munch, AT.end + 9, 0.2);
    her.root.position.set(HER_X + wind * 0.1, herSeat + eager * Math.abs(Math.sin(at * 7)) * 0.05, 0);
    her.body.rotation.x = wind * 0.14 + Math.sin(at * 1.7) * 0.012;
    her.head.rotation.x = sad * 0.2 - eager * 0.05 + eating * Math.abs(Math.sin(at * 8)) * 0.1;
    her.head.rotation.y = swell(at, AT.feast + 0.3, AT.hungry, 0.4) * Math.sin((at - AT.feast) * 2.1) * 0.4;
    her.limbs.leftLeg.rotation.x = -1.35 + Math.sin(at * 3) * 0.07 * (1 - sad);
    her.limbs.rightLeg.rotation.x = -1.35 - Math.sin(at * 3) * 0.07 * (1 - sad);
    const hands = -0.75 - eager * 1.5 - wind * 0.9 - eating * 0.55 + sad * 0.45;
    her.limbs.leftArm.rotation.x = hands + eager * Math.sin(at * 9) * 0.2;
    her.limbs.rightArm.rotation.x = hands - eager * Math.sin(at * 9) * 0.2;
    const face = faceOf(at);
    if (face !== herFace) her.setExpression((herFace = face));
    her.update?.(dt);

    // ---- her pets, watching it go, and sliding a little towards him
    for (const [i, guest] of guests.entries()) {
      const { root } = guest.handle;
      root.position.set(guest.x + wind * 0.12, STOOL_HEIGHT + Math.abs(Math.sin(at * 5 + i)) * 0.09 * (eager + swell(at, AT.share, AT.end + 9, 0.3)), guest.z);
      root.rotation.set(0, Math.atan2(HIS_X * 0.4 - guest.x, 2.6 - guest.z), -wind * 0.16);
      if (hasWalk(guest.handle) && guest.face !== face) guest.handle.setExpression((guest.face = face));
      guest.handle.update?.(dt, at);
    }
    lamp.rotation.z = Math.sin(at * 1.3) * 0.03 - wind * 0.3;

    // ---- the air
    streaks.visible = breath > 0.05 && at > AT.breathe;
    if (streaks.visible) {
      for (let i = 0; i < STREAKS; i += 1) {
        const u = (at * 1.7 + i * 0.618) % 1;
        const round = i * 2.4;
        at3.set(mouth.x - 3.4 * (1 - u), mouth.y + Math.sin(round) * 1.25 * (1 - u), mouth.z + Math.cos(round) * 1.25 * (1 - u) + 0.2);
        inward.copy(mouth).sub(at3).normalize();
        matrix.compose(at3, lean.setFromUnitVectors(up, inward), size3.set(breath, 0.45 * Math.sin(u * Math.PI) + 0.01, breath));
        streaks.setMatrixAt(i, matrix);
      }
      streaks.instanceMatrix.needsUpdate = true;
    }
    cameraShot(camera, at, aspect);
    camera.updateMatrixWorld();
  };

  /** Up off the table and round into his mouth, smaller as it goes. */
  const fly = (thing: Group, home: Readonly<Vector3>, u: number, turn: number, scale: number): void => {
    const pull = u * u * (3 - 2 * u) * u;
    thing.position.lerpVectors(home, mouth, pull);
    const swirl = Math.sin(u * Math.PI);
    thing.position.y += swirl * 0.5 + Math.cos(u * 9 + turn) * 0.16 * swirl;
    thing.position.z += Math.sin(u * 9 + turn) * 0.3 * swirl;
    thing.rotation.z = -u * 2.2;
    thing.scale.setScalar(scale * (1 - 0.86 * pull));
  };

  /** Sounds, each once as its moment goes by. */
  const cues: readonly (readonly [at: number, play: () => void])[] = [
    [AT.tada, playSurpriseChime],
    [AT.taste, () => playBreathIn(0.8)],
    ...Array.from({ length: 6 }, (_, i): readonly [number, () => void] => [AT.breathe + i, () => playBreathIn(1.25)]),
    ...going.map((flight, k): readonly [number, () => void] => [flight.to, () => playGulp(k)]),
    [CLOTH_FLIGHT.to, () => playGulp(going.length + 2)],
    [AT.burp, playBurp],
    [AT.hidden + 0.2, playOpenChime],
    [AT.munch, playEatingSound],
  ];

  pose(0, 0);
  return {
    id: 'keebHouse',
    title: "Keeb-Kerb's House",
    watched: true,
    scene,
    camera,
    init(given) {
      context = given;
      say = createSayBubble(given.overlay);
    },
    update({ dt, elapsed }: MiniGameFrame) {
      const at = Math.min(elapsed, AT.end + 3);
      for (const [when, play] of cues) if (last < when && at >= when) play();
      last = at;
      pose(at, dt);
      const line = LINES.find(({ from, to }) => at >= from && at < to);
      say?.show(line?.says ?? null, crown, camera);
      if (elapsed >= AT.end) context?.finish({ id: 'keebHouse', outcome: 'finished', seconds: elapsed });
    },
    resize(width, height) {
      aspect = width / Math.max(1, height);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      cameraShot(camera, Math.max(0, last), aspect);
    },
    dispose() {
      say?.dispose();
      him.dispose();
      her.dispose?.();
      for (const { handle } of guests) handle.dispose?.();
      streaks.dispose();
      for (const one of spare) one.dispose();
      props.dispose();
    },
  };
}

const ORIGIN: Readonly<Vector3> = new Vector3();
