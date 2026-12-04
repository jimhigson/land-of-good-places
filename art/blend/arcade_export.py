"""Exports the arcade (#791) to its two shipped assets.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/arcade_export.py

``arcade_build.py`` writes ``art/blend/arcade.blend``; this reads it back and
writes:

* ``src/art/assets/arcade.glb`` — the ``exterior`` collection. Loads with the
  park.
* ``src/art/assets/arcadeRoom.glb`` — the ``room`` collection and every
  ``cab-<model>`` collection. A lazy chunk, fetched when she goes in.

The build is slow and assertive, the export fast and dumb, as for every kit
here (``reptile_house_export.py``).

**The node set is asserted against ``src/art/models/arcadeStyles.ts``**: every
node exported has a colour row there, and every row names a node that is
exported. A node that silently loses its colour row renders magenta; a row
whose node was renamed paints nothing — both are failures here, not in the
park.

``--background --factory-startup`` deliberately: this must never touch a
running interactive Blender.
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

BLEND = os.path.join(REPO, "art", "blend", "arcade.blend")
STYLES = os.path.join(REPO, "src", "art", "models", "arcadeStyles.ts")
EXTERIOR_GLB = os.path.join(REPO, "src", "art", "assets", "arcade.glb")
ROOM_GLB = os.path.join(REPO, "src", "art", "assets", "arcadeRoom.glb")


def style_rows():
    """``{node: body}`` for every row of the three style tables."""
    source = open(STYLES, encoding="utf-8").read()
    rows = {
        name: body
        for name, body in re.findall(r"^\s*'([a-z][\w-]*)':\s*\{([^}]*)\}", source, re.MULTILINE)
        if "colour:" in body  # a style row, not a livery
    }
    assert rows, f"{STYLES} has no style rows"
    return rows


def export(path, objects) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        # Shape and nothing else: every colour is in arcadeStyles.ts.
        export_materials="NONE",
        export_normals=True,
        # On, for the painted nodes only (asserted below): the screens and
        # the marquees the game draws a canvas onto.
        export_texcoords=True,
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


def check(objects, rows) -> int:
    total = 0
    for obj in sorted(objects, key=lambda o: o.name):
        location, rotation, scale = obj.matrix_world.decompose()
        assert max(abs(scale[i] - 1.0) for i in range(3)) < 1e-6, f"{obj.name} leaves Blender scaled"
        assert abs(rotation.angle) < 1e-6, f"{obj.name} leaves Blender rotated by {math.degrees(rotation.angle):.3f}°"
        assert location.length < 1e-6, f"{obj.name} leaves Blender at {tuple(location)}; bake placement into vertices"
        painted = "painted: true" in rows[obj.name]
        has_uvs = len(obj.data.uv_layers) > 0
        assert has_uvs == painted, (
            f"{obj.name} {'carries' if has_uvs else 'is missing'} a UV layer and is "
            f"{'' if painted else 'not '}a painted node in arcadeStyles.ts"
        )
        obj.data.calc_loop_triangles()
        total += len(obj.data.loop_triangles)
    return total


def main() -> None:
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    print("\narcade_export — from", BLEND)
    rows = style_rows()

    def meshes_in(prefixes):
        out = []
        for coll in bpy.data.collections:
            if any(coll.name == p or coll.name.startswith(p) for p in prefixes):
                out.extend(o for o in coll.objects if o.type == "MESH")
        return out

    exterior = meshes_in(("exterior",))
    room = meshes_in(("room", "cab-"))
    assert exterior and room, f"{BLEND} is missing a collection — run arcade_build.py first"

    names = {o.name for o in exterior} | {o.name for o in room}
    assert names == set(rows), (
        f"node set and arcadeStyles.ts disagree: built but uncoloured {sorted(names - set(rows))}, "
        f"coloured but not built {sorted(set(rows) - names)}"
    )
    assert all(o.name.startswith("ext-") for o in exterior), "a non-ext node is in the exterior"
    assert all(o.name.startswith(("room-", "cab-")) for o in room), "a stray node is in the room"

    for path, objects, label in ((EXTERIOR_GLB, exterior, "exterior"), (ROOM_GLB, room, "room + cabinets")):
        tris = check(objects, rows)
        export(path, objects)
        print(f"  {label}: {len(objects)} nodes, {tris} triangles → {os.path.relpath(path, REPO)} ({os.path.getsize(path)} bytes)")
    print()


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
