import { describe, expect, it } from 'vitest';
import { sharedTouch, twoPlayerDefault, type DevicesPresent } from '../../src/game/setup/playSetup';
import { bothReady, chooseCard, moveMarker, openMarkers, pointerSeat, pressCard, turnOf, unchooseCard, type Markers } from '../../src/game/setup/slotMarkers';

/**
 * **Two markers on "Who's playing?", without the screen** (1 January 2027):
 * the two are never on one card, a child who has chosen stays put, and it
 * goes on only when both have chosen.
 */
const FIVE = 5;
const shown = (markers: Markers): string => `${markers.at[0]}${markers.ready[0] ? '!' : ''} ${markers.at[1]}${markers.ready[1] ? '!' : ''}`;

describe('where the markers start', () => {
  it('player one on the game played last, player two on the next saved game', () => {
    expect(shown(openMarkers([true, false, true, false, false], 2))).toBe('2 0');
    expect(shown(openMarkers([true, true, false, false, false], 0))).toBe('0 1');
  });

  it('player two on an empty card when there is one saved game, and both on cards of their own with none', () => {
    expect(shown(openMarkers([false, true, false, false, false], 1))).toBe('1 0');
    expect(shown(openMarkers([false, false, false, false, false], null))).toBe('0 1');
    // The last-played card was emptied: it is not where player one starts.
    expect(shown(openMarkers([false, false, true, false, false], 0))).toBe('2 0');
  });
});

describe('pushing a marker', () => {
  const open: Markers = { at: [0, 1], ready: [false, false] };

  it('goes along the row, and stops at its ends', () => {
    expect(shown(moveMarker(open, 1, 1, 0, FIVE, 5))).toBe('0 2');
    expect(shown(moveMarker({ at: [0, 4], ready: [false, false] }, 1, 1, 0, FIVE, 5))).toBe('0 4');
    expect(moveMarker(open, 0, -1, 0, FIVE, 5)).toBe(open);
  });

  it('hops over the other child, and never lands on her', () => {
    expect(shown(moveMarker(open, 0, 1, 0, FIVE, 5))).toBe('2 1');
    expect(shown(moveMarker(open, 1, -1, 0, FIVE, 5))).toBe('0 1');
    for (let card = 0; card < FIVE; card += 1) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        for (const columns of [5, 2]) {
          const moved = moveMarker({ at: [card, 3], ready: [false, false] }, 0, dx, dy, FIVE, columns);
          if (card !== 3) expect(moved.at[0]).not.toBe(3);
        }
      }
    }
  });

  it('goes up and down the rows of a tall screen, and down onto the odd card at the bottom', () => {
    // Two to a row: 0 1 / 2 3 / 4.
    const tall: Markers = { at: [0, 1], ready: [false, false] };
    expect(shown(moveMarker(tall, 0, 0, 1, FIVE, 2))).toBe('2 1');
    expect(shown(moveMarker({ at: [2, 1], ready: [false, false] }, 0, 0, 1, FIVE, 2))).toBe('4 1');
    expect(shown(moveMarker({ at: [3, 1], ready: [false, false] }, 0, 0, 1, FIVE, 2))).toBe('4 1');
    expect(shown(moveMarker({ at: [4, 1], ready: [false, false] }, 0, 0, -1, FIVE, 2))).toBe('2 1');
    // Sideways stays in the row: from the end of one row it does not wrap to the next.
    expect(shown(moveMarker({ at: [1, 4], ready: [false, false] }, 0, 1, 0, FIVE, 2))).toBe('1 4');
    // Down past the other child, who is straight below.
    expect(shown(moveMarker({ at: [0, 2], ready: [false, false] }, 0, 0, 1, FIVE, 2))).toBe('4 2');
  });

  it('does nothing for a child who has chosen', () => {
    const chosen = chooseCard(open, 0);
    expect(moveMarker(chosen, 0, 1, 0, FIVE, 5)).toBe(chosen);
  });
});

describe('choosing', () => {
  const open: Markers = { at: [0, 1], ready: [false, false] };

  it('goes on only when both have chosen', () => {
    expect(bothReady(open)).toBe(false);
    const one = chooseCard(open, 0);
    expect(shown(one)).toBe('0! 1');
    expect(bothReady(one)).toBe(false);
    expect(bothReady(chooseCard(one, 1))).toBe(true);
  });

  it('lets either back out, and says when there was nothing to back out of', () => {
    const both = chooseCard(chooseCard(open, 0), 1);
    expect(shown(unchooseCard(both, 1))).toBe('0! 1');
    expect(unchooseCard(open, 1)).toBe(open);
  });

  it('a press on a card chooses it, on her own chosen card backs out, on the other child’s does nothing', () => {
    expect(shown(pressCard(open, 0, 3))).toBe('3! 1');
    expect(pressCard(open, 0, 1)).toBe(open);
    const chosen = pressCard(open, 0, 3);
    expect(shown(pressCard(chosen, 0, 3))).toBe('3 1');
    // Chosen is chosen: a press elsewhere does not move her.
    expect(pressCard(chosen, 0, 4)).toBe(chosen);
  });
});

describe('whose press it is', () => {
  const DESK: DevicesPresent = { keyboard: true, mouse: true, touch: false, pads: [] };
  const PHONE: DevicesPresent = { keyboard: false, mouse: false, touch: true, pads: [] };
  const open: Markers = { at: [0, 1], ready: [false, false] };

  it('the mouse is player one’s, whatever she has chosen', () => {
    const setup = twoPlayerDefault(DESK)!;
    expect(pointerSeat(setup, open, 'mouse', 4)).toBe(0);
    expect(pointerSeat(setup, chooseCard(open, 0), 'mouse', 4)).toBe(0);
  });

  it('a whole touch screen is its owner’s', () => {
    const setup = twoPlayerDefault({ ...PHONE, pads: [0] })!;
    expect(pointerSeat(setup, open, 'touch', 2)).toBe(0);
  });

  it('with a half of the screen each they take turns, player one first, and a chosen card is its owner’s to back out of', () => {
    const setup = sharedTouch(PHONE)!;
    expect(turnOf(open)).toBe(0);
    expect(pointerSeat(setup, open, 'touch', 2)).toBe(0);
    const one = pressCard(open, 0, 2);
    expect(pointerSeat(setup, one, 'touch', 3)).toBe(1);
    expect(pointerSeat(setup, one, 'touch', 2)).toBe(0);
    const both = pressCard(one, 1, 3);
    expect(pointerSeat(setup, both, 'touch', 4)).toBeNull();
    expect(pointerSeat(setup, both, 'touch', 3)).toBe(1);
  });
});
