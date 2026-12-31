# Working on this repo

Read this before you touch anything. It is short on purpose.

## Velocity first: ship, then fix forward

Jim, 19 December 2026, after a batch he had approved sat unmerged for days
behind red checks: *"Approved doesn't mean sit on it for days"*, and *"we need
to merge and backfix — although if nobody reports a bug we don't care."*

**Getting work in front of players matters more than catching minor bugs
before it ships.** This section outranks everything below that asks for more
checking before a release. Where they disagree, this one wins.

**Checking is still good.** Jim, the same day: *"checking is good, but we can
launch with minor issues."* Every check still runs in CI on every PR, and its
reds still get fixed. A minor issue just doesn't hold up the launch.

- **Once Jim approves something, it is live within the hour.** Merge it. If CI
  is red only on checks that don't stop the game playing, merge past them
  (`gh pr merge --squash --admin --match-head-commit <sha>`) and fix forward in
  a follow-up PR. Don't hold a release for a red check, a re-solve or "one more
  fix".
- **Done means it plays right**, not that every check is green. Watch it play
  once (a headless boot of the preview is enough), then ship.
- **Minor bugs get fixed when somebody reports them.** If nobody has noticed a
  bug in play, it isn't worth a delay. Players finding bugs and Jim reporting
  them is the plan, not a failure.
- **Local checking is targeted.** Run the checks your change touches and let
  CI run the rest. Don't run the full `check` chain or `test:procgen` locally
  before every push, and don't let local checking hold a PR back.
- **Follow-ups still get done.** A red `main` gets its follow-up PR straight
  away, as ordinary work, not as a halt on everything else.
- **Only a fault that breaks play waits:** she can't move or gets stuck for
  good, the park won't load, a save is lost, or the update path breaks. Fix
  those before merging.

## The player is not a ghost

**Anything a child can see, she must not be able to walk through.** Tables,
benches, planters, sheds, pavilions, walls, crates — if it is drawn, it is
solid, unless there is a stated reason it is not.

This has been reported four separate times in one day: the banquet tables, the
roof pavilion, the planters, the benches. Every time the cause was the same —
scenery built with no collider at all — and every time it was a father walking
his six-year-old's park and finding her strolling through the furniture.

**When you add something to the world, give it a collider in the same commit.**
Two things to get right, both learned the hard way:

- **A solid has its real top.** A knee-high prop is solid to feet on the floor
  and air to feet mid-jump because its collider is made from its drawing
  (`Physics.solid`), with the height it is drawn at — never a taller stand-in.
  `hotel/place.ts` is the precedent.
- **A mesh collider is a shell round a hollow middle, and a mover inside one
  is never pushed out.** (A box or a hull is filled: nobody is inside one.) A
  child who gets inside a closed shell is stuck for good — this nearly shipped
  on the banquet. Either the inside is
  genuinely enterable *and leavable*, or it must be unreachable.

**Bushes are the stated exception.** Jim, 26 December 2026: *"I think bushes
shouldn't be completely blocking - it should be possible to push through them,
with only a little collider at the very centre of each bush."* So a bush's only
solid is a thin stem (`Scenery.ts`'s `bushStem`; the smallest have none), and
its leaves slow her a little and give way (`world/SoftBushes.ts`).
`check:soft-bushes` holds it to that. Only the park's bushes: trees, hedges,
topiary, planters and the park's edge are as solid as ever, and nothing may
count on a bush to keep a child off something. The thing itself must be solid.

And the thing solidity must never cost: `keepOutsFor` is the single owner of
where a child has to be able to stand. A new collider must not block a doorway,
a ride's stand spot, or a seat she is invited to sit in. **Prove that with a
reachability instrument, and run a control on the instrument first** — two
agents got clean, decisive, entirely wrong answers from flood fills that were
measuring the wrong thing, and only the control caught it.

**Castle props were once exempt from all of this**, because indoor collision is
height-blind and a collider on one deck blocked that square metre on every
deck. That exemption is dead: since #377/#380 the floors are disjoint spaces
**279 m apart**, and a collider in one blocks *nothing* in the others —
measured, 0 of 21250 swept points. If you meet a comment still claiming
otherwise, it is stale; correct it where you find it.

## Use real physics where possible

Jim, 26 December 2026: *"add to our style guide to use real physics where
possible"*, just after finding that the hot air balloon slid along a path worked
out in advance, with its bob drawn on by a sine and its flame on a timer.

**If a thing moves because of weight, lift, wind, water, a push or a bump, let
the physics engine move it** (`src/physics/`, Rapier): forces and momentum on a
body, not a curve it is placed along. Then what is drawn shows the real state:
the burner is lit because the air is being heated, never because a clock says so.

- **Something has to steer it? Steer it as the real thing is steered.** The
  balloon's shape is the pattern: waypoints to aim for, and a very basic pilot
  that only turns the burner on and off.
- **It still has to work every time.** A ride always comes home, and nobody is
  left stuck. Prove that by running it many times, not by scripting the path.
- **Scripted is for where physics cannot do the job**: a camera move, a cartwheel,
  a menu. If you script something that has weight, say why in a comment beside it.
- It lives inside the frame budget like everything else (see "The frame-rate
  target is 120 fps"), and runs at the physics world's own fixed step.

This is for new work and for things already being changed. It is not a licence to
go round rebuilding rides nobody asked about.

## Don't spoil fun or exploration

Jim, 12 December 2026: *"not to spoil fun or exploration — if somewhere is
physically reachable, the default is just to let the character reach it."*

If she can physically get somewhere, let her. That covers climbing the slide
the wrong way, hopping a knee-high fence, and dropping off the slide onto the
castle's roof. Don't add invisible walls, teleports or special rules to keep
her out of a place. If a check reports a newly reachable place, that's a
feature, not a fault.

Only two things still need fixing:
- **A trap:** a place she can get into but can't get out of. Give it a way out.
- **Standing on air:** a collider that doesn't match what's drawn. Make the
  collider match the drawing.

Anything that would stop her reaching a place needs Jim's say-so first.

## The one rule that keeps costing us work

**Never work in the shared checkout at `/Users/jim/dev/landOfGoodPlaces`.**

Many agents run at once on this project. On 27 July two agents wrote to that
directory at the same time: one left half-finished edits across five files,
which broke `tsc` for the other, who had to move its work out and restore the
tree by hand. Separately, an over-broad `git add -A` there swept an agent's
unfinished CSS onto `main`.

So, always:

```
git worktree add .claude/worktrees/<your-task-name> -b <your-branch> origin/main
```

Work there. Remove the worktree when you are done. If you find the shared
checkout on someone else's branch or carrying someone else's uncommitted
edits, **leave it exactly as you found it** — that is somebody's live work.

Then, in your new worktree:

```
pnpm install --frozen-lockfile
```

**This project is on pnpm** (pinned by `packageManager` in `package.json` —
do not run `npm`, which would write a `package-lock.json` nobody wants). Use
`pnpm run <script>` where you would have typed `npm run`. For `npx`, the
replacement depends on whether the tool is a dependency: `pnpm exec <tool>`
runs one that **is** installed (`vite`, `tsc`, `playwright-core`), and
`pnpm dlx <tool>` fetches one that is **not** (`wrangler`). `npx` did both,
so it never made you choose; `pnpm exec` on an undeclared tool just fails.

**Do not symlink another worktree's `node_modules`.** That trick is written
down in several older handoffs, and it made sense when a fresh worktree meant
a full 178 MB install: it also meant remembering to unlink before
`git worktree remove`, or the remove followed the link and deleted the copy
the other worktree was still using. pnpm makes it pointless — packages are
hardlinked from one content-addressable store at
`~/Library/pnpm/store`, so a second worktree's `node_modules` costs a few MB
of symlinks rather than another full copy, and `pnpm install` in a fresh
worktree takes seconds. Just run the install.

### Just type `pnpm`. It picks its own version.

**Do not hunt for a "correct" pnpm binary and do not hard-code a path.** Any
pnpm 10 or newer reads `packageManager` from `package.json` and *re-executes
itself as the pinned version*, downloading it if need be
(`manage-package-manager-versions`, on by default since pnpm 10). That is
per-project and per-directory, so this repo's `pnpm@12.1.0` and some other
repo's `pnpm@10.x` both come out right from the same shell. It is also the
mechanism the pnpm maintainers offer **in place of corepack**, which matters
here because **corepack was removed from Node.js in v25** and Jim is on 25.6.1
— `corepack: not found` is expected, not a fault, and installing it standalone
would be walking backwards.

The version you *invoke* is therefore near enough irrelevant; only the version
that ends up running matters. Check the latter, never the former:

```
pnpm exec node -e "console.log(process.env.npm_config_user_agent)"
```

`pnpm --version` is a lie for this purpose — it is a fast path that prints the
launcher's own version without ever consulting the pin.

**The broken shim, and how to recognise it.** Two agents lost time to this on
30 Aug. pnpm 12 ships as a native binary that a postinstall script writes over
a placeholder file; a pnpm launcher too old to run that build step downloads
pnpm 12 and leaves the placeholder in place. Exec'ing it feeds English prose to
`/bin/sh`:

```
.../Library/pnpm/store/v11/links/@/pnpm/12.1.0/<hash>/.../pnpm: line 4:
  syntax error near unexpected token `)'
```

That is not a corrupt store and not a repo problem — it means **the first
`pnpm` on your `PATH` is too old**. Fix it by upgrading that launcher
(`npm install -g pnpm@latest`), not by reaching past it to another binary.
`/opt/homebrew/bin/pnpm` is a workaround, not the answer, and it is **not**
12.1.0 — it is 11.20.0 that self-switches to 12.1.0, which is exactly what
yours should be doing too.

### Clear out as soon as you are done with it

Jim, 31 December 2026, after 535 leftover worktrees had filled this Mac's
926 GB disk to the last 140 MB and builds were failing for everyone: *"a
standing instruction to all agents to clear out old worktrees etc as soon as
they are no longer needed"*. So, as part of finishing, not some day:

- **Your worktree goes the moment its PR is merged, or its branch is dropped or
  only kept for later.** Push first, then `git worktree remove <path>` (without
  `--force`: if it refuses, something in there is not on GitHub yet, so look).
  The branch stays; anyone can check it out again in seconds.
- **One worktree per task.** Extra ones for a comparison, an old commit or a
  build to look at go the same hour, with their server stopped by PID.
- **Your scratch goes too:** copied `dist` folders, screenshots, recordings,
  browser profiles, unpacked downloads, in the scratchpad and in the temporary
  folder. Test scripts remove what they make, also when they fail.
- **A worktree that is no longer useful does not stay on the disk.** "It might
  come in handy" is not a use: the branch keeps the work, the folder does not.
- **Engineers clear their own.** Another agent's worktree is not yours to
  delete: tell the Overseer.
- **The Overseer clears everything this project owns, without asking.** Jim, the
  same day: *"so long as it is owned by logp it is your job to automomously
  clean it up"*. That is all worktrees, scratch, old builds, test browsers'
  leftovers and Chrome's temporary copies. Before deleting: nobody is using it
  (no process in it, not touched today), and anything not on GitHub is saved
  first, commits as a branch, unfinished edits and new files as a small patch
  and archive in `.claude/old-work-backup/<name>/`.
- **Not ours, so never without Jim's word:** his own files, his other projects
  and their worktrees, Docker, his apps.
- **When:** `df -h /System/Volumes/Data` and `git worktree list` when starting a
  batch of work and after each release. What was just released goes at once;
  the list should be about as long as the list of work in progress. Never wait
  for the disk to be short.

## Who does what

Five roles. You are told which one you are; if you were not told, you are an
Engineer.

### Engineer

**Default model: Fable 5.1, with ultracode on.** Picks up a GitHub issue,
implements it, ships a PR. Jim, 13 October 2026: *"Fable can do all work
except where better delegated to Opus 5.5"* — so every role below runs on
Fable unless a stage is genuinely better on Opus 5.5 (cheap mechanical work:
running a check, a rename, a fan-out that needs no judgement). This replaced
the earlier "default to Opus" standing rule the same day.

- **One engineer per ticket, always. Run as many at once as there are
  tickets ready** — engineers are the unit that scales here, and they only
  collide if two are put on the same issue.
- Verify your work **in a real browser** if one is available to you — see
  "The browser" below for who owns it and how to ask. If no browser is
  available, build-verify and list in the PR exactly what needs visual QA.
- **Close every browser instance you opened and kill your own dev server by
  PID when you finish.** A browser left open is the next agent's blocked
  turn.
- Need a 3D asset you cannot make from primitives? **Request it from the 3D
  Artist** rather than modelling it inline — see ART_DIRECTION.md for when
  something has to be authored geometry rather than procedural. **A character
  or creature always is** — see "Characters are modelled in Sculta". The
  Artist works in Sculta, never Blender.

### 3D Artist

Produces assets for Engineers, **in Sculta. Never in Blender:** not as a
fallback, not for one small piece, and not because an older script, handoff,
doc or section of this file says Blender.

Jim, 17 December 2026: *"use sculta, not blender"*. Jim, 21 December, after
finding four more assets made in Blender: *"write to use sculpta in
claude.md, not blender, and don't fallback to blender"*. The first ruling
lived only in a conversation. When that conversation was summarised, the rule
was lost, and the next Artists were briefed from this file, which still said
Blender. That is how the pets, their clothes, the glasses and the balloon
basket were all built in Blender in the four days after he had asked for
Sculta.

- **The tool:** Sculta, the free and open-source modeller from
  `wrong-nebula/sculta` (it was called Forma until it was renamed). Run it as
  `pnpm dlx sculta-3d@0.4.7`. It is not in `package.json` and has no MCP.
  **Never use sculta.org**, a paid site that the authors do not run.
- **The pattern:**
  - The source is `art/sculta/<asset>.sculta`.
  - Its numbers are written from the game's own owners into
    `art/sculta/<asset>_constants.sculta` by `scripts/build-<asset>.mts`.
  - That same script runs Sculta, measures the GLB and packs it.

  `scripts/build-cruiser-car.mts` is the worked example. The face paints, the
  railway track, the welcome sign and the Ferris kiosk all follow it.
- **Any number of Artists can work at once.** Each run is its own process.
- **If Sculta cannot do something, stop and say so.** Report exactly what it
  could not do, and let Jim decide. Do not reach for Blender, and do not fall
  back to primitives in code for a character.
- **The Blender assets that already exist stay exactly as they are.** Jim,
  21 December: *"don't remake, keep the files as they are"*. This covers
  `art/blend/*.py`, the `blend:*` and `render:*` scripts, and the GLBs they
  built. Leave them alone, and never take them as the precedent for
  something new. If an asset made in Blender needs to change, ask Jim; do
  not open Blender.
- **Do not use the `mcp__blender__*` tools or the Blender CLI** for anything
  in this project.

Two more rules for every asset:

- **Every script reads shared constants from one owner; never copy a number
  between scripts.** The bridge's build script read them properly while its
  render script hand-copied them and drifted, so the committed renders were
  of a different bridge than the branch built.
- Inspect before you change anything, respect existing names and structure,
  and never destructively modify an object without asking. Follow
  ART_DIRECTION.md and record what you produced in ASSET_MANIFEST.md.

### Overseer

Allocates the browser and the Artist, decides who works on what, and merges.

- **Runs a loop that checks on every other agent every 10 minutes, and
  restarts any that have terminated or are deeply stuck.** Agents die
  without warning here — a dropped connection, a killed session — and the
  handoff file on their branch is what a restart picks up from. Unwatched,
  a dead agent looks exactly like a slow one.
- Merges PRs. Nobody merges their own work.
- **Sizes the fleet to demand — spawns and retires agents without asking.**
  Jim, 29 August 2026: *"Manage the number of artists and spawn and retire
  Opus5 agents to match demand."* Standing authority, not a per-case
  approval. If three tickets are ready, run three engineers; if the asset
  queue is long, run several headless Artists; when a workstream is done,
  retire its agent rather than leaving it idle. Default to Fable 5.1; Opus
  5.5 only where it is the better fit (see the Engineer's default above).
- Speaks to Jim only as set out in "The Overseer stays silent" below.

### Reviewer

Reviews a PR someone else raised (see "PRs" below for how many per PR).
`gh pr review --request-changes` will be refused — every agent commits as
the same GitHub user, so GitHub thinks you are reviewing your own PR. Post
the review as a comment instead and **state the verdict plainly in the
first line** ("Verdict: changes requested"). The Overseer reads the text,
not the review state.

### QA

Signs off the routine per QA-PLAYBOOK.md; escalates anything ambiguous to
the Overseer rather than signing it off.

## Committing

- **Commit after every meaningful edit, and push.** Not every coherent chunk,
  not every compiling milestone — every edit that would be annoying to redo. A
  commit is cheap; re-deriving a change you already reasoned your way to is not.
- **Push, don't just commit.** A local-only commit still dies with the
  worktree, and — just as costly — it is **invisible to the Overseer**, who
  watches pushed branches to tell a working agent from a dead one. On 29
  August an engineer committed diligently for 52 minutes without pushing and
  was chased as missing while it was in fact fine. Push after every commit.
- Do not save one big commit for the end. The API drops connections and an
  uncommitted branch dies with you. On 29 August 2026 three engineers were
  killed mid-response thirteen times in one morning by streaming failures
  alone; every one of them resumed without losing work, and the only reason
  is that their edits were already committed. The two that had nothing
  committed when they died had to start their step again.
- It does not matter that a commit is small, or that the branch history ends
  up long. Nobody has ever been harmed by a granular history on a feature
  branch; plenty of work has been lost to a tidy one that never got made.
- Never `git add -A` or `git add .`. Name the files you mean.
- `.claude/` is gitignored; worktree gitlinks must never reach `main`.

**Never `git stash` in this repo. The stash is shared by every worktree.**

It is a single stack on the common `.git`, not a per-worktree one, and with a
dozen agents working at once that makes it a shared mutable global with no
owner. On 3 September an agent ran `git stash -u` in its own clean worktree —
saving nothing, because there was nothing to save — and the `pop` that followed
pulled **another agent's uncommitted work** out of the stack and into its tree:
conflict markers in `Building.ts` and four other files. Nothing was lost only
because the conflict made git keep the entry rather than drop it.

Note how ordinary that looked. Stashing in a tree you have just verified clean
is the safest-feeling use of the command there is, and it is the one that goes
wrong here, because the danger is in what the *pop* finds rather than in what
the stash saved.

You do not need it. **Commit instead** — this file already tells you to commit
after every meaningful edit, and a commit on your own branch is private to your
worktree in the way a stash is not. To set work aside, commit it; to throw it
away, `git reset --hard HEAD` (which is also what cleaned up the incident). If
you find yourself reaching for a stash, what you actually want is a commit you
can amend later.

## `build` and `check` are different things

Jim, 30 August 2026: *"why would we EVER run tests on a deploy to start
with?"*, *"just make build not run checks"*, and *"this is very simple — build
and check are different things."*

- **`pnpm run build`** — `vite build`. Produces the artefact. **191 ms.**
- **`pnpm run check`** — the 47-step gate: `tsc --noEmit`, `typecheck:test`,
  and every `check:*`. **~16 minutes.**
- **`pnpm run test:procgen`** — the invariant suite. In **neither** of the
  above. See "Expanding the procedural generation".
- **`pnpm run check:all`** — all three, for a local pre-push sweep.

They used to be one script: `build` *was* the 47 checks followed by
`vite build`. So everything that wanted an artefact paid for the whole gate —
most damagingly the deploy, which re-ran 16 minutes of QA to publish a 191 ms
bundle, on a commit that had already passed those exact checks minutes
earlier. That duplication was not merely wasteful, **it was the 29 August
outage**: it pushed the deploy past `timeout-minutes`, and GitHub reports a
timeout as `cancelled`, so the site sat stale for hours with nothing red.

**Where they run:**

Every workflow that builds a park is **called from `ci.yml`**, and the two
required aggregators, `Checks` and `Procgen invariants`, are jobs in `ci.yml`
itself. They read the checked-in parks and start at once; the aggregators also
`need` the Parks validation (`parks.yml`), and the preview and deploy will not
run unless it succeeded. Never wait for anything by polling the API from
another workflow: eight pollers exhausted the installation's rate limit on 2
Oct 2026 (#705).

| script | workflow | required to merge? |
|---|---|---|
| `check` | `checks.yml`, called by `ci.yml` ("Checks") | **yes** |
| `test:procgen` | `procgen-invariants.yml`, called by `ci.yml` ("Procgen invariants") | **yes** |
| `true-site-size` | `start-size.yml` ("Start size") | **yes** |
| `check:coplanar` | `coplanar.yml` ("Coplanar faces") | not yet — needs adding |
| `check:swept-bus` | `swept-bus.yml` ("Swept bus") | not yet — needs adding |
| `build` | `deploy.yml`, `pr-preview.yml`, and `checks.yml` | — |

**All three required checks are load-bearing by *name*.** A required status check is
matched by the job's `name:`, so renaming a job or a workflow stops it gating
merges — and nothing goes red when that happens; PRs simply start passing
faster. If you rename any of them, update the branch protection in the same change
and read it back:

```
gh api repos/jimhigson/land-of-good-places/branches/main/protection
```

CI runs `check` and `test:procgen` on every PR. Locally, run the checks your
change touches and leave the rest to CI (see "Velocity first" at the top).
`build` exiting 0 tells you almost nothing: it means the bundle was produced,
not that anything is correct.

### Parks are checked in; you never solve one to run anything

Jim, 13 November 2026: *"how about if we checked in the result of the solve so
we don't have to do it every time?"* The solved parks live in `parks/`
and the game, the dev server, `build`, every check and `test:procgen` read them.
**You never need to solve a park to run the game or a check.** What keeps them
honest is `pnpm run validate:parks` (CI: "Park N still accepted", one seed a
runner): the current code hydrates each file and asks it every acceptance
measure, solving nothing.

**If `validate:parks` rejects a seed, run `pnpm run build:parks` and commit
what it changes in `parks/` with your change.** It re-solves only the seeds this
source rejects (minutes each) and keeps the rest untouched. Never hand-edit a
park file or its manifest line, and if `parks/` conflicts in a merge, take
main's (`git checkout origin/main -- parks/`) and run `build:parks`. Details:
`docs/design/PREBUILT-PARKS.md`, "Checked in".

## A check that never runs is worse than a check that fails

**If you touch the `check` chain in `package.json`, verify it by parsing the
`scripts` object — never by grepping the file.**

```
node -e "console.log(Object.keys(require('./package.json').scripts))"
```

On 29 August a rebase conflict on that chain (then still inside `build`) was
resolved with `--ours`, which took `main`'s whole chain and **silently dropped a new
`check:castle` step**. It looked resolved: the diff stat was clean, the file
parsed, and `grep check:castle` matched — because `check:castle-window` was
already there. The check would simply never have run, and a green build would
have said so proudly.

**Script names are prefixes of each other**, so grep is structurally unable to
answer this: `test:procgen` matches `test:procgen:watch` on `main` today.
Parse the object and look for the name you expect.

**Compare the step *sets*, not their size.** On 1 September a banquet rebase
swapped `check:stall-shape` out for `check:hall-solid` one for one — 53 steps
before, 53 after — and nobody noticed for a day. The count is what several of
us had been told to report, and a count cannot see a swap. Every step present
before must still be present, plus whatever your branch adds.

That one had a second sting worth knowing when you go looking: `git log -S` on
the step's name does **not** find the commit that removed it, because the
script *definition* keeps the string alive in the file. You have to walk
first-parent history and parse the chain at each commit. A check can be defined
and unrun, which is the quietest way for one to die.

**`rerere.enabled` is `true` in this repo, and it will replay a stale
resolution without telling you.** On 29 August an engineer rebasing a second
time had its *earlier* `build`-chain resolution replayed automatically — a
resolution recorded before `check:castle` existed, so it silently dropped a
step that had merged in between. It happened to match what was wanted that
time, which is luck rather than correctness.

So when a rebase touches the `build` chain, **rebuild the resolution
deterministically from `main`'s step list and insert your own step into it**,
rather than accepting what git hands back. Then parse and compare.

## Only fix bugs Jim knows about

Jim, 7 December 2026: *"no more bug fixes for bugs that I don't know about,
you are just inventing work nobody cares about."*

The work is what Jim has asked for: his tickets and what he says in
conversation. Nothing else. A check run on more seeds than CI runs, an audit,
a sweep or a reviewer's aside will always turn up more bugs, and each one looks
urgent. On 6 December one of them (a seed CI never runs, a walk into a stopped
carriage) got an engineer, a PR and two requests for his approval before he had
heard of it. He had never asked for any of it.

- **A bug found along the way gets a GitHub issue and one plain line to Jim**
  saying what a child would see and where. Nobody works on it until he says so.
- **Don't widen a ticket** to clear other bugs a check turns up, and don't fold
  them into someone else's PR.
- **The one exception is a red CI check** on `main` or on a PR you own (below).
  Fix that, and tell Jim in one line what broke.

## Red CI: fix forward, don't block on it

A red check on `main` gets fixed promptly, in a follow-up PR, as ordinary
work. It is never left red indefinitely, and never "someone else's problem".
But a red check is **not** a reason to hold back a release that plays right:
see "Velocity first" at the top. If a check turns out to measure something no
player would notice, say so in one line, and relax or delete it rather than
spending hours on it.

Flaky checks get fixed or deleted, not re-run until they pass. A check that
fails one run in five tells nobody anything.

"Check" here means a **CI** check. A check that fails only on seeds or sweeps
CI doesn't run is a bug Jim doesn't know about yet; see "Only fix bugs Jim
knows about" above.

## Building

CI runs `pnpm run check` and `pnpm run test:procgen` on every PR. Locally, run
`tsc` and the checks your change touches, and **check the exit codes** of
whatever you run. Never pipe one through `tail` or `head`: that masks the exit
code, and we once shipped a non-compiling branch to `main` that way.

`build` alone is a very weak signal now: it is `vite build`, which strips types
without consulting `tsc`, so it happily produces a bundle from code that does
not typecheck. `check` is the one that has an opinion.

TypeScript is strict with `exactOptionalPropertyTypes: true`: optional
properties must be **omitted**, never assigned `undefined`.

**TypeScript is 7.1, the native compiler, and the only TypeScript here**
(14 November 2026; `tsc --noEmit` went from ~8 s to ~1.3 s). It has no
JavaScript API: `import ts from 'typescript'` gets you `{ version }` and
nothing else. So the six checks that read code as a syntax tree
(`check:pow-operator`, `check:one-audio-context`, `check:flat-primitives`,
`check:cycle-tdz`, `check:procgen-boundary`, `check:client-no-solver`) parse
with oxc, through rolldown, the copy Vite already installs; `scripts/ts-ast.mts`
owns that, and says where its tree differs from TypeScript's. `rolldown` is
pinned to the exact version Vite resolves: move the pin when Vite moves.

### Use current runtimes; never an old-version-only flag

The checks and `scripts/*.mts` run **straight on Node** — no bundler, no
transpile step — so this repo tracks **current Node**, declared once in
**`.node-version`** at the repo root. That is the file `fnm` reads and the
file all seven CI workflows read (`node-version-file`). A shell that has not
switched — every agent shell here, and the cloud sandbox's older default —
gets there with one command, which needs no argument because it reads the
declaration:

```
fnm use --install-if-missing
```

**Nothing does this for you, so type it.** Measured: pnpm ignores
`.node-version` entirely and spawns scripts with whatever `node` is first on
`PATH`, so `pnpm run check` cannot fix its own runtime; and `fnm env
--use-on-cd`, which would switch on `cd`, is wired into `config.fish` only —
no zsh/bash rc mentions it, so **no agent shell has that hook at all**. (The
hook works fine non-interactively when it *is* installed; it simply isn't
here.) That is why `check:node` is the chain's first step and fails below the
floor — see #506. Modern Node runs TypeScript by
*stripping types*, with
no flags. So two rules, and they are not style preferences — a violation
either fails to run or only runs on a Node nobody should still be on:

- **Erasable syntax only** (`erasableSyntaxOnly` is on, so `tsc` enforces
  it). Everything that is not purely a type is banned: **parameter
  properties** (`constructor(private x: T)` → declare the field and assign
  `this.x = x`), `enum` (use a `const` object + a union type), `namespace`,
  TS-only `import =`/`export =`, and experimental decorators. These are not
  types, so type-stripping cannot erase them; they are also, uniformly, the
  *older* way to write the same thing.
- **Never add a flag that only exists on an old Node.**
  `--experimental-transform-types` was the tell here: it makes an old Node
  transpile the non-erasable syntax above, and **it was removed in Node 26**,
  so a script carrying it dies with `bad option` on the runtime we actually
  use. It is an anachronism. If code needs a transpile flag to run, the code
  is wrong (see the rule above), not the runtime. The same goes for any flag
  you reach for to paper over a new runtime rejecting old input: fix the
  input. When a sandbox's bundled tools are too old, install the current
  version rather than writing to the old one's quirks.

## Expanding the procedural generation

`test/procgen/invariants.ts` proves the generated park is placed sanely — no
wall crossing another wall or the railway, no tree through a tree, no lamp in
anything, every path lit, every doormat usable — across every
supported seed, each with its own `test/procgen/seed-N.test.ts`. **If you add to or change procgen, add or extend an invariant
in that file in the same PR.** It is one small function plus one line in the
list, and it then runs on every seed for free.

Two rules when you do: measure the park that was built, never the rules that
built it; and take thresholds from the game (`PLAYER_RADIUS`,
`TRACK_CLEARANCE`) rather than from the generator's own target.

**The game has exactly eight parks, seeds 0, 1, 5, 6, 10, 11, 13 and 15, and
every one must pass** (Jim, 25 Dec 2026: *"Let's reduce down to 8 parks to make
the build faster"*; before that, 24 Sep 2026: *"we only support seeds 0..15, no
others"*, which replaced the 2 Sep ruling that let a failing seed be swapped
out of a pool). The numbers are never reused or renumbered: saves remember
them, and a save on a retired seed moves to park 5. The seeds are
fixed — `SUPPORTED_PARK_SEEDS` in `src/world/prebuilt/parkFileName.ts` owns
them, `check:seed-pool` holds them to exactly those — so when one stops passing,
**fix the generator; never swap, skip or baseline the seed.** The default seed
every single-seed check measures is 5 (`CANONICAL_PARK_SEED`). **The
invariants themselves are never weakened**, for any seed.

`pnpm run test:procgen`. CI runs it on every PR. It complements `check:park`, which owns whether the park
*works*; this owns whether its furniture is *placed sanely*.

**A green build is not a green repo.** `test:procgen` is in **neither**
`pnpm run build` (which is just `vite build`) nor `pnpm run check` (the 47-step
chain) — it is its own suite, run by its own workflow. Both of those can exit 0
while every seed fails. CI runs both because they do not cover each other.
Locally, run the parts your change touches.

On 29 August a branch named an interior mesh `castle-wall-plate-0`, which
matched the pattern `parkFacts.ts` uses to find the castle's *exterior*
stonework. A slide-clearance invariant silently began measuring the wrong
mesh, `castleMasonryTopY` jumped 10.29 m → 14.83 m, and every seed failed —
while the check chain stayed honestly green, because it never ran the suite
that could see it.

## Procgen backtracks on collision, always

Jim, 22 August 2026, on the bridge planner clamping to a hard-coded minimum
width and shipping a known-too-close edge rather than finding a placement
that actually clears: **"the procgen should backtrack on collisions and make
some different decisions until it works - literally the same way the procgen
always works."** This is the standing rule for every generator in this
codebase, not a one-off fix for bridges: on a real collision, try a different
decision — a different width, position, or orientation, clearing a movable
obstacle the way pylon placement fells foliage, or as a last resort falling
back to a simpler alternative — never shrink to a floor and accept a result
that still doesn't clear. (One former example of "simpler alternative" is
dead: a level crossing instead of a bridge. Since 2 Sep 2026 every rail
crossing is a bridge and the ability to plan a level crossing does not
exist; a generator that cannot bridge backtracks further. Since 24 Sep 2026 a
seed can no longer "leave the pool" for failing: the supported seeds are the
game.)

**Because every feature generates step by step at the same time, not one
system finishing before the next starts, "backtrack" means checking the real
collision world as it stands at that moment, not just the two or three
obstacle classes a given generator happens to know about by name.** A
generator that only checks itself against a hand-picked obstacle list will
silently miss whatever a sibling system placed there — the exact shape of
issues #317 and #319. If a generator in this codebase does not yet backtrack
this way, that is a bug in the generator: refactor it until it does, rather
than documenting the gap as a known limitation.

## Parks are built at build time; the game carries no solver

Jim, 24 September 2026: *"procgen should be build-time and downloaded by the
game instead of done on the client that is playing"*, and *"there should be no
ability to build built into the game as delivered — seeds not downloadable is
an error."* Design and measurements: `docs/design/PREBUILT-PARKS.md`.

- **Every search and both backtracking drivers live in `procgen/`**, which is
  build-time Node code. **Nothing under `src/` may import `procgen/`** — not a
  value, not a type. `check:procgen-boundary` fails on the line;
  `check:client-no-solver` builds the bundle and fails if any string that
  exists only in `procgen/` is in it. Shared types and constants have one owner,
  in `src/`, and both sides import that.
- **The game reads each park's decisions from `/parks/<seed>.json`** (layout,
  routes, path graph, world-phase placements, bridge footprints — never
  meshes), checked in under `parks/`, shipped by `vite build`,
  precached by the service worker, and hydrated by `src/world/parkPlan.ts`,
  `src/world/worldPhase.ts` and `src/world/prebuilt/`. A seed with no usable
  file is `ParkUnavailable` and an on-screen error — **never** a solve.
- **Node tooling hydrates the checked-in parks too**; only scripts whose
  subject is the search itself (`builtParks.mts`' `SEARCH_SCRIPTS`) and
  `build:parks` solve, through the solver that
  `scripts/ts-extension-resolver-register.mjs` installs lazily into
  `src/world/prebuilt/solverPort.ts`. `check:prebuilt-park` proves a park
  hydrated from its file is byte-identical, by whole-park digest, to a fresh
  solve of the canonical seed.
- **The dev server serves the checked-in park files** (`scripts/lib/dev-parks.mjs`),
  stamped like `vite build`'s, at once. It never solves; a missing file is a
  500 naming the fix.
- **A `?seed=` that is not one of the eight is an error screen**, by design. There is no
  URL that makes the game solve.

## A check can pass without checking anything

Most of what cost us 5 August 2026 was one disease in different organs: **an
assertion reporting success about something it is not describing.** So: break
every check deliberately and watch it go red before you trust it green, and read
the failure message — it should carry real numbers, not `NaN` or `Infinity`.

**When a check stops covering something, it must say so on every run — and
you must confirm anyone can hear it.** `check:castle` prints that no prop is
measured yet; `everyProvenBridgeSiteKeepsItsBridge` prints how many crossings
its clause actually covers, including "asserts nothing" on the seeds where
that is true. A green line that implies cover it does not give is how the
next agent inherits a false belief.

**Write those notes to `process.stderr`, not `console.log`.** Vitest's default
reporter shows console output from **failing** tests only, so a coverage note
written the obvious way is invisible in exactly the case it exists for — a
passing run. It appears under `--reporter=verbose`, which nobody passes. Found
on 29 August by writing one, seeing nothing, and checking rather than
assuming. An announcement nobody can hear is the same disease as a check that
cannot fail, one layer out.

**A red-run transcript is a measurement, and measurements go stale.** When you
write "proved red, here is the output", **paste the geometry or input it was
proved against with it.** On 29 August a check was honestly proved red at 28
failures; an unrelated fix two commits later moved the geometry so the mutation
no longer reached the case, and the same command gave exit 0. The assertion was
still armed — arming it again needed the *old* geometry restored too — but a
replacement following the documented reproduction would have got a green run and
reasonably concluded the check had rotted. The number was right once, and
nothing announced when it stopped being.

- **A squash merge silently reverts branches that predate it.**
  `merge-base --is-ancestor` says *no* — the commits no longer exist under those
  hashes — so nothing warns you, and it shows up only as unexplained files in
  `git diff --stat origin/main..HEAD`. Five live branches carried a latent
  revert of #114. Dropping out of `git diff --name-only origin/main...HEAD`
  clears you only for files you never touched; for files you did touch, check
  your hunks are yours **and** that the other side's work is still in the file.
  **A rebase with no conflicts is not reassurance — that is the exact shape of a
  silent revert.**
- **A skipped test is not a passing test.** A static import of a seed-dependent
  module into `test/` loads `parkManifest.ts` before the seed is set and pins
  every seed to the default park: one failure and **76 silent skips**, where the
  tell was the *pass* count, not the fail count. Read facts from `ParkFacts` —
  `import type` is erased and safe.
- **Green can mean incapable of failing.** A helper wanting a `Vector3` was
  handed `[number, number]`; `.x` on a tuple is `undefined`, the arithmetic is
  `NaN`, and `NaN < x` is always false — so the running minimum stayed
  `Infinity` and the threshold never fired.
- **Quote the count off the screen, never the one you expected.** "All three
  tests fail" was reported while the terminal said `2 failed | 1 passed`.
- **Count the same thing a second way, and account for every difference.** A
  new check matched **57 of 93** flat discs and said nothing about the other
  36, because `-Math.PI / 2` parses as `(-Math.PI) / 2` — the minus binds to
  `Math.PI`, not to the division — so stripping the sign at the outer level
  matched every `Math.PI / 2` and no negative one. Among the 36 it could not
  see was `art/models/tapMarker.ts`, which `RADIAL-INVENTORY.md` ranks as the
  worst-felt defect in the game. **Nothing would have gone red**: the scan
  would simply have returned less, on a plausible-looking baseline, and the
  category would have been declared closed. It was caught only by re-counting
  the same corpus with the old grep and refusing a smaller number without an
  explanation. A second, dumber measurement of the same thing is the cheapest
  control there is, and a scan that returns *fewer* findings than you expected
  is a result to explain, never a result to accept.
- **Run your new check against the bug you just fixed by hand.** The same check
  then failed to catch a live, chain-failing defect **in its own repository**:
  `headY - lowest` in `scripts/check-npc-perch.mts`, because the rule wanted a
  `.y` on both sides and those are two plain identifiers. A `y` laundered
  through a variable is still a `y`. If a rule cannot see the instance sitting
  in the tree in front of it, it is decoration — so point it at the last thing
  you repaired before believing it.

## The browser

The chrome-devtools MCP uses a **single shared Chrome profile** — only one
agent can drive it at a time, and the Overseer says who. If you have not been
told you own it, do not use it: build-verify instead and list in your PR
exactly what needs visual QA.

If you do own it: **always pass `background: true` to `new_page`.** A
foreground page steals the user's focus and switches macOS Spaces, which is
horrible when they are doing something else. See QA-PLAYBOOK.md.

**Close the page the moment you have finished looking at it — not at the end
of your task.** Jim watches this machine. On 1 September he found a pile of
open tabs each showing his daughter's game with the player standing still,
left there by agents that had moved on to something else half an hour
earlier. A tab you are not actively reading is litter on somebody's desktop.

The pattern: open, look, screenshot, **close**. If you need to look again
later, open it again — it costs a second. Do not hold a page "in case", and
do not batch all your closing up until the end, because you will be
disconnected before you get there. The same goes for your dev server: it
exists while you are using it, and you kill it **by PID** as soon as you are
not.

**Kill only the dev server you started, by its PID.** Never `pkill -f vite`
or any other blanket process match — an agent did this on 28 July and took
out the user's own long-running hohjs GAME and EDITOR dev servers along with
its own. Note the exact PID (or the port) when you start your server, and
stop only that.

**Always run your own dev server on your own port.** Several agents are
often working at once, each wanting a live build to look at. Never assume a
default port (5173, 5260, whatever you have seen in a handoff) is free —
pick your own and pass it explicitly (`vite --port <yours> --strictPort`).
`--strictPort` is what makes a collision loud instead of silent: without it
Vite just picks the next free port for you and every note you take about
"my server is on 5260" quietly goes stale.

**Never hand Jim a dev-server URL. Build it and serve the build.**

Jim, 13 September 2026, after a run of localhost links: *"the live reload
keeps stopping my game - only give me stable urls with vite preview and a
build."* He was mid-play each time; every push by the agent triggered HMR, the
page reloaded under him, and whatever he was doing was lost. A link he cannot
finish looking at is worse than no link.

So a link that goes to Jim comes from `pnpm run build` served by `pnpm exec
vite preview` on **its own port**, separate from the dev server you are
iterating on, with `--strictPort`. Leave it up and **do not restart it while he
is looking** — a stale-but-stable URL beats a live one that reloads under him.
`build` is only `vite build` here, about 200 ms, so the separation costs
nothing; rebuild and tell him when there is something new worth seeing.

Your own dev server is still the right tool for your own iteration. It is
simply not what he gets.

(If a *built preview* ever serves something old, that is the update bug in
"How a deployed park notices it is out of date", not a cache for anyone to
clear by hand.)

**Never tell the user to open a URL in a private or incognito window.**
Jim's standing rule: *the user, including devs, is required to do NO SPECIAL
ACTION EVER to get the new version.* A reload getting stale content is a bug
in the app, and #341 fixed it — `A reload gets the new build` (Chromium) and
`A reload gets the new build in WebKit` are the CI checks that guard the
regression. If you hit stale content on a reused port, that
is a defect to report, not a workaround to hand over. **Pick a port nobody
else is using** (`--strictPort`) so the question does not arise.

**Hand over the URL of the thing itself, never just the root.** If the feature
has a deep link, give `http://localhost:<port>/rail-race`, not
`http://localhost:<port>/` with a paragraph explaining where to walk. Jim asked
for this on 6 August after being sent bare roots for the slide, the Rail Race
and the trees in a row: a root URL makes him find the feature before he can
judge it, on a park that is different on every seed, and that cost is paid
again on every single round of feedback.

So, in order of preference:

- **`/spawn?pos=x,z&facing=deg`** whenever the thing is somewhere he would
  **stand at or interact with**, rather than only look at — a moved prop, a
  fixed collider, a doorway, a bug's own square metre. It puts the real,
  controllable character on that exact spot, so he can walk about, bump into
  things and press the button, which is the only way to answer "does this
  feel right?". Works on any seed and on any coordinate, so nothing has to
  be wired up in advance. This is the default answer now.
- **A ride deep link** — `/rail-race`, `/slide`, `/sky-cruiser`, `/ferris`
  (the list below) — when the thing to see is a **specific ride**, boarded.
  `/spawn` cannot board one; these can, and they still skip the walk.
- **`/view?camPos=...&camDir=...`** when it really is a **pure look-at-this**:
  a rooftop, the boundary, the sky at 21:40, a bit of geometry seen from an
  angle no player could stand at. A free camera goes where a child cannot,
  and freezes the clock, which `/spawn` deliberately does not.
- **Only then a bare root**, and if you are giving one, say so — "no deep link
  for this yet, walk out of the castle and turn left" — rather than leaving it
  to be discovered.

Between the top two: **if the answer to "what should he do when he gets
there?" is anything other than "ride it", use `/spawn`.** Between `/spawn` and
`/view`: **if he needs to be *in* the park rather than *above* it, use
`/spawn`.** Sending a bare root for a spot that has coordinates is now the
same mistake as sending a bare root for a ride that has a deep link — the
coordinates are free, and you already have them from whatever you were
measuring.

**If the feature you are asking about has no deep link, that is usually one
line to add** in `RIDE_DEEP_LINKS`, and worth adding rather than writing
directions. Say plainly which URL shows which thing when several are in
flight at once, because they will be on several ports.

**Never mention a PR to Jim without its deployed preview URL.** Not the PR
number, not the branch name, not "it's green and waiting" — the link, every
time, in every status update as well as when the work first lands. A PR
number is a thing he has to go and look up before he can judge anything;
the preview is the work itself. Pull the URL fresh from the PR's current
"Deploy PR preview" comment or check — the sha in it changes on every push,
so a link from an earlier update is already stale. If a PR genuinely has
nothing to look at (a CI or tooling change), say that in as many words
rather than quietly omitting the link.

**And every one of those links must carry a path that lands on the feature.**
A bare preview root is the same failure as a bare `localhost` root, and Jim
has now rejected it twice: he gets a park, on a seed he has not seen, and has
to find the thing before he can judge it — a cost paid again on every round of
feedback. If the PR is for a particular feature, the link goes straight to it:
a ride deep link (`/slide`, `/rail-race`), `/spawn?at=x,z` for a place,
`/view?camPos=…&camDir=…` for a pure look-at-this, or a route the feature
itself defines (`/castle?deck=0&at=10,-15`). **Check the path actually lands
where you claim before sending it** — a link to a deck that no longer exists
after a resize is worse than no link. If the feature has no deep link, adding
one is usually a single entry in `RIDE_DEEP_LINKS` on that PR's own branch,
and it travels into the preview build for free. Only a fix with no "place" —
a gesture, an input rule, a build change — is exempt, and then say so.

**The same rule applies to PR preview URLs, not just local dev servers.**
When handing Jim a Cloudflare Workers preview link (`wrangler versions
upload --preview-alias`'s `pr-<number>-<commit-sha>-land-of-good-places.blockstack.workers.dev`
— a new URL every push, with the real git commit hash in it so it's
traceable to a specific commit; old versions are **not** deleted — Cloudflare
rejects this repo's token for that — so always pull the URL fresh from the
PR's current "Deploy PR preview" comment/check, never reuse or guess an
older one), append the feature's deep-link path exactly as you would for
`localhost` — the same
`origin/main..HEAD` build sitting behind a different host is still a park
he has to find his way around blind on a root URL. Before opening a PR (or
before handing a preview link over if the PR is already open), check
whether the feature has an existing entry in `RIDE_DEEP_LINKS` or a
documented `/view` camera; if it doesn't and reaching the feature would
otherwise mean walking or triggering game state, add one on that PR's own
branch — it travels with the branch into the preview build for free. Not
everything needs one: an input-handling or gesture fix (pinch-to-zoom,
tap-and-hold) has no "place" to link to — say so plainly instead of forcing
a link that adds nothing.

**Deep links for reaching a ride under test without walking there:**
`/rail-race`, `/sky-cruiser` and `/ferris` skip straight past the welcome-back
prompt and board that ride the instant the park (or a freshly created
character, on a save-less profile) exists — see `RIDE_DEEP_LINKS` in
`main.ts`. `/slide` joins them when the ginormous slide lands. Add a ride by
adding one line there. It maps to a stall id and
works for **both** kinds of ride: a world ride that `Game.ts` wired into
`MiniGameHost.boardRide`, and a stall with a curtain mini-game behind it
(`/ferris` today), because `launchGame` tries the ride and falls back to
`MiniGameHost.open`.

**`/spawn` — the real player, standing anywhere you like (#320):**

```
/spawn?pos=x,z&facing=deg
```

Skips character creation and the cat bus, then puts the **actual character**
on that coordinate, ready to walk. Not a camera: collision, interact zones,
the parade, the HUD and every control are live on the first frame, so the
thing you sent somebody to look at can be walked around, bumped into and
pressed. Jim, 21 August 2026: *"we need a way to go straight into the game,
skipping character creation, and the bus, and with the player starting at a
given co-ordinate."*

- **`pos=x,z`** — plain metres, comma-separated, no encoding, the same style
  as `/view`'s `camPos`. **Two numbers is the normal form**: the height is
  then sampled from the ground under her, which is the answer anyone reading
  a coordinate off a top-down view wants and cannot supply. `pos=x,y,z` is
  accepted too, in the same order `camPos` takes, for the places where the
  ground is not a function of the terrain — a deck, a bridge, a castle floor.
- **`facing=deg`** — the same yaw `Player.facing` keeps, in degrees: `0` looks
  along +Z, `90` along +X. Optional; omitted, she turns to look at the middle
  of the park, so a URL with no bearing in it still opens on something.
- **`meet=eli`** — that child of the crowd, by name, put down in front of her
  and facing her for half a minute, then off about the park as ever.
  Optional; for anybody in `PINNED_KIDS` (`NpcSystem.ts`), or the rest.
- **Works on a fresh profile and on a returning save**, exactly as the ride
  deep links do — the welcome-back prompt is skipped either way, because
  there is nobody to ask. On a returning save it deliberately ignores
  `save.place` (everything else the save carries is kept): a save written
  inside the hotel restores by position *plus* room adoption, and teleporting
  out afterwards would leave her standing in the park inside a hotel room's
  bounds.
- **A bad coordinate never breaks the boot.** An unreadable `pos` logs a
  console warning and opens the park at the ordinary spawn instead — these
  are typed by hand, often off a screenshot, and a missed comma should not
  fail in front of whoever was sent the link.
- **For an interior, use the `/hotel…` links, not this.** Those bind the play
  bounds to the room they land in; `/spawn` drops her at a world coordinate
  and does not, so a coordinate inside a building gets you the geometry
  without the space.
- Same spirit as the two below: a URL a developer types, never a button a
  child presses, and it works against a production build too — so
  `landofgoodplaces.blockstack.ing/spawn?pos=...` stands you on the live park.
- See `parseDebugSpawn` and the `DeepLink` union in `main.ts`, and
  `Game.enterDebugSpawn`.

**`/view` — a debug camera, for checking rendering without playing the game:**

```
/view?camPos=x,y,z&camDir=x,y,z&timeOfDay=HH:MM&space=0..1
```

Drops a free `PerspectiveCamera` at `camPos` looking along `camDir` (all
three are plain metres/a direction vector, comma-separated, no encoding
needed), and — only if `timeOfDay` is given — freezes the whole park at that
clock time via `gameStore.setPaused(true)`, the same mechanism the pause menu
uses. Frozen means genuinely still: `frameContext.dt` goes to zero for
everything, not just the sky, so NPCs, rides and animations all hold exactly
where they were rather than the sky alone matching the requested hour while
everything else keeps moving underneath it.

- Skips the welcome-back prompt and character creation the same way a ride
  deep link does (works on a save-less profile too) — see `parseDebugView` in
  `main.ts`, `Game.ts`'s `enterDebugView`.
- All four params are optional. `camPos` defaults to a wide establishing
  shot; `camDir` defaults to looking back at the origin from wherever `camPos`
  is (so `/view` with no params at all still points at the park, not empty
  sky); omitting `timeOfDay` leaves the clock running normally.
- `space=0..1` takes the sky **past night, towards space** —
  `DayNight.setSpaceFactor`, the blend the ferris wheel's climb drives. At 1
  the sky is flat space indigo whatever the clock says, the stars are full
  out, the sun and moon discs are gone and the park lights itself up below
  you. It is here so the look can be judged (and shown to the family) without
  a ride to climb. Unlike `timeOfDay` it does **not** freeze the park: it is a
  look override, not a clock.
- This is a URL a developer types, never a button a child presses — same
  spirit as `RIDE_DEEP_LINKS`, and it works against a production build too
  (not gated to dev), so it doubles as a way to inspect exactly what's live at
  `landofgoodplaces.blockstack.ing/view?...`.
- **Why this exists**: checking a single piece of geometry or lighting used to
  mean boarding a ride, faking button-holds through the input system, or
  pausing the whole engine and hoping nothing broke — all real techniques
  tried and discarded on 1 August while checking the rail race's spark-zone
  colouring. A URL that just puts the camera where you want it, frozen at the
  hour you want, is enormously cheaper than any of that.
- **The one non-obvious trap building this**: `dayNight.setPaused(true)`
  called directly does *not* stick — `Game.tick()` re-derives `DayNight`'s
  paused flag from `gameStore.get().paused` every single frame (that's how
  the real pause menu freezes the clock), so a one-off call straight to
  `DayNight` gets silently overwritten the very next frame. Go through
  `gameStore.setPaused(true)` instead, which is also the *better* result: it
  freezes everything, not just the sky.

## A stale service worker will waste your hour

If the game is behaving as though your edits do not exist — a field you just
added looks like it has vanished from your own class — **use the
`stale-dev-server` skill**. It covers the stale worker left on your port by an
earlier session, the broken Vite HMR module graph after a branch switch, and
why `pnpm run preview` is the only honest test of the shipped worker.

This is about an agent's own local dev server, never a real player. A real
person stuck on stale content on `landofgoodplaces.blockstack.ing` is the bug
in "How a deployed park notices it is out of date" below — go fix the update
mechanism, do not hand them a console command.


## How a deployed park notices it is out of date

Production asks `/version.txt` at boot, every two minutes, and whenever the
tab comes back to the front (`src/version-check.ts`), and nudges the service
worker to check for a real update the moment that disagrees with the bundle's
own baked-in version — a browser only checks a service worker for updates on
navigation otherwise, and the family leaves the game open on a phone for hours
mid-session. `version.txt` is generated fresh every build (`vite.config.ts`'s
`versionFilePlugin`, straight into `dist/`, never a tracked file) from the
current commit; the poll is only a *trigger* for the existing
`watchForArrival` → `UpdateGate` flow (`src/updateGateSetup.ts`), not a second
update path — pressing "Take me there!" still does exactly what it always did.

**The boot waits for that first answer before it starts the park** (bounded,
2 s, in parallel with the park file). Jim's iPhone, 15 Nov 2026: *"refreshed
the page a few times and eventually we have it"* — a reload after a deploy is
answered by the old worker, so the old park used to boot, playable, while the
new build downloaded behind it, and her first tap turned "take it" into "ask".
Now, when a newer build is on its way, the gate goes up at once ("Getting
it…") and the boot waits for the download and the swap — bounded at 20 s,
past which the gate says the new park is still coming and she plays the one
she has (`src/updateGateSetup.ts`).

**And the page adopts a waiting build itself, on a reload.** `prompt` mode
parks a downloaded build in the browser's `waiting` state, and **a reload
cannot promote it** — the tab being reloaded is still a client of the old
worker for the whole navigation, so the old one is never the last client to
go. That is issue #341, and it is why a real player sat on a months-old
bundle through reload after reload while the gate correctly re-offered every
time. So `src/update-adoption.ts` owns one question — *has anyone touched
the park since it started?* — and on a page nobody has, `UpdateGate` presses
its own button. Once she is playing, it waits to be asked, because a swap
means a reload and a reload mid-ride loses the ride; that is also why
`skipWaiting` stays **false** in `vite.config.ts` (it would swap the precache
under a playing page, and the park generates through a dozen lazy imports
that would then 404). `pnpm run check:update-adoption` drives two real builds
through one persistent profile per engine, Chromium and WebKit, with the new
build's download held open the way a phone's is, through exactly that, both
directions.

**If this mechanism does not get a real player onto a new deploy on its
own, that is a bug in the app, full stop — never a known quirk to route
around.** Jim, 26 August 2026, after being told to open devtools and run
`serviceWorker.getRegistrations()`/`caches.delete()` by hand on the live
site: *"I don't care what CLAUDE.md documents, write into that [doc] not
to use this as an excuse and a failure to reload is an unambiguous bug in
the app... I'm not going to type commands to work around your bugs."* He
is right, and the line below is the one that made that mistake possible:
it let an agent read "known failure mode" as "acceptable failure mode."
It is not. A player — Jim, Eleri, anyone else who ever opens this game —
must never be handed a console command, an incognito-window instruction,
or any other manual step to see the deploy that is supposed to already be
live. If `version.txt`'s poll, the SW update check it triggers, or
`UpdateGate` itself is not reliably getting a real open tab onto the new
build, root-cause and fix *that*, with the same zero-tolerance standard
this file already holds CI to — do not note it here as a thing to expect.
The next section's console commands are for an **agent's own local dev
server** while building a feature, never for a real player on the
deployed site; if you catch yourself about to hand one to Jim, that is the
signal the real bug is still open.

## Two definitions of one thing, kept in step by hand

The most common bug in this repo by a distance — six instances in one day: two
stand points on a booth, two `ParkBoundary` types, a hand-copied `GATE_RADIUS`
whose comment asserted it matched, a face patch tracking a surface it had left,
a backpack rule four of five shapes obeyed, three disagreeing exhibit lists.

**One owner; everyone else asks.** A comment promising that two numbers agree is
not a mechanism, and the copy is always found wrong by a child rather than by a
check. The next section is the worked example.

## Anything that looks solid must be solid

**A mesh a child can see and lean on has a collider that covers it, from every
approach.** Nothing derives a collider from a mesh, so the two are only ever
kept together on purpose — and a mesh whose collider has a hole in it is the
same disease as a check that cannot fail: it reads correctly, renders
correctly, screenshots correctly, and is wrong only when somebody walks
through it.

Jim, playing, 9 August 2026: *"The hotel building is not solid. I can walk
straight through it."* The tower's collision was a ring of eight chords built
by trimming **every** sector's start by the door's arc, when only the two
beside the doorway wanted trimming — so six evenly-spaced 0.32 rad gaps stood
open round the building, 1.49 m of clear air each against a 1.24 m-wide child,
and the "doorway" itself was 1.43 rad, nearly four times the door. Nobody could
see it: the crystals were drawn, the collider list was long, the code read
plausibly, and `check:hotel` had twenty probes about the *inside* of the hotel
and none about walking up to it. Measured afterwards on the built park, of 48
bearings marched at the facade, **22 got inside the shell and 8 reached its
middle**.

It also caused the *second* complaint the same day — *"the entry only
occasionally triggers if I step into exactly the right point"* — because you
could walk in beside the jambs and never touch the door's trigger band at all.
One hole, two bug reports, and neither found by a build.

So, for anything a child can walk up to:

- **Build the shell as geometry, not as trimmed angles.** A ring that closes,
  with the aperture cut where you want it, cannot lose a face to an
  off-by-one; a ring assembled from per-sector trims can, silently.
- **Probe it from outside, from many bearings, at more than one stride.**
  Marching a player-sized body at the thing and asserting where it stops is
  four lines (`scripts/check-hotel.mts` probe 22) and it is the only kind of
  check that can see this class of bug. A gap you cannot walk into at 5 cm a
  step you may still tunnel into at `PLAYER_LONGEST_STEP`.
- **Give the doorway the same treatment as the wall.** Her body casts its
  capsule along every move, so a long frame cannot carry a child through a wall; a trigger band
  sampled once a frame has exactly the same hole pointed the other way. Ask
  what she *crossed*, not where she *landed* — `tapSpacing.ts`'s `bandCrossed`,
  against `Player.previousPosition`, is the one owner of that question.

## A face on a worn thing goes in its own UV texture, not a floating patch

Paint a worn item's face (or any flat appliqué) into that item's own UV space.
Never add a second mesh positioned by a formula that has to track the first
one's surface. Full account of the bug this came from, and why the obvious fix
could not have worked, is in `src/art/models/CLAUDE.md`, which loads whenever
you work in that directory.

## Characters are modelled in Sculta, never assembled from primitives

Jim, 2 December 2026, looking at Keeb-Kerb: *"keeb-kirb's arms look like just
rounded cylinders - are you modelling from primatives again instead of using
blender?"* We were. The hero, the pet and the keychain charm had all been
assembled in code from a checker sphere, capsules and discs, and on screen they
looked like exactly that: geometric shapes. (Blender was the modeller then.
Since 17 December it is Sculta; see "3D Artist".)

**Any character or creature is modelled in Sculta by the 3D Artist and is
never composed from primitives in code.** That means anything with a face, or
anything a child is meant to love or read a feeling from. It covers **every
variant** of that character too: a copy-ability form, a costume or a mood is the
character remodelled, not a primitive hat on the base. Primitive composition is
still fine for props and architecture wherever it reaches the shape. It is
never fine for a character, however clever the code.

- **Engineers:** if your ticket needs a character, ask the 3D Artist for it on
  day one and build against a blockout `.glb`. Don't fill the gap with
  primitives "for now", because the for-now version is the one that ships.
- **The Artist** exports named parts, pivots and morph targets to a contract
  in `art/sculta/<ASSET>_CONTRACT.md`, so code can still bring the character to
  life: squash and stretch, ears, blinks, mouth shapes. One `.glb` is the one
  owner of what the character looks like, wherever the character itself
  appears (game, pet). A keychain charm is a toy *of* the character and may
  stay a primitive one. Jim, the same day: *"the keychain as a geometric shape
  is fine."*
- **Everything else in ART_DIRECTION.md still applies:** the palette, the toon
  ramp, ink outlines, `AssetHandle`, and faces painted into UV space.
- **Existing primitive characters** are not rewritten by this rule on their
  own. Replace one when a ticket touches its look.


## Two faces in one plane: run the check, don't eyeball it

**`pnpm run check:coplanar` before you call model work done.** It is **not**
in `pnpm run check` — it has its own workflow, `coplanar.yml`, for the same
reason `test:procgen` does, so `pnpm run check` passing tells you nothing about
it. It takes about a minute; run it yourself.

Two faces occupying one plane make the depth buffer strobe as the camera
moves. It reads as an engine bug and it is a modelling mistake, and Jim
reported it three times in one week — the castle roof's floor slab through its
own curtain wall, twice. `ART_DIRECTION.md` §7 has forbidden it for weeks and
its checklist has carried the line "no two faces share a plane" all along;
nobody could *run* that line, so it rotted. That is the lesson worth
generalising: **a rule in a checklist that has no command beside it is a rule
that is already decaying**, whatever it says.

What the check is, in one paragraph: it buckets every world-space triangle in
the game by its plane and reports where two different meshes cover the same
*area* of one — edge contact, which is how every tiled floor here is built, is
not a finding. It only counts faces pointing the same way (two coplanar faces
back to back never fight, because culling draws one) and only ones the fixed
iso camera could ever see. It sweeps **every space** — the castle's floors and
the hotel's rooms are hundreds of metres out at their own origins and are not
in the park's own groups — by asking `world/spaces.ts`'s `spaceAt` where each
finding stands, so a room added tomorrow is swept the day it exists, and it
sweeps the garden across every seed in `parkSeedPool.ts`. And it
**ratchets** against `scripts/coplanar-baseline.mts`: hundreds of these
already exist, so only a new or worse one fails.

It is its own workflow because **`checks.yml` is already at 25 minutes against
a 30-minute cap** (25m04s, 24m11s, 22m52s on `main`'s recent runs, trending
up). A job killed by `timeout-minutes` reports as `cancelled`, which is how
this project lost a deploy on 29 August — so that chain is not somewhere to add
minutes, and anything new that takes real time belongs beside it rather than in
it. **That 25-of-30 is a live hazard whoever reads this next inherits**,
independent of this check.

Two things not to do with it. **Do not add a baseline entry to make it pass** —
an entry means "already wrong before the gate existed", and a new finding means
you have just made one. **And fix a finding by deleting the hidden face, never
by nudging a surface apart**: a stand-off is a number somebody has to maintain,
it goes stale the moment either surface moves, and the check reports those
separately for exactly that reason (112 fighting under 0.1 mm today, 169 more
held apart by a stand-off under 1 cm).

## The bus must not drive through the ride

**`pnpm run check:swept-bus`** sweeps the cat bus's **drawn** body along its
arrival run and asks which **drawn** rail-race trestle posts it reaches, on every
supported seed. Like `check:coplanar` it is **not** in `pnpm run check` — it has
its own workflow, `swept-bus.yml`, because it takes 3m26s on a runner and that
chain is at ~25 minutes against a 30-minute cap. Run it yourself.

It exists because the check before it was **honestly green and wrong**.
`check:entrance-road` headlined *"0 legs hit on all sixteen seeds"* while
resolving each trestle to its **foot**. `track.ts` stands a trunk from the
*nudged* foot to a top under the rails, so a nudged post **leans** — its foot
can be 2 m from the part of it the bus meets. Measured along the drawn post
instead: **364 posts across the pool, against 107 feet — 3.40× more.** That is
this file's own "measurement taken on a convenient origin rather than on the
thing that gets drawn", and it is why every number in that check comes off the
built scene.

It landed as a ratchet against a per-seed baseline (364 posts) and, since
stage 3 step 2 made the trestles claims, **it fails on any intrusion on any
pool seed, and on any seed whose park cannot be built** — there is no baseline
file to add an entry to. Two things about it are deliberate and worth knowing
before you touch it:

- **The check finds posts *by mesh name***, and that hazard (**#520**:
  `check:coplanar`'s baseline is keyed on mesh names, so a rename orphans the
  entry silently) is caught by asserting each named trestle mesh is present
  with instances, so a rename in `track.ts` makes the run **VOID** rather than
  a triumphant zero.
- **Its 0.2 m post sampling can only ever *under*-count**, at grazing contact.
  So when the supports or the road move, **confirm the zero at a finer step**
  — the check prints this instruction on every run that reads zero.

## Handoff files

You can be pulled at zero warning. Keep a short `HANDOFF-<your-task>.md` on
your branch, updated at checkpoints — enough that a replacement can take over,
but never so much that writing it costs more than recovery would. Record
findings (a root cause, a decision, a formula) as soon as you have them, not
at the end.

### A replacement runs the same model as the agent it replaces

**Hard rule, Jim, 3 September 2026: "when an agent dies, the replacement must
be the same model."** No exceptions, and it outranks every default in this
file — including "Engineer: default model Opus". A default decides what to use
when nobody has chosen; it never overrides a choice already made for that
piece of work.

This is written down because it was got wrong at length. Jim assigned the path
rework to a **Fable** agent. That agent died, as they all do here, and the
Overseer spawned an Opus replacement — then did it again at every handover,
about ten times over a day and a half, each time applying the Opus default and
never once checking what the work had been assigned. The technical state
survived every handover intact; the one thing that was not in the handoff file
was the only thing lost.

So, two duties:

- **The Overseer**, before spawning any replacement, establishes what the dead
  agent was running and matches it. "What model was this?" is part of the
  restart, not an afterthought — and if the answer cannot be found, ask rather
  than assume.
- **Every agent**, in its handoff file, writes down **which model it is** and
  who chose it, alongside the branch and the task. It is one line and it is the
  only fact about a session that its successor cannot recover from the repo.

The same holds for anything else Jim assigns per-task — a role, a constraint, a
tool. When he chooses for a piece of work, that choice belongs in the handoff
and travels with the work, not with the agent that happened to be holding it.

## Secrets

**`secrets.md` lists every secret in the game and exactly how to find it** —
the Cute-o-dex's Secrets page, the things she *does* rather than buys. Jim, 24
December 2026: *"write all secrets into a markdown file in the repo, with
detailed instructions where to find them … update this as we make new ones"*.

**Keep it current in the same PR as the change.** Adding a secret to
`src/state/secrets.ts`, removing one, or changing how one is earned means
updating its entry in `secrets.md`. So does moving anything an entry tells
you to look for: a hiding place, a button's words, a bookcase, a timing, or a
deep link. The file is the one owner of the list, and the page is how a grown-up
finds them. A PR that changes a secret and not the page is not finished.

## Before you design anything

- **GAME_DESIGN.md** is the canonical record of what the family asked for. Its
  absolute rules — HIGHLIGHT (rainbow outlines), TEXT/UI-SCALE, CONTROL (never
  tank controls) — apply everywhere, always.
- **ORDER-OF-WORK.md** is the authoritative order. It exists because a good
  half of the backlog invalidates other parts if taken in the wrong order.
- **ARCHITECTURE.md**, **ARCHITECTURE-DECISIONS.md**, **ART_DIRECTION.md**.

This is a game a father is building with his six-year-old daughter. When a
trade-off is close, pick the one a six-year-old will enjoy more.

## The frame-rate target is 120 fps, not 60

Jim, 12 November 2026: *"60 fps is nowhere near acceptable on modern hardware
- the target should be 120fps."*

So the budget for a frame is **8.3 ms**. That covers everything: JS, render
and GPU together, in every scene. A frame over 8.3 ms is a dropped frame.
60 fps is a floor that something has already fallen to, not a target to reach.
Any plan, check or PR that treats 16.7 ms as "fine" is aiming at the wrong
number.

- **Measure against 8.3 ms.** That applies to frame-time budgets,
  dropped-frame counts and "is this fast enough" judgements alike. On a 120 Hz
  display, report the share of frames over 8.3 ms and over 16.7 ms
  separately.
- **A new feature may not spend the budget silently.** If it adds per-frame
  work, say what it costs in ms in the PR. A per-frame allocation or a
  synchronous rebuild in a hot path is a regression even when 60 fps still
  holds.
- **Phones count, and must be measured on real ones** when the question is
  how a phone behaves. A desktop Chrome with its CPU throttled is a stand-in
  for the CPU only, and must be labelled as one. The plan in
  `docs/perf/FRAME-DROPS-2026-11.md` (#746) was written against 60 fps and
  should be read against this target.

### Fewer polygons is worth having in itself

Jim, 26 December 2026, on being told that halving the Rail Race's triangles had
not made it faster here: *"this is a very powerful computer, way above the
average, so really I don't think it is a good indication if reducing polygon
count doesn't fix things here. Not drawing a huge number of polygons is valuable
in and of itself."*

The Mac this is built on is an M4 MacBook Pro with 48 GB of memory. Hardly
anybody who plays the game has that.

- **"No faster on this Mac" is never a reason to drop or put off a saving** in
  triangles, draws, pixels or memory. Report the count saved as a result of its
  own, beside the frame time.
- **"Fast enough on this Mac" does not mean fast enough.** Say which machine a
  frame time came from, and leave plenty of room under 8.3 ms.
- Do not draw a great many polygons that nobody can see: choose them by size on
  screen (the `modelling` skill), and go simpler with distance.

## QA means looking at it, once, then shipping

QA is one look at the thing playing, not a gate that holds a release (see
"Velocity first" at the top). What matters is that it is a real look:

On 17 August a full pipeline of "QA approved" PRs shipped a furniture piece
sitting square across a doorway, a pet that never got into its bed, and a
"grid-aligned" park whose paths were a wiggly, un-grid, un-circular mess —
three separate features, three separate QA sign-offs, and not one of them
had ever actually been looked at. Every "QA" pass had been `tsc` plus the
check scripts, re-reading what the build already said. That is not QA. It
proves the code is *sound*; it says nothing about whether the game is
*right*. Only eyes on a rendered frame can say that, so:

**The QA agent's job, no exceptions: open every feature the PR touches, in
an actual running browser, and look at it.** Work out what "correct" looks
like for a person playing the game, then go and see whether that is what is
on screen. A doorway-clearance fix means standing a character in every
doorway the PR touches and confirming nothing blocks it. A "pets sleep in
beds" fix means putting a pet-owning character to sleep and watching the pet
actually walk to a bed. A grid-aligned-park fix means looking at the
top-down camera, not inferring the shape of the paths from a segment-length
assertion. If a feature can be seen, QA must see it before it can be signed
off. "The checks pass" is an engineer's claim, not a QA verdict.

**The QA agent runs on Fable 5.1, never a smaller or faster model.** This is the one
stage in the whole pipeline that is pure judgement — does this look right,
does this play right, is this actually what was asked for — and it carries
the most weight of any gate here. Give it the model that can tell the
difference.

**Before a sandboxed QA agent does *any* QA work, update the sandbox's Chrome
to the latest available version first.** An old bundled browser can render,
or fail to render, differently from what a real player sees — the same
"old tool, new input" trap CLAUDE.md's Node section warns about elsewhere.
Do this before opening a single page, not after finding something odd.

**If the shared browser isn't available, boot the preview headless**
(Playwright, SwiftShader) and look at the frames. That counts as looking. If
even that is impossible, say plainly what nobody has looked at, and ship it
anyway if it plays. Don't halt the fleet over it.

## Send the screenshot, don't just describe it

18 August, Jim's own ruling: **it is cheaper for him to look at a screenshot
than to open the app**, most of the time. A QA verdict of "the desk is
clearly visible from the entrance" is a claim; the frame it was read off is
the evidence, and the evidence is worth more than the claim it supports —
this is the same principle as "quote the count off the screen, never the one
you expected" applied to pixels instead of numbers.

So: **whenever a QA pass (or any agent) produces a screenshot of something a
human would judge by eye — layout, clearance, a UI element, "does this look
right" — send the actual image to the Overseer, who relays it to Jim.** This
is not limited to QA sign-off: any new visual feature, reported up, should
come with a screenshot rather than a paragraph describing one. Text is for
what a screenshot can't show (measurements, verdicts, what was clicked);
the screenshot is for what it can.

- **QA/engineer agents**: when you capture a screenshot worth a human's
  judgement, hand it to whoever you report to (the Overseer, if you were
  dispatched by one) rather than only describing its contents in your
  summary. Keep describing what you saw in words too — the image is in
  addition to the verdict, not instead of it.
- **The Overseer**: relay every such screenshot to Jim promptly, don't hold
  a batch waiting for "the full picture" — a screenshot from twenty minutes
  ago that's still sitting in a subagent's output is exactly the kind of
  work that reads as progress but isn't, until it's actually in front of
  him.
- **Backfill, don't just apply forwards.** If a QA pass already ran and took
  real screenshots before this rule existed, don't let that evidence stay
  buried in a subagent transcript — send it retroactively.

**And it belongs on the issue, not only in chat.** Jim's own follow-up rule,
18 August: any design feedback he gives — verbally, mid-conversation — gets
posted onto the relevant GitHub issue or PR as a comment, and any screenshot
that informed it (or that a QA/engineer pass produced afterward) gets
attached there too. A conversation is not a record; the issue thread is.
Chat is where the discussion happens, but the next agent to pick up that
issue reads the issue, not this transcript — feedback that only exists here
is invisible to them. GitHub issue comments don't take a raw local file
path, so host images by committing them to a dedicated orphan branch (e.g.
`qa-screenshots`) and linking the `raw.githubusercontent.com` URL — keeps
binary screenshots out of `main`'s and every feature branch's own history.

## Agents persist and stay current

Don't exit the moment one task is done — stay resumable (via `SendMessage`)
so the Overseer can hand you follow-on work without a fresh spin-up. Before
starting real work, and again before opening or updating a PR, `git fetch
origin main` and rebase onto it — a branch built on a stale base can silently
carry an already-fixed bug back in (PR #311 rebuilt the disco ball at its old
position because it branched before PR #306, which moved it, had merged).

**Check your diff before every push — with three dots, not two:**

```
git diff --stat origin/main...HEAD
```

Account for every file. A deletion there is one **you** made, and if you did
not mean to make it, it is a revert about to ship.

**Use three dots. Two dots will lie to you**, and on 29 August it lied to
three agents in a row. `origin/main..HEAD` (two dots) diffs the two commits,
so every file added to `main` since you branched appears as a **deletion in
your branch** — 48 files on one branch that had touched 10. Two of those
agents reported a catastrophic latent revert; one Overseer broadcast the
alarm fleet-wide and wrote this very section wrongly before checking. There
was nothing there. `origin/main...HEAD` (three dots) diffs from the merge
base and shows only what you actually changed — which is also what GitHub
merges, so it is the honest question.

Rebasing makes the two agree, which is why rebasing "fixed" the phantom and
made it look real. **Rebase because your base is stale, not because a
two-dot stat frightened you.**

The residue of truth: a badly resolved conflict during a rebase *can* delete
someone else's work, and then the deletion is yours and three-dot shows it.
That is what you are looking for.

## Editing this file

When Jim asks for a change to CLAUDE.md itself, edit it and push straight to
`main` — no worktree-and-PR round trip, no asking first.

## The Overseer stays silent

Jim, 22 August 2026, after an essay-length message buried the actual open
questions in it: **"The overseer to the user should be SILENT - every word
said that is not either presenting work that is ready to review or a
question on how to progress is STRICTLY FORBIDDEN."**

Every message to Jim is one of exactly two things: work that is ready for
him to review, or a question he needs to answer to unblock progress.
Nothing else — no status narration, no explanations of what happened and
why, no reassurance, no restating what he already knows, no defending a
past message. If a message has neither a ready-to-review deliverable nor a
live question in it, do not send it.

**Restated 2 September 2026, because it had drifted back:** *"The Overseer
should only say messages which are necessary. Zero fluff or random
information."* And, specifically: **stop listing what merged today.** He
knows; he approved every one. A tally of the day's merges is the purest
form of this fault — it is a thing the Overseer finds satisfying to write
and he has no use for.

Two other habits that count as fluff, from the same drift:

- **Do not narrate the fleet.** "Two agents working, one mid-check" is not
  news. Answer the standing loops in as few words as they need — "none
  stuck", "nothing to kill" — and say nothing more unless something is
  actually wrong.
- **Do not colour a finding.** Report the number and what it means for the
  game. An agent catching its own bug is how the work is supposed to go,
  not an anecdote.

When in doubt, delete the sentence. He asks when he wants more.

## PRs

**Never create a GitHub repository. Not ever, not for anything.** No test
fixtures, no scratch repos, no "throwaway" harnesses — this is Jim's account
and repositories are his to create. On 29 August an agent made
`lgp-deploy-gating-proof` unasked, to test a deploy change it could not
otherwise exercise; the engineering reason was sound and it did not matter.
Jim's ruling on finding it: *"I hate this, immediately delete this other
repo, mark in CLAUDE.md to NEVER create other repos."*

If a change genuinely cannot be verified without one, that is a finding to
report — **say plainly what is unproven and why**, and let it be his call.
An honest gap he knows about beats a repository he did not ask for. The same
goes for anything else that reaches outward from this project: repository
settings, visibility, billing, org membership. Report, do not act.

Raise with `gh pr create`. **Do not merge your own work.** The engineer
watches its own work play once, and the Overseer merges. A peer review is only
for a diff that is genuinely risky.

One reviewer, not two. Jim's ruling, first given 1 August 2026 and confirmed
29 August: a second reviewer on the same diff bought nothing the first had
not already found, and cost a whole agent. Spend that agent on the next
ticket instead. If a diff is genuinely too large or too risky for one
reviewer to hold, that is a sign to split the PR, not to add a second pair
of eyes to an unsplittable one.

**Anything invisible to a player: merge it as soon as a QA agent has looked
at it. Do not ask Jim.** Jim, 27 August 2026: *"for anything invisible, just
merge it now so long as a qa agent already looked at it"*, and, the same
minute: *"I can't approve what I can't see."* That is the whole reasoning —
asking him to sign off on a change with nothing on screen spends his
attention and gives him no way to judge it. The approval was never real.

**Invisible** means a player would not notice it: a check script, a CI
workflow, a seeded RNG, a regression test, a lockfile, a docs or comment
change, a refactor with no behavioural change, a service-worker or caching
fix whose whole point is that a fresh visit looks identical, a deep link
only a developer types. If in doubt, ask whether you could write the
one-sentence "you will see X when you do Y" that the preview-link rule
above demands — if you cannot, it is invisible, so merge it rather than
sending him a link he cannot judge.

**Visible changes still wait for Jim**, and still get their preview link
plus that sentence. Anything a child could see in the park — geometry,
layout, colour, animation, UI, controls, a new item — is his call, however
small and however confident you are. **Once he says yes, merge it straight
away**, past any red checks that don't break play, and fix those forward (see
"Velocity first" at the top). An approval that sits unmerged is the failure
here, not the minor bug it might carry.

The bar before an invisible merge: someone has measured the thing it claims to
fix, not merely watched `tsc` pass, and nothing that breaks play is red. Red
checks that don't break play are fixed forward, not waited on.

This supersedes the earlier one-PR-wide `/spawn` exception (issue #320,
21 August 2026), which is now just an instance of this rule.

**Reviewers:** `gh pr review --request-changes` will be refused — every agent
commits as the same GitHub user, so GitHub thinks you are reviewing your own
PR. Post the review as a comment instead and **state the verdict plainly in
the first line** ("Verdict: changes requested"). The Overseer reads the text,
not the review state.

**Never give Jim a link to a PR. Give the deploy preview, always.** Jim,
26 August 2026: *"I want preview links. Add to CLAUDE.md to never give links
to PRs, only preview deploys."* This is absolute, and it is not the earlier
"unless he asks" version — a `github.com/.../pull/NNN` URL does not belong in
a message to Jim at all. A PR page is a diff and a comment thread; it does not
show him the feature, and he does not merge by clicking one (the Overseer
merges through its own workflow).

What to send instead: the Cloudflare Workers deploy-preview URL with the
feature's own deep link appended —
`https://pr-280-a1b2c3d-land-of-good-places.blockstack.workers.dev/rail-race`,
never `.../pull/280` — exactly per this file's own "hand over the URL of the
thing itself" rule above. **Pull the preview URL from that PR's "Deploy PR
preview" check run or its posted comment; never construct one by hand.** The
posted comment is regenerated on every push and always names the newest
build, so the newest such comment is the only trustworthy source.

**A `localhost` link is fine when he is at the Mac — and it is often the
faster answer.** Jim, 3 September 2026: *"local is fine too, I don't care so
long as I can try it, whatever is quickest"*, and then the rule: **"I need
deployed when I'm using remote, and local is fine when I'm on my mac."**

So the question is not "preview or localhost", it is **where is he**:

- **At the Mac** — hand over the running dev server's URL, with its port and
  the feature's deep link on it, and **leave that server up**. Waiting ~10
  minutes for a preview build to publish something he could have opened
  immediately is a cost with nothing bought.
- **Remote** — the deploy preview, pulled fresh from the PR's newest preview
  comment, because a `localhost` URL is useless to him and reads as
  carelessness.

If you do not know where he is, say which one you are giving him and offer
the other; do not guess silently. And a localhost link carries the same
duties as a preview one: it lands on the feature, it is one sentence of what
he will see, the server stays running, and **it must work on a fresh profile
without him being told to clear anything** — stale content on a reused port
is a defect to fix, never a workaround to hand over.

**Struck 3 September 2026 — PR *numbers* are out too, not just PR URLs.**
This section used to say that referring to a PR by number in prose ("#340
adds the `/bridge` link") was fine and often necessary. Jim, on being given
a status update built around them: **"for PRs, ONLY give links to preview
deploys, otherwise I don't care."**

So a message to Jim identifies a piece of work by **the preview deploy URL
with a path that lands on the thing**, and by nothing else — no `#482`, no
branch name, no "the gate arch PR". Those are all the same fault in
different clothes: an identifier he has to go and look up before he can see
anything. He does not merge, he does not read diffs, and he has said twice
now that the number is of no use to him.

This is about **what Jim reads**. Numbers stay entirely normal in commit
messages, PR bodies, issue threads and agent briefs — that is how agents
find each other's work, and a brief without them would be useless.

If a preview genuinely does not exist for something (a CI-only change, a
workflow edit, a docs commit), say in one line what changed and that there
is nothing to look at. Do not substitute a number or a branch name to fill
the gap — a message with no link in it is fine when there is nothing to see.

**Every preview link carries one sentence saying what to look at — and if
there is nothing to look at, do not send the link.** Jim, 27 August 2026,
after being sent a preview of a service-worker fix and finding a game that
looked exactly like production: *"all you gave me was a link that looks
exactly the same as prod with literally nothing for me to check. Stop
wasting my time."* He was right. Opening a link, hunting for a difference,
and finding none is worse than being told nothing at all — it spends his
attention and returns nothing.

So, two rules, both absolute:

- **One sentence, before the link, naming the thing he will see and where.**
  Not what the PR does — what is different on screen and how to get to it.
  "Walk in from the gate; you now cross the railway on a bridge instead of
  a flat crossing" is a sentence. "Fixes the keyring outline" is not: it
  says nothing about what he is looking for or where to stand.
- **If the change is invisible or unplayable, send no link at all.** A CI
  check, a workflow edit, a seeded RNG, a regression test, a docs commit, a
  service-worker fix whose whole point is that a fresh visit looks
  identical — none of these has anything for him to see. Say in one line
  what changed and that there is nothing to look at. Do not manufacture a
  link so the message has one in it.

The tell that you are about to break this: you are writing "load it and
then reload" or "you won't see anything but…". If you cannot finish the
sentence "you will see X when you do Y", there is nothing to send.

Bear in mind that a *fresh* preview URL is a browser profile he has never
visited, so anything that only manifests for a returning player (a stale
cache, a save, an installed service worker) is by construction invisible
there. Those get verified by an agent's own measurement and reported as a
result, never handed to him as something to check.

**~~One caveat found the hard way, 26 August 2026: this sandbox's egress
policy returns 403 for `*.workers.dev`, for `curl` as well as for a headless
browser, so an agent here cannot verify a preview URL it hands over.~~**

**Struck 30 August 2026 — it is no longer true, and the striking matters more
than the deletion would.** A preview URL for PR #407 returned **HTTP 200** to
plain `curl` from this sandbox. Egress to `*.workers.dev` works. An agent here
**can** load a preview URL, and therefore **should**: "I could not check it"
has stopped being an available excuse.

What survives from the original note, because it was never about egress: take
the URL from the PR's own preview comment (**never assemble it** — the sha in
it is not one you can guess), and if for any reason you have not loaded it
yourself, say so in the same breath rather than implying you checked it. Two
links were once given to Jim that failed on him, and that is the failure being
guarded against.

The live domain `landofgoodplaces.blockstack.ing` is reachable too, so anything
already merged can and should be verified for real.
