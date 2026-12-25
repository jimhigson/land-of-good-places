"""Exports the pets' authored meshes to the shipped asset.

    blender --background --factory-startup --python-exit-code 1 \
        --python art/blend/pets_export.py

``pets_build.py`` writes ``art/blend/pets.blend``; this reads it back and writes
``src/art/assets/pets.glb`` — quantized (``glb_quantize.py``), because the pets
ship in the boot set — which ``pnpm run pack:pets`` turns into the module
the game imports. ``pnpm run blend:pets`` runs all three. Same split as the
castle's and the reptile kits': the build is slow and assertive, the export
fast and dumb.

``--background --factory-startup`` deliberately: this must never touch a
running interactive Blender.
"""

import math
import os
import sys
import traceback

import bpy

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

# The build owns the node list; this asks rather than keeping a second copy.
from pets_build import BLEND, DERIVED_NORMALS, EMPTIES, EXPECTED, HINGED, PAINTED  # noqa: E402
from blendkit import REPO  # noqa: E402
from glb_quantize import quantize_glb  # noqa: E402

GLB = os.path.join(REPO, "src", "art", "assets", "pets.glb")


def export() -> None:
    bpy.ops.export_scene.gltf(
        filepath=GLB,
        export_format="GLB",
        use_selection=False,
        # Shape only: every colour comes from PALETTE/ART in pets.ts.
        export_materials="NONE",
        export_normals=True,
        # On, because `critter-head` carries the face window in its own UVs.
        export_texcoords=True,
        export_tangents=False,
        export_cameras=False,
        export_lights=False,
        # On, for `critter-head`'s `faceWindow` (`pets_build.py`).
        export_extras=True,
        export_animations=False,
        export_skins=False,
        export_apply=False,
        export_yup=True,
    )


def main() -> None:
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    print("\npets_export — from", BLEND)
    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    names = {obj.name for obj in meshes}
    assert names == EXPECTED, f"{BLEND} has {sorted(names - EXPECTED)} unexpected and {sorted(EXPECTED - names)} missing — rerun pets_build.py"
    empties = {obj.name for obj in bpy.data.objects if obj.type == "EMPTY"}
    assert empties == EMPTIES, f"{BLEND} has empties {sorted(empties ^ EMPTIES)} out of step — rerun pets_build.py"
    for obj in bpy.data.objects:
        assert obj.parent is None, f"{obj.name} is parented: every node is written in the pet's own space"
    for obj in sorted(meshes, key=lambda o: o.name):
        location, rotation, scale = obj.matrix_world.decompose()
        assert max(abs(scale[i] - 1.0) for i in range(3)) < 1e-6, f"{obj.name} leaves Blender scaled"
        assert abs(rotation.angle) < 1e-6, f"{obj.name} leaves Blender rotated by {math.degrees(rotation.angle):.3f}°"
        if obj.name in HINGED:
            assert location.length > 1e-6, f"{obj.name} is a hinged node with no pivot"
        else:
            assert location.length < 1e-6, f"{obj.name} leaves Blender translated; only hinged nodes carry a pivot"
        has_uvs = bool(obj.data.uv_layers)
        if has_uvs and obj.name not in PAINTED:
            obj.data.uv_layers.remove(obj.data.uv_layers[0])
        assert bool(obj.data.uv_layers) == (obj.name in PAINTED), f"{obj.name}: UVs and PAINTED disagree"
    export()
    # The pets ship in the boot set: 16-bit positions and byte normals.
    sizes = quantize_glb(GLB, DERIVED_NORMALS)
    print(f"  {len(meshes)} nodes exported ({len(PAINTED)} painted, {len(HINGED)} hinged), quantized:")
    for name, size in sorted(sizes.items(), key=lambda item: -item[1]):
        print(f"    {name:22s} {size:7d} bytes")
    print("  wrote", GLB, f"({os.path.getsize(GLB)} bytes)\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
