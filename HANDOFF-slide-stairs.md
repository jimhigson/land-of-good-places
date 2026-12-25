# Slide steps (#1045)

- Measured: the slide starts above the castle roof on **all 16** parks, 2.88 m (park 13) to 5.69 m (park 15). No park needs none.
- One owner of height and place, both roofs: `src/world/slide/steps.ts`; sizes `stepsSize.ts`; model `art/sculta/slide_steps.sculta` -> `art/models/slideSteps.ts`.
- Boarding is standing on the platform (`onStepsPlatform`). The roof garden's slide gap is gone: the battlement and its guard run under the chute.
- Check: `check:slide-steps` (16 parks, built meshes, real player). Link: `/slide-steps?seed=15`.
