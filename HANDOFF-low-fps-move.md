# HANDOFF: low-fps-move (on PR #896, branch fix/main-green-rapier)

Scope (Jim, 11 Dec, via coordinator): **no low-fps work** — "I don't care about 12fps nonsense".
Sub-stepping was built (66133ecdd) and reverted (8ee56f02b). The 12/15/20 fps cases are deleted from
check:radial-hop and check:deck-fallthrough (b70f998f6). Then: tap-dash.

## radial-hop: GREEN (exit 0) at 60/30 fps. Worst drift 4.0 mm (30 fps), tol 10 mm.

## deck-fallthrough: still RED at 30/60 fps — reported, not fixed (per scope). Two causes, neither low-fps:
1. **Steep decks (1.3/1.67/2.4), every frame rate, 16 of 32 runs (all the "up" runs).** Not a fall-through:
   up a deck steeper than her climb she slides back down and off its FOOT (the deck floats 6 m up), falls,
   and her stick walks her back UNDER the deck while falling. The check counts "under the deck within its
   span" as lost. Traced: scripts/zz-diag-deck.mts 1.3 60 0 0 1 (untracked). Proposed instrument fix
   (I was refused making it as "editing a check"): end a run when she leaves by an END (up run: m.a < a0;
   down run: m.a > a1) — going round the end is not going through. Also arrival should be the end line
   crossed on top (m.a past a1-0.5m with height ok OR past a1), else a sprint whose frame > 0.5 m skips
   the window (was the 12/15 fps "did not get to the top (100%)"; 20 fps sprint 0.555 m/frame would too).
2. **Rim 2.4 deck, sprinting DOWN at 60 fps, 4 runs leave by its side** (and so "not to the bottom").
   Real Player bug: Player.move turns the body's walk back into a plan walk by dropping its height and
   rescaling; the body laid it on the ground along her up, shortening the part along the lean, so every
   frame the part across the lean grows by 1/cos^2(lean) (2x at 45 deg). In the air off a steep deck at the
   rim she drifts 3 m sideways. Fix (tested: drift gone, she arrives; radial-hop + collision tests still
   pass) — undo the lay: plan = walked - up * (walked.y / up.y), rescaled to |walked|. Patch:

```diff
diff --git a/src/entities/Player.ts b/src/entities/Player.ts
index ebfd6a247..a9cd33c1b 100644
--- a/src/entities/Player.ts
+++ b/src/entities/Player.ts
@@ -1542,14 +1542,30 @@ export class Player implements GameSystem {
     // carried her and in the direction it went. A wall takes speed away and
     // never adds it. Mostly taken away is {@link blocked}: a dash
     // (`TapNavigator`) walks until it is past whatever she met.
+    //
+    // **Back to a plan walk by undoing how the body laid it**, not by dropping
+    // its height. The body lays her plan walk onto the ground along her up
+    // (`CharacterBody.move`), which shortens the part of it along the way up
+    // leans; dropping the height of what it moved did not lengthen that part
+    // back, so every frame the part *across* the lean grew against it — by
+    // 1/cos² of her lean a frame, double at 45°. Out at the rim, pushed
+    // straight down a steep deck, she flew off it and drifted 3 m sideways
+    // in the air, off its side (check:deck-fallthrough, 60 fps). The plan walk
+    // that lays onto what she moved is that move less as much of up as cancels
+    // its height: exactly the walk the body was given, when nothing turned it.
     this.blockedValue = false;
     if (dt > 0) {
-      const moved = body.velocity.length();
-      const across = Math.hypot(body.velocity.x, body.velocity.z);
+      const walked = body.velocity;
+      const moved = walked.length();
       this.blockedValue = speedBefore > 1 && moved < speedBefore * 0.5;
       if (moved <= speedBefore + 1e-6) {
+        const up = body.up;
+        const unlay = Math.abs(up.y) > 0.1 ? walked.y / up.y : 0;
+        const planX = walked.x - up.x * unlay;
+        const planZ = walked.z - up.z * unlay;
+        const across = Math.hypot(planX, planZ);
         const scale = across > 1e-9 ? moved / across : 0;
-        this.velocity.set(body.velocity.x * scale, 0, body.velocity.z * scale);
+        this.velocity.set(planX * scale, 0, planZ * scale);
       }
     }
 
```

## tap-dash (shard 19): in progress
- Local baseline: 15 failures (seeds 5/0/9/13; slowest 7.97 s seed 9; seed 13 one dash gave up 142 m out).
- Seed 9 longest (238 m, 60 fps) traced (scripts/zz-diag-dash.mts, ZZ_TRACE=1 LGP_TAP_DASH_CHILD=1 LGP_SEED=9):
  11 "blocked" events, ALL against people: NPC children (frozen in the check: it never runs NpcSystem) and
  her own companions. 2.5 s stuck circling child Iris with both pets pressed round her at (-36.6,-44.9).
  Each block = DASH_RECOVER_SECONDS at a walk. Pets fall 20-140 m behind.
