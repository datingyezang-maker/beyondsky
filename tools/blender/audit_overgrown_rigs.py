"""Compare weighted source groups with every armature in the original project."""
import argparse
import json
from pathlib import Path
import sys

import bpy


def collect_weights(obj):
    deform = {group.index: group.name for group in obj.vertex_groups if group.name.startswith("DEF-")}
    active_groups = set()
    weighted_vertices = 0
    for vertex in obj.data.vertices:
        names = {deform[weight.group] for weight in vertex.groups if weight.weight > 0 and weight.group in deform}
        if names:
            weighted_vertices += 1
            active_groups.update(names)
    return {
        "object": obj.name,
        "vertices": len(obj.data.vertices),
        "vertices_with_deform_weights": weighted_vertices,
        "deform_groups": sorted(active_groups),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    rigs = {rig.name: {bone.name for bone in rig.bones} for rig in bpy.data.armatures}
    report = {"source": Path(bpy.data.filepath).name, "armatures": {}, "characters": {}}
    for name, bones in sorted(rigs.items()):
        report["armatures"][name] = {
            "bone_count": len(bones),
            "objects": sorted(obj.name for obj in bpy.data.objects if obj.type == "ARMATURE" and obj.data.name == name),
        }
    for name, prefix in (("raccoon", "GEO-raccoon-"), ("hedgehog", "GEO-hhog-")):
        weighted_meshes = []
        for obj in sorted(bpy.data.objects, key=lambda obj: obj.name):
            if obj.type == "MESH" and obj.name.startswith(prefix) and obj.vertex_groups:
                weights = collect_weights(obj)
                if weights["vertices_with_deform_weights"]:
                    weighted_meshes.append(weights)
        active_groups = {group for mesh in weighted_meshes for group in mesh["deform_groups"]}
        report["characters"][name] = {
            "weighted_meshes": weighted_meshes,
            "active_groups": len(active_groups),
            "matching_groups_by_armature": {rig: sorted(active_groups & bones) for rig, bones in sorted(rigs.items())},
        }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
