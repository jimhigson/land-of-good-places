import {
  BoxGeometry,
  BufferAttribute,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshToonMaterial,
  OctahedronGeometry,
  OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { toonMaterial } from '../../art/style/materials';
import { damp } from '../../core/mathUtils';
import { Batch } from './build';
import type { KeebKerbAsset } from './glbAsset';
import { createHero, type HeroModel } from './hero';
import type { LevelDefinition, LevelTheme } from './levels';
import { TUNING } from './gameKit';
import {
  PropKit,
  RAINBOW,
  createBerry,
  createEnemy,
  createFlag,
  createGoal,
  createStarBlock,
  enemyMaterials,
  type EnemyModel,
  type FlagModel,
} from './props';
import {
  HERO_HEIGHT,
  HERO_WIDTH,
  TILE_ONE_WAY,
  TILE_SOLID,
  TILE_STAR,
  parseLevel,
  tileAt,
  type Level,
  type Hero,
  type Sim,
  type SimEvent,
} from './sim';
import type { KeebKerbExpression } from './figure';
import { ABILITIES, ABILITY, type Ability } from './abilities';
import { TrinketKit } from './trinkets';
import { notToon } from '../../art/style/notToon';

/**
 * **What the game looks like** — a side-on diorama, read from the sim every
 * frame and never written back to it.
 *
 * Every level is built at `init`, shown one at a time. That is the cheap way
 * to keep CLAUDE.md's rule that play links no programs: all of it is in the
 * scene when the curtain's warm-up compiles the scene, and changing level is a
 * visibility flip rather than a build. Each level is a few merged meshes, so
 * its cost is a handful of draw calls whatever is in it.
 */

/** The camera tips down this much, so the tops of things show: a diorama, not a flat side view. */
const TILT = 9 * (Math.PI / 180);
const CAMERA_DISTANCE = 40;
/** Visible height never less than this, in metres. */
const MIN_VIEW_HEIGHT = 8.6;
/** …and the visible width never less than this. */
const MIN_VIEW_WIDTH = 8.2;
/** The share of the view kept above her feet. */
const HEADROOM = 0.6;
/**
 * A phone held upright: a narrower view, so she and the creatures read big
 * (at 8.2 m across she was about an eighth of the screen, with a third of it
 * dirt behind the thumb buttons), her feet low enough that the ground line
 * sits just above the buttons, and the camera further ahead of her, so a
 * creature coming is still seen in time.
 */
const PORTRAIT_ASPECT = 0.8;
const PORTRAIT_VIEW_WIDTH = 6.4;
const PORTRAIT_HEADROOM = 0.68;
const PORTRAIT_LOOK_AHEAD = 1.9;
/**
 * How far above the top of the level the view may reach, metres. Puffed up,
 * with her sprout, she is drawn well over a metre above her feet, and her
 * feet can be in the top row: at 0.6 her head was cut off by the screen edge.
 */
const CEILING_MARGIN = 1.8;
/** How far ahead of her the camera looks. */
const LOOK_AHEAD = 1.4;
/** Squash and stretch: spring stiffness and damping. Underdamped, so a landing bounces. */
const SQUASH_SPRING = 170;
const SQUASH_DAMPING = 9;
/** Seconds the gulp's colour flash lasts. */
const GULP_FLASH = 0.4;

/** How wide Keeb-Kerb is drawn, metres. A shade wider than the collision box reads better. */
const HERO_DRAWN_WIDTH = HERO_WIDTH * 1.08;

/** Ground runs deep below the level, so an upright phone sees soil and not the void. */
const SOIL_DEPTH = 14;
/** How far ground at a level's edge carries on past it. */
const EDGE_OVERHANG = 3;

const SPARKLE_CAPACITY = 160;
const SPARKLE_COLOURS = [0xffe066, 0xff8fc0, 0x87c9ff, 0x8fe39a, 0xffffff, 0xc9a9ff];

interface LevelView {
  readonly level: Level;
  readonly group: Group;
  readonly far: Group;
  readonly enemies: EnemyModel[];
  readonly berries: Group[];
  /** Keyed by `ty * width + tx`. */
  readonly blocks: Map<number, Group>;
  readonly flags: FlagModel[];
  readonly goalStar: Mesh;
  readonly theme: LevelTheme;
}

interface Sparkle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  life: number;
  ttl: number;
  size: number;
}

export class KeebView {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, 120);

  private readonly kit = new PropKit();
  /** The creatures' copy-ability trinkets. */
  private readonly trinketKit = new TrinketKit();
  private readonly levelMaterial = toonMaterial(0xffffff);
  private readonly farMaterial = toonMaterial(0xffffff);
  private readonly skyMaterial = notToon('sky', new MeshBasicMaterial({ vertexColors: true, depthWrite: false }));
  private readonly sky: Mesh;
  private readonly skyColours: BufferAttribute;
  private readonly hemisphere = new HemisphereLight(0xffffff, 0xb8d8a8, 1.5);
  private readonly sun = new DirectionalLight(0xffffff, 1.6);

  private readonly levels: LevelView[] = [];
  private current: LevelView | null = null;

  readonly hero: HeroModel;
  private readonly bubble: Mesh;
  private readonly streaks: Mesh[] = [];
  private readonly stars: Mesh[] = [];
  private readonly puffs: Mesh[] = [];
  /** Blown bubbles (Bubble), one per shot slot. */
  private readonly bubbles: Mesh[] = [];
  /** Spark's zap: spikes round her while it lasts. */
  private readonly zap = new Group();
  /** Boing's stomp: a ring rolling out along the ground. */
  private readonly shockRing: Mesh;
  private shockAge = 99;
  /** A dropped ability: its star, one per ability, the one dropped shown. */
  private readonly droppedStars = new Map<Ability, Mesh>();
  private spinAngle = 0;
  private shake = 0;
  /** A gulp: a flash of the swallowed ability's colour, swelling out from her. */
  private readonly gulpFlash: Mesh;
  private readonly gulpMaterial: MeshToonMaterial;
  private gulpAge = 99;

  private readonly sparkleMesh: InstancedMesh;
  private readonly sparkles: Sparkle[] = [];
  private readonly matrix = new Matrix4();
  private readonly quaternion = new Quaternion();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly spin = new Vector3(0.3, 0.8, 0.5).normalize();

  private viewWidth = 14;
  private viewHeight = MIN_VIEW_HEIGHT;
  /** An upright phone: framed closer (see {@link PORTRAIT_VIEW_WIDTH}). */
  private portrait = false;
  private cameraX = 0;
  private cameraY = 0;
  private puff = 0;
  private inhale = 0;
  private full = 0;
  private squash = 0;
  private squashSpeed = 0;
  /** Seconds left of a happy face, after a berry, a pop or a flag. */
  private happyFor = 0;
  /** The power she had on at the last update: her personality colours a reaction. */
  private wearing: Ability | null = null;
  private walk = 0;
  private time = 0;
  private sparkleSeed = 1;

  /** `asset`: the Artist's Keeb-Kerb (`glbAsset.ts`); null draws the primitive figure. */
  constructor(definitions: readonly LevelDefinition[], asset: KeebKerbAsset | null = null) {
    this.hero = createHero(asset);
    this.levelMaterial.vertexColors = true;
    this.farMaterial.vertexColors = true;

    this.scene.add(this.hemisphere);
    this.sun.position.set(4, 9, 10);
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    // The sky: a gradient card hung on the camera, behind everything.
    const skyGeometry = new PlaneGeometry(1, 1);
    this.skyColours = new BufferAttribute(new Float32Array(4 * 3), 3);
    skyGeometry.setAttribute('color', this.skyColours);
    this.sky = new Mesh(skyGeometry, this.skyMaterial);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.sky.position.z = -110;
    this.camera.add(this.sky);
    this.scene.add(this.camera);

    for (const definition of definitions) this.levels.push(this.buildLevel(definition));

    this.hero.setSize(HERO_DRAWN_WIDTH);
    this.scene.add(this.hero.root);

    // The bubble that carries her home after a fall.
    const bubbleMaterial = toonMaterial(0xcfeeff, { transparent: true, opacity: 0.45 });
    this.kit.own(bubbleMaterial);
    this.bubble = new Mesh(this.kit.sphere, bubbleMaterial);
    this.bubble.scale.setScalar(1.6);
    this.bubble.visible = false;
    this.scene.add(this.bubble);

    // Wind streaks for the inhale.
    const streakGeometry = this.kit.geometry(new BoxGeometry(0.5, 0.06, 0.06));
    const streakMaterial = toonMaterial(0xffffff, { glow: 0.5 });
    this.kit.own(streakMaterial);
    for (let i = 0; i < 7; i++) {
      const streak = new Mesh(streakGeometry, streakMaterial);
      streak.visible = false;
      this.scene.add(streak);
      this.streaks.push(streak);
    }

    // Spat stars and puffs of air: pooled, one per shot slot.
    for (let i = 0; i < 4; i++) {
      const star = new Mesh(this.kit.starGeometry, this.kit.star);
      star.scale.setScalar(0.9);
      star.visible = false;
      this.scene.add(star);
      this.stars.push(star);
      const puff = new Mesh(this.kit.sphere, this.kit.pole);
      puff.scale.setScalar(0.5);
      puff.visible = false;
      this.scene.add(puff);
      this.puffs.push(puff);
    }

    // Copy abilities: everything built now, shown and hidden in play.
    const bubbleGlass = toonMaterial(ABILITY.bubble.colour, { transparent: true, opacity: 0.5 });
    this.kit.own(bubbleGlass);
    for (let i = 0; i < 4; i++) {
      const bubble = new Mesh(this.kit.sphere, bubbleGlass);
      bubble.scale.setScalar(0.7);
      bubble.visible = false;
      const glint = new Mesh(this.kit.smallSphere, this.kit.pole);
      glint.scale.set(0.16, 0.1, 0.05);
      glint.position.set(-0.17, 0.2, 0.4);
      glint.rotation.z = 0.6;
      bubble.add(glint);
      this.scene.add(bubble);
      this.bubbles.push(bubble);
    }
    const zapMaterial = this.kit.toon(ABILITY.spark.colour, ABILITY.spark.accent);
    const zapGeometry = this.kit.geometry(new OctahedronGeometry(0.22, 0));
    for (let i = 0; i < 10; i++) {
      const spike = new Mesh(zapGeometry, zapMaterial);
      const angle = (i / 10) * Math.PI * 2;
      spike.position.set(Math.cos(angle), Math.sin(angle), 0.3);
      spike.scale.set(0.6, 1.6, 0.6);
      spike.rotation.z = angle - Math.PI / 2;
      this.zap.add(spike);
    }
    this.zap.visible = false;
    this.scene.add(this.zap);
    this.shockRing = new Mesh(this.kit.geometry(new TorusGeometry(1, 0.12, 6, 32)), this.kit.toon(ABILITY.boing.accent));
    // flat-ok: Keeb-Kerb's own flat side-on scene, whose ground is its y = 0 plane, not the planet
    this.shockRing.rotation.x = Math.PI / 2;
    this.shockRing.visible = false;
    this.scene.add(this.shockRing);
    this.gulpMaterial = toonMaterial(0xffffff, { transparent: true, opacity: 0.6 });
    this.kit.own(this.gulpMaterial);
    this.gulpFlash = new Mesh(this.kit.sphere, this.gulpMaterial);
    this.gulpFlash.visible = false;
    this.scene.add(this.gulpFlash);
    for (const ability of ABILITIES) {
      const star = new Mesh(this.kit.starGeometry, this.kit.toon(ABILITY[ability].colour, ABILITY[ability].accent));
      star.visible = false;
      this.scene.add(star);
      this.droppedStars.set(ability, star);
    }

    // Sparkles: one instanced mesh with every instance's colour set now, so a
    // first burst mid-level does not switch on per-instance colour (a new
    // program) on the frame it happens.
    const sparkleGeometry = this.kit.geometry(new OctahedronGeometry(0.14, 0));
    const sparkleMaterial = notToon('spark', new MeshBasicMaterial({ color: 0xffffff }));
    this.kit.own(sparkleMaterial);
    this.sparkleMesh = new InstancedMesh(sparkleGeometry, sparkleMaterial, SPARKLE_CAPACITY);
    const colour = new Color();
    for (let i = 0; i < SPARKLE_CAPACITY; i++) {
      colour.setHex(SPARKLE_COLOURS[i % SPARKLE_COLOURS.length]!);
      this.sparkleMesh.setColorAt(i, colour);
      this.matrix.makeScale(0, 0, 0);
      this.sparkleMesh.setMatrixAt(i, this.matrix);
    }
    this.sparkleMesh.count = SPARKLE_CAPACITY;
    this.sparkleMesh.frustumCulled = false;
    this.scene.add(this.sparkleMesh);

    this.show(0);
  }

  // ---------------------------------------------------------------- building

  private buildLevel(definition: LevelDefinition): LevelView {
    const level = parseLevel(definition);
    const theme = definition.theme;
    const group = new Group();
    group.name = `keebKerb:level:${definition.id}`;
    group.visible = false;
    this.scene.add(group);

    const batch = new Batch();
    const { width, height } = level;

    // Ground: runs of solid tiles per row, a fill box each, with a grass cap
    // where the sky is above, and scallops along its front edge.
    for (let ty = 0; ty < height; ty++) {
      let tx = 0;
      while (tx < width) {
        if (tileAt(level, tx, ty) !== TILE_SOLID) {
          tx++;
          continue;
        }
        const from = tx;
        while (tx < width && tileAt(level, tx, ty) === TILE_SOLID) tx++;
        // Ground that meets the level's edge carries on past it, so the camera's
        // last half-metre of overshoot shows soil rather than an empty sky.
        const left = from === 0 ? -EDGE_OVERHANG : from;
        const right = tx === width ? width + EDGE_OVERHANG : tx;
        const to = tx;
        const bottom = ty === 0 ? -SOIL_DEPTH : ty;
        batch.add(new BoxGeometry(1, 1, 1), theme.groundFill, (left + right) / 2, (bottom + ty + 1) / 2, -0.4, right - left, ty + 1 - bottom, 2.2);
        // Little pebbles in the soil.
        for (let x = from + 0.7; x < to - 0.3; x += 2.3) {
          batch.add(new SphereGeometry(0.5, 8, 6), shade(theme.groundFill, 0.85), x, ty + 0.4 - ((x * 7) % 3) * 0.1, 0.7, 0.26, 0.18, 0.1);
        }
      }
      // Caps: solid tiles with no solid tile above.
      tx = 0;
      while (tx < width) {
        const capped = (x: number): boolean => tileAt(level, x, ty) === TILE_SOLID && tileAt(level, x, ty + 1) !== TILE_SOLID;
        if (!capped(tx)) {
          tx++;
          continue;
        }
        const from = tx;
        while (tx < width && capped(tx)) tx++;
        const to = tx;
        const left = from === 0 ? -EDGE_OVERHANG : from;
        const right = to === width ? width + EDGE_OVERHANG : to;
        batch.add(new BoxGeometry(1, 1, 1), theme.groundTop, (left + right) / 2, ty + 0.9, -0.4, right - left + 0.08, 0.28, 2.3);
        for (let x = from + 0.25; x < to; x += 0.5) {
          batch.add(new SphereGeometry(0.5, 8, 6), theme.groundTop, x, ty + 0.76, 0.72, 0.5, 0.3, 0.2);
        }
      }
    }

    // Platforms: runs of one-way tiles, a plank with round ends (or a cloud).
    for (let ty = 0; ty < height; ty++) {
      let tx = 0;
      while (tx < width) {
        if (tileAt(level, tx, ty) !== TILE_ONE_WAY) {
          tx++;
          continue;
        }
        const from = tx;
        while (tx < width && tileAt(level, tx, ty) === TILE_ONE_WAY) tx++;
        const to = tx;
        const top = ty + 1;
        batch.add(new BoxGeometry(1, 1, 1), theme.platform, (from + to) / 2, top - 0.16, -0.2, to - from, 0.32, 1.6);
        if (theme.puffyPlatforms) {
          // Cloud platforms: round puffs along the top, so they read as clouds, not planks.
          for (let x = from + 0.3; x < to; x += 0.6) {
            batch.add(new SphereGeometry(0.5, 10, 8), theme.platform, x, top - 0.18, -0.2, 0.8, 0.55, 1.5);
          }
        }
        for (let x = from + 0.5; x < to; x += 1) {
          batch.add(new SphereGeometry(0.5, 10, 8), theme.platform, x, top - 0.2, 0.15, 0.9, 0.5, 1.4);
          batch.add(new SphereGeometry(0.5, 8, 6), shade(theme.platform, 0.86), x + 0.25, top - 0.36, 0.5, 0.5, 0.3, 0.4);
        }
      }
    }

    // The near sky: something to float past up high, so the top of a level
    // is never just an empty gradient. Puffy clouds by day, twinkly stars by
    // night, well behind the lane so they never look like somewhere to stand.
    for (let x = 4; x < width; x += 9) {
      const y = 6.5 + ((x * 5.3) % 4.5);
      if (theme.night) {
        batch.add(new OctahedronGeometry(0.22, 0), 0xfff3a6, x, y, -4, 1, 1.3, 1);
        batch.add(new OctahedronGeometry(0.14, 0), 0xffffff, x + 3.7, y + 1.8, -4.5, 1, 1.3, 1);
      } else {
        batch.add(new SphereGeometry(0.5, 12, 8), 0xffffff, x, y, -4, 2.6, 1.2, 1);
        batch.add(new SphereGeometry(0.5, 12, 8), 0xffffff, x + 0.9, y + 0.35, -4.2, 1.8, 1.4, 1);
        batch.add(new SphereGeometry(0.5, 12, 8), 0xffffff, x - 0.8, y + 0.2, -4.2, 1.4, 1.1, 1);
      }
    }

    // Scenery, behind the lane she walks in.
    for (const item of level.decor) {
      if (item.kind === 'tree') {
        batch.add(new CylinderGeometry(0.16, 0.22, 2.2, 8), theme.trunk, item.x, item.y + 1.1, -1.1);
        batch.add(new SphereGeometry(0.5, 12, 10), theme.leaf, item.x, item.y + 2.5, -1.1, 1.9, 1.6, 1.4);
        batch.add(new SphereGeometry(0.5, 12, 10), shade(theme.leaf, 1.1), item.x - 0.5, item.y + 2.2, -0.9, 1.1, 1.0, 1.0);
        batch.add(new SphereGeometry(0.5, 12, 10), shade(theme.leaf, 0.92), item.x + 0.55, item.y + 2.15, -1.0, 1.1, 1.0, 1.0);
      } else if (item.kind === 'bush') {
        batch.add(new SphereGeometry(0.5, 12, 10), theme.leaf, item.x, item.y + 0.4, -1.0, 1.3, 0.95, 1.0);
        batch.add(new SphereGeometry(0.5, 12, 10), shade(theme.leaf, 1.1), item.x - 0.5, item.y + 0.3, -0.85, 0.8, 0.7, 0.8);
        batch.add(new SphereGeometry(0.5, 12, 10), shade(theme.leaf, 0.92), item.x + 0.5, item.y + 0.3, -0.85, 0.8, 0.7, 0.8);
      } else {
        batch.add(new CylinderGeometry(0.03, 0.03, 0.5, 6), theme.leaf, item.x, item.y + 0.25, -0.9);
        for (let petal = 0; petal < 5; petal++) {
          const angle = (petal / 5) * Math.PI * 2;
          batch.add(new SphereGeometry(0.5, 8, 6), theme.flower, item.x + Math.cos(angle) * 0.12, item.y + 0.55 + Math.sin(angle) * 0.12, -0.85, 0.16, 0.16, 0.08);
        }
        batch.add(new SphereGeometry(0.5, 8, 6), theme.flowerCentre, item.x, item.y + 0.55, -0.8, 0.12, 0.12, 0.1);
      }
    }

    const geometry = batch.build();
    if (geometry) {
      this.kit.geometry(geometry);
      group.add(new Mesh(geometry, this.levelMaterial));
    }

    // Far away: rolling hills in two rows, moved at a fraction of the camera's
    // speed so they drift by slower than the ground.
    const far = new Group();
    const farBatch = new Batch();
    // Low enough that they peek over the ground's horizon rather than fill the
    // sky: the camera's tilt already lifts anything far back by depth × sin(tilt).
    for (let x = -10; x < width + 30; x += 7) {
      const size = 6 + ((x * 13) % 5);
      farBatch.add(new SphereGeometry(0.5, 16, 10), theme.hillsFar, x, -2.2, -24, size * 1.7, size, 4);
    }
    for (let x = -6; x < width + 24; x += 5) {
      const size = 4 + ((x * 7) % 3);
      farBatch.add(new SphereGeometry(0.5, 16, 10), theme.hills, x, -1.2, -14, size * 1.5, size * 0.85, 3);
    }
    // The far sky. Heights are written low: the tilt lifts anything 40 m back
    // by about six metres, so these land where she can see them while floating.
    if (theme.night) {
      for (let i = 0; i < 90; i++) {
        const x = ((i * 37.3) % (width + 40)) - 10;
        const y = -1 + ((i * 17.9) % 15);
        const size = 1 + ((i * 7) % 3) * 0.5;
        farBatch.add(new OctahedronGeometry(0.16, 0), 0xfff6c8, x, y, -40, size, size, size);
      }
      farBatch.add(new SphereGeometry(0.5, 20, 14), 0xfff3c4, width * 0.45, 8, -45, 3.2, 3.2, 1);
    } else {
      for (let i = 0; i < 12; i++) {
        const x = ((i * 23.7) % (width + 30)) - 5;
        const y = 2 + ((i * 3.3) % 6);
        farBatch.add(new SphereGeometry(0.5, 12, 8), 0xffffff, x, y, -40, 3.2, 1.2, 1);
        farBatch.add(new SphereGeometry(0.5, 12, 8), 0xffffff, x + 1.1, y + 0.4, -40, 2.2, 1.4, 1);
      }
    }
    const farGeometry = farBatch.build();
    if (farGeometry) {
      this.kit.geometry(farGeometry);
      far.add(new Mesh(farGeometry, this.farMaterial));
    }
    group.add(far);

    // The things that move or change.
    const materials = enemyMaterials(this.kit, theme);
    const enemies = level.enemies.map((enemy) => {
      const model = createEnemy(this.kit, theme, enemy.kind === 'flyer', materials, enemy.ability, this.trinketKit);
      group.add(model.root);
      return model;
    });
    const fruit = theme.night ? this.kit.toon(0xfff3a6, 0xffe066) : this.kit.toon(0xff6fae);
    const leaf = this.kit.toon(0x6cc35a);
    const berries = level.berries.map((berry) => {
      const model = createBerry(this.kit, fruit, leaf);
      model.position.set(berry.x, berry.y, 0);
      group.add(model);
      return model;
    });
    const blocks = new Map<number, Group>();
    for (const { tx, ty } of level.starBlocks) {
      const block = createStarBlock(this.kit);
      block.position.set(tx + 0.5, ty + 0.5, 0);
      group.add(block);
      blocks.set(ty * width + tx, block);
    }
    const flags = level.checkpoints.slice(1).map((checkpoint) => {
      const flag = createFlag(this.kit);
      flag.root.position.set(checkpoint.x, checkpoint.y, -0.5);
      group.add(flag.root);
      return flag;
    });
    const rainbow = RAINBOW.map((colour) => this.kit.toon(colour));
    const goal = createGoal(this.kit, rainbow);
    goal.root.position.set(level.goal.x, level.goal.y, -0.6);
    group.add(goal.root);

    return { level, group, far, enemies, berries, blocks, flags, goalStar: goal.star, theme };
  }

  // ---------------------------------------------------------------- driving

  /** Shows level `index` and puts its changeable things back as new. */
  show(index: number): void {
    for (const [i, view] of this.levels.entries()) view.group.visible = i === index;
    const view = this.levels[index];
    if (!view) return;
    this.current = view;
    this.happyFor = 0;
    this.squash = 0;
    this.squashSpeed = 0;
    this.shockAge = 99;
    this.shake = 0;
    this.gulpAge = 99;
    for (const berry of view.berries) berry.visible = true;
    for (const block of view.blocks.values()) block.visible = true;
    for (const flag of view.flags) {
      flag.flag.material = this.kit.flagWaiting;
      flag.flag.position.y = 0.6;
    }
    const theme = view.theme;
    const top = new Color(theme.skyTop);
    const bottom = new Color(theme.skyBottom);
    // PlaneGeometry's vertices: top-left, top-right, bottom-left, bottom-right.
    this.skyColours.setXYZ(0, top.r, top.g, top.b);
    this.skyColours.setXYZ(1, top.r, top.g, top.b);
    this.skyColours.setXYZ(2, bottom.r, bottom.g, bottom.b);
    this.skyColours.setXYZ(3, bottom.r, bottom.g, bottom.b);
    this.skyColours.needsUpdate = true;
    // A neutral bounce light: a green one (the meadow's grass) turned every
    // white cloud in Cuddle Clouds faintly green.
    this.hemisphere.groundColor.setHex(theme.night ? 0x6a5aa8 : 0xe4dccf);
    this.hemisphere.intensity = theme.night ? 1.25 : 1.5;
    this.sparkles.length = 0;
  }

  /** Snaps the camera onto her: on a level start and after a bubble home. */
  snapCamera(sim: Sim): void {
    const target = this.cameraTarget(sim);
    this.cameraX = target.x;
    this.cameraY = target.y;
  }

  private cameraTarget(sim: Sim): { x: number; y: number } {
    const hero = sim.hero;
    const level = sim.level;
    const halfWidth = this.viewWidth / 2;
    let x = hero.x + hero.facing * (this.portrait ? PORTRAIT_LOOK_AHEAD : LOOK_AHEAD);
    x = Math.max(halfWidth - 0.5, Math.min(level.width - halfWidth + 0.5, x));
    if (level.width < this.viewWidth) x = level.width / 2;
    // Her feet sit 60% of the way down the screen (68% on an upright phone, so
    // the ground meets the thumb buttons), but the view never rises past the
    // top of the level. Floating along the ceiling then shows the level
    // beneath her rather than empty sky above it.
    const headroom = this.portrait ? PORTRAIT_HEADROOM : HEADROOM;
    const y = Math.max(hero.y, 1) + this.viewHeight * headroom - this.viewHeight / 2;
    const highest = level.height + CEILING_MARGIN - this.viewHeight / 2;
    return { x, y: Math.min(y, highest) };
  }

  /** Reads the sim into the scene. `dt` is the frame's, for easing. */
  update(sim: Sim, dt: number): void {
    const view = this.current;
    if (!view) return;
    this.time += dt;
    const hero = sim.hero;

    // ---- camera
    const target = this.cameraTarget(sim);
    this.cameraX = damp(this.cameraX, target.x, TUNING.cameraLagX, dt);
    this.cameraY = damp(this.cameraY, target.y, hero.onGround ? TUNING.cameraLagGround : TUNING.cameraLagAir, dt);
    const lift = Math.sin(TILT) * CAMERA_DISTANCE;
    // A stomp shakes the world a little.
    this.shake = Math.max(0, this.shake - dt);
    const shakeY = this.shake > 0 ? Math.sin(this.time * 70) * this.shake * 0.5 : 0;
    this.camera.position.set(this.cameraX, this.cameraY + lift + shakeY, Math.cos(TILT) * CAMERA_DISTANCE);
    this.camera.lookAt(this.cameraX, this.cameraY + shakeY, 0);
    this.sky.scale.set(this.viewWidth * 1.2, this.viewHeight * 1.2, 1);
    view.far.position.x = this.cameraX * 0.55;
    view.far.position.y = this.cameraY * 0.3;

    // ---- Keeb-Kerb
    this.puff = damp(this.puff, hero.puffed ? 1 : 0, 0.05, dt);
    this.inhale = damp(this.inhale, hero.inhaling ? 1 : 0, 0.04, dt);
    this.full = damp(this.full, hero.full ? 1 : 0, 0.06, dt);
    // Squash and stretch on a spring, so a landing bounces back past round.
    this.squashSpeed += (-SQUASH_SPRING * this.squash - SQUASH_DAMPING * this.squashSpeed) * Math.min(dt, 1 / 20);
    this.squash = Math.max(-1, Math.min(1, this.squash + this.squashSpeed * Math.min(dt, 1 / 20)));
    this.walk += (Math.abs(hero.vx) / TUNING.walkSpeed) * dt * 3;
    this.happyFor = Math.max(0, this.happyFor - dt);
    const inBubble = hero.bubble > 0;
    // A Leaf spin turns her right round; otherwise she settles back to facing out.
    const spinning = hero.ability === 'leaf' && hero.abilityTime > 0;
    if (spinning) this.spinAngle += dt * 26;
    else this.spinAngle = damp(this.spinAngle % (Math.PI * 2), 0, 0.05, dt);
    const busy = hero.stomping || (hero.abilityTime > 0 && hero.ability !== null) ? 1 : 0;
    this.wearing = hero.ability;
    this.hero.root.position.set(hero.x, hero.y, 0);
    if (inBubble) {
      // Float up out of the pit and drift home: purely a picture, the sim
      // puts her back when the bubble time is up.
      const t = 1 - hero.bubble / TUNING.bubbleTime;
      this.hero.root.position.y = hero.y + t * 4;
    }
    this.hero.pose({
      facing: hero.facing,
      time: this.time,
      walk: this.walk,
      walking: Math.min(1, Math.abs(hero.vx) / TUNING.walkSpeed),
      vy: hero.vy,
      onGround: hero.onGround,
      puff: this.puff,
      inhale: this.inhale,
      full: this.full,
      hidden: hero.bumped > 0 && hero.bumped < TUNING.bumpTime * 0.6 && Math.floor(hero.bumped * 14) % 2 === 1,
      squash: this.squash,
      expression: this.expressionOf(hero),
      grin: this.happyFor > 0 ? 1 : 0,
      dt,
      ability: hero.ability,
      busy,
      spin: this.spinAngle,
    });

    // ---- copy abilities
    const zapping = hero.ability === 'spark' && hero.abilityTime > 0;
    this.zap.visible = zapping;
    if (zapping) {
      const t = 1 - hero.abilityTime / TUNING.sparkTime;
      this.zap.position.set(hero.x, hero.y + HERO_HEIGHT * 0.5, 0);
      this.zap.scale.setScalar(TUNING.sparkRadius * (0.45 + t * 0.55));
      this.zap.rotation.z = this.time * 6;
    }
    this.gulpAge += dt;
    this.gulpFlash.visible = this.gulpAge < GULP_FLASH;
    if (this.gulpFlash.visible) {
      const t = this.gulpAge / GULP_FLASH;
      this.gulpFlash.position.set(hero.x, hero.y + HERO_HEIGHT * 0.5, 0.2);
      this.gulpFlash.scale.setScalar(HERO_DRAWN_WIDTH * (1.1 + t * 1.3));
      this.gulpMaterial.opacity = 0.65 * (1 - t);
    }
    this.shockAge += dt;
    this.shockRing.visible = this.shockAge < 0.4;
    if (this.shockRing.visible) {
      const t = this.shockAge / 0.4;
      this.shockRing.scale.setScalar(0.3 + t * TUNING.shockRadius);
      this.shockRing.scale.z = 1 - t;
    }
    const dropped = sim.dropped;
    for (const [ability, star] of this.droppedStars) {
      const shown = dropped.active && dropped.ability === ability;
      // In its last two seconds it blinks, so she knows to hurry.
      star.visible = shown && (dropped.life > 2 || Math.floor(dropped.life * 8) % 2 === 0);
      if (!shown) continue;
      star.position.set(dropped.x, dropped.y + 0.35, 0.3);
      star.rotation.y = this.time * 4;
      star.scale.setScalar(dropped.pulled ? 0.55 : 0.8 + Math.sin(this.time * 8) * 0.06);
    }
    this.bubble.visible = inBubble;
    if (inBubble) this.bubble.position.set(this.hero.root.position.x, this.hero.root.position.y + HERO_HEIGHT * 0.55, 0.1);

    // ---- inhale streaks, rushing towards the mouth
    for (const [i, streak] of this.streaks.entries()) {
      streak.visible = hero.inhaling;
      if (!hero.inhaling) continue;
      const phase = (this.time * 2.4 + i / this.streaks.length) % 1;
      const distance = 3.2 * (1 - phase);
      streak.position.set(hero.x + hero.facing * (0.6 + distance), hero.y + 0.45 + Math.sin(i * 2.3) * 0.6 * (1 - phase * 0.7), 0.3);
      streak.scale.x = 0.4 + phase;
    }

    // ---- enemies
    for (const [i, enemy] of sim.level.enemies.entries()) {
      const model = view.enemies[i];
      if (!model) continue;
      model.root.visible = enemy.state !== 'gone';
      if (!model.root.visible) continue;
      model.root.position.set(enemy.x, enemy.y, 0);
      const pulled = enemy.state === 'pulled';
      const facing = enemy.kind === 'walker' ? Math.sign(enemy.vx) || 1 : 1;
      model.body.rotation.y = facing * 0.5;
      model.body.rotation.z = pulled ? Math.sin(this.time * 30) * 0.3 : enemy.dizzy > 0 ? Math.sin(this.time * 20) * 0.25 : 0;
      const bob = Math.abs(Math.sin(enemy.age * 6)) * 0.08;
      model.body.position.y = enemy.kind === 'walker' ? bob : 0;
      // flat-ok: Keeb-Kerb's sim is its own flat side-on plane (x across, y up, metres), not the planet
      const shrink = pulled ? Math.max(0.35, Math.min(1, Math.hypot(enemy.x - hero.x, enemy.y - hero.y) / 2.4)) : 1;
      model.root.scale.setScalar(shrink);
      for (const [w, wing] of model.wings.entries()) wing.rotation.z = (w === 0 ? 1 : -1) * Math.sin(this.time * 14) * 0.6;
      model.trinket?.animate(enemy.age, 0);
      if (enemy.ability === 'boing') {
        // A Boinker stretches up as it hops and squashes as it lands.
        const stretch = Math.max(-0.2, Math.min(0.25, enemy.vy * 0.03));
        model.body.scale.set(1 - stretch * 0.5, 1 + stretch, 1 - stretch * 0.5);
      }
    }

    // ---- berries, blocks, flags, goal
    for (const [i, berry] of sim.level.berries.entries()) {
      const model = view.berries[i];
      if (!model) continue;
      model.visible = !berry.taken;
      model.position.y = berry.y + Math.sin(this.time * 3 + i) * 0.08;
      model.rotation.y = this.time * 1.5 + i;
    }
    for (const [key, block] of view.blocks) block.visible = sim.level.tiles[key] === TILE_STAR;
    for (const [i, flag] of view.flags.entries()) {
      const checkpoint = sim.level.checkpoints[i + 1];
      if (!checkpoint) continue;
      if (checkpoint.reached) {
        flag.flag.material = this.kit.flagReached;
        flag.flag.position.y = damp(flag.flag.position.y, 2.05, 0.12, dt);
        flag.flag.rotation.y = Math.sin(this.time * 5) * 0.25;
      }
    }
    view.goalStar.rotation.y = this.time * 2;

    // ---- shots
    for (const [i, shot] of sim.shots.entries()) {
      const star = this.stars[i];
      const puff = this.puffs[i];
      if (!star || !puff) continue;
      star.visible = shot.active && shot.kind === 'star';
      puff.visible = shot.active && shot.kind === 'puff';
      const bubble = this.bubbles[i];
      if (bubble) {
        bubble.visible = shot.active && shot.kind === 'bubble';
        if (bubble.visible) {
          const wobble = Math.sin(this.time * 12 + i) * 0.06;
          bubble.position.set(shot.x, shot.y, 0.25);
          bubble.scale.set(0.7 + wobble, 0.7 - wobble, 0.7);
        }
      }
      if (star.visible) {
        star.position.set(shot.x, shot.y, 0.2);
        star.rotation.z = -this.time * 14 * Math.sign(shot.vx);
      }
      if (puff.visible) {
        puff.position.set(shot.x, shot.y, 0.2);
        puff.scale.setScalar(0.35 + (0.28 - shot.life) * 1.6);
      }
    }

    this.updateSparkles(dt);
  }

  /** Answers what happened this frame with a squash or a burst of sparkles. */
  react(events: readonly SimEvent[]): void {
    for (const event of events) {
      switch (event.kind) {
        case 'land':
          this.squash = 0.6;
          this.squashSpeed = 0;
          break;
        case 'jump':
          // Anticipation: a quick crouch that springs straight into a stretch.
          this.squash = 0.3;
          this.squashSpeed = -16;
          break;
        case 'pop':
          this.burst(event.x, event.y, 14, 1);
          this.happyFor = 0.7;
          break;
        case 'block':
          this.burst(event.x, event.y, 10, 0.8);
          break;
        case 'berry':
          // Boing squeals with joy (`personas.ts` leaps): a shower, not a sprinkle.
          if (this.wearing === 'boing') this.burst(event.x, event.y, 22, 1.1);
          else this.burst(event.x, event.y, 6, 0.5);
          this.happyFor = 0.6;
          break;
        case 'checkpoint':
          this.burst(event.x, event.y + 2, 18, 1);
          this.happyFor = 1;
          break;
        case 'swallow':
          this.squash = 0.5;
          this.squashSpeed = 0;
          break;
        case 'bump':
          this.happyFor = 0;
          break;
        case 'gain':
          // Always straight after a gulp, which does the squeeze and the flash.
          this.happyFor = 1.2;
          break;
        case 'gulp':
          // Down it goes: a squeeze, a bounce, and a flash of its colour.
          this.squash = 0.65;
          this.squashSpeed = -9;
          this.happyFor = 1;
          this.gulpAge = 0;
          this.gulpMaterial.color.setHex(event.ability ? ABILITY[event.ability].colour : 0xffffff);
          this.burst(event.x, event.y, event.ability ? 18 : 6, event.ability ? 1 : 0.5);
          break;
        case 'drop':
          this.burst(event.x, event.y, 8, 0.6);
          break;
        case 'blow':
          this.squash = 0.25;
          break;
        case 'zap':
          this.burst(event.x, event.y, 12, 0.9);
          break;
        case 'spin':
          this.burst(event.x, event.y, 6, 0.5);
          break;
        case 'boing':
          this.squash = 0.45;
          this.squashSpeed = -20;
          break;
        case 'stomp':
          this.squash = -0.6;
          this.squashSpeed = 0;
          break;
        case 'shock':
          this.shockAge = 0;
          this.shockRing.position.set(event.x, event.y + 0.1, 0);
          this.shake = 0.25;
          this.squash = 0.8;
          this.squashSpeed = 0;
          this.burst(event.x, event.y + 0.3, 16, 1.2);
          break;
        case 'goal':
          this.burst(event.x, event.y + 2.5, 40, 1.6);
          this.happyFor = 99;
          break;
        default:
          break;
      }
    }
  }

  /** The face Keeb-Kerb pulls, from what she is doing. */
  private expressionOf(hero: Hero): KeebKerbExpression {
    if (hero.bumped > TUNING.bumpTime * 0.45) return 'ouch';
    if (hero.stomping || (hero.abilityTime > 0 && hero.ability !== null)) return 'determined';
    if (hero.inhaling) return 'surprised';
    if (hero.full || hero.puffed) return 'full';
    if (this.happyFor > 0) return 'happy';
    if (!hero.onGround || Math.abs(hero.vx) > TUNING.walkSpeed * 0.6) return 'determined';
    return 'calm';
  }

  /** The finale: a shower of sparkles over the goal. */
  celebrate(x: number, y: number): void {
    this.burst(x, y, 50, 1.8);
  }

  burst(x: number, y: number, count: number, power: number): void {
    for (let i = 0; i < count; i++) {
      if (this.sparkles.length >= SPARKLE_CAPACITY) break;
      const angle = this.random() * Math.PI * 2;
      const speed = (1.5 + this.random() * 4) * power;
      this.sparkles.push({
        x,
        y,
        z: 0.6 + this.random() * 0.4,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed + 2 * power,
        life: 0,
        ttl: 0.7 + this.random() * 0.6,
        size: 0.6 + this.random() * 0.8,
      });
    }
  }

  private random(): number {
    // A tiny LCG: sparkles need variety, not secrecy.
    this.sparkleSeed = (this.sparkleSeed * 1664525 + 1013904223) >>> 0;
    return this.sparkleSeed / 4294967296;
  }

  private updateSparkles(dt: number): void {
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const sparkle = this.sparkles[i]!;
      sparkle.life += dt;
      if (sparkle.life >= sparkle.ttl) {
        this.sparkles[i] = this.sparkles[this.sparkles.length - 1]!;
        this.sparkles.pop();
        continue;
      }
      sparkle.vy -= 7 * dt;
      sparkle.x += sparkle.vx * dt;
      sparkle.y += sparkle.vy * dt;
    }
    for (let i = 0; i < SPARKLE_CAPACITY; i++) {
      const sparkle = this.sparkles[i];
      if (!sparkle) {
        this.matrix.makeScale(0, 0, 0);
      } else {
        const fade = 1 - sparkle.life / sparkle.ttl;
        this.position.set(sparkle.x, sparkle.y, sparkle.z);
        this.quaternion.setFromAxisAngle(this.spin, sparkle.life * 9 + i);
        this.scale.setScalar(sparkle.size * fade);
        this.matrix.compose(this.position, this.quaternion, this.scale);
      }
      this.sparkleMesh.setMatrixAt(i, this.matrix);
    }
    this.sparkleMesh.instanceMatrix.needsUpdate = true;
  }

  resize(width: number, height: number): void {
    const aspect = width / Math.max(1, height);
    this.portrait = aspect < PORTRAIT_ASPECT;
    this.viewHeight = this.portrait ? PORTRAIT_VIEW_WIDTH / aspect : Math.max(MIN_VIEW_HEIGHT, MIN_VIEW_WIDTH / aspect);
    this.viewWidth = this.viewHeight * aspect;
    this.camera.left = -this.viewWidth / 2;
    this.camera.right = this.viewWidth / 2;
    this.camera.top = this.viewHeight / 2;
    this.camera.bottom = -this.viewHeight / 2;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.hero.dispose();
    this.kit.dispose();
    this.trinketKit.dispose();
    this.levelMaterial.dispose();
    this.farMaterial.dispose();
    this.skyMaterial.dispose();
    this.sky.geometry.dispose();
    this.sparkleMesh.dispose();
  }
}

function shade(colour: number, amount: number): number {
  const c = new Color(colour);
  c.multiplyScalar(amount);
  return c.getHex();
}

export type { Material };
