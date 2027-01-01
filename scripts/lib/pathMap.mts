/** Draws the park from above, from its own solids and paths, as an SVG (`scripts/refine-paths.mts`). */
import type { World } from '../../src/world/World.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';
import { PARK_LAYOUT } from '../../src/world/parkLayout.ts';
import { PLAZA, type PathEdge } from '../../src/world/paths.ts';
import { PATH_GRAPH } from '../../src/world/pathGraph.ts';
import { PATH_KERB_OVERHANG } from '../../src/core/constants.ts';
import { lineOf, type Census, type Place, type Spot } from './pathRefine.mts';

export interface ParkMap {
  readonly outline: readonly Spot[];
  readonly solids: readonly { readonly x: number; readonly z: number; readonly long: number; readonly kind: 'rail' | 'bridge' | 'built' | 'wall' }[];
  readonly trees: readonly Spot[];
}
export interface MapPaths {
  readonly census: Census;
  readonly lifted: readonly (readonly Spot[])[];
  readonly added: readonly PathEdge[];
  readonly felled: readonly Spot[];
  readonly planted: readonly Spot[];
}

const CELL = 0.5;
const kindOf = (what: string): ParkMap['solids'][number]['kind'] | null => {
  if (/^railway bridge/.test(what)) return 'bridge';
  if (/^railway/.test(what)) return 'rail';
  if (/^(tree|bush|lamp|fairy|park edge|boundary|picnic food|train )/.test(what)) return null;
  if (/garden wall|wall post/.test(what)) return 'wall';
  return 'built';
};

export function parkMap(world: World, trees: readonly Spot[]): ParkMap {
  const reach = Math.ceil(GARDEN_PLAY_BOUNDARY.maxRadius);
  const solids: { x: number; z: number; long: number; kind: ParkMap['solids'][number]['kind'] }[] = [];
  const order = ['bridge', 'rail', 'built', 'wall'] as const;
  for (let z = -reach; z <= reach; z += CELL) {
    for (let x = -reach; x <= reach; x += CELL) {
      if (GARDEN_PLAY_BOUNDARY.distanceToEdge(x, z) < 0) continue;
      const kinds = new Set<string>();
      for (const c of world.physics.groundBlockers(x, z, CELL / 2, 1.3) ?? []) {
        if (c.isSensor()) continue;
        const kind = kindOf(world.physics.infoOf(c)?.what ?? '');
        if (kind) kinds.add(kind);
      }
      const kind = order.find((k) => kinds.has(k));
      if (!kind) continue;
      const last = solids[solids.length - 1];
      if (last && last.kind === kind && last.z === z && Math.abs(last.x + last.long - x) < 0.01) last.long += CELL;
      else solids.push({ x, z, long: CELL, kind });
    }
  }
  const outline = Array.from({ length: 360 }, (_, i): Spot => {
    const a = (i * Math.PI) / 180;
    let [lo, hi] = [0, GARDEN_PLAY_BOUNDARY.maxRadius + 5];
    for (let k = 0; k < 24; k += 1) {
      const mid = (lo + hi) / 2;
      if (GARDEN_PLAY_BOUNDARY.distanceToEdge(Math.cos(a) * mid, Math.sin(a) * mid) > 0) lo = mid;
      else hi = mid;
    }
    return [Math.cos(a) * lo, Math.sin(a) * lo];
  });
  return { outline, solids, trees };
}

const SCALE = 7;
const SOLID = { rail: '#6b5a4e', bridge: '#b9a58c', built: '#8d93a8', wall: '#a7846a' } as const;
/** Few walks to many, in one blue. */
const HEAT = ['#b7d3f6', '#86b6ef', '#5598e7', '#2a78d6', '#1c5cab', '#0d366b'] as const;
const STEPS = [1, 10, 25, 50, 90, 150] as const;
const heatOf = (walks: number): string => HEAT[Math.max(0, STEPS.filter((s) => walks >= s).length - 1)]!;
const UNUSED = '#e01b24';
const ON_GRASS = '#c800a1';
const NEW = '#ff9d00';

export const NAMES: Readonly<Record<string, string>> = {
  gate: 'Gate', fountain: 'Fountain', building: 'Castle', hotel: 'Hotel', reptileHouse: 'Reptile House', library: 'Library', arcade: 'Arcade', planetarium: 'Planetarium',
  penguinHouse: 'Penguin House', ballPit: 'Ball pit', ferrisWheel: 'Ferris wheel', dodgems: 'Dodgems', waterFight: 'Water fight', fastCoaster: 'Rollercoaster', logFlume: 'Log Flume',
  'stall.spookyHouse': 'Spooky House', 'stall.facePaint': 'Face paint', 'stall.keychain': 'Keychains', 'stall.keebHouse': 'Keeb-Kerb', 'stall.chips': 'Chips', 'station-0': 'Station 1', 'station-1': 'Station 2',
  'exit-railRace': 'Rail Race', 'exit-ginormousSlide': 'end of the slide', 'stairs-skyCruiser-entry': 'Skyride, way in', 'stairs-skyCruiser-exit': 'Skyride, way out', 'hotAirBalloon-booth': 'to the balloon', 'fireworks-picnic': 'to the picnic',
};

export function svgOf(map: ParkMap, places: readonly Place[], title: string, lines: readonly string[], paths: MapPaths): string {
  const xs = map.outline.map(([x]) => x);
  const zs = map.outline.map(([, z]) => z);
  const [minX, minZ] = [Math.min(...xs) - 4, Math.min(...zs) - 4];
  const W = (Math.max(...xs) + 4 - minX) * SCALE;
  const H = (Math.max(...zs) + 4 - minZ) * SCALE;
  const top = 76 + lines.length * 34;
  const X = (x: number): string => ((x - minX) * SCALE).toFixed(1);
  const Y = (z: number): string => ((z - minZ) * SCALE + top).toFixed(1);
  const d = (line: readonly Spot[]): string => line.map(([x, z], i) => `${i ? 'L' : 'M'}${X(x)} ${Y(z)}`).join('');
  const text = (x: string | number, y: string | number, size: number, s: string, more = ''): string => `<text x="${x}" y="${y}" font-size="${size}" ${more}>${s.replace(/&/g, '&amp;')}</text>`;
  const stroke = (line: readonly Spot[], width: number, colour: string, more = ''): string => `<path d="${d(line)}" fill="none" stroke="${colour}" stroke-width="${width.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W.toFixed(0)}" height="${(H + top + 64).toFixed(0)}">`, `<rect width="100%" height="100%" fill="#ffffff"/>`];
  out.push(`<path d="${d(map.outline)}Z" fill="#dcebcb" stroke="#7d8a6c" stroke-width="3"/>`);
  for (const t of map.trees) if (!paths.felled.includes(t)) out.push(`<circle cx="${X(t[0])}" cy="${Y(t[1])}" r="9" fill="#a9cc8f"/>`);
  const drawn = PATH_GRAPH.edges.filter((e) => e.paved);
  const fresh = new Set(paths.added.map((e) => e.route));
  for (const e of drawn) out.push(stroke(lineOf(e.route), (e.route.width + 2 * PATH_KERB_OVERHANG) * SCALE + (fresh.has(e.route) ? 7 : 2), fresh.has(e.route) ? NEW : '#b39b6d'));
  out.push(`<circle cx="${X(PLAZA.x)}" cy="${Y(PLAZA.z)}" r="${PLAZA.radius * SCALE}" fill="#f7ecd2" stroke="#b39b6d"/>`);
  for (const e of drawn) out.push(stroke(lineOf(e.route), e.route.width * SCALE, '#f7ecd2'));
  for (const s of map.solids) out.push(`<rect x="${X(s.x - CELL / 2)}" y="${Y(s.z - CELL / 2)}" width="${s.long * SCALE + 0.5}" height="${CELL * SCALE + 0.5}" fill="${SOLID[s.kind]}" ${s.kind === 'bridge' ? 'fill-opacity="0.55"' : ''}/>`);
  for (const line of paths.lifted) out.push(stroke(line, 3, UNUSED, 'stroke-dasharray="3 9"'));
  for (const s of [...paths.census.stretches].sort((a, b) => a.walks - b.walks)) out.push(s.walks === 0 ? stroke(s.line, 8, UNUSED) : stroke(s.line, 5 + Math.min(7, s.walks / 14), heatOf(s.walks)));
  for (const g of paths.census.grass) out.push(stroke(g.line, 4, ON_GRASS, 'stroke-opacity="0.45"'));
  for (const t of paths.felled) out.push(`<path d="M${X(t[0] - 1)} ${Y(t[1] - 1)}L${X(t[0] + 1)} ${Y(t[1] + 1)}M${X(t[0] + 1)} ${Y(t[1] - 1)}L${X(t[0] - 1)} ${Y(t[1] + 1)}" stroke="#222" stroke-width="3"/>`);
  for (const t of paths.planted) out.push(`<circle cx="${X(t[0])}" cy="${Y(t[1])}" r="9" fill="#2f8f3a" stroke="#14501c" stroke-width="2"/>`);
  for (const p of places) {
    const name = NAMES[p.id] ?? p.id;
    out.push(`<circle cx="${X(p.x)}" cy="${Y(p.z)}" r="7" fill="#fff" stroke="#111" stroke-width="3"/>`);
    const at = PARK_LAYOUT.entries.get(p.id);
    const [lx, lz] = at ? [X(at.x), Y(at.z)] : [X(p.x), (Number(Y(p.z)) - 14).toFixed(1)];
    for (const more of ['fill="none" stroke="#fff" stroke-width="6" stroke-linejoin="round"', 'fill="#111"']) out.push(text(lx, lz, 21, name, `text-anchor="middle" font-weight="bold" ${more}`));
  }
  out.push(text(20, 46, 36, title, 'font-weight="bold" fill="#111"'));
  lines.forEach((line, i) => out.push(text(20, 84 + i * 32, 25, line, 'fill="#333"')));
  // The key.
  let kx = 20;
  const ky = H + top + 34;
  const key = (colour: string, label: string, wide = 8, dash = ''): void => {
    out.push(`<path d="M${kx} ${ky - 6}h34" stroke="${colour}" stroke-width="${wide}" ${dash}/>`, text(kx + 40, ky, 19, label, 'fill="#111"'));
    kx += 52 + label.length * 10;
  };
  STEPS.forEach((s, i) => key(HEAT[i]!, i === STEPS.length - 1 ? `${s}+ walks` : `${s}+`, 5 + i));
  key(UNUSED, 'path nobody walks');
  key(ON_GRASS, 'walked on grass', 4);
  if (paths.lifted.length + paths.added.length > 0) {
    key(NEW, 'new path', 12);
    key(UNUSED, 'path taken away', 3, 'stroke-dasharray="3 9"');
  }
  out.push('</svg>');
  return out.join('\n');
}
