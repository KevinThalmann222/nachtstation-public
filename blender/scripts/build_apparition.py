"""Render the supplied apparition as transparent frames on a browser sprite sheet."""
from math import floor, copysign
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "blender" / "sources" / "ZOMBI"
OUTPUT = ROOT / "public" / "assets" / "images" / "corridor-apparition.webp"
COLUMNS = 6
ROWS = 3
MODEL = "Blender/Custom Rigg/Zombie_Schoolgirl_01.blend"
PREFIX = "Zombie_Schoolgirl_01"
MESHES = (PREFIX + "_Body", PREFIX + "_Hair")
HEIGHT = 1.65


def texture(nodes, path, color_space):
    node = nodes.new("ShaderNodeTexImage")
    node.image = bpy.data.images.load(str(path), check_existing=True)
    node.image.colorspace_settings.name = color_space
    node.image.scale(1024, 1024)
    node.image.pack()
    return node


def surface(folder, tile=None):
    material = bpy.data.materials.new(f"MAT_Apparition_{tile or 'Hair'}")
    material.use_nodes = True
    tree = material.node_tree
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = .79
    shader.inputs["Specular IOR Level"].default_value = .30
    if tile:
        color = texture(tree.nodes, folder / f"{PREFIX}_BaseColor.{tile}.png", "sRGB")
        normals = texture(tree.nodes, folder / f"{PREFIX}_Normal(Y+).{tile}.png", "Non-Color")
        normal_map = tree.nodes.new("ShaderNodeNormalMap")
        normal_map.inputs["Strength"].default_value = .55
        tree.links.new(normals.outputs["Color"], normal_map.inputs["Color"])
        tree.links.new(normal_map.outputs["Normal"], shader.inputs["Normal"])
    else:
        color = texture(tree.nodes, folder / "Hair" / f"{PREFIX}_Hair_BaseColor.png", "sRGB")
        opacity = texture(tree.nodes, folder / "Hair" / f"{PREFIX}_Hair_Opacity.png", "Non-Color")
        mask = tree.nodes.new("ShaderNodeMath")
        mask.operation = "GREATER_THAN"
        mask.inputs[1].default_value = .38
        tree.links.new(opacity.outputs["Color"], mask.inputs[0])
        tree.links.new(mask.outputs[0], shader.inputs["Alpha"])
    tree.links.new(color.outputs["Color"], shader.inputs["Base Color"])
    return material


def render(blend, maps, work):
    bpy.ops.wm.open_mainfile(filepath=str(blend), use_scripts=False)
    bpy.context.scene.frame_set(0)
    collection = bpy.data.collections.new("COL_Apparition_Export")
    bpy.context.scene.collection.children.link(collection)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    materials = {tile: surface(maps, tile) for tile in (1001, 1002, 1011)}
    materials[None] = surface(maps)
    exported = []
    for name in MESHES:
        evaluated = bpy.data.objects[name].evaluated_get(depsgraph)
        mesh = bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True, depsgraph=depsgraph)
        mesh.transform(evaluated.matrix_world)
        geometry = bpy.data.objects.new("SM_" + name, mesh)
        collection.objects.link(geometry)
        exported.append(geometry)
        original = [mesh.materials[polygon.material_index].name for polygon in mesh.polygons]
        uv = mesh.uv_layers.active.data
        mesh.materials.clear()
        for material in materials.values():
            mesh.materials.append(material)
        for polygon in mesh.polygons:
            loops = list(polygon.loop_indices)
            if original[polygon.index].endswith("_Hair"):
                polygon.material_index = 3
                continue
            u = floor(sum(uv[i].uv.x for i in loops) / len(loops))
            v = floor(sum(uv[i].uv.y for i in loops) / len(loops))
            tile = 1001 + u + v * 10
            if tile not in materials:
                raise ValueError(f"{name}: unexpected texture tile {tile}")
            polygon.material_index = list(materials).index(tile)
            for i in loops:
                uv[i].uv -= Vector((u, v))
    vertices = [vertex for obj in exported for vertex in obj.data.vertices]
    bottom, top = (f(v.co.z for v in vertices) for f in (min, max))
    center_x = (min(v.co.x for v in vertices) + max(v.co.x for v in vertices)) / 2
    center_y = (min(v.co.y for v in vertices) + max(v.co.y for v in vertices)) / 2
    scale = HEIGHT / (top - bottom)
    for vertex in vertices:
        vertex.co = (vertex.co - Vector((center_x, center_y, bottom))) * scale
    # Lower the open arms of the source pose for a barely human silhouette.
    body = exported[0].data
    arm_bones = {
        group.index for group in bpy.data.objects[MESHES[0]].vertex_groups
        if any(part in group.name.lower() for part in (
            "upperarm", "lowerarm", "def_hand", "def_index", "def_middle",
            "def_ring", "def_pinky", "def_thumb",
        ))
    }
    arms = []
    for vertex in body.vertices:
        weight = min(1, sum(g.weight for g in vertex.groups if g.group in arm_bones))
        if weight:
            side = copysign(1, vertex.co.x)
            shoulder = (Vector((.208 * side, .059, 1.738)) - Vector((center_x, center_y, bottom))) * scale
            angle = .76 if side > 0 else .66
            lowered = shoulder + Matrix.Rotation(side * angle, 3, "Y") @ (vertex.co - shoulder)
            vertex.co = vertex.co.lerp(lowered, weight)
            arms.append((vertex, vertex.co.copy(), shoulder, side, weight))

    def ease(start, end, value):
        t = min(1, max(0, (value - start) / (end - start)))
        return t * t * (3 - 2 * t)

    neck = Vector((0, .015, 1.343))
    arm_vertices = {vertex.index for vertex, *_ in arms}
    head = [(v, v.co.copy(), ease(1.285, 1.434, v.co.z))
            for v in body.vertices if v.co.z > 1.285 and v.index not in arm_vertices]
    head.extend((v, v.co.copy(), 1) for v in exported[1].data.vertices)

    def pose(progress):
        turn = ease(.12, .48, progress) - .22 * ease(.56, .86, progress)
        twitch = ease(.28, .57, progress) - .49 * ease(.65, 1, progress)
        movement = Matrix.Rotation(-.31 * turn, 3, "Y") @ Matrix.Rotation(.37 * turn, 3, "Z")
        right_shoulder = Matrix.Rotation(.23 * twitch, 3, "Y") @ Matrix.Rotation(-.16 * twitch, 3, "X")
        left_shoulder = Matrix.Rotation(.064 * twitch, 3, "Y")
        for vertex, start, shoulder, side, weight in arms:
            rotation = right_shoulder if side < 0 else left_shoulder
            gesture = shoulder + rotation @ (start - shoulder)
            if side < 0:
                gesture.z += .06 * twitch
            vertex.co = start.lerp(gesture, weight)
        for vertex, start, weight in head:
            vertex.co = start.lerp(neck + movement @ (start - neck), weight)
        for obj in exported:
            obj.data.update()

    # Build a separate render scene so the archive's lights and cameras stay out.
    scene = bpy.data.scenes.new("Corridor apparition render")
    scene.collection.children.link(collection)
    bpy.context.window.scene = scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 14
    scene.cycles.use_denoising = True
    scene.world = bpy.data.worlds.new("Apparition neutral world")
    scene.world.color = (.09, .09, .09)
    scene.render.film_transparent = True
    scene.render.resolution_x = 216
    scene.render.resolution_y = 368
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    camera_data = bpy.data.cameras.new("CAM_Apparition")
    camera = bpy.data.objects.new(camera_data.name, camera_data)
    scene.collection.objects.link(camera)
    camera.location = (0, -7, 1.075)
    camera.rotation_euler = (Vector((0, 0, HEIGHT / 2)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = 1.78
    scene.camera = camera

    def area(name, position, power, size, color):
        lamp = bpy.data.lights.new(name, "AREA")
        lamp.energy = power
        lamp.shape = "DISK"
        lamp.size = size
        lamp.color = color
        light = bpy.data.objects.new(name, lamp)
        scene.collection.objects.link(light)
        light.location = position
        light.rotation_euler = (Vector((0, 0, .94)) - light.location).to_track_quat("-Z", "Y").to_euler()

    area("Tube rim", (-.24, .69, 2.15), 168, .74, (.92, .91, .78))
    area("Corridor bounce", (.12, -1.7, 1.72), 13, 1.8, (.78, .92, .89))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    count = COLUMNS * ROWS
    for frame in range(count):
        pose(frame / (count - 1))
        scene.render.filepath = str(work / f"apparition-{frame:02d}.png")
        bpy.ops.render.render(write_still=True)
    run([
        "ffmpeg", "-y", "-v", "error", "-start_number", "0", "-i", str(work / "apparition-%02d.png"),
        "-vf", f"format=rgba,tile={COLUMNS}x{ROWS}", "-frames:v", "1",
        "-c:v", "libwebp", "-lossless", "1", str(OUTPUT),
    ], check=True)


with TemporaryDirectory(prefix="nachtstation-apparition-") as directory:
    work = Path(directory)
    with ZipFile(SOURCE / "Blender.zip") as archive:
        blend = archive.extract(MODEL, work)
    with ZipFile(SOURCE / "Textures.zip") as archive:
        for i in archive.namelist():
            if i.startswith("Textures/4K/") and ("BaseColor" in i or "Normal(Y+)" in i or "Opacity" in i):
                archive.extract(i, work)
    render(blend, work / "Textures" / "4K", work)
