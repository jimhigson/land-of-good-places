# Less memory while the park loads

Judged by the page's highest memory while loading, in WebKit, main and branch in turn.

- **What sets the peak.** What is alive plus the garbage since the last clean-up. WebKit waits until its heap has about doubled, so garbage counts. At 2.5 s about 250-300 MB is alive and the page holds 900.
- **Node's figures mislead.** V8 boxes numbers and WebKit does not, so Node's biggest "allocators" were partly not there. Measure in WebKit (`JSC_logGC=1`, and a forced clean-up between steps).
- **Tried and dropped.** Taking the physics engine's memory at once: fewer clean-ups, higher peak.
- **Same park.** Meshes, colliders, physics snapshot, route map, claims and race schedules hash the same as main's.
- **Left, biggest first (MB made, WebKit).** Kerb 119, shops 54, slide cameras 65, the route map's lay about 100 each time.
