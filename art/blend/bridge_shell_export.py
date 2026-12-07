"""Export a park's one-shell railway bridges to glTF.

    blender --background --factory-startup --python-exit-code 1 \\
      --python art/blend/bridge_shell_export.py -- [seed]

Reads ``art/blend/bridge_shell/seed-<seed>.blend`` (built by
``bridge_shell_build.py``) and writes ``seed-<seed>.glb`` beside it: one mesh
per bridge, its stone material with the shared grain albedo and normal map,
per-stone tone as ``COLOR_0``, smooth normals split only at the creases, and
each bridge's ``skeletonSha256`` and ``geometrySha256`` in its node's extras
(the hooks phase 2's stale check reads).

**No tangents.** Blender's MikkTSpace tangents are not bit-reproducible — two
exports of one identical mesh differed in one float of 130,776, by 1e-4 — and
the build is meant to be byte-identical from one run to the next, so a rebuilt
park never churns a committed asset. three.js needs none: a material with a
``normalMap`` and no ``tangent`` attribute derives the tangent frame from
screen-space derivatives, which is ample for a gentle tiling map, and the file
is a quarter smaller without them.

The file the game would load is the file the manifold check and the renders
are run on, so what is proved closed is what would be drawn.
"""

import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bridge_shell_constants as C  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
seed = argv[0] if argv else "5"
src = os.path.join(C.OUT_DIR, f"seed-{seed}.blend")
out = os.path.join(C.OUT_DIR, f"seed-{seed}.glb")

bpy.ops.wm.open_mainfile(filepath=src)
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=False,
    export_yup=True,
    export_apply=False,
    export_normals=True,
    export_tangents=False,
    export_vertex_color="ACTIVE",
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_extras=True,
    export_cameras=False,
    export_lights=False,
)
print("EXPORTED", out, os.path.getsize(out), "bytes")
