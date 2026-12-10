"""Build a self-contained Blender roster with an overview and twelve isolated character scenes."""
import bpy
import json
import sys
import math
from pathlib import Path
from mathutils import Vector, Euler
from math import radians

work=Path(sys.argv[sys.argv.index('--')+1])
out=Path.cwd()/'assets/source-art/bosses/Campaign Guardians.blend'
roster=json.loads((work/'roster.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
window=bpy.context.window
gallery=window.scene
gallery.name='00  Campaign Guardians'
views=[]

def frame_view(space,center,span):
    space.region_3d.view_rotation=Euler((math.pi/2,0,0)).to_quaternion()
    space.region_3d.view_perspective='ORTHO'
    space.region_3d.view_location=center
    space.region_3d.view_distance=span
    space.overlay.show_overlays=False
    space.shading.type='MATERIAL'

def setup_camera(scene,center,distance,scale,tilt):
    camera=bpy.data.cameras.new(scene.name+' portrait lens')
    obj=bpy.data.objects.new('Camera | '+scene.name,camera);scene.collection.objects.link(obj)
    obj.location=Vector(center)+Vector((distance*tilt,-distance,distance*.055))
    obj.rotation_euler=(Vector(center)-obj.location).to_track_quat('-Z','Y').to_euler()
    camera.type='ORTHO';camera.ortho_scale=scale;camera.clip_end=max(1000,distance*10)
    scene.camera=obj;return obj

def studio(scene,center,scale):
    scene.world=bpy.data.worlds.new(scene.name+' ambient');scene.world.use_nodes=True
    bg=scene.world.node_tree.nodes['Background'];bg.inputs['Color'].default_value=(.40,.46,.46,1);bg.inputs['Strength'].default_value=.60
    for k,(dx,dy,dz,power,color) in enumerate([(-2,-3,4,280,(1,.87,.73)),(3,-2,2,170,(.76,.88,1)),(1,2,3,340,(.81,1,.94))]):
        light=bpy.data.lights.new('Studio softbox','AREA');light.energy=power*scale**2;light.shape='DISK';light.size=scale*2.6;light.color=color
        obj=bpy.data.objects.new('Softbox '+str(k+1),light);scene.collection.objects.link(obj)
        obj.location=Vector(center)+Vector((dx,dy,dz))*scale
        obj.rotation_euler=(Vector(center)-obj.location).to_track_quat('-Z','Y').to_euler()
    scene.render.engine='CYCLES';scene.cycles.samples=12;scene.cycles.use_denoising=True
    scene.render.resolution_x=920;scene.render.resolution_y=1024;scene.render.resolution_percentage=100

for row in roster:
    name=row['bossName'];slug=row['file'];num=row['number']
    # A clean character-local namespace keeps rig driver and animation targets stable during import.
    scene=bpy.data.scenes.new(f"{num:02d}  {name}");window.scene=scene
    bpy.ops.import_scene.gltf(filepath=str(work/'sources'/(slug+'.glb')))
    collection=bpy.data.collections.new(f"{num:02d} | {name}");scene.collection.children.link(collection)
    body=[o for o in scene.objects if o.type in ('MESH','ARMATURE','EMPTY') and not any(c.name.startswith('glTF_not_exported') for c in o.users_collection)]
    for obj in body:
        for owner in list(obj.users_collection):owner.objects.unlink(obj)
        collection.objects.link(obj)
        if obj.type=='ARMATURE':
            obj.data.pose_position='REST'
            obj.hide_render=True
            obj.show_in_front=False
    # Bound the actual vertex positions, excluding Blender's hidden bone display shapes.
    bpy.context.view_layer.update();graph=bpy.context.evaluated_depsgraph_get()
    low=Vector((1e8,1e8,1e8));high=-low
    for obj in body:
        if obj.type!='MESH':continue
        ev=obj.evaluated_get(graph);world=ev.matrix_world
        for vertex in ev.data.vertices:
            q=world@vertex.co
            for k in range(3):low[k]=min(low[k],q[k]);high[k]=max(high[k],q[k])
    center=(low+high)*.5;size=high-low
    if min(size)<=0 or max(size)>1000:raise ValueError((name,size))
    collection.asset_mark();collection.asset_data.description=row['title']+' | '+row['biome'].title()
    collection['campaignMission']=row['missionId'];collection['region']=row['biome']
    scene['guardian']=name
    studio(scene,center,max(size)*.8);setup_camera(scene,center,max(size)*4,max(size.x*1.18,size.z*1.12)*1.10,.11)
    # The wider T-pose is kept for model editing. Gallery spacing fits that silhouette.
    factor=min(3.22/size.z,3.58/size.x)
    views.append((collection,center.copy(),low.z,factor))
    print('GUARDIAN',slug,len(body),tuple(round(v,3) for v in size),flush=True)

window.scene=gallery
for index,(coll,center,zmin,factor) in enumerate(views):
    x=((index%4)-1.5)*4.25;z=(2-index//4)*3.95
    obj=bpy.data.objects.new(coll.name,None);gallery.collection.objects.link(obj)
    obj.instance_type='COLLECTION';obj.instance_collection=coll;obj.scale=(factor,)*3
    obj.location=(x-center.x*factor,-center.y*factor,z-zmin*factor)
    obj.empty_display_size=.15
studio(gallery,(0,0,5.51),11)
setup_camera(gallery,(0,0,5.59),42,17.6,0)
gallery.render.resolution_x=1584;gallery.render.resolution_y=1116
for scr in bpy.data.screens:
    for area in scr.areas:
        if area.type=='VIEW_3D':frame_view(area.spaces.active,(0,0,5.59),20.2)
bpy.ops.object.select_all(action='DESELECT')
gallery['guide']='Choose a numbered scene for the individual rig. Meshes and images are embedded. Max opens in T-pose.'
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(out),compress=True)
