/**
 * Shapes `check:triangle-budget` finds over their budget, each with the reason
 * it is. May only shrink: a line here is one somebody looked at.
 */
export const TRIANGLE_DEBTS: Readonly<Record<string, { triangles: number; why: string }>> = {
  "tree-lights > tree-light-bulbs:tiles > tree-light-bulbs": { triangles: 80, why: "The drawn line round a bulb beside her must read as a circle; 48 and then 20 further off." },
  "fairy-lights > fairy-bulbs:tiles > fairy-bulbs": { triangles: 80, why: "The drawn line round a bulb beside her must read as a circle; 48 and then 20 further off." },
  "far-scenery > far-trees-canopies": { triangles: 80, why: "Spread round the whole planet; the horizon hides all but about a hundred at once." },
  "arcade-claw-machine > claw-machine > claw": { triangles: 732, why: "The model, of 40 parts in one: it needs a lighter one." },
  "rr-tortoise-shell > baby-snake.coral > baby-snake-coil": { triangles: 1088, why: "The model, simplified as far as its coil keeps its curve." },
  "claw-machine > claw-machine-at-rest > claw-machine-at-rest-body": { triangles: 8234, why: "The model, of 40 parts in one: it needs a lighter one." },
  "claw-machine > claw-machine-body > claw-machine-body-body": { triangles: 12428, why: "The model, of 40 parts in one: it needs a lighter one." },
  "building-shell-floor-# > great-hall-diners-# > crowd:BufferGeometry": { triangles: 1348, why: "A child's hair, drawn in full only for one who nearly fills the picture." },
  "castle-furniture-# > castle.feast.goblet > feast-goblet": { triangles: 160, why: "The castle's model." },
  "hotel:hotel.lobby > hotel.breakfast.cheerios > food-cheerios": { triangles: 600, why: "The breakfast's model, on one table." },
  "far-scenery > far-trees-trunks": { triangles: 24, why: "Spread round the whole planet; the horizon hides all but about a hundred at once." },
  "hat.cap > hat.cap:fit > hoodShell": { triangles: 2752, why: "A hood is two skins and a hem that must stay one curve round her face." },
  "logFlume > logFlume:splash > logFlume:wet picture": { triangles: 5096, why: "A grid the water bends the picture through; drawn for a second at the splash." },
  "hotel:hotel.lobby > hotel.breakfast.shreddies > food-shreddies": { triangles: 396, why: "The breakfast's model, on one table." },
  "the-reptile-house-inside > rp-fern-frond": { triangles: 308, why: "The reptile house's plants: a frond is many leaflets." },
  "arcade-claw-machine > claw-machine > drop-button": { triangles: 334, why: "The model, of 40 parts in one: it needs a lighter one." },
  "hat.cap > hat.cap:fit > BufferGeometry": { triangles: 1280, why: "A hood's own parts, worn by one child at a time." },
  "hat.puff:fit > hat.puff:mount > BufferGeometry": { triangles: 476, why: "A hood's own parts, worn by one child at a time." },
  "hat.puff:fit > hat.puff:mount > hoodShell": { triangles: 2548, why: "A hood is two skins and a hem that must stay one curve round her face." },
  "hat.ripikaHat > hat.ripikaHat:fit > hoodShell": { triangles: 1968, why: "A hood is two skins and a hem that must stay one curve round her face." },
  "hotAirBalloon > prop.parachute > parachute:canopy": { triangles: 360, why: "One, in the balloon's basket." },
  "the-planetarium-inside > planetarium-dome": { triangles: 1104, why: "Not a ball but the room's own roof, 17 m across: its edge stands against the sky and must read as round." },
};
