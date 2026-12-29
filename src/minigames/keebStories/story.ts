import type { PerspectiveCamera, Scene, Vector3 } from 'three';
import type { KidHandle } from '../../art/models/kid';
import type { AssetHandle } from '../../art/style/asset';
import type { KeebKerbGlbFigure } from '../keebKerb/glbFigure';
import type { StoryName } from './names';
import type { Line } from './timetable';

/** Who is in it, already dressed. The stage lets go of them all when it is taken down. */
export interface Cast {
  readonly him: KeebKerbGlbFigure;
  readonly her: KidHandle;
  /** Her pets, no more than `room.ts` has spots for. */
  readonly guests: readonly AssetHandle[];
  /** She has asked her device for less motion: nothing shakes. */
  readonly calm: boolean;
}

/** A sound, once, as its moment goes by. */
export type Cue = readonly [at: number, play: () => void];

/** A story as it is seen: no page and no save, so a test can measure the very one she watches. */
export interface StoryStage {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** Over the head of whoever is speaking, in the world. */
  readonly crown: Vector3;
  readonly cues: readonly Cue[];
  /** Everything as it is `at` seconds in; `dt` since it was last asked. */
  pose(at: number, dt: number): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

/**
 * **One of Keeb-Kerb's stories** (Jim, 29 Dec 2026: *"reduced to a few frames
 * of beats"*): four to six beats, each readable as one still, in 20 to 35
 * seconds. `KeebStories.ts` plays it.
 */
export interface Story {
  readonly name: StoryName;
  /** What the ✕ says it leaves. */
  readonly leave: string;
  /** When each beat starts, seconds, the first at 0. */
  readonly beats: readonly number[];
  readonly end: number;
  readonly lines: readonly Line[];
  /** She is on her feet, or in her wheelchair if she uses one; otherwise on his chair. */
  readonly afoot: boolean;
  /** Anything it draws that is not fetched with the stories. */
  readonly fetch?: () => Promise<unknown>;
  stage(cast: Cast): StoryStage;
}
