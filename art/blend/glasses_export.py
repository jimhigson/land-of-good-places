"""Exports her glasses to the shipped asset.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/glasses_export.py

``glasses_build.py`` writes ``art/blend/glasses.blend``; this reads it back
and writes ``src/art/assets/glasses.glb``, quantized (``glb_quantize.py``),
which ``pnpm run pack:glasses`` turns into the module the game fetches.
``pnpm run blend:glasses`` runs every step. The build is slow and assertive,
the export fast and dumb — the pets' split.

Shape and the lenses' UVs only: the game paints both nodes
(``src/art/models/glasses.ts``) and derives every normal at load.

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
from glasses_build import BLEND, EXPECTED  # noqa: E402
from blendkit import REPO  # noqa: E402
from glb_quantize import quantize_glb  # noqa: E402

GLB = os.path.join(REPO, "src", "art", "assets", "glasses.glb")


def export() -> None:
    bpy.ops.export_scene.gltf(
        filepath=GLB,
        export_format="GLB",
        use_selection=False,
        export_materials="NONE",
        # Written only for the quantizer to read and drop (`derived_normals`).
        export_normals=True,
        # The lenses' UVs carry the painted glint; the frames have none.
        export_texcoords=True,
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
    print("\nglasses_export — from", BLEND)
    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    names = {obj.name for obj in meshes}
    assert names == EXPECTED, f"{BLEND} has {sorted(names - EXPECTED)} unexpected and {sorted(EXPECTED - names)} missing — rerun glasses_build.py"
    for obj in meshes:
        assert obj.parent is None, f"{obj.name} is parented: every node is written in the glasses anchor's frame"
        location, rotation, scale = obj.matrix_world.decompose()
        assert location.length < 1e-9, f"{obj.name} leaves Blender translated: the pair is authored about the anchor itself"
        assert abs(rotation.angle) < 1e-9, f"{obj.name} leaves Blender rotated by {math.degrees(rotation.angle):.3f}°"
        assert max(abs(scale[i] - 1.0) for i in range(3)) < 1e-9, f"{obj.name} leaves Blender scaled"
        has_uv = len(obj.data.uv_layers) > 0
        assert has_uv == obj.name.endswith(".lens"), f"{obj.name}: only the lenses carry UVs"
    export()
    # Every node's normals are its own smooth vertex normals, which the game
    # derives at load: the quantizer drops them all.
    sizes = quantize_glb(GLB, frozenset(EXPECTED))
    print(f"  {len(meshes)} nodes exported, quantized, normals derived at load:")
    for name, size in sorted(sizes.items(), key=lambda item: -item[1]):
        print(f"    {name:20s} {size:7d} bytes")
    print("  wrote", GLB, f"({os.path.getsize(GLB)} bytes)\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
