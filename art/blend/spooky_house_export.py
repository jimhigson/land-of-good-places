"""Exports the Spooky House's outside to the shipped asset.

    blender --background --factory-startup --python-exit-code 1 \
        --python art/blend/spooky_house_export.py

``spooky_house_build.py`` writes ``art/blend/spooky_house.blend``; this reads it
back and writes ``src/art/assets/spookyHouse.glb``. The gate arch's split, for
the gate arch's reason: the build is assertive, the export is fast and dumb,
and a colour tweak in ``src/art/models/spookyHouse.ts`` needs neither.

``--background --factory-startup`` deliberately: this must never touch a
running interactive Blender.
"""

import math
import os
import sys
import traceback

import bpy

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GLB = os.path.join(REPO, "src", "art", "assets", "spookyHouse.glb")
BLEND = os.path.join(REPO, "art", "blend", "spooky_house.blend")

#: Every node the game expects, and it colours each one
#: (`SPOOKY_HOUSE_STYLES` in `src/art/models/spookyHouse.ts`). Asserted, so a
#: part that silently goes missing fails here rather than in the park.
EXPECTED = {
    "spooky-plinth",
    "spooky-walls",
    "spooky-trim",
    "spooky-windows",
    "spooky-door",
    "spooky-boards",
    "spooky-roof",
    "spooky-roof-trim",
    "spooky-hood",
    "spooky-chimney",
    "spooky-ghost",
    "spooky-ghost-face",
}


def export() -> None:
    bpy.ops.export_scene.gltf(
        filepath=GLB,
        export_format="GLB",
        use_selection=False,
        # Shape only: every colour comes from the game's table.
        export_materials="NONE",
        export_normals=True,
        # Nothing is painted, so nothing carries UVs.
        export_texcoords=False,
        export_tangents=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_animations=False,
        export_skins=False,
        export_apply=False,
        export_yup=True,
    )


def main() -> None:
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    print("\nspooky_house_export — from", BLEND)
    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    assert meshes, f"{BLEND} has no meshes — run spooky_house_build.py first"

    names = {obj.name for obj in meshes}
    assert names == EXPECTED, (
        f"node set changed: built but unexpected {sorted(names - EXPECTED)}, "
        f"expected but missing {sorted(EXPECTED - names)}"
    )

    for obj in sorted(meshes, key=lambda o: o.name):
        # Every part is authored in the house's own frame with its placement
        # baked into its vertices, so any transform at all is a mistake.
        location, rotation, scale = obj.matrix_world.decompose()
        assert max(abs(scale[i] - 1.0) for i in range(3)) < 1e-6, f"{obj.name} leaves Blender scaled"
        assert abs(rotation.angle) < 1e-6, f"{obj.name} leaves Blender rotated by {math.degrees(rotation.angle):.3f}°"
        assert location.length < 1e-6, f"{obj.name} leaves Blender at {tuple(round(v, 4) for v in location)}"
        assert len(obj.data.uv_layers) == 0, f"{obj.name} carries a UV layer, and nothing here is painted"
        print(f"  {obj.name}: {len(obj.data.polygons)} faces")

    export()
    print(f"  {len(meshes)} nodes exported")
    print("  wrote", GLB, f"({os.path.getsize(GLB)} bytes)\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
