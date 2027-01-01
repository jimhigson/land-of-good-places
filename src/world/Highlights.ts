import { Group, Mesh, MeshBasicMaterial, type Object3D, type RingGeometry, type Scene } from 'three';
import type { FrameContext, GameSystem } from '../core/types';
import {
  createRainbowRings,
  createRainbowSparks,
  rainbowRingGeometry,
  type RainbowRings,
  type RainbowSparks,
} from '../art/effects/rainbowRing';
import { SWEEP_SPEED } from '../art/effects/rainbowOutline';
import { keepShader, lightUp, rainbowSweep } from '../core/rainbowBand';
import { decal } from '../art/style/materials';
import type { InteractZone } from './interact';
import type { HighlightTarget } from './highlight';
import { notToon } from '../art/style/notToon';

/**
 * The HIGHLIGHT RULE, as one system — and, since 28 July 2026, the SELECTION
 * RULE's other half.
 *
 * GAME_DESIGN.md, absolute, applies everywhere: *everything you can interact
 * with is outlined in a rainbow when it is about to be used*. The SELECTION RULE
 * then made "about to be used" mean exactly one thing: **the rainbow outline IS
 * the selection**. Whatever `world/Selection.ts` has picked — by proximity, by
 * hover or by tap — is what is outlined, and `ui/ActionChips.ts` floats that
 * same thing's actions over it. One pick, two pictures of it, which is what
 * makes it impossible for the outline and the chips to disagree.
 *
 * This system therefore owns no picking of its own at all any more (it used to
 * own the hover ray; that moved to `Selection`, which needs it for taps too).
 * It draws, and it fires the activation flash on request.
 *
 * ### Cost
 *
 * One thing is selected, so one thing is drawn round, no matter how many
 * interactables the park grows; with nothing selected, nothing is. The drawing
 * is `core/rainbowBand.ts`, part of the ink line's pass.
 *
 * ### Day and night
 *
 * The rainbow is unlit, so it reads identically under the
 * midday sun and under a lamp post at 2 a.m. — which is the whole reason it is
 * not a toon material. What makes it survive *daylight over pale sand* is the
 * plum separators baked into the strip; see `art/effects/rainbowOutline.ts`.
 */

/** Clearance above the ground for the fallback ring, so it never z-fights the grass. */
const RING_CLEARANCE = 0.07;

/** The fallback ring never shrinks below this radius, in metres. */
const MIN_RING_RADIUS = 0.7;

/** Ring width as a fraction of its radius — a rim, not a dinner plate. */
const RING_INNER = 0.84;

/** Gentle breathing, shared by every highlight on screen: cycles per second, and depth. */
const PULSE_HZ = 0.5;
const PULSE_DEPTH = 0.12;

/**
 * The clock the activation flash runs on when the park's has stopped.
 *
 * Pressing E on a shop opens a panel, and a panel pauses the park — so the very
 * flash that says "you touched it" would freeze half-played, which reads as a
 * glitch rather than as confirmation. The flash is UI feedback, not gameplay, so
 * it keeps its own nominal tick while everything else is held still.
 */
const FROZEN_DT = 1 / 60;

export interface HighlightSources {
  /** The one selected thing, from `world/Selection.ts`, or null. */
  selected(): InteractZone | null;
  /** Is it selected by a mouse on it ({@link InteractZone.outline})? */
  pointedAt(): boolean;
  /** True while something else owns the screen — a shop, the book, the map, a sign. */
  blocked(): boolean;
}

export class Highlights implements GameSystem {
  /** Also what its rainbow is lit under (`rainbowBand.lightUp`): each child's outline is its own. */
  readonly name: string;
  readonly group = new Group();

  private readonly ringMaterial: MeshBasicMaterial;
  private readonly ringGeometry: RingGeometry;
  /** The fallback, for what has nothing to draw round. */
  private readonly ring: Mesh;
  private lit: { readonly id: string } | null = null;
  private targets: readonly HighlightTarget[] = [];

  /**
   * The activation flash: the hop rainbow's own pool, fired at whatever was
   * just used. Reused rather than rewritten — it is already a rainbow that
   * flicks outward, rises and fades over six-tenths of a second, which is
   * exactly what the rule asks for, and a second implementation of that would
   * be a second rainbow to keep in step with this one.
   */
  private readonly rings: RainbowRings;
  private readonly sparks: RainbowSparks;

  private readonly sources: HighlightSources;
  private readonly leads: boolean;
  /**
   * The one picture of the screen the rainbow is drawn in, where there is
   * more than one: player one's, 0, with two players (`game/hud/PlayerHalves.ts`
   * sets it), so her selection is not ringed in the other child's half.
   * Absent with one player: every picture, as ever.
   */
  view: number | undefined = undefined;

  /**
   * `player`: whose outline this is. Player one's, as ever, unless said; any
   * other child's is lit under its own name and leaves the one rainbow sweep
   * (which every outline shares) to player one's to move on.
   */
  constructor(
    scene: Scene,
    sources: HighlightSources,
    player = 0,
  ) {
    this.name = player === 0 ? 'highlights' : `highlights:${player}`;
    this.leads = player === 0;
    this.sources = sources;
    this.group.name = 'highlights';
    this.ringGeometry = rainbowRingGeometry(RING_INNER, 1);
    this.ringMaterial = notToon('marker', new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }));

    this.rings = createRainbowRings();
    this.sparks = createRainbowSparks();
    this.group.add(this.rings.root, this.sparks.root);

    this.ring = decal(new Mesh(this.ringGeometry, this.ringMaterial));
    this.ring.visible = false;
    this.ring.renderOrder = 3;
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.onBeforeRender = (renderer) => keepShader(renderer, this.ringMaterial);
    this.group.add(this.ring);

    scene.add(this.group);
  }

  /**
   * "You touched it": half a second of radiating rainbow and a scatter of
   * stars, at whatever was just used.
   *
   * Public, and called from exactly one place: `world/Selection.ts`, which is
   * the one thing that knows when something was selected, pressed or arrived at.
   * A tap is confirmed the moment it lands rather than when the walk it started
   * finishes, because on a phone that burst is the only "yes, that one" a child
   * gets.
   */
  flashZone(zone: InteractZone | null): void {
    if (!zone) return;
    const radius = Math.max(0.7, zone.pickRadius);
    // Small things get a quieter flash: the hop ring is sized for a child
    // landing, and a full-strength one around a single flower is a firework.
    this.rings.burst(zone.x, zone.y, zone.z, Math.min(1, 0.5 + radius * 0.18));
    this.sparks.burst(zone.x, zone.y, zone.z, radius);
  }

  update(context: FrameContext): void {
    // The flash keeps its own clock — see FROZEN_DT. Everything else here is
    // free to stop when the park does.
    const effectDt = context.dt > 0 ? context.dt : FROZEN_DT;
    this.rings.update(effectDt);
    this.sparks.update(effectDt);

    // The sweep runs even while nothing is highlighted, so a highlight that
    // appears mid-sweep is already in step with the next one.
    if (this.leads) rainbowSweep.offset = (rainbowSweep.offset - context.dt * SWEEP_SPEED) % 1;

    const pulse = 1 - PULSE_DEPTH * (0.5 - 0.5 * Math.cos(context.elapsed * PULSE_HZ * Math.PI * 2));
    if (this.leads) rainbowSweep.opacity = pulse;
    this.ringMaterial.opacity = pulse * 0.9;

    this.showZone(this.sources.blocked() ? null : this.sources.selected());
  }

  dispose(): void {
    this.rings.dispose();
    this.sparks.dispose();
    lightUp(this.name, []);
    this.ringGeometry.dispose();
    this.ringMaterial.dispose();
    this.group.removeFromParent();
  }

  // -------------------------------------------------------------- internals

  private showZone(picked: InteractZone | null): void {
    const zone = picked?.unringed ? null : picked;
    const first = zone?.highlight ?? (this.sources.pointedAt() ? zone?.outline?.[0] : undefined);
    const solid = first && hasMesh(first.object) ? first : null;
    if (zone?.id !== this.lit?.id) this.lit = zone && { id: zone.id };
    if (solid !== (this.targets[0] ?? null)) this.targets = !solid ? [] : zone?.highlight ? [solid] : (zone?.outline ?? []);
    lightUp(this.name, this.targets, 1, this.view);
    // No object named, or nothing drawn under it: the ring is the guarantee that
    // every registered interactable is highlighted regardless.
    this.ring.visible = zone !== null && !solid;
    if (!zone || solid) return;
    this.ring.position.set(zone.x, zone.y + RING_CLEARANCE, zone.z);
    const radius = Math.max(MIN_RING_RADIUS, zone.pickRadius);
    this.ring.scale.set(radius, radius, 1);
  }
}

function hasMesh(object: Object3D): boolean {
  return (object as Mesh).isMesh === true || object.children.some(hasMesh);
}
