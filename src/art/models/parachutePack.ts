import { modelBytes } from '../../core/modelFile';
import { Group, Mesh, Object3D } from 'three';
import parachutePackUrl from '../assets/parachutePack.glb?url';
import { readGlbParts, type GlbPart } from '../style/glb';
import { addSmoothOutline, disposeTree, markShared, solid, toonMaterial } from '../style/materials';
import { PALETTE } from '../../core/palette';
import { PACK_ANCHOR, PACK_PARTS, PACK_STRINGS_AT } from './parachutePackDimensions';

/**
 * **The parachute pack**, modelled in Sculta (`art/sculta/parachute_pack.sculta`,
 * built by `scripts/build-parachute-pack.mts`): a container on her back, straps
 * over her shoulders, and two risers up round her head that the parachute's
 * strings are tied to.
 *
 * Jim, 25 Dec 2026: the strings came *"from the top of the player's head, they
 * should be wearing a parachute normally and the strings come from a pack on
 * their back"*.
 *
 * The origin is where it sits against a back, as `jetpack.ts`'s is, so
 * `kid.jetpackAnchor.add(pack.root)` needs no offset maths. The geometry is
 * shared by every pack; a pet's is the same one, smaller.
 */
const parts: Map<string, GlbPart> = readGlbParts(modelBytes(parachutePackUrl));
for (const part of parts.values()) markShared(part.geometry);

const COLOURS: Readonly<Record<(typeof PACK_PARTS)[number], number>> = {
  pack: PALETTE.markerPink,
  flap: PALETTE.markerLemon,
  straps: PALETTE.ink,
  buckle: PALETTE.markerLemon,
  risers: PALETTE.ink,
};

export interface ParachutePackHandle {
  readonly root: Group;
  /** Where the strings are tied, at the top of each riser: her left (+X) and her right. */
  readonly left: Object3D;
  readonly right: Object3D;
  /** The risers stand while strings pull on them, and are gone once those are let go. */
  setRisers(up: boolean): void;
  dispose(): void;
}

/** One pack, `scale` of hers, its container in `colour`. */
export function createParachutePack(scale = 1, colour: number = COLOURS.pack): ParachutePackHandle {
  const root = new Group();
  root.name = 'gear.parachutePack';
  const fit = new Group();
  fit.scale.setScalar(scale);
  root.add(fit);
  const risers: Object3D[] = [];
  for (const name of PACK_PARTS) {
    const part = parts.get(name);
    if (!part) throw new Error(`parachutePack: the asset has no part named '${name}'. Re-run scripts/build-parachute-pack.mts.`);
    const mesh = new Mesh(part.geometry, toonMaterial(name === 'pack' ? colour : COLOURS[name]));
    mesh.name = `parachutePack:${name}`;
    mesh.position.copy(part.position);
    mesh.quaternion.copy(part.quaternion);
    mesh.scale.copy(part.scale);
    if (name === 'pack') {
      solid(mesh);
      addSmoothOutline(mesh, 0.018);
    } else {
      mesh.receiveShadow = true;
      if (name === 'flap') addSmoothOutline(mesh, 0.014);
    }
    if (name === 'risers') risers.push(mesh);
    fit.add(mesh);
  }
  const tie = (side: number): Object3D => {
    const at = new Object3D();
    // flat-ok: the pack's own frame, on her back
    at.position.set(side * PACK_STRINGS_AT.x, PACK_STRINGS_AT.y - PACK_ANCHOR.y, PACK_STRINGS_AT.z - PACK_ANCHOR.z);
    fit.add(at);
    return at;
  };
  return {
    root,
    left: tie(1),
    right: tie(-1),
    setRisers(up: boolean): void {
      for (const riser of risers) riser.visible = up;
    },
    dispose(): void {
      root.removeFromParent();
      disposeTree(root);
    },
  };
}
