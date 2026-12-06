"""Place editable library meshes at the coordinates sampled from a live campaign seed."""
import bpy,json,sys,math
from pathlib import Path
from mathutils import Vector
root=Path.cwd()
layout=json.loads(Path(sys.argv[sys.argv.index('--')+1]).read_text())
bpy.ops.wm.open_mainfile(filepath=str(root/'assets/source-art/world/ZEK_WORLD.blend'))
original=bpy.context.scene;original.name='ZEK_WORLD • modular asset library'
scene=bpy.data.scenes.new('Playable campaign • '+str(layout['seed']));bpy.context.window.scene=scene
def group(n):
 c=bpy.data.collections.new(n);scene.collection.children.link(c);return c
objects=group('Campaign • planted and built environment');terrain=group('Campaign • terrain and hydrology');collisions=group('Collision surveys');views=group('Cameras and lighting')
def color_material(n):
 m=bpy.data.materials.new(n);m.use_nodes=True;nt=m.node_tree;p=nt.nodes['Principled BSDF'];a=nt.nodes.new('ShaderNodeVertexColor');a.layer_name='Ground strata';nt.links.new(a.outputs['Color'],p.inputs['Base Color']);p.inputs['Roughness'].default_value=.86;return m
def coords(x,y,z):return (x,-z,y)
for key in ['land','horizon']:
 d=layout[key];pos=d['pos'];vv=[coords(*pos[i:i+3]) for i in range(0,len(pos),3)];indices=d['indices'];faces=[indices[i:i+3] for i in range(0,len(indices),3)]
 mesh=bpy.data.meshes.new(key);mesh.from_pydata(vv,[],faces);mesh.update()
 c=mesh.color_attributes.new(name='Ground strata',type='BYTE_COLOR',domain='POINT')
 cols=[];rgb=d['colors']
 for i in range(0,len(rgb),3):cols.extend([*rgb[i:i+3],1])
 c.data.foreach_set('color',cols);mat=color_material(key+' • regional pigment');mesh.materials.append(mat)
 ob=bpy.data.objects.new('Campaign heightfield' if key=='land' else 'Outer continental shelf',mesh);terrain.objects.link(ob)
 if key=='land':
  albedo=bpy.data.images.load(str(root/'assets/models/environment/zek-world/campaign-albedo.webp'));albedo.pack()
  uv=mesh.uv_layers.new(name='Campaign ground survey');vals=[]
  for loop in mesh.loops:
   pt=vv[loop.vertex_index];vals.extend([(pt[0]+90)/180,(pt[1]+90)/180])
  uv.data.foreach_set('uv',vals);nt=mat.node_tree;tx=nt.nodes.new('ShaderNodeTexImage');tx.image=albedo;mix=nt.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1
  nt.links.new(tx.outputs[0],mix.inputs[1]);nt.links.new(nt.nodes.get('Color Attribute').outputs['Color'] if nt.nodes.get('Color Attribute') else next(n for n in nt.nodes if n.type=='VERTEX_COLOR').outputs[0],mix.inputs[2]);nt.links.new(mix.outputs[0],nt.nodes['Principled BSDF'].inputs['Base Color'])
bpy.ops.mesh.primitive_plane_add(size=205,location=(0,0,layout['water']));water=bpy.context.object;water.name='Survey water level'
for c in list(water.users_collection):c.objects.unlink(water)
terrain.objects.link(water);mat=bpy.data.materials.new('Tidal water');mat.diffuse_color=(.048,.20,.21,.85);mat.use_nodes=True;p=mat.node_tree.nodes['Principled BSDF'];p.inputs['Base Color'].default_value=(.038,.13,.16,1);p.inputs['Roughness'].default_value=.25;p.inputs['Metallic'].default_value=.37;water.data.materials.append(mat)
for i,r in enumerate(layout['objects']):
 source=bpy.data.objects.get(r['type']+'_L0')
 if not source:continue
 o=bpy.data.objects.new(r['type']+' • '+str(i+1),source.data);objects.objects.link(o);o.location=coords(r['x'],r['y'],r['z']);o.scale=(r['s'],)*3;o.rotation_euler.z=r['yaw']
for i,d in enumerate(layout['collisions']):
 o=bpy.data.objects.new('Collision footing • '+str(i+1),None);collisions.objects.link(o);o.empty_display_type='CIRCLE';o.empty_display_size=d['r'];o.location=(d['x'],-d['z'],4)
collisions.hide_viewport=True
for i,s in enumerate(layout['sites']):
 target=Vector(coords(s['x'],s['y']+3.5,s['z']));cam=bpy.data.cameras.new(s['label']);o=bpy.data.objects.new(s['label']+' • inspection',cam);views.objects.link(o);o.location=target+Vector((-12,-22,8));o.rotation_euler=(target-o.location).to_track_quat('-Z','Y').to_euler();cam.lens=35;cam.clip_end=600
 if i==1:scene.camera=o
sun=bpy.data.lights.new('Western key','SUN');sun.energy=3.0;sun.angle=.16;o=bpy.data.objects.new('Western key',sun);views.objects.link(o);o.rotation_euler=(.56,-.61,-.42)
scene.world=bpy.data.worlds.new('Marine atmosphere');scene.world.use_nodes=True;bg=scene.world.node_tree.nodes.get('Background');bg.inputs[0].default_value=(.47,.62,.71,1);bg.inputs[1].default_value=.52
scene.render.engine='CYCLES';scene.cycles.samples=20;scene.render.resolution_x=1200;scene.render.resolution_y=800;scene.render.resolution_percentage=100
for a in bpy.context.screen.areas:
 if a.type=='VIEW_3D':a.spaces.active.region_3d.view_distance=175;a.spaces.active.region_3d.view_location=(0,0,4);a.spaces.active.shading.color_type='VERTEX';a.spaces.active.overlay.show_overlays=False
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'assets/source-art/world/Campaign-Planet.blend'),compress=True)
