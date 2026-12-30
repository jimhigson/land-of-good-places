import { expect, test } from 'vitest';
import { needlessPaths, type PlannedRibbon } from '../procgen/world/needlessRibbons.ts';

const path = (name: string, ...line: [number, number][]): PlannedRibbon => ({ name, line, halfWidth: 1.5, asked: true });
const plaza = { x: 0, z: 0, radius: 6 };
const spots = [{ x: 0, z: 0 }, { x: 60, z: 0 }, { x: 60, z: 40 }];
const uses = spots.map((spot, i) => ({ id: `place ${i}`, ...spot }));
const network = [path('out', [0, 0], [60, 0]), path('on', [60, 0], [60, 40])];
const needless = (...more: PlannedRibbon[]): string[] => needlessPaths([...network, ...more], plaza, uses, spots).needless.map(({ name }) => name);

test('a path to each place is needed', () => {
  expect(needless()).toEqual([]);
});

test('a second lane beside a path is not', () => {
  expect(needless(path('lane', [10, 0], [12, 4], [40, 4], [42, 0]))).toEqual(['lane']);
});

test('nor is a path out on to bare lawn', () => {
  expect(needless(path('nowhere', [30, 0], [30, -20]))).toEqual(['nowhere']);
});

test('one that cuts a long way round is', () => {
  expect(needless(path('cut', [0, 0], [60, 40]))).not.toContain('cut');
});

test('one over a crossing goes only where another goes over it too', () => {
  const lane = path('lane', [10, 0], [12, 4], [40, 4], [42, 0]);
  expect(needless({ ...lane, crossings: [[30, 4]] })).toEqual([]);
  expect(needless({ ...lane, crossings: [[11, 0.2]] })).toEqual(['lane']);
});
