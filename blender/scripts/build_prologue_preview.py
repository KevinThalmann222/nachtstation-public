"""Assemble an editable, local Blender animatic from the existing game sets."""
from math import radians, tan
from pathlib import Path
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gltf_import import load_asset

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "public/assets/models"
OUT = Path(os.environ["NACHTSTATION_PROLOGUE_DIR"])
OUT.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "Nachtstation · Prologprobe"
scene.unit_settings.system = "METRIC"
scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 12
scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.render.resolution_percentage = 100
scene.render.fps = 24
scene.frame_start, scene.frame_end = 1, 432
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = "//frames/prolog-"
scene.view_settings.view_transform = "AgX"
scene.world = bpy.data.worlds.new("Nacht ohne Außenbeleuchtung")
scene.world.use_nodes = True
scene.world.node_tree.nodes.get("Background").inputs["Strength"].default_value = .035


def point(x, height, z):
    return Vector((x, -z, height))


def collection(name):
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    return group


def move(obj, group):
    for existing in list(obj.users_collection):
        existing.objects.unlink(obj)
    group.objects.link(obj)


def imported(file, group, offset=(0, 0, 0)):
    before = set(bpy.data.objects)
    load_asset(MODELS / file)
    objects = set(bpy.data.objects) - before
    prop_offset = point(*offset)
    for obj in objects:
        if obj.parent not in objects:
            obj.location += prop_offset
        move(obj, group)
    return objects


def area(name, group, position, aim, color, watts, size, width=None):
    data = bpy.data.lights.new(name, "AREA")
    data.color = color
    data.energy = watts
    data.shape = "RECTANGLE" if width else "DISK"
    data.size = size
    if width:
        data.size_y = width
    obj = bpy.data.objects.new(name, data)
    group.objects.link(obj)
    obj.location = point(*position)
    obj.rotation_euler = (point(*aim) - obj.location).to_track_quat("-Z", "Y").to_euler()
    return obj


def aim_camera(name, cues, first, label, focus_at=None):
    camera = bpy.data.cameras.new(name)
    camera.sensor_fit = "VERTICAL"
    camera.clip_start = .06
    obj = bpy.data.objects.new(name, camera)
    shots.objects.link(obj)
    obj.rotation_mode = "QUATERNION"
    if focus_at:
        camera.dof.use_dof = True
        camera.dof.aperture_fstop = 3.8
    for frame, at, target, fov in cues:
        obj.location = point(*at)
        obj.rotation_quaternion = (point(*target) - obj.location).to_track_quat("-Z", "Y")
        camera.lens = camera.sensor_height / (2 * tan(radians(fov / 2)))
        obj.keyframe_insert("location", frame=frame)
        obj.keyframe_insert("rotation_quaternion", frame=frame)
        camera.keyframe_insert("lens", frame=frame)
        if focus_at:
            camera.dof.focus_distance = (point(*focus_at) - obj.location).length
            camera.dof.keyframe_insert("focus_distance", frame=frame)
    scene.timeline_markers.new(label, frame=first).camera = obj
    return obj


def tint_surface(name, dark, light, roughness, scale, bump):
    material = bpy.data.materials.get(name)
    if not material:
        return
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    shader = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    coords = nodes.new("ShaderNodeTexCoord")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 4
    links.new(coords.outputs["Object"], noise.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = .19
    ramp.color_ramp.elements[0].color = (*dark, 1)
    ramp.color_ramp.elements[1].position = .77
    ramp.color_ramp.elements[1].color = (*light, 1)
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = roughness
    grit = nodes.new("ShaderNodeTexNoise")
    grit.inputs["Scale"].default_value = 79
    links.new(coords.outputs["Object"], grit.inputs["Vector"])
    relief = nodes.new("ShaderNodeBump")
    relief.inputs["Strength"].default_value = .36
    relief.inputs["Distance"].default_value = bump
    links.new(grit.outputs["Fac"], relief.inputs["Height"])
    links.new(relief.outputs["Normal"], shader.inputs["Normal"])


def practical(name, color, power):
    material = bpy.data.materials.get(name)
    if material:
        shader = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
        shader.inputs["Emission Color"].default_value = (*color, 1)
        shader.inputs["Emission Strength"].default_value = power


shots = collection("00 · Kameras und Schnitt")
ward = collection("01 · Leeres Bett und Fenster")
archive = collection("02 · Archiv und Leselampe")
corridor = collection("03 · Flur und Übernahme")

imported("corridor.glb", corridor)
imported("ward-approach.glb", corridor)
imported("archive-room.glb", archive)
imported("f07-entrance.glb", ward, (-5.2, 0, -24.68))
tint_surface("Wall plaster", (.050, .079, .072), (.27, .32, .269), .85, 1.7, .019)
tint_surface("Wall paint", (.024, .053, .041), (.101, .19, .145), .76, 2.4, .012)
tint_surface("Floor", (.027, .048, .043), (.135, .166, .150), .34, 2.1, .011)
tint_surface("Ceiling", (.093, .105, .096), (.255, .264, .221), .88, 3.2, .009)

for index, z in enumerate((-.6, -6.3, -12.0, -17.7, -23.4, -26.6)):
    imported("corridor-troffer-lit.glb" if index != 5 else "corridor-troffer-dead.glb", corridor, (0, 2.925, z))
practical("MI_F07_Light_Troffer_2x4_Flicker", (.81, .90, .77), 2.1)
practical("desk_lamp_arm_01_light", (1, .62, .31), 3.8)
practical("Archive opal diffuser", (.70, .83, .77), 1.6)

area("Station · bläuliches Fensterlicht", ward, (2.47, 2.4, -35.79), (2.25, .65, -33.2),
     (.60, .79, 1.0), 180, 2.1, 1.26)
area("Station · kalte Deckenleuchte", ward, (2.6, 3.0, -34.04), (1.45, .55, -34.48),
     (.70, .87, .83), 75, 1.21, .53)
area("Station · Spill am Bett", ward, (.21, 2.55, -31.43), (-.75, .50, -34.8),
     (.67, .81, .75), 33, .85, .42)
area("Archiv · Leselampe", archive, (-4.265, 1.265, -20.30), (-4.15, .81, -20.11),
     (1, .57, .29), 11, .13)
area("Archiv · Deckenleuchte", archive, (-5.93, 2.415, -20.10), (-6.5, .82, -20.54),
     (.69, .88, .80), 42, .94, .19)
area("Archiv · Licht aus der Tür", archive, (-1.88, 1.78, -19.82), (-4.2, 1.02, -19.5),
     (.67, .78, .76), 15, .45, .87)

for index, (z, watts, color) in enumerate(((-.6, 49, (1, .78, .60)), (-6.3, 83, (.66, .84, .82)),
                                           (-12, 72, (.91, .85, .69)), (-17.7, 74, (.74, .89, .80)),
                                           (-23.4, 38, (.87, .76, .59)))):
    light = area(f"Flur · Rasterleuchte {index + 1}", corridor, (0, 2.87, z), (.10, 0, z-.12),
                 color, watts, 1.05, .43)
    if index == 1:
        for frame, output in ((231, 1), (255, 1), (258, .16), (260, .13), (264, .92),
                              (275, .9), (278, .21), (281, .56), (284, 1), (432, 1)):
            light.data.energy = watts * output
            light.data.keyframe_insert("energy", frame=frame)

cam_ward = aim_camera("01 · Das leere Bett", [
    (1, (-.28, 1.49, -30.9), (1.38, 1.23, -35.68), 50),
    (105, (.37, 1.49, -32.10), (1.10, 1.17, -35.84), 47),
], 1, "01 · Aufnahme / Bett am Fenster", (1.3, 1.2, -35.5))
aim_camera("02 · Die Akte", [
    (106, (-3.17, 1.57, -21.20), (-5.15, 1.15, -19.85), 53),
    (230, (-3.48, 1.37, -20.94), (-5.45, 1.03, -19.73), 48),
], 106, "02 · Archiv / der Eintrag", (-4.43, .83, -19.88))
aim_camera("03 · Flur bis zum Spielstart", [
    (231, (.32, 1.47, -2.04), (.76, 1.37, -11.9), 56),
    (304, (.16, 1.57, -.82), (.23, 1.59, -14.2), 61),
    (402, (0, 1.66, .85), (0, 1.66, -19), 67),
    (432, (0, 1.66, .85), (0, 1.66, -19), 67),
], 231, "03 · Flur / Annäherung an die Spielerperspektive")
scene.timeline_markers.new("Übergabe: Spielkamera", frame=402)
scene.camera = cam_ward
scene.frame_set(1)

for screen in bpy.data.screens:
    for region in screen.areas:
        if region.type == "VIEW_3D":
            region.spaces.active.region_3d.view_perspective = "CAMERA"
            region.spaces.active.overlay.show_overlays = False

bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "Nachtstation-Prologprobe.blend"), compress=True)

if os.environ.get("NACHTSTATION_PROLOGUE_STILLS") == "1":
    for name, frame in (("Station", 65), ("Archiv", 156), ("Flur", 403)):
        scene.frame_set(frame)
        scene.render.filepath = str(OUT / f"{name}.png")
        bpy.ops.render.render(write_still=True)
