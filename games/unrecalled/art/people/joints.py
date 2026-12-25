# U-7 as a machine's body rather than rubber: no glass over anything that bends. Every joint is chrome (`Metal`, the
# material the model's build splits its other chrome into, so it's painted and coated alike), and glass is left only as
# rigid windows on the parts that don't bend, each carried by its one bone so it never stretches or folds. The core's
# glass, between the chest's chrome and the waist's, still bends with the spine: carried by its middle alone, it would
# push through the chrome above and below it as U-7 twists. Run on U-7's model by tools/blender/run-script.py (see
# make.sh).
import bmesh
import bpy
from math import cos, radians, sin
from mathutils import Vector

BODY = 'SuperHero_Male'
GLASS = 'MI_Superhero_Male'
METAL = 'Metal'
SIDES = ('l', 'r')
# Directions in the model's rest pose (a T-pose), in Blender's axes: z up, the model facing -y.
FORWARD = Vector((0, -1, 0))
BACK = -FORWARD

# Each limb's windows: the bone carrying it, the bone at its far end (giving its line), and where along that line, in
# metres from the bone's head, it starts and ends, where the skin is moved by that bone alone or nearly. The forearm's
# ends at the wrist's cuff, which the build splits off at the same place. An end by a joint that folds far is also cut
# back on the side it folds toward, turned that far from square, so the chrome there has room to crease without
# reaching the glass: the elbow folds forwards, the shoulder creases in front as the arm swings across, and the knee
# folds backwards. The shin's ends just above the boot.
WINDOWS = {
    'upperarm': {'to': 'lowerarm', 'start': 0.09, 'end': 0.17, 'notch': {'start': (FORWARD, radians(40))}},
    'lowerarm': {'to': 'hand', 'start': 0.07, 'end': 0.138, 'notch': {'start': (FORWARD, radians(45))}},
    'calf': {'to': 'foot', 'start': 0.09, 'end': 0.367, 'notch': {'start': (BACK, radians(45))}},
}
# The bones of each limb whose glass turns to chrome outside its windows: the shoulder, elbow and wrist, and the knee
# and ankle. The hands and the soles are left to the build, which splits them into chrome as it always has.
LIMBS = (('clavicle', 'upperarm', 'lowerarm'), ('thigh', 'calf', 'foot'))
# How far from a window's line, in metres, skin counts as the limb's.
REACH = 0.1
# The armpit is moved mostly by the chest, but bends with the arm: skin within reach of the upper arm's line, up to
# this far in from the shoulder's turning point, is chrome too.
SHOULDER_INWARD = 0.08
# The glass at the back of the head, behind the face (which the build splits into chrome at the same depth), is carried
# by the head alone from `above` this height up; below it, down to where the build's chest chrome takes over, the back
# of the neck bends, so it's chrome.
HEAD = {'bone': 'Head', 'neck': 'neck_01', 'above': 1.65, 'chest': 1.38552, 'behind': -0.019666}


def line_of(armature, bone, to, side):
    head = lambda name: armature.matrix_world @ armature.data.bones[f'{name}_{side}'].head_local
    start, end = head(bone), head(to)
    return start, (end - start).normalized()


def weight_on(face, deform, groups):
    return sum(w for v in face.verts for g, w in v[deform].items() if g in groups) / len(face.verts)


def windows_of(armature, body):
    found = []
    for side in SIDES:
        for bone, window in WINDOWS.items():
            start, direction = line_of(armature, bone, window['to'], side)
            found.append({
                'bone': f'{bone}_{side}', 'group': body.vertex_groups[f'{bone}_{side}'].index,
                'start': start, 'direction': direction, 'from': window['start'],
                'planes': [
                    plane
                    for end, out in (('start', -direction), ('end', direction))
                    for plane in cut(start + direction * window[end], out, window['notch'].get(end))
                ],
            })
    return found


def cut(at, out, notch):
    """Where a window ends: square across it through `at`, facing `out` of it, and when it's notched, also turned back
    from there on the side it folds toward. The window lies behind every plane."""
    square = {'at': at, 'normal': out.normalized()}
    if notch is None:
        return [square]
    fold, tilt = notch
    across = (fold - out * fold.dot(out)).normalized()
    return [square, {'at': at, 'normal': (out * cos(tilt) + across * sin(tilt)).normalized()}]


def along(window, point):
    """How far along its line `point` lies, or None when it's off the limb."""
    offset = point - window['start']
    distance = offset.dot(window['direction'])
    return distance if (offset - window['direction'] * distance).length <= REACH else None


def in_window(window, face, on_limb):
    centre = face.calc_center_median()
    return (
        on_limb
        and along(window, centre) is not None
        and all((centre - plane['at']).dot(plane['normal']) < 0 for plane in window['planes'])
    )


def in_shoulder(shoulders, face):
    centre = face.calc_center_median()
    return any((at := along(w, centre)) is not None and -SHOULDER_INWARD < at < w['from'] for w in shoulders)


def in_head(face, deform, head):
    centre = face.calc_center_median()
    return centre.z > HEAD['chest'] and centre.y > HEAD['behind'] and weight_on(face, deform, head) > 0.5


def bisect(bm, faces, plane):
    """Cuts `faces` along `plane`, so a piece's edge runs straight rather than along whole faces."""
    geom = [*faces, *{e for f in faces for e in f.edges}, *{v for f in faces for v in f.verts}]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=plane['at'], plane_no=plane['normal'])


def main():
    armature = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    # The windows are placed on the skeleton as it stands at rest.
    armature.data.pose_position = 'REST'
    body = bpy.data.objects[BODY]
    glass_index = body.data.materials.find(GLASS)
    metal = bpy.data.materials[GLASS].copy()
    metal.name = METAL
    body.data.materials.append(metal)
    metal_index = len(body.data.materials) - 1
    limb_groups = {
        g.index for g in body.vertex_groups
        if any(g.name == f'{bone}_{side}' for limb in LIMBS for bone in limb for side in SIDES)
    }
    windows = windows_of(armature, body)
    shoulders = [w for w in windows if w['bone'].startswith('upperarm')]

    bm = bmesh.new()
    bm.from_mesh(body.data)
    deform = bm.verts.layers.deform.active
    glass = lambda: [f for f in bm.faces if f.material_index == glass_index]
    for window in windows:
        for plane in window['planes']:
            bisect(bm, [f for f in glass() if along(window, f.calc_center_median()) is not None], plane)
    head = {body.vertex_groups[HEAD['bone']].index, body.vertex_groups[HEAD['neck']].index}
    bisect(bm, [f for f in glass() if in_head(f, deform, head)], {'at': (0, 0, HEAD['above']), 'normal': (0, 0, 1)})
    rigid = {}
    for f in bm.faces:
        if f.material_index != glass_index:
            continue
        on_limb = weight_on(f, deform, limb_groups) > 0.5
        window = next((w for w in windows if in_window(w, f, on_limb)), None)
        if window:
            for v in f.verts:
                rigid[v] = window['group']
        elif on_limb or in_shoulder(shoulders, f):
            f.material_index = metal_index
        elif in_head(f, deform, head):
            if f.calc_center_median().z > HEAD['above']:
                for v in f.verts:
                    rigid[v] = body.vertex_groups[HEAD['bone']].index
            else:
                f.material_index = metal_index
    # Each window hangs off its bone alone, its edge too, so the chrome round it is drawn up to meet it as it moves.
    for v, group in rigid.items():
        v[deform].clear()
        v[deform][group] = 1.0
    bm.to_mesh(body.data)
    bm.free()
    armature.data.pose_position = 'POSE'


main()
