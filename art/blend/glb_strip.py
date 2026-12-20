"""Triangle strips for a quantized pets.glb: the index half of the file, halved.

A triangle list spends three indices on every triangle. A strip spends one
(after its first two), because each triangle shares an edge with the one
before. glTF draws them natively (mode 5, TRIANGLE_STRIP); the game's reader
unrolls a strip back into a list once, at load (`glb.ts`).

``stripify(triangles)`` takes consistently wound triangles and returns one
index sequence: greedy strips joined by degenerate stitches. Every triangle
of the input comes back out exactly once, with its winding, when the strip is
unrolled by the GL rule (``unstrip``) and degenerate triangles are dropped.
"""


def unstrip(strip):
    """The GL rule: triangle i is (s[i], s[i+1], s[i+2]), its first two swapped on odd i."""
    out = []
    for i in range(len(strip) - 2):
        a, b, c = strip[i], strip[i + 1], strip[i + 2]
        if a == b or b == c or a == c:
            continue
        out.append((b, a, c) if i & 1 else (a, b, c))
    return out


def stripify(triangles):
    triangles = [tuple(t) for t in triangles]
    by_edge = {}
    for index, (a, b, c) in enumerate(triangles):
        for edge in ((a, b), (b, c), (c, a)):
            assert edge not in by_edge, f"directed edge {edge} used twice: not a consistently wound manifold"
            by_edge[edge] = index
    used = [False] * len(triangles)

    def third(index, u, v):
        a, b, c = triangles[index]
        return ({a, b, c} - {u, v}).pop()

    def walk(start, rotation, mark):
        a, b, c = triangles[start][rotation:] + triangles[start][:rotation]
        strip = [a, b, c]
        taken = [start]
        seen = {start}
        while True:
            n = len(strip)
            p, q = strip[n - 2], strip[n - 1]
            edge = (p, q) if (n - 2) % 2 == 0 else (q, p)
            nxt = by_edge.get(edge)
            if nxt is None or used[nxt] or nxt in seen:
                break
            strip.append(third(nxt, p, q))
            taken.append(nxt)
            seen.add(nxt)
        if mark:
            for index in taken:
                used[index] = True
        return strip

    def free_neighbours(index):
        a, b, c = triangles[index]
        return sum(1 for e in ((b, a), (c, b), (a, c)) if e in by_edge and not used[by_edge[e]])

    out = []
    remaining = len(triangles)
    order = list(range(len(triangles)))
    while remaining:
        # Start where the mesh is most constrained, so the strips do not leave
        # single triangles stranded between them.
        candidates = [i for i in order if not used[i]]
        start = min(candidates, key=free_neighbours)
        best = max(range(3), key=lambda r: len(walk(start, r, False)))
        strip = walk(start, best, True)
        remaining -= len(strip) - 2
        if out:
            out.append(out[-1])
            out.append(strip[0])
            if len(out) % 2 == 1:
                out.append(strip[0])
        out.extend(strip)
    return out


if __name__ == "__main__":
    import random

    # A closed check: every triangle out once, winding kept.
    tris = []
    w, h = 12, 9
    for y in range(h):
        for x in range(w):
            i = y * (w + 1) + x
            tris += [(i, i + 1, i + w + 2), (i, i + w + 2, i + w + 1)]
    random.Random(1).shuffle(tris)
    s = stripify(tris)

    def canon(t):
        k = t.index(min(t))
        return t[k:] + t[:k]

    assert sorted(map(canon, unstrip(s))) == sorted(map(canon, tris)), "round trip lost or flipped a triangle"
    print(f"grid: {len(tris)} triangles, {len(s)} indices ({len(s) / len(tris):.2f} per triangle)")
