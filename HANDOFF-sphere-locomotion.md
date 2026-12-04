# Handoff: locomotion on the sphere, re-ported (supersedes #621)

**Model: Opus 5.5.** A replacement runs the same model.
**Branch** `eng/sphere-locomotion-2`, from `origin/main` b4b8b4be.
**Worktree** `.claude/worktrees/sphere-locomotion-2`. Node 26:
`export PATH=$HOME/.local/share/fnm/node-versions/v26.14.0/installation/bin:$PATH`.

Jim approved re-porting #621 on 4 Dec 2026, for #832 (leaning colliders need
her airborne motion to follow the local up). #621's branch is
`eng/sphere-locomotion`; its handoff there has the history. This is a re-port,
not a merge: Player.ts has changed 31 times since.

## Coordination

- #832 engineer `a949256f305b678e5` (asked for this). Slice 3 (collider kinds) is theirs, not mine.
- #820 engineer `a44b39a2ce66c340a` (`fix/bridge-abutment-slot`): carry guard in
  `resolveMovement`, and `riseUnder` gains a `radius` param. Rebase when it merges.
- #826 (`fix/riders-walled-off`) brings `Player.resolveMove`, the one resolve owner. Rebase when it merges.

## Design on today's main (decided, with reasons)

Main already carries her flight at constant planet radius while she moves in
plan (#643, `followSample` -> `carryReference`). Gravity and the rise are still
world-y (`riseUnder`: `y += v*dt`), so a hop at the rim reaches `cos θ` of its
height, and has no sideways half.

- **Order kept as main's**: gravity and the rise stay in the airborne branch,
  after the jump press, so the jump frame and every guard timed off it are
  unchanged. #621 moved gravity before the walk resolve (one frame of take-off
  latency); not done here, because main's auto-hop/step guards are judged
  "from where she will meet the face" and a frame's delay moves that.
- **The lift's sideways half gets its own resolve**, in the airborne branch,
  right before the rise: `u.xz * d`, `d = v*dt`, through the same resolve owner,
  so nothing moves her in x/z except `resolveMovement`. Skipped when it is zero
  (indoors, flat sim, the origin), so interiors are bit-identical to main.
- **The rise is `riseInColumn(d)`**: the y that puts her `d` further from the
  planet's centre in the column she ended in. NOT `u.y * d`: the carry has
  already held her radius over the sideways move, so `y += u.y*d` after it gains
  only `d*cos²θ` (half the hop at the rim). Unblocked, sideways-then-column-rise
  lands exactly on `P + u*d`.
- Landing: `altitudeAbove <= 0`; `landingCorrection` gives back the overshoot's
  sideways part on the next frame's walk resolve (subtracted from the read-back).
- Walk metric: `chartStep` before the walk resolve, `realStep` on the read-back.

## Status

- [ ] gravity.ts owner + unit tests
- [ ] SimPlayer (playerSim.mts)
- [ ] check:radial-hop, check:walk-metric (baseline red on main first)
- [ ] Player.ts
- [ ] NpcCharacter.ts + a direct NPC measure
- [ ] mutation table
- [ ] parks / procgen / solids / hop-clearance / wall-tunnelling / deck-fallthrough (to the rim)
- [ ] frame cost
- [ ] PR, preview, close #621
