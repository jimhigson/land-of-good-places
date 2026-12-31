"""Rewrite an exported ``.glb`` tight, with ``KHR_mesh_quantization``.

For a kit that ships in the boot set (``check:boot-chunk``), where every byte
counts. Pure Python — no ``bpy`` — so it runs after the export in the
same Blender process or on its own.

- ``POSITION`` as 16-bit integers, dequantized by the **node's scale** alone,
  one uniform step per mesh: each mesh is quantized symmetrically about its own
  origin, so the node's translation is left exactly as the export wrote it. A kit that keeps a pivot
  in the translation (the pets' head parts) keeps it.
- ``NORMAL`` as normalized bytes.
- ``TEXCOORD_0`` copied through as floats — a face window's UVs run past 0…1
  (the texture clamps to its edge), which no normalized integer can hold.
- Indices as a **triangle strip** where that is shorter (``glb_strip.py``),
  in the narrowest integer that holds them — a byte under 256 vertices.

The standard extension, so any glTF reader gets the model back. The game's own
reader (``src/art/style/glb.ts``) returns the integer attributes as they are,
and the kit's TS module expands them (``petAsset.ts``). Deterministic: the
same mesh always comes out the same bytes.
"""

import json
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb_strip import stripify, unstrip  # noqa: E402

GLB_MAGIC = 0x46546C67
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942
BYTE, UNSIGNED_BYTE, SHORT, UNSIGNED_SHORT, UNSIGNED_INT, FLOAT = 5120, 5121, 5122, 5123, 5125, 5126
FORMAT = {BYTE: "b", UNSIGNED_BYTE: "B", SHORT: "h", UNSIGNED_SHORT: "H", UNSIGNED_INT: "I", FLOAT: "f"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER = 34962, 34963
EXTENSION = "KHR_mesh_quantization"
TRIANGLE_STRIP = 5


def canonical(triangle):
    """A triangle with its smallest index first: the same triangle, the same winding, compared as equal."""
    k = triangle.index(min(triangle))
    return triangle[k:] + triangle[:k]


def read_glb(path):
    with open(path, "rb") as handle:
        data = handle.read()
    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == GLB_MAGIC and version == 2, f"{path} is not a glTF 2 binary"
    json_len, json_type = struct.unpack_from("<II", data, 12)
    assert json_type == CHUNK_JSON
    gltf = json.loads(data[20 : 20 + json_len])
    bin_at = 20 + json_len
    bin_len, bin_type = struct.unpack_from("<II", data, bin_at)
    assert bin_type == CHUNK_BIN
    return gltf, data[bin_at + 8 : bin_at + 8 + bin_len]


def write_glb(path, gltf, blob):
    text = json.dumps(gltf, separators=(",", ":")).encode("utf8")
    text += b" " * (-len(text) % 4)
    blob += b"\0" * (-len(blob) % 4)
    total = 12 + 8 + len(text) + 8 + len(blob)
    with open(path, "wb") as handle:
        handle.write(struct.pack("<III", GLB_MAGIC, 2, total))
        handle.write(struct.pack("<II", len(text), CHUNK_JSON) + text)
        handle.write(struct.pack("<II", len(blob), CHUNK_BIN) + blob)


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


def short(x):
    """A float in nine significant figures — all a float32 holds — for the JSON."""
    return float(f"{x:.9g}")


def quantize_glb(path, derived_normals=frozenset(), grid=None, normal_grid=1):
    """Rewrite ``path`` in place; returns ``{node name: bytes of its mesh}``.

    ``derived_normals`` names nodes whose normals are nothing but their own
    mesh's area-weighted vertex normals: those ship none, and the game derives
    the same ones at load (``petAsset.ts``) — four bytes a vertex saved, and
    rounder normals than a byte holds.

    ``grid`` puts every position of every mesh on one grid that far apart, in
    metres, and ``normal_grid`` rounds the normal bytes to its multiples. Neither
    makes the file smaller, but what is sent is compressed, and that is: fewer
    different numbers, and each vertex numbered as the triangles come to it. Two
    meshes that meet on the grid still meet exactly.
    """
    gltf, blob = read_glb(path)
    assert not gltf.get("images") and not gltf.get("materials"), "quantize_glb handles shape-only files"
    accessors = []
    sizes = {}
    # One buffer view per kind of data, every mesh's block in it at its own
    # offset: a view per accessor cost a JSON record each, which in a file of
    # thirty small parts came to a third of its size.
    pools = {}

    def put(kind, data, stride, target, align):
        pool = pools.setdefault(kind, {"data": bytearray(), "stride": stride, "target": target})
        pool["data"] += b"\0" * (-len(pool["data"]) % align)
        offset = len(pool["data"])
        pool["data"] += data
        return offset

    def add_accessor(kind, offset, component, kind_type, count, normalized=False, extra=None):
        acc = {"bufferView": kind, "componentType": component, "count": count, "type": kind_type}
        if offset:
            acc["byteOffset"] = offset
        if normalized:
            acc["normalized"] = True
        acc.update(extra or {})
        accessors.append(acc)
        return len(accessors) - 1

    meshes_seen = {}
    for node in sorted((n for n in gltf["nodes"] if "mesh" in n), key=lambda n: n["name"]):
        assert node["mesh"] not in meshes_seen, f"{node['name']} shares a mesh with {meshes_seen.get(node['mesh'])}: quantize per node"
        meshes_seen[node["mesh"]] = node["name"]
        assert "scale" not in node and "rotation" not in node and "matrix" not in node, f"{node['name']}: authored unscaled, unrotated"
        mesh = gltf["meshes"][node["mesh"]]
        mesh.pop("name", None)  # the node's name is the one the game reads
        (prim,) = mesh["primitives"]
        attrs = prim["attributes"]
        assert set(attrs) <= {"POSITION", "NORMAL", "TEXCOORD_0"}, f"{node['name']}: unexpected attributes {sorted(attrs)}"

        positions = read_accessor(gltf, blob, attrs["POSITION"])
        normals = read_accessor(gltf, blob, attrs["NORMAL"])
        count = len(positions)

        # POSITION: symmetric about the mesh's own origin, one step for all
        # three axes — a uniform scale, so the normals' directions survive it.
        reach = max(max(abs(v) for v in p) for p in positions)
        step = short(max(reach, 1e-6) / 32767 if grid is None else grid)
        assert grid is None or reach <= grid * 32767, f"{node['name']}: too big for a {grid} m grid"
        quantized = [tuple(max(-32767, min(32767, round(v / step))) for v in p) for p in positions]
        node["scale"] = [step, step, step]
        if "translation" in node:
            node["translation"] = [short(v) for v in node["translation"]]

        indices = [i for (i,) in read_accessor(gltf, blob, prim["indices"])]
        triangles = [tuple(indices[k : k + 3]) for k in range(0, len(indices), 3)]
        if grid is not None:
            assert "TEXCOORD_0" not in attrs, f"{node['name']}: a grid does not carry UVs yet"
            triangles = [t for t in triangles if len({quantized[i] for i in t}) == 3]
            order = list(dict.fromkeys(stripify(triangles)))
            place = {old: new for new, old in enumerate(order)}
            triangles = [tuple(place[i] for i in t) for t in triangles]
            indices = [i for t in triangles for i in t]
            quantized = [quantized[i] for i in order]
            normals = [normals[i] for i in order]
            count = len(order)

        size = 0
        out = {}
        data = b"".join(struct.pack("<hhhh", *q, 0) for q in quantized)
        size += len(data)
        out["POSITION"] = add_accessor(
            "position",
            put("position", data, 8, ARRAY_BUFFER, 8),
            SHORT,
            "VEC3",
            count,
            extra={"min": [min(q[k] for q in quantized) for k in range(3)], "max": [max(q[k] for q in quantized) for k in range(3)]},
        )
        # NORMAL: bytes. A uniform node scale only changes a normal's length,
        # which every renderer renormalizes.
        if node["name"] not in derived_normals:
            packed = [tuple(max(-127, min(127, round(v * 127 / normal_grid) * normal_grid)) for v in n) for n in normals]
            data = b"".join(struct.pack("<bbbb", *n, 0) for n in packed)
            size += len(data)
            out["NORMAL"] = add_accessor("normal", put("normal", data, 4, ARRAY_BUFFER, 4), BYTE, "VEC3", count, True)
        if "TEXCOORD_0" in attrs:
            uvs = read_accessor(gltf, blob, attrs["TEXCOORD_0"])
            data = b"".join(struct.pack("<ff", *t) for t in uvs)
            size += len(data)
            out["TEXCOORD_0"] = add_accessor("uv", put("uv", data, 8, ARRAY_BUFFER, 8), FLOAT, "VEC2", count)

        # A strip where it is shorter — one index a triangle, not three — which
        # is everywhere but a faceted part whose triangles share no edges
        # (`glb_strip.py`; the game unrolls it at load, `glb.ts`). Proved here,
        # not trusted: the strip must unroll to exactly the list, windings and all.
        strip = stripify(triangles)
        if len(strip) < len(indices):
            assert sorted(map(canonical, unstrip(strip))) == sorted(map(canonical, triangles)), f"{node['name']}: strip lost a triangle"
            indices = strip
            prim["mode"] = TRIANGLE_STRIP
        # The narrowest index that holds them: most tails and ears have under
        # 256 vertices, and a byte index is half a short one (the game widens it
        # at load, `glb.ts`' `expandQuantizedPart`).
        top = max(indices)
        index_type = UNSIGNED_BYTE if top < 256 else UNSIGNED_SHORT if top < 65536 else UNSIGNED_INT
        kind = f"index{index_type}"
        data = struct.pack(f"<{len(indices)}{FORMAT[index_type]}", *indices)
        size += len(data)
        width = struct.calcsize(FORMAT[index_type])
        prim["indices"] = add_accessor(kind, put(kind, data, None, ELEMENT_ARRAY_BUFFER, width), index_type, "SCALAR", len(indices))
        prim["attributes"] = out
        sizes[node["name"]] = size

    unknown = set(derived_normals) - set(sizes)
    assert not unknown, f"derived normals asked for {sorted(unknown)}, which are not in the file"

    # Lay the pools end to end, each on an 8-byte boundary.
    views, chunks, view_of = [], [], {}
    offset = 0
    for kind, pool in pools.items():
        pad = -offset % 8
        chunks.append(b"\0" * pad)
        offset += pad
        view = {"buffer": 0, "byteLength": len(pool["data"])}
        if offset:
            view["byteOffset"] = offset
        if pool["stride"] is not None:
            view["byteStride"] = pool["stride"]
        view["target"] = pool["target"]
        view_of[kind] = len(views)
        views.append(view)
        chunks.append(bytes(pool["data"]))
        offset += len(pool["data"])
    for acc in accessors:
        acc["bufferView"] = view_of[acc["bufferView"]]

    gltf["bufferViews"] = views
    gltf["accessors"] = accessors
    gltf["buffers"] = [{"byteLength": offset}]
    for node in gltf["nodes"]:
        if "mesh" not in node:
            for key in ("translation", "scale"):
                if key in node:
                    node[key] = [short(v) for v in node[key]]
    for key in ("extensionsUsed", "extensionsRequired"):
        names = set(gltf.get(key, []))
        names.add(EXTENSION)
        gltf[key] = sorted(names)
    write_glb(path, gltf, b"".join(chunks))
    return sizes
