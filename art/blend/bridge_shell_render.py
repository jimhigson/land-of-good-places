"""Comparison renders: the one-shell bridge beside today's, from the same cameras.

    LGP_SEED=5 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \\
      scripts/export-bridge-obj.mts <old-dir>
    node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \\
      scripts/export-bridge-old-textures.mts <old-dir>
    blender --background --factory-startup --python-exit-code 1 \\
      --python art/blend/bridge_shell_render.py -- <old-dir> [seed]

Writes ``art/renders/bridge-shell/{new,old}-<shot>.png`` and
``{new,old}-uv-<shot>.png``:

* **new** is ``art/blend/bridge_shell/seed-<seed>.glb`` — the exported file, the
  one the manifold check passes, not the ``.blend`` it came from;
* **old** is today's bridge exactly as the park builds it
  (``export-bridge-obj.mts``: every drawn mesh, its own UVs), wearing the very
  canvases ``pinkStoneTexture`` / ``archStoneTexture`` paint for it
  (``export-bridge-old-textures.mts`` runs the game's painters, it does not
  port them), and ``stonePinkLight`` on its coping, ring and wall-top parts;
* both stand in the same surroundings (``context-<i>.obj``: terrain, paving,
  rails, fence, trees), coloured with the park's own colours.

**Shading is an emulation of the game's toon ramp, not the game's renderer.**
Every surface is ``base × TOON_RAMP[band(N·L)]`` — the four bands of
``src/art/style/materials.ts``, read from there, on the same
``N·L·½ + ½`` lookup three's ``MeshToonMaterial`` uses — with ``N`` the
normal-mapped normal where a normal map exists. No ambient, no shadows, no
outlines. It is here to compare two meshes and their texturing under identical
light, not to predict the game's exact pixels.

The **uv** renders swap the albedo for a checker of ``UV_CELL`` metres, scaled
by each mesh's own metres-per-UV-unit, so a seam, a jump or a stretch in the
UV layout shows as a broken or distorted checker.
"""

import json
import math
import os
import re
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bridge_shell_constants as C  # noqa: E402
from blendkit import REPO  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
if not argv:
    raise SystemExit("usage: ... --python bridge_shell_render.py -- <old-dir> [seed]")
OLD_DIR = argv[0]
SEED = argv[1] if len(argv) > 1 else "5"
RENDERS = os.path.join(REPO, "art", "renders", "bridge-shell")

#: The checker cell of the uv renders, metres. Render-only.
UV_CELL = 0.25


def ts_number_array(relative_path, name):
    """``export const NAME = [a, b, …] as const;`` out of a game module."""
    with open(os.path.join(REPO, relative_path), encoding="utf-8") as handle:
        found = re.findall(rf"^export const {name} = \[([^\]]*)\](?: as const)?;", handle.read(), flags=re.MULTILINE)
    if len(found) != 1:
        raise RuntimeError(f"{relative_path}: expected one `export const {name} = [...]`, found {len(found)}")
    return [float(x) for x in found[0].split(",") if x.strip()]


def ts_module_number(relative_path, name):
    """``const NAME = <number>;`` (exported or not) out of a game module: for
    the old bridge's own private texture scale, which nothing else reads."""
    with open(os.path.join(REPO, relative_path), encoding="utf-8") as handle:
        found = re.findall(rf"^(?:export )?const {name} = (-?\d+(?:\.\d+)?);", handle.read(), flags=re.MULTILINE)
    if len(found) != 1:
        raise RuntimeError(f"{relative_path}: expected one `const {name} = <number>;`, found {len(found)}")
    return float(found[0])


TOON_RAMP = ts_number_array("src/art/style/materials.ts", "TOON_RAMP")
OLD_TEXTURE_METRES = ts_module_number(C.BRIDGES, "TEXTURE_METRES")


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_linear(h):
    v = int(h, 16)
    return tuple(srgb_to_linear(((v >> s) & 255) / 255.0) for s in (16, 8, 0)) + (1.0,)


def g2b(x, y, z):
    return Vector((x, -z, y))


# --- the shots ----------------------------------------------------------------
# Each camera is placed in the bridge's own frame at its crown, so the same
# shot works on any bridge: (metres across, metres along, metres up) from the
# crown's soffit, aimed at the crown's soffit — or, for the deck shot, from
# the road at a child's eye height looking at the parapet.
SHOTS = {
    "arch": ((13.0, 0.0, -1.5), None),
    "flank": ((26.0, -6.0, 3.0), None),
    "iso": ((-24.0, -22.0, 26.0), None),
    "close": ((4.5, -2.0, 0.3), None),
    "deck": ((-0.6, -7.0, None), (1.4, 1.0, 0.45)),
}
UV_SHOTS = ("iso", "close", "deck")
LENS = 30.0

#: The light, in the bridge's frame (across, along, up): from the arch camera's
#: side and above, so the tunnel mouth and its ring are lit.
SUN = (0.55, -0.35, 0.76)


def frame(sk):
    crown = min(sk["rings"], key=lambda r: abs(r["along"]))
    cx, cz = crown["centre"]
    ax, az = crown["acrossDir"]
    dx, dz = crown["dir"]
    mid = len(crown["soffit"]) // 2

    def at(across, along, y):
        return g2b(cx + ax * across + dx * along, y, cz + az * across + dz * along)

    def road(along):
        ring = min(sk["rings"], key=lambda r: abs(r["along"] - along))
        return ring["surface"][len(ring["surface"]) // 2]

    sun = Vector((ax * SUN[0] + dx * SUN[1], SUN[2], az * SUN[0] + dz * SUN[1]))
    return crown["soffit"][mid], at, road, g2b(*sun).normalized()


# --- materials ----------------------------------------------------------------


def toon(name, sun, base=None, image=None, vertex_colour=None, normal_map=None, uv_map=None, checker_scale=None):
    """``base × TOON_RAMP[band(N·L·½ + ½)]`` as an emission shader."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(emit.outputs[0], out.inputs["Surface"])

    uv = None
    if uv_map is not None:
        uv = nt.nodes.new("ShaderNodeUVMap")
        uv.uv_map = uv_map

    # Albedo.
    if checker_scale is not None:
        chk = nt.nodes.new("ShaderNodeTexChecker")
        chk.inputs["Scale"].default_value = checker_scale
        chk.inputs["Color1"].default_value = (0.92, 0.92, 0.95, 1.0)
        chk.inputs["Color2"].default_value = (0.08, 0.16, 0.42, 1.0)
        if uv is not None:
            nt.links.new(uv.outputs["UV"], chk.inputs["Vector"])
        albedo = chk.outputs["Color"]
    elif image is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(image, check_existing=True)
        tex.interpolation = "Linear"
        if uv is not None:
            nt.links.new(uv.outputs["UV"], tex.inputs["Vector"])
        albedo = tex.outputs["Color"]
    else:
        rgb = nt.nodes.new("ShaderNodeRGB")
        rgb.outputs[0].default_value = base
        albedo = rgb.outputs[0]
    if vertex_colour is not None and checker_scale is None:
        attr = nt.nodes.new("ShaderNodeAttribute")
        attr.attribute_name = vertex_colour
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs["Factor"].default_value = 1.0
        nt.links.new(albedo, mul.inputs[6])
        nt.links.new(attr.outputs["Color"], mul.inputs[7])
        albedo = mul.outputs[2]

    # The normal: normal-mapped where there is a map.
    if normal_map is not None:
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = bpy.data.images.load(normal_map, check_existing=True)
        ntex.image.colorspace_settings.name = "Non-Color"
        if uv is not None:
            nt.links.new(uv.outputs["UV"], ntex.inputs["Vector"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.space = "TANGENT"
        if uv_map is not None:
            nmap.uv_map = uv_map
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        normal = nmap.outputs["Normal"]
    else:
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        normal = geo.outputs["Normal"]

    dot = nt.nodes.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    nt.links.new(normal, dot.inputs[0])
    dot.inputs[1].default_value = sun
    lookup = nt.nodes.new("ShaderNodeMath")
    lookup.operation = "MULTIPLY_ADD"
    lookup.inputs[1].default_value = 0.5
    lookup.inputs[2].default_value = 0.5
    nt.links.new(dot.outputs["Value"], lookup.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    els = ramp.color_ramp.elements
    while len(els) < len(TOON_RAMP):
        els.new(0.5)
    for i, value in enumerate(TOON_RAMP):
        els[i].position = i / len(TOON_RAMP)
        els[i].color = (value, value, value, 1.0)
    nt.links.new(lookup.outputs[0], ramp.inputs["Fac"])
    shade = nt.nodes.new("ShaderNodeMix")
    shade.data_type = "RGBA"
    shade.blend_type = "MULTIPLY"
    shade.inputs["Factor"].default_value = 1.0
    nt.links.new(albedo, shade.inputs[6])
    nt.links.new(ramp.outputs["Color"], shade.inputs[7])
    nt.links.new(shade.outputs[2], emit.inputs["Color"])
    return mat


def assign(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


# --- scene --------------------------------------------------------------------


def import_obj(path, split_groups=False):
    before = set(bpy.data.objects)
    bpy.ops.wm.obj_import(filepath=path, forward_axis="NEGATIVE_Z", up_axis="Y", use_split_groups=split_groups)
    return [o for o in bpy.data.objects if o not in before]


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before and o.type == "MESH"]


def setup(sun):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 800
    scene.eevee.taa_render_samples = 32
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.62, 0.78, 0.92, 1.0)
    scene.world = world
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = LENS
    cam.data.clip_start = 0.05
    cam.data.clip_end = 400.0
    return cam


def aim(cam, pos, target):
    cam.location = pos
    cam.rotation_euler = (target - pos).to_track_quat("-Z", "Y").to_euler()


def main():
    with open(os.path.join(C.OUT_DIR, f"seed-{SEED}.skeleton.json"), encoding="utf-8") as handle:
        park = json.load(handle)
    if len(park["bridges"]) != 1:
        print(f"bridge_shell_render: seed {SEED} has {len(park['bridges'])} bridges; rendering the first")
    sk = park["bridges"][0]
    soffit_y, at, road, sun = frame(sk)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    cam = setup(sun)

    # Surroundings, in the park's own colours.
    context = import_obj(os.path.join(OLD_DIR, "context-0.obj"))
    flat = {}
    for o in context:
        if o.type != "MESH":
            continue
        hexcode = o.name.split("#")[1][:6] if "#" in o.name else "cccccc"
        if hexcode not in flat:
            flat[hexcode] = toon(f"ctx-{hexcode}", sun, base=hex_linear(hexcode))
        assign(o, flat[hexcode])

    # Today's bridge.
    old = import_obj(os.path.join(OLD_DIR, "bridge-0.obj"), split_groups=True)
    light = tuple(srgb_to_linear(c) for c in C.STONE_PINK_LIGHT) + (1.0,)
    pink_png = os.path.join(OLD_DIR, "pinkStone.png")
    arch_png = os.path.join(OLD_DIR, "archStone.png")
    old_mats = {
        "look": {
            "shell-0": toon("old-stone", sun, image=pink_png, uv_map="UVMap"),
            "shell-1": toon("old-arch", sun, image=arch_png, uv_map="UVMap"),
            "flat": toon("old-coping", sun, base=light),
        },
        "uv": {
            "shell-0": toon("old-uv-stone", sun, uv_map="UVMap", checker_scale=OLD_TEXTURE_METRES / UV_CELL),
            "shell-1": toon("old-uv-arch", sun, uv_map="UVMap", checker_scale=OLD_TEXTURE_METRES / UV_CELL),
            "flat": toon("old-uv-coping", sun, base=light),
        },
    }

    def old_part(o):
        for key in ("shell-0", "shell-1"):
            if key in o.name:
                return key
        return "flat"

    print("OLD PARTS", sorted((o.name, old_part(o), bool(o.data.uv_layers)) for o in old if o.type == "MESH"))

    # The new bridge: the exported file itself.
    new = import_glb(os.path.join(C.OUT_DIR, f"seed-{SEED}.glb"))
    colour = new[0].data.color_attributes[0].name
    uv_map = new[0].data.uv_layers[0].name
    grain = os.path.join(C.OUT_DIR, "bridge-stone-grain.png")
    normal = os.path.join(C.OUT_DIR, "bridge-stone-normal.png")
    new_mats = {
        "look": toon("new-stone", sun, image=grain, vertex_colour=colour, normal_map=normal, uv_map=uv_map),
        "uv": toon("new-uv", sun, uv_map=uv_map, checker_scale=C.TEXTURE_METRES / UV_CELL),
    }

    os.makedirs(RENDERS, exist_ok=True)
    written = []
    for which in ("new", "old"):
        for o in new:
            o.hide_render = which != "new"
        for o in old:
            o.hide_render = which != "old"
        for mode in ("look", "uv"):
            if which == "new":
                for o in new:
                    assign(o, new_mats[mode])
            else:
                for o in old:
                    if o.type == "MESH":
                        assign(o, old_mats[mode][old_part(o)])
            for shot, (place, look) in SHOTS.items():
                if mode == "uv" and shot not in UV_SHOTS:
                    continue
                across, along, up = place
                if look is None:
                    pos = at(across, along, soffit_y + up)
                    target = at(0.0, 0.0, soffit_y)
                else:
                    pos = at(across, along, road(along) + 1.0)
                    t_across, t_along, t_up = look
                    target = at(t_across, t_along, road(t_along) + t_up)
                aim(cam, pos, target)
                name = f"{which}-{shot}.png" if mode == "look" else f"{which}-uv-{shot}.png"
                path = os.path.join(RENDERS, name)
                bpy.context.scene.render.filepath = path
                bpy.ops.render.render(write_still=True)
                written.append(path)
    for path in written:
        print("RENDERED", path)


main()
