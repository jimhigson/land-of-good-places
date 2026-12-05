"""Review renders of the claw machine (#825), in the game's look.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/claw_machine_render.py [-- <out-dir> [testcard]]

Reads ``art/blend/claw_machine.blend`` (run ``claw_machine_build.py`` first)
and writes ``art/renders/claw-machine/*.png``. The look follows the arcade's
review renders (``arcade_render.py`` on the arcade branch), which this copies
rather than imports because that branch is not on ``main`` yet:

* Eevee with ART_DIRECTION §2's four-band toon ramp, read from ``materials.ts``;
* glow parts self-lit;
* inverted-hull ink outlines, each part's own colour mixed towards ``ink``;
* colours parsed from ``clawMachineStyles.ts``;
* the glass see-through at its style's opacity.

A child-sized stand-in stands where the room's own rule puts a player in
front of a machine. That is a camera choice here, not a number this asset
owns: the stand spot belongs to the arcade's ``layout.ts``.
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

import claw_machine_constants as C  # noqa: E402
from blendkit import REPO  # noqa: E402
from castle_render import configure, frame, linear_rgba, palette_values, standin  # noqa: E402

BLEND = os.path.join(REPO, "art", "blend", "claw_machine.blend")
DEFAULT_OUT = os.path.join(REPO, "art", "renders", "claw-machine")

#: The room camera's pitch (`CAMERA_PITCH_DEGREES`) and the arcade room's view, from the south-east.
GAME_ELEVATION = 38.0
#: Where the stand-in child stands: a render choice, roughly where the arcade's room rule puts her.
CHILD_Z = C.HALF_Z + 0.92
STANDIN_CHILD = 0xE86F9B
ROOM_FLOOR = "PALETTE.skySunsetTop"
ROOM_WALL = "ART.miniLilac"


def ink_tint(hex_value: int, ink: int, amount: float = 0.62) -> int:
    parts = []
    for shift in (16, 8, 0):
        a = (hex_value >> shift) & 0xFF
        b = (ink >> shift) & 0xFF
        parts.append(int(round((a + (b - a) * amount) * 0.86)))
    return (parts[0] << 16) | (parts[1] << 8) | parts[2]


def toon_ramp():
    source = open(os.path.join(REPO, "src/art/style/materials.ts"), encoding="utf-8").read()
    found = re.search(r"TOON_RAMP\s*=\s*\[([^\]]+)\]", source)
    assert found, "materials.ts no longer declares TOON_RAMP = [...]"
    return [float(v) for v in found.group(1).split(",")]


def game_look(rows, values, background: int):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.film_transparent = False
    ramp = toon_ramp()
    ink = values["PALETTE.ink"]

    world = scene.world or bpy.data.worlds.new("review-world")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    bg.inputs["Color"].default_value = linear_rgba(background)
    bg.inputs["Strength"].default_value = 0.3
    seen = nt.nodes.new("ShaderNodeBackground")
    seen.inputs["Color"].default_value = linear_rgba(background)
    seen.inputs["Strength"].default_value = 1.0
    path = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
    nt.links.new(bg.outputs[0], mix.inputs[1])
    nt.links.new(seen.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], nt.nodes.get("World Output").inputs[0])

    sun_data = bpy.data.lights.new("review-sun", type="SUN")
    sun_data.energy = 2.6
    sun_data.angle = math.radians(8)
    sun = bpy.data.objects.new("review-sun", sun_data)
    sun.rotation_euler = (math.radians(42), 0.0, math.radians(-28))
    scene.collection.objects.link(sun)

    cache = {}

    def toon(hex_value, glow, opacity=None):
        key = (hex_value, glow, opacity)
        if key in cache:
            return cache[key]
        mat = bpy.data.materials.new(f"toon-{hex_value:06x}-{'glow' if glow else 'paint'}-{opacity}")
        mat.use_nodes = True
        nt = mat.node_tree
        for node in list(nt.nodes):
            nt.nodes.remove(node)
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        emit = nt.nodes.new("ShaderNodeEmission")
        if glow:
            emit.inputs["Color"].default_value = linear_rgba(hex_value)
            emit.inputs["Strength"].default_value = 1.35
        else:
            diffuse = nt.nodes.new("ShaderNodeBsdfDiffuse")
            to_rgb = nt.nodes.new("ShaderNodeShaderToRGB")
            bw = nt.nodes.new("ShaderNodeRGBToBW")
            band = nt.nodes.new("ShaderNodeValToRGB")
            band.color_ramp.interpolation = "CONSTANT"
            stops = band.color_ramp.elements
            positions = [0.0, 0.24, 0.46, 0.72]
            while len(stops) < len(ramp):
                stops.new(0.5)
            for stop, pos, level in zip(stops, positions, ramp):
                stop.position = pos
                stop.color = (level, level, level, 1.0)
            tint = nt.nodes.new("ShaderNodeMix")
            tint.data_type = "RGBA"
            tint.blend_type = "MULTIPLY"
            tint.inputs[0].default_value = 1.0
            tint.inputs[6].default_value = linear_rgba(hex_value)
            nt.links.new(diffuse.outputs[0], to_rgb.inputs[0])
            nt.links.new(to_rgb.outputs[0], bw.inputs[0])
            nt.links.new(bw.outputs[0], band.inputs[0])
            nt.links.new(band.outputs[0], tint.inputs[7])
            nt.links.new(tint.outputs[2], emit.inputs["Color"])
        if opacity is None:
            nt.links.new(emit.outputs[0], out.inputs[0])
        else:
            clear = nt.nodes.new("ShaderNodeBsdfTransparent")
            blend = nt.nodes.new("ShaderNodeMixShader")
            blend.inputs[0].default_value = opacity
            nt.links.new(clear.outputs[0], blend.inputs[1])
            nt.links.new(emit.outputs[0], blend.inputs[2])
            nt.links.new(blend.outputs[0], out.inputs[0])
            if hasattr(mat, "surface_render_method"):
                mat.surface_render_method = "BLENDED"
            if hasattr(mat, "use_transparent_shadow"):
                mat.use_transparent_shadow = True
        cache[key] = mat
        return mat

    def ink_material(hex_value):
        tint = ink_tint(hex_value, ink)
        key = ("ink", tint)
        if key in cache:
            return cache[key]
        mat = bpy.data.materials.new(f"ink-{tint:06x}")
        mat.use_nodes = True
        nt = mat.node_tree
        for node in list(nt.nodes):
            nt.nodes.remove(node)
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        emit = nt.nodes.new("ShaderNodeEmission")
        emit.inputs["Color"].default_value = linear_rgba(tint)
        nt.links.new(emit.outputs[0], out.inputs[0])
        mat.use_backface_culling = True
        cache[key] = mat
        return mat

    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        row = rows.get(obj.name)
        hex_value = values[row["colour"]] if row else 0xFF00FF   # magenta: undressed
        obj.data.materials.clear()
        obj.data.materials.append(toon(hex_value, row["glow"] if row else False, row["opacity"] if row else None))
        if row and row["opacity"] is not None:
            obj.visible_shadow = False
        if row and row["outline"] > 0:
            obj.data.materials.append(ink_material(hex_value))
            mod = obj.modifiers.new("ink", "SOLIDIFY")
            mod.thickness = row["outline"]
            mod.offset = 1.0
            mod.use_flip_normals = True
            mod.material_offset = 1
            mod.use_rim = False

    def paint(obj, hex_value):
        obj.data.materials.clear()
        obj.data.materials.append(toon(hex_value, False))

    return paint


# --- the test card: which way up the painted marquee lands ---------------------
#
# ``-- <out> testcard`` paints every ``painted`` node with the arcade's card:
# an arrow up, the word UP (the P shows a mirror, the arrow a turn) and a red
# square top-left. It is sampled as the game samples it: the exporter writes
# glTF v = 1 − v and ``planarUvCanvasTexture`` (flipY = true) puts the
# canvas's top row at v = 1, so the card is drawn top-up and read at (u, 1 − v).

CARD_ROWS = [
    "################################",
    "#RR............................#",
    "#RR............................#",
    "#..............................#",
    "#.......A......................#",
    "#......AAA.....U...U..PPPP.....#",
    "#.....AAAAA....U...U..P...P....#",
    "#....AAAAAAA...U...U..P...P....#",
    "#......AAA.....U...U..PPPP.....#",
    "#......AAA.....U...U..P........#",
    "#......AAA.....U...U..P........#",
    "#......AAA......UUU...P........#",
    "#......AAA.....................#",
    "#..............................#",
    "#..............................#",
    "################################",
]
CARD_INKS = {
    ".": (0.98, 0.95, 0.86),
    "#": (0.29, 0.23, 0.32),
    "R": (0.92, 0.18, 0.2),
    "A": (0.15, 0.55, 0.95),
    "U": (0.95, 0.35, 0.65),
    "P": (0.95, 0.35, 0.65),
}
CARD_CELL = 8


def test_card_material():
    import numpy as np

    rows, cols = len(CARD_ROWS), len(CARD_ROWS[0])
    assert all(len(r) == cols for r in CARD_ROWS), "the card's rows are ragged"
    w, h = cols * CARD_CELL, rows * CARD_CELL
    pixels = np.zeros((h, w, 4), dtype=np.float32)
    for r, line in enumerate(CARD_ROWS):
        y0 = (rows - 1 - r) * CARD_CELL  # Blender images are stored bottom row first
        for c, ch in enumerate(line):
            pixels[y0:y0 + CARD_CELL, c * CARD_CELL:(c + 1) * CARD_CELL] = (*CARD_INKS[ch], 1.0)
    image = bpy.data.images.new("claw-test-card", w, h, alpha=False)
    image.colorspace_settings.name = "sRGB"
    image.pixels.foreach_set(pixels.ravel())
    image.pack()

    mat = bpy.data.materials.new("claw-test-card")
    mat.use_nodes = True
    nt = mat.node_tree
    for node in list(nt.nodes):
        nt.nodes.remove(node)
    coords = nt.nodes.new("ShaderNodeTexCoord")
    split = nt.nodes.new("ShaderNodeSeparateXYZ")
    flip = nt.nodes.new("ShaderNodeMath")
    flip.operation = "SUBTRACT"
    flip.inputs[0].default_value = 1.0
    join = nt.nodes.new("ShaderNodeCombineXYZ")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.interpolation = "Closest"
    emit = nt.nodes.new("ShaderNodeEmission")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(coords.outputs["UV"], split.inputs[0])
    nt.links.new(split.outputs["X"], join.inputs["X"])
    nt.links.new(split.outputs["Y"], flip.inputs[1])
    nt.links.new(flip.outputs[0], join.inputs["Y"])
    nt.links.new(join.outputs[0], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], emit.inputs["Color"])
    nt.links.new(emit.outputs[0], out.inputs[0])
    return mat


def fit(objects, azimuth_deg, elevation_deg, camera, pad):
    """Aim an orthographic camera along (azimuth, elevation) and fit every object's projected bounds."""
    frame(objects, azimuth_deg, elevation_deg, camera, pad)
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


def look_from(camera, eye_game, target_game, lens_mm):
    """A perspective camera at a game-space point, looking at another."""
    eye = Vector((eye_game[0], -eye_game[2], eye_game[1]))
    target = Vector((target_game[0], -target_game[2], target_game[1]))
    camera.data.type = "PERSP"
    camera.data.lens = lens_mm
    camera.location = eye
    camera.rotation_mode = "QUATERNION"
    camera.rotation_quaternion = (eye - target).to_track_quat("Z", "Y")


def shoot(stem, out):
    bpy.context.scene.render.filepath = os.path.join(out, f"{stem}.png")
    bpy.ops.render.render(write_still=True)
    print("  wrote", bpy.context.scene.render.filepath)


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = argv[0] if argv else DEFAULT_OUT
    testcard = "testcard" in argv[1:]
    os.makedirs(out, exist_ok=True)

    bpy.ops.wm.open_mainfile(filepath=BLEND)
    rows = C.style_rows()
    values = palette_values()
    missing = [row["colour"] for row in rows.values() if row["colour"] not in values]
    assert not missing, f"these colours are named but not in the palette modules: {missing}"
    configure({node: values[row["colour"]] for node, row in rows.items()})
    scene = bpy.context.scene
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 1000
    paint = game_look(rows, values, values["PALETTE.skyDayBottom"])
    scene.eevee.taa_render_samples = 32
    scene.eevee.use_shadows = True

    machine = [o for o in bpy.data.objects if o.type == "MESH"]
    floor = standin("standin-floor", (6.0, 6.0, 0.2), (0.0, 0.0, -0.1), values[ROOM_FLOOR])
    paint(floor, values[ROOM_FLOOR])
    child = standin("standin-child", (2 * C.PLAYER_RADIUS * 0.7, 0.5, C.KID_HEIGHT), (0.0, -CHILD_Z, C.KID_HEIGHT * 0.5), STANDIN_CHILD)
    paint(child, STANDIN_CHILD)

    camera = bpy.data.objects.new("review-cam", bpy.data.cameras.new("review-cam"))
    scene.collection.objects.link(camera)
    scene.camera = camera

    print("\nclaw_machine_render" + (" (test card)" if testcard else ""))
    if testcard:
        card = test_card_material()
        painted = {name for name, row in rows.items() if row["painted"]}
        for obj in machine:
            if obj.name in painted:
                assert obj.data.uv_layers, f"{obj.name} is painted but has no UVs"
                obj.data.materials[0] = card
        # Front and right, then back and left: every face of the marquee, each read as she faces it.
        child.hide_render = True
        fit(machine, 45.0, 12.0, camera, 1.08)
        shoot("testcard-front-right", out)
        fit(machine, 225.0, 12.0, camera, 1.08)
        shoot("testcard-back-left", out)
        return

    # The room's view: from the south-east, pitched as the game camera is.
    fit(machine + [child], 45.0, GAME_ELEVATION, camera, 1.08)
    shoot("room-view", out)
    # The machine itself, front three-quarter, without her in the way.
    child.hide_render = True
    fit(machine, 32.0, 16.0, camera, 1.08)
    shoot("front-three-quarter", out)
    # The back, three-quarter: it is four-sided, seen from every side of the room.
    fit(machine, 215.0, 22.0, camera, 1.08)
    shoot("back-three-quarter", out)
    # Walking up to it, at her eye height, from where she stands.
    look_from(camera, (0.0, C.KID_EYE_HEIGHT, CHILD_Z), (0.0, 1.45, C.CASE_Z), 30.0)
    shoot("her-eye", out)
    # The zoom: the game's camera comes in on the claw and the capsules.
    look_from(camera, (0.32, 1.95, 1.05), (-0.02, 1.38, C.CASE_Z), 32.0)
    shoot("zoom-in", out)
    # The reveal: the grabbable capsule out on the floor by the prize door, its lid
    # open as far as the leaf allows, on a stand-in prize (the prize is not chosen yet)
    # sized to the leaf's room. Moved in this unsaved scene only.
    bottom = bpy.data.objects["prize-capsule-bottom"]
    lid = bpy.data.objects["prize-capsule-top"]
    spot_game = (C.DOOR_X + 0.05, C.PRIZE_RADIUS + 0.002, C.HALF_Z + 0.32)
    spot = Vector((spot_game[0], -spot_game[2], spot_game[1]))
    shift = spot - bottom.location
    for obj in (bottom, lid):
        obj.location += shift
    lid.rotation_euler.x = -C.LID_OPEN
    bpy.ops.mesh.primitive_uv_sphere_add(radius=C.PRIZE_ROOM * 0.8, segments=24, ring_count=12, location=spot)
    prize = bpy.context.active_object
    prize.name = "standin-prize"
    bpy.ops.object.shade_smooth()
    paint(prize, values["PALETTE.flowerViolet"])
    look_from(camera, (spot_game[0] + 0.32, 0.48, spot_game[2] + 0.6), (spot_game[0], spot_game[1] + 0.02, spot_game[2]), 50.0)
    shoot("capsule-open", out)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
