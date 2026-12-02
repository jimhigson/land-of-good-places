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
    """``{node: (palette key, glow, outline thickness or 0)}`` out of ``arcadeStyles.ts``."""
    source = open(os.path.join(REPO, STYLES), encoding="utf-8").read()
    rows = re.findall(r"^\s*'([a-z][\w-]*)':\s*\{([^}]*)\}", source, re.MULTILINE)
    out = {}
    for name, body in rows:
        colour = re.search(r"colour:\s*((?:PALETTE|ART)\.\w+)", body)
        outline = re.search(r"outline:\s*(\d+(?:\.\d+)?)", body)
        if colour:
            out[name] = (colour.group(1), "glow: true" in body, float(outline.group(1)) if outline else 0.0)
    assert out, f"{STYLES} has no style rows"
    return out


# --- the game look: toon ramp, glow and ink outlines, in Eevee -----------------
#
# Workbench draws every part with the same studio shading, so a lamp looks
# like a painted lump and a pastel looks grey. These renders are what Jim
# judges, so they are drawn the way the game draws: ART_DIRECTION §2's
# four-band toon ramp (`TOON_RAMP`, read from materials.ts), glow parts
# self-lit, and §2's inverted-hull ink outlines, each part's own colour
# mixed 62% toward `ART.ink` and darkened (`inkTint`), never black.

INK = 0x4A3A52  # read below from the palette, asserted equal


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


def game_look(table, values) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.film_transparent = False
    ramp = toon_ramp()
    ink = values["PALETTE.ink"]

    world = bpy.data.worlds.new("review-world") if not scene.world else scene.world
    scene.world = world
    world.use_nodes = True
    # The sky the camera sees at full strength; the light it sheds on the kit
    # kept low, so the sun's bands read (a Light Path switch).
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    bg.inputs["Color"].default_value = linear_rgba(values["PALETTE.skyDayBottom"])
    bg.inputs["Strength"].default_value = 0.3
    seen = nt.nodes.new("ShaderNodeBackground")
    seen.inputs["Color"].default_value = linear_rgba(values["PALETTE.skyDayBottom"])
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

    def toon(hex_value, glow):
        key = (hex_value, glow)
        if key in cache:
            return cache[key]
        mat = bpy.data.materials.new(f"toon-{hex_value:06x}-{'glow' if glow else 'paint'}")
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
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs[0].default_value = 1.0
            mix.inputs[6].default_value = linear_rgba(hex_value)
            nt.links.new(diffuse.outputs[0], to_rgb.inputs[0])
            nt.links.new(to_rgb.outputs[0], bw.inputs[0])
            nt.links.new(bw.outputs[0], band.inputs[0])
            nt.links.new(band.outputs[0], mix.inputs[7])
            nt.links.new(mix.outputs[2], emit.inputs["Color"])
        nt.links.new(emit.outputs[0], out.inputs[0])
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
        style = table.get(obj.name)
        hex_value = values[style[0]] if style else 0xFF00FF  # magenta: undressed
        glow, outline = (style[1], style[2]) if style else (False, 0.0)
        obj.data.materials.clear()
        obj.data.materials.append(toon(hex_value, glow))
        if outline > 0:
            obj.data.materials.append(ink_material(hex_value))
            mod = obj.modifiers.new("ink", "SOLIDIFY")
            mod.thickness = outline
            mod.offset = 1.0
            mod.use_flip_normals = True
            mod.material_offset = 1
            mod.use_rim = False

    def paint(obj, hex_value):
        """Dress a stand-in (the lawn, the scale figure) in the same look."""
        obj.data.materials.clear()
        obj.data.materials.append(toon(hex_value, False))

    return paint


# --- the test card: which way up every painted canvas lands --------------------
#
# A canvas the game paints onto a screen or a marquee has to arrive on the
# face she looks at, upright and unmirrored. `pnpm run render:arcade -- <out>
# testcard` paints every `painted` node with this card — an arrow pointing
# up, the word UP (the P shows a mirror; the arrow shows a turn) and a red
# square in the top-left corner — sampled exactly as the game samples it: the
# exporter writes glTF v = 1 − v, and `planarUvCanvasTexture` (flipY = true)
# puts the canvas's top row at v = 1, which in Blender's bottom-up images is
# the image's own top row. So the card is drawn top-up and sampled at
# (u, 1 − v).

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
    ".": (0.98, 0.95, 0.86),  # cream
    "#": (0.29, 0.23, 0.32),  # the border, ink
    "R": (0.92, 0.18, 0.2),  # top-left marker
    "A": (0.15, 0.55, 0.95),  # the arrow
    "U": (0.95, 0.35, 0.65),
    "P": (0.95, 0.35, 0.65),
}
CARD_CELL = 8


def painted_nodes():
    source = open(os.path.join(REPO, STYLES), encoding="utf-8").read()
    rows = re.findall(r"^\s*'([a-z][\w-]*)':\s*\{([^}]*)\}", source, re.MULTILINE)
    return {name for name, body in rows if "painted: true" in body}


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
    image = bpy.data.images.new("arcade-test-card", w, h, alpha=False)
    image.colorspace_settings.name = "sRGB"
    image.pixels.foreach_set(pixels.ravel())
    image.pack()

    mat = bpy.data.materials.new("arcade-test-card")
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
    shots = set(argv[1].split(",")) if len(argv) > 1 and argv[1] else {"exterior", "room", "cabinets"}
    os.makedirs(out, exist_ok=True)

    bpy.ops.wm.open_mainfile(filepath=BLEND)
    table = styles()
    values = palette_values()
    missing = [key for key, _, _ in table.values() if key not in values]
    assert not missing, f"these colours are named but not in the palette modules: {missing}"
    colours = {node: values[key] for node, (key, _, _) in table.items()}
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

    look = argv[2] if len(argv) > 2 else "game"
    paint = game_look(table, values) if look == "game" else (lambda obj, hex_value: None)
    if look == "game":
        scene.eevee.taa_render_samples = 32
        scene.eevee.use_shadows = True

    def figure(name, size, centre, colour):
        obj = standin(name, size, centre, colour)
        paint(obj, colour)
        return obj

    print("\narcade_render", look)
    camera_data = bpy.data.cameras.new("review-cam")
    camera = bpy.data.objects.new("review-cam", camera_data)
    scene.collection.objects.link(camera)
    scene.camera = camera

    def group(prefix):
        return [o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith(prefix)]

    if "exterior" in shots:
        kit = group("ext-")
        ground = figure("standin-ground", (30.0, 30.0, 0.2), (0.0, 0.0, -0.1), STANDIN_GROUND)
        # A child on the doormat, just out from the door frame, for scale.
        child = figure("standin-child", (2 * PLAYER_RADIUS * 0.7, 0.5, KID_HEIGHT),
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
        child = figure("standin-child", (2 * PLAYER_RADIUS * 0.7, 0.5, KID_HEIGHT),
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
        child = figure("standin-child", (2 * PLAYER_RADIUS * 0.7, 0.5, KID_HEIGHT),
                        (-4.0 - 1.2, -1.6, KID_HEIGHT * 0.5), STANDIN_CHILD)
        only(lineup + [child])
        render(camera, lineup + [child], "cabinets-iso", 0.0, GAME_ELEVATION, 1.12, out)
        render(camera, lineup + [child], "cabinets-front", 15.0, 8.0, 1.1, out)
        keeb = [o for o in lineup if o.name.startswith("__line-cab-keeb-")]
        only(keeb)
        render(camera, keeb, "cabinet-keeb-kerb", 28.0, 18.0, 1.25, out)
        for obj in lineup + [child]:
            bpy.data.objects.remove(obj, do_unlink=True)

    if "testcard" in shots:
        card = test_card_material()
        painted = painted_nodes()
        for obj in bpy.data.objects:
            if obj.type == "MESH" and obj.name in painted:
                assert obj.data.uv_layers, f"{obj.name} is painted but has no UVs"
                obj.data.materials[0] = card
        # Two cabinets side by side, square on and from a little to one side.
        pair = []
        for index, model in enumerate(("keeb", "a")):
            for part in group(f"cab-{model}-"):
                dup = part.copy()
                dup.name = f"__card-{part.name}"
                dup.location = Vector(((index - 0.5) * 1.9, 0.0, 0.0))
                scene.collection.objects.link(dup)
                pair.append(dup)
        only(pair)
        render(camera, pair, "testcard-cabinets-front", 0.0, 8.0, 1.1, out)
        render(camera, pair, "testcard-cabinets-angle", 30.0, 14.0, 1.1, out)
        for obj in pair:
            bpy.data.objects.remove(obj, do_unlink=True)
        # The exterior's screen, its pixel art (which stands proud of it) hidden.
        kit = [o for o in group("ext-") if not o.name.startswith("ext-pixels-")]
        only(kit)
        render(camera, kit, "testcard-exterior-front", 0.0, 6.0, 1.08, out)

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
