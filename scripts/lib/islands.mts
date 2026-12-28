import { BufferGeometry, Float32BufferAttribute } from 'three';
import { levelShape } from '../../src/core/detail.ts';

/** **A joined-up model, taken apart**: each run of triangles that touch, by where their corners are, as a shape of its own. */
export function islands(geometry: BufferGeometry): BufferGeometry[] {
  const whole = levelShape(geometry, 0);
  const points = whole.getAttribute('position');
  const corners = whole.index?.count ?? points.count;
  const at = (i: number): number => whole.index?.getX(i) ?? i;
  const key = (i: number): string => [points.getX(i), points.getY(i), points.getZ(i)].map((n) => Math.round(n * 1e4)).join();
  const of = new Map<string, string>();
  const top = (name: string): string => {
    let up = of.get(name) ?? name;
    while (up !== (of.get(up) ?? up)) up = of.get(up)!;
    of.set(name, up);
    return up;
  };
  for (let i = 0; i < corners; i += 3) {
    const first = top(key(at(i)));
    for (const other of [i + 1, i + 2]) of.set(top(key(at(other))), first);
  }
  const found = new Map<string, number[]>();
  for (let i = 0; i < corners; i += 1) {
    const name = top(key(at(i)));
    if (!found.has(name)) found.set(name, []);
    found.get(name)!.push(points.getX(at(i)), points.getY(at(i)), points.getZ(at(i)));
  }
  return [...found.values()].map((corner) => new BufferGeometry().setAttribute('position', new Float32BufferAttribute(corner, 3)));
}
