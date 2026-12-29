"""Build the chapter-one corridor and export its mesh and collision metadata."""
from pathlib import Path
import sys

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gltf_import import load_asset

ROOT = Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = "METRIC"


def material(name, color, roughness=0.8, metallic=0, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Emission Color"].default_value = (*color, 1)
    shader.inputs["Emission Strength"].default_value = emission
    mat.diffuse_color = (*color, 1)
    return mat


plaster = material("Wall plaster", (0.60, 0.57, 0.45))
paint = material("Wall paint", (0.28, 0.39, 0.29))
floor = material("Floor", (0.31, 0.30, 0.25), 0.44)
ceiling = material("Ceiling", (0.40, 0.39, 0.34))
rubber = material("Rubber", (0.065, 0.075, 0.062))
steel = material("Steel", (0.20, 0.23, 0.22), 0.32, 0.72)
door = material("Door enamel", (0.23, 0.31, 0.26), 0.49)
glass = material("Wired glass", (0.048, 0.065, 0.051), 0.25, 0.19)


def box(name, size, position, mat, solid=False):
    # Author positions in Three.js axes, then convert to Blender Z-up.
    x, y, z = position
    width, height, depth = size
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -z, y))
    obj = bpy.context.object
    obj.name = name
    obj.scale = (width, depth, height)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if solid:
        obj["colliderSize"] = list(size)
    for face in obj.data.polygons:
        axis = max(range(3), key=lambda index: abs(face.normal[index]))
        u, v = [(1, 2), (0, 2), (0, 1)][axis]
        for loop_index in face.loop_indices:
            vertex = obj.data.vertices[obj.data.loops[loop_index].vertex_index]
            point = obj.matrix_world @ vertex.co
            obj.data.uv_layers.active.data[loop_index].uv = (point[u] / 2.7, point[v] / 2.7)
    return obj


def marker(name, x, y, z):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.location = (x, -z, y)
    return obj


staff_z = -19.8
staff_opening = (staff_z - .53, staff_z + .53)
decorative_doors = {-1: (-12, -3.5), 1: (-10.6, -2.1)}


def wall_strip(name, width, height, x, y, material, solid=False):
    side = -1 if x < 0 else 1
    openings = sorted([staff_opening] + [(z - .53, z + .53) for z in decorative_doors[side]])
    spans = zip([-28] + [end for _, end in openings], [start for start, _ in openings] + [2])
    for start, end in spans:
        box(name, (width, height, end - start), (x, y, (start + end) / 2), material, solid)


box("Floor slab", (3.4, .22, 30), (0, -.11, -13), floor, True)
box("Ceiling slab", (3.4, .22, 30), (0, 3.17, -13), ceiling, True)
for side in (-1, 1):
    x = side * 1.65
    wall_strip("Upper wall", .24, 1.90, x, 2.11, plaster, True)
    wall_strip("Lower wall", .24, 1.16, x, .58, paint, True)
    wall_strip("Wall rail", .07, .065, side * 1.51, 1.16, steel)
    wall_strip("Skirting", .04, .13, side * 1.52, .065, rubber)
    box("Floor border", (.12, .005, 30), (side * 1.37, .001, -13), rubber)

box("Staff transom", (.24, .88, 1.06), (1.65, 2.62, staff_z), plaster, True)
box("Staff threshold", (.32, .012, 1.06), (1.65, .006, staff_z), steel)
staff_depth, staff_width = 3.55, 2.94
staff_center_x = 1.67 + staff_depth / 2
box("Staff floor", (staff_depth, .22, staff_width), (staff_center_x, -.11, staff_z), floor, True)
box("Staff ceiling", (staff_depth, .20, staff_width), (staff_center_x, 2.62, staff_z), ceiling, True)
box("Staff end wall", (.18, 2.52, staff_width), (5.20, 1.26, staff_z), plaster, True)
for direction in (-1, 1):
    wall_z = staff_z + direction * (staff_width / 2 - .08)
    box("Staff lower return", (staff_depth, 1.16, .16), (staff_center_x, .58, wall_z), paint, True)
    box("Staff upper return", (staff_depth, 1.36, .16), (staff_center_x, 1.84, wall_z), plaster, True)
    box("Staff skirting", (staff_depth, .075, .027), (staff_center_x, .038, wall_z - direction * .083), rubber)
box("Staff back skirting", (.027, .075, staff_width - .32), (5.104, .038, staff_z), rubber)

box("Archive transom", (.24, .88, 1.06), (-1.65, 2.62, staff_z), plaster, True)
box("Archive threshold", (.32, .012, 1.06), (-1.65, .006, staff_z), steel)
box("Archive floor", (3.15, .22, 2.76), (-3.22, -.11, staff_z), floor, True)
box("Archive ceiling", (3.15, .20, 2.76), (-3.22, 2.62, staff_z), ceiling, True)
box("Archive end wall", (.18, 2.52, 2.76), (-4.80, 1.26, staff_z), plaster, True)
for direction in (-1, 1):
    wall_z = staff_z + direction * 1.30
    box("Archive lower wall", (3.15, 1.16, .16), (-3.22, .58, wall_z), paint, True)
    box("Archive upper wall", (3.15, 1.36, .16), (-3.22, 1.84, wall_z), plaster, True)
for z in (staff_z - .58, staff_z + .58):
    box("Archive steel cabinet", (.44, 1.88, 1.02), (-4.34, .94, z), door, True)
    box("Archive cabinet split", (.019, 1.78, .016), (-4.111, .94, z), rubber)
    for dz in (-.11, .11):
        box("Archive cabinet handle", (.045, .15, .02), (-4.09, .96, z + dz), steel)
marker("ArchiveCabinetSeven", -4.10, 1.57, staff_z - .58)["patientName"] = "07"
marker("ArchiveSign", -1.444, 1.99, staff_z)["patientName"] = "ARCHIV B"
marker("ArchiveLock", -1.494, 1.32, staff_z + .76)

box("End wall", (3.3, 3.06, .20), (0, 1.53, 1.90), paint, True)
for side in (-1, 1):
    box("Ward jamb wall", (.80, 3.06, .20), (side * 1.25, 1.53, -27.90), paint, True)
box("Ward lintel wall", (1.7, .82, .20), (0, 2.65, -27.90), paint, True)
box("Ward threshold", (1.7, .10, .25), (0, -.05, -27.97), steel, True)

load_asset(ROOT / "blender/sources/archive-door/security-door.glb")
prototype = list(bpy.context.selected_objects)
leaf_source = next(obj for obj in prototype if obj.name == "door")


def security_door(side, z, hinge_name=None):
    from math import pi

    frame = marker("Security door assembly", side * 1.612, 0, z)
    frame.rotation_euler.z = -side * pi / 2
    placed = {}
    for original in prototype:
        copy = original.copy()
        bpy.context.scene.collection.objects.link(copy)
        placed[original] = copy
    for original, copy in placed.items():
        copy.parent = placed.get(original.parent, frame)
        copy.matrix_parent_inverse.identity()
        copy.matrix_basis = original.matrix_basis.copy()
    if hinge_name:
        bpy.context.view_layer.update()
        leaf = placed[leaf_source]
        transform = leaf.matrix_world.copy()
        x, y, height = transform.translation
        hinge = marker(hinge_name, x, height, -y)
        bpy.context.view_layer.update()
        leaf.parent = hinge
        leaf.matrix_world = transform


for side, positions in decorative_doors.items():
    for z in positions:
        security_door(side, z)
        box("Side door transom", (.24, .88, 1.06), (side * 1.65, 2.62, z), plaster, True)
        box("Recess behind side door", (.14, 2.19, 1.08), (side * 1.84, 1.095, z), rubber, True)
security_door(-1, staff_z, "ArchiveHinge")
security_door(1, staff_z, "StaffHinge")
marker("StaffSign", 1.444, 1.985, staff_z)["patientName"] = "PERSONAL"
for obj in prototype:
    bpy.data.objects.remove(obj, do_unlink=True)

load_asset(ROOT / "blender/library/hospital-corridor-end-doors/lod0.glb")
double_door = list(bpy.context.selected_objects)
for side, name in ((-1, "Left"), (1, "Right")):
    hinge = marker("WardHinge" + name, side * .85, .012, -27.75)
    suffix = "L" if side < 0 else "R"
    leaf = next(obj for obj in double_door if obj.name == f"end_door_{suffix}")
    leaf.parent = hinge
    leaf.matrix_parent_inverse.identity()
    leaf.location = (0, 0, 0)
    leaf.scale = (.950, 1, 1.052)
    handle = box("Ward brushed steel push rail", (.32, .034, .039), (side * .27, 1.035, -27.679), steel)
    handle.parent = hinge
    handle.location -= hinge.location
    for offset in (-.121, .121):
        support = box("Ward push rail standoff", (.030, .041, .058),
                      (side * .27 + offset, 1.035, -27.708), steel)
        support.parent = hinge
        support.location -= hinge.location
for obj in double_door:
    if obj.name in {"end", "end_shell"}:
        bpy.data.objects.remove(obj, do_unlink=True)
box("Ward door header", (1.84, .09, .12), (0, 2.275, -27.73), steel)
marker("WardSign", 0, 2.52, -27.76)
for patient, x, z in (("Kevin", -1.448, -3.50), ("David", 1.448, -2.10), ("Max", -1.448, -12.00)):
    marker(f"PatientSign{patient}", x, 1.985, z)["patientName"] = patient

for index, z in enumerate((-0.6, -6.3, -12.0, -17.7, -23.4, -26.6)):
    marker(f"TrofferMount{index}", 0, 2.925, z)

marker("Spawn", 0, .90, .85)
output = ROOT / "public" / "assets" / "models" / "corridor.glb"
output.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", export_extras=True,
                         export_image_format="WEBP", export_meshopt_compression_enable=True)
