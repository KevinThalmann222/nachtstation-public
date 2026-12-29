"""Export the furnished F07 ward and its collision proxies from the local F07 archives."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[2]
ARCHIVES = ROOT / "blender" / "sources"
OUTPUT = ROOT / "public" / "assets" / "models" / "f07-entrance.glb"


def collision(name, lo, hi):
    marker = bpy.data.objects.new("Collision_" + name, None)
    bpy.context.scene.collection.objects.link(marker)
    marker.location = (Vector(lo) + Vector(hi)) * .5
    size = Vector(hi) - Vector(lo)
    marker["colliderSize"] = [size.x, size.z, size.y]
    return marker


def prepare_architecture(objects, maps):
    source_materials = {mat for obj in objects for mat in obj.data.materials if mat}
    settings = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    settings.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    for source in source_materials:
        key = source.name.removeprefix("M_F07_")
        prefix = maps / f"T_SM_F07_Arch_{key}"
        if not Path(f"{prefix}_BaseColor.png").is_file():
            continue
        mat = bpy.data.materials.new(f"F07 {key}")
        mat.use_nodes = True
        mat.use_backface_culling = source.use_backface_culling
        tree = mat.node_tree
        shader = tree.nodes.get("Principled BSDF")
        channels = tree.nodes.new("ShaderNodeSeparateColor")
        normal_map = tree.nodes.new("ShaderNodeNormalMap")
        ao = tree.nodes.new("ShaderNodeGroup")
        ao.node_tree = settings

        def image(suffix, color_space):
            tex = tree.nodes.new("ShaderNodeTexImage")
            tex.image = bpy.data.images.load(f"{prefix}_{suffix}.png")
            tex.image.colorspace_settings.name = color_space
            width, height = tex.image.size
            if max(width, height) > 1024:
                ratio = 1024 / max(width, height)
                tex.image.scale(round(width * ratio), round(height * ratio))
                tex.image.pack()
            return tex

        color = image("BaseColor", "sRGB")
        normal = image("Normal", "Non-Color")
        orm = image("ORM", "Non-Color")
        tree.links.new(color.outputs["Color"], shader.inputs["Base Color"])
        tree.links.new(normal.outputs["Color"], normal_map.inputs["Color"])
        tree.links.new(normal_map.outputs["Normal"], shader.inputs["Normal"])
        tree.links.new(orm.outputs["Color"], channels.inputs["Color"])
        tree.links.new(channels.outputs["Green"], shader.inputs["Roughness"])
        tree.links.new(channels.outputs["Blue"], shader.inputs["Metallic"])
        tree.links.new(channels.outputs["Red"], ao.inputs["Occlusion"])
        if key == "Glass_Dirty":
            tree.links.new(color.outputs["Alpha"], shader.inputs["Alpha"])
        for obj in objects:
            for slot in obj.material_slots:
                if slot.material == source:
                    slot.material = mat


def prepare_props(objects):
    # The supplied Cycles wear shaders cannot be serialized by glTF. Retain the
    # supplied base paint, upholstery and printed maps from the colour branch.
    materials = {mat for obj in objects for mat in obj.data.materials if mat and mat.use_nodes}
    for mat in materials:
        tree = mat.node_tree
        shader = next((node for node in tree.nodes if node.type == "BSDF_PRINCIPLED"), None)
        if not shader:
            continue
        base = shader.inputs["Base Color"]
        socket = base
        while socket.is_linked:
            link = socket.links[0]
            node = link.from_node
            if node.type == "MIX" and node.data_type == "RGBA":
                socket = node.inputs[6]
                continue
            break
        if base.is_linked and socket != base:
            if not socket.is_linked:
                color = tuple(socket.default_value)
                tree.links.remove(base.links[0])
                base.default_value = color
            elif socket.links[0].from_node.type == "TEX_IMAGE":
                tree.links.new(socket.links[0].from_socket, base)
        if mat.name == "M_F07_Diffuser_Prismatic_Lit":
            shader.inputs["Emission Strength"].default_value = 1.65


def export_ward(folder):
    bpy.ops.wm.open_mainfile(filepath=str(folder / "F07.blend"), use_scripts=False)
    shell = list(bpy.data.collections["ward_Shell"].objects)
    # The playable corridor already has its own double door on this threshold.
    props = [obj for obj in bpy.data.collections["ward_STATE_Abandoned"].objects
             if obj.type == "MESH" and not obj.name.startswith("Door_Leaf_")]
    prepare_architecture(shell, folder / "textures")
    prepare_props(props)
    for obj in props:
        if obj.name.startswith("Cart_Crash_Drawers_Red"):
            obj.location.x += 1.32
    bpy.context.view_layer.update()

    boxes = [
        ("Floor", (2.90, 3.18, -.20), (12.10, 11.48, 0)),
        ("West", (2.78, 3.20, 0), (3.00, 11.50, 3.2)),
        ("East", (12.00, 3.20, 0), (12.22, 11.50, 3.2)),
        ("Windows", (3.00, 11.32, 0), (12.00, 11.55, 3.2)),
        ("EntryLeft", (3.00, 3.19, 0), (4.35, 3.32, 3.2)),
        ("EntryRight", (6.05, 3.19, 0), (12.00, 3.32, 3.2)),
    ]
    solid_props = ("Bed_", "Counter_", "Cabinet_", "Cart_", "Locker_", "Wheelchair_",
                   "Ventilator_", "Trolley_", "Stand_IV_", "Chair_Stacking_", "Screen_Curtain_")
    for obj in props:
        if not obj.name.startswith(solid_props):
            continue
        points = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
        lo = [min(p[axis] for p in points) for axis in range(3)]
        hi = [max(p[axis] for p in points) for axis in range(3)]
        boxes.append((obj.name, lo, hi))
    markers = [collision(*box) for box in boxes]

    for obj in bpy.context.view_layer.objects:
        obj.select_set(False)
    for obj in shell + props + markers:
        obj.hide_set(False)
        obj.select_set(True)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT), export_format="GLB", use_selection=True,
        export_extras=True, export_materials="EXPORT", export_image_format="WEBP",
        export_meshopt_compression_enable=True, export_animations=False,
    )


with TemporaryDirectory(prefix="nachtstation-f07-export-") as directory:
    work = Path(directory)
    with ZipFile(ARCHIVES / "F07_Blender.zip") as archive:
        archive.extract("F07.blend", work)
    with ZipFile(ARCHIVES / "F07_Textures_fab.zip") as archive:
        for entry in archive.namelist():
            if entry.startswith("textures/T_SM_F07_Arch_") and entry.endswith(".png"):
                archive.extract(entry, work)
    export_ward(work)
