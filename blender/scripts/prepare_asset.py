"""Import a local library GLB and prepare a reusable, metre-scale game asset."""
import argparse
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gltf_import import load_asset

ROOT = Path(__file__).resolve().parents[2]


def load_material(directory):
    """Build glTF-compatible nodes from a library set of PBR image maps."""
    material = bpy.data.materials.new(directory.name)
    material.use_nodes = True
    tree = material.node_tree
    shader = tree.nodes.get("Principled BSDF")

    def image(name, color_space):
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.image = bpy.data.images.load(str(directory / name), check_existing=True)
        texture.image.colorspace_settings.name = color_space
        texture.image.pack()
        return texture

    base = image("diffuse.jpg", "sRGB")
    normal = image("nor_gl.jpg", "Non-Color")
    arm = image("arm.jpg", "Non-Color")
    normal_map = tree.nodes.new("ShaderNodeNormalMap")
    channels = tree.nodes.new("ShaderNodeSeparateColor")
    tree.links.new(base.outputs["Color"], shader.inputs["Base Color"])
    tree.links.new(normal.outputs["Color"], normal_map.inputs["Color"])
    tree.links.new(normal_map.outputs["Normal"], shader.inputs["Normal"])
    tree.links.new(arm.outputs["Color"], channels.inputs["Color"])
    tree.links.new(channels.outputs["Green"], shader.inputs["Roughness"])
    tree.links.new(channels.outputs["Blue"], shader.inputs["Metallic"])
    settings = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    settings.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    ao = tree.nodes.new("ShaderNodeGroup")
    ao.node_tree = settings
    tree.links.new(channels.outputs["Red"], ao.inputs["Occlusion"])
    if (directory / "displacement.jpg").is_file():
        height = image("displacement.jpg", "Non-Color")
        height.label = "Height map for micro-relief (renderer)"
    return material


args = argparse.ArgumentParser()
args.add_argument("slug")
args.add_argument("--lod", choices=(0, 2), type=int, default=0)
args.add_argument("--width", type=float, help="Optional target width in metres")
args.add_argument("--output", type=Path)
args.add_argument("--collision", action="store_true", help="Export box collider metadata")
args.add_argument("--material", type=Path, help="Override imported materials with a PBR directory")
options = args.parse_args(sys.argv[sys.argv.index("--") + 1:])
library = ROOT / "blender" / "library"
source = (library / options.slug / f"lod{options.lod}.glb").resolve()
if not source.is_relative_to(library) or not source.is_file():
    args.error("Unknown local library asset")
if options.width is not None and options.width <= 0:
    args.error("Width must be positive")

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = "METRIC"
load_asset(source)
objects = list(bpy.context.scene.objects)
meshes = [obj for obj in objects if obj.type == "MESH"]
if not meshes:
    raise ValueError(f"No meshes in {source}")

corners = [obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
minimum = Vector(tuple(min(corner[i] for corner in corners) for i in range(3)))
maximum = Vector(tuple(max(corner[i] for corner in corners) for i in range(3)))
size = maximum - minimum
origin = Vector(((minimum.x + maximum.x) / 2, (minimum.y + maximum.y) / 2, minimum.z))
scale = options.width / size.x if options.width is not None else 1.0
group = bpy.data.objects.new(options.slug, None)
bpy.context.collection.objects.link(group)
for obj in objects:
    if obj.parent is None:
        obj.parent = group
        obj.location -= origin
group.scale = (scale,) * 3

if options.material:
    material = load_material(options.material.resolve())
    for obj in meshes:
        if not obj.data.uv_layers:
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.smart_project()
            bpy.ops.object.mode_set(mode="OBJECT")
        obj.data.materials.clear()
        obj.data.materials.append(material)
        for polygon in obj.data.polygons:
            polygon.material_index = 0

if options.collision:
    collider = bpy.data.objects.new("CollisionBounds", None)
    bpy.context.collection.objects.link(collider)
    collider.location.z = size.z * scale / 2
    collider["colliderSize"] = [size.x * scale, size.z * scale, size.y * scale]

output = options.output or library / options.slug / "prepared" / f"lod{options.lod}.glb"
output = output.resolve()
if output == source:
    args.error("Choose an output path distinct from the original asset")
output.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB",
                         export_extras=True, export_meshopt_compression_enable=True,
                         export_image_format="WEBP")
