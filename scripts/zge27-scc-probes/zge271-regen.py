import bpy, sys, os, json
p = "/Users/dwaynecampbell/Desktop/zeknova-shared-gaming-experience/assets/source-art/buildings"
sys.path.insert(0, p)
import zge27_kit as K, zge27_designs as D
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
out = sys.argv[sys.argv.index("--")+1] if "--" in sys.argv else "/tmp/zge271/regen"; report = []
for i, (t, fn) in enumerate(D.DESIGNS.items()):
    K.assemble(t, fn, D.UPGRADES.get(t))
    report.append(K.export(t, os.path.join(out, t + ".glb")))
json.dump(report, open(os.path.join(out, "report.json"), "w"), indent=1)
print("REGEN_DONE", len(report))
