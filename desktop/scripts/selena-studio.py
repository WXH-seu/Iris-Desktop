"""Blender 5.0 background importer for Iris' local HD variants."""
import json
from pathlib import Path

import bpy
from mathutils import Vector
from io_scene_gltf2.blender.imp import mesh

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'models'
OUTPUT.mkdir(exist_ok=True)

def point_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()

def setup(folder, title):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 1
    path = ROOT / 'assets' / folder
    manifest = json.loads((path / 'manifest.json').read_text('utf-8'))
    glb = path / 'iris-hd.glb'
    with glb.open('rb') as f:
        f.seek(12)
        size = int.from_bytes(f.read(4), 'little')
        f.read(4)
        data = json.loads(f.read(size))
    # Blender 5.0 builds buffers in encounter order, then reads them in set
    # order. Keep attribute iteration stable for this import only.
    stash = vars(mesh).get('set')
    mesh.set = dict.fromkeys
    try:
        assert bpy.ops.import_scene.gltf(filepath=str(glb)) == {'FINISHED'}
    finally:
        if stash is None:
            del mesh.set
        else:
            mesh.set = stash
    scene = bpy.context.scene
    scene.name = title
    scene.view_settings.view_transform = 'Standard'
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 32
    scene.cycles.transparent_max_bounces = 16
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 1600
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    world = bpy.data.worlds.new('Iris Softbox')
    world.use_nodes = True
    world.node_tree.nodes.get('Background').inputs[0].default_value = (.48,.48,.54,1)
    scene.world = world
    hidden = set(manifest['contexts']['menu']['hiddenNodes'])
    # Identical front/back copies use separate winding in the desktop renderer.
    # Cycles traces both sides. Leave one side visible and keep the other editable.
    paired = ({'Alpha02_1','Alpha03_1','Alpha04','Alpha05','Alpha06','Alpha07','Down02','Upper'}
              if folder.endswith('9271') else {'Alpha07','Alpha08','Alpha06'})
    accessories = bpy.data.collections.new('Iris • Accessories')
    scene.collection.children.link(accessories)
    for i,n in enumerate(data['nodes']):
        if 'mesh' not in n:
            continue
        obj = bpy.data.objects[n['name']]
        mat = obj.active_material
        meta = data['materials'][data['meshes'][n['mesh']]['primitives'][0]['material']]['extras']
        obj.hide_render = obj.hide_viewport = i in hidden or obj.name[18:] in paired or meta['family'] in ('effect', 'sparkle')
        obj['iris_node_index'] = i
        assert obj.find_armature() is not None
        if obj.name.startswith('Iris_'):
            for col in list(obj.users_collection):
                col.objects.unlink(obj)
            accessories.objects.link(obj)
        if not mat or not mat.node_tree:
            continue
        mat.use_backface_culling = False
        if 'Alpha' in obj.name or 'Upper' in obj.name:
            obj.visible_shadow = False
        bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf:
            face = 'Face' in mat.name or 'Eye' in mat.name
            metal = any(t in mat.name for t in ('Metal','Jewelry','Filigree','Gold'))
            hair = 'Hair' in mat.name or 'Wisps' in mat.name
            bsdf.inputs['Roughness'].default_value = .30 if metal else .54 if hair else .84
            bsdf.inputs['Metallic'].default_value = .44 if metal else 0
            bsdf.inputs['Specular IOR Level'].default_value = .1 if face else .32
            if face or hair or 'Alpha' in obj.name:
                color = bsdf.inputs['Base Color']
                if color.is_linked:
                    mat.node_tree.links.new(color.links[0].from_socket,bsdf.inputs['Emission Color'])
                    bsdf.inputs['Emission Strength'].default_value = .16 if face else .08
            for nd in mat.node_tree.nodes:
                if nd.type == 'NORMAL_MAP':
                    nd.inputs['Strength'].default_value = .38
    studio = bpy.data.collections.new('Iris • Studio')
    scene.collection.children.link(studio)
    for label,loc,energy,radius,color in [
        ('Key',(2,3,3.3),99,3.1,(1,.92,.86)),
        ('Fill',(-2,2,1.7),52,2.4,(.87,.91,1)),
        ('Rim',(-1,-1.8,2.6),112,1.8,(.69,.78,1))]:
        light=bpy.data.lights.new(label,'AREA')
        light.energy,light.shape,light.size,light.color=energy,'DISK',radius,color
        obj=bpy.data.objects.new(label,light)
        studio.objects.link(obj)
        obj.location=loc
        point_at(obj,(0,0,1.25))
    for label,height,scale in [('Portrait',1.46,.74),('Full',.90,2.02)]:
        cam=bpy.data.cameras.new(label)
        cam.type='ORTHO'
        cam.ortho_scale=scale
        obj=bpy.data.objects.new(label,cam)
        studio.objects.link(obj)
        obj.location=(0,4,height)
        point_at(obj,(0,0,height))
        scene.camera=obj
    bpy.ops.object.select_all(action='DESELECT')
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            space=area.spaces.active
            space.overlay.show_overlays=False
            space.shading.type='SOLID'
            space.shading.light='FLAT'
            space.shading.color_type='TEXTURE'
            space.region_3d.view_rotation=scene.camera.rotation_euler.to_quaternion()
            space.region_3d.view_location=(0,0,.91)
            space.region_3d.view_distance=2.2
            space.region_3d.view_perspective='ORTHO'
    bpy.ops.file.pack_all()
    dest=OUTPUT/(title+'.blend')
    bpy.ops.wm.save_as_mainfile(filepath=str(dest),compress=True)
    bpy.ops.wm.open_mainfile(filepath=str(dest),load_ui=False)
    assert all(im.packed_file for im in bpy.data.images if im.source=='FILE')
    keys=[len(k.key_blocks)-1 for k in bpy.data.shape_keys]
    assert 46 in keys and 9 in keys and len(bpy.data.armatures)==1
    print('CHECK',folder,dest.stat().st_size,keys,len(bpy.data.images),len(bpy.data.collections['Iris • Accessories'].objects))

for suffix,title in [('9271','汐光曳影'),('9371','缘纺祈糸')]:
    setup('r5sailinnamd01'+suffix,title)
