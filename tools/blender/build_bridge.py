"""Build the original BeyondSky arch and export it with Blender."""
import argparse
import math
from pathlib import Path
import sys

import bpy


def stone_mesh(name, vertices, faces, materials):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for material in materials:
        mesh.materials.append(material)
    return mesh


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    colors = [(0.37, 0.31, 0.24), (0.43, 0.37, 0.29), (0.31, 0.28, 0.23)]
    materials = []
    for i, color in enumerate(colors):
        stone = bpy.data.materials.new(f"Limestone {i + 1}")
        stone.diffuse_color = (*color, 1)
        materials.append(stone)

    # The existing gameplay deck arches along X. The masonry ends just under it.
    spans = 24
    vertices, faces = [], []
    for i in range(spans):
        x0, x1 = (13.2 * j / spans - 6.6 for j in (i, i + 1))
        start = len(vertices)
        for x in (x0 + .018, x1 - .018):
            top = .17 + .96 * math.cos(x / 6.6 * math.pi / 2)
            opening = -2.1 + 2.76 * math.sqrt(max(0, 1 - (x / 4.65) ** 2))
            for y in (-2.56, 2.56):
                vertices.extend([(x, y, opening), (x, y, top)])
        faces.extend(tuple(start + j for j in face) for face in (
            (0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1),
            (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3),
        ))
    mesh = stone_mesh("BeyondSky limestone arch", vertices, faces, materials)
    for polygon in mesh.polygons:
        polygon.material_index = (polygon.index // 6 * 7) % len(materials)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    status = bpy.ops.export_scene.gltf(filepath=str(args.output.resolve()), export_format="GLB")
    if "FINISHED" not in status:
        raise RuntimeError("Bridge export failed")


if __name__ == "__main__":
    main()
