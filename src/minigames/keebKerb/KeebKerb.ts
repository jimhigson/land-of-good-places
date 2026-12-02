import { OrthographicCamera, Scene } from 'three';
import type { MiniGame, MiniGameContext, MiniGameFrame } from '../types';
import { KEEB_KERB_ID, KEEB_KERB_TITLE, type KeebKerbOptions } from './api';

/**
 * The Adventures of Keeb-Kerb — the game itself. A placeholder while the
 * contract in `api.ts` is settled; the real game replaces this body.
 */
class KeebKerb implements MiniGame {
  readonly id = KEEB_KERB_ID;
  readonly title = KEEB_KERB_TITLE;
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  private context: MiniGameContext | null = null;
  private readonly options: KeebKerbOptions;

  constructor(options: KeebKerbOptions) {
    this.options = options;
  }

  init(context: MiniGameContext): void {
    this.context = context;
  }

  update(frame: MiniGameFrame): void {
    if (frame.input.quit) this.context?.finish({ id: this.id, outcome: 'quit' });
  }

  resize(): void {}

  dispose(): void {
    void this.options;
  }
}

export function createKeebKerb(options: KeebKerbOptions): MiniGame {
  return new KeebKerb(options);
}
