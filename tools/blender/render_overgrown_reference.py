"""Render the appended source meshes using their Blender materials for inspection."""
import argparse
from math import cos, radians, sin
from pathlib import Path
import sys

import bpy
from mathutils import Vector


def bounds(obj):
    return [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("species", choices=["raccoon", "hedgehog"])
    parser.add_argument("output", type=Path)
    parser.add_argument("--engine", choices=["CYCLES", "BLENDER_EEVEE"], default="CYCLES")
    parser.add_argument("--azimuth", type=float, default=17.4, help="Degrees from the source character's front")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    scene = bpy.context.scene
    prefix = "GEO-raccoon-" if args.species == "raccoon" else "GEO-hhog-"
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    body = bpy.data.objects[prefix + "body"].evaluated_get(depsgraph)
    eyes = [bpy.data.objects[prefix + "eye." + side].evaluated_get(depsgraph) for side in ("L", "R")]
    body_bounds = bounds(body)
    center = sum(body_bounds, Vector()) / len(body_bounds)
    eye_bounds = [corner for eye in eyes for corner in bounds(eye)]
    forward = sum(eye_bounds, Vector()) / len(eye_bounds) - center
    forward.z = 0
    if forward.length < 1e-5:
        forward = Vector((0, -1, 0))
    forward.normalize()
    side = Vector((-forward.y, forward.x, 0))
    angle = radians(args.azimuth)
    camera_forward = forward * cos(angle) + side * sin(angle)
    camera_side = Vector((-camera_forward.y, camera_forward.x, 0))
    visible = [obj.evaluated_get(depsgraph) for obj in scene.objects if obj.type == "MESH"
               and not obj.hide_render and obj.name.startswith(prefix) and "guide" not in obj.name.lower()]
    # Driver-dependent facial guides can remain near world origin in an appended scene.
    body_span = max((p - center).length for p in body_bounds)
    points = [corner for obj in visible for corner in bounds(obj) if (corner - center).length <= body_span * 1.75]
    height = max(p.z for p in points) - min(p.z for p in points)
    width = max(p.dot(camera_side) for p in points) - min(p.dot(camera_side) for p in points)
    center.z = (max(p.z for p in points) + min(p.z for p in points)) * .5
    camera_data = bpy.data.cameras.new("Character inspection")
    camera = bpy.data.objects.new("Character inspection", camera_data)
    scene.collection.objects.link(camera)
    camera.location = center + height * (camera_forward * 3.14 + Vector((0, 0, .43)))
    camera.rotation_euler = (center - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = max(height, width) * 1.30
    camera_data.clip_end = max(100, height * 15)
    scene.camera = camera
    for name, direction, intensity in [
        ("Key", forward + side + Vector((0, 0, 1.7)), 500),
        ("Fill", forward - side + Vector((0, 0, .6)), 280),
        ("Rim", -forward + side * .3 + Vector((0, 0, 1.2)), 390),
    ]:
        data = bpy.data.lights.new(name, "AREA")
        data.energy = intensity * height * height
        data.shape = "DISK"
        data.size = height * 1.35
        light = bpy.data.objects.new(name, data)
        scene.collection.objects.link(light)
        light.location = center + direction * height
        light.rotation_euler = (center - light.location).to_track_quat("-Z", "Y").to_euler()
    scene.world = bpy.data.worlds.new("Soft neutral background")
    tree = scene.world.node_tree
    background = tree.nodes.new("ShaderNodeBackground")
    background.inputs["Color"].default_value = (.16, .18, .17, 1)
    background.inputs["Strength"].default_value = .45
    output = tree.nodes.new("ShaderNodeOutputWorld")
    output.is_active_output = True
    tree.links.new(background.outputs[0], output.inputs[0])
    scene.render.engine = args.engine
    scene.cycles.samples = 8
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 640, 640
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    args.output.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(args.output.resolve())
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
