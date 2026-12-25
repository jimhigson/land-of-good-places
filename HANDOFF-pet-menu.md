# The menu of pets in her backpack

`src/ui/PetMenu.ts`, mounted last in the HUD's top row (`order: 1`, so a button
added later lands before it). Who is listed: `companionsInBackpack` (store).
Bringing one out: `Parade.bringOut`, the backpack hop played backwards.

- Keys: action `pets` = B / pad button 11 (R3). `PetMenu.control` has the
  controls while open and `InputSystem.silence()` keeps them from her.
- Heads: `thingIcon.ts` kind `petHead`, made behind a cover by `companionThings`.
- Look at it: `/spawn?pos=21,-15&facing=0&bagpets=12&seed=0`.
- Proof: `test/ui/petMenu.test.ts`.
- Not done: a pet built as she plays (this, "Come along!", the line's turns) can
  link a shader the first time: Twinkle Star one, Keeb-Kerb three.
