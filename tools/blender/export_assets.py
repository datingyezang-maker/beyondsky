"""Export one prepared game collection from a Blender source to GLB."""
import argparse
from pathlib import Path
import sys

import bpy


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("collection")
    parser.add_argument("output", type=Path)
    parser.add_argument("--draco", action="store_true", help="Compress geometry for clients with a Draco decoder")
    parser.add_argument("--webp", action="store_true", help="Use WebP textures for browsers")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    collection = bpy.data.collections.get(args.collection)
    if not collection or not any(obj.type == "MESH" for obj in collection.all_objects):
        parser.error("the collection must contain at least one mesh")
    if args.output.suffix.lower() != ".glb":
        parser.error("output must end in .glb")
    if args.output.exists():
        parser.error("output already exists")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    if collection not in bpy.context.scene.collection.children_recursive:
        bpy.context.scene.collection.children.link(collection)
        bpy.context.view_layer.update()
    status = bpy.ops.export_scene.gltf(
        filepath=str(args.output.resolve()),
        export_format="GLB",
        collection=collection.name,
        export_cameras=False,
        export_lights=False,
        export_draco_mesh_compression_enable=args.draco,
        export_draco_position_quantization=16,
        export_draco_normal_quantization=12,
        export_draco_texcoord_quantization=16,
        export_image_format="WEBP" if args.webp else "AUTO",
        export_image_quality=95 if args.webp else 75,
    )
    if "FINISHED" not in status or not args.output.is_file():
        raise RuntimeError("GLB export failed")


if __name__ == "__main__":
    main()
