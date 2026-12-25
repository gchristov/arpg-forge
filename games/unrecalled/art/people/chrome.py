# U-7's chrome as a machine's armour rather than a muscled body: the hollows between its muscles filled and the muscles
# smoothed away, then laid out in panels, each raised a few millimetres as a plate with a bevelled edge, with a
# near-black gap (`Gap`) along every panel line. Only the body's chrome is changed, never its glass windows, core or
# skull, and every new point is skinned as the surface under it, so the plates bend with the body. Run after joints.py
# on U-7's model (see machine.py).
from math import atan2, cos, degrees, radians, sin

import bmesh
import bpy
import numpy
from mathutils import Vector
from mathutils.geometry import convex_hull_2d, intersect_line_line_2d
from mathutils.kdtree import KDTree

BODY = 'SuperHero_Male'
GLASS = 'MI_Superhero_Male'
METAL = 'Metal'
GAP = 'Gap'
# The glass left as windows: whole faces carried by one of these bones alone (see joints.py).
WINDOW_BONES = ('upperarm_', 'lowerarm_', 'calf_', 'Head')
# The core's glass, round the spine between the chest's chrome and the hips'.
CORE = {'bones': ('spine_01', 'spine_02', 'spine_03'), 'below': 1.38552, 'within': 0.25}
# How close, in metres, chrome may be changed to the glass, so the edge where they meet, and its studded seam, stay,
# and over how far beyond that the changes ease in.
CLEAR = 0.012
FADE = 0.012
# How far beyond its panels a region is smoothed, so their outer edges are cut cleanly.
MARGIN = 0.02
# How far plates rise from the body (`lift`), how wide each one's bevelled edge is (`bevel`), and how wide the gap is
# on each side of a panel line (`gap`), in metres.
PLATE = {'lift': 0.005, 'bevel': 0.0025, 'gap': 0.002}
# Muscle smoothed away: rounds of Taubin smoothing, each a step of `grow` towards its neighbours' middle then `shrink`
# back, so the body keeps its size.
SMOOTH = {'rounds': 150, 'grow': 0.5, 'shrink': -0.53}

# Each region's panels are laid out round an axis through `origin` along `up`, `front` being where `around` is 0 and
# `side` where it's 90 degrees. Each row runs between two distances along the axis, a distance being a number or
# (distance, slope), moving by `slope` for each metre out to the side so a row's edge can point at the middle; and is
# cut round the axis at the angles in `cuts`, in degrees, mirrored to the other side. Only points within `width` of
# the middle, to the side, are panelled. Hollows are filled between the heights in `hollows`, by up to `hollow`.
TORSO = {
    'origin': (0, 0.02, 0),
    'up': (0, 0, 1),
    'front': (0, -1, 0),
    'side': (1, 0, 0),
    'width': 0.18,
    'skip': ('Head',),
    'smooth': (0.86, 1.575),
    'hollows': [
        {'across': 'up', 'from': 0.88, 'to': 1.06},
        {'across': 'up', 'from': 1.38, 'to': 1.52},
        {'across': 'side', 'from': 1.38, 'to': 1.545},
    ],
    'hollow': 0.015,
    'rows': [
        # Hips: a front plate, plates over each hip, and over the seat.
        {'from': 0.905, 'to': 0.975, 'cuts': [22, 70, 115, 160]},
        # A belt round the waist, in short segments.
        {'from': 0.975, 'to': 1.035, 'cuts': [0, 30, 60, 90, 120, 150]},
        # Under the chest: short segments in front, and the back in panels either side of the spine.
        {'from': 1.41, 'to': (1.45, 0.25), 'cuts': [0, 20, 42, 66, 100, 140, 166]},
        # The chest: a plate down the breastbone and one over each side, its foot angled, and the upper back.
        {'from': (1.45, 0.25), 'to': 1.53, 'cuts': [12, 66, 100, 140, 166]},
        # The collar and the tops of the shoulders.
        {'from': 1.53, 'to': 1.565, 'cuts': [28, 75, 115, 158]},
    ],
}

REGIONS = (TORSO,)


def dominant(face, deform, names):
    weights = {}
    for v in face.verts:
        for g, w in v[deform].items():
            weights[g] = weights.get(g, 0) + w
    return names[max(weights, key=weights.get)] if weights else ''


def rigid_bone(face, deform, names):
    bones = set()
    for v in face.verts:
        groups = [(g, w) for g, w in v[deform].items() if w > 1e-4]
        if len(groups) != 1 or groups[0][1] < 0.999:
            return None
        bones.add(names[groups[0][0]])
    return bones.pop() if len(bones) == 1 else None


def kept_glass(face, deform, names, glass_index):
    if face.material_index != glass_index:
        return False
    bone = rigid_bone(face, deform, names)
    if bone and bone.startswith(WINDOW_BONES):
        return True
    centre = face.calc_center_median()
    return (
        centre.z < CORE['below'] and abs(centre.x) < CORE['within']
        and dominant(face, deform, names) in CORE['bones']
    )


def weld(bm, verts, deform):
    """Joins points split only to carry the skin's texture seams, so smoothing can't pull them apart."""
    places = {}
    target = {}
    for v in verts:
        key = (tuple(round(c, 5) for c in v.co), tuple(sorted((g, round(w, 3)) for g, w in v[deform].items())))
        if key in places:
            target[v] = places[key]
        else:
            places[key] = v
    bmesh.ops.weld_verts(bm, targetmap=target)


def smooth(bm, verts, fade, rounds, grow, shrink):
    """Taubin smoothing of `verts`, each moved by `fade(v)` of its step, the rest of the mesh holding still."""
    bm.verts.index_update()
    points = numpy.array([v.co for v in bm.verts])
    edges = numpy.array([(e.verts[0].index, e.verts[1].index) for e in bm.edges])
    degree = numpy.bincount(edges.ravel(), minlength=len(points))[:, None].clip(1)
    moving = numpy.array([v.index for v in verts])
    share = numpy.array([fade(v) for v in verts])[:, None]
    for _ in range(rounds):
        for step in (grow, shrink):
            sums = numpy.zeros_like(points)
            numpy.add.at(sums, edges[:, 0], points[edges[:, 1]])
            numpy.add.at(sums, edges[:, 1], points[edges[:, 0]])
            points[moving] += (sums[moving] / degree[moving] - points[moving]) * step * share
    for v in verts:
        v.co = points[v.index]


def fill_hollows(verts, frame, hollows, reach, fade):
    """Fills the hollows between muscles: each point moved out, by up to `reach`, to the outline round its slice of the
    body, as a breastplate spans the hollow between the chest's muscles; `fade(v)` eases it off. Each of `hollows`
    slices the points between two distances along the axis across the axis `across` (`up` or `side`)."""
    step = 0.005
    for hollow in hollows:
        across = frame[hollow['across']]
        flat_axes = (frame['side'], frame['front']) if hollow['across'] == 'up' else (frame['front'], frame['up'])
        flat = lambda v: Vector(tuple(axis.dot(v.co - frame['origin']) for axis in flat_axes))
        inside = [v for v in verts if hollow['from'] <= frame['up'].dot(v.co - frame['origin']) <= hollow['to']]
        if not inside:
            continue
        sliced = [across.dot(v.co - frame['origin']) for v in inside]
        for at in range(round(min(sliced) / step), round(max(sliced) / step) + 1):
            slice_ = [v for v, x in zip(inside, sliced) if abs(x - at * step) <= 0.01]
            moved = [v for v, x in zip(inside, sliced) if abs(x - at * step) <= step / 2]
            if len(slice_) < 3 or not moved:
                continue
            points = [flat(v) for v in slice_]
            hull = [points[i] for i in convex_hull_2d(points)]
            middle = sum(hull, Vector((0, 0))) / len(hull)
            for v in moved:
                out = flat(v) - middle
                if out.length < 1e-6:
                    continue
                hits = [
                    (hit - middle).length for a, b in zip(hull, hull[1:] + hull[:1])
                    if (hit := intersect_line_line_2d(middle, middle + out.normalized() * 2, a, b)) is not None
                ]
                move = min(max(max(hits, default=out.length) - out.length, 0), reach) * fade(v)
                direction = out.normalized()
                v.co += (flat_axes[0] * direction.x + flat_axes[1] * direction.y) * move


def frame_of(region):
    return {k: Vector(region[k]) for k in ('origin', 'up', 'front', 'side')}


def place(frame, p):
    """Where `p` lies round the frame: how far along its axis, how far to the side, and at what angle round it."""
    q = p - frame['origin']
    return {
        'h': frame['up'].dot(q),
        'side': frame['side'].dot(q),
        'around': degrees(atan2(frame['side'].dot(q), frame['front'].dot(q))),
    }


def bound_of(bound):
    return bound if isinstance(bound, tuple) else (bound, 0.0)


def beyond(bound, at):
    """How far past a row's edge `at` lies, in metres along the axis, below zero before it."""
    h, slope = bound_of(bound)
    return at['h'] - h - slope * abs(at['side'])


def in_row(row, at):
    return beyond(row['from'], at) >= 0 and beyond(row['to'], at) < 0


def mirrored(cuts):
    return sorted({a for c in cuts for a in (c, -c) if abs(a) != 180} | ({180} if 180 in cuts else set()))


def lines_of(region):
    """Every panel line as a plane (a point and a unit normal) and where on it the line runs."""
    frame = frame_of(region)
    o, u, f, s = frame['origin'], frame['up'], frame['front'], frame['side']
    width = region.get('width')
    within = (lambda at: abs(at['side']) < width) if width else (lambda at: True)
    lines = []
    for row in region['rows']:
        for bound in (row['from'], row['to']):
            h, slope = bound_of(bound)
            for sign in ((1, -1) if slope else (0,)):
                normal = u - s * slope * sign
                length = normal.length
                lines.append({
                    'point': o + u * h, 'normal': normal / length,
                    'on': lambda at, sign=sign: within(at) and at['side'] * sign >= 0,
                })
        for a in mirrored(row['cuts']):
            lines.append({
                'point': o, 'normal': s * cos(radians(a)) - f * sin(radians(a)),
                'on': lambda at, row=row, a=a: within(at) and in_row(row, at) and _towards(at, a),
            })
    if width:
        for sign in (1, -1):
            lines.append({
                'point': o + s * width * sign, 'normal': s,
                'on': lambda at: any(in_row(row, at) for row in region['rows']),
            })
    return lines


def _towards(at, a):
    turn = (at['around'] - a + 180) % 360 - 180
    return abs(turn) < 90


def distance_to_lines(lines, frame, p):
    at = place(frame, p)
    return min((abs((p - line['point']).dot(line['normal'])) for line in lines if line['on'](at)), default=float('inf'))


def panelled(region, frame, p):
    at = place(frame, p)
    width = region.get('width')
    return (not width or abs(at['side']) <= width) and any(in_row(row, at) for row in region['rows'])


def bisect(bm, faces, at, normal):
    if not faces:
        return
    geom = [*faces, *{e for f in faces for e in f.edges}, *{v for f in faces for v in f.verts}]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=at, plane_no=normal)


def armour(bm, region, chrome, metal_index, gap_index, kinds):
    """Cuts the region's chrome along both sides of every panel line, at the gap's edge and the bevel's, then raises
    the plates between them: the gap stays on the surface, the bevel slopes up to the plate."""
    frame = frame_of(region)
    reach = PLATE['gap'] + PLATE['bevel']
    lines = lines_of(region)
    for line in lines:
        for offset in (-reach, -PLATE['gap'], PLATE['gap'], reach):
            plane = line['point'] + line['normal'] * offset
            near = lambda f: (
                abs((f.calc_center_median() - plane).dot(line['normal'])) < 0.05
                and line['on'](place(frame, f.calc_center_median()))
            )
            bisect(bm, [f for f in chrome(bm) if near(f)], plane, line['normal'])
    faces = [f for f in chrome(bm) if panelled(region, frame, f.calc_center_median())]
    inside = set(faces)
    for f in faces:
        f.normal_update()
    normals = {v: v.normal.copy() for f in faces for v in f.verts}
    for v in list(normals):
        if any(f not in inside for f in v.link_faces):
            continue
        d = distance_to_lines(lines, frame, v.co)
        rise = min(max((d - PLATE['gap']) / PLATE['bevel'], 0), 1)
        v.co += normals[v] * PLATE['lift'] * rise
    for f in faces:
        d = distance_to_lines(lines, frame, f.calc_center_median())
        if d < PLATE['gap']:
            f.material_index = gap_index
            kinds[f] = 'gap'
        else:
            f.material_index = metal_index
            kinds[f] = 'bevel' if d < reach else 'plate'


def set_normals(mesh, kinds_by_index, original):
    """The plates' own normals, smooth across each kind of face and sharp where they meet; the rest keeps its own."""
    sums = {}
    for p in mesh.polygons:
        kind = kinds_by_index.get(p.index)
        if kind not in (None, 'bevel'):
            for v in p.vertices:
                sums[(kind, v)] = sums.get((kind, v), Vector()) + p.normal * p.area
    normals = []
    for p in mesh.polygons:
        kind = kinds_by_index.get(p.index)
        for li in p.loop_indices:
            if kind is None:
                normals.append(original[li])
            elif kind == 'bevel':
                normals.append(p.normal.copy())
            else:
                normals.append(sums[(kind, mesh.loops[li].vertex_index)].normalized())
    mesh.normals_split_custom_set(normals)


def main():
    body = bpy.data.objects[BODY]
    mesh = body.data
    mesh.calc_normals_split()
    for axis, name in enumerate(('_nx', '_ny', '_nz')):
        layer = mesh.attributes.new(name, 'FLOAT', 'CORNER')
        layer.data.foreach_set('value', [loop.normal[axis] for loop in mesh.loops])
    glass_index = mesh.materials.find(GLASS)
    metal_index = mesh.materials.find(METAL)
    gap = bpy.data.materials[GLASS].copy()
    gap.name = GAP
    mesh.materials.append(gap)
    gap_index = len(mesh.materials) - 1
    names = {g.index: g.name for g in body.vertex_groups}

    bm = bmesh.new()
    bm.from_mesh(mesh)
    deform = bm.verts.layers.deform.active
    smoothed_layer = bm.faces.layers.int.new('_smoothed')
    skin = [f for f in bm.faces if f.material_index in (glass_index, metal_index)]
    weld(bm, list({v for f in skin for v in f.verts}), deform)

    kept = [f for f in bm.faces if kept_glass(f, deform, names, glass_index)]
    glass = KDTree(sum(len(f.verts) for f in kept))
    for i, v in enumerate(v for f in kept for v in f.verts):
        glass.insert(v.co, i)
    glass.balance()
    clear = lambda v: glass.find(v.co)[2] > CLEAR
    fade = lambda v: min(1, max(0, (glass.find(v.co)[2] - CLEAR) / FADE))
    chrome = lambda bm: [
        f for f in bm.faces
        if f.material_index in (glass_index, metal_index) and all(clear(v) for v in f.verts)
        and not kept_glass(f, deform, names, glass_index)
    ]

    kinds = {}
    for number, region in enumerate(REGIONS, 1):
        frame = frame_of(region)
        low, high = region['smooth']
        skipped = lambda f: dominant(f, deform, names) in region['skip']
        width = region.get('width')

        def in_region(f):
            at = place(frame, f.calc_center_median())
            return low < at['h'] < high and (not width or abs(at['side']) < width + MARGIN) and not skipped(f)

        faces = [f for f in chrome(bm) if in_region(f)]
        verts = list({v for f in faces for v in f.verts})
        fill_hollows(verts, frame, region['hollows'], region['hollow'], fade)
        smooth(bm, verts, fade, **SMOOTH)
        for f in faces:
            f[smoothed_layer] = number
        chrome_here = lambda bm: [f for f in bm.faces if f[smoothed_layer] == number]
        armour(bm, region, chrome_here, metal_index, gap_index, kinds)
    for f in bm.faces:
        if f[smoothed_layer] and f not in kinds:
            kinds[f] = 'smooth'
    bm.faces.index_update()
    kinds_by_index = {f.index: kind for f, kind in kinds.items() if f.is_valid}
    bm.to_mesh(mesh)
    bm.free()

    stored = [mesh.attributes[n] for n in ('_nx', '_ny', '_nz')]
    original = [Vector((stored[0].data[i].value, stored[1].data[i].value, stored[2].data[i].value)) for i in range(len(mesh.loops))]
    for layer in stored:
        mesh.attributes.remove(layer)
    mesh.attributes.remove(mesh.attributes['_smoothed'])
    set_normals(mesh, kinds_by_index, original)
