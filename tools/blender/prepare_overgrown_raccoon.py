"""Prepare a derived Blender scene with the original raccoon groom and game materials."""
import argparse
import json
from pathlib import Path
import sys

import bpy
import numpy as np


FUR_STRIDES = {"body": 4, "ears": 2, "paws": 4, "face": 2}
FUR_SHADER = "Fur Hedgehog-mesh"
BAKED_COLOR = "Overgrown groom color"


def fur_islands(mesh, strand_sizes=(72,)):
    edges = np.empty((len(mesh.edges), 2), dtype=np.int32)
    mesh.edges.foreach_get("vertices", edges.ravel())
    first, second = edges.T.copy()
    labels = np.arange(len(mesh.vertices), dtype=np.int32)
    for _ in range(32):
        joined = labels.copy()
        np.minimum.at(joined, first, labels[second])
        np.minimum.at(joined, second, labels[first])
        joined = joined[joined]
        if np.array_equal(joined, labels):
            break
        labels = joined
    roots, components, sizes = np.unique(labels, return_inverse=True, return_counts=True)
    if not set(sizes).issubset({1, *strand_sizes}):
        raise ValueError(f"Unexpected strand topology in {mesh.name}: {np.unique(sizes)}")
    return roots, components, sizes


def retain_strands(obj, stride, strand_sizes=(72,)):
    mesh = obj.data
    roots, components, sizes = fur_islands(mesh, strand_sizes)
    co = np.empty((len(mesh.vertices), 3), dtype=np.float32)
    mesh.vertices.foreach_get("co", co.ravel())
    # Sort roots in coarse spatial cells to spread the retained strands across the groom.
    cells = np.floor(co[roots] / 0.025).astype(np.int32)
    ordered = np.lexsort((roots, cells[:, 2], cells[:, 1], cells[:, 0]))
    kept = np.zeros(len(roots), dtype=np.bool_)
    kept[ordered[::stride]] = True
    kept &= sizes > 1
    remove = mesh.attributes.new("game_remove_strand", "BOOLEAN", "POINT")
    remove.data.foreach_set("value", ~kept[components])

    tree = bpy.data.node_groups.new("Retain original strands", "GeometryNodeTree")
    tree.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    tree.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    group_in = tree.nodes.new("NodeGroupInput")
    group_out = tree.nodes.new("NodeGroupOutput")
    attr = tree.nodes.new("GeometryNodeInputNamedAttribute")
    attr.data_type = "BOOLEAN"
    attr.inputs["Name"].default_value = remove.name
    delete = tree.nodes.new("GeometryNodeDeleteGeometry")
    delete.domain = "POINT"
    tree.links.new(group_in.outputs["Geometry"], delete.inputs["Geometry"])
    tree.links.new(attr.outputs["Attribute"], delete.inputs["Selection"])
    tree.links.new(delete.outputs["Geometry"], group_out.inputs["Geometry"])
    modifier = obj.modifiers.new("Retain original strands", "NODES")
    modifier.node_group = tree
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_move_to_index(modifier=modifier.name, index=0)
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.data.attributes.remove(obj.data.attributes["game_remove_strand"])
    return {"source_strands": int(np.count_nonzero(sizes > 1)), "retained_strands": int(np.count_nonzero(kept))}


def original_color(material):
    color = material.node_tree.nodes.get("Color") if material.node_tree else None
    return tuple(color.outputs[0].default_value if color and color.type == "RGB" else material.diffuse_color)


def material_output(tree, shader):
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    output.is_active_output = True
    tree.links.new(shader, output.inputs["Surface"])


def bake_groom_color(obj, bake_material, source_name=FUR_SHADER, *, allow_uniform=False):
    mesh = obj.data
    # The baked result uses an explicit glTF-compatible color attribute.
    color = mesh.color_attributes.new(BAKED_COLOR, "BYTE_COLOR", "CORNER")
    mesh.color_attributes.active_color = color
    mesh.color_attributes.render_color_index = mesh.color_attributes.find(color.name)
    slots = [slot.material for slot in obj.material_slots]
    for slot in obj.material_slots:
        if slot.material and slot.material.name == source_name:
            slot.material = bake_material

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    status = bpy.ops.object.bake(type="EMIT", target="VERTEX_COLORS")
    if "FINISHED" not in status:
        raise RuntimeError(f"Could not bake the groom color on {obj.name}")
    for slot, material in zip(obj.material_slots, slots):
        slot.material = material
    values = np.empty((len(color.data), 4), dtype=np.float32)
    color.data.foreach_get("color", values.ravel())
    if values[:, :3].max() <= 0 or (not allow_uniform and np.std(values[:, :3]) < 0.005):
        raise RuntimeError(f"The original groom color did not bake on {obj.name}")
    return {"color_min": float(values[:, :3].min()), "color_max": float(values[:, :3].max())}


def retain_groom_normals(obj):
    mesh = obj.data
    original = np.empty((len(mesh.vertices), 3), dtype=np.float32)
    mesh.attributes["custom_normal"].data.foreach_get("vector", original.ravel())
    lengths = np.linalg.norm(original, axis=1)
    valid = lengths > 0.001
    if not np.any(valid):
        raise RuntimeError(f"No original groom normals on {obj.name}")
    original[valid] /= lengths[valid, None]
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=np.bool_))
    mesh.normals_split_custom_set_from_vertices(original)
    return int(np.count_nonzero(valid))


def groom_bake_material(source, surface_node="Group"):
    material = source.copy()
    tree = material.node_tree
    group = tree.nodes[surface_node]
    group.node_tree = group.node_tree.copy()
    surface = group.node_tree
    gouache = surface.nodes["SH-gouache_shader"]
    gouache.node_tree = gouache.node_tree.copy()
    paint = gouache.node_tree
    for group_tree, socket in (
        (paint, paint.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_socket),
        (surface, None),
    ):
        group_tree.interface.new_socket(name=BAKED_COLOR, in_out="OUTPUT", socket_type="NodeSocketColor")
        output = next(node for node in group_tree.nodes if node.type == "GROUP_OUTPUT" and node.is_active_output)
        group_tree.links.new(socket or gouache.outputs[BAKED_COLOR], output.inputs[BAKED_COLOR])
    emission = tree.nodes.new("ShaderNodeEmission")
    tree.links.new(group.outputs[BAKED_COLOR], emission.inputs["Color"])
    for output in [node for node in tree.nodes if node.type == "OUTPUT_MATERIAL"]:
        tree.nodes.remove(output)
    material_output(tree, emission.outputs[0])
    return material


def adapt_material(material):
    color = original_color(material)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    shader = tree.nodes.new("ShaderNodeBsdfPrincipled")
    shader.inputs["Base Color"].default_value = color
    shader.inputs["Roughness"].default_value = .72

    def texture(name):
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images[name]
        return node.outputs["Color"]

    def normal_map(name):
        normal = tree.nodes.new("ShaderNodeNormalMap")
        tree.links.new(texture(name), normal.inputs["Color"])
        tree.links.new(normal.outputs["Normal"], shader.inputs["Normal"])

    if material.name == FUR_SHADER:
        attribute = tree.nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = BAKED_COLOR
        tree.links.new(attribute.outputs["Color"], shader.inputs["Base Color"])
        material.use_backface_culling = False
    elif material.name.startswith("raccoon-eye_"):
        tree.links.new(texture("raccoon-eyes"), shader.inputs["Base Color"])
        shader.inputs["Roughness"].default_value = .28
    elif material.name.startswith("raccoon-fur"):
        tree.links.new(texture("raccoon-base_color"), shader.inputs["Base Color"])
        normal_map("raccoon-normal")
    elif material.name == "raccoon-satchel":
        normal_map("satchel-normal")
    material_output(tree, shader.outputs["BSDF"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    source = Path(bpy.data.filepath).resolve()
    output = args.output.resolve()
    if source.name != "overgrown-raccoon.blend" or output == source or output.exists() or output.suffix != ".blend":
        parser.error("open the extracted overgrown-raccoon.blend and choose a new derived .blend output")
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    groom = bpy.data.materials[FUR_SHADER]
    bake_material = groom_bake_material(groom)
    report = {"source": source.name, "output": output.name, "groom": {}}
    for part, stride in FUR_STRIDES.items():
        obj = bpy.data.objects[f"GEO-raccoon-fur_{part}"]
        report["groom"][obj.name] = retain_strands(obj, stride)
        report["groom"][obj.name].update(bake_groom_color(obj, bake_material))
        report["groom"][obj.name]["source_normals"] = retain_groom_normals(obj)
    bpy.data.materials.remove(bake_material)
    used_materials = {slot.material for obj in scene.objects if obj.type == "MESH" for slot in obj.material_slots if slot.material}
    for material in used_materials:
        adapt_material(material)
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
