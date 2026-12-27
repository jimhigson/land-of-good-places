import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS } from '../../src/core/constants';
import { PLANETARIUM_DOOR_HALF, SEAT_HALF_DEPTH, SEAT_HALF_WIDTH } from '../../src/world/planetarium/dimensions';
import { freePlaceNear, PLANETARIUM_ARRIVAL, PLANETARIUM_SEATS, PLANETARIUM_SPACES, PLANETARIUM_TAKEN } from '../../src/world/planetarium/layout';

describe("the planetarium's places", () => {
  it('has a space for a wheelchair free, whoever has come', () => {
    const free = PLANETARIUM_SPACES.filter((space) => !PLANETARIUM_TAKEN.some(({ seat }) => seat === space));
    expect(free.length).toBeGreaterThan(0);
    expect(PLANETARIUM_TAKEN.filter(({ seat, by }) => seat.kind === 'space' && by !== 'child')).toEqual([]);
    expect(freePlaceNear('space', PLANETARIUM_ARRIVAL.x, PLANETARIUM_ARRIVAL.z).kind).toBe('space');
  });

  it('has room to turn round in each, and a chair either side in line with it', () => {
    for (const space of PLANETARIUM_SPACES) {
      const out = Math.hypot(space.x, space.z);
      let nearest = Infinity;
      for (const chair of PLANETARIUM_SEATS) {
        // How far the space's middle is from the chair's edges, in the chair's own frame.
        const [dx, dz] = [space.x - chair.x, space.z - chair.z];
        const ahead = Math.abs(dx * Math.sin(chair.yaw) + dz * Math.cos(chair.yaw));
        const across = Math.abs(dx * Math.cos(chair.yaw) - dz * Math.sin(chair.yaw));
        nearest = Math.min(nearest, Math.hypot(Math.max(0, ahead - SEAT_HALF_DEPTH), Math.max(0, across - SEAT_HALF_WIDTH)));
      }
      expect(nearest).toBeGreaterThan(PLAYER_RADIUS + 0.3);
      const beside = PLANETARIUM_SEATS.filter((chair) => Math.abs(Math.hypot(chair.x, chair.z) - out) < 0.01 && Math.hypot(chair.x - space.x, chair.z - space.z) < 2);
      expect(beside.length).toBe(2);
      // Among the others, and not by the door.
      expect(Math.hypot(space.x - PLANETARIUM_ARRIVAL.x, space.z - PLANETARIUM_ARRIVAL.z)).toBeGreaterThan(4 * PLANETARIUM_DOOR_HALF);
    }
    expect(PLANETARIUM_SPACES.length).toBe(2);
  });
});
