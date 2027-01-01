import { PerspectiveCamera } from 'three';
import type { LabelKind, LabelView, ManagedLabel, ScreenRect } from '../../src/ui/LabelManager';

/** A label that is where the scenario says it is, and writes down every verdict it is told. */
export class ScriptedLabel implements ManagedLabel {
  readonly identity: { id: string; item: string; kind: LabelKind };
  wanted = true;
  /** Where it is in each picture: the first, unless a picture has its own. */
  readonly rects: ScreenRect[] = [{ left: 0, top: 0, right: 10, bottom: 10 }];
  granted = false;
  private readonly log: string[];

  constructor(id: string, item: string, kind: LabelKind, log: string[]) {
    this.identity = { id, item, kind };
    this.log = log;
  }

  at(left: number, top: number, width = 80, height = 30, slot = 0): this {
    this.rects[slot] = { left, top, right: left + width, bottom: top + height };
    return this;
  }

  measure(view: LabelView, out: ScreenRect): boolean {
    if (!this.wanted) return false;
    const rect = this.rects[view.slot ?? 0] ?? this.rects[0]!;
    out.left = rect.left;
    out.top = rect.top;
    out.right = rect.right;
    out.bottom = rect.bottom;
    return true;
  }

  grant(shown: boolean): void {
    this.granted = shown;
    this.log.push(`${this.identity.id}:${shown ? 1 : 0}`);
  }
}

export const VIEW: LabelView = { camera: new PerspectiveCamera(), width: 640, height: 720 };

/** A small generator with a seed: the same crowd every run. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

interface Manager {
  add<T extends ManagedLabel>(label: T): T;
  remove(label: ManagedLabel): void;
  resolve(view: LabelView, dt: number): void;
  quiet: boolean;
  solo: ManagedLabel | null;
}

/**
 * **A busy few seconds for one picture**: forty labels of every kind drifting
 * across each other, some sharing an item, wanting and not wanting, one
 * taken away and put back, a quiet spell and a solo. Every verdict told to
 * every label goes in the log, in order.
 */
export function busyPicture(manager: Manager): string[] {
  const log: string[] = [];
  const next = random(20270101);
  const kinds: LabelKind[] = ['name', 'name', 'name', 'speech', 'playerName', 'callToAction', 'actionFeedback'];
  const labels: ScriptedLabel[] = [];
  const speed: [number, number][] = [];
  for (let i = 0; i < 40; i += 1) {
    const kind = kinds[Math.floor(next() * kinds.length)]!;
    const label = new ScriptedLabel(`l${i}`, `item${Math.floor(next() * 28)}`, kind, log).at(next() * 700 - 30, next() * 760 - 20, 50 + next() * 90, 24 + next() * 20);
    labels.push(manager.add(label));
    speed.push([(next() - 0.5) * 6, (next() - 0.5) * 4]);
  }
  for (let frame = 0; frame < 240; frame += 1) {
    for (let i = 0; i < labels.length; i += 1) {
      const rect = labels[i]!.rects[0]!;
      const [dx, dy] = speed[i]!;
      rect.left += dx;
      rect.right += dx;
      rect.top += dy;
      rect.bottom += dy;
      if (next() < 0.02) labels[i]!.wanted = !labels[i]!.wanted;
    }
    if (frame === 60) manager.remove(labels[7]!);
    if (frame === 90) manager.add(labels[7]!);
    manager.quiet = frame >= 120 && frame < 130;
    manager.solo = frame >= 170 && frame < 180 ? labels[3]! : null;
    manager.resolve(VIEW, frame % 7 === 0 ? 0.05 : 1 / 60);
  }
  return log;
}

/** A short name for a long log: its length, and a sum of every character in it. */
export function digest(log: readonly string[]): string {
  let hash = 2166136261;
  for (const line of log) {
    for (let i = 0; i < line.length; i += 1) hash = Math.imul(hash ^ line.charCodeAt(i), 16777619) >>> 0;
    hash = Math.imul(hash ^ 10, 16777619) >>> 0;
  }
  return `${log.length}:${hash.toString(16)}`;
}
