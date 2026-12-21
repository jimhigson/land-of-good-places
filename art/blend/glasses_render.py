"""Renders her glasses to ``art/renders/glasses/`` so a human can eyeball them.

    pnpm run render:glasses
    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/glasses_render.py -- <out-dir>

Not part of ``pnpm run blend:glasses`` — review pictures, not shipped bytes.
Each kind is drawn three times side by side, in three colour combinations (its
own first), worn on a stand-in head: the kid's skull, ears and painted eyes as
measured into ``glasses_fit.json``, so what the lenses cover and how the arms
run is the game's, and the eyes show through the glass the way they do there.
Front on and three-quarter, plus all three kinds at the game camera's angle.
EEVEE with the game's four-band toon ramp and its ink outline.

## It copies nothing

* **The geometry** is ``glasses.blend``'s.
* **The colours** are the game's swatches, carried in ``glasses_fit.json``;
  the skin, eyes and sky are ``PALETTE``'s, parsed (``castle_render``).
* **The ink line** is ``glasses.ts``' ``GLASSES_FRAME_INK``, read.
* **The combinations** are ``glasses_constants.RENDER_COMBOS``.
"""

import math
import os
import sys
import traceback

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import glasses_constants as K  # noqa: E402
from blendkit import REPO, ts_const  # noqa: E402
from castle_render import linear_rgba, palette_values  # noqa: E402
from claw_machine_render import ink_tint, toon_ramp  # noqa: E402
from glasses_build import BLEND, g2b  # noqa: E402

DEFAULT_OUT = os.path.join(REPO, "art", "renders", "glasses")
INK = ts_const("src/art/models/glasses.ts", "GLASSES_FRAME_INK")
SKIN_INK = 0.02  # kid.ts' skull outline, for the stand-in head only
SPACING = 1.75  # metres between the three heads


def hex_of(text: str) -> int:
    return int(text.lstrip("#"), 16)


class Look:
    """The game's toon look in EEVEE: the four-band ramp, ink hulls, a sun."""

    def __init__(self, values):
        self.values = values
        self.ramp = toon_ramp()
        self.cache = {}
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_EEVEE"
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.render.resolution_x = 1500
        scene.render.resolution_y = 620
        scene.render.image_settings.file_format = "PNG"
        world = bpy.data.worlds.new("review-world")
        scene.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        bg.inputs["Color"].default_value = linear_rgba(values["PALETTE.skyDayBottom"])
        bg.inputs["Strength"].default_value = 0.6
        sun_data = bpy.data.lights.new("review-sun", type="SUN")
        sun_data.energy = 2.6
        sun_data.angle = math.radians(8)
        sun = bpy.data.objects.new("review-sun", sun_data)
        sun.rotation_euler = (math.radians(50), 0.0, math.radians(-30))
        scene.collection.objects.link(sun)

    def toon(self, hex_value, opacity=1.0):
        key = ("toon", hex_value, opacity)
        if key in self.cache:
            return self.cache[key]
        mat = bpy.data.materials.new(f"toon-{hex_value:06x}-{opacity:.2f}")
        mat.use_nodes = True
        nt = mat.node_tree
        for node in list(nt.nodes):
            nt.nodes.remove(node)
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        emit = nt.nodes.new("ShaderNodeEmission")
        diffuse = nt.nodes.new("ShaderNodeBsdfDiffuse")
        to_rgb = nt.nodes.new("ShaderNodeShaderToRGB")
        bw = nt.nodes.new("ShaderNodeRGBToBW")
        band = nt.nodes.new("ShaderNodeValToRGB")
        band.color_ramp.interpolation = "CONSTANT"
        stops = band.color_ramp.elements
        while len(stops) < len(self.ramp):
            stops.new(0.5)
        for stop, pos, level in zip(stops, [0.0, 0.24, 0.46, 0.72], self.ramp):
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
        if opacity < 1.0:
            # Glass: the toon colour over what is behind it, by the swatch's own opacity.
            clear = nt.nodes.new("ShaderNodeBsdfTransparent")
            blend = nt.nodes.new("ShaderNodeMixShader")
            blend.inputs[0].default_value = opacity
            nt.links.new(clear.outputs[0], blend.inputs[1])
            nt.links.new(emit.outputs[0], blend.inputs[2])
            nt.links.new(blend.outputs[0], out.inputs[0])
            mat.surface_render_method = "BLENDED"
            mat.use_backface_culling = False
        else:
            nt.links.new(emit.outputs[0], out.inputs[0])
        self.cache[key] = mat
        return mat

    def ink(self, hex_value):
        tint = ink_tint(hex_value, self.values["PALETTE.ink"])
        key = ("ink", tint)
        if key in self.cache:
            return self.cache[key]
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
        self.cache[key] = mat
        return mat

    def paint(self, obj, hex_value, outline=0.0, opacity=1.0):
        obj.data.materials.clear()
        obj.data.materials.append(self.toon(hex_value, opacity))
        if outline > 0:
            obj.data.materials.append(self.ink(hex_value))
            mod = obj.modifiers.new("ink", "SOLIDIFY")
            mod.thickness = outline
            mod.offset = 1.0
            mod.use_flip_normals = True
            mod.material_offset = 1
            mod.use_rim = False


def mesh_object(name, verts_g, faces, coll):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(g2b(v)) for v in verts_g], [], faces)
    mesh.validate(verbose=False)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    coll.objects.link(obj)
    return obj


def ellipsoid(name, centre, radii, coll):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=32, radius=1.0)
    verts = [(centre[0] + v.co.x * radii[0], centre[1] + v.co.z * radii[1], centre[2] - v.co.y * radii[2]) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return mesh_object(name, verts, faces, coll)


def stand_in_head(look, coll):
    """The kid's skull, ears and painted eyes, as measured — bald, so nothing hides the arms."""
    values = look.values
    parts = []
    skull = ellipsoid("head.skull", K.SKULL_CENTRE, K.SKULL_RADII, coll)
    look.paint(skull, values["PALETTE.skin"], SKIN_INK)
    parts.append(skull)
    for i, (lo, hi) in enumerate(K.EARS):
        centre = [(a + b) / 2 for a, b in zip(lo, hi)]
        radii = [(b - a) / 2 for a, b in zip(lo, hi)]
        ear = ellipsoid(f"head.ear{i}", centre, radii, coll)
        look.paint(ear, values["PALETTE.skin"])
        parts.append(ear)
    centre = Vector(K.SKULL_CENTRE)
    for i, outline in enumerate(K.EYE_OUTLINES):
        # A painted eye stands 1 mm proud of the skin, as a fan from its middle.
        pts = [Vector(p) for p in outline]
        middle = Vector(K.EYE_CENTRES[i])
        lift = lambda p: p + (p - centre).normalized() * 0.001  # noqa: E731
        verts = [lift(middle)] + [lift(p) for p in pts]
        faces = [(0, 1 + k, 1 + (k + 1) % len(pts)) for k in range(len(pts))]
        eye = mesh_object(f"head.eye{i}", verts, faces, coll)
        look.paint(eye, values["PALETTE.eyeDark"])
        parts.append(eye)
    return parts


def dressed(look, kind, frame_name, lens_name, coll):
    frame_hex = hex_of(K.FRAME_COLOURS[frame_name]["hex"])
    lens = K.LENS_COLOURS[lens_name]
    out = []
    for piece in ("frame", "lens"):
        source = bpy.data.objects[f"{kind}.{piece}"]
        obj = bpy.data.objects.new(f"{kind}.{piece}.{frame_name}.{lens_name}", source.data.copy())
        coll.objects.link(obj)
        if piece == "frame":
            look.paint(obj, frame_hex, INK)
        else:
            look.paint(obj, hex_of(lens["hex"]), 0.0, lens["opacity"])
        out.append(obj)
    return out


def place(objects, x):
    for obj in objects:
        obj.matrix_world = Matrix.Translation(g2b((x, 0.0, 0.0))) @ obj.matrix_world


def shoot(objects, azimuth_deg, elevation_deg, path, pad=1.12):
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("review-camera")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("review-camera", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    az, el = math.radians(azimuth_deg), math.radians(elevation_deg)
    # Game axes: in front of her is +Z; the camera stands out along the bearing and up.
    direction_g = Vector((math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)))
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for obj in objects:
        for corner in obj.bound_box:
            w = obj.matrix_world @ Vector(corner)
            lo = Vector((min(lo[i], w[i]) for i in range(3)))
            hi = Vector((max(hi[i], w[i]) for i in range(3)))
    centre = (lo + hi) / 2
    cam.location = centre + g2b(direction_g) * 20.0
    cam.rotation_euler = (-g2b(direction_g)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    to_cam = cam.matrix_world.inverted()
    clo = Vector((1e9, 1e9, 1e9))
    chi = Vector((-1e9, -1e9, -1e9))
    for obj in objects:
        for corner in obj.bound_box:
            p = to_cam @ (obj.matrix_world @ Vector(corner))
            clo = Vector((min(clo[i], p[i]) for i in range(3)))
            chi = Vector((max(chi[i], p[i]) for i in range(3)))
    mid = (clo + chi) / 2
    mid.z = 0.0
    cam.location = cam.matrix_world @ mid
    aspect = scene.render.resolution_x / scene.render.resolution_y
    cam_data.ortho_scale = max(chi.x - clo.x, (chi.y - clo.y) * aspect) * pad
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("  wrote", path)
    bpy.data.objects.remove(cam, do_unlink=True)


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    out = argv[0] if argv else DEFAULT_OUT
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    look = Look(palette_values())
    sources = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    for obj in sources:
        obj.hide_render = True

    for kind in K.KINDS:
        coll = bpy.data.collections.new(f"review-{kind}")
        bpy.context.scene.collection.children.link(coll)
        shown = []
        for i, (frame_name, lens_name) in enumerate(K.RENDER_COMBOS[kind]):
            group = stand_in_head(look, coll) + dressed(look, kind, frame_name, lens_name, coll)
            place(group, (i - 1) * SPACING)
            shown += group
        shoot(shown, 0.0, 6.0, os.path.join(out, f"{kind}-front.png"))
        shoot(shown, 38.0, 18.0, os.path.join(out, f"{kind}-three-quarter.png"))
        coll.hide_render = True

    # All three in their own colours, from about where the game's camera is:
    # 38° down onto a head her crown tips back by ten.
    coll = bpy.data.collections.new("review-lineup")
    bpy.context.scene.collection.children.link(coll)
    shown = []
    for i, kind in enumerate(K.KINDS):
        d = K.DEFAULTS[kind]
        group = stand_in_head(look, coll) + dressed(look, kind, d["frame"], d["lens"], coll)
        place(group, (i - 1) * SPACING)
        shown += group
    shoot(shown, 20.0, 28.0, os.path.join(out, "lineup-game-angle.png"))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
