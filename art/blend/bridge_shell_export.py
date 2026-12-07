"""Export the canonical railway bridge to glTF.

    blender --background --factory-startup --python-exit-code 1 \\
      --python art/blend/bridge_shell_export.py

Reads ``art/blend/bridge_shell/bridge.blend`` (built by
``bridge_shell_build.py``) and writes ``src/art/assets/bridgeShell.glb``, the
file the game packs (``pnpm run pack:bridge-shell``) and bends onto every
crossing: one mesh, ``bridge``, its stone material with the grain albedo and
normal map (the game reads both images out of this file), per-stone tone in
``COLOR_0``, and the ``skeletonSha256`` and ``geometrySha256`` in its node's
extras (``check:bridge-shell`` reads the first). And its far level,
``bridge-far``, with its own baked colour and normal atlas, packed the same way
(``src/world/train/bridgeLod.ts`` chooses between them).

**No tangents.** Blender's MikkTSpace tangents are not bit-reproducible — two
exports of one identical mesh differed in one float of 130,776, by 1e-4 — and
the build is meant to be byte-identical from one run to the next, so a rebuilt
park never churns a committed asset. three.js needs none: a material with a
``normalMap`` and no ``tangent`` attribute derives the tangent frame from
screen-space derivatives, which is ample for a gentle tiling map.

**Packed tight, because it ships in the boot.** The model is in every park and
is built with it, so it is part of what loads before she can play — the set
``check:boot-chunk`` holds to 5 MiB, of which main left about 1.1 MB. As
Blender writes it the file is 1.29 MB (1.68 MB as the base64 the game imports),
so :func:`pack` rewrites it (``KHR_mesh_quantization``):

- ``POSITION`` as 16-bit integers, dequantized by the node's own translation
  and scale — the standard way, so any glTF reader gets the model back. The
  step is 0.56 mm along the bridge and finer across and up.
- ``TEXCOORD_0`` as 16-bit integers of ``1 / TEXCOORD_STEPS`` of a repeat,
  scaled back by ``KHR_texture_transform`` on both maps (and the same number
  in the node's extras, ``texcoordSteps``, which is what the game reads).
- ``COLOR_0`` as bytes. Its alpha was always 1 and nothing draws it; it now
  says **which smoothing fan** each copy of a point belongs to (0, 1, 2… in
  the order the copies come). That is all the game ever read the model's
  normals for — it works the bent bridge's normals out afresh from its faces
  (``bendGeometry``) and only had to know which copies of a point share one —
  so ``NORMAL`` is not shipped.
- The maps as lossy WebP (``IMAGE_QUALITY``) rather than PNG.

The file the game loads is the file the manifold check and the renders
are run on, so what is proved closed is what is drawn.
"""

import json
import os
import struct
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bridge_shell_constants as C  # noqa: E402

from blendkit import REPO  # noqa: E402

src = os.path.join(C.OUT_DIR, "bridge.blend")
out = os.path.join(REPO, "src", "art", "assets", "bridgeShell.glb")

bpy.ops.wm.open_mainfile(filepath=src)
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=False,
    export_yup=True,
    export_apply=False,
    export_normals=True,
    export_tangents=False,
    export_vertex_color="ACTIVE",
    export_materials="EXPORT",
    export_image_format="WEBP",
    export_image_quality=C.IMAGE_QUALITY,
    export_extras=True,
    export_cameras=False,
    export_lights=False,
)
print("EXPORTED", out, os.path.getsize(out), "bytes")

GLB_MAGIC = 0x46546C67
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942
FLOAT = 5126
BYTE = 5120
UNSIGNED_BYTE = 5121
SHORT = 5122
UNSIGNED_SHORT = 5123
UNSIGNED_INT = 5125
ARRAY_BUFFER = 34962
ELEMENT_ARRAY_BUFFER = 34963
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
FORMAT = {BYTE: "b", UNSIGNED_BYTE: "B", SHORT: "h", UNSIGNED_SHORT: "H", UNSIGNED_INT: "I", FLOAT: "f"}


def read_glb(path):
    with open(path, "rb") as handle:
        data = handle.read()
    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == GLB_MAGIC and version == 2, "not a glTF 2 binary"
    json_len, json_type = struct.unpack_from("<II", data, 12)
    assert json_type == CHUNK_JSON
    gltf = json.loads(data[20 : 20 + json_len])
    bin_at = 20 + json_len
    bin_len, bin_type = struct.unpack_from("<II", data, bin_at)
    assert bin_type == CHUNK_BIN
    return gltf, data[bin_at + 8 : bin_at + 8 + bin_len]


def read_accessor(gltf, blob, index):
    """One accessor's elements, as a list of tuples (stride honoured)."""
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    width = WIDTH[acc["type"]]
    fmt = FORMAT[acc["componentType"]]
    size = struct.calcsize("<" + fmt)
    stride = view.get("byteStride", width * size)
    base = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return [struct.unpack_from(f"<{width}{fmt}", blob, base + i * stride) for i in range(acc["count"])]


#: Each mesh's texture coordinates, in 16-bit steps of what: the model up
#: close tiles its maps, so a step is a share of one repeat; the far level's
#: span one atlas, so its steps can be finer.
TEXCOORD_STEPS = {"bridge": C.TEXCOORD_STEPS, "bridge-far": C.FAR_TEXCOORD_STEPS}


def pack(path):
    """Rewrite the exported file tight — see the module's docstring. In place,
    and by rounding, so the same mesh always comes out the same bytes. Every
    mesh in the file the same way: the model up close and the far level."""
    gltf, blob = read_glb(path)
    views, accessors, chunks = [], [], []
    sizes = {}

    def add_view(data, stride=None, target=None):
        view = {"buffer": 0, "byteLength": len(data)}
        if stride is not None:
            view["byteStride"] = stride
        if target is not None:
            view["target"] = target
        views.append(view)
        chunks.append(data)
        return len(views) - 1

    def add_accessor(view, component, kind, count, normalized=False, extra=None):
        acc = {"bufferView": view, "componentType": component, "count": count, "type": kind}
        if normalized:
            acc["normalized"] = True
        acc.update(extra or {})
        accessors.append(acc)
        return len(accessors) - 1

    material_steps = {}
    nodes = sorted((n for n in gltf["nodes"] if "mesh" in n), key=lambda n: n["name"])
    assert sorted(n["name"] for n in nodes) == sorted(TEXCOORD_STEPS), f"the file's meshes: {[n['name'] for n in nodes]}"
    for node in nodes:
        mesh = gltf["meshes"][node["mesh"]]
        (prim,) = mesh["primitives"]
        attrs = prim["attributes"]
        assert "rotation" not in node and "translation" not in node and "scale" not in node, "the model is authored in place"

        positions = read_accessor(gltf, blob, attrs["POSITION"])
        normals = read_accessor(gltf, blob, attrs["NORMAL"])
        texcoords = read_accessor(gltf, blob, attrs["TEXCOORD_0"])
        colour_acc = gltf["accessors"][attrs["COLOR_0"]]
        colours = read_accessor(gltf, blob, attrs["COLOR_0"])
        assert colour_acc["componentType"] == UNSIGNED_SHORT and colour_acc.get("normalized")
        indices = [i for (i,) in read_accessor(gltf, blob, prim["indices"])]
        count = len(positions)

        # --- POSITION: 16-bit, dequantized by the node's translation and scale.
        lo = [min(p[k] for p in positions) for k in range(3)]
        hi = [max(p[k] for p in positions) for k in range(3)]
        centre = [(lo[k] + hi[k]) / 2 for k in range(3)]
        step = [max(hi[k] - lo[k], 1e-6) / 65534 for k in range(3)]
        quantized = [tuple(round((p[k] - centre[k]) / step[k]) for k in range(3)) for p in positions]
        for q in quantized:
            assert all(-32767 <= v <= 32767 for v in q)
        node["translation"] = centre
        node["scale"] = step

        # --- TEXCOORD_0: 16-bit steps (``TEXCOORD_STEPS``).
        steps = TEXCOORD_STEPS[node["name"]]
        uvs = [tuple(round(t[k] * steps) for k in range(2)) for t in texcoords]
        for q in uvs:
            assert all(-32767 <= v <= 32767 for v in q), "a texcoord is beyond what 16 bits of steps can hold"
        node.setdefault("extras", {})["texcoordSteps"] = steps
        material_steps[prim["material"]] = steps

        # --- COLOR_0: bytes, its alpha the copy's smoothing fan at its point.
        # The copies of one point that shared a normal share a fan; the normal
        # is compared as the byte it was always shipped as, which is what the
        # game grouped by before.
        fans_at = {}
        fan = []
        for i in range(count):
            n = tuple(max(-127, min(127, round(v * 127))) for v in normals[i])
            seen = fans_at.setdefault(quantized[i], [])
            if n not in seen:
                seen.append(n)
            fan.append(seen.index(n))
        assert max(fan) < 256
        rgba = [tuple(round(c[k] * 255 / 65535) for k in range(3)) + (fan[i],) for i, c in enumerate(colours)]

        first = len(chunks)
        position_bytes = b"".join(struct.pack("<hhhh", *q, 0) for q in quantized)
        position_acc = add_accessor(
            add_view(position_bytes, 8, ARRAY_BUFFER),
            SHORT,
            "VEC3",
            count,
            extra={"min": [min(q[k] for q in quantized) for k in range(3)], "max": [max(q[k] for q in quantized) for k in range(3)]},
        )
        uv_acc = add_accessor(add_view(b"".join(struct.pack("<hh", *q) for q in uvs), 4, ARRAY_BUFFER), SHORT, "VEC2", count)
        colour_out = add_accessor(add_view(b"".join(struct.pack("<BBBB", *c) for c in rgba), 4, ARRAY_BUFFER), UNSIGNED_BYTE, "VEC4", count, True)
        index_type = UNSIGNED_SHORT if max(indices) < 65536 else UNSIGNED_INT
        index_bytes = struct.pack(f"<{len(indices)}{FORMAT[index_type]}", *indices)
        index_acc = len(accessors)
        accessors.append({"bufferView": add_view(index_bytes, None, ELEMENT_ARRAY_BUFFER), "componentType": index_type, "count": len(indices), "type": "SCALAR"})
        prim["attributes"] = {"POSITION": position_acc, "TEXCOORD_0": uv_acc, "COLOR_0": colour_out}
        prim["indices"] = index_acc
        sizes[node["name"]] = {
            "triangles": len(indices) // 3,
            "vertices": count,
            "bytes": sum(len(c) for c in chunks[first:]),
            "fans per point at most": max(len(v) for v in fans_at.values()),
        }

    image_first = len(chunks)
    for image in gltf["images"]:
        old = gltf["bufferViews"][image["bufferView"]]
        at = old.get("byteOffset", 0)
        image["bufferView"] = add_view(blob[at : at + old["byteLength"]])
        sizes[image["name"]] = old["byteLength"]

    for index, material in enumerate(gltf["materials"]):
        steps = material_steps[index]
        infos = [material.get("normalTexture"), material.get("pbrMetallicRoughness", {}).get("baseColorTexture")]
        for info in infos:
            if info is not None:
                info.setdefault("extensions", {})["KHR_texture_transform"] = {"scale": [1 / steps, 1 / steps]}

    new_blob = bytearray()
    for view, chunk in zip(views, chunks):
        while len(new_blob) % 4:
            new_blob += b"\0"
        view["byteOffset"] = len(new_blob)
        new_blob += chunk
    while len(new_blob) % 4:
        new_blob += b"\0"
    gltf["bufferViews"] = views
    gltf["accessors"] = accessors
    gltf["buffers"] = [{"byteLength": len(new_blob)}]
    for key in ("extensionsUsed", "extensionsRequired"):
        names = gltf.setdefault(key, [])
        for name in ("KHR_mesh_quantization", "KHR_texture_transform"):
            if name not in names:
                names.append(name)
        names.sort()

    text = json.dumps(gltf, separators=(",", ":"), sort_keys=True).encode("utf-8")
    while len(text) % 4:
        text += b" "
    total = 12 + 8 + len(text) + 8 + len(new_blob)
    with open(path, "wb") as handle:
        handle.write(struct.pack("<III", GLB_MAGIC, 2, total))
        handle.write(struct.pack("<II", len(text), CHUNK_JSON))
        handle.write(text)
        handle.write(struct.pack("<II", len(new_blob), CHUNK_BIN))
        handle.write(bytes(new_blob))
    assert image_first <= len(chunks)
    print("PACKED", json.dumps(sizes))


pack(out)
print("PACKED", out, os.path.getsize(out), "bytes")
