"""Review renders of the balloon basket.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/balloon_basket_render.py

Reads ``art/blend/balloon_basket.blend`` as ``balloon_basket_build.py`` left it.
Colours are the game's own: the ``STYLES`` rows in
``src/art/models/hotAirBalloon.ts``, read from the TypeScript. Any node they
miss is magenta. A child-sized post (``KID_HEIGHT``, read from the game)
stands in the basket for scale. For the view down through the floor, a lawn
lies a few metres under the basket.

Writes ``art/renders/balloon_basket/<shot>.png``.
"""

import math
import os
import re
import sys
import traceback

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import blendkit as kit  # noqa: E402
from balloon_basket_build import BLEND, MESH_NODES, g  # noqa: E402
from balloon_basket_constants import BALLOON_FLOOR_TOP, BALLOON_RIM_TOP  # noqa: E402
from castle_render import GAME_ELEVATION, configure, frame, palette_values, standin  # noqa: E402

OUT = os.path.join(kit.REPO, "art", "renders", "balloon_basket")
LOADER = "src/art/models/hotAirBalloon.ts"
KID_HEIGHT = kit.ts_const("src/art/models/kid.ts", "KID_HEIGHT")


def loader_colours(values):
    source = open(os.path.join(kit.REPO, LOADER), encoding="utf-8").read()
    found = re.findall(r"'(bb-[\w-]+)':\s*\{\s*colour:\s*((?:PALETTE|ART)\.\w+)", source)
    assert found, f"no bb-* style rows parsed out of {LOADER}"
    missing = [key for _, key in found if key not in values]
    assert not missing, f"colours named but not in the palette modules: {missing}"
    colours = {name: values[key] for name, key in found}
    assert set(colours) == set(MESH_NODES), f"{LOADER} styles {sorted(colours)}, the build makes {sorted(MESH_NODES)}"
    return colours


def perspective(camera, at: Vector, look: Vector, lens: float) -> None:
    camera.data.type = "PERSP"
    camera.data.lens = lens
    camera.location = at
    camera.rotation_mode = "QUATERNION"
    camera.rotation_quaternion = (look - at).to_track_quat("-Z", "Y")


def shoot(scene, name: str) -> None:
    bpy.ops.render.render(write_still=False)
    path = os.path.join(OUT, f"{name}.png")
    bpy.data.images["Render Result"].save_render(filepath=path, scene=scene)
    print(f"  wrote {os.path.relpath(path, kit.REPO)} ({os.path.getsize(path)} bytes)")


def main() -> None:
    values = palette_values()
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    colours = loader_colours(values)
    configure(colours)
    os.makedirs(OUT, exist_ok=True)
    for name in os.listdir(OUT):
        if name.endswith(".png"):
            os.remove(os.path.join(OUT, name))
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = 1000, 860
    scene.render.image_settings.color_mode = "RGB"
    cam = bpy.data.objects.new("review-cam", bpy.data.cameras.new("review-cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    basket = [o for o in bpy.data.objects if o.type == "MESH"]

    child = standin("child", (0.42, 0.42, KID_HEIGHT), g(0.0, BALLOON_FLOOR_TOP + KID_HEIGHT / 2, 0.0), values["PALETTE.markerSky"])
    # From the game's side, at its own elevation: the front (+Z) and the right (+X).
    frame(basket + [child], -35.0, GAME_ELEVATION, cam, 1.2)
    shoot(scene, "iso")
    bpy.data.objects.remove(child, do_unlink=True)

    frame(basket, -35.0, GAME_ELEVATION, cam, 1.15)
    shoot(scene, "iso-empty")
    frame(basket, 0.0, 4.0, cam, 1.15)
    shoot(scene, "front")

    # Close: one corner, its post, its rope tie and the rail's pillows.
    perspective(cam, g(1.9, 1.75, 2.1), g(0.95, 0.85, 1.0), 40.0)
    shoot(scene, "corner")

    # Her eye's view, straight down through the weave at a lawn below.
    lawn = standin("lawn", (40.0, 40.0, 0.1), g(0.0, -6.0, 0.0), values["PALETTE.grass"])
    perspective(cam, g(-0.42, BALLOON_RIM_TOP + 1.1, 0.7), g(-0.42, 0.0, 0.62), 22.0)
    shoot(scene, "down")
    perspective(cam, g(-0.42, BALLOON_RIM_TOP + 1.1, -0.4), g(0.0, BALLOON_RIM_TOP - 0.3, 1.6), 22.0)
    shoot(scene, "eye")
    bpy.data.objects.remove(lawn, do_unlink=True)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
