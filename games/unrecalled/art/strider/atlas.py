# Panels of the mech pack's shared texture, by what they show, so new geometry is painted from the same atlas as the
# pack's own mechs: each face is mapped onto one whole panel, its inked edges and rust included.
import math

from mathutils import Vector

SIZE = 2048

# Each panel as x0, y0, x1, y1 in pixels of the 2048 px texture, from its top left corner.
PANELS = {
    'dark': (520, 640, 770, 900),
    'dark-big': (1188, 1608, 1520, 2020),
    'dark-framed': (1858, 402, 1992, 658),
    'dark-strip': (1519, 95, 1599, 500),
    'dark-small': (1889, 1034, 1979, 1174),
    'grey': (205, 580, 500, 700),
    'grey-strip': (205, 485, 475, 575),
    'grey-seams': (470, 1030, 625, 1232),
    'grey-small': (668, 352, 748, 455),
    'chevron': (208, 795, 498, 908),
    'number': (585, 1290, 835, 1770),
    'white': (880, 780, 1020, 1180),
    'white-tiles': (635, 1028, 835, 1235),
    'white-framed': (1579, 1069, 1789, 1239),
    'orange': (790, 285, 965, 720),
    'orange-rust': (1304, 170, 1504, 600),
    'orange-chevron': (1464, 590, 1664, 1020),
    'orange-hazard': (1130, 1030, 1310, 1300),
    'orange-square': (395, 1296, 528, 1432),
    'orange-ribs': (1894, 1519, 2009, 2020),
    'hazard': (38, 840, 160, 1080),
    'vent': (0, 0, 145, 240),
    'recess': (55, 330, 140, 690),
    'lens': (200, 195, 470, 475),
    'eye': (1184, 1314, 1344, 1494),
    'rings': (1814, 1030, 1874, 2010),
    'edge': (172, 706, 196, 760),
}


def uv(panel, s, t):
    """A point of a panel, s and t from 0 to 1 across it and up it, as a texture coordinate."""
    x0, y0, x1, y1 = PANELS[panel]
    return ((x0 + s * (x1 - x0)) / SIZE, 1 - (y1 - t * (y1 - y0)) / SIZE)


def face_axes(normal):
    """Across and up a face as seen from outside it, with up the world's up wherever the face isn't flat."""
    if abs(normal.z) > 0.7:
        across = Vector((1, 0, 0)) if normal.z > 0 else Vector((-1, 0, 0))
        up = normal.cross(across)
        return across, up.normalized()
    across = Vector((0, 0, 1)).cross(normal).normalized()
    return across, normal.cross(across).normalized()


def paint_flat(face, layer, panel, turn=0):
    """Maps a face onto a whole panel, stretched to fit, turned by quarter turns."""
    across, up = face_axes(face.normal)
    points = [(v.co.dot(across), v.co.dot(up)) for v in face.verts]
    s0, s1 = min(p[0] for p in points), max(p[0] for p in points)
    t0, t1 = min(p[1] for p in points), max(p[1] for p in points)
    for loop, (s, t) in zip(face.loops, points):
        s, t = (s - s0) / max(s1 - s0, 1e-6), (t - t0) / max(t1 - t0, 1e-6)
        for _ in range(turn % 4):
            s, t = t, 1 - s
        loop[layer].uv = uv(panel, s, t)


def paint_wrapped(face, layer, panel, axis, centre, length):
    """Maps a face of a cylinder round `axis` onto a panel: round the cylinder across it, along the axis up it."""
    ref = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
    a = axis.cross(ref).normalized()
    b = axis.cross(a)
    mid = sum((v.co for v in face.verts), Vector()) / len(face.verts)
    mid_angle = math.atan2((mid - centre).dot(b), (mid - centre).dot(a))
    for loop in face.loops:
        d = loop.vert.co - centre
        angle = math.atan2(d.dot(b), d.dot(a))
        # Keeps a face's corners on the same side of the seam.
        while angle - mid_angle > math.pi:
            angle -= 2 * math.pi
        while angle - mid_angle < -math.pi:
            angle += 2 * math.pi
        s = (angle + math.pi) / (2 * math.pi)
        t = d.dot(axis) / length + 0.5
        loop[layer].uv = uv(panel, min(max(s, 0), 1), min(max(t, 0), 1))
