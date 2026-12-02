"""Renders Keeb-Kerb for review into ``art/renders/keeb-kerb/``.

    blender --background --factory-startup --python-exit-code 1 \
        --python art/blend/keeb_kerb_render.py

Review pictures, not shipped bytes. EEVEE with an emission-only toon shader:
each part's colour × the game's four-band ramp (``TOON_RAMP`` = 0.42 / 0.64 /
0.85 / 1.0 at N·L = −0.5, 0, +0.5, ART_DIRECTION §2), and the game's own
inverted-hull outline (vertices pushed along their normals, back faces only,
ink-tinted). So the picture is the shading the game will give it, not
Blender's.

It reads, and copies nothing:
* **the geometry** from ``keeb_kerb.blend`` (``keeb_kerb_build.py``'s output);
* **the colours** from the game's ``look.ts`` and ``palette.ts`` ink;
* **the face** is painted from ``keeb_kerb_constants``' feature positions, the
  same numbers the game's face canvas is drawn to (see the contract).
"""

import math
import os
import re
import sys
import traceback

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import keeb_kerb_build as Build  # noqa: E402
import keeb_kerb_constants as K  # noqa: E402
import keeb_kerb_face as Face  # noqa: E402

BLEND = os.path.join(K.REPO, "art", "blend", "keeb_kerb.blend")
OUT = os.path.join(K.REPO, "art", "renders", "keeb-kerb")
LIGHT = Vector((-0.45, -0.75, 0.62)).normalized()  # from front-left, above (Blender space)
RAMP = (0.42, 0.64, 0.85, 1.0)

# (stem, azimuth°, elevation°) — azimuth 0 looks at the face; negative swings
# the camera round to the character's right.
SHOTS = [
    ("front", 0.0, 4.0),
    ("three-quarter", -38.0, 12.0),
    ("side", -90.0, 4.0),
    ("game-angle", -24.0, 38.0),
]


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(value: int):
    return ((value >> 16) & 255) / 255.0, ((value >> 8) & 255) / 255.0, (value & 255) / 255.0


def hex_linear(value: int):
    return tuple(srgb_to_linear(c) for c in hex_rgb(value))


def palette_ink() -> int:
    text = open(os.path.join(K.REPO, "src", "core", "palette.ts"), encoding="utf-8").read()
    found = re.findall(r"^  ink: 0x([0-9a-fA-F]{6}),", text, flags=re.MULTILINE)
    assert len(found) == 1, "palette.ts must name PALETTE.ink exactly once"
    return int(found[0], 16)


# =============================================================================
# The face atlas and the materials
# =============================================================================


def load_atlas(look: dict) -> bpy.types.Image:
    """Paints the atlas (``keeb_kerb_face``), saves it as a review PNG, and loads it back."""
    pixels = Face.paint_atlas(look)
    h, w = pixels.shape[:2]
    image = bpy.data.images.new("keebKerb-face-atlas", w, h, alpha=True)
    image.pixels.foreach_set(pixels.astype(np.float32).ravel())
    # Save it and load it back as a file: a *generated* image regenerates (black)
    # on pack() and on update(), and the render would see that, not the paint.
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "face-atlas.png")
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)
    loaded = bpy.data.images.load(path, check_existing=False)
    loaded.colorspace_settings.name = "sRGB"
    return loaded


def toon_material(name: str, atlas: bpy.types.Image | None) -> bpy.types.Material:
    """Slot colour (× the atlas, for a face island) × the game's four-band ramp."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    attr = nt.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "paint"
    colour = attr.outputs["Color"]
    if atlas is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = atlas
        tex.extension = "EXTEND"
        uvmap = nt.nodes.new("ShaderNodeUVMap")
        uvmap.uv_map = "UVMap"
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.name = "frame"
        nt.links.new(uvmap.outputs["UV"], mapping.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs["Factor"].default_value = 1.0
        nt.links.new(colour, mul.inputs[6])
        nt.links.new(tex.outputs["Color"], mul.inputs[7])
        colour = mul.outputs[2]
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    dot = nt.nodes.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = tuple(LIGHT)
    nt.links.new(geo.outputs["Normal"], dot.inputs[0])
    remap = nt.nodes.new("ShaderNodeMapRange")
    remap.inputs["From Min"].default_value = -1.0
    remap.inputs["From Max"].default_value = 1.0
    nt.links.new(dot.outputs["Value"], remap.inputs["Value"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    els = ramp.color_ramp.elements
    els[0].position = 0.0
    els[0].color = (RAMP[0],) * 3 + (1,)
    els[1].position = 0.25
    els[1].color = (RAMP[1],) * 3 + (1,)
    for pos, val in ((0.5, RAMP[2]), (0.75, RAMP[3])):
        e = els.new(pos)
        e.color = (val,) * 3 + (1,)
    nt.links.new(remap.outputs["Result"], ramp.inputs["Fac"])
    shade = nt.nodes.new("ShaderNodeMix")
    shade.data_type = "RGBA"
    shade.blend_type = "MULTIPLY"
    shade.inputs["Factor"].default_value = 1.0
    nt.links.new(colour, shade.inputs[6])
    nt.links.new(ramp.outputs["Color"], shade.inputs[7])
    nt.links.new(shade.outputs[2], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def show_frame(mat: bpy.types.Material, kind: str, name: str):
    _, blender = Face.frame_offset(kind, name)
    mat.node_tree.nodes["frame"].inputs["Location"].default_value = (blender[0], blender[1], 0.0)


def ink_material(name: str, colour: int) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (*hex_linear(colour), 1.0)
    # The hull is the part pushed out along its normals, not flipped: its far
    # side (back-facing) is the ink, its near side is see-through.
    clear = nt.nodes.new("ShaderNodeBsdfTransparent")
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(geo.outputs["Backfacing"], mix.inputs["Fac"])
    nt.links.new(clear.outputs["BSDF"], mix.inputs[1])
    nt.links.new(emit.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


SLOT_NAMES = list(K.SLOTS)


def slot_loops(obj) -> np.ndarray:
    """Each face corner's slot, as an index into SLOT_NAMES (nearest key wins)."""
    src = obj.data.color_attributes["slot"]
    raw = np.empty(len(src.data) * 4, dtype=np.float32)
    src.data.foreach_get("color", raw)
    rgb = raw.reshape(-1, 4)[:, :3]
    keys = np.array([K.SLOTS[n][0] for n in SLOT_NAMES], dtype=np.float32)
    return np.argmin(((rgb[:, None, :] - keys[None, :, :]) ** 2).sum(axis=2), axis=1)


def paint(obj, loops: np.ndarray, colours: dict):
    """Writes real colours for ``colours`` (slot -> linear RGB) into a ``paint`` attribute."""
    mesh = obj.data
    dst = mesh.color_attributes.get("paint") or mesh.color_attributes.new("paint", "FLOAT_COLOR", "CORNER")
    table = np.array([(*colours[n], 1.0) for n in SLOT_NAMES], dtype=np.float32)
    dst.data.foreach_set("color", table[loops].ravel())
    mesh.update()


def outline(obj, thickness: float, material) -> bpy.types.Object:
    """The game's inverted hull: the same mesh pushed along its normals, far side only.

    A linked duplicate with a Displace modifier, so it follows the shape keys.
    """
    ink = bpy.data.objects.new(obj.name + "-ink", obj.data)
    for c in obj.users_collection:
        c.objects.link(ink)
    ink.parent = obj
    for slot in ink.material_slots:
        slot.link = "OBJECT"
        slot.material = material
    push = ink.modifiers.new("push", "DISPLACE")
    push.direction = "NORMAL"
    push.mid_level = 0.0
    push.strength = thickness
    return ink


# =============================================================================
# Forms
# =============================================================================

FORM_NAMES = ("base",) + tuple(K.FORMS)


def form_of(name: str):
    """Which form a part belongs to: one of K.FORMS, or None for the base parts."""
    for form in K.FORMS:
        if f"-{form}" in name:
            return form
    return None


def palette_values() -> dict:
    text = open(os.path.join(K.REPO, "src", "core", "palette.ts"), encoding="utf-8").read()
    return {k: int(v, 16) for k, v in re.findall(r"^  (\w+): 0x([0-9a-fA-F]{6}),", text, flags=re.MULTILINE)}


def outfit_palettes() -> tuple[dict, str]:
    """Each power's base-slot colours, from the game's outfits.ts (the one owner)."""
    path = "src/minigames/keebKerb/outfits.ts"
    full = os.path.join(K.REPO, path)
    if os.path.exists(full):
        text, source = open(full, encoding="utf-8").read(), path
    else:
        import subprocess  # noqa: PLC0415

        text = subprocess.run(["git", "-C", K.REPO, "show", f"{K.LOOK_BRANCH}:{path}"], check=True, capture_output=True, text=True).stdout
        source = f"{K.LOOK_BRANCH}:{path}"
    out = {}
    for form, body in re.findall(r"case '(\w+)': \{\s*const palette: KeebKerbPalette = \{([^}]*)\}", text):
        out[form] = {k: int(v, 16) for k, v in re.findall(r"(\w+): 0x([0-9a-fA-F]{6})", body)}
    assert set(K.FORMS) <= set(out), f"{source} lacks palettes for {set(K.FORMS) - set(out)}"
    return out, source


def form_colours(form: str, look: dict, outfits: dict, house: dict) -> dict:
    hexes = {}
    for name, (_, field) in K.SLOTS.items():
        hexes[name] = 0xFFFFFF if field is None else look[field]
    if form != "base":
        pal = outfits[form]
        for slot, key in (("checkA", "checkA"), ("checkB", "checkB"), ("ear", "ear"), ("earInner", "earInner"), ("boot", "boot"), ("cuff", "cuff")):
            hexes[slot] = pal[key]
        for slot, name in K.FORM_ACCENTS[form].items():
            hexes[slot] = house[name]
    return hexes


def frame(camera, objs, azimuth, elevation, pad=1.18):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    centre = (lo + hi) / 2
    az, el = math.radians(azimuth), math.radians(elevation)
    direction = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    camera.location = centre + direction * 6.0
    camera.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = max((hi - lo).length * 0.86, 0.5) * pad


def setup_scene():
    scene = bpy.context.scene
    # Cycles, emission only: the colours are exact and nothing waits on a GPU
    # shader compile (EEVEE stalled for a quarter of an hour here, then drew black).
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.cycles.transparent_max_bounces = 16
    scene.cycles.filter_width = 1.2
    scene.render.resolution_x = 900
    scene.render.resolution_y = 900
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    cam = bpy.data.objects.new("review-cam", bpy.data.cameras.new("review-cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam


def film_material(colour: int):
    mat = bpy.data.materials.new("film")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (*hex_linear(colour), 1.0)
    clear = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.inputs["Fac"].default_value = 0.5
    nt.links.new(clear.outputs["BSDF"], mix.inputs[1])
    nt.links.new(emit.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


def empty(name, at, parent=None):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    if parent is not None:
        e.parent = parent
        e.location = at - parent.matrix_world.translation
    else:
        e.location = at
    return e


def adopt(child, parent):
    """Parent ``child`` to ``parent`` without moving it."""
    world = child.matrix_world.copy()
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()
    child.matrix_world = world


def main():
    look, source = K.look_colours()
    ink = palette_ink()
    house = palette_values()
    outfits, outfit_source = outfit_palettes()
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    scene, cam = setup_scene()

    atlas = load_atlas(look)
    toon = toon_material("toon", None)
    eyes = toon_material("eyes", atlas)
    mouth = toon_material("mouth", atlas)
    ink_body = ink_material("ink-body", 0)
    ink_boot = ink_material("ink-boot", 0)
    ink_item = ink_material("ink-item", 0)
    ink_leaf = ink_material("ink-leaf", K.ink_tint(look["sproutStem"], ink))
    film = film_material(house[K.FORM_ACCENTS["bubble"]["film"]])

    def set_ink(mat, colour):
        mat.node_tree.nodes["Emission"].inputs["Color"].default_value = (*hex_linear(K.ink_tint(colour, ink)), 1.0)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    loops = {}
    for obj in meshes:
        loops[obj.name] = slot_loops(obj)
        # Swap each slot in place: clearing the list would reset every face's
        # material index to 0 and the face islands would draw as the toon.
        if obj.name.endswith("-film"):
            obj.data.materials[0] = film
            continue
        for i in range(len(obj.data.materials)):
            obj.data.materials[i] = (toon, eyes, mouth)[i]
        kind = obj.name.split("-")[1]
        mat = {"boot": ink_boot, "coil": ink_item, "sprout": ink_leaf, "flower": ink_leaf, "item": ink_item}.get(kind, ink_body)
        thick = K.OUTLINE * (0.5 if kind in ("sprout", "flower") else 0.7 if kind in ("item", "coil") else 1.0)
        outline(obj, thick, mat)

    # The pose rig: feet (stretch, lift) -> middle (nod, tilt) -> everything on the body.
    bpy.context.view_layer.update()
    middle_at = bpy.data.objects["keebKerb-middle"].matrix_world.translation.copy()
    feet = empty("pose-feet", Vector((0, 0, 0)))
    middle = empty("pose-middle", middle_at, feet)
    bpy.context.view_layer.update()
    riders = ("body", "ear", "arm", "sprout", "flower", "crown")
    for obj in list(bpy.data.objects):
        name = obj.name
        if not name.startswith("keebKerb-") or name.endswith("-low") or name.endswith("-ink") or obj.parent is not None:
            continue
        kind = name.split("-")[1]
        if kind in riders:
            adopt(obj, middle)
    hand = bpy.data.objects["keebKerb-hand-R"]
    boots = [bpy.data.objects["keebKerb-boot-L"], bpy.data.objects["keebKerb-boot-R"]]
    boot_rest = [b.location.copy() for b in boots]
    for side, boot in zip("LR", boots):
        coil = bpy.data.objects.get(f"keebKerb-coil-{side}-boing")
        if coil is not None:
            adopt(coil, boot)
    bpy.context.view_layer.update()
    body = bpy.data.objects["keebKerb-body"]
    items = [o for o in meshes if o.name.startswith("keebKerb-item-")]

    def show(form, lod="hero"):
        shown = []
        for o in bpy.data.objects:
            if o.type != "MESH":
                continue
            name = o.name.replace("-ink", "")
            low = name.endswith("-low")
            f = form_of(name)
            kind = name.split("-")[1]
            want = (lod == "low") == low
            if form in (None, "base"):
                want = want and f is None
            else:
                swapped_ears = form in ("spark", "leaf", "boing")
                if f is None:
                    want = want and not (kind == "ear" and swapped_ears)
                else:
                    want = want and f == form
            o.hide_render = not want
            if want and not o.name.endswith("-ink"):
                shown.append(o)
        return shown

    def pose(form):
        p = K.PERSONAS[form]
        stretch = p["stretch"]
        lift = p["lift"] + (K.BOING_SPRING_HEIGHT if form == "boing" else 0.0)
        feet.scale = (1 / math.sqrt(stretch), 1 / math.sqrt(stretch), stretch)
        feet.location = (0, 0, lift)
        middle.rotation_euler = (Matrix.Rotation(p["nod"], 3, "X") @ Matrix.Rotation(-p["tilt"], 3, "Y")).to_euler()
        for boot, rest in zip(boots, boot_rest):
            boot.location = rest + Vector((0, 0, lift))
        for o in bpy.data.objects:
            name = o.name
            if o.type != "MESH" or name.endswith("-ink") or name.endswith("-low"):
                continue
            kind = name.split("-")[1]
            if kind == "ear":
                left = "-L" in name
                raise_, back = p["ears"][0 if left else 1]
                o.rotation_euler = Build.ear_rotation(raise_, back, left).to_euler()
            elif kind == "arm":
                left = "-L" in name
                raise_, fwd = p["arms"][0 if left else 1]
                sign = 1.0 if left else -1.0
                o.rotation_euler = (Matrix.Rotation(-sign * fwd, 3, "Z") @ Matrix.Rotation(-sign * raise_, 3, "Y")).to_euler()
        if body.data.shape_keys:
            keys = body.data.shape_keys.key_blocks
            keys["cheekPuff"].value = p["cheekPuff"]
            keys["inhale"].value = p["inhale"]
        show_frame(eyes, "eyes", p["eyes"])
        show_frame(mouth, "mouth", p["mouth"])
        bpy.context.view_layer.update()
        # Held items: at the right hand, upright with the body, tipped as the persona says.
        upright = middle.matrix_world.to_3x3().normalized()
        pitch, roll = p["item"]
        turn = upright @ Matrix.Rotation(-roll, 3, "Y") @ Matrix.Rotation(-pitch, 3, "X")
        for item in items:
            item.matrix_world = Matrix.Translation(hand.matrix_world.translation) @ turn.to_4x4()
        bpy.context.view_layer.update()

    def colour(form):
        hexes = form_colours(form, look, outfits, house)
        lin = {k: hex_linear(v) for k, v in hexes.items()}
        for obj in meshes:
            paint(obj, loops[obj.name], lin)
        set_ink(ink_body, hexes["ear"])
        set_ink(ink_boot, hexes["boot"])
        set_ink(ink_item, hexes["accentA"])

    # --- the base, from four sides, and the low LOD ---------------------------
    colour("base")
    pose("base")
    for lod in ("hero", "low"):
        suffix = "-low" if lod == "low" else ""
        solids = show("base", lod)
        for stem, az, el in SHOTS if lod == "hero" else SHOTS[1:2]:
            frame(cam, solids, az, el)
            scene.render.filepath = os.path.join(OUT, f"base-{stem}{suffix}.png")
            bpy.ops.render.render(write_still=True)
            print(f"  wrote base-{stem}{suffix}.png")

    # --- the five forms, one camera, the game's three-quarter turn ------------
    # One ortho scale for all five (the biggest), each centred on itself, so
    # they are drawn to the same size and can be laid side by side.
    turn = -math.degrees(0.62)
    framing = {}
    for form in FORM_NAMES:
        pose(form)
        frame(cam, show(form), turn, 16.0, pad=1.0)
        framing[form] = (cam.location.copy(), cam.data.ortho_scale)
    scale = max(v[1] for v in framing.values()) * 1.02
    for form in FORM_NAMES:
        colour(form)
        pose(form)
        show(form)
        cam.location = framing[form][0]
        cam.data.ortho_scale = scale
        scene.render.filepath = os.path.join(OUT, f"form-{form}.png")
        bpy.ops.render.render(write_still=True)
        print(f"  wrote form-{form}.png")
    print(f"colours from {source} and {outfit_source}; accents from palette.ts")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
