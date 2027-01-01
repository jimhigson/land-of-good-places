import { describe, expect, it } from 'vitest';
import { boardHop, boardMove, boardWithPresent, openBoard, Pushes, tokensOf } from '../../src/game/setup/deviceBoard';
import type { DevicesPresent } from '../../src/game/setup/playSetup';

/**
 * **The device screen's state, without the screen** (two players, 1 January
 * 2027): what the pictures show, and what a push, a tap and a controller
 * waking up each do.
 */
const DESK: DevicesPresent = { keyboard: true, mouse: true, touch: false, pads: [] };
const PHONE: DevicesPresent = { keyboard: false, mouse: false, touch: true, pads: [] };
const shown = (board: ReturnType<typeof openBoard>): string => tokensOf(board).map((token) => `${token.device}:${token.seat ?? '-'}${token.fixed ? '!' : ''}`).join(' ');

describe('the device board', () => {
  it('opens on the default, the mouse fixed on player one, and the keyboard too with nothing to swap it for', () => {
    expect(shown(openBoard(DESK))).toBe('mouse:0! keyboard:1!');
    expect(shown(openBoard({ ...DESK, pads: [0] }))).toBe('mouse:0! keyboard:0 0:1');
  });

  it('follows the default as controllers wake up and drop, until somebody moves something', () => {
    let board = openBoard(DESK);
    board = boardWithPresent(board, { ...DESK, pads: [1] });
    expect(shown(board)).toBe('mouse:0! keyboard:0 1:1');
    board = boardWithPresent(board, { ...DESK, pads: [1, 2] });
    expect(shown(board)).toBe('mouse:0! keyboard:0 1:0 2:1');
    board = boardWithPresent(board, DESK);
    expect(shown(board)).toBe('mouse:0! keyboard:1!');
    expect(board.byHand).toBe(false);
  });

  it('keeps what she chose when another controller wakes up', () => {
    let board = boardMove(openBoard({ ...DESK, pads: [0] }), 0, 0);
    expect([shown(board), board.byHand]).toEqual(['mouse:0! keyboard:1 0:0', true]);
    board = boardWithPresent(board, { ...DESK, pads: [0, 1] });
    expect(shown(board)).toBe('mouse:0! keyboard:1 0:0 1:1');
  });

  it('a move that cannot be is no move, and is not her choosing', () => {
    const board = openBoard(DESK);
    expect(boardMove(board, 'mouse', 1)).toBe(board);
    expect(boardMove(board, 'keyboard', 0)).toBe(board);
    expect(boardWithPresent(board, { ...DESK })).toBe(board);
  });

  it('a tap sends a thing to the other player, and a spare controller to player two', () => {
    const one = openBoard({ ...DESK, pads: [0] });
    expect(shown(boardHop(one, 0))).toBe('mouse:0! keyboard:1 0:0');
    // Back again: player one keeps the mouse, so the keyboard stays where it went.
    expect(shown(boardHop(boardHop(one, 0), 0))).toBe('mouse:0! keyboard:1 0:1');
    // ...and a tap on the keyboard there swaps it with the controller.
    expect(shown(boardHop(boardHop(one, 0), 'keyboard'))).toBe('mouse:0! keyboard:0 0:1');
    const three = openBoard({ ...DESK, pads: [0, 1, 2] });
    expect(shown(three)).toBe('mouse:0! keyboard:0 0:0 1:1 2:-');
    expect(shown(boardHop(three, 2))).toBe('mouse:0! keyboard:0 0:0 1:- 2:1');
  });

  it('a phone alone has no setup, and has one the moment a controller wakes up', () => {
    let board = openBoard(PHONE);
    expect([board.setup, shown(board)]).toEqual([null, 'touch:-!']);
    expect(boardHop(board, 'touch')).toBe(board);
    board = boardWithPresent(board, { ...PHONE, pads: [0] });
    expect(shown(board)).toBe('touch:0! 0:1!');
    // ...and none again when it drops, even after a tap.
    board = boardWithPresent(boardHop(board, 0), PHONE);
    expect(board.setup).toBeNull();
  });
});

describe('pushes', () => {
  it('a stick held over is one push, until it comes back', () => {
    const pushes = new Pushes();
    expect([0.2, 0.6, 1, 0.7, 0.1, -0.9, -1, 0, 0.5].map((x) => pushes.read(3, x))).toEqual([0, 1, 0, 0, 0, -1, 0, 0, 1]);
  });

  it('each thing has its own', () => {
    const pushes = new Pushes();
    expect([pushes.read(0, 1), pushes.read(1, 1), pushes.read('keyboard', -1), pushes.read(0, 1)]).toEqual([1, 1, -1, 0]);
    pushes.forget(0);
    expect(pushes.read(0, 1)).toBe(1);
  });
});
