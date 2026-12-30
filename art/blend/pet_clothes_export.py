"""Exports the pets' clothes to the shipped asset.

**These scripts no longer make the shipped file.** The hats are Sculta's now
(``art/sculta/pet_hats.sculta``), and the coats, dresses and shoes in
``src/art/assets/petClothes.glb`` have since had their linings taken out
(``scripts/lighten-pet-clothes.mts``). Kept as the record of how those were shaped.

    blender --background --factory-startup --python-exit-code 1 \
        --python art/blend/pet_clothes_export.py

``pet_clothes_build.py`` writes ``art/blend/pet_clothes.blend``; this reads it
back and writes ``src/art/assets/petClothes.glb``, quantized
(``glb_quantize.py``), which ``pnpm run models`` holds to its budget;
the game fetches it once a pet has something on. ``pnpm run blend:pet-clothes``
runs all three. Same split as the pets': the build is slow and assertive, the
export fast and dumb.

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
from pet_clothes_build import BLEND, EXPECTED, HINGED  # noqa: E402
from blendkit import REPO  # noqa: E402
from glb_quantize import quantize_glb  # noqa: E402

GLB = os.path.join(REPO, "src", "art", "assets", "petClothes.glb")


def export() -> None:
    bpy.ops.export_scene.gltf(
        filepath=GLB,
        export_format="GLB",
        use_selection=False,
        # Shape only: every colour comes from PET_GARMENTS in petClothes.ts.
        export_materials="NONE",
        export_normals=True,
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
    print("\npet_clothes_export — from", BLEND)
    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    names = {obj.name for obj in meshes}
    assert names == EXPECTED, f"{BLEND} has {sorted(names - EXPECTED)} unexpected and {sorted(EXPECTED - names)} missing — rerun pet_clothes_build.py"
    for obj in bpy.data.objects:
        assert obj.parent is None, f"{obj.name} is parented: every node is written in its body plan's own space"
    for obj in sorted(meshes, key=lambda o: o.name):
        location, rotation, scale = obj.matrix_world.decompose()
        assert max(abs(scale[i] - 1.0) for i in range(3)) < 1e-6, f"{obj.name} leaves Blender scaled"
        assert abs(rotation.angle) < 1e-6, f"{obj.name} leaves Blender rotated by {math.degrees(rotation.angle):.3f}°"
        if obj.name in HINGED:
            assert location.length > 1e-6, f"{obj.name} is a body garment with no attach point"
        else:
            assert location.length < 1e-6, f"{obj.name} is a hat and leaves Blender translated"
    export()
    # Every node's normals are its own area-weighted vertex normals
    # (`pet_clothes_build.emit_garment`), which the game derives at load.
    sizes = quantize_glb(GLB, frozenset(EXPECTED))
    print(f"  {len(meshes)} nodes exported, quantized, normals derived at load:")
    for name, size in sorted(sizes.items(), key=lambda item: -item[1]):
        print(f"    {name:26s} {size:7d} bytes")
    print("  wrote", GLB, f"({os.path.getsize(GLB)} bytes)\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
