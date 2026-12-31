import { PALETTE } from '../core/palette';
import { lazyArrayView, lazyView } from '../boot/lazyView';
import { registerPlanCache } from '../boot/planCaches';
import { placedEntry } from './parkLayout';

/**
 * Reserved plots for the features that arrive in later build steps.
 *
 * Each entry becomes an empty `Group` in the scene named `anchor:<id>`, with a
 * marked-out ground plot and a temporary "coming soon" sign. When you build the
 * real thing, add your content to that group and set `showPlaceholder` to false
 * for the anchor (see `AnchorPlots.setPlaceholderVisible`).
 *
 * The numbers here are the single source of truth for where things go: the path
 * network routes spurs to `entrance`, and scenery scattering avoids
 * `boundingRadius` so nobody plants a tree inside the ferris wheel.
 */
export type AnchorId = 'building' | 'ballPit' | 'ferrisWheel' | 'dodgems' | 'waterFight' | 'hotel' | 'reptileHouse' | 'library' | 'arcade' | 'planetarium' | 'penguinHouse' | 'fastCoaster' | 'logFlume';

/**
 * A plot's shape on the ground.
 *
 * `rect` may carry **corner discs**, and the castle is why (issue #549). Its
 * four turrets stand half a wall thickness *outside* each corner of its
 * rectangle and bulge 2.21 m further out again, so a rectangle cannot describe
 * where the castle actually reaches — and everything that asked the rectangle
 * got the wrong answer in the same direction. The collision world did not know
 * the turrets existed, so a child walked through them; and the layout solver
 * did not either, so on three of the sixteen pool seeds it put the castle's own
 * doormat and path spur inside one.
 *
 * Declaring the discs on the footprint means every consumer of
 * `edgeDistanceAlong` — the entrance placement in `parkLayout` and the spur's
 * target in `paths.ts` — gets the true extent from one place, rather than each
 * being patched to know about turrets.
 */
export type AnchorFootprint =
  | { readonly kind: 'circle'; readonly radius: number }
  | {
      readonly kind: 'rect';
      readonly halfX: number;
      readonly halfZ: number;
      /** Solids standing at the rectangle's corners, in the plot's own frame. */
      readonly corners?: {
        readonly at: readonly (readonly [number, number])[];
        readonly radius: number;
      };
    };

export interface AnchorDefinition {
  readonly id: AnchorId;
  /** Centre of the plot on the ground plane, [x, z]. */
  readonly position: readonly [number, number];
  readonly footprint: AnchorFootprint;
  /** Radius used for path routing and scenery exclusion. */
  readonly boundingRadius: number;
  /** Where the path spur arrives, [x, z]. The sign stands here. */
  readonly entrance: readonly [number, number];
  /**
   * Yaw in radians the sign faces. 0 looks down +Z.
   *
   * Exactly `CAMERA_FACING_YAW` (45°), the one fixed angle the camera ever
   * looks from (ARCHITECTURE.md, "One camera angle, forever") — a sign facing
   * any other way is one a child simply cannot read. Every anchor gets the
   * same exact yaw (issue #269: axis-aligned to the camera, not an arbitrary
   * per-anchor rotation).
   */
  readonly signYaw: number;
  readonly signTitle: string;
  readonly signSubtitle: string;
  readonly accent: number;
  /** A note to whoever builds this — read it before you start. */
  readonly notes: string;
}

/**
 * Sign copy and styling per anchor — the *words* stay authored here; the
 * *positions* come from the layout solver (Decision 5: the park is generated,
 * not authored). `placed()` joins the two.
 */
interface AnchorCopy {
  readonly signYawNudge?: number;
  readonly signTitle: string;
  readonly signSubtitle: string;
  readonly accent: number;
  readonly notes: string;
}

function placed(id: AnchorId, copy: AnchorCopy): AnchorDefinition {
  const p = placedEntry(id);
  return {
    id,
    position: [p.x, p.z],
    footprint: p.footprint,
    boundingRadius: p.boundingRadius,
    entrance: [p.entranceX, p.entranceZ],
    signYaw: p.signYaw + (copy.signYawNudge ?? 0),
    signTitle: copy.signTitle,
    signSubtitle: copy.signSubtitle,
    accent: copy.accent,
    notes: copy.notes,
  };
}

function anchorsNow(): readonly AnchorDefinition[] {
  return [
    placed('building', {
    signTitle: 'The Castle',
    signSubtitle: 'come in and look around!',
    accent: PALETTE.markerSky,
    notes:
      'Multi-floor castle: glass lift, escalators, stairs, trampoline ' +
      'and the top of the ginormous slide. The slide exits towards the ballPit ' +
      'anchor, which the layout solver keeps within reach (see parkManifest).',
  }),
    placed('hotel', {
    signTitle: 'The Land Hotel',
    signSubtitle: 'fifty floors of crystal!',
    accent: PALETTE.markerLilac,
    notes:
      'Eleri (issue #236): crystal hotel near the castle. Reception gives you ' +
      'a key; the lift says "yours" on your floor; the top suite is rainbow ' +
      'with beds to sleep on or jump between. Rooms are disjoint spaces - see ' +
      'world/hotel/.',
  }),
    placed('reptileHouse', {
    signTitle: 'The Reptile House',
    signSubtitle: 'walk in through her mouth!',
    accent: PALETTE.markerMint,
    notes:
      'Jim, 2 Oct 2026: Sunny the snake is the building and her open mouth is ' +
      'the door. Inside is its own space (world/reptileHouse/): exhibits, the ' +
      'Tortoise Ride, the nursery and Scales & Tails.',
  }),
    placed('library', {
    signTitle: 'The Library',
    signSubtitle: 'shh, stories inside!',
    accent: PALETTE.markerSky,
    notes:
      'Jim, 13 Oct 2026 (#714): a pillared library whose door leads to a dim ' +
      'one-floor reading room, its own space (world/library/): shelves of ' +
      'books, the librarian\'s desk, the story rug and a secret shelf.',
  }),
    placed('arcade', {
    signTitle: 'The Arcade',
    signSubtitle: 'come and play!',
    accent: PALETTE.markerLemon,
    notes:
      'Jim, 2 Dec 2026 (#791): a giant walk-in arcade cabinet whose door leads ' +
      'to a room of arcade cabinets, its own space (world/arcade/). One is ' +
      'playable: The Adventures of Keeb-Kerb, whose prize is a keychain.',
  }),
    placed('planetarium', {
    signTitle: 'The Planetarium',
    signSubtitle: 'come and see the stars!',
    accent: PALETTE.markerLilac,
    notes:
      'Jim, 26 Dec 2026: a domed building whose door leads to a round dark room, ' +
      'its own space (world/planetarium/), with a show of the real constellations.',
  }),
    placed('penguinHouse', {
    signTitle: 'The Penguin House',
    signSubtitle: 'come in out of the snow!',
    accent: PALETTE.markerSky,
    notes:
      'Jim, 31 Dec 2026: a big igloo whose tunnel leads to a cold room, its own ' +
      'space (world/penguinHouse/).',
  }),
    placed('ballPit', {
    signTitle: 'Ball Pit',
    signSubtitle: 'the ginormous slide lands here!',
    accent: PALETTE.markerLemon,
    notes:
      'Landing pit of squishy balls at the bottom of the ginormous slide. The ' +
      'manifest holds it within slide reach of the building whatever the seed.',
  }),
    placed('ferrisWheel', {
    signTitle: 'Space Ferris Wheel',
    signSubtitle: 'all the way up to space!',
    accent: PALETTE.markerLilac,
    notes:
      'The wheel climbs into space: park shrinks, Earth appears, stars, moon, ' +
      'planets, a waving alien and Space RiPika. It lights up at night.',
  }),
    placed('dodgems', {
    signTitle: 'Dodgems',
    signSubtitle: 'bonk the wobbly tree!',
    accent: PALETTE.markerPink,
    notes:
      'Arena floor plus the fake wooden tree in the middle. Bonking the tree ' +
      'wobbles it, drops apples, rains leaves and pops a surprised bird out.',
  }),
    placed('waterFight', {
    signTitle: 'Water Fight',
    signSubtitle: 'very big water guns!',
    accent: PALETTE.markerMint,
    notes:
      'Splash points, giggling kids who splash back, drippy soaked hair and a ' +
      'little rainbow when lots of water is in the air.',
  }),
    placed('fastCoaster', {
    signTitle: 'The Rollercoaster',
    signSubtitle: 'fast, with a loop the loop!',
    accent: PALETTE.markerPink,
    notes:
      'Jim, 25 Dec 2026 (#1073): a genuinely fast rollercoaster with drops, ' +
      'banked corners and a loop (world/fastCoaster/).',
  }),
    placed('logFlume', {
    signTitle: 'The Log Flume',
    signSubtitle: 'you will get splashed!',
    accent: PALETTE.markerSky,
    notes:
      'Jim, 25 Dec 2026 (#1073): log boats round a closed channel with a big ' +
      'drop (world/flume/).',
  }),
  ];
}
let anchorsMemo: readonly AnchorDefinition[] | null = null;
/** A view: the anchors stand where the layout the park's driver decided put them, and follow a re-decision. */
export const ANCHORS: readonly AnchorDefinition[] = lazyArrayView(() => (anchorsMemo ??= anchorsNow()));
registerPlanCache(() => {
  anchorsMemo = null;
});

export const ANCHORS_BY_ID: Readonly<Record<AnchorId, AnchorDefinition>> = lazyView(
  () => Object.fromEntries(ANCHORS.map((anchor) => [anchor.id, anchor])) as Record<AnchorId, AnchorDefinition>,
);

/** Scene-graph name given to each anchor's group. */
export function anchorGroupName(id: AnchorId): string {
  return `anchor:${id}`;
}
