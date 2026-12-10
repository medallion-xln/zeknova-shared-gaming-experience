"""Build ZekNova's ambient burrower with deliberately weighted segment armour."""
import math
import os
import sys
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
output = sys.argv[sys.argv.index("--")+1] if "--" in sys.argv else "assets/models/zeknovan-burrower.glb"
armature = bpy.data.armatures.new("Burrower bones")
actor = bpy.data.objects.new("Burrower rig", armature)
bpy.context.collection.objects.link(actor)
bpy.context.view_layer.objects.active = actor
actor.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
def add_bone(name, head, tail, parent=None):
    bone = armature.edit_bones.new(name)
    bone.head, bone.tail = head, tail
    if parent:
        bone.parent = armature.edit_bones[parent]
    return bone
add_bone("Hips", (0,-.35,1), (0,.3,1.15))
add_bone("Spine", (0,.25,1.05), (0,.85,1.41), "Hips")
add_bone("Head", (0,.8,1.41), (0,1.54,1.45), "Spine")
add_bone("Jaw", (0,1.08,1.16), (0,1.7,1.04), "Head")
add_bone("Tail", (0,-.45,1), (0,-1.25,.6), "Hips")
for side, direction in [("Left",1),("Right",-1)]:
    add_bone(side+"Arm", (.52*direction,.48,1.13), (1.0*direction,1.04,.53), "Spine")
    add_bone(side+"ForeArm", (1.0*direction,1.04,.53), (1.34*direction,1.35,.08), side+"Arm")
    add_bone(side+"UpLeg", (.44*direction,-.41,.83), (.85*direction,-.66,.26), "Hips")
    add_bone(side+"Leg", (.85*direction,-.66,.26), (1.12*direction,-.53,.01), side+"UpLeg")
bpy.ops.object.mode_set(mode="OBJECT")

def material(name, color, metal=.18, glow=0):
    mat=bpy.data.materials.new(name);mat.diffuse_color=(*color,1);mat.use_nodes=True
    pb=mat.node_tree.nodes.get("Principled BSDF")
    pb.inputs["Base Color"].default_value=(*color,1)
    pb.inputs["Roughness"].default_value=.7
    pb.inputs["Metallic"].default_value=metal
    pb.inputs["Emission Color"].default_value=(*color,1)
    pb.inputs["Emission Strength"].default_value=glow
    return mat
hide=material("Root-bark hide",(.105,.165,.125))
shell=material("Mineral carapace",(.232,.315,.241),.32)
tip=material("Obsidian claws",(.07,.085,.09),.52)
glow=material("Amber sensory pit",(1,.27,.04),.22,2.4)

def plate(name, loc, scale, bone, mat, tilt=0, detail=2):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail,radius=1,location=loc)
    mesh=bpy.context.object
    mesh.name=name
    mesh.scale=scale;mesh.rotation_euler.y=tilt
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
    mesh.data.materials.append(mat)
    group=mesh.vertex_groups.new(name=bone)
    group.add(list(range(len(mesh.data.vertices))),1.0,"REPLACE")
    skin=mesh.modifiers.new("Bone skin","ARMATURE");skin.object=actor
    mesh.parent=actor
    return mesh
plate("Thorax",(0,-.12,1.1),(.84,1.04,.63),"Hips",hide)
plate("Breast plate",(0,.45,1.27),(.87,.69,.49),"Spine",shell)
plate("Brow",(0,1.12,1.49),(.68,.72,.43),"Head",shell)
plate("Mandible",(0,1.43,1.07),(.61,.4,.17),"Jaw",hide)
plate("Tail plates",(0,-1.29,.66),(.48,.83,.42),"Tail",shell)
for i in range(4):
    y=.64-i*.46
    plate("Layered crest "+str(i),(0,y,1.66-i*.08),(.72,.37,.37),"Spine" if i<2 else "Hips",shell,detail=1)
for side,d in [("Left",1),("Right",-1)]:
    plate(side+" eye",(.50*d,1.48,1.46),(.11,.16,.09),"Head",glow)
    plate(side+" tusk",(.40*d,1.64,1.07),(.12,.30,.13),"Jaw",tip)
    plate(side+" forelimb",(.79*d,.76,.78),(.39,.58,.48),side+"Arm",shell,d*.43)
    plate(side+" shovel claw",(1.14*d,1.22,.39),(.27,.58,.30),side+"ForeArm",tip,d*.47,1)
    plate(side+" hind shell",(.65*d,-.45,.63),(.40,.46,.43),side+"UpLeg",shell,d*.55)
    plate(side+" rear foot",(1.0*d,-.55,.14),(.28,.38,.20),side+"Leg",tip)
    for index in range(3):
        plate(side+" claw "+str(index),((.94+.18*index)*d,1.61,.18),(.09,.26,.095),side+"ForeArm",tip,d*.4,1)

bpy.ops.object.select_all(action="DESELECT")
actor.select_set(True);bpy.context.view_layer.objects.active=actor
for bone in actor.pose.bones:
    bone.rotation_mode="XYZ"
# Drive skin on the segmented limbs, jaw and tail. The feet stay close to the
# ground as the compatible native role controller moves the actor through terrain.
for title,span,strength in [("Burrower Walk",36,1),("Burrower Run",24,1.6)]:
    actor.animation_data_create()
    action=bpy.data.actions.new(title);actor.animation_data.action=action
    for frame in range(1,span+2,4):
        theta=2*math.pi*(frame-1)/span
        for bone in actor.pose.bones:
            bone.rotation_euler=(0,0,0)
            sign=1 if bone.name.startswith("Left") else -1
            if "Arm" in bone.name or "Leg" in bone.name:
                bone.rotation_euler.x=.18*strength*sign*math.sin(theta)
            elif bone.name=="Spine":
                bone.rotation_euler.z=.07*math.sin(theta)
            elif bone.name=="Tail":
                bone.rotation_euler.z=-.23*math.sin(theta)
            elif bone.name=="Jaw":
                bone.rotation_euler.x=.08+.09*math.cos(theta)
            bone.keyframe_insert(data_path="rotation_euler",frame=frame,group=bone.name)
    action.use_fake_user=True
actor.animation_data.action=None
bpy.context.scene.frame_set(1)
os.makedirs(os.path.dirname(output),exist_ok=True)
bpy.ops.export_scene.gltf(filepath=output,export_format="GLB",export_animations=True,export_animation_mode="ACTIONS",export_skins=True)
