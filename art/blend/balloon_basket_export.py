"""Exports the balloon basket to ``src/art/assets/balloonBasket.glb``.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/balloon_basket_export.py

``balloon_basket_build.py`` writes ``art/blend/balloon_basket.blend``. This
reads it back and writes the ``bb-*`` nodes, in the basket's own frame, into
one ``.glb``, quantized (``glb_quantize.py``: 16-bit positions, every normal
derived at load). ``pnpm run pack:balloon-basket`` turns that into the module
the game imports. ``pnpm run blend:balloon-basket`` runs all three. As in
every kit here, the build is the half that asserts, and the export is quick
and simple.

**The node set is asserted against ``src/art/models/hotAirBalloon.ts``'s
style table.** Every node exported has a colour there, and every row names
a node. A node that silently lost its colour row would render magenta, and a
row whose node was renamed would paint nothing.
"""

import math
import os
import re
import sys
import traceback

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import REPO  # noqa: E402
from balloon_basket_build import BLEND, EMPTIES, MESH_NODES  # noqa: E402
from glb_quantize import quantize_glb  # noqa: E402

STYLES = os.path.join(REPO, "src", "art", "models", "hotAirBalloon.ts")
GLB = os.path.join(REPO, "src", "art", "assets", "balloonBasket.glb")


def style_rows():
    source = open(STYLES, encoding="utf-8").read()
    rows = set(re.findall(r"^\s*'(bb-[\w-]+)':\s*\{", source, re.MULTILINE))
    assert rows, f"{STYLES} has no style rows"
    return rows


def main() -> None:
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    names = {o.name for o in meshes}
    assert names == set(MESH_NODES), f"{BLEND} has {sorted(names)}, the build makes {sorted(MESH_NODES)} — rerun balloon_basket_build.py"
    empties = {o.name for o in bpy.data.objects if o.type == "EMPTY"}
    assert empties == set(EMPTIES), f"{BLEND} has empties {sorted(empties)}, the build makes {sorted(EMPTIES)}"
    rows = style_rows()
    assert names == rows, (
        f"node set and hotAirBalloon.ts disagree: built but uncoloured {sorted(names - rows)}, "
        f"coloured but not built {sorted(rows - names)}"
    )
    total = 0
    for obj in meshes:
        location, rotation, scale = obj.matrix_world.decompose()
        assert location.length < 1e-6 and abs(rotation.angle) < 1e-6 and max(abs(s - 1) for s in scale) < 1e-6, (
            f"{obj.name} leaves Blender transformed; bake placement into vertices"
        )
        assert obj.parent is None, f"{obj.name} is parented: every node is written in the basket's own frame"
        assert len(obj.data.uv_layers) == 0, f"{obj.name} carries UVs nobody paints"
        obj.data.calc_loop_triangles()
        total += len(obj.data.loop_triangles)
    for name in EMPTIES:
        obj = bpy.data.objects[name]
        _, rotation, scale = obj.matrix_world.decompose()
        assert abs(rotation.angle) < 1e-6 and max(abs(s - 1) for s in scale) < 1e-6, f"{name} is a place, not a frame: translation only"
    bpy.ops.export_scene.gltf(
        filepath=GLB,
        export_format="GLB",
        use_selection=False,
        export_materials="NONE",
        export_normals=True,
        export_texcoords=False,
        export_tangents=False,
        export_vertex_color="NONE",
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_animations=False,
        export_skins=False,
        export_apply=False,
        export_yup=True,
    )
    # Every node is smooth all over, so its normals are its own vertex normals:
    # none ship, and `hotAirBalloon.ts` derives them at load.
    sizes = quantize_glb(GLB, frozenset(MESH_NODES))
    print(f"\nballoon_basket_export: {len(meshes)} nodes, {total} triangles, quantized:")
    for name, size in sorted(sizes.items(), key=lambda item: -item[1]):
        print(f"    {name:12s} {size:7d} bytes")
    print(f"  wrote {os.path.relpath(GLB, REPO)} ({os.path.getsize(GLB)} bytes)\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
