"""Build the chapter-one corridor and export its mesh and collision metadata."""
from pathlib import Path

import bpy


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


def wall_strip(name, width, height, x, y, material, solid=False):
    spans = ((-28, 2),) if x < 0 else ((-28, staff_opening[0]), (staff_opening[1], 2))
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

box("End wall", (3.3, 3.06, .20), (0, 1.53, 1.90), paint, True)
for side in (-1, 1):
    box("Ward jamb wall", (.80, 3.06, .20), (side * 1.25, 1.53, -27.90), paint, True)
box("Ward lintel wall", (1.7, .82, .20), (0, 2.65, -27.90), paint, True)
box("Ward threshold", (1.7, .10, .25), (0, -.05, -27.97), steel, True)

for z in (-3.5, -12, -21.2):
    for side in (-1, 1):
        x = side * 1.49
        offset = z + (1.4 if side > 0 else 0)
        leaf = box("Side door", (.075, 2.10, 1.02), (x, 1.05, offset), door)
        for edge in (-.56, .56):
            box("Door jamb", (.11, 2.18, .07), (x, 1.09, offset + edge), steel)
        box("Door lintel", (.11, .07, 1.19), (x, 2.18, offset), steel)
        window = box("Observation glass", (.012, .40, .19), (side * 1.446, 1.66, offset), glass)
        plate = box("Handle plate", (.025, .16, .055), (side * 1.44, 1.02, offset + .34), steel)
        handle = box("Handle", (.055, .025, .12), (side * 1.40, 1.05, offset + .29), steel)
        if side > 0 and z == -21.2:
            hinge = marker("StaffHinge", x, 0, staff_z - .51)
            for detail in (leaf, window, plate, handle):
                detail.parent = hinge
                detail.location -= hinge.location
            marker("StaffSign", 1.444, 1.985, staff_z)["patientName"] = "PERSONAL"

for side, name in ((-1, "Left"), (1, "Right")):
    hinge = marker("WardHinge" + name, side * .85, 0, -27.75)
    x = side * .425
    details = (
        box("Ward double door", (.846, 2.20, .085), (x, 1.11, -27.75), door),
        box("Ward window", (.29, .55, .013), (x, 1.59, -27.70), glass),
        box("Push plate", (.13, .34, .021), (x / 3, 1.05, -27.69), steel),
    )
    for detail in details:
        detail.parent = hinge
        detail.location -= hinge.location
box("Ward door header", (1.84, .09, .12), (0, 2.275, -27.73), steel)
marker("WardSign", 0, 2.52, -27.76)
for patient, x, z in (("Kevin", -1.448, -3.50), ("David", 1.448, -2.10), ("Max", -1.448, -12.00)):
    marker(f"PatientSign{patient}", x, 1.985, z)["patientName"] = patient

for index, z in enumerate((-0.6, -6.3, -12.0, -17.7, -23.4, -26.6)):
    marker(f"TrofferMount{index}", 0, 2.925, z)

marker("Spawn", 0, .90, .85)
output = ROOT / "public" / "assets" / "models" / "corridor.glb"
output.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", export_extras=True)
