"""Exports the claw machine (#825) to ``src/art/assets/clawMachine.glb``.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/claw_machine_export.py

``claw_machine_build.py`` writes ``art/blend/claw_machine.blend``. This reads it
back and writes the one shipped asset, shape only. As for every kit here, the
build is slow and makes the assertions; the export is fast and simple.

What is asserted on the way out, so the game never has to find it:

* **The node set equals the rows of ``clawMachineStyles.ts``.** A node that
  loses its colour row renders magenta; a row whose node was renamed paints
  nothing. Both are failures here, not in the arcade.
* **Transforms.** No node is scaled. A moving node may carry a translation,
  which is its pivot. A prong also carries its rest yaw about Y. Every other
  node leaves Blender at the identity, with its placement baked into its
  vertices.
* **UVs on painted nodes only** (the marquee panel the game draws onto).

``--background --factory-startup`` on purpose: this must never touch a running
interactive Blender.
"""

import math
import os
import sys
import traceback

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import claw_machine_constants as C  # noqa: E402
from blendkit import REPO  # noqa: E402

BLEND = os.path.join(REPO, "art", "blend", "claw_machine.blend")
GLB = os.path.join(REPO, "src", "art", "assets", "clawMachine.glb")

#: The nodes the game moves. Each one's origin is its pivot; see CLAW_MACHINE_CONTRACT.md.
MOVING = {
    "joystick", "joystick-ball", "drop-button", "chute-flap",
    "rail-x", "carriage", "claw-cable", "claw",
    "claw-prong-0", "claw-prong-1", "claw-prong-2",
    "prize-capsule-top", "prize-capsule-bottom",
}
#: ... and of those, the ones that also leave Blender yawed about the game's Y (Blender Z).
YAWED = {f"claw-prong-{k}": az for k, az in enumerate(C.PRONG_AZIMUTHS)}


def check(obj, rows) -> int:
    location, rotation, scale = obj.matrix_world.decompose()
    assert max(abs(scale[i] - 1.0) for i in range(3)) < 1e-6, f"{obj.name} leaves Blender scaled"
    if obj.name not in MOVING:
        assert location.length < 1e-6, f"{obj.name} leaves Blender at {tuple(location)}; bake placement into vertices"
    if obj.name in YAWED:
        axis, angle = rotation.to_axis_angle()
        want = math.radians(YAWED[obj.name])
        if angle > 1e-6 and axis.z < 0:
            axis, angle = -axis, -angle
        yaw = angle % math.tau
        assert angle < 1e-6 or abs(axis.z - 1.0) < 1e-6, f"{obj.name} is rotated off the vertical, about {tuple(axis)}"
        assert abs(((yaw - want + math.pi) % math.tau) - math.pi) < 1e-6, (
            f"{obj.name} leaves Blender yawed {math.degrees(yaw):.3f}°, not its {YAWED[obj.name]}°")
    else:
        assert abs(rotation.angle) < 1e-6, f"{obj.name} leaves Blender rotated by {math.degrees(rotation.angle):.3f}°"
    painted = rows[obj.name]["painted"]
    has_uvs = len(obj.data.uv_layers) > 0
    assert has_uvs == painted, (
        f"{obj.name} {'carries' if has_uvs else 'is missing'} a UV layer and is "
        f"{'' if painted else 'not '}a painted node in clawMachineStyles.ts")
    assert not obj.data.color_attributes, f"{obj.name} carries vertex colours; the colours live in clawMachineStyles.ts"
    assert obj.parent is None, f"{obj.name} is parented; readGlbParts reads each node's own transform and ignores parents"
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def main() -> None:
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    print("\nclaw_machine_export, from", os.path.relpath(BLEND, REPO))
    rows = C.style_rows()
    objects = [o for o in bpy.data.objects if o.type == "MESH"]
    assert objects, f"{BLEND} has no meshes; run claw_machine_build.py first"
    names = {o.name for o in objects}
    assert names == set(rows), (
        f"the node set and clawMachineStyles.ts disagree: built but uncoloured {sorted(names - set(rows))}, "
        f"coloured but not built {sorted(set(rows) - names)}")
    assert MOVING <= names, f"moving nodes missing from the build: {sorted(MOVING - names)}"
    # One mesh per node: readGlbParts shares geometry between nodes that share a mesh.
    meshes = [o.data.name for o in objects]
    assert len(set(meshes)) == len(meshes), "two nodes share a mesh"

    tris = sum(check(o, rows) for o in sorted(objects, key=lambda o: o.name))

    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=GLB,
        export_format="GLB",
        use_selection=True,
        # Shape and nothing else: every colour is in clawMachineStyles.ts.
        export_materials="NONE",
        export_normals=True,
        # On, for the painted nodes only (asserted above).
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
    print(f"  {len(objects)} nodes ({len(MOVING)} moving), {tris} triangles → "
          f"{os.path.relpath(GLB, REPO)} ({os.path.getsize(GLB)} bytes)\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
