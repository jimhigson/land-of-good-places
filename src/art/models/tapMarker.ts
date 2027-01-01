import {
  BufferAttribute,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
} from 'three';
import { PALETTE, TAU, clamp01 } from '../style/bridge';
import { ART } from '../style/artPalette';
import { decal } from '../style/materials';
import { starGeometry } from '../style/shapes';
import { rainbowRingGeometry } from '../effects/rainbowRing';
import { faceOnGround } from '../../world/up';
import { notToon } from '../style/notToon';

/**
 * **Where she is going** — the rainbow beacon that stands on a tapped (or
 * map-picked, or chip-asked) destination for as long as she is walking there.
 *
 * Jim, 19 December 2026: *"the current destination should be highlighted."*
 * It used to be a little pink ring on the grass, which read well under her
 * feet and not at all from across the park — and since a long journey now
 * fast-forwards the world rather than dashing (`entities/timeWarp.ts`), she
 * spends that journey walking towards it, so it has to be seen from afar.
 * Three parts, all in the game's one rainbow (GAME_DESIGN.md's HIGHLIGHT rule:
 * rainbow means "this is the thing"):
 *
 * - **A rainbow ring on the ground**, the hop ring's own geometry
 *   (`rainbowRingGeometry`), with a cream middle and three sweets orbiting it.
 * - **A soft rainbow beam** rising out of it, a candy-stripe spiral that turns
 *   slowly and fades out as it climbs — tall enough to stand above hedges,
 *   stalls and the crowd, so the spot can be picked out before it is reached.
 * - **A bobbing star** in the beam at about twice her height: the "you're
 *   going here!" pin. Lemon for a patch of ground, pink for a *thing* (the
 *   lift, a slide, the grown-up), the same "come and press this" colours the
 *   old ring used.
 *
 * Unlit on purpose. It is a *marker*, like the plot signs and the fairy-light
 * bulbs: it has to read at midnight as clearly as at noon, so it uses
 * `MeshBasicMaterial` rather than the toon ramp (ART_DIRECTION §2, and the same
 * rule `AnchorPlots` follows). It never casts or receives a shadow — a shadow
 * under a piece of UI would look like a hole in the grass. Pigment, not light:
 * normal blending, as the hop ring learned (additive blew out over the pale
 * sand paths).
 *
 * Everything is authored around the origin in the marker's own frame, flat on
 * its own ground plane with its own up along +Y; the root is stood on the
 * ground it marks every time it moves ({@link place}, `faceOnGround`), so out
 * in the park it leans with the planet like everything else standing there.
 */

/** How far above the surface the ring floats, to keep it out of z-fighting. */
const HOVER = 0.06;

/** The ground ring's rainbow band. */
const RING_INNER = 0.48;
const RING_OUTER = 0.8;
/** Where the sweets orbit: the middle of the band. */
const ORBIT_RADIUS = (RING_INNER + RING_OUTER) / 2;

/** How tall the beam stands, in metres, and how wide it is at the foot and the top. */
const BEAM_HEIGHT = 4.2;
const BEAM_FOOT = 0.32;
const BEAM_TOP = 0.46;
/** Turns the candy stripe makes up the beam's height. */
const BEAM_TWIST = 1.5;
/** How opaque the beam is at its foot; it fades to nothing at the top. */
const BEAM_FOOT_ALPHA = 0.55;

/** The star's height above the ground, in metres: about twice a child's. */
const STAR_HEIGHT = 2.5;
const STAR_SIZE = 0.62;

/** How much of the marker's own strength its ring and middle have as a preview of a click. */
const PREVIEW_FAINT = 0.7;

export class TapMarker {
  readonly root = new Group();
  /** Total height in metres — the beam's — as the asset contract asks. */
  readonly height = BEAM_HEIGHT;

  private readonly ring: Mesh;
  private readonly disc: Mesh;
  private readonly beam: Mesh;
  private readonly star: Mesh;
  private readonly dots: Mesh[] = [];
  private readonly ringMaterial: MeshBasicMaterial;
  private readonly discMaterial: MeshBasicMaterial;
  private readonly beamMaterial: MeshBasicMaterial;
  private readonly starMaterial: MeshBasicMaterial;
  private readonly dotMaterial: MeshBasicMaterial;

  private strength = 0;
  private spin = 0;
  private running = false;
  /** See the constructor. */
  private readonly preview: boolean;
  /** Whose spot it is, as a colour ({@link tint}), or null: the game's own lemon and pink. */
  private owner: number | null = null;

  /**
   * `preview`: **where a click would send her, before she clicks** (Jim,
   * 1 Jan 2027: *"pre-highlight the spot they will walk to under the cursor
   * on click"*). The same ring on the ground, fainter, and nothing standing
   * on it: no beam, no star and no sweets, which say "she is going here" and
   * would be a lighthouse swinging about under a moving mouse.
   */
  constructor(preview = false) {
    this.preview = preview;
    this.root.name = preview ? 'tap-marker-preview' : 'tap-marker';
    this.root.userData['tapMarker'] = this;
    this.root.visible = false;
    // Drawn after the world so it is never lost inside the grass it sits on.
    this.root.renderOrder = 4;

    this.ringMaterial = markerMaterial(0xffffff);
    this.ringMaterial.vertexColors = true;
    this.discMaterial = markerMaterial(PALETTE.blossomWhite);
    this.dotMaterial = markerMaterial(PALETTE.markerLemon);
    this.starMaterial = markerMaterial(PALETTE.markerLemon);
    this.beamMaterial = markerMaterial(0xffffff);
    this.beamMaterial.vertexColors = true;
    this.beamMaterial.side = DoubleSide;

    this.ring = decal(new Mesh(rainbowRingGeometry(RING_INNER, RING_OUTER), this.ringMaterial));
    // flat-ok: authored flat in the marker's own frame; `place` stands the root on the local ground every time it moves
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = HOVER;

    this.disc = decal(new Mesh(new CircleGeometry(0.3, 22), this.discMaterial));
    // flat-ok: authored flat in the marker's own frame; `place` stands the root on the local ground every time it moves
    this.disc.rotation.x = -Math.PI / 2;
    this.disc.position.y = HOVER;

    this.beam = decal(new Mesh(beamGeometry(), this.beamMaterial));
    this.beam.position.y = HOVER;

    this.star = decal(new Mesh(starGeometry(STAR_SIZE, 0.06, 5, 0.16, Math.PI), this.starMaterial));
    this.star.position.y = STAR_HEIGHT;

    this.root.add(this.ring, this.disc, this.beam, this.star);
    this.beam.visible = !preview;
    this.star.visible = !preview;

    // Three little sweets orbiting the ring. Cheap, and they turn a flat target
    // reticle into something that belongs in a sweet-shop park.
    const dotGeometry = new SphereGeometry(0.075, 10, 5);
    for (let i = 0; i < 3; i += 1) {
      const dot = decal(new Mesh(dotGeometry, this.dotMaterial));
      dot.visible = !preview;
      dot.scale.set(1, 0.8, 1);
      this.dots.push(dot);
      this.root.add(dot);
    }
  }

  /**
   * Shows the marker at a destination, and says whether it is a *thing* (the
   * lift, a slide, the grown-up) rather than a patch of ground — the star goes
   * pink for a thing and lemon for ground.
   *
   * `running` is the double-tap "run there" — the marker pops bigger and its
   * sweets spin and breathe faster, so a running errand reads differently
   * from a stroll before the character has even set off.
   */
  show(x: number, y: number, z: number, interactive: boolean, running = false): void {
    this.place(x, y, z);
    this.root.visible = true;
    this.running = running;
    // With two players the star and the sweets are her own colour, whatever she is walking to.
    this.starMaterial.color.setHex(this.owner ?? (interactive ? PALETTE.markerPink : PALETTE.markerLemon));
    this.dotMaterial.color.setHex(this.owner ?? (interactive ? PALETTE.markerPink : PALETTE.markerLemon));
  }

  /**
   * **Whose spot this is, in her colour** (Jim, 1 Jan 2027: *"give player 1
   * and 2 a distinct colour to show their destination waypoints"*). The
   * middle, the star and the sweets are that colour outright; the rainbow
   * ring and the beam keep their bands, washed half-way towards it, so two
   * spots side by side are told apart from across the park. Never asked with
   * one player, whose marker is the one it has always been.
   */
  tint(colour: number): void {
    this.owner = colour;
    this.discMaterial.color.setHex(colour);
    this.starMaterial.color.setHex(colour);
    this.dotMaterial.color.setHex(colour);
    this.ringMaterial.color.setHex(colour).lerp(WHITE, 0.5);
    this.beamMaterial.color.setHex(colour).lerp(WHITE, 0.5);
  }

  /** Moves the marker without restarting its pop-in — for a moving target. */
  moveTo(x: number, y: number, z: number): void {
    this.place(x, y, z);
  }

  hide(): void {
    this.root.visible = false;
    this.strength = 0;
    this.running = false;
    this.applyStrength();
  }

  /**
   * `visible` drives a springy pop in and a quick fade out, so the beacon never
   * simply blinks away when the character arrives.
   */
  update(dt: number, elapsed: number, visible: boolean): void {
    const target = visible ? 1 : 0;
    // Pops in fast, fades out a touch slower: appearing should feel instant,
    // disappearing should feel like the marker was used up.
    const rate = visible ? 9 : 6;
    this.strength += (target - this.strength) * clamp01(rate * dt);

    if (this.strength < 0.01) {
      if (this.root.visible) this.root.visible = false;
      return;
    }
    this.root.visible = true;

    // Running spins and breathes noticeably faster, and sits a size class
    // bigger overall — the same trick a bigger, quicker-pulsing "you are
    // here" reticle uses in any map UI, just built from the sweets already
    // orbiting the ring.
    this.spin += dt * (this.running ? 2.4 : 1.1);
    const breathe =
      1 + Math.sin(elapsed * (this.running ? 7 : 4.2)) * (this.running ? 0.12 : 0.07);
    const pop = (this.running ? 0.8 : 0.7) + this.strength * 0.3;
    this.root.scale.setScalar(pop * breathe);

    for (let i = 0; i < this.dots.length; i += 1) {
      const dot = this.dots[i];
      if (!dot) continue;
      const angle = this.spin + (TAU * i) / this.dots.length;
      dot.position.set(
        Math.cos(angle) * ORBIT_RADIUS,
        HOVER + 0.1 + Math.sin(elapsed * 5 + i) * 0.05,
        Math.sin(angle) * ORBIT_RADIUS,
      );
    }

    // The stripe climbs as the beam turns; the star turns the other way and
    // bobs, rising in on the pop so it lands rather than appears.
    this.beam.rotation.y = this.spin * 0.8;
    this.star.rotation.y = -this.spin * 1.6;
    this.star.position.y = STAR_HEIGHT * (0.55 + 0.45 * this.strength) + Math.sin(elapsed * 3.1) * 0.12;

    this.applyStrength();
  }

  dispose(): void {
    this.ring.geometry.dispose();
    this.disc.geometry.dispose();
    this.beam.geometry.dispose();
    this.star.geometry.dispose();
    this.dots[0]?.geometry.dispose();
    this.ringMaterial.dispose();
    this.discMaterial.dispose();
    this.beamMaterial.dispose();
    this.starMaterial.dispose();
    this.dotMaterial.dispose();
  }

  /** At (x, y, z), stood on the ground there: the planet's up outdoors, `+Y` indoors. */
  private place(x: number, y: number, z: number): void {
    this.root.position.set(x, y, z);
    faceOnGround(this.root, 0);
  }

  private applyStrength(): void {
    const faint = this.preview ? PREVIEW_FAINT : 1;
    this.ringMaterial.opacity = this.strength * 0.95 * faint;
    this.discMaterial.opacity = this.strength * 0.6 * faint;
    this.beamMaterial.opacity = this.strength;
    this.starMaterial.opacity = this.strength;
    this.dotMaterial.opacity = this.strength;
  }
}

const WHITE = /* @__PURE__ */ new Color(0xffffff);

/** {@link TapMarker.tint} for a marker known only by its root: a navigator's and the hover's keep theirs to themselves. */
export function tintMarker(root: Group, colour: number): void {
  (root.userData['tapMarker'] as TapMarker | undefined)?.tint(colour);
}

function markerMaterial(colour: number): MeshBasicMaterial {
  return notToon('marker', new MeshBasicMaterial({
    color: colour,
    transparent: true,
    // Off, so the overlapping pieces never carve each other up as they fade,
    // and so the marker reads on top of whatever it is lying on.
    depthWrite: false,
    toneMapped: false,
  }));
}

/**
 * The beam: an open tube along the marker's own up, its foot at the origin,
 * painted with a rainbow candy-stripe that winds {@link BEAM_TWIST} times up it
 * and fades from {@link BEAM_FOOT_ALPHA} at the foot to nothing at the top.
 * The colours and the fade are baked into the vertices (RGBA), as the hop ring
 * bakes its bands: no texture, no shader, nothing to keep in step.
 */
function beamGeometry(): CylinderGeometry {
  const radial = 32;
  const rows = 16;
  const geometry = new CylinderGeometry(BEAM_TOP, BEAM_FOOT, BEAM_HEIGHT, radial, rows, true);
  geometry.translate(0, BEAM_HEIGHT / 2, 0);

  const position = geometry.getAttribute('position');
  const colours = new Float32Array(position.count * 4);
  const bands = ART.rainbow;
  const from = new Color();
  const to = new Color();
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const up = clamp01(position.getY(i) / BEAM_HEIGHT);
    const z = position.getZ(i);
    // Round the tube and up it at once: a spiral stripe.
    const around = (Math.atan2(z, x) / TAU + 1) % 1;
    const stripe = ((around + up * BEAM_TWIST) % 1) * bands.length;
    const index = Math.floor(stripe) % bands.length;
    from.setHex(bands[index] ?? 0xffffff);
    to.setHex(bands[(index + 1) % bands.length] ?? 0xffffff);
    from.lerp(to, stripe - Math.floor(stripe));
    colours[i * 4] = from.r;
    colours[i * 4 + 1] = from.g;
    colours[i * 4 + 2] = from.b;
    // Strongest just above the ground, gone by the top: a soft column of
    // light rather than a pole, and it never ends in a hard rim.
    const fade = 1 - up;
    colours[i * 4 + 3] = BEAM_FOOT_ALPHA * fade * fade;
  }
  geometry.setAttribute('color', new BufferAttribute(colours, 4));
  return geometry;
}
