"""Renders the arcade to ``art/renders/arcade/`` so a human can eyeball it.

    pnpm run render:arcade                     # → art/renders/arcade/
    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/arcade_render.py -- <out-dir>

Not part of ``pnpm run blend:arcade`` — it produces review pictures, not
shipped bytes. Workbench with object colours and an ink outline, as every
kit's review render here is (``reptile_house_render.py``); glow parts are
drawn flat (unshaded) so a lamp reads as a lamp.

## It reads the geometry, the colours and the composition. It copies none.

* **The geometry comes from ``arcade.blend``**, opened here.
* **The colours come from ``src/art/models/arcadeStyles.ts``**, parsed, and
  resolved through the palette modules by ``castle_render.palette_values``.
  An undressed node renders magenta.
* **Where things stand** — the cabinet slots, the doorway, the plot — comes
  from ``arcade_constants`` (``src/world/arcade/dimensions.ts``).
"""

import math
import os
import re
import sys
import traceback

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from blendkit import REPO  # noqa: E402
from castle_render import configure, frame, linear_rgba, palette_values, standin  # noqa: E402
from arcade_constants import (  # noqa: E402
    ARCADE_CABINET_SLOTS,
    ARCADE_FRONT_Z,
    ARCADE_ROOM_HALF_X,
    ARCADE_ROOM_HALF_Z,
    KID_HEIGHT,
    PLAYER_RADIUS,
    STYLES,
)

BLEND = os.path.join(REPO, "art", "blend", "arcade.blend")
DEFAULT_OUT = os.path.join(REPO, "art", "renders", "arcade")

STANDIN_GROUND = 0x86D36A  # PALETTE.grass, for the lawn the building stands on
STANDIN_CHILD = 0xE86F9B
"""The scale figure, in a colour nothing in the kit is."""

#: The game's fixed camera pitch (`CAMERA_PITCH_DEGREES`).
GAME_ELEVATION = 38.0


def styles():
    """``{node: (palette key, glow)}`` out of ``arcadeStyles.ts``."""
    source = open(os.path.join(REPO, STYLES), encoding="utf-8").read()
    rows = re.findall(r"^\s*'([a-z][\w-]*)':\s*\{([^}]*)\}", source, re.MULTILINE)
    out = {}
    for name, body in rows:
        colour = re.search(r"colour:\s*((?:PALETTE|ART)\.\w+)", body)
        if colour:
            out[name] = (colour.group(1), "glow: true" in body)
    assert out, f"{STYLES} has no style rows"
    return out


def fit(objects, azimuth_deg, elevation_deg, camera, pad):
    """Aim an orthographic camera along (azimuth, elevation) and fit every
    object's bounds, as projected, inside the frame — ``castle_render.frame``
    fits the largest world dimension, which crops a tall building seen from
    above."""
    frame(objects, azimuth_deg, elevation_deg, camera, pad)  # aims it
    bpy.context.view_layer.update()
    to_cam = camera.matrix_world.inverted()
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for obj in objects:
        for corner in obj.bound_box:
            p = to_cam @ (obj.matrix_world @ Vector(corner))
            lo = Vector((min(lo[i], p[i]) for i in range(3)))
            hi = Vector((max(hi[i], p[i]) for i in range(3)))
    centre_cam = (lo + hi) * 0.5
    centre_cam.z = 0.0
    camera.location = camera.matrix_world @ centre_cam
    scene = bpy.context.scene
    aspect = scene.render.resolution_x / scene.render.resolution_y
    camera.data.ortho_scale = max(hi.x - lo.x, (hi.y - lo.y) * aspect) * pad


def render(camera, objects, stem, azimuth, elevation, pad, out):
    fit(objects, azimuth, elevation, camera, pad)
    bpy.context.scene.render.filepath = os.path.join(out, f"{stem}.png")
    bpy.ops.render.render(write_still=True)
    print("  wrote", bpy.context.scene.render.filepath)


def only(objects):
    """Hide every mesh but these from the render."""
    keep = set(o.name for o in objects)
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            obj.hide_render = obj.name not in keep


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = argv[0] if argv else DEFAULT_OUT
    shots = set(argv[1].split(",")) if len(argv) > 1 else {"exterior", "room", "cabinets"}
    os.makedirs(out, exist_ok=True)

    bpy.ops.wm.open_mainfile(filepath=BLEND)
    table = styles()
    values = palette_values()
    missing = [key for key, _ in table.values() if key not in values]
    assert not missing, f"these colours are named but not in the palette modules: {missing}"
    colours = {node: values[key] for node, (key, _) in table.items()}
    configure(colours)
    scene = bpy.context.scene
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 900
    # The glow parts: Workbench cannot emit, so they are drawn brighter than
    # the shaded parts would be, by lifting their colour towards cream a touch.
    for obj in bpy.data.objects:
        style = table.get(obj.name)
        if style and style[1]:
            c = obj.color
            obj.color = (min(1.0, c[0] * 1.25 + 0.05), min(1.0, c[1] * 1.25 + 0.05), min(1.0, c[2] * 1.25 + 0.05), 1.0)

    print("\narcade_render")
    camera_data = bpy.data.cameras.new("review-cam")
    camera = bpy.data.objects.new("review-cam", camera_data)
    scene.collection.objects.link(camera)
    scene.camera = camera

    def group(prefix):
        return [o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith(prefix)]

    if "exterior" in shots:
        kit = group("ext-")
        ground = standin("standin-ground", (30.0, 30.0, 0.2), (0.0, 0.0, -0.1), STANDIN_GROUND)
        # A child on the doormat, just out from the door frame, for scale.
        child = standin("standin-child", (2 * PLAYER_RADIUS * 0.7, 0.5, KID_HEIGHT),
                        (2.6, -(ARCADE_FRONT_Z + 1.4), KID_HEIGHT * 0.5), STANDIN_CHILD)
        only(kit + [ground, child])
        # The game's own view: the building turned to face the camera, which
        # looks down at 38°. Framed on the building and the child, not the lawn.
        render(camera, kit + [child], "exterior-iso", 0.0, GAME_ELEVATION, 1.08, out)
        # Walking up to it: low, square on.
        render(camera, kit + [child], "exterior-front", 0.0, 6.0, 1.08, out)
        # Three-quarter, for the silhouette and the side panel.
        render(camera, kit + [child], "exterior-three-quarter", 35.0, 24.0, 1.08, out)
        for obj in (ground, child):
            bpy.data.objects.remove(obj, do_unlink=True)

    if "room" in shots and group("room-"):
        room = group("room-")
        placed = place_cabinets()
        child = standin("standin-child", (2 * PLAYER_RADIUS * 0.7, 0.5, KID_HEIGHT),
                        (0.0, -(ARCADE_ROOM_HALF_Z - 2.2), KID_HEIGHT * 0.5), STANDIN_CHILD)
        only(room + placed + [child])
        # The game's view into the room: the camera sits south-east (+X, +Z),
        # 45° round, pitched at 38°.
        render(camera, room + placed + [child], "room-iso", 45.0, GAME_ELEVATION, 1.08, out)
        render(camera, room + placed + [child], "room-from-door", 0.0, 22.0, 1.05, out)
        for obj in placed + [child]:
            bpy.data.objects.remove(obj, do_unlink=True)

    if "cabinets" in shots and group("cab-"):
        lineup = []
        models = ("keeb", "a", "b", "c")
        for index, model in enumerate(models):
            parts = group(f"cab-{model}-")
            dx = (index - (len(models) - 1) * 0.5) * 2.0
            for part in parts:
                dup = part.copy()
                dup.name = f"__line-{part.name}"
                dup.color = part.color
                dup.location = Vector((dx, 0.0, 0.0))
                scene.collection.objects.link(dup)
                lineup.append(dup)
        child = standin("standin-child", (2 * PLAYER_RADIUS * 0.7, 0.5, KID_HEIGHT),
                        (-4.0 - 1.2, -1.6, KID_HEIGHT * 0.5), STANDIN_CHILD)
        only(lineup + [child])
        render(camera, lineup + [child], "cabinets-iso", 0.0, GAME_ELEVATION, 1.12, out)
        render(camera, lineup + [child], "cabinets-front", 15.0, 8.0, 1.1, out)
        keeb = [o for o in lineup if o.name.startswith("__line-cab-keeb-")]
        only(keeb)
        render(camera, keeb, "cabinet-keeb-kerb", 28.0, 18.0, 1.25, out)
        for obj in lineup + [child]:
            bpy.data.objects.remove(obj, do_unlink=True)

    print()


def place_cabinets():
    """Linked copies of each slot's cabinet, stood where the game stands them.

    Cabinet-local +Z (Blender −Y) is the screen; a slot's ``facing`` is
    `Player.facing` (0 along +Z, 90 along +X), so the copy turns by that
    about the vertical.
    """
    placed = []
    for slot in ARCADE_CABINET_SLOTS:
        for part in [o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith(f"cab-{slot['model']}-")]:
            dup = part.copy()
            dup.name = f"__slot-{slot['id']}-{part.name}"
            dup.color = part.color
            dup.matrix_world = (Matrix.Translation((slot["x"], -slot["z"], 0.0))
                                @ Matrix.Rotation(math.radians(slot["facing"]), 4, "Z"))
            bpy.context.scene.collection.objects.link(dup)
            placed.append(dup)
    return placed


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
