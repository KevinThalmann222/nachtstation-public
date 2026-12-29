"""Assemble the personnel room props from local CC0 sources and export them as one GLB."""
from math import pi
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gltf_import import load_asset

ROOT = Path(__file__).resolve().parents[2]
SOURCES = ROOT / "blender/sources/staff-room"
LIBRARY = ROOT / "blender/library"
OUTPUT = ROOT / "public/assets/models/staff-room.glb"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = "METRIC"


def point(position):
    x, y, z = position
    return Vector((x, -z, y))


def marker(name, position, size=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = point(position)
    if size:
        obj["colliderSize"] = list(size)
    return obj


def material(name, color, roughness=.66, metalness=0):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metalness
    return result


def box(name, size, position, finish, bevel=.004):
    bpy.ops.mesh.primitive_cube_add(size=1, location=point(position))
    obj = bpy.context.object
    obj.name = name
    width, height, depth = size
    obj.scale = (width, depth, height)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(finish)
    if bevel:
        edge = obj.modifiers.new("Rounded edges", "BEVEL")
        edge.width = bevel
        edge.segments = 2
        obj.modifiers.new("Face normals", "WEIGHTED_NORMAL")
    return obj


def place(source, name, position, yaw=0, pitch=0):
    load_asset(source)
    imported = list(bpy.context.selected_objects)
    group = marker(name, position)
    for obj in imported:
        if obj.parent not in imported:
            obj.parent = group
    group.rotation_euler = (pitch, 0, yaw)
    bpy.context.view_layer.update()
    corners = [obj.matrix_world @ Vector(corner) for obj in imported if obj.type == "MESH"
               for corner in obj.bound_box]
    lift = position[1] - min(c.z for c in corners)
    group.location.z += lift
    for corner in corners:
        corner.z += lift
    minimum = Vector(tuple(min(c[i] for c in corners) for i in range(3)))
    maximum = Vector(tuple(max(c[i] for c in corners) for i in range(3)))
    return minimum, maximum


def collision(name, minimum, maximum):
    center, size = (minimum + maximum) / 2, maximum - minimum
    marker(name, (center.x, center.z, -center.y), (size.x, size.z, size.y))


steel = material("Staff enamel", (.14, .18, .16), .60, .28)
trim = material("Dark aged fixture steel", (.09, .095, .083), .53, .58)
glass = material("Staff diffuser", (.42, .44, .36), .46)
paper = material("Folded paper", (.47, .41, .29), .86)
place(SOURCES / "tall-lockers.glb", "Staff Lockers", (3.24, 0, -21.15))
marker("Staff locker collision", (3.24, 1.04, -20.89), (1.20, 2.08, .51))
box("Locker shelf", (.274, .021, .37), (3.10, 1.04, -20.89), steel)
box("Folded roster backing", (.208, .278, .004), (3.10, 1.40, -21.025), paper, .001)
marker("StaffRoster", (3.10, 1.40, -21.021))
place(SOURCES / "cassette-player/cassette_player_1k.gltf", "Staff recorder", (3.10, 1.052, -20.80),
      yaw=.10, pitch=-pi / 2)
marker("StaffTape", (3.10, 1.105, -20.80))

desk_bottom, desk_top = place(SOURCES / "metal-office-desk/metal_office_desk_1k.gltf", "Staff desk",
                              (4.72, 0, -19.54), yaw=-pi / 2)
collision("Staff desk collision", desk_bottom, desk_top)
chair = place(SOURCES / "painted_wooden_chair_01.glb", "Staff chair", (3.91, 0, -18.85), yaw=1.36)
collision("Staff chair collision", *chair)
place(LIBRARY / "lying-book-stack/lod0.glb", "Staff handover books", (4.68, desk_top.z + .002, -19.67), yaw=-.32)
box("Staff desk loose sheet", (.28, .003, .211), (4.52, desk_top.z + .004, -19.28), paper, .0007).rotation_euler.z = -.16

box("Staff ceiling light housing", (1.25, .055, .23), (3.67, 2.49, -19.80), trim)
box("Staff ceiling light glass", (1.13, .021, .16), (3.67, 2.453, -19.80), glass)
marker("StaffLight", (3.67, 2.412, -19.80))

for image in bpy.data.images:
    width, height = image.size
    if max(width, height) > 1024:
        ratio = 1024 / max(width, height)
        image.scale(round(width * ratio), round(height * ratio))
    if width and height:
        image.pack()

bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format="GLB", export_extras=True,
                         export_image_format="WEBP", export_meshopt_compression_enable=True,
                         export_apply=True, export_animations=False)
