// _paths.mts <svg>: the plan alone (no world), its paths drawn and their needless steps counted. LGP_KEEP=1 keeps the committed places; LGP_PLACES_FROM=<json> takes a plan's places.
import './headless-canvas.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
const t0 = performance.now();
if (process.env['LGP_KEEP']) await (await import('./lib/replayedPlan.mts')).replayUpToThePaths(Number(process.env['LGP_SEED']));
else (globalThis as any).__LGP_RESOLVE_PARK_FILE__ = () => null;
void readFileSync;
await import('../procgen/install.ts');
const { PATH_GRAPH, routeCurve } = await import('../src/world/pathGraph.ts') as any;
const { drawnCentreLine, needlessSteps, describeStep } = await import('../src/world/pavingLegibility.ts');
const { plannedPavingGround } = await import('../procgen/world/paths.ts');
const edges = PATH_GRAPH.edges.filter((e: any) => e.paved).map((e: any) => ({ name: e.route.name, backbone: e.route.closed, halfWidth: e.route.width / 2, points: drawnCentreLine(routeCurve(e.route)) }));
const steps = needlessSteps(edges, plannedPavingGround()); console.log(`T seed ${process.env['LGP_SEED']}: ${steps.length} needless steps, ${edges.length} paths, ${((performance.now() - t0) / 1000).toFixed(0)} s`); for (const s of steps) console.log('T', describeStep(s));
const { PARK_LAYOUT } = await import('../src/world/parkLayout.ts') as any;
const plots = [...PARK_LAYOUT.entries.values()].map((e: any) => e.footprint.kind === 'circle' ? `<circle cx="${e.x}" cy="${e.z}" r="${e.footprint.radius}" fill="#3c8f30"/>` : `<rect x="${e.x - e.footprint.halfX}" y="${e.z - e.footprint.halfZ}" width="${2 * e.footprint.halfX}" height="${2 * e.footprint.halfZ}" fill="#3c8f30"/>`).join('');
writeFileSync(process.argv[2]!, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-140 -140 280 280" width="1400" height="1400"><rect x="-140" y="-140" width="280" height="280" fill="#2a7a1e"/>${plots}${edges.map((e: any) => `<polyline points="${e.points.map((p: any) => p.map((v: number) => v.toFixed(2)).join()).join(' ')}" fill="none" stroke="#b9a070" stroke-width="${2 * e.halfWidth}" stroke-linejoin="round"/>`).join('')}${steps.map((s) => `<circle cx="${s.from[0]}" cy="${s.from[1]}" r="3.5" fill="none" stroke="red" stroke-width=".8"/>`).join('')}</svg>`);
process.exit(0);
