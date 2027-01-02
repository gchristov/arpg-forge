# Hard-surface parts built with bmesh, each painted from the pack's atlas and carried whole by one bone.
import math

import bmesh
from mathutils import Matrix, Vector

import atlas

SIDES = {
    '+x': Vector((1, 0, 0)), '-x': Vector((-1, 0, 0)),
    '+y': Vector((0, 1, 0)), '-y': Vector((0, -1, 0)),
    '+z': Vector((0, 0, 1)), '-z': Vector((0, 0, -1)),
}


class Parts:
    """The parts put together so far, as one bmesh with a texture layer and each vertex's bone."""

    def __init__(self):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.bones = []

    def box(self, bone, centre, size, panels, bevel=0.0, turn=None, default='dark'):
        """A box, its edges bevelled and turned by `turn`, each side painted as `panels` names by the side it faces
        ('+x', '-y' and so on), the rest with `default`."""
        part = bmesh.new()
        bmesh.ops.create_cube(part, size=1)
        for v in part.verts:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if bevel:
            bmesh.ops.bevel(part, geom=list(part.edges), offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
        if turn:
            bmesh.ops.transform(part, matrix=turn, verts=part.verts)
        bmesh.ops.translate(part, vec=Vector(centre), verts=part.verts)
        part.normal_update()
        self._paint_sides(part, panels, turn, default)
        self._take(part, bone)

    def prism(self, bone, profile, x0, x1, panels, ends, bevel=0.0):
        """A side profile, points (y, z) in order round it, drawn out from x0 to x1: each of its sides painted with
        the panel `panels` gives it in the same order, and both ends with `ends`."""
        part = bmesh.new()
        near = [part.verts.new((x0, y, z)) for y, z in profile]
        far = [part.verts.new((x1, y, z)) for y, z in profile]
        part.faces.new(list(reversed(near)))
        part.faces.new(far)
        n = len(profile)
        for i in range(n):
            j = (i + 1) % n
            part.faces.new((near[i], near[j], far[j], far[i]))
        bmesh.ops.recalc_face_normals(part, faces=part.faces)
        part.normal_update()
        sides = {}
        for i in range(n):
            (y0, z0), (y1, z1) = profile[i], profile[(i + 1) % n]
            normal = Vector((0, z1 - z0, -(y1 - y0))).normalized()
            centre = Vector((0, (y0 + y1) / 2, (z0 + z1) / 2))
            inside = Vector((0, sum(p[0] for p in profile) / n, sum(p[1] for p in profile) / n))
            if normal.dot(centre - inside) < 0:
                normal = -normal
            sides[tuple(normal)] = panels[i]
        sides['+x'] = ends
        sides['-x'] = ends
        if bevel:
            bmesh.ops.bevel(part, geom=list(part.edges), offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
        part.normal_update()
        self._paint_sides(part, sides, None, 'dark', only_given=True)
        self._take(part, bone)

    def cylinder(self, bone, centre, axis, radius, length, side, caps, segments=12, radius_end=None):
        """A cylinder along `axis`, its side wrapped in one panel and its ends each painted with `caps`."""
        part = bmesh.new()
        bmesh.ops.create_cone(part, cap_ends=True, cap_tris=False, segments=segments, radius1=radius,
                              radius2=radius if radius_end is None else radius_end, depth=length)
        axis = Vector(axis).normalized()
        turn = Vector((0, 0, 1)).rotation_difference(axis).to_matrix().to_4x4()
        bmesh.ops.transform(part, matrix=turn, verts=part.verts)
        bmesh.ops.translate(part, vec=Vector(centre), verts=part.verts)
        part.normal_update()
        layer = part.loops.layers.uv.new('UVMap')
        for face in part.faces:
            if abs(face.normal.dot(axis)) > 0.9:
                atlas.paint_flat(face, layer, caps)
            else:
                atlas.paint_wrapped(face, layer, side, axis, Vector(centre), length)
        self._take(part, bone)

    def _paint_sides(self, part, panels, turn, default, only_given=False):
        layer = part.loops.layers.uv.new('UVMap')
        rotate = turn.to_3x3() if turn else Matrix.Identity(3)
        directions = []
        for key, panel in panels.items():
            direction = SIDES[key] if isinstance(key, str) else Vector(key).normalized()
            turns = 0
            if isinstance(panel, tuple):
                panel, turns = panel
            directions.append((rotate @ direction, panel, turns))
        for key, direction in SIDES.items():
            if key not in panels and not only_given:
                directions.append((rotate @ direction, default, 0))
        for face in part.faces:
            best = max(directions, key=lambda d: face.normal.dot(d[0]))
            if face.normal.dot(best[0]) > 0.97:
                atlas.paint_flat(face, layer, best[1], best[2])
            else:
                atlas.paint_flat(face, layer, 'edge')

    def _take(self, part, bone):
        layer = part.loops.layers.uv['UVMap']
        verts = {}
        for v in part.verts:
            verts[v] = self.bm.verts.new(v.co)
            self.bones.append(bone)
        for face in part.faces:
            made = self.bm.faces.new([verts[v] for v in face.verts])
            made.smooth = False
            for loop, source in zip(made.loops, face.loops):
                loop[self.uv].uv = source[layer].uv
        part.free()


def tilt(axis, degrees):
    return Matrix.Rotation(math.radians(degrees), 4, axis)
