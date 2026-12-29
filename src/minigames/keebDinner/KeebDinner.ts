import { CloseUp } from '../../art/closeUp';
import { outfitToDraw, measurePetFit, wearOutfit } from '../../art/models/petClothes';
import { FIGURE_KIT } from '../../art/models/pets';
import { createKidWithLook, kidLookOf } from '../../entities/kidLook';
import { gameStore, walksInParade } from '../../state';
import { playBreathIn, playBurp, playEatingSound, playGulp, playOpenChime, playSurpriseChime } from '../../ui/chime';
import { shopItem } from '../../world/building/shops/catalogue';
import { KEEB_KERB_PET } from '../../world/building/shops/keebKerbPet';
import type { MiniGame, MiniGameContext, MiniGameFrame } from '../types';
import { addWayOut, createSayBubble } from './say';
import { AT, CLOTH_FLIGHT, LINES, MENUS } from './script';
import { PET_SPOTS, stageDinner } from './stage';

/**
 * **Dinner at Keeb-Kerb's**: a scene she watches (Jim, 26 Dec 2026: *"this house
 * scene should be a non-interactive scripted event that happens inside the
 * house"*). He lays on a feast, has one little taste, and breathes in the lot,
 * tablecloth and all. Then he finds the biscuit he had hidden, and they share it.
 *
 * What happens when is `script.ts`; what is seen, `stage.ts`; from where, `shots.ts`. The
 * curtain, the way out and coming back to the doorstep are the mini-games' own
 * (`MiniGameHost`).
 */

/** Another menu each time. */
let visits = 0;

export async function createKeebDinner(): Promise<MiniGame> {
  const state = gameStore.get();
  // Not her own Keeb-Kerb: he is the host, and there is one of him.
  const out = state.inventory
    .filter((item) => walksInParade(item.kind) && item.following && item.uid !== state.carriedUid && item.id !== KEEB_KERB_PET.id)
    .slice(0, PET_SPOTS.length);
  const [kit] = await Promise.all([FIGURE_KIT.load(), ...out.map((item) => shopItem(item.id)?.body?.load())]);
  const asset = await kit.loadKeebKerbAsset('hero');
  const her = createKidWithLook(kidLookOf(state));
  const closeUp = new CloseUp();
  const stage = stageDinner({
    him: kit.createKeebKerbGlbFigure(asset, { outlines: true, earPhysics: kit.TUNING }),
    her,
    guests: out.flatMap((item) => {
      const handle = shopItem(item.id)?.model();
      if (!handle) return [];
      const outfit = outfitToDraw(item.outfit);
      const fit = outfit ? measurePetFit(item.id, handle) : null;
      if (fit && outfit) wearOutfit(fit, outfit);
      return [handle];
    }),
    menu: MENUS[visits % MENUS.length]!,
  });
  visits += 1;
  await closeUp.ready(her.root);

  /** Sounds, each once as its moment goes by. */
  const cues: readonly (readonly [at: number, play: () => void])[] = [
    [AT.tada, playSurpriseChime],
    [AT.taste, () => playBreathIn(0.8)],
    ...Array.from({ length: 6 }, (_, i): readonly [number, () => void] => [AT.breathe + i, () => playBreathIn(1.25)]),
    ...stage.flights.map((flight, k): readonly [number, () => void] => [flight.to, () => playGulp(k)]),
    [CLOTH_FLIGHT.to, () => playGulp(stage.flights.length + 2)],
    [AT.burp, playBurp],
    [AT.hidden + 0.2, playOpenChime],
    [AT.munch, playEatingSound],
  ];


  // A link to look at his mouth by: `/keeb-dinner?mouth`.
  const mouthOnly = new URLSearchParams(location.search).has('mouth');
  let context: MiniGameContext | null = null;
  let say: ReturnType<typeof createSayBubble> | null = null;
  let last = -1;
  return {
    id: 'keebHouse',
    title: "Keeb-Kerb's House",
    watched: true,
    scene: stage.scene,
    camera: stage.camera,
    init(given) {
      context = given;
      say = createSayBubble(given.overlay);
      addWayOut(given.overlay, given.leave);
    },
    update({ dt, elapsed }: MiniGameFrame) {
      if (mouthOnly) {
        stage.tryMouth(elapsed, dt);
        return;
      }
      const at = Math.min(elapsed, AT.end + 3);
      for (const [when, play] of cues) if (last < when && at >= when) play();
      last = at;
      stage.pose(at, dt);
      closeUp.update(her.root);
      const line = LINES.find(({ from, to }) => at >= from && at < to);
      say?.show(line?.says ?? null, stage.crown, stage.camera);
      if (elapsed >= AT.end) context?.finish({ id: 'keebHouse', outcome: 'finished', seconds: elapsed });
    },
    resize: stage.resize,
    dispose() {
      say?.dispose();
      closeUp.end();
      stage.dispose();
    },
  };
}
