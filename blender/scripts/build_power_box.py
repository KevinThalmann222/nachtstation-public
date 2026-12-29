"""Export the supplied Poly Haven switch cabinet in its open, evaluated pose."""
from pathlib import Path

import bpy


ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "blender/sources/power-box/power_box_01_4k.blend"
OUTPUT = ROOT / "public/assets/models/power-box.glb"

bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
graph = bpy.context.evaluated_depsgraph_get()
export = []
for name in ("power_box_01_box", "power_box_01_door"):
    source = bpy.data.objects[name].evaluated_get(graph)
    mesh = bpy.data.meshes.new_from_object(source, depsgraph=graph, preserve_all_data_layers=True)
    baked = bpy.data.objects.new(name + "_export", mesh)
    bpy.context.scene.collection.objects.link(baked)
    baked.matrix_world = source.matrix_world.copy()
    export.append(baked)

for image in bpy.data.images:
    width, height = image.size
    if not width or not height:
        continue
    ratio = min(1, 1024 / max(width, height))
    if ratio < 1:
        image.scale(round(width * ratio), round(height * ratio))
    image.pack()

for obj in bpy.context.view_layer.objects:
    obj.select_set(False)
for obj in export:
    obj.select_set(True)
bpy.context.view_layer.objects.active = export[0]
bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format="GLB", use_selection=True,
                         export_image_format="WEBP", export_meshopt_compression_enable=True,
                         export_animations=False)
