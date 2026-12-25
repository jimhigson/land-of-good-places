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
  readonly page: '/' | '/slots' | '/spawn?pos=0,20' | '/book' | '/claw-machine';
  /** The `screens.add` name, when it is a screen: then everything on it must be reached. */
  readonly screen?: string;
  /** Runs in the page, to open it. `boardRide(id)` and friends are what the deep links use. */
  readonly open?: string;
  /** In the page: is it open? A screen is asked of the layer itself. */
  readonly isOpen?: string;
  /** How it is opened by hand, where that is what is being proved. */
  readonly openBy?: Readonly<Record<Device, string>>;
  /** What a mouse and a finger press to leave; a controller presses B, a keyboard Escape. */
  readonly out?: string;
  /** Pressed instead of leaving, where there is only on: then `isOpen` must go false or `window.__used` be set. */
  readonly use?: string;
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
  { name: 'keyringRack', page: PARK, screen: 'keyringRack', open: `game.miniGames.boardRide('keychainStall')`, out: '.keychain-view-close .shop-close' },
  { name: 'updateGate', page: PARK, screen: 'updateGate', open: `import('/src/ui/UpdateGate.ts').then((m) => new m.UpdateGate(document.getElementById('ui-root')).show(async () => { window.__used = true; return false; }))`, use: '.update-gate-go' },
  { name: 'spookyHouse', page: PARK, screen: 'spookyHouse', open: `game.miniGames.open('spookyHouse')`, out: RIDE_OUT, spared: { touch: NOT_A_FINGER } },
  { name: 'petMenu', page: PARK, isOpen: 'game.petMenu.isOpen', openBy: { pad: '11', key: 'KeyB', mouse: '.pill--pets', touch: '.pill--pets' }, out: '.petmenu-elsewhere' },
  { name: 'parkMap', page: PARK, isOpen: 'game.parkMap.isOpen', openBy: { pad: '8', key: 'KeyM', mouse: '.pill--map', touch: '.pill--map' }, out: '.parkmap-close' },
  { name: 'cuteODex', page: PARK, isOpen: 'game.cuteODex.isOpen', openBy: { pad: '9', key: 'KeyI', mouse: '.pill--dex', touch: '.pill--dex' }, out: '.cutodex-card .shop-close' },
  ride('ferrisWheel', 'spaceFerrisWheel', 'game.world.ferrisWheel.isRiding'),
  ride('balloon', 'hotAirBalloon', 'game.world.balloon.isRiding'),
  ride('skyCruiser', 'skyCruiser', 'game.world.coaster.isRiding'),
  ride('fireworks', 'fireworks', 'game.world.fireworks.isRiding'),
  curtain('dodgems', 'dodgems'),
  curtain('waterFight', 'waterFight'),
];
