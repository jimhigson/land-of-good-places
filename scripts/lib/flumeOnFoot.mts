/**
 * **She walks the flume and slides down its fall**, for `check:log-flume`: the
 * real `Player`, on the built park, with the logs running.
 */
import { Quaternion, Vector3 } from 'three';
import { RealPlayer } from '../realPlayer.mts';
import { quietly, type HeadlessPark } from '../park-harness.mts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { gameStore } from '../../src/state/store.ts';
import { SECRETS } from '../../src/state/secrets.ts';
import { FLUME_CIRCUIT, FLUME_LENGTH, FLUME_MARKS, FLUME_STATION_LANE, FLUME_WATER } from '../../src/world/flume/circuit.ts';
import { FLUME_STATION } from '../../src/world/flume/channel.ts';
import { FLUME_WAY } from '../../src/world/flume/course.ts';
import { FLUME_FLOOR, FLUME_LOG_HALF_LENGTH } from '../../src/world/flume/dimensions.ts';
import { FLUME_SLIDE_SECRET } from '../../src/world/flume/footSlide.ts';
import { inPool } from '../../src/world/flume/pool.ts';
import type { RidePlace } from '../../src/world/thrillRide/frame.ts';
import type { ThrillRide } from '../../src/world/thrillRide/ThrillRide.ts';

export function flumeOnFoot(world: HeadlessPark['world'], ride: ThrillRide, place: RidePlace, say: (ok: boolean, what: string) => void): void {
  const { physics } = world;
  let her!: RealPlayer;
  let player!: RealPlayer['player'];
  /** A child of her own, sat in a wheelchair or not, and drawn this much of her size. */
  const come = (wheelchair: boolean, size: number): void => {
    if (player) {
      if (player.riding) player.letGo();
      her.teleportTo(0, 0, 0);
    }
    gameStore.setWheelchair(wheelchair);
    her = quietly(() => new RealPlayer(physics, 0, 0));
    player = her.player;
    player.model.root.scale.multiplyScalar(size);
    ride.attachPlayer(player);
  };
  come(false, 1);
  const d = new Vector3();
  const w = new Vector3();
  const pose = { position: new Vector3(), turn: new Quaternion() };
  let elapsed = 0;
  let fps = 60;
  const at = (): Vector3 => place.design(player.position, d);
  const roundAt = (): { s: number; off: number } => {
    const p = at();
    let best = { s: 0, off: Infinity };
    for (const c of FLUME_CIRCUIT) {
      const off = Math.hypot(p.x - c.p[0], p.y - FLUME_FLOOR - c.p[1], p.z - c.p[2]);
      if (off < best.off) best = { s: c.s, off };
    }
    return best;
  };
  /** A frame of the game: hers, the ride's, the world's. `to` is a designed place to push towards. */
  const frame = (to: { x: number; z: number } | null, jump = false): void => {
    const dt = 1 / fps;
    elapsed += dt;
    if (to) place.world({ x: to.x, y: at().y, z: to.z }, w);
    her.push(dt, to ? w.x - player.position.x : 0, to ? w.z - player.position.z : 0, false, jump);
    ride.update({ dt, elapsed, frame: Math.round(elapsed * fps) } as never);
    physics.step(dt);
  };
  const put = (x: number, y: number, z: number): void => {
    if (player.riding) player.letGo();
    place.world({ x, y, z }, w);
    her.teleportTo(w.x, w.y, w.z);
  };
  const putRound = (s: number): void => {
    FLUME_WAY.poseAt(s, pose);
    put(pose.position.x, pose.position.y + FLUME_FLOOR, pose.position.z);
  };
  const supported = (): boolean => her.insides.body.supported;
  const found = (): boolean => gameStore.get().collection[FLUME_SLIDE_SECRET]?.discovered === true;

  // ---- under it and beside it (Jim, 27 Dec 2026: "stand under the log flume slice and jump - it will teleport to sliding on it")
  const KID = { radius: PLAYER_RADIUS, height: KID_HEIGHT };
  const taken: string[] = [];
  let jumps = 0;
  let noRoom = 0;
  let lowest = Infinity;
  /** One jump from the lawn, `beside` metres out from the trough's middle: she goes up and comes down, and that is all. */
  const jumpUnder = (c: (typeof FLUME_CIRCUIT)[number], beside: number, how: 'standing' | 'running' | 'hopping' | 'off a trampoline', look: string): boolean => {
    const x = c.p[0] + c.t[2] * beside;
    const z = c.p[2] - c.t[0] * beside;
    place.world({ x, y: 0, z }, w);
    const ground = terrainHeight(w.x, w.z);
    if (!physics.standsClear(KID, w.x, ground + 0.03, w.z, { people: false } as never)) {
      return false;
    }
    if (player.riding) player.letGo();
    her.teleportTo(w.x, ground, w.z);
    const from = at().clone();
    lowest = Math.min(lowest, c.p[1] + FLUME_FLOOR - from.y);
    ride.setLap(20);
    jumps += 1;
    const name = `${look}, ${how}, ${beside} m out, ${c.s.toFixed(0)} m round, ${fps} fps`;
    const on = how === 'running' || how === 'hopping' ? { x: c.t[0], z: c.t[2] } : null;
    const last = player.position.clone();
    for (let k = 0; k < fps * 1.3; k += 1) {
      const logs = [0, 1, 2].map((log) => ride.alongOf(log));
      if (how === 'off a trampoline' && k === 2) player.launch(17);
      const p = at();
      frame(on ? { x: p.x + on.x, z: p.z + on.z } : null, how !== 'off a trampoline' && supported() && (how === 'hopping' || k === 2));
      const moved = player.position.distanceTo(last);
      last.copy(player.position);
      const wrong = player.riding
        ? 'the fall took her'
        : moved > Math.max(0.7, 24 / fps) // a step up, or as fast as she ever goes
          ? `she was moved ${moved.toFixed(1)} m in a frame`
          : !on && Math.hypot(at().x - from.x, at().z - from.z) > 0.6
            ? 'she came down somewhere else'
            : found()
              ? 'she was given the secret'
              : // Every log waits for whoever is in the water: none moving is one waiting for her. (Out on the lawn: running, she may have hopped into the pool.)
                !on && logs.every((was, log) => ride.alongOf(log) === was)
                ? 'the logs stopped'
                : null;
      if (wrong) {
        taken.push(`${name}: ${wrong}`);
        break;
      }
    }
    return true;
  };
  for (const [look, size] of [['small', 0.85], ['tall', 1.15]] as const) {
    come(false, size);
    let turn = 0;
    for (let s = 0; s < FLUME_LENGTH; s += 1) {
      const c = FLUME_CIRCUIT[Math.round(s / FLUME_CIRCUIT[1]!.s) % FLUME_CIRCUIT.length]!;
      const onFall = s > FLUME_MARKS.lip - 1 && s < FLUME_MARKS.splash - 3;
      for (const how of ['standing', 'running', 'hopping', 'off a trampoline'] as const) {
        // Under the fall, every way at every rate; elsewhere they take turns.
        for (const rate of onFall ? [60, 120, 30] : [[60, 120, 30][turn % 3]!]) {
          fps = rate;
          // Where it runs too low to stand under, up against its sides.
          const beside = c.p[1] < 2 ? [2, -2][turn % 2]! : [0, 0.9, -0.9, 1.9, -1.9][turn % 5]!;
          // A trestle's foot there, or the trough itself: a little further out, on one side or the other.
          if (![onFall ? beside * 0.5 : beside, 2.6, -2.6].some((out) => jumpUnder(c, out, how, look))) noRoom += 1;
          turn += 1;
        }
      }
    }
  }
  fps = 60;
  come(false, 1);
  say(taken.length === 0 && jumps > 900, `jumping under it and beside it, ${jumps} jumps from under every metre of it (${noRoom} more places had no room to stand, most of them the pool; the lowest trough jumped under, ${lowest.toFixed(1)} m over her feet): she goes up and comes down, and no log waits for her${taken.length > 0 ? `; but ${taken.length} did not: ${taken.slice(0, 6).join('; ')}` : ''}`);

  // ---- in from the platform, up the lift and along the top, on her own feet, with the logs running
  const NEAREST = FLUME_LOG_HALF_LENGTH + 0.2;
  const walks: string[] = [];
  let longest = 0;
  for (const lap of [1, 12, 23, 34, 45, 56]) {
    put(3, FLUME_STATION.deckY, FLUME_STATION.edgeZ + 1);
    ride.setLap(lap);
    let t = 0;
    let still = 0;
    let got = { s: 0, t: 0 };
    const was = new Vector3();
    let struck = '';
    for (; t < 120 && !player.riding; t += 1 / fps) {
      const p = at();
      const { s, off } = roundAt();
      const inIt = off < 1.3;
      still = player.position.distanceTo(was) < 0.01 ? still + 1 : 0;
      was.copy(player.position);
      if (!inIt && t > 2 && still === 0 && p.y < FLUME_STATION.deckY - 0.5) {
        // Hopped out over the side: round to the platform again.
        put(3, FLUME_STATION.deckY, FLUME_STATION.edgeZ + 1);
        continue;
      }
      // Up against a log, or stood in one: over it, or out by one side and then the other.
      if (s > got.s + 1 || s < got.s - 1) got = { s, t };
      const stuckFor = Math.floor((t - got.t) / 2);
      if (inIt) FLUME_WAY.poseAt(s + 1.2, pose);
      if (stuckFor > 0) pose.position.add(new Vector3(stuckFor % 2 === 0 ? 3 : -3, 0, 0).applyQuaternion(pose.turn));
      const logsWere = [...Array(ride.trainCount).keys()].map((log) => ride.alongOf(log));
      frame(inIt ? { x: pose.position.x, z: pose.position.z } : { x: Math.max(p.x, 3), z: FLUME_STATION_LANE }, still > 12 || (stuckFor > 0 && supported()));
      if (!inIt || player.riding) continue;
      for (let log = 0; log < ride.trainCount; log += 1) {
        const behind = (((s - ride.alongOf(log)) % FLUME_LENGTH) + FLUME_LENGTH) % FLUME_LENGTH;
        // Only a log that comes up behind her: one in front she may climb on, and one waiting she may step off in front of.
        if (ride.alongOf(log) !== logsWere[log] && behind > 1 && behind < NEAREST) struck ||= `a log came within ${behind.toFixed(1)} m behind her ${s.toFixed(0)} m round`;
      }
    }
    longest = Math.max(longest, t);
    if (struck) walks.push(`with a log ${lap} s out, ${struck}`);
    if (!player.riding) walks.push(`with a log ${lap} s out, she got only ${roundAt().s.toFixed(0)} m round, at ${at().toArray().map((n) => n.toFixed(1)).join(', ')}`);
  }
  say(walks.length === 0, `in off the platform she walks the channel, up the lift and to the fall, in ${longest.toFixed(0)} s at most, whatever the logs are doing, and none runs into her${walks.length > 0 ? `: ${walks.join('; ')}` : ''}`);

  // ---- down the fall
  const looks: [string, boolean, number][] = [['as she is', false, 1], ['small', false, 0.85], ['tall', false, 1.15], ['in her wheelchair', true, 1]];
  const slides: string[] = [];
  let slowest = Infinity;
  let quickest = 0;
  let furthest = 0;
  let count = 0;
  for (const [look, wheelchair, size] of looks) {
    come(wheelchair, size);
    for (const rate of [60, 120, 30]) {
      fps = rate;
      for (const how of ['walking', 'hopping', 'standing on it'] as const) {
        const name = `${look}, ${how}, ${rate} fps`;
        ride.setLap(20);
        if (how === 'standing on it') putRound(FLUME_MARKS.lip + 6);
        else putRound(FLUME_MARKS.lip - 4);
        for (let t = 0; t < 4 && !player.riding; t += 1 / fps) frame(how === 'standing on it' ? null : { x: at().x - 2, z: -3 }, how === 'hopping' && supported());
        count += 1;
        if (!player.riding) {
          slides.push(`${name}: the fall never took her, at ${at().toArray().map((n) => n.toFixed(1)).join(', ')}`);
          continue;
        }
        let most = 0;
        let t = 0;
        let last = player.position.clone();
        let leap = 0;
        for (; t < 12 && player.riding; t += 1 / fps) {
          frame(null);
          const went = player.position.distanceTo(last) * fps;
          last = player.position.clone();
          if (t > 0.35 && player.riding) {
            most = Math.max(most, went);
            leap = Math.max(leap, went);
          }
        }
        for (let k = 0; k < fps; k += 1) frame(null);
        const p = at();
        if (player.riding || !inPool(p.x, p.z) || Math.abs(p.y - FLUME_WATER - FLUME_FLOOR) > 0.1) slides.push(`${name}: she ended at ${p.toArray().map((n) => n.toFixed(2)).join(', ')}${player.riding ? ', still sliding' : ''}`);
        if (most < 9 || most > 17) slides.push(`${name}: she went ${most.toFixed(1)} m/s at most`);
        [slowest, quickest, furthest] = [Math.min(slowest, most), Math.max(quickest, most), Math.min(furthest, p.x)];
        // Up, and out over the pool's wall, by hopping.
        for (let k = 0; k < 6 * fps && inPool(at().x, at().z); k += 1) frame({ x: at().x, z: -30 }, supported());
        if (inPool(at().x, at().z)) slides.push(`${name}: and could not hop out of the pool`);
      }
    }
  }
  fps = 60;
  come(false, 1);
  say(slides.length === 0, `on foot she slides down the fall into the pool, gets up in it and hops out: ${count} ways, ${slowest.toFixed(1)} to ${quickest.toFixed(1)} m/s at the fastest, as far as x ${furthest.toFixed(1)}${slides.length > 0 ? `; ${slides.slice(0, 8).join('; ')}` : ''}`);

  // ---- up from the pool
  put(-2, FLUME_WATER + FLUME_FLOOR, -3);
  let highest = 0;
  for (let t = 0; t < 12; t += 1 / fps) {
    frame({ x: 10, z: -3 }, !player.riding && supported());
    highest = Math.max(highest, at().y);
  }
  say(highest < FLUME_WATER + 2, `she cannot run up it from the pool: ${highest.toFixed(1)} m up at most, and down again`);

  // ---- hopping about in the pool, with a log coming to the fall
  put(-6, FLUME_WATER + FLUME_FLOOR, 0);
  ride.setLap(20);
  let creeping = 0;
  for (let t = 0; t < 40; t += 1 / fps) {
    const logs = [...Array(ride.trainCount).keys()].map((log) => ride.alongOf(log));
    frame(null, supported());
    for (const [log, was] of logs.entries()) if (was > FLUME_MARKS.lip && was < FLUME_MARKS.poolOut && ride.alongOf(log) !== was && t > 1) creeping += 1;
  }
  say(creeping === 0, `and with her hopping about in the pool for 40 s, no log comes down on her${creeping > 0 ? `, but one moved on the fall or in the pool in ${creeping} frames` : ''}`);

  // ---- never for good
  const trapped: string[] = [];
  for (let s = 0; s < FLUME_LENGTH; s += 7) {
    ride.setLap(20);
    putRound(s);
    for (let t = 0; t < 40; t += 1 / fps) {
      const p = at();
      if (!player.riding && roundAt().off > 1.6 && !inPool(p.x, p.z)) break;
      // Out to the side, hopping, away from the middle of the way there.
      const c = FLUME_CIRCUIT[Math.round(roundAt().s / FLUME_CIRCUIT[1]!.s) % FLUME_CIRCUIT.length]!;
      frame({ x: p.x - c.t[2] * 3, z: p.z + c.t[0] * 3 }, !player.riding && supported());
    }
    const p = at();
    if (player.riding || roundAt().off <= 1.6 || inPool(p.x, p.z)) trapped.push(`${s} m round, still at ${p.toArray().map((n) => n.toFixed(1)).join(', ')}`);
  }
  say(trapped.length === 0, `and from every 7 m of it she can hop out${trapped.length > 0 ? `, but not from ${trapped.join('; ')}` : ''}`);

  // ---- the secret
  const forget = (): void => {
    const { collection } = gameStore.get();
    delete (collection as Record<string, unknown>)[FLUME_SLIDE_SECRET];
  };
  const told: string[] = [];
  const stop = gameStore.onCollect((id) => void told.push(id));
  forget();
  put(3, FLUME_STATION.deckY, FLUME_STATION.edgeZ + 1);
  ride.requestBoard();
  for (let t = 0; t < 120 && player.riding; t += 1 / 30) frame(null);
  const inALog = found();
  put(-2, FLUME_WATER + FLUME_FLOOR, -3);
  for (let t = 0; t < 6; t += 1 / fps) frame({ x: 10, z: -3 }, !player.riding && supported());
  const fromBelow = found();
  for (let go = 0; go < 2; go += 1) {
    putRound(FLUME_MARKS.lip - 3);
    for (let t = 0; t < 10 && !(t > 3 && !player.riding); t += 1 / fps) frame(player.riding ? null : { x: at().x - 2, z: -3 });
  }
  stop();
  const cards = told.filter((id) => id === FLUME_SLIDE_SECRET).length;
  say(SECRETS.some((secret) => secret.id === FLUME_SLIDE_SECRET) && !inALog && !fromBelow && found() && cards === 1, `the secret is for the whole fall, on foot, once: in a log ${inALog}, from the foot of it ${fromBelow}, then down it twice ${found()}, told ${cards} time(s)`);
}
