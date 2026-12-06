"""Headless regeneration of every construction building.

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \\
      --python assets/source-art/buildings/export_all.py -- <glb-out-dir> [--blend <file.blend>]

Rebuilds all 26 designs from zge27_kit.py + zge27_designs.py into an empty scene,
exports one GLB per building and optionally saves the source .blend. The same
functions are what Blender MCP drove interactively. Vertex data and materials
are reproducible; the glTF exporter may pick a different diagonal for a few
quads between runs, so outputs are geometry-equivalent rather than byte-equal.
"""
import bpy, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import zge27_kit as K  # noqa: E402
import zge27_designs as D  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
out = os.path.abspath(args[0]) if args else os.path.join(HERE, '..', '..', 'models', 'buildings')
blend = args[args.index('--blend') + 1] if '--blend' in args else None
os.makedirs(out, exist_ok=True)
for obj in list(bpy.data.objects):
    bpy.data.objects.remove(obj, do_unlink=True)
report = []
for index, (btype, design) in enumerate(D.DESIGNS.items()):
    K.assemble(btype, design, D.UPGRADES.get(btype), offset=((index % 7) * 10.0, (index // 7) * 12.0, 0))
    info = K.export(btype, os.path.join(out, btype + '.glb'))
    info['bytes'] = os.path.getsize(os.path.join(out, btype + '.glb'))
    report.append(info)
for obj in bpy.data.objects:
    if obj.name.endswith('_LOD1') or '_COL_' in obj.name:
        obj.hide_set(True)
# The committed report sits beside the sources; ad-hoc exports keep theirs with the output.
report_path = os.path.join(out, 'export-report.json') if args else os.path.join(HERE, 'export-report.json')
json.dump(report, open(report_path, 'w'), indent=1)
if blend:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend))
print('ZGE27_EXPORT_DONE', len(report), K.KIT_VERSION)
