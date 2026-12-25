# Fireworks (#1043), PR #1053

- Picnic area: `src/world/fireworks/site.ts` finds a lawn at build (as the balloon does); all 16 parks take the full five-table layout, nothing re-solved.
- Show: `FireworksShow.ts` plays `programme.ts`; cameras in `shots.ts`; sparks are one instanced draw in `sparks.ts`; crowd in `WatchingCrowd.ts`.
- `world.fireworks.skipTo(seconds)` jumps the show, for screenshots.
- A posture writes the root's Euler angles, so the crowd puts each root's quaternion back after it (children were upside down on some lawns).
