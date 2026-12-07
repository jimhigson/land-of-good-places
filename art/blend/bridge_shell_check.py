"""Is a bridge one closed shell? A headless manifold report, with an exit code.

    blender --background --factory-startup --python-exit-code 1 \\
      --python art/blend/bridge_shell_check.py -- <mesh.obj|mesh.glb> [report.json]

Every mesh object in the file is joined into ONE mesh first — the question is
about the bridge as drawn, not about any one of its parts — and then welded by
distance (``WELD``), so two parts that merely *touch* at coincident vertices
are counted as connected, exactly as generously as the old tooling did. What is
left must be:

* **0 boundary edges** — an edge with one face is an open edge: a hole, or a
  sheet that only looks closed because something else is standing in front of
  its edge;
* **0 edges with more than two faces** — fins, T-junctions and pieces pushed
  through each other along a shared seam;
* **0 wire edges and 0 loose vertices**;
* **1 piece** — connected components by shared edges;
* **0 inconsistently wound edges** — the two faces on an edge must traverse it
  in opposite directions, or the "solid" has no inside;
* **positive volume** — the normals point out.

It prints one ``BRIDGE-SHELL`` line and exits 1 on any failure, so it can be
watched going red: run it on today's bridge (exported with
``scripts/export-bridge-obj.mts``) for the control.
"""

import json
import os
import sys

import bmesh
import bpy

WELD = 0.0005  # metres: half a millimetre, the threshold the old diag used

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
if not argv:
    raise SystemExit("usage: ... --python bridge_shell_check.py -- <mesh.obj|mesh.glb> [report.json]")
src = argv[0]
out = argv[1] if len(argv) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
if src.lower().endswith(".obj"):
    bpy.ops.wm.obj_import(filepath=src, forward_axis="NEGATIVE_Z", up_axis="Y")
elif src.lower().endswith((".glb", ".gltf")):
    bpy.ops.import_scene.gltf(filepath=src)
else:
    raise SystemExit(f"bridge_shell_check: cannot read {src}")

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
parts = [o.name for o in meshes]
bm = bmesh.new()
for obj in meshes:
    other = bmesh.new()
    other.from_mesh(obj.data)
    other.transform(obj.matrix_world)
    tmp = bpy.data.meshes.new("tmp")
    other.to_mesh(tmp)
    other.free()
    bm.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)

verts_before = len(bm.verts)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=WELD)
bm.verts.ensure_lookup_table()
bm.edges.ensure_lookup_table()
bm.faces.ensure_lookup_table()

boundary = [e for e in bm.edges if len(e.link_faces) == 1]
multi = [e for e in bm.edges if len(e.link_faces) > 2]
wire = [e for e in bm.edges if len(e.link_faces) == 0]
loose = [v for v in bm.verts if not v.link_edges]
inconsistent = 0
for e in bm.edges:
    if len(e.link_faces) != 2:
        continue
    a, b = e.verts
    dirs = []
    for f in e.link_faces:
        for loop in f.loops:
            if loop.edge == e:
                dirs.append(loop.vert == a)
    if len(dirs) == 2 and dirs[0] == dirs[1]:
        inconsistent += 1

# Connected pieces, by shared edges.
seen = set()
pieces = 0
for v in bm.verts:
    if v.index in seen:
        continue
    pieces += 1
    stack = [v]
    seen.add(v.index)
    while stack:
        cur = stack.pop()
        for e in cur.link_edges:
            w = e.other_vert(cur)
            if w.index not in seen:
                seen.add(w.index)
                stack.append(w)

# Open-edge loops: connected runs of boundary edges, with their extent.
adj = {}
for e in boundary:
    a, b = e.verts
    adj.setdefault(a.index, []).append(b.index)
    adj.setdefault(b.index, []).append(a.index)
loops = 0
loop_seen = set()
for start in adj:
    if start in loop_seen:
        continue
    loops += 1
    stack = [start]
    loop_seen.add(start)
    while stack:
        cur = stack.pop()
        for w in adj[cur]:
            if w not in loop_seen:
                loop_seen.add(w)
                stack.append(w)

volume = bm.calc_volume(signed=True) if not boundary else None
tris = sum(len(f.verts) - 2 for f in bm.faces)
report = {
    "file": os.path.basename(src),
    "parts": len(parts),
    "part_names": parts,
    "weld_m": WELD,
    "verts_before_weld": verts_before,
    "verts": len(bm.verts),
    "faces": len(bm.faces),
    "triangles": tris,
    "boundary_edges": len(boundary),
    "boundary_loops": loops,
    "multi_face_edges": len(multi),
    "wire_edges": len(wire),
    "loose_verts": len(loose),
    "pieces": pieces,
    "inconsistent_winding_edges": inconsistent,
    "signed_volume_m3": volume,
}
ok = (
    not boundary
    and not multi
    and not wire
    and not loose
    and pieces == 1
    and inconsistent == 0
    and volume is not None
    and volume > 0
)
report["closed_shell"] = ok
bm.free()
if out:
    with open(out, "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=1)
print(
    "BRIDGE-SHELL",
    "PASS" if ok else "FAIL",
    json.dumps({k: report[k] for k in report if k not in ("part_names", "file")}),
)
sys.exit(0 if ok else 1)
