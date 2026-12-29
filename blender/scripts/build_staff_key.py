"""Normalize the licensed brass key to point along +X and export its PBR asset."""
from math import hypot, pi
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gltf_import import load_asset

ROOT = Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
load_asset(ROOT / "blender/sources/staff-door-key/brass-key.glb")
objects = list(bpy.context.selected_objects)
bpy.context.view_layer.update()
points = [obj.matrix_world @ vertex.co for obj in objects if obj.type == "MESH" for vertex in obj.data.vertices]
low = min(point.x for point in points)
high = max(point.x for point in points)
end_width = (high - low) * .30


def width(points_at_end):
    spans = [max(p[axis] for p in points_at_end) - min(p[axis] for p in points_at_end) for axis in (1, 2)]
    return hypot(*spans)


left = width([p for p in points if p.x < low + end_width])
right = width([p for p in points if p.x > high - end_width])
pivot = bpy.data.objects.new("Staff key · blade +X", None)
bpy.context.scene.collection.objects.link(pivot)
for obj in objects:
    if obj.parent not in objects:
        obj.parent = pivot
        obj.location -= Vector(((low + high) / 2, 0, 0))
if right > left:
    pivot.rotation_euler.z = pi

for image in bpy.data.images:
    w, h = image.size
    if max(w, h) > 1024:
        ratio = 1024 / max(w, h)
        image.scale(round(w * ratio), round(h * ratio))
    if w and h:
        image.pack()

bpy.ops.export_scene.gltf(filepath=str(ROOT / "public/assets/models/staff-key.glb"), export_format="GLB",
                         export_image_format="WEBP", export_meshopt_compression_enable=True)
