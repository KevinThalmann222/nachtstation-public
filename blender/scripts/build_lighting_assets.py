"""Export the supplied hand torch and two F07 ceiling fixtures for the browser."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import bpy


ROOT = Path(__file__).resolve().parents[2]
ARCHIVES = ROOT / "blender/sources"
OUTPUT = ROOT / "public/assets/models"


def export(name, max_texture):
    for image in bpy.data.images:
        width, height = image.size
        if max(width, height) > max_texture:
            ratio = max_texture / max(width, height)
            image.scale(round(width * ratio), round(height * ratio))
            image.pack()
    bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT / f"{name}.glb"), export_format="GLB",
        export_image_format="WEBP", export_meshopt_compression_enable=True,
        export_animations=False,
    )


OUTPUT.mkdir(parents=True, exist_ok=True)
with TemporaryDirectory(prefix="nachtstation-lighting-") as directory:
    work = Path(directory)
    with ZipFile(ARCHIVES / "small_plastic_torch_4k.blend.zip") as archive:
        archive.extract("small_plastic_torch_4k.blend", work)
        for channel in ("alpha_4k.png", "diff_4k.jpg", "metal_4k.exr", "nor_gl_4k.exr", "rough_4k.exr"):
            archive.extract("textures/small_plastic_torch_" + channel, work)
    bpy.ops.wm.open_mainfile(filepath=str(work / "small_plastic_torch_4k.blend"), use_scripts=False)
    export("held-torch", 2048)
    with ZipFile(ARCHIVES / "F07_GLB.zip") as archive:
        for suffix, name in (("Flicker", "corridor-troffer-lit"), ("Dead", "corridor-troffer-dead")):
            entry = archive.extract(f"glb/SM_F07_Light_Troffer_2x4_{suffix}.glb", work)
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.ops.import_scene.gltf(filepath=entry, import_pack_images=True)
            export(name, 1024)
