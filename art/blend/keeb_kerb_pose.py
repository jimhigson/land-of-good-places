"""Poses Keeb-Kerb's rigid parts in a persona: one owner for the render and the export.

Not a script of its own. ``Poser`` adds two empties, ``pose-feet`` and
``pose-middle``, and parents everything that rides on the body to the middle
one. That lets ``pose(form)`` reproduce exactly what the game will do with the
persona's values (``K.PERSONAS``):

* ``pose-feet`` stretches and lifts;
* ``pose-middle`` nods and tilts;
* each ear and arm turns about its own pivot;
* the boots lift;
* held items sit at the right hand, upright with the body.

``unit`` is metres per design metre: 1 in the build's .blend, 1/body width
once the export has scaled her.
"""

import math

import bpy
from mathutils import Matrix, Vector

import keeb_kerb_build as Build
import keeb_kerb_constants as K

RIDERS = ("body", "ear", "arm", "sprout", "flower", "crown")


def form_of(name: str):
    """Which form a part belongs to: one of K.FORMS, or None for the base parts."""
    for form in K.FORMS:
        if f"-{form}" in name:
            return form
    return None


def shown_in(name: str, form: str, lod: str = "hero") -> bool:
    """Whether the mesh ``name`` (ink or not) is part of ``form`` at ``lod``."""
    name = name.replace("-ink", "")
    low = name.endswith("-low")
    f = form_of(name)
    kind = name.split("-")[1]
    want = (lod == "low") == low
    if form in (None, "base"):
        return want and f is None
    if f is None:
        return want and not (kind == "ear" and form in ("spark", "leaf", "boing"))
    return want and f == form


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


def arm_rotation(raise_: float, forward: float, left: bool) -> Matrix:
    """An arm's pose, in Blender axes: raise about the forward axis, then swing forward about the vertical."""
    sign = 1.0 if left else -1.0
    return Matrix.Rotation(-sign * forward, 3, "Z") @ Matrix.Rotation(-sign * raise_, 3, "Y")


def body_rotation(nod: float, tilt: float) -> Matrix:
    return Matrix.Rotation(nod, 3, "X") @ Matrix.Rotation(-tilt, 3, "Y")


def item_rotation(pitch: float, roll: float) -> Matrix:
    """A held item against the body's upright: pitch tips its top back, roll towards her right."""
    return Matrix.Rotation(-roll, 3, "Y") @ Matrix.Rotation(-pitch, 3, "X")


class Poser:
    def __init__(self, unit: float = 1.0, middle_at: Vector | None = None):
        self.unit = unit
        bpy.context.view_layer.update()
        if middle_at is None:
            middle_at = bpy.data.objects["keebKerb-middle"].matrix_world.translation.copy()
        self.feet = empty("pose-feet", Vector((0, 0, 0)))
        self.middle = empty("pose-middle", middle_at, self.feet)
        bpy.context.view_layer.update()
        for obj in list(bpy.data.objects):
            name = obj.name
            if not name.startswith("keebKerb-") or name.endswith("-low") or name.endswith("-ink") or obj.parent is not None:
                continue
            if name.split("-")[1] in RIDERS:
                adopt(obj, self.middle)
        self.hand = bpy.data.objects["keebKerb-hand-R"]
        self.boots = [bpy.data.objects["keebKerb-boot-L"], bpy.data.objects["keebKerb-boot-R"]]
        self.boot_rest = [b.location.copy() for b in self.boots]
        for side, boot in zip("LR", self.boots):
            coil = bpy.data.objects.get(f"keebKerb-coil-{side}-boing")
            if coil is not None:
                adopt(coil, boot)
        self.body = bpy.data.objects["keebKerb-body"]
        self.items = [o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("keebKerb-item-")]
        bpy.context.view_layer.update()

    def lift(self, form: str) -> float:
        p = K.PERSONAS[form]
        return (p["lift"] + (K.BOING_SPRING_HEIGHT if form == "boing" else 0.0)) * self.unit

    def pose(self, form: str):
        p = K.PERSONAS[form]
        stretch = p["stretch"]
        lift = self.lift(form)
        self.feet.scale = (1 / math.sqrt(stretch), 1 / math.sqrt(stretch), stretch)
        self.feet.location = (0, 0, lift)
        self.middle.rotation_euler = body_rotation(p["nod"], p["tilt"]).to_euler()
        for boot, rest in zip(self.boots, self.boot_rest):
            boot.location = rest + Vector((0, 0, lift))
        for o in bpy.data.objects:
            name = o.name
            if o.type != "MESH" or name.endswith("-ink") or name.endswith("-low"):
                continue
            kind = name.split("-")[1]
            left = "-L" in name
            if kind == "ear":
                raise_, back = p["ears"][0 if left else 1]
                o.rotation_euler = Build.ear_rotation(raise_, back, left).to_euler()
            elif kind == "arm":
                raise_, forward = p["arms"][0 if left else 1]
                o.rotation_euler = arm_rotation(raise_, forward, left).to_euler()
        keys = self.body.data.shape_keys
        if keys:
            keys.key_blocks["cheekPuff"].value = p["cheekPuff"]
            keys.key_blocks["inhale"].value = p["inhale"]
        bpy.context.view_layer.update()
        upright = self.middle.matrix_world.to_3x3().normalized()
        turn = upright @ item_rotation(*p["item"])
        for item in self.items:
            item.matrix_world = Matrix.Translation(self.hand.matrix_world.translation) @ turn.to_4x4()
        bpy.context.view_layer.update()

    def rest(self):
        """Every part back where the build put it."""
        self.feet.scale = (1, 1, 1)
        self.feet.location = (0, 0, 0)
        self.middle.rotation_euler = (0, 0, 0)
        for boot, rest in zip(self.boots, self.boot_rest):
            boot.location = rest
        for o in bpy.data.objects:
            if o.type == "MESH" and o.name.split("-")[1] in ("ear", "arm"):
                o.rotation_euler = (0, 0, 0)
        bpy.context.view_layer.update()
        hand = self.hand.matrix_world.translation.copy()
        for item in self.items:
            item.matrix_world = Matrix.Translation(hand)
        keys = self.body.data.shape_keys
        if keys:
            for k in keys.key_blocks[1:]:
                k.value = 0.0
        bpy.context.view_layer.update()
