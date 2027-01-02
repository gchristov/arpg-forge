# The armoured crawler, a heavy walker of the Sci-Fi Essentials Kit: the loader's four legs and its skeleton and clips,
# its shell taken off for a wide, low armoured hull of its own on the loader's Body bone, a turret on top with a sensor
# lens and a rotary gun under its chin, and angular guards over each lower leg, all painted from the kit's enemy atlas
# (atlas.py) so it shares the kit's texture. The turret sits on a Turret bone of its own standing along the axis it
# turns round, and the gun's barrels on a Barrels bone along theirs, so the game can turn either about its own length
# however the legs walk; Eye marks the lens, Muzzle the barrels' tip and Casings where spent casings leave the gun. Each armour plate is a piece of its own, carried whole by a bone of its own named after it
# (Plate.Front, Plate.LegFL and so on) on the bone it sits on, so the game can knock plates off one by one. Run on the
# loader's model by tools/blender/run-script.py (see make.sh). The kit's front is -y, its left +x and its up +z.
import math

import bpy
from mathutils import Vector

from parts import Parts

# The loader's legs are dense for their size and half hidden under the hull: this share of their faces is kept.
LEG_DETAIL = 0.4

# The hull's plan at three heights, from its floor: an octagon as wide as `half_x` either side, reaching `front` ahead
# and `back` behind, its front corners cut by `cut_front` and its back ones by `cut_back`. Its floor sits over the
# loader's knees, which rise into the hull at their highest.
HULL = [
    # z, half_x, front, back, cut_front, cut_back
    (0.95, 0.80, 0.92, 0.86, 0.36, 0.20),
    (1.16, 0.86, 0.98, 0.90, 0.38, 0.22),
    (1.48, 0.68, 0.62, 0.74, 0.26, 0.14),
]
HULL_TOP = HULL[-1][0]

# The turret, on the hull's deck ahead of its middle, in rings as the hull is, round its own middle.
TURRET_AT = Vector((0, -0.2, HULL_TOP))
TURRET = [
    (HULL_TOP + 0.05, 0.42, 0.50, 0.40, 0.16, 0.14),
    (HULL_TOP + 0.20, 0.46, 0.56, 0.44, 0.18, 0.16),
    (HULL_TOP + 0.36, 0.34, 0.40, 0.34, 0.12, 0.10),
]
TURRET_TOP = TURRET[-1][0]
LENS = Vector((0, TURRET_AT.y - 0.54, HULL_TOP + 0.28))
# The rotary gun under the turret's chin, its proportions in `build_gun` scaled by GUN_SIZE: its housing's back sunk
# into the turret's face, and everything of it clear of the deck and the plate on it however the turret turns. GUN is
# the barrels' root, on their axis.
GUN_SIZE = 0.36
GUN = Vector((0, TURRET_AT.y - 0.74, HULL_TOP + 0.13))
GUN_LENGTH = 0.95 * GUN_SIZE

# Each side of an octagon by its index, from its front edge round by its left (+x).
FRONT, FRONT_LEFT, LEFT, BACK_LEFT, BACK, BACK_RIGHT, RIGHT, FRONT_RIGHT = range(8)

HULL_PLATES = {
    'Plate.Front': (FRONT, 'white-hatch'),
    'Plate.FrontL': (FRONT_LEFT, 'grey-plate'),
    'Plate.FrontR': (FRONT_RIGHT, 'grey-plate'),
    'Plate.SideL': (LEFT, 'white-slits'),
    'Plate.SideR': (RIGHT, 'white-slits'),
    'Plate.Back': (BACK, 'grey-plate'),
}
LEGS = {'FL': 'Front_Leg3.L', 'FR': 'Front_Leg3.R', 'BL': 'Back_Leg3.L', 'BR': 'Back_Leg3.R'}
# How far down a lower leg its foot's tip is, from its knee, as the kit models it.
FOOT = 0.77


def octagon(z, half_x, front, back, cut_front, cut_back, centre=Vector()):
    """An octagon's corners at height z, round from the left end of its front edge (seen from above, anticlockwise)."""
    points = [
        (-(half_x - cut_front), -front), (half_x - cut_front, -front), (half_x, -front + cut_front),
        (half_x, back - cut_back), (half_x - cut_back, back), (-(half_x - cut_back), back), (-half_x, back - cut_back),
        (-half_x, -front + cut_front),
    ]
    return [Vector((centre.x + x, centre.y + y, z)) for x, y in points]


def band_face(rings, band, side):
    """The corners of one side of a band of rings, in order round it as seen from outside."""
    j = (side + 1) % 8
    low, high = rings[band], rings[band + 1]
    return [low[side], low[j], high[j], high[side]]


def build(frames):
    parts = Parts()
    plates = {}

    hull = [octagon(*ring) for ring in HULL]
    upper = {FRONT: 'white', LEFT: 'white', RIGHT: 'white', BACK: 'grey-seams'}
    parts.loft('Body', hull, lambda band, side: 'dark' if band == 0 else upper.get(side, 'grey'), bottom='dark',
               top='white')
    # Under the hull, round the legs' shoulders.
    parts.box('Body', (0, 0, 0.83), (0.62, 0.72, 0.26), {}, default='dark')
    for name, (side, panel) in HULL_PLATES.items():
        corners = band_face(hull, 1, side)
        plates[name] = ('Body', sum(corners, Vector()) / 4, parts.slab(name, corners, panel, inset=0.12))
    deck = [Vector((x, y, HULL_TOP)) for x, y in ((-0.56, 0.28), (0.56, 0.28), (0.56, 0.7), (-0.56, 0.7))]
    plates['Plate.Top'] = ('Body', sum(deck, Vector()) / 4,
                           parts.slab('Plate.Top', deck, 'grey-seams', gap=0.01, thickness=0.03, inset=0.03))

    turret = [octagon(*ring, centre=TURRET_AT) for ring in TURRET]
    parts.cylinder('Turret', TURRET_AT + Vector((0, 0, 0.025)), (0, 0, 1), 0.4, 0.05, 'grey', 'dark', segments=12)
    parts.loft('Turret', turret, lambda band, side: 'dark' if band == 0 else ('grey' if side % 2 else 'dark-big'),
               top='disc')
    lid = [TURRET_AT + Vector((x, y, TURRET_TOP - HULL_TOP)) for x, y in ((-0.24, -0.26), (0.24, -0.26), (0.24, 0.2), (-0.24, 0.2))]
    plates['Plate.Turret'] = ('Turret', sum(lid, Vector()) / 4, parts.slab('Plate.Turret', lid, 'white-hatch', gap=0.01, inset=0.02))
    parts.box('Turret', LENS + Vector((0, 0.07, 0)), (0.24, 0.14, 0.12), {'-y': 'dark'}, bevel=0.015, default='grey')
    parts.cylinder('Turret', LENS + Vector((0, 0.015, 0)), (0, -1, 0), 0.05, 0.03, 'dark', 'lens', segments=12)
    build_gun(parts)

    for side, leg in LEGS.items():
        name = f'Plate.Leg{side}'
        head, along, out = frames[leg]
        across = along.cross(out)
        plates[name] = (leg, head + along * 0.25 + out * 0.08, out)

        # Round the whole lower leg from over its knee to above its foot, bulging out the way the leg faces, so the leg
        # shows only at its knee's hinge and its foot.
        def section(t, width, inner, outer):
            middle = head + along * t
            points = [(-width, inner), (-width * 0.8, outer), (width * 0.8, outer), (width, inner),
                      (width * 0.6, inner - 0.07), (-width * 0.6, inner - 0.07)]
            return [middle + across * s + out * u for s, u in points]

        parts.shell(name, [section(-0.14, 0.17, -0.05, 0.17), section(0.3, 0.16, -0.07, 0.15),
                           section(0.66, 0.11, -0.05, 0.1)], out, 'grey-plate')
    return parts, plates


def build_gun(parts):
    """The rotary gun: a housing, a collar, and three barrels round a spindle held by two
    rings, the barrels, spindle and rings on Barrels and the rest on the turret."""
    k = GUN_SIZE
    parts.box('Turret', GUN + Vector((0, 0.36 * k, 0)), (0.72 * k, 0.78 * k, 0.44 * k),
              {'-y': 'dark', '+x': 'grey-seams', '-x': 'vent'}, bevel=0.04 * k)
    parts.cylinder('Turret', GUN + Vector((0, -0.08 * k, 0)), (0, -1, 0), 0.22 * k, 0.16 * k, 'grey', 'dark')
    barrels = GUN + Vector((0, -GUN_LENGTH / 2, 0))
    parts.cylinder('Barrels', barrels, (0, -1, 0), 0.05 * k, GUN_LENGTH, 'dark', 'dark', segments=6)
    for i in range(3):
        angle = i * 2 * math.pi / 3
        offset = Vector((0.11 * k * math.cos(angle), 0, 0.11 * k * math.sin(angle)))
        parts.cylinder('Barrels', barrels + offset, (0, -1, 0), 0.05 * k, GUN_LENGTH, 'grey', 'dark', segments=8)
    for y, length in ((0.22, 0.08), (0.95 - 0.12, 0.1)):
        parts.cylinder('Barrels', GUN + Vector((0, -y * k, 0)), (0, -1, 0), 0.19 * k, length * k, 'dark', 'dark')


def decimate(mesh_object, share):
    modifier = mesh_object.modifiers.new('Decimate', 'DECIMATE')
    modifier.ratio = share
    bpy.context.view_layer.objects.active = mesh_object
    bpy.ops.object.modifier_move_to_index(modifier=modifier.name, index=0)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def leg_frames(armature):
    """Each lower leg's knee, the way down it, and the way out from the hull square to it, as the legs stand at rest."""
    frames = {}
    for leg in LEGS.values():
        bone = armature.data.bones[leg]
        head = armature.matrix_world @ bone.head_local
        along = ((armature.matrix_world @ bone.tail_local) - head).normalized()
        out = Vector((head.x, head.y, 0)).normalized()
        out = (out - along * out.dot(along)).normalized()
        frames[leg] = (head, along, out)
    return frames


def add_bones(armature, plates, frames):
    bones = {
        # name: parent, head, tail
        'Turret': ('Body', TURRET_AT, TURRET_AT + Vector((0, 0, 0.3))),
        'Eye': ('Turret', LENS + Vector((0, -0.002, 0)), LENS + Vector((0, -0.15, 0))),
        'Barrels': ('Turret', GUN, GUN + Vector((0, -0.2, 0))),
        'Muzzle': ('Barrels', GUN + Vector((0, -GUN_LENGTH, 0)), GUN + Vector((0, -GUN_LENGTH - 0.15, 0))),
        # On the housing's right side (-x), where its ejection port's vent is, pointing out of it.
        'Casings': ('Turret', GUN + Vector((-0.36 * GUN_SIZE, 0.36 * GUN_SIZE, 0)),
                    GUN + Vector((-0.36 * GUN_SIZE - 0.15, 0.36 * GUN_SIZE, 0))),
    }
    # Each foot's tip, for the game to tell when a foot comes down.
    for side, leg in LEGS.items():
        head, along, _ = frames[leg]
        bones[f'Foot{side}'] = (leg, head + along * FOOT, head + along * (FOOT + 0.1))
    for name, (parent, middle, normal) in plates.items():
        bones[name] = (parent, middle, middle + normal * 0.15)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode='EDIT')
    inverse = armature.matrix_world.inverted()
    for name, (parent, head, tail) in bones.items():
        bone = armature.data.edit_bones.new(name)
        bone.head = inverse @ head
        bone.tail = inverse @ tail
        bone.roll = 0
        bone.parent = armature.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    return bones


def attach(parts, mesh_object, bone_names):
    bm = parts.bm
    hull = bpy.data.meshes.new('ArmouredCrawlerHull')
    bm.to_mesh(hull)
    bm.free()
    hull_object = bpy.data.objects.new('ArmouredCrawlerHull', hull)
    bpy.context.scene.collection.objects.link(hull_object)
    hull_object.matrix_world = mesh_object.matrix_world
    inverse = mesh_object.matrix_world.inverted()
    for v in hull.vertices:
        v.co = inverse @ v.co
    hull.materials.append(mesh_object.data.materials[0])
    for name in set(parts.bones):
        group = hull_object.vertex_groups.new(name=name)
        group.add([i for i, b in enumerate(parts.bones) if b == name], 1.0, 'REPLACE')
    for name in bone_names:
        if name not in mesh_object.vertex_groups:
            mesh_object.vertex_groups.new(name=name)
    bpy.ops.object.select_all(action='DESELECT')
    hull_object.select_set(True)
    mesh_object.select_set(True)
    bpy.context.view_layer.objects.active = mesh_object
    bpy.ops.object.join()


armature = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
bpy.data.objects.remove(bpy.data.objects['QuadShell_Body'])
legs = bpy.data.objects['QuadShell_Legs']
decimate(legs, LEG_DETAIL)
frames = leg_frames(armature)
parts, plates = build(frames)
attach(parts, legs, add_bones(armature, plates, frames))
legs.name = 'ArmouredCrawler'
print('triangles', sum(len(p.vertices) - 2 for p in legs.data.polygons), 'plates', sorted(plates))
