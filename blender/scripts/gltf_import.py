"""Import embedded KTX2 textures through Blender's file-based KTX2 reader."""
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory

import bpy


def load_asset(source):
    if source.suffix.lower() != ".glb":
        bpy.ops.import_scene.gltf(filepath=str(source), import_pack_images=True)
        return

    data = source.read_bytes()
    json_size = struct.unpack_from("<I", data, 12)[0]
    document = json.loads(data[20:20 + json_size])
    compressed_images = [
        (index, image) for index, image in enumerate(document.get("images", []))
        if image.get("mimeType") == "image/ktx2" and "bufferView" in image
    ]
    if not compressed_images:
        bpy.ops.import_scene.gltf(filepath=str(source), import_pack_images=True)
        return

    with TemporaryDirectory(prefix="nachtstation-blender-") as directory:
        folder = Path(directory)
        binary_chunk = data[20 + json_size:]
        for index, image in compressed_images:
            view = document["bufferViews"][image.pop("bufferView")]
            offset = 8 + view.get("byteOffset", 0)
            image["uri"] = f"texture-{index}.ktx2"
            (folder / image["uri"]).write_bytes(binary_chunk[offset:offset + view["byteLength"]])
        content = json.dumps(document, separators=(",", ":")).encode()
        content += b" " * (-len(content) % 4)
        header = struct.pack("<4sIIII", b"glTF", 2, 20 + len(content) + len(binary_chunk), len(content), 0x4E4F534A)
        unpacked = folder / source.name
        unpacked.write_bytes(header + content + binary_chunk)
        bpy.ops.import_scene.gltf(filepath=str(unpacked), import_pack_images=True)
