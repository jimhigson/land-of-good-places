# Keeb-Kerb in four quarters

Pink, yellow, red, green, clockwise from the top left as you face him. The owner is
`src/minigames/keebKerb/look.ts`: `KEEB_KERB_LOOK.quarters`, `QUARTERS`, `quarterAt`, and
`fillQuarters` for canvas drawings. `pnpm run quarter:keeb-kerb` re-cut his two `.glb` files from
the checkerboard ones (body and arms only; slots, not colours): the cuts cross at his `middle` joint,
and the small file's body is the big one's, thinned, its face edge kept round. Each power has four colours in
`abilities.ts`. His house's chimney top is re-sculpted (`pnpm run sculpt:keeb-house`).
`check:keeb-kerb` holds the cuts straight and the order right.

His mouth: one number, `mouthOpen` in the pose, 0 to 1. `mouth.ts` is its shape, `figure.mouth.place()`
says where it is in the world, `scripts/lib/keebMouth.mts` makes the slit, the hollow, the tongue and the
shape key. A breath (`inhale`) opens it too; the wider wins. `/keeb-dinner?mouth` shows it large and slow.
The line that used to cross his face was between the face's two meshes: `inkedAsOne` (`core/inkLook.ts`).

Left to follow once merged to main: the stories (#1263), shirts (#1270). The firework (#1266) is done.
