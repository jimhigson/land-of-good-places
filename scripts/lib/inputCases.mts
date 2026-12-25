/**
 * **Everything in the game a hand can use, said once** (#1067): one line here
 * for each thing that opens, starts or is ridden, and one for each file that
 * listens to a finger, a mouse, a key or a wheel, or makes a button.
 *
 * `check:input-layer` fails for a file or a screen that has no line.
 * `check:every-device` opens each {@link CASES} entry four times, with nothing
 * but a controller, a keyboard, a mouse or a finger, and fails unless she can
 * reach everything on it, press it, and get out.
 */
export type Device = 'pad' | 'key' | 'mouse' | 'touch';

export interface InputCase {
  readonly name: string;
  /** The page it opens on; cases that share one are run one after another. */
  readonly page: '/' | '/slots' | '/spawn?pos=0,20' | '/book' | '/claw-machine' | '/keeb-kerb';
  /** The `screens.add` name, when it is a screen: then everything on it must be reached. */
  readonly screen?: string;
  /** Runs in the page, to open it. `boardRide(id)` and friends are what the deep links use. */
  readonly open?: string;
  /** In the page: is it open? A screen is asked of the layer itself. */
  readonly isOpen?: string;
  /** How it is opened by hand, where that is what is being proved; after {@link open}, which only takes her there. */
  readonly openBy?: Readonly<Record<Device, string>>;
  /**
   * It is moved about in its own way (`InputScreen.move`), and its way out does what its last button does:
   * what is chosen, which an arrow must change. The mouse and the finger are still asked for every button.
   */
  readonly chosen?: string;
  /** What a mouse and a finger press to leave; a controller presses B, a keyboard Escape. */
  readonly out?: string;
  /** Pressed instead of leaving, where there is only on: then `isOpen` must go false or `window.__used` be set. */
  readonly use?: string;
  /** Its buttons are not walked to, and why. */
  readonly comesAndGoes?: string;
  /** Devices it is not asked of, each with why. */
  readonly spared?: Partial<Record<Device, string>>;
}

const PARK = '/spawn?pos=0,20';
const RIDE_OUT = '.ride-end';
const NOT_A_FINGER = 'a finger waits for the game to finish: Jim took the ✕ off these for thumbs';
const ride = (name: string, id: string, isOpen: string): InputCase => ({ name, page: PARK, open: `game.miniGames.boardRide('${id}')`, isOpen, out: RIDE_OUT });
const curtain = (name: string, id: string): InputCase => ({
  name,
  page: PARK,
  open: `game.miniGames.open('${id}')`,
  isOpen: 'game.miniGames.active',
  out: RIDE_OUT,
  spared: { touch: NOT_A_FINGER },
});

export const CASES: readonly InputCase[] = [
  { name: 'characterCreation', page: '/', screen: 'characterCreation', use: '.charcreate-go' },
  { name: 'nameLetters', page: '/', screen: 'nameLetters', open: `import('/src/ui/NameKeyboard.ts').then((m) => m.openLetters(document.querySelector('.charcreate-name-input'), document.querySelector('.charcreate')))`, out: '.name-keyboard button:last-of-type' },
  { name: 'colourWheel', page: '/', screen: 'colourWheel', open: `document.querySelector('.colourwheel-trigger').click()`, out: '.colourwheel-done:visible' },
  { name: 'slotPicker', page: '/slots', screen: 'slotPicker', use: '.slot-new' },
  { name: 'shop', page: PARK, screen: 'shop', open: 'game.shopping.openShopById(game.world.shopStands()[0].id)', out: '.shop-panel[data-open="true"] .shop-close' },
  { name: 'facePaint', page: PARK, screen: 'facePaint', open: `game.miniGames.boardRide('facePaintStall')`, out: '.facepaint-close' },
  { name: 'keyringRack', page: PARK, screen: 'keyringRack', open: `game.miniGames.boardRide('keychainStall')`, chosen: 'game.selection.selected?.id', out: '.keychain-view-close .shop-close' },
  { name: 'updateGate', page: PARK, screen: 'updateGate', open: `import('/src/ui/UpdateGate.ts').then((m) => new m.UpdateGate(document.getElementById('ui-root')).show(async () => { window.__used = true; return false; }))`, use: '.update-gate-go' },
  { name: 'spookyHouse', page: PARK, screen: 'spookyHouse', open: `game.miniGames.open('spookyHouse')`, comesAndGoes: 'its faces pop up and go again, too quick to walk round', out: RIDE_OUT, spared: { touch: NOT_A_FINGER } },
  { name: 'petMenu', page: PARK, open: `Promise.all([import('/src/state/store.ts'), import('/src/world/building/shops/catalogue.ts')]).then(([{ gameStore }, { shopItem }]) => gameStore.quietly(() => gameStore.catchWildPetOnce(shopItem('pet.kitten'))))`, isOpen: 'game.petMenu.isOpen', openBy: { pad: '11', key: 'KeyB', mouse: '.pill--pets', touch: '.pill--pets' }, out: '.petmenu-elsewhere' },
  { name: 'parkMap', page: PARK, isOpen: 'game.parkMap.isOpen', openBy: { pad: '8', key: 'KeyM', mouse: '.pill--map', touch: '.pill--map' }, out: '.parkmap-close' },
  { name: 'cuteODex', page: PARK, isOpen: 'game.cuteODex.isOpen', openBy: { pad: '9', key: 'KeyI', mouse: '.pill--dex', touch: '.pill--dex' }, out: '.cutodex-card .shop-close' },
  { name: 'actionChip', page: PARK, open: `(({ x, z }) => game.player.teleport(x, z))(game.world.shopStands()[0])`, isOpen: 'game.shopping.uiOpen', openBy: { pad: '3', key: 'KeyE', mouse: '.action-chip', touch: '.action-chip' }, out: '.shop-panel[data-open="true"] .shop-close' },
  { name: 'lift', page: PARK, screen: 'lift', open: `game.miniGames.boardRide('railRaceLift')`, openBy: { pad: '3', key: 'KeyE', mouse: '.lift-call', touch: '.lift-call' }, use: '.lift-floor:not([data-here="true"])' },
  { name: 'wardrobe', page: PARK, screen: 'wardrobe', open: `game.miniGames.boardRide('hotelDressing')`, chosen: `[...document.querySelectorAll('.charcreate--scene [aria-selected="true"]')].map((e) => e.textContent).join()`, out: '.charcreate--scene .charcreate-go' },
  { name: 'selfie', page: PARK, screen: 'selfie', open: 'game.takeSelfie()', out: '.selfie-button:last-of-type' },
  { name: 'journeySkip', page: PARK, screen: 'journeySkip', open: `import('/src/ui/JourneySkip.ts').then((m) => { const skip = new m.JourneySkip(); skip.onPress(() => { window.__used = true; skip.dispose(); }); skip.show(); })`, use: '.journey-skip--ready button' },
  { name: 'tiltQuestion', page: PARK, screen: 'tiltQuestion', open: `import('/src/ui/TiltQuestion.ts').then((m) => m.askAboutTilt(document.getElementById('ui-root')))`, out: '.tilt-question button:last-of-type' },
  { name: 'bookReader', page: '/book', isOpen: 'game.bookReader.isOpen', out: '.book-close' },
  { name: 'clawMachine', page: '/claw-machine', isOpen: 'game.world.arcade.clawPlaying', openBy: { pad: '3', key: 'KeyE', mouse: '.action-chip', touch: '.action-chip' }, out: '.claw-close .shop-close' },
  { name: 'keebKerb', page: '/keeb-kerb', isOpen: 'game.miniGames.active', out: '.kk-leave' },
  { name: 'bootFailure', page: PARK, screen: 'bootFailure', open: `(document.getElementById('boot-splash') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'boot-splash' })), import('/src/ui/bootFailure.ts').then((m) => m.showBootFailure('check:every-device, on purpose')))`, use: '.boot-again' },
  ride('ferrisWheel', 'spaceFerrisWheel', 'game.world.ferrisWheel.isRiding'),
  ride('balloon', 'hotAirBalloon', 'game.world.balloon.isRiding'),
  ride('skyCruiser', 'skyCruiser', 'game.world.coaster.isRiding'),
  ride('fireworks', 'fireworks', 'game.world.fireworks.isRiding'),
  curtain('dodgems', 'dodgems'),
  curtain('waterFight', 'waterFight'),
];

/**
 * Every file outside `core/input/` that listens on something of its own or makes
 * a button: the cases that prove it, or why there is none.
 */
export const FILES: Readonly<Record<string, readonly string[] | string>> = {
  'src/ui/CharacterCreation.ts': ['characterCreation'],
  'src/ui/OptionCarousel.ts': ['characterCreation'],
  'src/ui/ColourWheelPicker.ts': ['colourWheel'],
  'src/ui/NameKeyboard.ts': ['nameLetters'],
  'src/ui/spellWithButtons.ts': ['nameLetters'],
  'src/ui/SlotPicker.ts': ['slotPicker'],
  'src/ui/ShopPanel.ts': ['shop'],
  'src/ui/FacePaintPanel.ts': ['facePaint'],
  'src/world/KeychainShop.ts': ['keyringRack'],
  'src/ui/UpdateGate.ts': ['updateGate'],
  'src/ui/PetMenu.ts': ['petMenu'],
  'src/ui/ParkMap.ts': ['parkMap'],
  'src/ui/CuteODex.ts': ['cuteODex'],
  'src/ui/ScreenControls.ts': ['ferrisWheel', 'balloon', 'dodgems'],
  'src/minigames/overlay.ts': ['dodgems', 'waterFight', 'spookyHouse'],
  'src/minigames/spookyHouse/hotspots.ts': ['spookyHouse'],
  'src/minigames/keebKerb/controls.ts': ['keebKerb'],
  'src/minigames/keebKerb/hud.ts': ['keebKerb'],
  'src/ui/ActionChips.ts': ['actionChip'],
  'src/ui/LiftPanel.ts': ['lift'],
  'src/ui/JourneySkip.ts': ['journeySkip'],
  'src/ui/TiltQuestion.ts': ['tiltQuestion'],
  'src/ui/bootFailure.ts': ['bootFailure'],
  'src/selfie/PhotoPrint.ts': ['selfie'],
  'src/ui/Hud.ts': ['selfie', 'cuteODex'],
  'src/world/arcade/clawHud.ts': ['clawMachine'],
  'src/world/library/reader/BookReader.ts': ['bookReader'],
  'src/ui/DexShelfView.ts': 'the same shelf by finger and mouse that the arrows and stick walk (`CuteODex.steer`); only its opening and closing are proved',
  'src/ui/DexReveal.ts': 'any press goes on, and it shows only as something is collected',
  'src/ui/DexPrize.ts': 'the party at 100%: the Cute-o-dex\'s way out closes it (`CuteODex.close`), and a finger or the mouse its button',
  'src/ui/WhatsNew.ts': 'one button: the use button or the way out closes it (`Game.controlOwners`, `whatsNew`), and it shows once a release',
  'src/ui/RaceHud.ts': 'boost and duck for a thumb; the keys, the pad and the two mouse buttons do the same (`RailRace`), and the race ends by itself',
  'src/ui/ParkUnavailableScreen.ts': 'drawn on the bootFailure screen, for a park with no file; the layer drives it as that',
  'src/ui/PerfOverlay.ts': 'a developer\'s, behind `?perf=1`',
};

/** A screen no case opens, and why. */
export const SCREENS_WITHOUT_A_CASE: Readonly<Record<string, string>> = {};

/** The files that may listen to the whole window, and why. */
export const WINDOW_LISTENERS: Readonly<Record<string, string>> = {
  'src/core/audio.ts': 'sound may start only at a gesture, whichever it is',
  'src/update-adoption.ts': 'only notes that she has touched the page',
  'src/ui/TapBurst.ts': 'draws sparkles where a click fell; presses nothing',
  'src/ui/UpdateGate.ts': 'keeps the keyboard from the park under it; the case proves its button',
  'src/ui/CuteODex.ts': 'shortcuts besides the layer (C, the page keys, any key puts a new thing away); the arrows and the stick are `CuteODex.steer`',
  'src/world/library/reader/BookReader.ts': 'the page keys, besides the layer; the arrows and the stick are `BookReader.steer`',
};
