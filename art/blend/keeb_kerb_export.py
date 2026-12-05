"""Exports Keeb-Kerb to ``src/art/assets/keebKerb.glb`` (hero) and ``keebKerbLow.glb`` (the pet).

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/keeb_kerb_export.py

It opens ``keeb_kerb.blend`` (``keeb_kerb_build.py``'s output) and, for each
level of detail:

1. keeps that level's objects and drops the other's (the low level loses its
   ``-low`` suffix, so both files use the same names);
2. scales her to **one body width** (glTF: +Y up, facing +Z, soles on y = 0);
3. adds the skeleton: ``body`` → ``middle`` → ``ear-L-0..3`` → ``ear-L-tip``,
   the same for R, every joint with the identity rest rotation;
4. skins the body to ``middle`` and every ear mesh (plain and every form's) to
   its chain, with smooth weights along the plain ears' spine;
5. gives the face islands the atlas (``keeb_kerb_face``), embedded;
6. exports, then **reads the file back** and checks what the contract promises.

The contract's numbers come from the same run: the block between the
``facts`` markers in ``KEEB_KERB_CONTRACT.md`` is rewritten every time, so it
cannot drift from the file.
"""

import json
import math
import os
import re
import struct
import sys
import traceback

import bpy
import numpy as np
from mathutils import Matrix, Vector, kdtree

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import keeb_kerb_build as Build  # noqa: E402
import keeb_kerb_constants as K  # noqa: E402
import keeb_kerb_face as Face  # noqa: E402
import keeb_kerb_pose as Pose  # noqa: E402

BLEND = Build.BLEND
ASSETS = os.path.join(K.REPO, "src", "art", "assets")
OUT = {"hero": os.path.join(ASSETS, "keebKerb.glb"), "low": os.path.join(ASSETS, "keebKerbLow.glb")}
ATLAS_PNG = os.path.join(K.REPO, "art", "renders", "keeb-kerb", "face-atlas.png")
CONTRACT = os.path.join(HERE, "KEEB_KERB_CONTRACT.md")
PERSONAS_JSON = os.path.join(ASSETS, "keebKerbPersonas.json")
EAR_BONES = 4                 # bones per ear, root to tip, plus a tip joint
SILHOUETTE_CELL = 0.1         # body widths: check:keeb-kerb's front-silhouette cells
COLOUR_TOLERANCE = 0.02       # a COLOR_0 channel is within this of its key


def gltf(v) -> tuple[float, float, float]:
    """Blender (x, y, z) to glTF (x, z, -y)."""
    return (v[0], v[2], -v[1])


C = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))


def gltf_quat(m: Matrix) -> tuple[float, float, float, float]:
    """A Blender rotation as a glTF quaternion (x, y, z, w)."""
    q = (C @ m @ C.inverted()).to_quaternion()
    return (round(q.x, 5), round(q.y, 5), round(q.z, 5), round(q.w, 5))


def r(v, n=4):
    return tuple(round(float(c), n) + 0.0 for c in v)


# =============================================================================
# Scale, skeleton, skin
# =============================================================================


def keep_lod(lod: str):
    for o in list(bpy.data.objects):
        if o.name.endswith("-low") != (lod == "low"):
            bpy.data.objects.remove(o, do_unlink=True)
    if lod == "low":
        for o in bpy.data.objects:
            o.name = o.name[: -len("-low")]
            if o.data is not None and hasattr(o.data, "name"):
                o.data.name = o.name


def body_width() -> float:
    mesh = bpy.data.objects["keebKerb-body"].data
    xs = [v.co.x for v in mesh.vertices]
    return max(xs) - min(xs)


def scale_all(s: float):
    for o in bpy.data.objects:
        o.location = o.location * s
        if o.type == "MESH":
            o.data.transform(Matrix.Scale(s, 4), shape_keys=True)
    bpy.context.view_layer.update()


def ear_spines(body: Build.Body, s: float):
    spine, _, _, _ = Build.ear_spine(body)
    pts = [spine.at(i / 400) * s for i in range(401)]
    return {"L": pts, "R": [Vector((-p.x, p.y, p.z)) for p in pts]}


def build_rig(s: float, spines: dict) -> bpy.types.Object:
    data = bpy.data.armatures.new("keebKerb-rig")
    rig = bpy.data.objects.new("keebKerb-rig", data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = data.edit_bones

    def bone(name, head, parent=None):
        b = eb.new(name)
        b.head = head
        b.tail = Vector(head) + Vector((0.0, 0.0, 0.05))  # every bone up +Z, roll 0: identity in glTF
        b.roll = 0.0
        if parent:
            b.parent = eb[parent]
            b.use_connect = False
        return b

    bone("body", Vector((0, 0, 0)))
    bone("middle", Vector((0, 0, Build.middle_height() * s)), "body")
    for side, pts in spines.items():
        parent = "middle"
        for k in range(EAR_BONES):
            name = f"ear-{side}-{k}"
            bone(name, pts[round(400 * k / EAR_BONES)], parent)
            parent = name
        bone(f"ear-{side}-tip", pts[-1], parent)
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def chain_weights(share: float) -> list[float]:
    """Smooth weights on the chain's bones for a point ``share`` of the way along the ear."""
    centres = [(k + 0.5) / EAR_BONES for k in range(EAR_BONES)]
    w = [0.0] * EAR_BONES
    if share <= centres[0]:
        w[0] = 1.0
    elif share >= centres[-1]:
        w[-1] = 1.0
    else:
        k = int((share - centres[0]) * EAR_BONES)
        t = (share - centres[k]) * EAR_BONES
        t = t * t * (3 - 2 * t)
        w[k], w[k + 1] = 1 - t, t
    return w


def skin(rig, spines: dict):
    trees = {}
    for side, pts in spines.items():
        tree = kdtree.KDTree(len(pts))
        for i, p in enumerate(pts):
            tree.insert(p, i)
        tree.balance()
        trees[side] = (tree, len(pts) - 1)
    skinned = []
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        kind = o.name.split("-")[1]
        if kind not in ("body", "ear"):
            continue
        # Skinned meshes sit at the origin: their pivots are the joints now.
        o.data.transform(Matrix.Translation(o.location), shape_keys=True)
        o.location = (0, 0, 0)
        o.parent = rig
        mod = o.modifiers.new("rig", "ARMATURE")
        mod.object = rig
        if kind == "body":
            group = o.vertex_groups.new(name="middle")
            group.add([v.index for v in o.data.vertices], 1.0, "REPLACE")
        else:
            side = "L" if "-L" in o.name else "R"
            groups = [o.vertex_groups.new(name=f"ear-{side}-{k}") for k in range(EAR_BONES)]
            tree, last = trees[side]
            for v in o.data.vertices:
                _, i, _ = tree.find(v.co)
                for g, w in zip(groups, chain_weights(i / last)):
                    if w > 0:
                        g.add([v.index], w, "REPLACE")
        skinned.append(o.name)
    return skinned


# =============================================================================
# Materials
# =============================================================================


def setup_materials(atlas: bpy.types.Image):
    for name in Build.MATERIALS:
        mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = 1.0
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        if name != "keebKerb-toon":
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = atlas
            tex.interpolation = "Linear"
            uv = nt.nodes.new("ShaderNodeUVMap")
            uv.uv_map = "UVMap"
            nt.links.new(uv.outputs["UV"], tex.inputs["Vector"])
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])


def save_atlas() -> bpy.types.Image:
    look, _ = K.look_colours()
    pixels = Face.paint_atlas(look)
    h, w = pixels.shape[:2]
    image = bpy.data.images.new("keebKerb-face", w, h, alpha=False)
    image.pixels.foreach_set(pixels.astype(np.float32).ravel())
    os.makedirs(os.path.dirname(ATLAS_PNG), exist_ok=True)
    image.filepath_raw = ATLAS_PNG
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)
    loaded = bpy.data.images.load(ATLAS_PNG, check_existing=False)
    loaded.name = "keebKerb-face"
    return loaded


# =============================================================================
# The silhouette gate (check:keeb-kerb's metric, on this model)
# =============================================================================


def silhouettes(poser) -> dict:
    """Each look's front silhouette: the 10 cm cells (body width 1) its vertices pass through."""
    out = {}
    for form in ("base",) + tuple(K.FORMS):
        poser.pose(form)
        cells = set()
        for o in bpy.data.objects:
            if o.type != "MESH" or not Pose.shown_in(o.name, form):
                continue
            mw = o.matrix_world
            dg = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
            for v in dg.data.vertices:
                p = mw @ v.co
                cells.add((math.floor(p.x / SILHOUETTE_CELL), math.floor(p.z / SILHOUETTE_CELL)))
        out[form] = cells
    poser.rest()
    return out


def silhouette_table(cells: dict) -> list[tuple[str, str, float]]:
    rows = []
    names = list(cells)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            inter = len(cells[a] & cells[b])
            union = len(cells[a] | cells[b])
            rows.append((a, b, 1 - inter / union))
    return rows


# =============================================================================
# Reading the file back
# =============================================================================


def read_glb(path: str):
    data = open(path, "rb").read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2 and length == len(data), "not a glTF 2 binary"
    jlen, jtype = struct.unpack_from("<II", data, 12)
    doc = json.loads(data[20:20 + jlen])
    blen, _ = struct.unpack_from("<II", data, 20 + jlen)
    binary = data[28 + jlen:28 + jlen + blen]
    return doc, binary


COMPONENT = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def accessor(doc, binary, index) -> np.ndarray:
    acc = doc["accessors"][index]
    view = doc["bufferViews"][acc["bufferView"]]
    fmt, size = COMPONENT[acc["componentType"]]
    n = WIDTH[acc["type"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = view.get("byteStride", size * n)
    dtype = np.dtype(fmt).newbyteorder("<")
    if stride == size * n:
        out = np.frombuffer(binary, dtype=dtype, count=acc["count"] * n, offset=start).reshape(-1, n).astype(np.float64)
    else:
        out = np.empty((acc["count"], n), dtype=np.float64)
        for i in range(acc["count"]):
            out[i] = np.frombuffer(binary, dtype=dtype, count=n, offset=start + i * stride)
    if acc.get("normalized"):
        out /= float(np.iinfo(dtype).max)
    return out


def verify(path: str, lod: str, skinned: list[str]) -> dict:
    doc, binary = read_glb(path)
    nodes = doc["nodes"]
    by_name = {n.get("name"): n for n in nodes}
    report = {"file": os.path.relpath(path, K.REPO), "bytes": os.path.getsize(path)}

    joints_expected = ["body", "middle"] + [f"ear-{s}-{k}" for s in "LR" for k in list(range(EAR_BONES)) + ["tip"]]
    assert len(doc.get("skins", [])) == 1, f"{lod}: want one skin, got {len(doc.get('skins', []))}"
    skin_joints = [nodes[j]["name"] for j in doc["skins"][0]["joints"]]
    assert sorted(skin_joints) == sorted(joints_expected), f"{lod}: skin joints {skin_joints}"
    for name in joints_expected:
        n = by_name[name]
        rot = n.get("rotation", [0, 0, 0, 1])
        assert max(abs(a - b) for a, b in zip(rot, (0, 0, 0, 1))) < 1e-5, f"{lod}: joint {name} rest rotation {rot}"
        assert "scale" not in n or max(abs(c - 1) for c in n["scale"]) < 1e-5, f"{lod}: joint {name} has a scale"
    report["joints"] = skin_joints

    # World positions of the joints (they only translate).
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i

    def world(i):
        t = np.array(nodes[i].get("translation", [0, 0, 0]), dtype=float)
        while i in parent:
            i = parent[i]
            t = t + np.array(nodes[i].get("translation", [0, 0, 0]))
            assert "rotation" not in nodes[i] or nodes[i]["rotation"] == [0, 0, 0, 1], f"{nodes[i]['name']} is rotated"
        return t

    index = {n.get("name"): i for i, n in enumerate(nodes)}
    report["joint_world"] = {name: r(world(index[name])) for name in joints_expected}

    tris = 0
    colour_info = None
    keys = [np.array(k[0]) for k in K.SLOTS.values()]
    worst_colour = 0.0
    morph_meshes = []
    for n in nodes:
        if "mesh" not in n:
            continue
        mesh = doc["meshes"][n["mesh"]]
        name = n["name"]
        targets = mesh.get("extras", {}).get("targetNames")
        for prim in mesh["primitives"]:
            attrs = prim["attributes"]
            for need in ("POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"):
                assert need in attrs, f"{lod}: {name} lacks {need}"
            tris += doc["accessors"][prim["indices"]]["count"] // 3
            acc = doc["accessors"][attrs["COLOR_0"]]
            info = (acc["type"], acc["componentType"], acc.get("normalized", False))
            colour_info = colour_info or info
            assert info == colour_info, f"{lod}: COLOR_0 encodings differ ({info} vs {colour_info})"
            col = accessor(doc, binary, attrs["COLOR_0"])[:, :3]
            d = np.min(np.stack([np.max(np.abs(col - k), axis=1) for k in keys]), axis=0)
            worst_colour = max(worst_colour, float(d.max()))
            if name in skinned:
                assert "JOINTS_0" in attrs and "WEIGHTS_0" in attrs, f"{lod}: {name} is not skinned"
                assert len(prim.get("targets", [])) == 2, f"{lod}: {name} has {len(prim.get('targets', []))} morph targets"
        if name in skinned:
            assert targets == ["cheekPuff", "inhale"], f"{lod}: {name} morph names {targets}"
            assert "skin" in n, f"{lod}: {name} node has no skin"
            morph_meshes.append(name)
    assert worst_colour <= COLOUR_TOLERANCE, f"{lod}: a COLOR_0 value is {worst_colour:.4f} from every slot key"
    report["triangles"] = tris
    report["color0"] = {"type": colour_info[0], "componentType": colour_info[1], "normalized": colour_info[2], "worst": round(worst_colour, 5)}
    report["skinned"] = morph_meshes

    body = doc["meshes"][by_name["keebKerb-body"]["mesh"]]
    mats = [doc["materials"][p["material"]]["name"] for p in body["primitives"]]
    assert sorted(mats) == sorted(Build.MATERIALS), f"{lod}: body primitives {mats}"
    pos = np.concatenate([accessor(doc, binary, p["attributes"]["POSITION"]) for p in body["primitives"]])
    report["body_width"] = round(float(pos[:, 0].max() - pos[:, 0].min()), 5)
    report["body_height"] = r((float(pos[:, 1].min()), float(pos[:, 1].max())))
    assert abs(report["body_width"] - 1.0) < 1e-3, f"{lod}: body width {report['body_width']}"
    sole = min(
        float(accessor(doc, binary, p["attributes"]["POSITION"])[:, 1].min()) + by_name[b].get("translation", [0, 0, 0])[1]
        for b in ("keebKerb-boot-L", "keebKerb-boot-R")
        for p in doc["meshes"][by_name[b]["mesh"]]["primitives"]
    )
    assert abs(sole) < 1e-3, f"{lod}: soles at y = {sole}"
    report["soles_y"] = round(sole, 5)
    report["nodes"] = sorted(n.get("name") for n in nodes)

    assert len(doc.get("images", [])) == 1, f"{lod}: want one image, got {len(doc.get('images', []))}"
    image = doc["images"][0]
    png = binary[doc["bufferViews"][image["bufferView"]].get("byteOffset", 0):][:24]
    assert png[:8] == b"\x89PNG\r\n\x1a\n", f"{lod}: the atlas is not a PNG"
    size = struct.unpack(">II", png[16:24])
    assert size == (K.ATLAS_COLS * K.ATLAS_CELL, K.ATLAS_ROWS * K.ATLAS_CELL), f"{lod}: atlas is {size}"
    sampler = doc["samplers"][doc["textures"][0]["sampler"]]
    report["atlas"] = {"name": image.get("name"), "mimeType": image["mimeType"], "size": size,
                       "magFilter": sampler.get("magFilter"), "minFilter": sampler.get("minFilter")}
    return report


# =============================================================================
# Facts for the contract
# =============================================================================


def facts(s: float, body: Build.Body, spines: dict, sil: list) -> dict:
    """Every number the contract states, measured on the scaled scene before export."""
    f = {"scale": s}
    objs = bpy.data.objects
    spine, _, _, _ = Build.ear_spine(body)
    f["ear_length"] = spine.length * s
    f["ear_tip_from_pivot"] = gltf(spines["L"][-1] - spines["L"][0])
    f["middle_y"] = Build.middle_height() * s
    f["pivots"] = {}
    for name in sorted(o.name for o in objs if o.name.startswith("keebKerb-") and (o.type == "EMPTY" or o.name.split("-")[1] in ("arm", "boot", "sprout", "item", "coil", "flower"))):
        if name != "keebKerb-middle":  # the `middle` joint replaces it in the file
            f["pivots"][name] = gltf(objs[name].matrix_world.translation)
    f["coil_rest"] = K.BOING_SPRING_HEIGHT * s
    personas = {}
    for form, p in K.PERSONAS.items():
        q = {
            "middle": gltf_quat(Pose.body_rotation(p["nod"], p["tilt"])),
            "ear-L-0": gltf_quat(Build.ear_rotation(*p["ears"][0], True)),
            "ear-R-0": gltf_quat(Build.ear_rotation(*p["ears"][1], False)),
            "keebKerb-arm-L": gltf_quat(Pose.arm_rotation(*p["arms"][0], True)),
            "keebKerb-arm-R": gltf_quat(Pose.arm_rotation(*p["arms"][1], False)),
            "item in hand-R": gltf_quat(Pose.arm_rotation(*p["arms"][1], False).inverted() @ Pose.item_rotation(*p["item"])),
        }
        st = p["stretch"]
        personas[form] = {
            "values": p,
            "quaternions": q,
            "body_scale": (round(1 / math.sqrt(st), 4), st, round(1 / math.sqrt(st), 4)),
            "lift": round(p["lift"] * s, 4),
            "coils": form == "boing",
        }
    f["personas"] = personas
    f["silhouette"] = sil
    return f


def palette_keys() -> set[str]:
    """The keys of ``PALETTE`` in src/core/palette.ts, the colours' one owner."""
    text = open(os.path.join(K.REPO, "src", "core", "palette.ts"), encoding="utf-8").read()
    start = text.index("export const PALETTE = {")
    body = text[start:text.index("} as const;", start)]
    keys = set(re.findall(r"^  (\w+):", body, flags=re.MULTILINE))
    assert keys, "no keys found in PALETTE"
    return keys


def write_personas(fx: dict):
    """The runtime tables, one owner for the game: frame indices, faces, personas."""
    def frames(names):
        return {name: i for i, name in enumerate(names)}

    def side(pair):
        return {"L": list(pair[0]), "R": list(pair[1])}

    out = {
        "$comment": "Written by art/blend/keeb_kerb_export.py from keeb_kerb_constants.py; do not edit. "
                    "Conventions: art/blend/KEEB_KERB_CONTRACT.md. Lengths are body widths, angles radians, "
                    "quaternions glTF (x, y, z, w) local to the named node. `slots`: each COLOR_0 slot's key, "
                    "decode a vertex colour by the nearest key. `accents`: colour names, which resolve against "
                    "PALETTE in src/core/palette.ts (the colours' only owner). `earClearance`: what the build proves "
                    "over the whole hinge range and every persona, in body widths: every ear vertex further than "
                    "`root` from its hinge pivot (ear-*-0) stays at least `clear` outside the head.",
        "atlas": {
            "width": K.ATLAS_COLS * K.ATLAS_CELL, "height": K.ATLAS_ROWS * K.ATLAS_CELL,
            "cols": K.ATLAS_COLS, "rows": K.ATLAS_ROWS, "eyeRow": 0, "mouthRow": 2,
            "whiteMouthFrame": K.WHITE_FRAME,
        },
        "eyeFrames": frames(K.EYE_FRAMES),
        "mouthFrames": frames(K.MOUTH_FRAMES),
        "expressions": {name: dict(f) for name, f in K.EXPRESSIONS.items()},
        "slots": {name: list(key) for name, (key, _) in K.SLOTS.items()},
        "accents": {form: dict(K.FORM_ACCENTS[form]) for form in K.FORMS},
        "earClearance": {"root": round(K.EAR_CLEARANCE_FROM * fx["scale"], 5), "clear": round(K.EAR_CLEARANCE * fx["scale"], 5)},
        "coilRestHeight": round(fx["coil_rest"], 5),
        "personas": {},
    }
    for form, p in fx["personas"].items():
        v = p["values"]
        out["personas"][form] = {
            "expression": v["expression"],
            "eyes": v["eyes"], "mouth": v["mouth"], "cheekPuff": v["cheekPuff"], "inhale": v["inhale"], "blink": v["blink"],
            "nod": v["nod"], "tilt": v["tilt"], "stretch": v["stretch"],
            "lift": p["lift"], "coils": p["coils"],
            "ears": side(v["ears"]), "arms": side(v["arms"]), "item": list(v["item"]),
            "bodyScale": list(p["body_scale"]),
            "quaternions": {
                ("itemInHandR" if k == "item in hand-R" else k): [round(c, 6) + 0.0 for c in q]
                for k, q in p["quaternions"].items()
            },
        }
    with open(PERSONAS_JSON, "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=2)
        fh.write("\n")
    back = json.load(open(PERSONAS_JSON, encoding="utf-8"))
    assert list(back["personas"]) == ["base", *K.FORMS], f"personas {list(back['personas'])}"
    for name, f in [*back["expressions"].items(), *back["personas"].items()]:
        assert f["eyes"] in back["eyeFrames"] and f["blink"] in back["eyeFrames"], f"{name}: eye frame"
        assert f["mouth"] in back["mouthFrames"], f"{name}: mouth frame"
    ear = back.get("earClearance", {})
    for key in ("root", "clear"):
        assert isinstance(ear.get(key), (int, float)) and ear[key] > 0, f"earClearance.{key} is {ear.get(key)!r}"
    palette = palette_keys()
    accent_slots = {name for name, (_, look) in K.SLOTS.items() if look is None and name != "face"}
    for form, accents in back["accents"].items():
        assert set(accents) == accent_slots, f"{form}: accents {sorted(accents)}, want {sorted(accent_slots)}"
        missing = [c for c in accents.values() if c not in palette]
        assert not missing, f"{form}: {missing} are not PALETTE keys"
    keys = list(back["slots"].items())
    for i, (a, ka) in enumerate(keys):
        assert all(c in (0.0, 0.5, 1.0) for c in ka), f"slot {a}: key {ka}"
        for b, kb in keys[i + 1:]:
            assert max(abs(x - y) for x, y in zip(ka, kb)) >= 0.5, f"slots {a} and {b} are too close"
    for form, p in back["personas"].items():
        assert all(abs(sum(c * c for c in q) - 1) < 1e-4 for q in p["quaternions"].values()), f"{form}: a quaternion is not unit"
    print(f"wrote {os.path.relpath(PERSONAS_JSON, K.REPO)}: {len(back['expressions'])} expressions, {len(back['personas'])} personas, "
          f"{len(back['slots'])} slots, accents for {len(back['accents'])} looks (all PALETTE keys), "
          f"earClearance root {back['earClearance']['root']} clear {back['earClearance']['clear']}")


def write_contract(fx: dict, reports: dict):
    lines = ["<!-- facts:start (written by keeb_kerb_export.py; do not edit by hand) -->", ""]
    s = fx["scale"]
    lines += [
        f"Measured on the export of {reports['hero']['file']} and {reports['low']['file']}.",
        "",
        "| fact | value |",
        "|---|---|",
        f"| design metres → body widths | ×{s:.5f} |",
        f"| body width (POSITION x extent) | {reports['hero']['body_width']} |",
        f"| body y range (soles on 0) | {reports['hero']['body_height'][0]} … {reports['hero']['body_height'][1]} |",
        f"| soles | y = {reports['hero']['soles_y']} |",
        f"| `middle` (nod pivot) height | {fx['middle_y']:.4f} |",
        f"| ear chain length (spine arc, root → tip) | {fx['ear_length']:.4f} |",
        f"| ear tip from its pivot (L, glTF) | {r(fx['ear_tip_from_pivot'])} |",
        f"| Boing coil rest height | {fx['coil_rest']:.4f} |",
        f"| COLOR_0 | {reports['hero']['color0']['type']}, componentType {reports['hero']['color0']['componentType']}, normalized {reports['hero']['color0']['normalized']}; worst distance from a key {reports['hero']['color0']['worst']} |",
        f"| triangles | hero file {reports['hero']['triangles']} (base look ≈ {reports['hero_base_tris']}), low file {reports['low']['triangles']} |",
        f"| file sizes | hero {reports['hero']['bytes'] // 1024} KiB, low {reports['low']['bytes'] // 1024} KiB |",
        f"| face atlas | image `{reports['hero']['atlas']['name']}`, {reports['hero']['atlas']['mimeType']}, {reports['hero']['atlas']['size'][0]}×{reports['hero']['atlas']['size'][1]}; sampler magFilter {reports['hero']['atlas']['magFilter']}, minFilter {reports['hero']['atlas']['minFilter']}; no mipmaps stored |",
        f"| runtime tables | `{os.path.relpath(PERSONAS_JSON, K.REPO)}` |",
        "",
        "**Joints** (world position at rest, glTF; every rest rotation is the identity):",
        "",
        "| joint | position |",
        "|---|---|",
    ]
    for name, pos in reports["hero"]["joint_world"].items():
        lines.append(f"| `{name}` | {pos} |")
    lines += ["", "**Rigid nodes and sockets** (world position at rest, glTF; rotations identity):", "", "| node | position |", "|---|---|"]
    for name, pos in fx["pivots"].items():
        lines.append(f"| `{name}` | {r(pos)} |")
    lines += ["", "**Personas** — the rest attitude of each look. Quaternions are glTF (x, y, z, w), local to the named node:", ""]
    for form, p in fx["personas"].items():
        v = p["values"]
        coils = " and on her coils (coil rest height × the coils' Y scale)" if p["coils"] else ""
        lines += [
            f"- **{form}**: expression `{v['expression']}` (eyes `{v['eyes']}`, mouth `{v['mouth']}`, cheekPuff {v['cheekPuff']}, inhale {v['inhale']}, blink `{v['blink']}`); "
            f"nod {v['nod']}, tilt {v['tilt']}, stretch {v['stretch']} (`body` scale {p['body_scale']}), lift {p['lift']} (body widths, boots too){coils}; "
            f"ears (raise, back) L {v['ears'][0]} R {v['ears'][1]}; arms (raise, forward) L {v['arms'][0]} R {v['arms'][1]}; item (pitch, roll) {v['item']}.",
        ]
        lines.append("  " + "; ".join(f"`{k}` {q}" for k, q in p["quaternions"].items()))
    lines += ["", "**COLOR_0 slots** (`SLOTS`; JSON `slots`). Accents per look are JSON `accents`, PALETTE names:", "",
              "| slot | key (r, g, b) | base look paints it with | " + " | ".join(K.FORMS) + " |",
              "|---|---|---|" + "---|" * len(K.FORMS)]
    for name, (key, look) in K.SLOTS.items():
        base = f"`{look}`" if look else ("white (atlas unmultiplied)" if name == "face" else "—")
        per = " | ".join(f"`{K.FORM_ACCENTS[f][name]}`" if name in K.FORM_ACCENTS[f] else "" for f in K.FORMS)
        lines.append(f"| `{name}` | {', '.join(f'{c:g}' for c in key)} | {base} | {per} |")
    lines += ["", "**Expressions** (`EXPRESSIONS`; `figure.ts`'s names, plus `inhaling`):", "",
              "| expression | eyes | mouth | cheekPuff | inhale | blink |", "|---|---|---|---|---|---|"]
    for name, f in K.EXPRESSIONS.items():
        lines.append(f"| `{name}` | `{f['eyes']}` | `{f['mouth']}` | {f['cheekPuff']} | {f['inhale']} | `{f['blink']}` |")
    lines += [""]
    lines += ["**Front silhouettes** (check:keeb-kerb's metric: 1 − IoU of 10 cm cells, body width 1, each look in its persona):", "", "| pair | change |", "|---|---|"]
    for a, b, d in fx["silhouette"]:
        flag = "" if d >= 0.25 else " **under 0.25**"
        lines.append(f"| {a} / {b} | {d:.3f}{flag} |")
    lines += ["", "<!-- facts:end -->"]
    block = "\n".join(lines)
    text = open(CONTRACT, encoding="utf-8").read() if os.path.exists(CONTRACT) else ""
    a, b = text.find("<!-- facts:start"), text.find("<!-- facts:end -->")
    if a >= 0 and b >= 0:
        text = text[:a] + block + text[b + len("<!-- facts:end -->"):]
    else:
        text = text.rstrip() + "\n\n## Measured facts\n\n" + block + "\n"
    open(CONTRACT, "w", encoding="utf-8").write(text)


# =============================================================================


def export_lod(lod: str, atlas_path: str | None):
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    keep_lod(lod)
    body = Build.Body()
    width = body_width()
    s = 1.0 / width
    scale_all(s)
    spines = ear_spines(body, s)
    extra = {}
    if lod == "hero":
        poser = Pose.Poser(unit=s)
        extra["silhouette"] = silhouette_table(silhouettes(poser))
        for o in list(bpy.data.objects):
            if o.parent is not None and o.parent.name in ("pose-feet", "pose-middle"):
                world = o.matrix_world.copy()
                o.parent = None
                o.matrix_world = world
            elif o.parent is not None and o.name.startswith("keebKerb-coil-"):
                world = o.matrix_world.copy()
                o.parent = None
                o.matrix_world = world
        for name in ("pose-middle", "pose-feet"):
            bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)
        bpy.context.view_layer.update()
        base_tris = 0
        for o in bpy.data.objects:
            if o.type == "MESH" and Pose.shown_in(o.name, "base"):
                o.data.calc_loop_triangles()
                base_tris += len(o.data.loop_triangles)
        extra["base_tris"] = base_tris
        extra["facts"] = facts(s, body, spines, extra["silhouette"])
    bpy.data.objects.remove(bpy.data.objects["keebKerb-middle"], do_unlink=True)  # the joint replaces it
    for o in bpy.data.objects:
        off = max(abs(a - b) for row_a, row_b in zip(o.matrix_world.to_3x3(), Matrix.Identity(3)) for a, b in zip(row_a, row_b))
        assert off < 1e-5, f"{o.name} is rotated or scaled at rest ({off})"
        o.rotation_euler = (0.0, 0.0, 0.0)
        o.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()
    rig = build_rig(s, spines)
    skinned = skin(rig, spines)
    atlas = bpy.data.images.load(atlas_path, check_existing=False) if atlas_path else save_atlas()
    atlas.name = "keebKerb-face"
    setup_materials(atlas)
    for o in bpy.data.objects:
        o.select_set(True)
    os.makedirs(ASSETS, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT[lod],
        export_format="GLB",
        use_selection=False,
        export_yup=True,
        export_apply=False,
        export_animations=False,
        export_skins=True,
        export_def_bones=False,
        export_leaf_bone=False,
        export_morph=True,
        export_morph_normal=True,
        export_vertex_color="NAME",
        export_vertex_color_name="slot",
        export_all_vertex_colors=False,
        export_active_vertex_color_when_no_material=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_texcoords=True,
        export_normals=True,
        export_extras=False,
    )
    report = verify(OUT[lod], lod, skinned)
    print(f"\n{lod}: {report['file']}  {report['bytes'] // 1024} KiB  {report['triangles']} triangles")
    print(f"  COLOR_0 {report['color0']}")
    print(f"  body width {report['body_width']}, soles at y = {report['soles_y']}")
    print(f"  skinned + morphs: {', '.join(report['skinned'])}")
    return report, extra


def main():
    hero, extra = export_lod("hero", None)
    low, _ = export_lod("low", ATLAS_PNG)
    worst = min(extra["silhouette"], key=lambda row: row[2])
    for a, b, d in extra["silhouette"]:
        print(f"  silhouette {a:>6} / {b:<6} {d:.3f}")
    print(f"least silhouette change: {worst[0]} / {worst[1]} {worst[2]:.3f} (gate 0.25)")
    write_personas(extra["facts"])
    write_contract(extra["facts"], {"hero": hero, "low": low, "hero_base_tris": extra["base_tris"]})
    print(f"wrote the facts into {os.path.relpath(CONTRACT, K.REPO)}")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
