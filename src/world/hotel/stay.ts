import type { Group, Mesh } from 'three';
import type { CloseUp } from '../../art/closeUp';
import type { PetFit, WornOutfit } from '../../art/models/petClothes';
import type { CreatureHandle } from '../../art/style/asset';
import type { RideHolder } from '../../entities/Player';
import type { LiftChooser } from '../../ui/LiftChooser';
import type { HotelCinematic } from './cinematic';
import type { HotelLift } from './HotelLift';
import type { PetBedSpot, PetParadeLink } from './interior';
import type { PetWardrobeErrands } from './petWardrobe';

/** A bed of the suite's, as a stay keeps the one she is asleep in. */
export interface StayBed {
  readonly x: number;
  readonly z: number;
  readonly id: string;
  readonly blanket: Group;
  readonly bedIndex: number;
}

/** The pet that trots over to eat beside her, and the bowls. */
export interface StayFeast {
  readonly pet: CreatureHandle;
  readonly petBowl: Group;
  readonly bowl: Group;
  readonly fromX: number;
  readonly fromZ: number;
  readonly toX: number;
  readonly toZ: number;
  readonly facing: number;
  t: number;
}

/**
 * **One child's own stay in the hotel**: everything the hotel used to keep
 * once, for player one, that is one child's and not the building's. Her seat
 * at breakfast and the pet that eats beside her, her nap and the pets sent to
 * bed with her, the camera moment she is in (her cereal, a painting, a
 * window), her ride in the lift, and her pets' turns at their wardrobe.
 *
 * The hotel keeps one for each child by her place in its `Occupancy`
 * (`HotelInterior.stays`): player one's is made with the hotel and is what
 * every unconverted caller and every check reads; another child's is made the
 * first time she does something in here. With one player there is one, and
 * every loop over them is one turn.
 */
export class Stay {
  /** Which child: her `Visitor.index`, 0 for player one. */
  readonly index: number;
  /** Her own camera moments: eased from her own follow camera and back to it. */
  readonly cine: HotelCinematic;
  /** Her own ride in the lift: a portal lift has no car, so each child has a lift to herself. */
  readonly lift: HotelLift;

  /** The chair she is sat at, by id. */
  seatedAt: string | null = null;
  feast: StayFeast | null = null;
  /** The breakfast pet's clothes: whose choice they are, where they go on it, and what is on. */
  feastDressed: { readonly uid: string; readonly fit: PetFit; clothes: WornOutfit | null } | null = null;

  /** What holds her in a chair, and in a bed: hers alone, made when first needed. */
  chairHolder: RideHolder | null = null;
  bedHolder: RideHolder | null = null;

  /** The painting she is stood looking at. */
  lookingAt: object | null = null;

  /** Which camera moment is hers now. */
  moment: 'food' | 'art' | 'window' | null = null;
  closeUp: CloseUp | null = null;
  /** Whether her moment's camera had her picture last frame: the seam is told only when that changes. */
  cineOn = false;
  /** Lets go of her picture, while her moment's camera has it through her own screen (two players). */
  letGoCamera: (() => void) | null = null;
  /** Her picture is of the park from the tower (a window, with two players): `Hotel.looksOut`. */
  out = false;

  napping = false;
  nappingAt: StayBed | null = null;
  /** Gives her use button back, while a nap has it (a child who is not player one). */
  wakeButton: (() => void) | null = null;
  /** Her pets that went to bed with her: each one's bed, and the line that walked it there. */
  readonly abed: { readonly uid: string; readonly spot: PetBedSpot; readonly parade: PetParadeLink }[] = [];
  /** The Zs over her own head, made the first time she sleeps (player one's are made with the hotel). */
  glyphs: readonly { readonly mesh: Mesh; readonly phase: number }[] | null = null;

  /** Her pets' turns at their wardrobe. */
  errands: PetWardrobeErrands | null = null;
  /** Her lift's buttons, in her own pane (a child who is not player one: player one's panel is the game's). */
  chooser: LiftChooser | null = null;
  /** Gives her use button back, while her lift's buttons have it. */
  liftButton: (() => void) | null = null;

  constructor(index: number, cine: HotelCinematic, lift: HotelLift) {
    this.index = index;
    this.cine = cine;
    this.lift = lift;
  }
}
