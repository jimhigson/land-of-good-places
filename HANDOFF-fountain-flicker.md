# Fountain flicker
Cause: `ItemCull.viewsOf` moved the moon's `shadow.matrix` every frame, but `BulbLight` draws the moon's map only every other
frame at night. The frames between read the old map through the new matrix: stripes on all the ground whenever she changes height or walks.
Fix: the culler puts the matrix back. Test: `test/core/outOfSight.test.ts` (red with main's `itemCull.ts`).
