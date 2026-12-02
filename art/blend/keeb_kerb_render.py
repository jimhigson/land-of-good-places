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

import bmesh
import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import keeb_kerb_constants as K  # noqa: E402

BLEND = os.path.join(K.REPO, "art", "blend", "keeb_kerb.blend")
OUT = os.path.join(K.REPO, "art", "renders", "keeb-kerb")
FACE_SIZE = 512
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
# The face canvas
# =============================================================================


def paint_face(look: dict, expression: str = "calm") -> bpy.types.Image:
    """The face, painted in metres in the front view and stored in the face UV frame."""
    n = FACE_SIZE
    m = K.FACE_UV_MARGIN
    a, b, cz = K.FACE_HALF_WIDTH, K.FACE_HALF_HEIGHT, K.FACE_CENTRE_Z
    px = (np.arange(n) + 0.5) / n
    u, v = np.meshgrid(px, px)
    x = ((u - m) / (1 - 2 * m)) * 2 * a - a
    z = ((v - m) / (1 - 2 * m)) * 2 * b + (cz - b)
    fx, fz = x / a, (z - cz) / b
    aa = 1.5 * (2 * a / (1 - 2 * m)) / n  # one pixel and a half, in metres

    img = np.ones((n, n, 3))

    def fill(mask_sdf, colour, soft=None):
        width = soft if soft is not None else aa
        alpha = np.clip(0.5 - mask_sdf / width, 0.0, 1.0)[..., None]
        img[:] = img * (1 - alpha) + np.array(hex_rgb(colour)) * alpha

    def ellipse(cx, cy, rx, ry):
        return (np.sqrt(((x - cx) / rx) ** 2 + ((z - cy) / ry) ** 2) - 1.0) * min(rx, ry)

    # Cream, a little past the oval so the cut never shows white.
    oval = (np.abs(fx) ** K.FACE_ROUNDNESS + np.abs(fz) ** K.FACE_ROUNDNESS) ** (1 / K.FACE_ROUNDNESS) - 1.08
    fill(oval * min(a, b), look["face"])

    ex, ey = K.EYE_X * a, cz + K.EYE_Y * b
    ew, eh = K.EYE_W * a, K.EYE_H * b
    for side in (-1, 1):
        cx = side * ex
        # Blush: below and outboard of the eye, airbrushed.
        fill(ellipse(side * K.CHEEK_X * a, cz + K.CHEEK_Y * b, 0.048, 0.027), look["cheek"], soft=0.022)
        if expression == "calm":
            fill(ellipse(cx, ey, ew, eh), look["eye"])
            # Two shines: a big one high and outboard, a tiny one low and inboard.
            fill(ellipse(cx + side * ew * 0.36, ey + eh * 0.40, ew * 0.36, ew * 0.36), look["eyeShine"])
            fill(ellipse(cx - side * ew * 0.40, ey - eh * 0.42, ew * 0.17, ew * 0.17), look["eyeShine"])
    # Mouth: a small stroked smile.
    my = cz + K.MOUTH_Y * b
    radius = 0.030
    centre_y = my + radius * 0.55
    d = np.sqrt(x ** 2 + (z - centre_y) ** 2)
    ang = np.arctan2(z - centre_y, x)
    arc = np.where((ang < -0.45) & (ang > -math.pi + 0.45), np.abs(d - radius), 1.0)
    ends = []
    for t in (-0.45, -math.pi + 0.45):
        pxe, pze = radius * math.cos(t), centre_y + radius * math.sin(t)
        ends.append(np.sqrt((x - pxe) ** 2 + (z - pze) ** 2))
    stroke = np.minimum(arc, np.minimum(*ends)) - 0.0062
    fill(stroke, look["mouth"])

    image = bpy.data.images.new(f"face-{expression}", n, n, alpha=True)
    rgba = np.concatenate([img, np.ones((n, n, 1))], axis=2).astype(np.float32)
    image.pixels.foreach_set(rgba.ravel())
    # Save it and load it back as a file: a *generated* image regenerates (black)
    # on pack() and on update(), and the render would see that, not the paint.
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"face-{expression}.png")
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)
    loaded = bpy.data.images.load(path, check_existing=False)
    loaded.colorspace_settings.name = "sRGB"
    return loaded


# =============================================================================
# Materials
# =============================================================================


def toon_material(face: bpy.types.Image) -> bpy.types.Material:
    mat = bpy.data.materials.new("keebKerb-toon")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    attr = nt.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "paint"
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = face
    tex.extension = "EXTEND"
    uvmap = nt.nodes.new("ShaderNodeUVMap")
    uvmap.uv_map = "UVMap"
    nt.links.new(uvmap.outputs["UV"], tex.inputs["Vector"])
    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    mul.inputs["Factor"].default_value = 1.0
    nt.links.new(attr.outputs["Color"], mul.inputs[6])
    nt.links.new(tex.outputs["Color"], mul.inputs[7])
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
    nt.links.new(mul.outputs[2], shade.inputs[6])
    nt.links.new(ramp.outputs["Color"], shade.inputs[7])
    nt.links.new(shade.outputs[2], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def ink_material(name: str, colour: int) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (*hex_linear(colour), 1.0)
    # Back faces only: the hull's near side (flipped, so back-facing) is see-through.
    clear = nt.nodes.new("ShaderNodeBsdfTransparent")
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(geo.outputs["Backfacing"], mix.inputs["Fac"])
    nt.links.new(emit.outputs["Emission"], mix.inputs[1])
    nt.links.new(clear.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    mat.use_backface_culling = True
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
    """The game's inverted hull: push along vertex normals, flip, back faces only."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * thickness
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(obj.name + "-ink")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.clear()
    mesh.materials.append(material)
    ink = bpy.data.objects.new(obj.name + "-ink", mesh)
    for c in obj.users_collection:
        c.objects.link(ink)
    ink.parent = obj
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


# (part, hinge radians about the forward axis for each ear, right-arm raise)
POSES = {
    "base": {"ears": 0.0, "arm": 0.0, "lift": 0.0, "squash": (1.0, 1.0, 1.0)},
    "bubble": {"ears": 0.25, "arm": 0.95, "lift": 0.0, "squash": (1.03, 1.03, 1.0)},
    "spark": {"ears": 1.95, "arm": 0.75, "lift": 0.0, "squash": (1.07, 1.07, 0.9)},
    "leaf": {"ears": 1.35, "arm": 0.25, "lift": 0.0, "squash": (1.0, 1.0, 1.0)},
    "boing": {"ears": 1.9, "arm": 0.95, "lift": K.BOING_SPRING_HEIGHT, "squash": (1.08, 1.08, 0.92)},
}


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


def main():
    look, source = K.look_colours()
    ink = palette_ink()
    house = palette_values()
    outfits, outfit_source = outfit_palettes()
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    scene, cam = setup_scene()

    face = paint_face(look)
    toon = toon_material(face)
    ink_body = ink_material("ink-body", 0)
    ink_boot = ink_material("ink-boot", 0)
    ink_item = ink_material("ink-item", 0)
    ink_leaf = ink_material("ink-leaf", K.ink_tint(look["sproutStem"], ink))
    film = None

    def set_ink(mat, colour):
        mat.node_tree.nodes["Emission"].inputs["Color"].default_value = (*hex_linear(K.ink_tint(colour, ink)), 1.0)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    loops = {}
    for obj in meshes:
        loops[obj.name] = slot_loops(obj)
        obj.data.materials.clear()
        if obj.name.endswith("-film"):
            film = film or film_material(house[K.FORM_ACCENTS["bubble"]["film"]])
            obj.data.materials.append(film)
            continue
        obj.data.materials.append(toon)
        kind = obj.name.split("-")[1]
        mat = {"boot": ink_boot, "coil": ink_item, "sprout": ink_leaf, "flower": ink_leaf, "item": ink_item}.get(kind, ink_body)
        thick = K.OUTLINE * (0.5 if kind in ("sprout", "flower") else 0.7 if kind in ("item", "coil") else 1.0)
        outline(obj, thick, mat)

    # Everything that rides on the body follows it; items follow the right hand.
    body = bpy.data.objects["keebKerb-body"]
    hand = bpy.data.objects["keebKerb-hand-R"]
    bpy.context.view_layer.update()
    for obj in meshes:
        kind = obj.name.split("-")[1]
        if obj.name.endswith("-low") or obj is body:
            continue
        if kind in ("ear", "arm", "sprout", "flower"):
            obj.parent = body
        elif kind == "item":
            world = obj.matrix_world.copy()
            obj.parent = hand
            obj.matrix_parent_inverse = hand.matrix_world.inverted()
            obj.matrix_world = world
    bpy.context.view_layer.update()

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
        p = POSES[form]
        body.scale = p["squash"]
        body.location = (0, 0, p["lift"])
        for o in bpy.data.objects:
            name = o.name
            if o.type != "MESH" or name.endswith("-ink") or name.endswith("-low"):
                continue
            kind = name.split("-")[1]
            if kind == "ear":
                left = "-L" in name
                o.rotation_euler = (0, -p["ears"] if left else p["ears"], 0)
            elif name == "keebKerb-arm-R":
                o.rotation_euler = (0, p["arm"], 0)
            elif kind == "item":
                o.rotation_euler = (0, -p["arm"], 0)  # held upright whatever the arm does
            elif kind == "boot":
                o.location.z = p["lift"]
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
