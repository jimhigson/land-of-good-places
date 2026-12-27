/** The spotlights round the statue as they are modelled (`art/sculta/statue_light.sculta`), metres, each in its own frame: its foot at 0, looking along +z. */
export const STATUE_LIGHT = {
  /** The middle of the drum, over the ground, and how far in front of it the glass is. */
  pivot: 0.47,
  lens: 0.2,
  /** How far up it looks, radians. */
  tilt: (31 * Math.PI) / 180,
  /** The ground it takes. */
  radius: 0.35,
} as const;
