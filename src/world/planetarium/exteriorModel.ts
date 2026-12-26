import { modelPart } from '../../core/modelFile';
import planetariumUrl from '../../art/assets/planetarium.glb?later&url';

/** The planetarium's outside: fetched beside the game, as the arcade's is (`arcade/exteriorModel.ts`). */
export const PLANETARIUM_EXTERIOR_GLB = modelPart("the planetarium's outside", planetariumUrl);
