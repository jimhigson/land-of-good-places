"""Exports the Rail Race station to the shipped asset.

    blender --background --factory-startup --python-exit-code 1 \
        --python art/blend/rail_race_station_export.py

``rail_race_station_build.py`` writes ``art/blend/railRaceStation.blend``; this
reads it back and writes ``src/art/assets/railRaceStation.glb``. The same split
as ``gate_arch_build.py`` / ``gate_arch_export.py``: the build is assertive, the
export is fast and dumb, and a colour change in the TypeScript needs neither.

``--background --factory-startup`` deliberately: this must never touch a
running interactive Blender.
"""

import math
import os
import sys
import traceback

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import ts_const  # noqa: E402

#: A node a flight, a landing and a level of railings — read, never restated.
FLIGHTS = int(ts_const("src/world/railRace/stationDimensions.ts", "STATION_FLIGHT_COUNT"))

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GLB = os.path.join(REPO, "src", "art", "assets", "railRaceStation.glb")
BLEND = os.path.join(REPO, "art", "blend", "railRaceStation.blend")

#: Every node the game expects. `railRaceStation.ts` throws on a node it has no
#: colour for, and this throws on one that went missing.
EXPECTED = {
    *(f"rail-race-station-flight-{k}" for k in range(1, FLIGHTS + 1)),
    *(f"rail-race-station-landing-{k}" for k in range(1, FLIGHTS + 1)),
    "rail-race-station-posts",
    *(f"rail-race-station-railings-{k}" for k in range(1, FLIGHTS + 1)),
    "rail-race-station-finials",
    "rail-race-station-bridge",
    "rail-race-station-bridge-railings",
    "rail-race-station-platform",
    "rail-race-station-platform-railings",
    "rail-race-station-platform-legs",
}


def export() -> None:
    bpy.ops.export_scene.gltf(
        filepath=GLB,
        export_format="GLB",
        use_selection=False,
        # Shape only: every colour is `railRaceStation.ts`'s.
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
    print("\nrail_race_station_export — from", BLEND)
    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    names = {obj.name for obj in meshes}
    assert names == EXPECTED, (
        f"node set changed: unexpected {sorted(names - EXPECTED)}, missing {sorted(EXPECTED - names)}"
    )
    for obj in sorted(meshes, key=lambda o: o.name):
        # Authored in the station's own frame with placement baked into the
        # vertices: any transform at all is a mistake.
        location, rotation, scale = obj.matrix_world.decompose()
        assert max(abs(scale[i] - 1.0) for i in range(3)) < 1e-6, f"{obj.name} leaves Blender scaled"
        assert abs(rotation.angle) < 1e-6, f"{obj.name} leaves Blender rotated by {math.degrees(rotation.angle):.3f}°"
        assert location.length < 1e-6, f"{obj.name} leaves Blender at {tuple(location)}"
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
