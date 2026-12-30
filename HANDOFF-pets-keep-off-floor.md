# Pets keep off a scene's floor

- Cause: strolls are planned round the floor, but a pet sliding along another one (or carried on by its last step) left its line and went onto it. `ParadeMember.keepOffFloor` does not take that step; the pet picks somewhere else.
- One already on the floor looks for a way off every frame, not one in eight, and does not stroll off at its idle pace.
- `check:pet-personality` stages 10 scenes in each place, not one: on main (659b44cfe) five of the 20 had a pet back on and one was slow to clear.
