# Hard-surface parts built with bmesh, each painted from the kit's atlas and carried whole by one bone.
import math

import bmesh
from mathutils import Vector

import atlas


class Parts:
    """The parts put together so far, as one bmesh with a texture layer and each vertex's bones, by their weights."""

    def __init__(self):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.bones = []

    def loft(self, bone, rings, sides, bottom=None, top=None):
        """A solid through rings of points, each ring in the same order round it, from the lowest: each band's face
        `sides(band, i)` names the panel of, between point i and the next of each ring, and its ends `bottom` and
        `top`, none left open. A panel can be given with a number of quarter turns, as (panel, turns)."""
        part = bmesh.new()
        layer = part.loops.layers.uv.new('UVMap')
        verts = [[part.verts.new(Vector(p)) for p in ring] for ring in rings]
        painted = []
        n = len(rings[0])
        for band in range(len(rings) - 1):
            low, high = verts[band], verts[band + 1]
            for i in range(n):
                j = (i + 1) % n
                painted.append((part.faces.new((low[i], low[j], high[j], high[i])), sides(band, i)))
        if bottom:
            painted.append((part.faces.new(list(reversed(verts[0]))), bottom))
        if top:
            painted.append((part.faces.new(verts[-1]), top))
        bmesh.ops.recalc_face_normals(part, faces=part.faces)
        part.normal_update()
        for face, panel in painted:
            atlas.paint_flat(face, layer, *(panel if isinstance(panel, tuple) else (panel,)))
        self._take(part, bone)

    def slab(self, bone, corners, panel, gap=0.02, thickness=0.05, inset=0.1, bevel=0.012, edge='edge'):
        """An armour plate over a flat face given by its corners, in order round it as seen from outside: shrunk towards its middle by
        `inset` of the way, lifted `gap` off it and `thickness` thick, its face painted with `panel` and its sides with
        `edge`. Its outward direction, for the plate's bone."""
        corners = [Vector(c) for c in corners]
        middle = sum(corners, Vector()) / len(corners)
        normal = (corners[1] - corners[0]).cross(corners[2] - corners[0]).normalized()
        inner = [middle + (c - middle) * (1 - inset) + normal * gap for c in corners]
        outer = [p + normal * thickness for p in inner]
        self._solid(bone, [inner, outer], normal, panel, edge, bevel)
        return normal

    def shell(self, bone, sections, facing, panel, bevel=0.012, edge='edge'):
        """A solid through sections of the same points round it, its faces that look along `facing` painted with
        `panel` and the rest with `edge`."""
        self._solid(bone, sections, Vector(facing).normalized(), panel, edge, bevel)

    def box(self, bone, centre, size, panels, bevel=0.0, default='dark'):
        """An upright box, its edges bevelled, each side painted as `panels` names by the way it faces ('+x', '-y' and
        so on), the rest with `default`."""
        part = bmesh.new()
        bmesh.ops.create_cube(part, size=1)
        for v in part.verts:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector(centre)
        if bevel:
            bmesh.ops.bevel(part, geom=list(part.edges), offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
        part.normal_update()
        layer = part.loops.layers.uv.new('UVMap')
        sides = {'+x': (1, 0, 0), '-x': (-1, 0, 0), '+y': (0, 1, 0), '-y': (0, -1, 0), '+z': (0, 0, 1), '-z': (0, 0, -1)}
        for face in part.faces:
            side, direction = max(sides.items(), key=lambda s: face.normal.dot(Vector(s[1])))
            flat = face.normal.dot(Vector(direction)) > 0.97
            atlas.paint_flat(face, layer, panels.get(side, default) if flat else 'edge')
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

    def tube(self, path, weights, radius, panel, sides=5):
        """A bendy tube, such as a cable, through points along `path`, each ring of it carried by the bones
        `weights` gives for it ({bone: weight}), so it bends between the bones its ends hang from."""
        part = bmesh.new()
        layer = part.loops.layers.uv.new('UVMap')
        rings = []
        for k, point in enumerate(path):
            along = (path[min(k + 1, len(path) - 1)] - path[max(k - 1, 0)]).normalized()
            a = along.cross(Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0))).normalized()
            b = along.cross(a)
            turns = [i * 2 * math.pi / sides for i in range(sides)]
            rings.append([part.verts.new(point + (a * math.cos(t) + b * math.sin(t)) * radius) for t in turns])
        for k in range(len(rings) - 1):
            for i in range(sides):
                j = (i + 1) % sides
                face = part.faces.new((rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]))
                for loop, (s, t) in zip(face.loops, ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1))):
                    loop[layer].uv = atlas.uv(panel, s / sides, t / (len(rings) - 1))
        bmesh.ops.recalc_face_normals(part, faces=part.faces)
        self._take(part, [weights[k] for k, ring in enumerate(rings) for _ in ring])

    def _solid(self, bone, sections, facing, panel, edge, bevel):
        part = bmesh.new()
        verts = [[part.verts.new(p) for p in section] for section in sections]
        n = len(sections[0])
        for k in range(len(sections) - 1):
            for i in range(n):
                j = (i + 1) % n
                part.faces.new((verts[k][i], verts[k][j], verts[k + 1][j], verts[k + 1][i]))
        part.faces.new(verts[0])
        part.faces.new(list(reversed(verts[-1])))
        bmesh.ops.recalc_face_normals(part, faces=part.faces)
        if bevel:
            bmesh.ops.bevel(part, geom=list(part.edges), offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
        part.normal_update()
        layer = part.loops.layers.uv.new('UVMap')
        for face in part.faces:
            atlas.paint_flat(face, layer, panel if face.normal.dot(facing) > 0.8 else edge)
        self._take(part, bone)

    def _take(self, part, bone):
        """Takes a part in, carried whole by `bone`, or each of its vertices, in the order made, by the bones a list
        of weights gives it."""
        layer = part.loops.layers.uv['UVMap']
        verts = {}
        part.verts.ensure_lookup_table()
        for i, v in enumerate(part.verts):
            verts[v] = self.bm.verts.new(v.co)
            self.bones.append(bone[i] if isinstance(bone, list) else {bone: 1.0})
        for face in part.faces:
            made = self.bm.faces.new([verts[v] for v in face.verts])
            made.smooth = False
            for loop, source in zip(made.loops, face.loops):
                loop[self.uv].uv = source[layer].uv
        part.free()
