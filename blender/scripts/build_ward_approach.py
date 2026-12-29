"""Export the selected hospital props from the local asset bundle."""
from math import pi
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[2]
ARCHIVE = ROOT / "blender/sources/WEBGAME-HORROR_Krankenhaus_Assets.zip"
OUTPUT = ROOT / "public/assets/models/ward-approach.glb"
PROPS = (
    ("wheelchair_01", (1.025, -.005, -6.85), -.12, True),
    ("korean_fire_extinguisher_01", (-1.396, .025, -26.28), pi / 2, True),
    ("industrial_wall_lamp", (-1.526, 2.34, -26.28), pi / 2, False),
)


def place(source, name, position, yaw, solid):
    bpy.ops.import_scene.gltf(filepath=str(source), import_pack_images=True)
    objects = list(bpy.context.selected_objects)
    group = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(group)
    for obj in objects:
        if obj.parent not in objects:
            obj.parent = group
    x, y, z = position
    group.location = (x, -z, y)
    group.rotation_euler.z = yaw
    bpy.context.view_layer.update()

    if solid:
        corners = [obj.matrix_world @ Vector(corner) for obj in objects if obj.type == "MESH"
                   for corner in obj.bound_box]
        lo = Vector(tuple(min(c[i] for c in corners) for i in range(3)))
        hi = Vector(tuple(max(c[i] for c in corners) for i in range(3)))
        size = hi - lo
        marker = bpy.data.objects.new(name + "_collision", None)
        bpy.context.scene.collection.objects.link(marker)
        marker.location = (lo + hi) / 2
        marker["colliderSize"] = [size.x, size.z, size.y]


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = "METRIC"
with TemporaryDirectory(prefix="nachtstation-props-") as directory, ZipFile(ARCHIVE) as archive:
    for name, position, yaw, solid in PROPS:
        entry = f"horror_hospital/models/{name}.glb"
        place(Path(archive.extract(entry, directory)), name, position, yaw, solid)
    for image in bpy.data.images:
        width, height = image.size
        if max(width, height) > 1024:
            ratio = 1024 / max(width, height)
            image.scale(round(width * ratio), round(height * ratio))
            image.pack()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format="GLB",
                             export_extras=True, export_image_format="WEBP",
                             export_meshopt_compression_enable=True, export_animations=False)
