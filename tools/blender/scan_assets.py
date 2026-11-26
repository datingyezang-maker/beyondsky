"""Inventory a Blender source file without saving or modifying it."""
import argparse
from collections import Counter
import json
from pathlib import Path
import sys

import bpy


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    if not bpy.data.filepath:
        parser.error("open a .blend source file before running the scanner")

    objects = list(bpy.data.objects)
    meshes = []
    for mesh in bpy.data.meshes:
        mesh.calc_loop_triangles()
        meshes.append({
            "name": mesh.name,
            "vertices": len(mesh.vertices),
            "triangles": len(mesh.loop_triangles),
            "materials": [material.name for material in mesh.materials if material],
            "uv_layers": [layer.name for layer in mesh.uv_layers],
        })

    external = sorted(set(bpy.utils.blend_paths(absolute=True, packed=False)))
    report = {
        "file": Path(bpy.data.filepath).name,
        "blender": bpy.app.version_string,
        "scenes": [scene.name for scene in bpy.data.scenes],
        "object_types": dict(Counter(obj.type for obj in objects)),
        "collections": [{"name": c.name, "objects": len(c.all_objects)} for c in bpy.data.collections],
        "objects": [{
            "name": obj.name,
            "type": obj.type,
            "data": obj.data.name if obj.data else None,
            "dimensions": list(obj.dimensions),
            "modifiers": [modifier.type for modifier in obj.modifiers],
            "active_action": (obj.animation_data.action.name
                              if obj.animation_data and obj.animation_data.action else None),
        } for obj in objects],
        "meshes": meshes,
        "materials": [{"name": mat.name, "nodes": dict(Counter(node.type for node in mat.node_tree.nodes))
                       if mat.node_tree else {}} for mat in bpy.data.materials],
        "images": [{"name": image.name, "size": list(image.size), "packed": bool(image.packed_files),
                    "source": image.source} for image in bpy.data.images],
        "armatures": [{"name": rig.name, "bones": len(rig.bones)} for rig in bpy.data.armatures],
        "actions": [{"name": action.name, "frames": list(action.frame_range), "users": action.users}
                    for action in bpy.data.actions],
        "geometry_node_groups": [group.name for group in bpy.data.node_groups
                                 if group.bl_idname == "GeometryNodeTree"],
        "particle_settings": [settings.name for settings in bpy.data.particles],
        "linked_libraries": [library.name for library in bpy.data.libraries],
        "external_files": [{"name": Path(path).name, "exists": Path(path).exists()} for path in external],
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
