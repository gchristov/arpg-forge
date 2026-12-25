# Poses a skinned model on every frame of each of its animations and reports where its parts poke through each other.
# Usage (inside the Blender image):
#   blender ... --python tools/blender/check.py -- <model.glb> [parts] [every] [animations] [apart]
# A part is a mesh's faces in one material, and those of its faces that a single bone carries alone (rigid pieces, such
# as a window held by one bone) make a part of their own, named `<material>@<bone>`. `parts` (comma-separated, each
# a name or the start of one; all of them when empty) are checked against every part; faces that share a corner or
# already touch as the model rests don't count, nor, with `apart` (in the model's units), those that close at rest.
# `every` checks every Nth frame, and `animations` (comma-separated) only those named.
import sys
from collections import defaultdict

import bpy
import numpy
from mathutils.bvhtree import BVHTree

# Blender 3.4's glTF importer uses numpy.bool, which the numpy beside it in Debian no longer has.
if 'bool' not in vars(numpy):
    numpy.bool = bool

args = sys.argv[sys.argv.index('--') + 1:]
path = args[0]
chosen = [p for p in (args[1] if len(args) > 1 else '').split(',') if p]
every = int(args[2]) if len(args) > 2 and args[2] else 1
only = [a for a in (args[3] if len(args) > 3 else '').split(',') if a]
apart = float(args[4]) if len(args) > 4 and args[4] else 0

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path, bone_heuristic='BLENDER')
armature = next(o for o in bpy.data.objects if o.type == 'ARMATURE')


def rigid_bone(mesh, names, polygon):
    bones = set()
    for v in polygon.vertices:
        groups = [g for g in mesh.vertices[v].groups if g.weight > 1e-4]
        if len(groups) != 1 or groups[0].weight < 0.999:
            return None
        bones.add(names[groups[0].group])
    return bones.pop() if len(bones) == 1 else None


# Each part: its object, and its faces as lists of vertex indices; and each face's corners at rest, to skip neighbours.
parts = defaultdict(list)
rest = {}
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and o.find_armature() is armature]
for obj in meshes:
    mesh = obj.data
    names = {g.index: g.name for g in obj.vertex_groups}
    materials = [m.name if m else '' for m in mesh.materials] or ['']
    at = [tuple(round(c, 4) for c in obj.matrix_world @ v.co) for v in mesh.vertices]
    for p in mesh.polygons:
        material = materials[p.material_index]
        bone = rigid_bone(mesh, names, p)
        part = f'{material}@{bone}' if bone else material
        parts[part].append((obj.name, p.index))
        rest[(obj.name, p.index)] = {at[v] for v in p.vertices}

checked = sorted(n for n in parts if not chosen or any(n.startswith(c) for c in chosen))
if not checked:
    sys.exit(f'no part starts with {", ".join(chosen)}; the parts are {", ".join(sorted(parts))}')
pairs = sorted({tuple(sorted((a, b))) for a in checked for b in parts if a != b})
print('parts:', ', '.join(f'{n} ({len(parts[n])})' for n in sorted(parts)))

if armature.animation_data:
    for track in armature.animation_data.nla_tracks:
        track.mute = True
else:
    armature.animation_data_create()


def neighbours(a, b):
    if rest[a] & rest[b]:
        return True
    return apart > 0 and min(sum((p - q) ** 2 for p, q in zip(c, d)) for c in rest[a] for d in rest[b]) < apart ** 2


def overlaps():
    """Each pair's overlapping faces in the pose the armature stands in now, leaving out those sharing a corner."""
    graph = bpy.context.evaluated_depsgraph_get()
    posed = {}
    for obj in meshes:
        evaluated = obj.evaluated_get(graph)
        m = evaluated.to_mesh()
        posed[obj.name] = ([evaluated.matrix_world @ v.co for v in m.vertices], [list(p.vertices) for p in m.polygons])
        evaluated.to_mesh_clear()
    trees = {}
    for name in {n for pair in pairs for n in pair}:
        by_object = defaultdict(list)
        for obj, face in parts[name]:
            by_object[obj].append(face)
        # One tree per part, its faces indexed in the order of `faces`.
        points, polygons, faces = [], [], []
        for obj, indices in by_object.items():
            co, polys = posed[obj]
            base = len(points)
            points.extend(co)
            for i in indices:
                polygons.append([base + v for v in polys[i]])
                faces.append((obj, i))
        trees[name] = (BVHTree.FromPolygons(points, polygons, all_triangles=False), faces)
    found = {}
    for a, b in pairs:
        (tree_a, faces_a), (tree_b, faces_b) = trees[a], trees[b]
        found[(a, b)] = {
            (faces_a[x], faces_b[y]) for x, y in tree_a.overlap(tree_b) if not neighbours(faces_a[x], faces_b[y])
        }
    return found


# Faces that already touch as the model rests, such as a plate's edge against its neighbour, aren't poking through.
armature.data.pose_position = 'REST'
bpy.context.view_layer.update()
touching = overlaps()
armature.data.pose_position = 'POSE'
scene = bpy.context.scene
for action in bpy.data.actions:
    if only and action.name not in only:
        continue
    armature.animation_data.action = action
    first, last = (int(f) for f in action.frame_range)
    hits = defaultdict(lambda: [0, 0, None, None])
    for frame in range(first, last + 1, every):
        scene.frame_set(frame)
        for pair, faces in overlaps().items():
            poking = faces - touching[pair]
            if poking:
                hit = hits[pair]
                hit[0] += 1
                if len(poking) > hit[1]:
                    corners = [c for face, _ in poking for c in rest[face]]
                    box = [tuple(round(f(c[i] for c in corners), 2) for i in range(3)) for f in (min, max)]
                    hit[1:] = len(poking), frame, box
    print(action.name, f'{first}-{last}', 'clear' if not hits else '')
    for (a, b), (frames, worst, at, where) in sorted(hits.items()):
        print(f'   {a} x {b}: {frames} frames, worst {worst} triangles at frame {at}, within {where[0]} to {where[1]} at rest')
