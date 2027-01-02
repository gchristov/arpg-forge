# The strider, a walker of the mech pack: Leela's legs and hips under a wide armoured head of its own, with a sensor
# and a rotary gun under its chin, painted from the pack's atlas. The head sits on a Turret bone of its own and the
# gun's barrels on a Barrels bone, each standing along the axis it turns round, so the game can turn either about its
# own length however the walk moves the rest; Muzzle and Eye mark the gun's tip and the sensor's lens. Run on Leela's
# model by tools/blender/run-script.py (see make.sh). The pack's front is -y and its up +z.
import math

import bmesh
import bpy
from mathutils import Vector

from parts import Parts, tilt

LEFT_BEHIND = {'Head', 'Neck', 'Chest'}

HULL_FRONT, HULL_BACK = -1.3, 1.2
HULL_BOTTOM, HULL_TOP = 3.45, 4.55
HULL_WIDTH = 2.9
GUN = Vector((0, -1.57, 3.38))
GUN_LENGTH = 0.95
LENS = Vector((0.8, -1.66, 4.02))

BONES = {
    # name: parent, head, tail
    'Turret': ('Neck', (0, 0, HULL_BOTTOM), (0, 0, HULL_TOP)),
    'Barrels': ('Turret', tuple(GUN), tuple(GUN + Vector((0, -0.6, 0)))),
    'Muzzle': ('Barrels', tuple(GUN + Vector((0, -GUN_LENGTH - 0.05, 0))), tuple(GUN + Vector((0, -GUN_LENGTH - 0.25, 0)))),
    'Eye': ('Turret', tuple(LENS), tuple(LENS + Vector((0, -0.2, 0)))),
}


def build_head():
    parts = Parts()
    parts.cylinder('Neck', (0, 0, 3.34), (0, 0, 1), 0.62, 0.26, 'grey-seams', 'dark', segments=16)
    parts.cylinder('Turret', (0, 0, HULL_BOTTOM - 0.03), (0, 0, 1), 0.7, 0.08, 'rings', 'dark', segments=16)

    # Round the hull's side profile from under its chin: the chin, its front, a sloped brow, the top, its back and
    # its floor.
    brow, chin = HULL_FRONT + 0.4, HULL_FRONT + 0.2
    profile = [(chin, HULL_BOTTOM), (HULL_FRONT, 3.72), (HULL_FRONT, 4.2), (brow, HULL_TOP), (HULL_BACK, HULL_TOP),
               (HULL_BACK, HULL_BOTTOM)]
    parts.prism('Turret', profile, -HULL_WIDTH / 2, HULL_WIDTH / 2,
                ['dark-strip', 'dark-big', 'white', 'grey', 'dark', 'dark'], 'dark', bevel=0.07)

    top = HULL_TOP + 0.04
    for x, y, w, d, panel in ((-0.7, -0.38, 1.25, 1.05, 'white-tiles'), (0.7, -0.38, 1.25, 1.05, 'grey-seams'),
                              (-0.7, 0.68, 1.25, 0.8, 'grey'), (0.7, 0.68, 1.25, 0.8, 'white-framed')):
        parts.box('Turret', (x, y, top), (w, d, 0.08), {'+z': panel}, bevel=0.025)
    parts.cylinder('Turret', (0.62, 0.62, top + 0.1), (0, 0, 1), 0.27, 0.14, 'dark-strip', 'orange-square')
    parts.box('Turret', (-0.72, 0.72, top + 0.06), (0.7, 0.36, 0.06), {'+z': 'vent'}, bevel=0.015)
    parts.box('Turret', (-1.15, 1.0, top + 0.4), (0.06, 0.06, 0.75), {}, default='dark-strip')
    parts.box('Turret', (-1.15, 1.0, top + 0.8), (0.1, 0.1, 0.08), {}, default='orange-square')

    for side in (1, -1):
        x = side * (HULL_WIDTH / 2 + 0.07)
        lean = tilt('Y', -8 * side)
        parts.box('Turret', (x, -0.45, 4.02), (0.12, 0.95, 0.8), {'+x' if side > 0 else '-x': 'orange-hazard'},
                  bevel=0.03, turn=lean)
        parts.box('Turret', (x, 0.58, 4.02), (0.12, 0.95, 0.8), {'+x' if side > 0 else '-x': 'number'},
                  bevel=0.03, turn=lean)

    parts.box('Turret', (0, HULL_BACK + 0.2, 4.0), (1.7, 0.42, 0.78), {'+y': 'vent', '+z': 'grey-strip'}, bevel=0.05)

    parts.box('Turret', (LENS.x, LENS.y + 0.24, LENS.z), (0.52, 0.46, 0.44), {'-y': 'grey-small'}, bevel=0.05,
              default='grey')
    parts.cylinder('Turret', (LENS.x, LENS.y + 0.02, LENS.z), (0, -1, 0), 0.17, 0.06, 'dark-strip', 'lens')
    parts.cylinder('Turret', (-0.8, LENS.y + 0.2, LENS.z + 0.05), (0, -1, 0), 0.1, 0.12, 'dark-strip', 'eye')

    parts.box('Turret', (0, GUN.y + 0.36, GUN.z), (0.72, 0.78, 0.44), {'-y': 'dark-small', '+x': 'hazard',
              '-x': 'hazard'}, bevel=0.04)
    parts.cylinder('Turret', GUN + Vector((0, -0.08, 0)), (0, -1, 0), 0.22, 0.16, 'orange-ribs', 'dark')
    barrels = GUN + Vector((0, -GUN_LENGTH / 2, 0))
    parts.cylinder('Barrels', barrels, (0, -1, 0), 0.05, GUN_LENGTH, 'dark-strip', 'dark', segments=6)
    for k in range(3):
        angle = k * 2 * math.pi / 3
        offset = Vector((0.11 * math.cos(angle), 0, 0.11 * math.sin(angle)))
        parts.cylinder('Barrels', barrels + offset, (0, -1, 0), 0.05, GUN_LENGTH, 'rings', 'eye', segments=8)
    for y, length in ((0.22, 0.08), (GUN_LENGTH - 0.12, 0.1)):
        parts.cylinder('Barrels', GUN + Vector((0, -y, 0)), (0, -1, 0), 0.19, length, 'dark-strip', 'dark')
    return parts


def leave_behind(mesh_object):
    groups = {g.index: g.name for g in mesh_object.vertex_groups}
    bm = bmesh.new()
    bm.from_mesh(mesh_object.data)
    deform = bm.verts.layers.deform.active
    gone = []
    for v in bm.verts:
        weights = v[deform]
        if weights and groups[max(weights.items(), key=lambda w: w[1])[0]] in LEFT_BEHIND:
            gone.append(v)
    bmesh.ops.delete(bm, geom=gone, context='VERTS')
    bm.to_mesh(mesh_object.data)
    bm.free()


def add_bones(armature):
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode='EDIT')
    inverse = armature.matrix_world.inverted()
    for name, (parent, head, tail) in BONES.items():
        bone = armature.data.edit_bones.new(name)
        bone.head = inverse @ Vector(head)
        bone.tail = inverse @ Vector(tail)
        bone.roll = 0
        bone.parent = armature.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')


def attach(parts, mesh_object):
    bm = parts.bm
    bone_order = parts.bones
    head = bpy.data.meshes.new('StriderHead')
    bm.to_mesh(head)
    bm.free()
    head_object = bpy.data.objects.new('StriderHead', head)
    bpy.context.scene.collection.objects.link(head_object)
    head_object.matrix_world = mesh_object.matrix_world
    inverse = mesh_object.matrix_world.inverted()
    for v in head.vertices:
        v.co = inverse @ v.co
    head.materials.append(mesh_object.data.materials[0])
    for name in set(bone_order):
        group = head_object.vertex_groups.new(name=name)
        group.add([i for i, b in enumerate(bone_order) if b == name], 1.0, 'REPLACE')
    for name in BONES:
        if name not in mesh_object.vertex_groups:
            mesh_object.vertex_groups.new(name=name)
    bpy.ops.object.select_all(action='DESELECT')
    head_object.select_set(True)
    mesh_object.select_set(True)
    bpy.context.view_layer.objects.active = mesh_object
    bpy.ops.object.join()


armature = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = next(o for o in bpy.data.objects if o.type == 'MESH')
leave_behind(body)
add_bones(armature)
attach(build_head(), body)
body.name = 'Strider'
