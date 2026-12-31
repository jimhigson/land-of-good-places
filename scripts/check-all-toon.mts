/**
 * **`check:all-toon` — everything light falls on is cartoon-shaded.**
 *
 * Jim, 26 December 2026: *"No, everything should use cartoon shading with no
 * exceptions."* A surface is made by `toonMaterial` or `groundMaterial`
 * (`src/art/style/materials.ts`), lamps and screens too. What is no surface at
 * all is made inside `notToon('<why>', …)` (`src/art/style/notToon.ts`), and
 * every file that does so is written down in {@link ASKED} below. A new one
 * fails here: make it toon, or ask Jim and add it.
 *
 * It reads the syntax tree of every `.ts` under `src/` and fails on
 *
 * - a three.js material made, or extended, any other way, under whatever name
 *   it was imported;
 * - a mesh or sprite made with no material, which three draws in a plain unlit
 *   white one;
 * - more, or fewer, `notToon` calls in a file than {@link ASKED} says.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { forEachNode, lineIndex, parseTypeScript, type Node } from './ts-ast.mts';
import { NOT_TOON, type NotToon } from '../src/art/style/notToon.ts';

/** The one file that may make a toon material. */
const OWNER = 'art/style/materials.ts';

/** Every file that makes something without cartoon shading: why, and how many. */
const ASKED: Record<NotToon, Record<string, number>> = {
  sky: {
    'minigames/keebKerb/view.ts': 1,
    'world/Sky.ts': 1,
    // The bus ride's, driven before there is a park: the same sky, and its sun.
    'world/entrance/rideSunrise.ts': 2,
    'world/stars/StarPoints.ts': 1,
    'world/planetarium/show.ts': 4,
  },
  light: {
    'art/effects/spritePuffs.ts': 1,
    'art/models/balloonBurner.ts': 1,
    'minigames/ferrisWheel/space.ts': 1,
    'minigames/spookyHouse/room.ts': 1,
    'minigames/waterFight/rainbow.ts': 1,
    'ui/DexReveal.ts': 1,
    // The beam in the air: Jim, 27 Dec 2026, "None of our lighting is cartoon style, so that is fine".
    'world/StatueLights.ts': 1,
    'world/building/castleShow/SpotLights.ts': 1,
    'world/bulbGlow.ts': 1,
    'world/hotel/tv/axolotlShow.ts': 1,
    'world/library/secretShelf.ts': 1,
    'world/reptileHouse/exhibits.ts': 2,
    'world/reptileHouse/lightPools.ts': 1,
    'world/weather/sprayBow.ts': 1,
  },
  air: {
    'world/ferrisWheel/dust.ts': 2,
    'world/weather/mist.ts': 1,
    'world/weather/pollen.ts': 1,
    'world/weather/rain.ts': 1,
    'world/weather/steam.ts': 1,
  },
  spark: {
    'art/effects/flowerSparkle.ts': 1,
    'art/effects/rainbowRing.ts': 1,
    'art/effects/starGlints.ts': 1,
    'minigames/dodgems/arena.ts': 1,
    'minigames/dodgems/sparks.ts': 1,
    'minigames/ferrisWheel/sparks.ts': 1,
    'minigames/keebKerb/view.ts': 1,
    'world/FacePaintStall.ts': 1,
    'world/StallView.ts': 1,
    'world/Snowfall.ts': 2,
    'art/effects/flyingSparks.ts': 1,
    'world/hotel/tv/axolotlShow.ts': 1,
    // The igloo's splashes and its snow machine's flakes.
    'world/penguinHouse/drips.ts': 1,
    'world/penguinHouse/snowMachine.ts': 1,
    'world/railRace/sparks.ts': 1,
  },
  picture: {
    'art/effects/puffSong.ts': 1,
    'minigames/dodgems/giggles.ts': 1,
    'minigames/dodgems/tree.ts': 1,
    'minigames/waterFight/water.ts': 1,
    'ui/DexShelfView.ts': 2,
    'ui/NameLabel.ts': 1,
    'ui/SpeechBubble.ts': 1,
    'world/arcade/clawMachine.ts': 1,
    'world/hotel/tv/SuiteTv.ts': 1,
    'world/hotel/tv/keebKerbShow.ts': 1,
    'world/hotel/tv/parkTourShow.ts': 2,
    // The fish or the heart over each penguin at feeding time.
    'world/penguinHouse/feeding.ts': 1,
  },
  marker: {
    'art/effects/rainbowOutline.ts': 1,
    'art/effects/rainbowRing.ts': 1,
    'art/models/tapMarker.ts': 1,
    'core/rainbowBand.ts': 4,
    'minigames/dodgems/Dodgems.ts': 1,
    'minigames/waterFight/WaterFight.ts': 1,
    'ui/DexShelfView.ts': 2,
    'world/Highlights.ts': 1,
  },
  ink: {
    'core/inkPass.ts': 3,
    'art/models/clawMachineAssets.ts': 2,
    'art/style/bake.ts': 1,
    'art/style/materials.ts': 1,
    'ui/dexCubby.ts': 1,
    'ui/inkHull.ts': 1,
  },
  screen: {
    'minigames/Transition.ts': 1,
    'world/flume/splash.ts': 1,
    'world/hotel/tv/keebKerbShow.ts': 1,
    'world/hotel/tv/parkTourShow.ts': 1,
    'world/library/reader/BookReader.ts': 1,
  },
  shadow: {
    'ui/DexShelfView.ts': 1,
  },
  unseen: {
    'art/models/reptileHouseAssets.ts': 1,
    'art/models/tvRemote.ts': 1,
    'art/style/glbMeasure.ts': 1,
    'boot/shaderWarmup.ts': 1,
    'core/rainbowBand.ts': 1,
    'minigames/ferrisWheel/friends.ts': 1,
    'ui/DexShelfView.ts': 2,
    'world/building/castleShow/KnightShadows.ts': 1,
    'world/shadowJoin.ts': 1,
    'world/slide/cameras.ts': 1,
    'world/sunShadowCache.ts': 4,
  },
};

/** Three classes drawn with a white unlit material when none is given, and which argument it is. Those here are only measured, or given one straight after. */
const DRAWN = new Set(['Mesh', 'InstancedMesh', 'SkinnedMesh', 'Sprite', 'Points', 'Line', 'LineSegments', 'LineLoop']);
const GIVEN_LATER: Record<string, number> = { 'art/models/reptiles.ts': 1, 'world/reptileHouse/babyCloseup.ts': 2 };

const fouls: string[] = [];
const found = new Map<string, number>();
const bare = new Map<string, number>();
let made = 0;

const files = (readdirSync('src', { recursive: true }) as string[]).filter((name) => name.endsWith('.ts') && !name.endsWith('.d.ts')).sort();
for (const file of files) {
  const text = readFileSync(`src/${file}`, 'utf8');
  const tree = parseTypeScript(`src/${file}`, text);
  const lineOf = lineIndex(text);
  /** What three.js calls each name this file imported. */
  const three = new Map<string, string>();
  const whole = new Set<string>();
  const excused = new Set<number>();
  forEachNode(tree, (node: Node) => {
    if (node.type === 'ImportDeclaration' && /^three($|\/)/.test(node.source.value)) {
      for (const one of node.specifiers) {
        if (one.type === 'ImportSpecifier') three.set(one.local.name, 'name' in one.imported ? one.imported.name : one.imported.value);
        else whole.add(one.local.name);
      }
    }
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'notToon') {
      const [why, material] = node.arguments;
      const reason = why?.type === 'Literal' ? String(why.value) : '?';
      const key = `${reason} ${file}`;
      found.set(key, (found.get(key) ?? 0) + 1);
      if (material?.type === 'NewExpression') excused.add(material.start);
      else fouls.push(`src/${file}:${lineOf(node.start) + 1}: notToon must be given a \`new …Material(…)\` on the spot, so it can be seen what it excuses`);
    }
  });
  const nameOf = (callee: Node): string | null => {
    if (callee.type === 'Identifier') return three.get(callee.name) ?? null;
    if (callee.type === 'MemberExpression' && callee.object.type === 'Identifier' && whole.has(callee.object.name) && callee.property.type === 'Identifier') return callee.property.name;
    return null;
  };
  forEachNode(tree, (node: Node) => {
    const made_ = node.type === 'NewExpression' ? nameOf(node.callee) : (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') && node.superClass ? nameOf(node.superClass) : null;
    if (made_ === null) return;
    if (made_.endsWith('Material')) {
      made += 1;
      if (excused.has(node.start) || (made_ === 'MeshToonMaterial' && file === OWNER)) return;
      fouls.push(`src/${file}:${lineOf(node.start) + 1}: ${made_}, not toonMaterial`);
    } else if (node.type === 'NewExpression' && DRAWN.has(made_) && node.arguments.length < (made_ === 'Sprite' ? 1 : 2)) {
      bare.set(file, (bare.get(file) ?? 0) + 1);
    }
  });
}

const asked = new Map<string, number>();
for (const [why, places] of Object.entries(ASKED)) for (const [file, count] of Object.entries(places)) asked.set(`${why} ${file}`, count);
for (const key of new Set([...found.keys(), ...asked.keys()])) {
  const [has, may] = [found.get(key) ?? 0, asked.get(key) ?? 0];
  if (has !== may) fouls.push(`src/${key.split(' ')[1]}: ${has} left out as '${key.split(' ')[0]}', where ${may} ${may === 1 ? 'is' : 'are'} on the list in this file`);
}
for (const file of new Set([...bare.keys(), ...Object.keys(GIVEN_LATER)])) {
  const [has, may] = [bare.get(file) ?? 0, GIVEN_LATER[file] ?? 0];
  if (has !== may) fouls.push(`src/${file}: ${has} drawn thing(s) made with no material, which three draws in plain white; ${may} expected`);
}
if (made < 50) fouls.push(`only ${made} materials found: this check is not reading the game`);

const left = [...found.values()].reduce((a, b) => a + b, 0);
process.stderr.write(`check:all-toon: ${files.length} files, ${made} three.js materials made by name, ${left} left without cartoon shading:\n`);
for (const why of Object.keys(NOT_TOON) as NotToon[]) {
  const here = [...found].filter(([key]) => key.startsWith(`${why} `));
  process.stderr.write(`  ${String(here.reduce((sum, [, n]) => sum + n, 0)).padStart(3)}  ${why}: ${NOT_TOON[why]}\n`);
}
if (fouls.length > 0) {
  console.error(`check:all-toon FAILED — ${fouls.length} thing(s) not cartoon-shaded (Jim, 26 Dec 2026: "no exceptions").`);
  console.error('Make it with toonMaterial (add `glow` if it lights itself). If light really does not fall on it, ask Jim, then wrap it in notToon and add it to this check.');
  for (const foul of fouls) console.error(`  ${foul}`);
  process.exit(1);
}
console.log('check:all-toon OK — everything light falls on is cartoon-shaded.');
