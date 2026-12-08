import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import {
  FLAT_UP,
  LANDING_OVERSHOOT,
  aheadOf,
  altitudeAbove,
  chartStep,
  fallStoppedAt,
  flightSideways,
  radialTravel,
  realStep,
  riseInColumn,
} from '../../src/entities/movement/gravity.ts';
import { GROUND_SPHERE_RADIUS, HOTEL_LOBBY_Z, HOTEL_ORIGIN_X } from '../../src/core/constants.ts';
import { planetRadiusAt, upAt, yAtRadius } from '../../src/world/terrain.ts';
import { carryReference } from '../../src/world/building/stepReach.ts';
import { SPACE_GARDEN, spaceAt } from '../../src/world/spaces.ts';

/**
 * `entities/movement/gravity.ts` — the one owner of how a mover leaves the
 * ground and comes back to it on the sphere, and of the walk's chart metric,
 * **for the crowd** (`NpcCharacter`). Not the player's any more (#891): she
 * stands on her body (`physics/CharacterBody`) and nothing here moves her, so
 * where a case below says "she" or "her", read the mover — an NPC — it now
 * serves. Her own hop and walk on the planet are measured on her body by
 * `check:radial-hop`, `check:walk-metric` and `test/collision/hopDownhill`.
 *
 * Every case runs against plain geometry: the bare sphere (no waves), where the
 * right answer is worked out from the planet's centre, with the park's origin
 * and an interior as the controls that must give back the flat arithmetic.
 */

const R = GROUND_SPHERE_RADIUS;
/** A point on the bare sphere `d` metres out along +x — `sin θ = d / R`. */
function onSphere(d: number): Vector3 {
  return new Vector3(d, yAtRadius(d, 0, R), 0);
}
/** The hotel lobby, a real interior: up there is plain +Y. */
const LOBBY = new Vector3(HOTEL_ORIGIN_X, 0, HOTEL_LOBBY_Z);

describe('the controls', () => {
  it('the lobby is indoors, and far enough out that the sphere would lean it', () => {
    expect(spaceAt(LOBBY.x, LOBBY.z)).not.toBe(SPACE_GARDEN);
    const lean = Math.acos(upAt(LOBBY.x, LOBBY.y, LOBBY.z).y);
    expect(lean).toBeGreaterThan(0.5);
  });
});

describe('altitudeAbove', () => {
  it('is the radial height at the rim, not the y difference', () => {
    const foot = onSphere(157);
    const head = foot.clone().addScaledVector(upAt(foot.x, foot.y, foot.z), 1.2);
    expect(altitudeAbove(head.x, head.y, head.z, yAtRadius(head.x, head.z, R))).toBeCloseTo(1.2, 9);
    // The y difference over-reads it by about 1 / cos θ.
    expect(head.y - yAtRadius(head.x, head.z, R)).toBeGreaterThan(1.6);
  });

  it('is the y difference at the origin, indoors and in the flat world', () => {
    expect(altitudeAbove(0, 1.25, 0, 0)).toBeCloseTo(1.25, 12);
    expect(altitudeAbove(LOBBY.x, 3.5, LOBBY.z, 2)).toBe(1.5);
    expect(altitudeAbove(157, 3.5, 0, 2, FLAT_UP)).toBe(1.5);
  });
});

describe('riseInColumn', () => {
  it('takes her exactly that far from the planet’s centre, without moving x or z', () => {
    for (const d of [0, 40, 100, 157]) {
      const p = onSphere(d);
      const dy = riseInColumn(p.x, p.y, p.z, 0.3);
      expect(planetRadiusAt(p.x, p.y + dy, p.z) - planetRadiusAt(p.x, p.y, p.z)).toBeCloseTo(0.3, 9);
    }
  });

  it('is d / cos θ at the rim, to first order', () => {
    const p = onSphere(157);
    const cos = upAt(p.x, p.y, p.z).y;
    expect(riseInColumn(p.x, p.y, p.z, 0.01)).toBeCloseTo(0.01 / cos, 5);
  });

  it('is the metres asked indoors and in the flat world', () => {
    expect(riseInColumn(LOBBY.x, 2, LOBBY.z, 0.3)).toBe(0.3);
    expect(riseInColumn(157, 0, 0, 0.3, FLAT_UP)).toBe(0.3);
  });
});

describe('fallStoppedAt: a fall reaches the surface along the up, never past it', () => {
  it('stops a fall at the surface it began over, a hair past it, at the rim', () => {
    const foot = onSphere(157);
    const p = foot.clone().addScaledVector(upAt(foot.x, foot.y, foot.z), 0.3);
    const groundY = yAtRadius(p.x, p.z, R);
    const d = fallStoppedAt(p.x, p.y, p.z, -0.5, groundY, groundY);
    expect(d).toBeCloseTo(-(0.3 + LANDING_OVERSHOOT), 9);
    // Applied as the frame applies it, it puts her on the surface, and the
    // landing's own test (y <= groundY) sees her there.
    const y = p.y + riseInColumn(p.x, p.y, p.z, d);
    expect(y).toBeLessThanOrEqual(groundY);
    expect(groundY - y).toBeLessThan(1e-5);
  });

  it('leaves a rise, and a fall that does not reach the surface, alone', () => {
    const p = onSphere(157);
    const groundY = p.y - 2;
    expect(fallStoppedAt(p.x, p.y, p.z, 0.4, groundY, groundY)).toBe(0.4);
    expect(fallStoppedAt(p.x, p.y, p.z, -0.4, groundY, groundY)).toBe(-0.4);
  });

  it('stops at the lower of the surface under her and the one ahead: a walk downhill comes down, a blocked step is not held up', () => {
    // Downhill: the ground ahead is 0.2 m lower than under her; she falls to it.
    expect(fallStoppedAt(0, 0.3, 0, -0.6, 0, -0.2)).toBeCloseTo(-(0.5 + LANDING_OVERSHOOT), 12);
    // Ahead is a top higher than the ground under her (a step a wall may block):
    // she falls to the ground under her, never held at the top's height.
    expect(fallStoppedAt(0, 0.3, 0, -0.6, 0, 0.25)).toBeCloseTo(-(0.3 + LANDING_OVERSHOOT), 12);
  });

  it('lets a mover already under the surface fall no further than the hair', () => {
    expect(fallStoppedAt(0, -0.2, 0, -0.5, 0, 0)).toBe(-LANDING_OVERSHOOT);
  });

  it('is the y arithmetic at the origin, indoors and in the flat world', () => {
    expect(fallStoppedAt(0, 0.3, 0, -0.5, 0, 0)).toBeCloseTo(-(0.3 + LANDING_OVERSHOOT), 12);
    expect(fallStoppedAt(LOBBY.x, 2.3, LOBBY.z, -0.5, 2, 2)).toBeCloseTo(-(0.3 + LANDING_OVERSHOOT), 12);
    expect(fallStoppedAt(157, 2.3, 0, -0.5, 2, 2, FLAT_UP)).toBeCloseTo(-(0.3 + LANDING_OVERSHOOT), 12);
  });
});

describe('aheadOf: where an unblocked step ends', () => {
  it('is her walk, what the step carries, and the flight’s sideways half, at her own height', () => {
    const p = onSphere(157);
    const walk = new Vector3(0.1, 0, -0.05);
    const held = new Vector3(0.01, 0, 0.02);
    const across = flightSideways(p.x, p.y, p.z, p.y + riseInColumn(p.x, p.y, p.z, -0.3), -0.3, new Vector3());
    const at = aheadOf(p.x, p.y, p.z, walk, held, -0.3, new Vector3());
    expect(at.x).toBeCloseTo(p.x + 0.1 + 0.01 + across.x, 12);
    expect(at.z).toBeCloseTo(p.z - 0.05 + 0.02 + across.z, 12);
    expect(at.y).toBe(p.y);
    // A fall at the rim carries her inward: the sideways half points at the origin.
    expect(across.x).toBeLessThan(0);
  });

  it('has no flight half at the origin, indoors and in the flat world', () => {
    const walk = new Vector3(0.1, 0, 0);
    const none = new Vector3();
    expect(aheadOf(0, 0, 0, walk, none, -0.3, new Vector3()).x).toBeCloseTo(0.1, 12);
    expect(aheadOf(LOBBY.x, 2, LOBBY.z, walk, none, -0.3, new Vector3()).x).toBeCloseTo(LOBBY.x + 0.1, 9);
    expect(aheadOf(157, 2, 0, walk, none, -0.3, new Vector3(), FLAT_UP).x).toBeCloseTo(157.1, 12);
  });
});

describe('flightSideways: the rise in the column, then sideways at constant radius, is the move along the up', () => {
  it('lands exactly on position + up · d', () => {
    for (const d of [40, 100, 157]) {
      for (const metres of [0.08, -0.08]) {
        const p = onSphere(d);
        p.y += 0.5;
        const up = upAt(p.x, p.y, p.z);
        const wanted = p.clone().addScaledVector(up, metres);
        const risenY = p.y + riseInColumn(p.x, p.y, p.z, metres);
        const side = flightSideways(p.x, p.y, p.z, risenY, metres, new Vector3());
        expect(side.y).toBe(0);
        const x = p.x + side.x;
        const z = p.z + side.z;
        // The step carries her height at her distance from the centre (#643).
        const y = carryReference(p.x, p.z, risenY, x, z);
        expect(x).toBeCloseTo(wanted.x, 9);
        expect(y).toBeCloseTo(wanted.y, 9);
        expect(z).toBeCloseTo(wanted.z, 9);
      }
    }
  });

  it('control: up.y · d after the carry would gain only d · cos²θ of radius', () => {
    const p = onSphere(157);
    const up = upAt(p.x, p.y, p.z);
    const x = p.x + up.x * 0.1;
    const y = carryReference(p.x, p.z, p.y, x, p.z) + up.y * 0.1;
    const gained = planetRadiusAt(x, y, p.z) - planetRadiusAt(p.x, p.y, p.z);
    expect(gained).toBeCloseTo(0.1 * up.y * up.y, 3);
    expect(gained).toBeLessThan(0.06);
  });

  it('goes only as far sideways as a ceiling let her rise', () => {
    const p = onSphere(100);
    const full = riseInColumn(p.x, p.y, p.z, 0.1);
    const side = flightSideways(p.x, p.y, p.z, p.y + full / 2, 0.1, new Vector3());
    const up = upAt(p.x, p.y, p.z);
    const travelled = planetRadiusAt(p.x, p.y + full / 2, p.z) - planetRadiusAt(p.x, p.y, p.z);
    expect(travelled).toBeLessThan(0.0501);
    expect(side.x).toBeCloseTo(up.x * travelled, 12);
  });

  it('has no sideways half when a landing puts her up onto a top, nor more than the frame asked', () => {
    const p = onSphere(100);
    // Asked to fall 0.1, put up 0.4 instead: placing, not flight.
    expect(flightSideways(p.x, p.y, p.z, p.y + 0.4, -0.1, new Vector3()).length()).toBe(0);
    // Asked to rise 0.1, carried 0.4: held to the 0.1 asked.
    expect(radialTravel(p.x, p.y, p.z, p.y + 0.4, 0.1)).toBeCloseTo(0.1, 12);
  });

  it('gives back the overshoot on landing: the give-back points outward when she fell inward', () => {
    const p = onSphere(157);
    const ground = p.y;
    const fell = -0.1;
    const below = ground + riseInColumn(p.x, ground + 0.06, p.z, fell) + 0.06; // 4 cm under the ground
    const give = flightSideways(p.x, below, p.z, ground, -fell, new Vector3());
    const up = upAt(p.x, below, p.z);
    expect(give.x).toBeGreaterThan(0);
    expect(give.x).toBeCloseTo(up.x * (planetRadiusAt(p.x, ground, p.z) - planetRadiusAt(p.x, below, p.z)), 9);
  });

  it('is zero at the origin, indoors and in the flat world', () => {
    expect(flightSideways(0, 0, 0, 0.1, 0.1, new Vector3()).length()).toBe(0);
    expect(flightSideways(LOBBY.x, 2, LOBBY.z, 2.1, 0.1, new Vector3()).length()).toBe(0);
    expect(flightSideways(157, 0, 0, 0.1, 0.1, new Vector3(), FLAT_UP).length()).toBe(0);
  });
});

describe('chartStep and realStep: a real-ground step and its chart metres', () => {
  it('compresses the radial component by cos θ and leaves the tangential alone', () => {
    const p = onSphere(157);
    const cos = upAt(p.x, p.y, p.z).y;
    const out = chartStep(p.x, p.y, p.z, 0.1, 0, new Vector3());
    expect(out.x).toBeCloseTo(0.1 * cos, 12);
    expect(out.z).toBe(0);
    const across = chartStep(p.x, p.y, p.z, 0, 0.1, new Vector3());
    expect(across.x).toBeCloseTo(0, 12);
    expect(across.z).toBeCloseTo(0.1, 12);
  });

  it('a chart step outward covers the real arc it was asked to', () => {
    const p = onSphere(157);
    const out = chartStep(p.x, p.y, p.z, 0.01, 0, new Vector3());
    const q = new Vector3(p.x + out.x, yAtRadius(p.x + out.x, 0, R), 0);
    const arc = R * Math.acos(upAt(p.x, p.y, p.z).dot(upAt(q.x, q.y, q.z)));
    expect(arc).toBeCloseTo(0.01, 6);
  });

  // The arc between two points on the cap, from their ups: `2 asin(chord / 2)`, which
  // keeps its precision for a centimetre where `acos` of a dot product near 1 does not.
  const arcBetween = (p: Vector3, q: Vector3): number => 2 * R * Math.asin(upAt(p.x, p.y, p.z).distanceTo(upAt(q.x, q.y, q.z)) / 2);

  it('keeps the bearing she was told, and covers the real arc asked, on every bearing', () => {
    // The stick's direction is a plan direction in the camera's own ground
    // axes (GAME_DESIGN.md's CONTROL RULE): only the step's length is hers to
    // change. Squeezing the radial part alone turned a diagonal towards the
    // tangent, which took her off the straight line a face is judged along
    // (check:solids clause 9, seeds 3 and 8: 6 mm aside at a 0.59 m wall).
    const p = onSphere(157);
    const ask = 0.01;
    for (const a of [0.3, Math.PI / 4, 1.2, 2.5, 4.0, 5.6]) {
      const chart = chartStep(p.x, p.y, p.z, Math.cos(a) * ask, Math.sin(a) * ask, new Vector3());
      const turned = Math.atan2(Math.cos(a) * chart.z - Math.sin(a) * chart.x, Math.cos(a) * chart.x + Math.sin(a) * chart.z);
      expect(Math.abs(turned), `bearing ${a.toFixed(2)}: turned`).toBeLessThan(1e-12);
      const qx = p.x + chart.x;
      const qz = p.z + chart.z;
      expect(arcBetween(p, new Vector3(qx, yAtRadius(qx, qz, R), qz)), `bearing ${a.toFixed(2)}: arc`).toBeCloseTo(ask, 6);
    }
  });

  it('control: the step as asked, unconverted, covers more than it was asked to out there', () => {
    // The arc measurement above can fail: 157 m out, a step mostly outward
    // taken as chart metres covers well over the centimetre asked.
    const p = onSphere(157);
    const ask = 0.01;
    const qx = p.x + Math.cos(0.3) * ask;
    const qz = p.z + Math.sin(0.3) * ask;
    expect(arcBetween(p, new Vector3(qx, yAtRadius(qx, qz, R), qz))).toBeGreaterThan(ask * 1.2);
  });

  it('realStep is its exact inverse, in every direction', () => {
    const p = onSphere(120);
    for (const a of [0, 0.7, 1.9, 3.3, 5.1]) {
      const chart = chartStep(p.x, p.y, p.z, Math.cos(a) * 0.2, Math.sin(a) * 0.2, new Vector3());
      const back = realStep(p.x, p.y, p.z, chart.x, chart.z, new Vector3());
      expect(back.x).toBeCloseTo(Math.cos(a) * 0.2, 12);
      expect(back.z).toBeCloseTo(Math.sin(a) * 0.2, 12);
    }
  });

  it('is the identity at the origin, indoors and in the flat world', () => {
    for (const [x, y, z, up] of [
      [0, 0, 0, undefined],
      [LOBBY.x, 2, LOBBY.z, undefined],
      [157, 0, 0, FLAT_UP],
    ] as const) {
      const out = up ? chartStep(x, y, z, 0.3, -0.2, new Vector3(), up) : chartStep(x, y, z, 0.3, -0.2, new Vector3());
      expect(out.x).toBe(0.3);
      expect(out.z).toBe(-0.2);
    }
  });
});
