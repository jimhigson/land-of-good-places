"""Exports the Sky Cruiser's station and ticket booth to ``src/art/assets/cruiserStation.glb``.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/cruiser_station_export.py

``cruiser_station_build.py`` writes ``art/blend/cruiser_station.blend``; this
reads it back and writes both collections into one ``.glb``: the ``cs-*``
nodes (the station, in its own frame) and the ``cb-*`` nodes (the booth, in
the mini-game booth's frame). The build is the assertive half, the export
fast and dumb, as for every kit here.

**The node set is asserted against ``src/art/models/cruiserStation.ts``'s
style table**: every node exported has a colour there and every row names a
node — a node that silently lost its colour row would render magenta, and a
row whose node was renamed paints nothing.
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

BLEND = os.path.join(REPO, "art", "blend", "cruiser_station.blend")
STYLES = os.path.join(REPO, "src", "art", "models", "cruiserStation.ts")
GLB = os.path.join(REPO, "src", "art", "assets", "cruiserStation.glb")


def style_rows():
    source = open(STYLES, encoding="utf-8").read()
    rows = set(re.findall(r"^\s*'(c[sb]-[\w-]+)':\s*\{", source, re.MULTILINE))
    assert rows, f"{STYLES} has no style rows"
    return rows


def main() -> None:
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    objects = [o for c in bpy.data.collections if c.name in ("station", "booth") for o in c.objects if o.type == "MESH"]
    assert objects, f"{BLEND} has no station — run cruiser_station_build.py first"
    names = {o.name for o in objects}
    rows = style_rows()
    assert names == rows, (
        f"node set and cruiserStation.ts disagree: built but uncoloured {sorted(names - rows)}, "
        f"coloured but not built {sorted(rows - names)}"
    )
    total = 0
    for obj in objects:
        location, rotation, scale = obj.matrix_world.decompose()
        assert location.length < 1e-6 and abs(rotation.angle) < 1e-6 and max(abs(s - 1) for s in scale) < 1e-6, (
            f"{obj.name} leaves Blender transformed; bake placement into vertices"
        )
        assert len(obj.data.uv_layers) == 0, f"{obj.name} carries UVs nobody paints"
        obj.data.calc_loop_triangles()
        total += len(obj.data.loop_triangles)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=GLB,
        export_format="GLB",
        use_selection=True,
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
    print(f"\ncruiser_station_export: {len(objects)} nodes, {total} triangles -> {os.path.relpath(GLB, REPO)} ({os.path.getsize(GLB)} bytes)\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
