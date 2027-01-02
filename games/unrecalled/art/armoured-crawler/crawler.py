# The armoured crawler, a heavy walker of the Sci-Fi Essentials Kit: the loader's skeleton and clips under a wide,
# low armoured hull of its own on the loader's Body bone, a turret on top with a sensor lens and a rotary gun under its
# chin, and four massive legs of its own in place of the loader's thin ones, all painted from the kit's enemy atlas
# (atlas.py) so it shares the kit's texture. The turret sits on a Turret bone of its own standing along the axis it
# turns round, and the gun's barrels on a Barrels bone along theirs, so the game can turn either about its own length
# however the legs walk; Eye marks the lens, Muzzle the barrels' tip and Casings where spent casings leave the gun.
# Each armour plate is a piece of its own, carried whole by a bone of its own named after it (Plate.Front,
# Plate.LegFL and so on) on the bone it sits on, so the game can knock plates off one by one. Each stands off what it
# covers on a dark bed with grey ribs across it, on the bone under it, so a plate knocked off leaves a stripped spot.
# Run on the loader's model by tools/blender/run-script.py (see make.sh). The kit's front is -y, its left +x and its up +z.
#
# The loader's leg is a short strut down from under its body to a hip (Leg1), a thigh up and out from it to a high
# knee (Leg2) and a shin down to the foot (Leg3). Its skeleton is scaled up whole against the hull, clips and all, so
# the clips play as they did while the knees stand out past the hull and above its sides and the feet plant wide.
import math

import bpy
from mathutils import Vector

from parts import Parts

# How much bigger the loader's skeleton and clips are made than the kit's, against the hull.
LEG_SCALE = 1.6
# The loader's Body bone's height as the kit rests, scaled with its skeleton: the hull hangs from it.
BODY_Z = 0.831 * LEG_SCALE

# The hull's plan at three heights, from its floor: an octagon as wide as `half_x` either side, reaching `front` ahead
# and `back` behind, its front corners cut by `cut_front` and its back ones by `cut_back`. It hangs low on the Body
# bone, so the clips' knees, which stay about as high as Body as it crouches, stand above its sides, and its back
# corners are cut deep, for the back thighs to clear them as the walk lifts them.
HULL = [
    # z, half_x, front, back, cut_front, cut_back
    (BODY_Z - 0.36, 0.80, 0.92, 0.86, 0.36, 0.34),
    (BODY_Z - 0.15, 0.86, 0.98, 0.90, 0.38, 0.36),
    (BODY_Z + 0.17, 0.68, 0.62, 0.74, 0.26, 0.24),
]
HULL_FLOOR = HULL[0][0]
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
LEGS = {'FL': 'Front_Leg', 'FR': 'Front_Leg', 'BL': 'Back_Leg', 'BR': 'Back_Leg'}

# The shin, a boot-like block round the lower leg, in sections down it from over the knee: how far down the leg
# (from the knee), its half width across the leg, and how far it reaches in towards the hull and out from the leg,
# leaning out more at the top so its outer face stands steeper than the leg. Its last section is its sole, flat on
# the floor as the leg rests.
SHIN = [
    # along, half width, inner, outer
    (-0.26, 0.115, -0.06, 0.22),
    (0.0, 0.13, -0.09, 0.29),
    (0.25, 0.14, -0.095, 0.27),
    (0.5, 0.145, -0.10, 0.235),
    (0.75, 0.155, -0.11, 0.205),
    (0.98, 0.175, -0.13, 0.185),
    (None, 0.205, -0.175, 0.20),
]
SHIN_CHAMFER = 0.045
# The thigh, a beam from the hip to the knee, in sections along it: how far along it (0 at the hip, 1 at the knee),
# its half width and half height: slim at the hip, to clear the hull as the leg lifts, and going into the shin's cap
# between its sides.
THIGH = [(-0.1, 0.085, 0.08), (0.35, 0.11, 0.095), (0.92, 0.10, 0.11)]

# How an armour plate stands off what it covers: on a bed BED thick, with ribs RIB high and RIB_WIDTH wide across it,
# and the plate just clear of the ribs.
BED = 0.012
RIB = 0.03
RIB_WIDTH = 0.035
PLATE_GAP = BED + RIB + 0.005
# How far a shin's plate reaches past the face it covers, towards the hull and away from it.
LEG_PLATE_OVERHANG = 0.035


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


def build(legs):
    parts = Parts()
    plates = {}

    hull = [octagon(*ring) for ring in HULL]
    upper = {FRONT: 'white', LEFT: 'white', RIGHT: 'white', BACK: 'grey-seams'}
    parts.loft('Body', hull, lambda band, side: 'dark' if band == 0 else upper.get(side, 'grey'), bottom='dark',
               top='white')
    for name, (side, panel) in HULL_PLATES.items():
        plates[name] = mount(parts, 'Body', name, band_face(hull, 1, side), panel, inset=0.12)
    deck = [Vector((x, y, HULL_TOP)) for x, y in ((-0.56, 0.28), (0.56, 0.28), (0.56, 0.7), (-0.56, 0.7))]
    plates['Plate.Top'] = mount(parts, 'Body', 'Plate.Top', deck, 'grey-seams', inset=0.03, thickness=0.03)

    turret = [octagon(*ring, centre=TURRET_AT) for ring in TURRET]
    parts.cylinder('Turret', TURRET_AT + Vector((0, 0, 0.025)), (0, 0, 1), 0.4, 0.05, 'grey', 'dark', segments=12)
    parts.loft('Turret', turret, lambda band, side: 'dark' if band == 0 else ('grey' if side % 2 else 'dark-big'),
               top='disc')
    lid = [TURRET_AT + Vector((x, y, TURRET_TOP - HULL_TOP)) for x, y in ((-0.24, -0.26), (0.24, -0.26), (0.24, 0.2), (-0.24, 0.2))]
    plates['Plate.Turret'] = mount(parts, 'Turret', 'Plate.Turret', lid, 'white-hatch', inset=0.02, ribs=2)
    parts.box('Turret', LENS + Vector((0, 0.07, 0)), (0.24, 0.14, 0.12), {'-y': 'dark'}, bevel=0.015, default='grey')
    parts.cylinder('Turret', LENS + Vector((0, 0.015, 0)), (0, -1, 0), 0.05, 0.03, 'dark', 'lens', segments=12)
    build_gun(parts)

    for side, leg in legs.items():
        plates[f'Plate.Leg{side}'] = build_leg(parts, side, leg)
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


def build_leg(parts, side, leg):
    """One leg: a strut down out of the hull's floor to the hip, a thigh up to a knee hinge, a shin down to the floor
    with treads down its outer face and an armour plate on its face towards the hull's front or back, pistons from the
    hull to the thigh and from the thigh to the shin, and two cables. Its plate's bone: where it sits and its normal."""
    strut, thigh, shin = leg['bones']
    shoulder, hip, knee = leg['shoulder'], leg['hip'], leg['knee']
    down, out, across = leg['down'], leg['out'], leg['across']
    flat_out = Vector((knee.x, knee.y, 0)).normalized()
    thigh_across = (knee - hip).cross(Vector((0, 0, 1))).normalized()

    beam(parts, strut, shoulder, hip, thigh_across, [(0, 0.08, 0.08), (1, 0.08, 0.08)], 'dark', 'dark')
    parts.cylinder(strut, hip, thigh_across, 0.12, 0.3, 'dark', 'disc', segments=10)
    beam(parts, thigh, hip, knee, thigh_across, THIGH, 'dark-big', 'grey-seams')
    parts.cylinder(shin, knee, across, 0.12, 2 * SHIN[1][1] + 0.1, 'grey', 'disc', segments=12)

    def section(along, width, inner, outer):
        middle = knee + down * along
        c = SHIN_CHAMFER
        points = [(-width, inner), (-width, outer - c), (-width + c, outer), (width - c, outer), (width, outer - c),
                  (width, inner)]
        return [middle + across * s + out * u for s, u in points]

    rings = [section(along or 0, *rest) for along, *rest in SHIN]
    # The sole, each corner carried down the leg to the floor.
    rings[-1] = [p + down * (-p.z / down.z) for p in rings[-1]]
    last = len(rings) - 2

    def shin_face(band, i):
        if i == 2:
            return ('ribs', 1) if band > 0 else 'grey'
        if i == 5:
            return 'dark'
        return 'grey-seams' if i in (0, 4) else 'grey'
    parts.loft(shin, rings, shin_face, bottom='dark', top='grey-seams')
    # Treads standing off the outer face where its bands meet, as a track's cleats.
    for along, width, _, outer in SHIN[2:last + 1]:
        cleat = [knee + down * (along + d) + across * s + out * outer for d, s in
                 ((-0.035, -width + SHIN_CHAMFER), (-0.035, width - SHIN_CHAMFER), (0.035, width - SHIN_CHAMFER),
                  (0.035, -width + SHIN_CHAMFER))]
        parts.slab(shin, facing_out(cleat, out), 'dark', gap=0, thickness=0.035, inset=0, bevel=0)

    # The plate over the shin's face that looks towards the hull's front, or its back for a back leg, reaching
    # LEG_PLATE_OVERHANG past the face's edges in and out, so it stands out round the shin as a shell.
    facing = 1 if across.y * knee.y > 0 else -1

    def side_face(overhang):
        def point(along, outer):
            width, inner, top = shin_at(along)
            reach = top - SHIN_CHAMFER + overhang if outer else inner - overhang
            return knee + down * along + across * (facing * width) + out * reach
        low = SHIN[last][0]
        return facing_out([point(0.2, False), point(0.2, True), point(low, True), point(low, False)], across * facing)
    plate = mount(parts, shin, f'Plate.Leg{side}', side_face(LEG_PLATE_OVERHANG), 'grey-plate', inset=0, thickness=0.05,
                  bed=side_face(0))
    # A touch of the kit's orange on the knee cap, facing out.
    cap = [rings[0][2], rings[0][3], rings[1][3], rings[1][2]]
    parts.slab(shin, facing_out(cap, out), 'orange', gap=0.005, thickness=0.02, inset=0.35, bevel=0.005)

    # Pistons: the hull's down to the top of the thigh, and the thigh's down to the inside of the shin.
    thigh_up = thigh_across.cross(knee - hip).normalized()
    hull_anchor = flat_out * 0.78 + Vector((0, 0, HULL_FLOOR + 0.08))
    thigh_top = hip.lerp(knee, 0.55) + thigh_up * 0.12
    piston(parts, 'Body', hull_anchor, thigh, thigh_top)
    piston(parts, thigh, hip.lerp(knee, 0.3) - thigh_up * 0.11, shin, knee + down * 0.45 + out * SHIN[3][2])

    # Cables, hanging slack between the bones their ends are on.
    cable(parts, 'Body', flat_out * 0.86 + thigh_across * 0.18 + Vector((0, 0, HULL_FLOOR + 0.02)),
          thigh, hip.lerp(knee, 0.6) - thigh_up * 0.12 + thigh_across * 0.1, 0.18)
    cable(parts, thigh, hip.lerp(knee, 0.8) - thigh_up * 0.14 - thigh_across * 0.1,
          shin, knee + down * 0.3 + out * SHIN[2][2] - across * 0.12, 0.12)
    return plate


def shin_at(along):
    """The shin's half width, inner and outer reach a way down it, between the sections either side."""
    sections = SHIN[:-1]
    for (a0, *low), (a1, *high) in zip(sections, sections[1:]):
        if along <= a1:
            t = (along - a0) / (a1 - a0)
            return [x + (y - x) * t for x, y in zip(low, high)]
    return sections[-1][1:]


def mount(parts, bone, name, corners, panel, inset, thickness=0.05, bed=None, ribs=3):
    """An armour plate over a flat face of `bone`, its corners in order round it as seen from outside, standing off a
    dark bed with ribs across it, the bed and ribs on `bone` and the plate a piece of its own on its own bone `name`.
    The bed lies under the plate, or over `bed` where the plate reaches past the face under it. The plate's bone: the
    bone it sits on, where it sits and its normal."""
    if bed is None:
        bed, bed_inset = corners, inset + 0.02
    else:
        bed_inset = 0.02
    parts.slab(bone, bed, 'dark', gap=0, thickness=BED, inset=bed_inset, bevel=0)
    middle = sum(bed, Vector()) / len(bed)
    bed = [middle + (c - middle) * (1 - bed_inset) for c in bed]
    middle = sum(corners, Vector()) / len(corners)
    for k in range(ribs):
        t = (k + 1) / (ribs + 1)
        start, end = bed[0].lerp(bed[3], t), bed[1].lerp(bed[2], t)
        half = (bed[3] - bed[0]).normalized() * (RIB_WIDTH / 2)
        parts.slab(bone, [start - half, end - half, end + half, start + half], 'grey', gap=BED, thickness=RIB, inset=0,
                   bevel=0)
    normal = parts.slab(name, corners, panel, gap=PLATE_GAP, thickness=thickness, inset=inset)
    return bone, middle, normal


def facing_out(corners, direction):
    """A flat face's corners in order round it as seen from the side `direction` points to."""
    if (corners[1] - corners[0]).cross(corners[2] - corners[0]).dot(direction) < 0:
        return list(reversed(corners))
    return corners


def beam(parts, bone, start, end, across, sections, side, top):
    """A beam from `start` to `end`, in sections along it (how far along, half width, half height), its top and the
    corners of its top bevelled, its sides painted with `side` and its top with `top`."""
    along = end - start
    up = across.cross(along).normalized()
    if up.z < 0:
        up = -up

    def ring(t, width, height):
        middle = start + along * t
        points = [(-width, -height), (width, -height), (width, height * 0.5), (width * 0.6, height),
                  (-width * 0.6, height), (-width, height * 0.5)]
        return [middle + across * s + up * u for s, u in points]
    panels = ['dark', side, 'grey', top, 'grey', side]
    parts.loft(bone, [ring(*s) for s in sections], lambda band, i: panels[i], bottom='dark', top='dark')


def piston(parts, bone_from, start, bone_to, end):
    """A hydraulic piston from `start`, its cylinder on `bone_from`, to `end`, its rod on `bone_to`, the rod running
    into the cylinder so that it slides in it as the joint between them turns."""
    span = end - start
    axis = span.normalized()
    parts.cylinder(bone_from, start + axis * span.length * 0.3, axis, 0.055, span.length * 0.6, 'dark', 'grey',
                   segments=8)
    parts.cylinder(bone_to, end - axis * span.length * 0.3, axis, 0.028, span.length * 0.6, 'grey', 'grey',
                   segments=6)


def cable(parts, bone_from, start, bone_to, end, sag):
    """A cable hanging `sag` low between its ends, bending from one's bone to the other's along it."""
    middle = start.lerp(end, 0.5) - Vector((0, 0, sag))
    steps = 6
    path = [start * (1 - t) ** 2 + middle * 2 * t * (1 - t) + end * t ** 2 for t in (k / steps for k in range(steps + 1))]
    weights = [{bone_from: 1 - k / steps, bone_to: k / steps} for k in range(steps + 1)]
    parts.tube(path, weights, 0.022, 'dark')


def scale_rig(armature, scale):
    """Scales the skeleton and the clips' moves together, so every clip plays as it did, only bigger."""
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode='EDIT')
    for bone in armature.data.edit_bones:
        bone.head = bone.head * scale
        bone.tail = bone.tail * scale
    bpy.ops.object.mode_set(mode='OBJECT')
    for action in bpy.data.actions:
        for curve in action.fcurves:
            if curve.data_path.endswith('.location'):
                for key in curve.keyframe_points:
                    key.co.y *= scale
                    key.handle_left.y *= scale
                    key.handle_right.y *= scale


def leg_frames(armature):
    """Each leg's bones, joints and, at its knee, the way down the shin, the way out from the hull square to it and the
    way across it, as the legs stand at rest."""
    def world(point):
        return armature.matrix_world @ point

    legs = {}
    for side, prefix in LEGS.items():
        suffix = '.L' if side.endswith('L') else '.R'
        strut, thigh, shin = (armature.data.bones[f'{prefix}{n}{suffix}'] for n in (1, 2, 3))
        knee = world(shin.head_local)
        down = (world(shin.tail_local) - knee).normalized()
        out = Vector((knee.x, knee.y, 0)).normalized()
        out = (out - down * out.dot(down)).normalized()
        legs[side] = {
            'bones': (strut.name, thigh.name, shin.name),
            'shoulder': world(strut.head_local), 'hip': world(thigh.head_local), 'knee': knee,
            'down': down, 'out': out, 'across': down.cross(out),
        }
    return legs


def add_bones(armature, plates, legs):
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
    # Where each foot meets the floor, under the middle of its sole, for the game to tell when a foot comes down.
    for side, leg in legs.items():
        knee, down = leg['knee'], leg['down']
        contact = knee + down * (-knee.z / down.z)
        bones[f'Foot{side}'] = (leg['bones'][2], contact, contact + down * 0.1)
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
    """Puts the parts in `mesh_object` in place of what it held, each vertex weighted to its bones."""
    bm = parts.bm
    bm.to_mesh(mesh_object.data)
    bm.free()
    mesh_object.vertex_groups.clear()
    groups = {}
    for i, weights in enumerate(parts.bones):
        for name, weight in weights.items():
            if weight > 0:
                groups.setdefault(name, {}).setdefault(weight, []).append(i)
    for name in bone_names:
        mesh_object.vertex_groups.new(name=name)
    for name, by_weight in groups.items():
        group = mesh_object.vertex_groups.get(name) or mesh_object.vertex_groups.new(name=name)
        for weight, indices in by_weight.items():
            group.add(indices, weight, 'REPLACE')


armature = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
bpy.data.objects.remove(bpy.data.objects['QuadShell_Body'])
scale_rig(armature, LEG_SCALE)
body = armature.matrix_world @ armature.data.bones['Body'].head_local
assert abs(body.z - BODY_Z) < 1e-3, f'the loader\'s Body bone stands at {body.z}, not {BODY_Z}'
legs = leg_frames(armature)
parts, plates = build(legs)
crawler = bpy.data.objects['QuadShell_Legs']
inverse = crawler.matrix_world.inverted()
for v in parts.bm.verts:
    v.co = inverse @ v.co
bone_names = [b.name for b in armature.data.bones] + list(add_bones(armature, plates, legs))
attach(parts, crawler, bone_names)
crawler.name = 'ArmouredCrawler'
print('triangles', sum(len(p.vertices) - 2 for p in crawler.data.polygons), 'plates', sorted(plates))
