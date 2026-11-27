"""Derive a smaller resident model from an already rigged OVERGROWN character."""
import argparse
import json
from pathlib import Path
import sys

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from prepare_overgrown_raccoon import retain_strands


PARTS = {
    "raccoon": ("GEO-raccoon-", {"fur_body": (4, (72,)), "fur_ears": (3, (72,)),
                                "fur_paws": (4, (72,)), "fur_face": (3, (72,))}),
    "hedgehog": ("GEO-hhog-", {"fur_body": (4, (48,)), "fur_paws": (4, (72,)),
                              "fur_face": (3, (72,)), "fur_spikes": (3, (28, 32, 36, 40, 44, 48))}),
}


def triangle_count(mesh):
    return sum(len(face.vertices) - 2 for face in mesh.polygons)


def decimate(obj, ratio):
    bpy.context.view_layer.objects.active = obj
    modifier = obj.modifiers.new("Resident triangle budget", "DECIMATE")
    modifier.ratio = ratio
    bpy.ops.object.modifier_move_to_index(modifier=modifier.name, index=0)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("species", choices=PARTS)
    parser.add_argument("output", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    source = Path(bpy.data.filepath).resolve()
    output = args.output.resolve()
    if output == source or output.exists() or output.suffix != ".blend":
        parser.error("choose a new derived .blend output")
    prefix, groom = PARTS[args.species]
    collection = bpy.data.collections["CH-" + args.species]
    rig = next(obj for obj in collection.all_objects if obj.type == "ARMATURE")
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()
    report = {"source": source.name, "parts": {}}
    for obj in collection.all_objects:
        if obj.type != "MESH" or not len(obj.data.polygons):
            continue
        part = obj.name.removeprefix(prefix)
        before = triangle_count(obj.data)
        stats = {"source_triangles": before}
        if part in groom:
            stats.update(retain_strands(obj, *groom[part]))
            decimate(obj, .64)
        elif part in ("body", "hat", "hat_fuzz"):
            decimate(obj, .42)
        stats["resident_triangles"] = triangle_count(obj.data)
        report["parts"][obj.name] = stats
    rig.data.pose_position = "POSE"
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
