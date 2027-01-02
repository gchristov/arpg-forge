# Panels of the Sci-Fi Essentials Kit's enemy texture (T_Enemies), by what they show, so new geometry is painted from
# the same atlas as the kit's own machines: each face is mapped onto one whole panel, its inked edges included.
import math

from mathutils import Vector

SIZE = 2048

# Each panel as x0, y0, x1, y1 in pixels of the 2048 px texture, from its top left corner.
PANELS = {
    'dark': (270, 325, 470, 400),
    'dark-big': (1784, 1274, 2024, 1774),
    'white': (1104, 690, 1464, 980),
    'white-small': (1044, 1560, 1214, 1900),
    'white-slits': (1224, 1604, 1394, 1864),
    'white-hatch': (1454, 1184, 1769, 1504),
    'orange': (1530, 1540, 1650, 1650),
    'grey': (1380, 440, 1440, 520),
    'grey-seams': (1444, 1700, 1690, 1950),
    'grey-plate': (110, 1800, 390, 1990),
    # Dark grey, ruled by three pale seams down it: turned across a face, in bands, it reads as a track's treads.
    'ribs': (1622, 700, 1762, 880),
    'disc': (315, 420, 545, 650),
    'slot-disc': (872, 222, 1024, 392),
    'lens': (140, 1394, 430, 1684),
    'vent': (1209, 315, 1334, 405),
    'edge': (1400, 450, 1420, 470),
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
