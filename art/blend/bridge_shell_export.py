"""Export the canonical railway bridge to glTF.

    blender --background --factory-startup --python-exit-code 1 \\
      --python art/blend/bridge_shell_export.py

Reads ``art/blend/bridge_shell/bridge.blend`` (built by
``bridge_shell_build.py``) and writes ``src/art/assets/bridgeShell.glb``, the
file the game packs (``pnpm run pack:bridge-shell``) and bends onto every
crossing: one mesh, ``bridge``, its stone material with the grain albedo and
normal map (the game reads both images out of this file), per-stone tone as
``COLOR_0``, smooth normals split only at the creases, and the
``skeletonSha256`` and ``geometrySha256`` in its node's extras
(``check:bridge-shell`` reads the first).

**No tangents.** Blender's MikkTSpace tangents are not bit-reproducible — two
exports of one identical mesh differed in one float of 130,776, by 1e-4 — and
the build is meant to be byte-identical from one run to the next, so a rebuilt
park never churns a committed asset. three.js needs none: a material with a
``normalMap`` and no ``tangent`` attribute derives the tangent frame from
screen-space derivatives, which is ample for a gentle tiling map, and the file
is a quarter smaller without them.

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
    export_image_format="AUTO",
    export_extras=True,
    export_cameras=False,
    export_lights=False,
)
print("EXPORTED", out, os.path.getsize(out), "bytes")


def quantize(path):
    """Rewrite the file's normals as normalized bytes and its colours as
    normalized bytes (``KHR_mesh_quantization``), in place and by rounding, so
    the same mesh always comes out the same bytes.

    The game reads both through ``src/art/style/glb.ts``, which takes any
    normalized integer accessor. Neither loses anything that is seen: the
    game works the bent bridge's normals out afresh from its faces and reads
    the model's only to tell which copies of a point share one, and a stone's
    tone is one flat colour. It takes the bridge, the largest asset in the
    park, from 1.56 MB to 1.19 MB."""
    with open(path, "rb") as handle:
        data = handle.read()
    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2, "not a glTF 2 binary"
    json_len, json_type = struct.unpack_from("<II", data, 12)
    assert json_type == 0x4E4F534A
    gltf = json.loads(data[20 : 20 + json_len])
    bin_at = 20 + json_len
    bin_len, bin_type = struct.unpack_from("<II", data, bin_at)
    assert bin_type == 0x004E4942
    blob = data[bin_at + 8 : bin_at + 8 + bin_len]

    views = gltf["bufferViews"]
    accessors = gltf["accessors"]
    replaced = {}  # bufferView index -> (bytes, stride or None)
    for mesh in gltf["meshes"]:
        for prim in mesh["primitives"]:
            attrs = prim["attributes"]
            if "NORMAL" in attrs:
                acc = accessors[attrs["NORMAL"]]
                assert acc["componentType"] == 5126 and acc["type"] == "VEC3" and acc.get("byteOffset", 0) == 0
                view = views[acc["bufferView"]]
                assert view.get("byteStride", 12) == 12
                src = blob[view.get("byteOffset", 0) : view.get("byteOffset", 0) + view["byteLength"]]
                floats = struct.unpack(f"<{acc['count'] * 3}f", src)
                packed = bytearray()
                for i in range(acc["count"]):
                    for k in range(3):
                        packed += struct.pack("<b", max(-127, min(127, round(floats[i * 3 + k] * 127))))
                    packed += b"\0"
                replaced[acc["bufferView"]] = (bytes(packed), 4)
                acc["componentType"] = 5120
                acc["normalized"] = True
                acc.pop("min", None)
                acc.pop("max", None)
            if "COLOR_0" in attrs:
                acc = accessors[attrs["COLOR_0"]]
                assert acc["componentType"] == 5123 and acc.get("normalized") and acc.get("byteOffset", 0) == 0
                width = {"VEC3": 3, "VEC4": 4}[acc["type"]]
                view = views[acc["bufferView"]]
                src = blob[view.get("byteOffset", 0) : view.get("byteOffset", 0) + view["byteLength"]]
                shorts = struct.unpack(f"<{acc['count'] * width}H", src)
                packed = bytearray()
                for i in range(acc["count"]):
                    for k in range(width):
                        packed += struct.pack("<B", round(shorts[i * width + k] * 255 / 65535))
                    if width == 3:
                        packed += b"\0"
                replaced[acc["bufferView"]] = (bytes(packed), 4 if width == 3 else None)
                acc["componentType"] = 5121

    new_blob = bytearray()
    for i, view in enumerate(views):
        if i in replaced:
            chunk, stride = replaced[i]
            if stride is not None:
                view["byteStride"] = stride
            else:
                view.pop("byteStride", None)
        else:
            at = view.get("byteOffset", 0)
            chunk = blob[at : at + view["byteLength"]]
        while len(new_blob) % 4:
            new_blob += b"\0"
        view["byteOffset"] = len(new_blob)
        view["byteLength"] = len(chunk)
        new_blob += chunk
    while len(new_blob) % 4:
        new_blob += b"\0"
    gltf["buffers"][0]["byteLength"] = len(new_blob)
    for key in ("extensionsUsed", "extensionsRequired"):
        names = gltf.setdefault(key, [])
        if "KHR_mesh_quantization" not in names:
            names.append("KHR_mesh_quantization")
    text = json.dumps(gltf, separators=(",", ":"), sort_keys=True).encode("utf-8")
    while len(text) % 4:
        text += b" "
    total = 12 + 8 + len(text) + 8 + len(new_blob)
    with open(path, "wb") as handle:
        handle.write(struct.pack("<III", 0x46546C67, 2, total))
        handle.write(struct.pack("<II", len(text), 0x4E4F534A))
        handle.write(text)
        handle.write(struct.pack("<II", len(new_blob), 0x004E4942))
        handle.write(bytes(new_blob))


quantize(out)
print("QUANTIZED", out, os.path.getsize(out), "bytes")
