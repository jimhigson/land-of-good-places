import { Vector3 } from 'three';
import { createParachutePack, type ParachutePackHandle } from '../../art/models/parachutePack';
import type { Player } from '../../entities/Player';
import type { Chute, ChuteWearer } from './Chute';

/**
 * **Her parachute pack**, for the jump: on her back in place of her own bag (or
 * her jet pack), which comes back when it comes off — Jim, 25 Dec 2026: *"they
 * should be wearing a parachute normally and the strings come from a pack on
 * their back"*.
 */

/** Her body as the canopy lies on it, metres up from her feet and across: her middle and her big round head. */
const BODY = { up: 0.55, r: 0.36 } as const;
const HEAD = { up: 1.42, r: 0.86 } as const;
/** A hat standing this far over that is lain on too: a ball under its tip, wide enough that the cloth's grid cannot pass it by, and one halfway down. */
const HAT_OVER = 0.05;
const HAT_R = 0.36;
const HAT_FOOT_R = 0.5;

const _at = /* @__PURE__ */ new Vector3();

export class HerPack implements ChuteWearer {
  private readonly player: Player;
  private readonly pack: ParachutePackHandle = createParachutePack();
  private hat = 0;

  constructor(player: Player) {
    this.player = player;
  }

  wearPack(state: 'flying' | 'landed' | 'off'): void {
    const { player, pack } = this;
    const on = state !== 'off';
    if (on) player.model.jetpackAnchor.add(pack.root);
    else pack.root.removeFromParent();
    pack.setRisers(state === 'flying');
    player.wornJetpack?.setStowed(on);
    // Her own bag, away under it: hidden, never lost (`backpacks.ts`'s `setHidden`).
    player.model.setJetpackWorn(on || (player.wornJetpack?.isWorn ?? false));
    const top = player.topHeight;
    this.hat = top > HEAD.up + HEAD.r + HAT_OVER ? top - HAT_R + 0.05 : 0;
  }

  straps(left: Vector3, right: Vector3): void {
    this.pack.left.getWorldPosition(left);
    this.pack.right.getWorldPosition(right);
  }

  lieOn(chute: Chute): void {
    this.ball(chute, BODY.up, BODY.r);
    this.ball(chute, HEAD.up, HEAD.r);
    if (this.hat === 0) return;
    this.ball(chute, this.hat, HAT_R);
    this.ball(chute, (this.hat + HEAD.up + HEAD.r) / 2 - HAT_R, HAT_FOOT_R);
  }

  private ball(chute: Chute, up: number, r: number): void {
    // flat-ok: up her own body, stood on the planet by her group's own turn
    this.player.group.localToWorld(_at.set(0, up, 0));
    chute.ball(_at.x, _at.y, _at.z, r);
  }

  dispose(): void {
    this.pack.dispose();
  }
}
