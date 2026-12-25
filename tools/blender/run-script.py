# Runs a model-building script on a binary glTF: imports the model, runs the script on Blender's scene, and writes
# what's left as a binary glTF, keeping its skin, animations and material names.
# Usage (inside the Blender image): blender ... --python tools/blender/run-script.py -- <script.py> <in.glb> <out.glb>
# The script is plain Blender Python run on the imported scene, as a game's own build step, with Blender's operators
# at hand. It can import modules beside it.
import os
import runpy
import sys

import bpy
import numpy

# Blender 3.4's glTF importer uses numpy.bool, which the numpy beside it in Debian no longer has.
if 'bool' not in vars(numpy):
    numpy.bool = bool

sys.dont_write_bytecode = True
script, source, target = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
# Bones keep their own axes, so the skeleton, its animations and anything a game hangs off a bone come back as they
# went in, rather than turned to point along their children as Blender would draw them.
bpy.ops.import_scene.gltf(filepath=source, bone_heuristic='BLENDER')

sys.path.insert(0, os.path.dirname(os.path.abspath(script)))
runpy.run_path(script, run_name='__main__')

# The importer stashes each animation as an action in an NLA track of its own; the exporter writes one animation per
# track, named after it, with every keyframe as it was.
armature = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
if armature and armature.animation_data:
    armature.animation_data.action = None
bpy.ops.export_scene.gltf(
    filepath=target,
    export_format='GLB',
    export_animations=True,
    export_nla_strips=True,
    export_force_sampling=False,
    export_colors=True,
    export_extras=True,
    export_yup=True,
)
print(f'ran {script} on {source} -> {target}')
