# U-7's chrome as a machine's armour rather than a muscled body: the hollows between its muscles filled and the muscles
# smoothed away, then laid out in panels, each raised a few millimetres as a plate with a bevelled edge, with a
# near-black gap (`Gap`) along every panel line. Only the body's chrome is changed, never its glass windows, core or
# skull, and every new point is skinned as the surface under it, so the plates bend with the body. Run after joints.py
# on U-7's model (see machine.py).
from math import atan2, cos, degrees, pi, radians, sin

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
# The face, which U-7's build splits into chrome off the head's glass: in front of this depth and below this height.
FACE = {'inFrontOf': -0.019666, 'below': 1.767006}
# The eyes, which glow, and the chrome round them stays as it is so they sit in it as they always have.
EYES = 'Eyes'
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
# (distance, slope), moving by `slope` for each metre out to the side so a row's edge can point at the middle; covers
# the angles round the axis in its `span` (or up to `within`), in degrees either side of the front; and is cut round
# the axis at the angles in `cuts`, mirrored to the other side, a cut being an angle or {'at': angle, 'lean': metres
# round the axis for each metre along it}, so a panel can taper. Only points within `width` of the middle, to the
# side, are panelled. Hollows are filled between the heights in `hollows`, by up to `hollow`.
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
        # The hips: one plate over the front, from the crotch to the waist; over each hip a long plate below a short
        # belt segment; and the seat in two, either side of the spine.
        {'from': 0.905, 'to': 1.035, 'span': (0, 38)},
        {'from': 0.905, 'to': 0.99, 'span': (38, 125)},
        {'from': 0.996, 'to': 1.035, 'span': (38, 125), 'cuts': [80]},
        {'from': 0.905, 'to': 1.035, 'span': (125, 180), 'cuts': [180]},
        # The breastplate, one plate across the chest, its top sweeping up to the shoulders, with a gorget above it.
        {'from': 1.41, 'to': (1.5, 0.38), 'span': (0, 72)},
        {'from': (1.506, 0.38), 'to': 1.565, 'span': (0, 72)},
        # Under each arm, a plate up the side, and over it the top of the shoulder.
        {'from': 1.41, 'to': 1.528, 'span': (72, 118)},
        {'from': 1.534, 'to': 1.565, 'span': (72, 118)},
        # The back, a plate either side of the spine, under a yoke across the shoulders.
        {'from': 1.41, 'to': 1.532, 'span': (118, 180), 'cuts': [180]},
        {'from': 1.538, 'to': 1.565, 'span': (118, 180)},
    ],
}

# The arms, laid out round the left upper arm's line from the shoulder joint, out along x, in its rest pose (held out
# straight): its top is upwards and its front forwards. Over the shoulder, four narrowing lames, each tucked under the
# one before, the first and third split; at the elbow, two ridged rings either side of its bend and plates over its
# back and sides, with an octagonal housing on each side of the hinge, all clear of the crease it folds into; over the
# forearm, long plates down its back and underside between two side plates that taper towards the wrist, and a cuff
# of short segments; and a plate over the back of the hand above five small knuckle plates.
SHOULDER = (0.212, 0.065, 1.455)
ARM = {'origin': SHOULDER, 'up': (1, 0, 0), 'front': (0, 0, 1), 'side': (0, -1, 0), 'hollow': 0.01}
ARMS = [
    {
        **ARM, 'bones': ('clavicle', 'upperarm'), 'smooth': (-0.03, 0.082),
        'hollows': [{'across': 'up', 'from': -0.01, 'to': 0.08}],
        'rows': [
            {'from': -0.012, 'to': 0.012, 'within': 115, 'cuts': [40], 'shingle': (0.6, 1.3)},
            {'from': 0.016, 'to': 0.034, 'within': 105, 'shingle': (0.6, 1.25)},
            {'from': 0.038, 'to': 0.056, 'within': 95, 'cuts': [50], 'shingle': (0.6, 1.2)},
            {'from': 0.06, 'to': 0.076, 'within': 85, 'shingle': (0.6, 1.1)},
        ],
    },
    {
        **ARM, 'front': (0, 1, 0), 'side': (0, 0, 1), 'bones': ('upperarm', 'lowerarm'), 'smooth': (0.175, 0.315),
        'hollows': [{'across': 'up', 'from': 0.18, 'to': 0.31}],
        'rows': [
            {'from': 0.186, 'to': 0.204, 'within': 150},
            {'from': 0.208, 'to': 0.226, 'within': 150},
            {'from': 0.232, 'to': 0.27, 'within': 125, 'cuts': [40]},
            {'from': 0.276, 'to': 0.292, 'within': 150},
            {'from': 0.296, 'to': 0.31, 'within': 150},
        ],
        'housings': [
            {'at': (0.251, 90), 'radius': 0.02, 'sides': 8, 'lift': 1.6},
            {'at': (0.251, -90), 'radius': 0.02, 'sides': 8, 'lift': 1.6},
        ],
    },
    {
        **ARM, 'bones': ('lowerarm', 'hand'), 'smooth': (0.395, 0.497),
        'hollows': [{'across': 'up', 'from': 0.4, 'to': 0.49}],
        'rows': [
            {'from': 0.402, 'to': 0.451, 'cuts': [55, {'at': 125, 'lean': -0.15}]},
            {'from': 0.456, 'to': 0.476, 'cuts': [25, 70, 115, 155]},
        ],
    },
    {
        **ARM, 'bones': ('hand_',), 'smooth': (0.497, 0.56), 'hollows': [],
        'rows': [
            {'from': 0.502, 'to': 0.53, 'within': 65},
            {'from': 0.535, 'to': 0.552, 'within': 70, 'cuts': [14, 42]},
        ],
    },
]


# The legs, laid out round the left thigh's line from the hip joint, downwards: over the thigh, three long panels down
# its outer side, its front, tapering towards the knee, and its back, clear of the inner thigh, which rubs against the
# other as U-7 runs; at
# the knee, a ridged ring above and below it, two lames over the kneecap and an octagonal housing on its outer side,
# clear of its back; and round the ankle, above the boot, two ridged rings, the boot's surface kept as it is.
HIP = (0.114, 0.036, 0.971)
CALF = {'origin': (0.114, 0.036, 0.542), 'up': (0, 0.1126, -0.9936), 'front': (0, -0.9936, -0.1126), 'side': (1, 0, 0)}
LEGS = [
    {
        'origin': HIP, 'up': (0, 0, -1), 'front': (1, 0, 0), 'side': (0, -1, 0), 'bones': ('thigh', 'pelvis'), 'reach': 0.125,
        'smooth': (0.105, 0.38), 'hollow': 0.012, 'hollows': [{'across': 'up', 'from': 0.11, 'to': 0.375}],
        'rows': [
            {'from': 0.114, 'to': 0.37, 'within': 125, 'cuts': [{'at': 50, 'lean': 0.09}]},
        ],
    },
    {
        'origin': HIP, 'up': (0, 0, -1), 'front': (0, -1, 0), 'side': (1, 0, 0), 'bones': ('thigh', 'calf'), 'reach': 0.11,
        'smooth': (0.38, 0.51), 'hollow': 0.01, 'hollows': [{'across': 'up', 'from': 0.38, 'to': 0.505}],
        'rows': [
            {'from': 0.378, 'to': 0.398, 'within': 135},
            {'from': 0.404, 'to': 0.434, 'within': 70, 'shingle': (0.6, 1.3)},
            {'from': 0.439, 'to': 0.468, 'within': 70, 'shingle': (0.6, 1.3)},
            {'from': 0.474, 'to': 0.5, 'within': 135},
        ],
        'housings': [{'at': (0.432, 90), 'radius': 0.022, 'sides': 8, 'lift': 1.6}],
    },
    {
        **CALF, 'bones': ('calf', 'foot'), 'reach': 0.1, 'smooth': (0.376, 0.42), 'rounds': 0, 'hollows': [], 'hollow': 0,
        'rows': [{'from': 0.381, 'to': 0.397}, {'from': 0.402, 'to': 0.417}],
    },
]


def mirror(region):
    """The region on the other side of the body."""
    flip = lambda v: (-v[0], v[1], v[2])
    return {**region, **{k: flip(region[k]) for k in ('origin', 'up', 'front', 'side')}}


# The face as a plain mask: its features smoothed and its hollows filled into clean planes, one smooth plate from the
# chin to the brow and a narrow plate across the brow above it, the line between them the face's only one.
HEAD = {
    'origin': (0, 0, 0), 'up': (0, 0, 1), 'front': (0, -1, 0), 'side': (1, 0, 0), 'bones': ('Head',), 'reach': 0.14,
    'smooth': (1.585, 1.767), 'rounds': 60, 'hollow': 0.012,
    'hollows': [{'across': 'side', 'from': 1.59, 'to': 1.765}, {'across': 'up', 'from': 1.59, 'to': 1.765}],
    'rows': [
        {'from': 1.6, 'to': 1.716, 'within': 85},
        {'from': 1.722, 'to': 1.752, 'within': 75},
    ],
}

REGIONS = (TORSO, *ARMS, *map(mirror, ARMS), *LEGS, *map(mirror, LEGS), HEAD)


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
    centre = face.calc_center_median()
    in_face = centre.y < FACE['inFrontOf'] and centre.z < FACE['below']
    if bone and bone.startswith(WINDOW_BONES) and not in_face:
        return True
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


def angles_of(row):
    """The angles round the axis, either side of the front, that a row covers: its `span`, or up to its `within`."""
    return row.get('span', (0, row.get('within', 180)))


def in_angles(row, at):
    low, high = angles_of(row)
    return low <= abs(at['around']) < high


def in_row(row, at):
    return beyond(row['from'], at) >= 0 and beyond(row['to'], at) < 0 and in_angles(row, at)


def cuts_of(row):
    """A row's cuts, and the edges of the angles it covers, mirrored to the other side, each as (angle, lean, height):
    a cut that leans moves round the axis by `lean` metres for each metre along it from the row's start."""
    cuts = [c if isinstance(c, dict) else {'at': c} for c in row.get('cuts', [])]
    cuts += [{'at': a} for a in angles_of(row) if 0 < a < 180]
    start = bound_of(row['from'])[0]
    mirrored = {}
    for cut in cuts:
        a, lean = cut['at'], cut.get('lean', 0)
        for angle, tilt in ((a, lean), (-a, -lean)):
            mirrored[(180 if abs(angle) == 180 else angle + 0.0, tilt + 0.0)] = start
    return [(a, lean, h) for (a, lean), h in sorted(mirrored.items())]


def housing_of(frame, housing, verts):
    """A housing's outline, a regular polygon `radius` across from its middle to each corner, on the surface of the
    region's `verts` at `at` (a distance along the axis and an angle round it), each side flat."""
    h, a = housing['at']
    o, u = frame['origin'], frame['up']
    out = frame['front'] * cos(radians(a)) + frame['side'] * sin(radians(a))
    along = frame['side'] * cos(radians(a)) - frame['front'] * sin(radians(a))
    reach = sorted(
        (v.co - o).dot(out) for v in verts
        if abs((v.co - o).dot(u) - h) < 0.01 and (v.co - o - u * (v.co - o).dot(u)).normalized().dot(out) > 0.95
    )
    middle = o + u * h + out * (reach[len(reach) // 2] if reach else 0)
    sides = housing['sides']
    corners = [
        middle + (u * cos(t) + along * sin(t)) * housing['radius']
        for t in (2 * pi * (k + 0.5) / sides for k in range(sides))
    ]
    return {'middle': middle, 'out': out, 'u': u, 'along': along, 'corners': corners, 'housing': housing}


def in_housing(outline, p, margin=0.0):
    q = p - outline['middle']
    if q.dot(outline['out']) < -0.03 or q.length > outline['housing']['radius'] * 2:
        return False
    flat = Vector((q.dot(outline['u']), q.dot(outline['along'])))
    sides = outline['housing']['sides']
    apothem = outline['housing']['radius'] * cos(pi / sides)
    return all(
        flat.dot(Vector((cos(2 * pi * k / sides), sin(2 * pi * k / sides)))) < apothem + margin for k in range(sides)
    )


def lines_of(region, verts):
    """Every panel line as a plane (a point and a unit normal) and where on it the line runs (`on`, given a point and
    where it lies round the region's axis)."""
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
                    'on': lambda p, at, sign=sign, row=row: (
                        within(at) and at['side'] * sign >= 0 and in_angles(row, at)
                    ),
                })
        for a, lean, start in cuts_of(row):
            normal = s * cos(radians(a)) - f * sin(radians(a)) - u * lean
            lines.append({
                'point': o + u * start, 'normal': normal.normalized(),
                'on': lambda p, at, row=row, a=a: within(at) and _row_span(row, at) and _towards(at, a),
            })
    if width:
        for sign in (1, -1):
            lines.append({
                'point': o + s * width * sign, 'normal': s,
                'on': lambda p, at: any(in_row(row, at) for row in region['rows']),
            })
    for housing in region.get('housings', []):
        outline = housing_of(frame, housing, verts)
        corners = outline['corners']
        for k, start in enumerate(corners):
            end = corners[(k + 1) % len(corners)]
            edge = end - start
            lines.append({
                'point': start, 'normal': edge.cross(outline['out']).normalized(),
                'on': lambda p, at, start=start, edge=edge, outline=outline: (
                    -0.15 < (p - start).dot(edge) / edge.length_squared < 1.15
                    and (p - outline['middle']).dot(outline['out']) > -0.03
                    and (p - outline['middle']).length < outline['housing']['radius'] * 2
                ),
            })
        region.setdefault('_outlines', []).append(outline)
    return lines


def _row_span(row, at):
    return beyond(row['from'], at) >= 0 and beyond(row['to'], at) < 0


def _towards(at, a):
    turn = (at['around'] - a + 180) % 360 - 180
    return abs(turn) < 90


def distance_to_lines(lines, frame, p):
    at = place(frame, p)
    return min((abs((p - line['point']).dot(line['normal'])) for line in lines if line['on'](p, at)), default=float('inf'))


def housing_at(region, p, margin=0.0):
    return next((o for o in region.get('_outlines', []) if in_housing(o, p, margin)), None)


def panelled(region, frame, p):
    at = place(frame, p)
    width = region.get('width')
    in_rows = (not width or abs(at['side']) <= width) and any(in_row(row, at) for row in region['rows'])
    return in_rows or housing_at(region, p, PLATE['gap'] + PLATE['bevel']) is not None


def lift_at(region, frame, p):
    """How far the plate at `p` rises, as a share of a plate's lift: a housing's own, or its row's, which rises from
    `shingle[0]` at the row's start to `shingle[1]` at its end, so each lame looks tucked under the one before."""
    outline = housing_at(region, p)
    if outline:
        return outline['housing'].get('lift', 1)
    at = place(frame, p)
    for row in region['rows']:
        if in_row(row, at):
            start, end = row.get('shingle', (1, 1))
            span = bound_of(row['to'])[0] - bound_of(row['from'])[0]
            t = min(max(beyond(row['from'], at) / span, 0), 1) if span else 0
            return row.get('lift', 1) * (start + (end - start) * t)
    return 1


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
    lines = lines_of(region, list({v for f in chrome(bm) for v in f.verts}))
    for line in lines:
        for offset in (-reach, -PLATE['gap'], PLATE['gap'], reach):
            plane = line['point'] + line['normal'] * offset
            near = lambda f: (
                abs((f.calc_center_median() - plane).dot(line['normal'])) < 0.05
                and line['on'](f.calc_center_median(), place(frame, f.calc_center_median()))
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
        v.co += normals[v] * PLATE['lift'] * rise * lift_at(region, frame, v.co)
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

    kept = [v.co for f in bm.faces if kept_glass(f, deform, names, glass_index) for v in f.verts]
    eyes = bpy.data.objects[EYES]
    kept += [eyes.matrix_world @ v.co for v in eyes.data.vertices if (eyes.matrix_world @ v.co).z > 1]
    glass = KDTree(len(kept))
    for i, co in enumerate(kept):
        glass.insert(co, i)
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
        width = region.get('width')

        def in_region(f):
            at = place(frame, f.calc_center_median())
            bone = dominant(f, deform, names)
            return (
                low < at['h'] < high and (not width or abs(at['side']) < width + MARGIN)
                and bone not in region.get('skip', ()) and bone.startswith(region.get('bones', ''))
                and ((f.calc_center_median() - frame['origin']) - frame['up'] * at['h']).length < region.get('reach', 1)
            )

        faces = [f for f in chrome(bm) if not f[smoothed_layer] and in_region(f)]
        verts = list({v for f in faces for v in f.verts})
        fill_hollows(verts, frame, region['hollows'], region['hollow'], fade)
        smooth(bm, verts, fade, **{**SMOOTH, 'rounds': region.get('rounds', SMOOTH['rounds'])})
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
