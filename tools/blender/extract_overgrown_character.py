"""Append an original OVERGROWN character and record its actual dependencies."""
import argparse
import json
from pathlib import Path
import sys

import bpy


def dependency_names(owner):
    return sorted({
        value.name
        for prop in owner.bl_rna.properties
        if prop.type == "POINTER" and prop.identifier != "rna_type"
        for value in [getattr(owner, prop.identifier, None)]
        if isinstance(value, bpy.types.ID)
    })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("collection", choices=["CH-raccoon", "CH-hedgehog"])
    parser.add_argument("output", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    source, output = args.source.resolve(strict=True), args.output.resolve()
    if output.suffix.lower() != ".blend" or output == source or output.exists():
        parser.error("output must be a new .blend file")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(str(source), link=False) as (available, loaded):
        if args.collection not in available.collections:
            parser.error("collection missing from source")
        loaded.collections = [args.collection]
    collection = loaded.collections[0]
    bpy.context.scene.collection.children.link(collection)

    dependencies = []
    for obj in bpy.data.objects:
        mesh = obj.data if obj.type == "MESH" else None
        animation = obj.animation_data
        shape_keys = mesh.shape_keys if mesh else None
        dependencies.append({
            "name": obj.name, "type": obj.type, "in_character_collection": obj in collection.all_objects[:],
            "parent": obj.parent.name if obj.parent else None,
            "materials": [slot.material.name for slot in obj.material_slots if slot.material],
            "vertices": len(mesh.vertices) if mesh else None,
            "vertex_groups": [group.name for group in obj.vertex_groups] if mesh else [],
            "shape_keys": [key.name for key in shape_keys.key_blocks] if shape_keys else [],
            "modifiers": [{"type": modifier.type, "targets": dependency_names(modifier)} for modifier in obj.modifiers],
            "constraints": [{"type": constraint.type, "targets": dependency_names(constraint)} for constraint in obj.constraints],
            "action": animation.action.name if animation and animation.action else None,
            "drivers": [driver.data_path for driver in animation.drivers] if animation else [],
        })
    report = {
        "source": source.name, "collection": collection.name, "output": output.name,
        "objects": dependencies,
        "materials": [material.name for material in bpy.data.materials],
        "packed_images": [image.name for image in bpy.data.images if image.packed_files],
        "geometry_nodes": [group.name for group in bpy.data.node_groups if group.bl_idname == "GeometryNodeTree"],
        "actions": [action.name for action in bpy.data.actions],
        "armatures": [{"name": rig.name, "bones": len(rig.bones)} for rig in bpy.data.armatures],
        "unresolved_paths": [Path(p).name for p in bpy.utils.blend_paths(absolute=True, packed=False) if not Path(p).exists()],
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
