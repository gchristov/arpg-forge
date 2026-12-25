# U-7's arms as a machine's rather than rubber: the glass of each upper arm and forearm is a rigid shell carried by its
# one bone, its open ends turned in to a rounded rim, with a gap at the shoulder and at the elbow so the shells clear
# each other as the arm moves. Run on U-7's model by tools/blender/run-script.py (see make.sh).
import bmesh
import bpy
from math import cos, radians, sin
from mathutils import Vector

BODY = 'SuperHero_Male'
SIDES = ('l', 'r')

# Directions in the model's rest pose (a T-pose), in Blender's axes: z up, the model facing -y.
UP = Vector((0, 0, 1))
DOWN = -UP
FORWARD = Vector((0, -1, 0))

# How far from the arm's line, in metres, skin counts as the arm's rather than the chest's.
ARM_REACH = 0.1
# Bones that move the hand: skin they mostly move stays with the body and bends at the wrist as before.
HAND = ('hand', 'index', 'middle', 'ring', 'pinky', 'thumb')

# The shoulder's gap, along the upper arm from where it turns: the shoulder's own glass ends at `end`, and the upper
# arm's shell starts at `start`, further out on its underside, which closes as the arm comes down.
SHOULDER = {'end': 0.045, 'start': 0.08, 'tilt': radians(30), 'toward': DOWN}
# The elbow's gap: each shell stops `gap` short of where it turns, and far shorter on the front, where the animations
# fold the forearm (turning it up or down a little as they do), so the shells clear each other as it folds.
ELBOW = {'gap': 0.012, 'tilt': radians(65), 'toward': FORWARD}
# Each open end turns in to a lip `depth` deep, its edge rounded `round` across in `segments` steps.
RIM = {'depth': 0.004, 'round': 0.0015, 'segments': 2}
# How near a cut, in metres, an edge lies to be one of a piece's open ends.
ON_CUT = 1e-4
# Pieces of each arm, in order out from the body; the gaps between them are cut away.
PIECES = ('shoulder', 'upperarm', 'lowerarm')
CUTS = ('shoulder end', 'upper start', 'upper end', 'fore start')
# The cuts that end each piece.
ENDS = {'shoulder': ('shoulder end',), 'upperarm': ('upper start', 'upper end'), 'lowerarm': ('fore start',)}


def cut(at, out, toward, tilt):
    """Where a piece ends: square across it through `at`, facing `out` of it, and also, on the side toward `toward`,
    turned back `tilt` from there, notching that side. The piece lies behind both."""
    across = (toward - out * toward.dot(out)).normalized()
    return [
        {'at': at, 'normal': out.normalized()},
        {'at': at, 'normal': (out * cos(tilt) + across * sin(tilt)).normalized()},
    ]


def beyond(end, point):
    """How far `point` lies beyond the end of a piece: below zero behind it."""
    return max((point - plane['at']).dot(plane['normal']) for plane in end)


def arm_of(armature, side):
    head = lambda name: armature.matrix_world @ armature.data.bones[f'{name}_{side}'].head_local
    shoulder, elbow, wrist = head('upperarm'), head('lowerarm'), head('hand')
    upper, fore = (elbow - shoulder).normalized(), (wrist - elbow).normalized()
    return {
        'side': side, 'shoulder': shoulder, 'elbow': elbow, 'wrist': wrist,
        'shoulder end': cut(shoulder + upper * SHOULDER['end'], upper, SHOULDER['toward'], 0),
        'upper start': cut(shoulder + upper * SHOULDER['start'], -upper, SHOULDER['toward'], SHOULDER['tilt']),
        'upper end': cut(elbow - upper * ELBOW['gap'], upper, ELBOW['toward'], ELBOW['tilt']),
        'fore start': cut(elbow + fore * ELBOW['gap'], -fore, ELBOW['toward'], ELBOW['tilt']),
    }


def piece_of(arm, centre):
    """Which piece of the arm a point lies in, or 'gap' in a gap between two, or None off the arm."""
    direction = (arm['wrist'] - arm['shoulder']).normalized()
    along = (centre - arm['shoulder']).dot(direction)
    if along < 0 or (centre - arm['shoulder'] - direction * along).length > ARM_REACH:
        return None
    if beyond(arm['shoulder end'], centre) < 0:
        return 'shoulder'
    if beyond(arm['upper start'], centre) > 0:
        return 'gap'
    if beyond(arm['upper end'], centre) < 0:
        return 'upperarm'
    if beyond(arm['fore start'], centre) > 0:
        return 'gap'
    return 'lowerarm'


def cut_arms(body, arms):
    """Cuts the body's arms along their gaps, drops the gaps, and marks which piece of which arm each face is in (0 for
    the body's own, such as the hands, which bend at the wrist as before)."""
    hand = {g.index for g in body.vertex_groups if g.name.startswith(HAND)}
    bm = bmesh.new()
    bm.from_mesh(body.data)
    deform = bm.verts.layers.deform.active
    mark = bm.faces.layers.int.new('piece')

    def piece(arm, face):
        moved_by_hand = sum(w for v in face.verts for g, w in v[deform].items() if g in hand) / len(face.verts)
        return None if moved_by_hand > 0.5 else piece_of(arm, face.calc_center_median())

    for arm in arms:
        for plane in (plane for name in CUTS for plane in arm[name]):
            faces = [f for f in bm.faces if piece(arm, f)]
            geom = [*faces, *{e for f in faces for e in f.edges}, *{v for f in faces for v in f.verts}]
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=plane['at'], plane_no=plane['normal'])
    gaps = []
    for f in bm.faces:
        for i, arm in enumerate(arms):
            p = piece(arm, f)
            if p == 'gap':
                gaps.append(f)
            elif p:
                f[mark] = 1 + i * len(PIECES) + PIECES.index(p)
    bmesh.ops.delete(bm, geom=gaps, context='FACES')
    bm.to_mesh(body.data)
    bm.free()


def keep_only(obj, code):
    """Leaves only the faces of `obj` marked `code`."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    mark = bm.faces.layers.int['piece']
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[mark] != code], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()


def make_rigid(bm, obj, bone):
    """Hangs every point of the piece off `bone` alone, so it moves as one rigid part."""
    deform = bm.verts.layers.deform.active
    group = obj.vertex_groups[bone].index
    for v in bm.verts:
        v[deform].clear()
        v[deform][group] = 1.0


def add_rims(bm, arm, ends, line):
    """Turns each open end of the piece along the `ends` cuts in to a lip, toward the arm's `line`, and rounds its
    edge."""
    start, end = line
    direction = (end - start).normalized()
    open_ends = [
        e for e in bm.edges
        if e.is_boundary and any(all(abs(beyond(arm[name], v.co)) < ON_CUT for v in e.verts) for name in ends)
    ]
    end_of = {v: next(arm[n] for n in ends if abs(beyond(arm[n], v.co)) < ON_CUT) for e in open_ends for v in e.verts}
    made = bmesh.ops.extrude_edge_only(bm, edges=open_ends)
    new_verts = [g for g in made['geom'] if isinstance(g, bmesh.types.BMVert)]
    for v in new_verts:
        source = next(e.other_vert(v) for e in v.link_edges if e.other_vert(v) in end_of)
        # Along the face of the cut it lies on, so the lip is as deep all round.
        normal = max(end_of[source], key=lambda plane: (source.co - plane['at']).dot(plane['normal']))['normal']
        inward = start + direction * (v.co - start).dot(direction) - v.co
        inward -= normal * inward.dot(normal)
        v.co += inward.normalized() * RIM['depth']
    bmesh.ops.bevel(
        bm, geom=[*open_ends, *{v for e in open_ends for v in e.verts}], offset=RIM['round'], offset_type='OFFSET',
        segments=RIM['segments'], profile=0.5, affect='EDGES', clamp_overlap=True,
    )


def finish_piece(obj, arm, piece):
    """Makes a piece of an arm whole on its own: joins its corners split along the texture's seams, so its edges run
    unbroken, hangs it off its bone unless it's the shoulder's own glass (which bends as before), and rims its open
    ends."""
    bpy.context.view_layer.objects.active = obj
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    side = arm['side']
    if piece != 'shoulder':
        make_rigid(bm, obj, f'{piece}_{side}')
    line = (arm['elbow'], arm['wrist']) if piece == 'lowerarm' else (arm['shoulder'], arm['elbow'])
    add_rims(bm, arm, ENDS[piece], line)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.use_auto_smooth = True
    obj.data.auto_smooth_angle = radians(50)


def main():
    armature = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    body = bpy.data.objects[BODY]
    arms = [arm_of(armature, side) for side in SIDES]
    cut_arms(body, arms)
    parts = []
    for i, arm in enumerate(arms):
        for k, piece in enumerate(PIECES):
            obj = body.copy()
            obj.data = body.data.copy()
            obj.name = f'{BODY}.{piece}_{arm["side"]}'
            body.users_collection[0].objects.link(obj)
            keep_only(obj, 1 + i * len(PIECES) + k)
            finish_piece(obj, arm, piece)
            parts.append(obj)
    keep_only(body, 0)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in [body, *parts]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    body.data.attributes.remove(body.data.attributes['piece'])


main()
