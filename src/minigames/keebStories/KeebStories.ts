import { CloseUp } from '../../art/closeUp';
import { outfitToDraw, measurePetFit, wearOutfit } from '../../art/models/petClothes';
import { FIGURE_KIT } from '../../art/models/pets';
import { createKidWithLook, kidLookOf } from '../../entities/kidLook';
import { gameStore, walksInParade } from '../../state';
import { shopItem } from '../../world/building/shops/catalogue';
import { KEEB_KERB_PET } from '../../world/building/shops/keebKerbPet';
import type { MiniGame, MiniGameContext, MiniGameFrame } from '../types';
import { beganStory, sawStory, type Showing } from './names';
import { PET_SPOTS } from './room';
import { createSayBubble } from './say';
import { STORIES } from './stories';
import { linesFor } from './timetable';
import { stageMouth } from './tryMouth';

/**
 * **Keeb-Kerb's stories**: scenes she watches inside his house. Each is a
 * folder: `script.ts` says what happens when, `shots.ts` from where it is
 * seen, `stage.ts` what is seen. This plays any of them. The curtain, the way
 * out and coming back to the doorstep are the mini-games' own (`MiniGameHost`).
 */
export async function createKeebStory({ name, counts }: Showing): Promise<MiniGame> {
  const story = STORIES[name];
  const state = gameStore.get();
  // Not her own Keeb-Kerb: he is the host, and there is one of him.
  const out = state.inventory
    .filter((item) => walksInParade(item.kind) && item.following && item.uid !== state.carriedUid && item.id !== KEEB_KERB_PET.id)
    .slice(0, PET_SPOTS.length);
  const [kit] = await Promise.all([FIGURE_KIT.load(), story.fetch?.(), ...out.map((item) => shopItem(item.id)?.body?.load())]);
  const asset = await kit.loadKeebKerbAsset('hero');
  // A link to look at his mouth by: `/keeb-dinner?mouth`.
  const mouthOnly = typeof location !== 'undefined' && new URLSearchParams(location.search).has('mouth');
  const her = createKidWithLook(kidLookOf(state), { wheelchair: story.afoot && state.player.wheelchair });
  const closeUp = new CloseUp();
  const stage = (mouthOnly ? stageMouth : story.stage)({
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
    calm: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  });

  await closeUp.ready(her.root);

  const lines = linesFor(story.lines, out.length);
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
    },
    update({ dt, elapsed }: MiniGameFrame) {
      if (mouthOnly) {
        stage.pose(elapsed, dt);
        return;
      }
      const at = Math.min(elapsed, story.end + 3);
      for (const [when, play] of stage.cues) if (last < when && at >= when) play();
      if (counts && last < 0) beganStory(name);
      if (counts && last < story.end && at >= story.end) sawStory(name);
      last = at;
      stage.pose(at, dt);
      closeUp.update(her.root);
      const line = lines.find(({ from, to }) => at >= from && at < to);
      say?.show(line?.says ?? null, stage.crown, stage.camera);
      if (elapsed >= story.end) context?.finish({ id: 'keebHouse', outcome: 'finished', seconds: elapsed });
    },
    resize: stage.resize,
    dispose() {
      say?.dispose();
      closeUp.end();
      stage.dispose();
    },
  };
}
