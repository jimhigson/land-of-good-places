# HANDOFF: jump out of the balloon with a parachute

Branch `feat/balloon-parachute`, stacked on `fix/balloon-eye-above-rim` (#1017, the open-sided basket). The draft PR's base is that branch.

## The ask

Jim, 21 Dec 2026: *"actually, being able to jump out with a parachute sounds fun, let's allow hitting 'jump' to jump out. Pets get them too (smaller ones)"*. Coordinator's spec:

- **Jump:** while riding the balloon, the normal jump control (keyboard, gamepad, on-screen hop) makes her leap out over the side. After a beat, a bright cute chute opens and she floats down.
- **Pets:** every pet with her jumps too, under smaller chutes in the pet's size and colours. That is the companion beside her and the pets in her backpack. They land near her and stay with her.
- **Descent:** gentle and slow, with a little sway. She steers with normal camera-relative movement (never tank controls), and the camera follows her and her pets down.
- **Landing:** soft, on walkable ground inside the park. Never a roof, water, a ride's track or outside the boundary. Steer the drift to the nearest good spot; a bad spot is never accepted, another is picked. Then the chutes fold away and she's on foot with her pets.
- **The balloon** carries on empty and comes back to its deck as normal.
- **Deep link:** `/parachute` boards the balloon and jumps at height.
- **Proof:**
  - jumps from several heights and directions on 2 or 3 parks;
  - with 0, 1 and 3 pets;
  - a landing-spot instrument with a control that catches a bad spot;
  - headless screenshots in portrait and landscape: the leap, the chutes open, mid-descent, the landing.
- **Art:** follow ART_DIRECTION.md on primitives versus authored geometry. If it needs Blender, tell the coordinator, who will ask the Artist.

## State

- Draft PR opened. A code map was requested from an Explore agent.
