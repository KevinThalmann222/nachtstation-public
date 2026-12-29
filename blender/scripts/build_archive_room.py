"""Assemble the archive in metres and export props, interaction mounts and colliders."""
from math import pi
from pathlib import Path
from random import Random
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gltf_import import load_asset

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "blender/sources/archive-room"
STAFF = ROOT / "blender/sources/staff-room"
LIBRARY = ROOT / "blender/library"
OUTPUT = ROOT / "public/assets/models/archive-room.glb"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = "METRIC"
rng = Random(31)
details = {}


def point(position):
    x, y, z = position
    return Vector((x, -z, y))


def marker(name, position, size=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.location = point(position)
    if size:
        obj["colliderSize"] = list(size)
    return obj


def material(name, color, roughness=.73, metalness=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metalness
    return mat


def part(name, size, position, finish, bevel=.004, yaw=0, parent=None, batch=True):
    width, height, depth = size
    bpy.ops.mesh.primitive_cube_add(size=1, location=point(position))
    obj = bpy.context.object
    obj.name = name
    obj.scale = width, depth, height
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler.z = yaw
    obj.data.materials.append(finish)
    if bevel:
        edge = obj.modifiers.new("Pressed edge", "BEVEL")
        edge.width, edge.segments = bevel, 2
        bpy.ops.object.modifier_apply(modifier=edge.name)
        normals = obj.modifiers.new("Panel normals", "WEIGHTED_NORMAL")
        bpy.ops.object.modifier_apply(modifier=normals.name)
    if parent:
        obj.parent = parent
    if batch:
        details.setdefault((parent, finish), []).append(obj)
    return obj


def place(source, name, position, yaw=0, scale=1, solid=False):
    load_asset(source)
    imported = list(bpy.context.selected_objects)
    group = marker(name, position)
    for obj in imported:
        if obj.parent not in imported:
            obj.parent = group
    group.rotation_euler.z = yaw
    group.scale = (scale,) * 3
    bpy.context.view_layer.update()
    corners = [obj.matrix_world @ Vector(corner) for obj in imported if obj.type == "MESH"
               for corner in obj.bound_box]
    low = Vector(tuple(min(c[i] for c in corners) for i in range(3)))
    high = Vector(tuple(max(c[i] for c in corners) for i in range(3)))
    lift = position[1] - low.z
    group.location.z += lift
    if solid:
        center, size = (low + high) / 2, high - low
        marker(name + " collision", (center.x, center.z + lift, -center.y), (size.x, size.z, size.y))
    bpy.context.view_layer.update()
    return high.z + lift, imported


steel = material("Archive olive enamel", (.126, .144, .125), .53, .25)
dark = material("Archive dark seam", (.035, .043, .039), .75, .25)
zinc = material("Worn zinc tracks", (.31, .315, .29), .36, .72)
paper = material("Archive worn paper", (.55, .46, .32), .91)
card = material("Archive brown fibreboard", (.30, .213, .135), .89)
folder_colors = [card, material("Archive dusty green linen", (.13, .179, .138)),
                 material("Archive faded burgundy", (.213, .088, .063))]
lens = material("Archive opal diffuser", (.42, .39, .30), .45)
led = material("Archive indicator lens", (.09, .16, .08), .29)

desk_top, _ = place(STAFF / "metal-office-desk/metal_office_desk_1k.gltf", "Archive reading table",
                    (-4.35, 0, -19.77), yaw=pi / 2, solid=True)
place(STAFF / "painted_wooden_chair_01.glb", "Displaced archive chair", (-4.98, 0, -18.93),
      yaw=-.84, solid=True)
place(LIBRARY / "lying-book-stack/lod0.glb", "Archive desk reading pile", (-4.30, desk_top, -19.55), yaw=-.2)
_, lamp = place(SOURCE / "desk-lamp/desk_lamp_arm_01_1k.gltf", "Swivel reading lamp",
                (-4.35, desk_top - .035, -20.21), yaw=-pi / 4, scale=.74)
bulb = [obj.matrix_world @ vertex.co for obj in lamp if obj.type == "MESH"
        for polygon in obj.data.polygons
        if obj.data.materials[polygon.material_index].name.startswith("desk_lamp_arm_01_light")
        for vertex in (obj.data.vertices[i] for i in polygon.vertices)]
if not bulb:
    raise RuntimeError("Archive lamp diffuser material missing")
bulb_center = sum(bulb, Vector((0, 0, 0))) / len(bulb)
marker("ArchiveDeskLamp", (bulb_center.x, bulb_center.z - .065, -bulb_center.y))

for x in (-2.47, -3.76, -5.13):
    place(SOURCE / "painted-bookshelf.glb", "Painted records shelf", (x, 0, -21.96),
          yaw=rng.uniform(-.035, .035), solid=True)
for x in (-2.66, -5.88):
    place(STAFF / "tall-lockers.glb", "Steel records lockers", (x, 0, -17.43),
          yaw=pi, solid=True)
place(SOURCE / "moving-boxes.glb", "Open transfer cartons", (-6.24, 0, -21.72), yaw=.25, solid=True)
place(LIBRARY / "waste-bin/lod0.glb", "Archive waste bin", (-3.47, 0, -18.11), yaw=.18, solid=True)
place(SOURCE / "junction-cabinet.glb", "Electrical controller enclosure", (-7.52, 1.29, -21.47), yaw=pi / 2)

cabinet_x, cabinet_z = -7.19, -20.44
marker("Archive cabinet collision", (cabinet_x, 1.02, cabinet_z), (.74, 2.04, 1.34))
for z in (cabinet_z - .65, cabinet_z + .65):
    part("Enamel cabinet side", (.74, 2.00, .038), (cabinet_x, 1.04, z), steel, .008)
for height in (.042, 2.022):
    part("Cabinet return", (.74, .065, 1.34), (cabinet_x, height, cabinet_z), steel, .009)
part("Cabinet back", (.034, 1.96, 1.30), (-7.536, 1.04, cabinet_z), dark)
for y, height in ((.462, .747), (1.75, .47)):
    part("Fixed cabinet panel", (.055, height, 1.228), (-6.824, y, cabinet_z), steel, .016)
    part("Set-back panel seam", (.012, .018, 1.141), (-6.792, y - height / 2 + .01, cabinet_z), dark, .001)
    part("Recess pull", (.027, .048, .248), (-6.782, y + .09, cabinet_z), zinc)

drawer = marker("ArchiveDrawer", (-6.824, 1.182, cabinet_z))
part("Drawer face", (.065, .627, 1.228), (0, 0, 0), steel, .018, parent=drawer)
part("Drawer pull recess", (.023, .079, .344), (.036, .01, 0), dark, .007, parent=drawer)
part("Brushed steel drawer pull", (.039, .026, .337), (.057, .025, 0), zinc, .006, parent=drawer)
part("Drawer tray", (.55, .027, 1.15), (-.30, -.27, 0), zinc, parent=drawer)
for z in (-.553, .553):
    part("Drawer rail", (.57, .079, .027), (-.30, -.211, z), zinc, parent=drawer)
part("Drawer rear rail", (.028, .114, 1.127), (-.573, -.199, 0), zinc, parent=drawer)
for i in range(8):
    z = -.47 + i * .128
    height = .51 + rng.uniform(-.023, .013)
    part("Suspended patient folder", (.265, height, .034),
         (-.29, -.25 + height / 2, z), folder_colors[i % len(folder_colors)],
         yaw=rng.uniform(-.12, .12), parent=drawer)
    part("Folder tab", (.103, .023, .019), (-.26, -.255 + height, z + .018), paper, .001, parent=drawer)
part("Mara patient file", (.252, .577, .036), (-.28, .043, .020), paper, yaw=.14, parent=drawer)
part("File reinforcement strip", (.215, .024, .012), (-.28, .322, .041), card, .001, parent=drawer)
file_anchor = marker("ArchivePatientFile", (-.23, .29, .10))
file_anchor.parent = drawer

part("Lock controller", (.052, .182, .227), (-6.779, 1.332, -20.001), dark, .013)
part("Lock LED", (.009, .021, .049), (-6.749, 1.365, -20.001), led, .003, batch=False)
marker("ArchiveCabinetControl", (-6.711, 1.29, -20.015))
marker("ArchiveCabinetPlate", (-6.79, 1.68, -20.44))
marker("ArchiveInstructionPlate", (-7.578, 1.51, -19.10))
for z in (-21.51, -21.46):
    part("Armoured cable", (.027, .75, .025), (-7.568, 2.141, z), dark, .006)
part("Cable tray", (4.62, .069, .103), (-5.18, 2.428, -22.11), zinc)
for x in (-7.17, -6.21, -5.25, -4.28, -3.31):
    part("Cable tray wall bracket", (.044, .124, .143), (x, 2.422, -22.121), dark)

part("Rear archive light housing", (1.04, .052, .178), (-5.93, 2.479, -20.10), dark, .011)
part("Rear archive light diffuser", (.958, .019, .125), (-5.93, 2.447, -20.10), lens, .004, batch=False)
marker("ArchiveOverheadLight", (-5.93, 2.421, -20.10))
marker("ArchiveDeskDocket", (-4.414, desk_top + .012, -19.89))

for x, y, z in [(-4.42, desk_top + .004, -19.89), (-4.08, desk_top + .005, -19.37),
                (-5.37, .007, -20.54), (-5.68, .006, -20.74), (-3.79, .005, -20.83),
                (-2.65, .006, -18.79), (-6.74, .007, -19.31)]:
    part("Loose file cover", (.198, .005, .278), (x, y, z), card, .001, rng.uniform(-.8, .8))
    part("Loose record", (.186, .003, .26), (x + .011, y + .004, z), paper, .001, rng.uniform(-.9, .9))

for (_, finish), parts in details.items():
    if len(parts) < 2:
        continue
    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    parts[0].name = finish.name + " details"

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
