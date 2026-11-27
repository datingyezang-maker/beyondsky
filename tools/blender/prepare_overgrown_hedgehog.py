"""Bake the source hedgehog's groom and knitted hat for glTF."""
import argparse
import json
from pathlib import Path
import sys

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from prepare_overgrown_raccoon import (
    BAKED_COLOR, bake_groom_color, groom_bake_material, material_output,
    original_color, retain_groom_normals, retain_strands,
)


GROOM = {
    "fur_body": ("hedgehog-fur", 3, (48,)),
    "fur_face": ("hedgehog-fur", 2, (72,)),
    "fur_paws": ("hedgehog-fur", 3, (72,)),
    "fur_spikes": ("Spikes Hedgehog", 2, (28, 32, 36, 40, 44, 48)),
    "hat": ("hedgehog-hat", 1, ()),
    "hat_fuzz": ("hedgehog-hat_fuzz", 1, ()),
}


def adapt_material(material, baked_names):
    color = original_color(material)
    uses_eye_texture = material.node_tree and any(
        node.type == "TEX_IMAGE" and node.image and node.image.name == "hedgehog-eyes"
        for node in material.node_tree.nodes
    )
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    shader = tree.nodes.new("ShaderNodeBsdfPrincipled")
    shader.inputs["Base Color"].default_value = color
    shader.inputs["Roughness"].default_value = .74

    def image(name):
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.image = bpy.data.images[name]
        return texture

    if material.name in baked_names:
        color_node = tree.nodes.new("ShaderNodeVertexColor")
        color_node.layer_name = BAKED_COLOR
        tree.links.new(color_node.outputs["Color"], shader.inputs["Base Color"])
        material.use_backface_culling = False
    elif uses_eye_texture:
        tree.links.new(image("hedgehog-eyes").outputs["Color"], shader.inputs["Base Color"])
        shader.inputs["Roughness"].default_value = .28
    elif material.name.startswith("hedgehog-fur"):
        tree.links.new(image("hedgehog-base_color").outputs["Color"], shader.inputs["Base Color"])

    if material.name == "hedgehog-hat":
        uv = tree.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "Alignment"
        texture = image("oversized_knit-normal.exr")
        normal = tree.nodes.new("ShaderNodeNormalMap")
        normal.uv_map = uv.uv_map
        tree.links.new(uv.outputs["UV"], texture.inputs["Vector"])
        tree.links.new(texture.outputs["Color"], normal.inputs["Color"])
        tree.links.new(normal.outputs["Normal"], shader.inputs["Normal"])
    material_output(tree, shader.outputs["BSDF"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    source = Path(bpy.data.filepath).resolve()
    output = args.output.resolve()
    if source.name != "overgrown-hedgehog.blend" or output == source or output.exists() or output.suffix != ".blend":
        parser.error("open the extracted overgrown-hedgehog.blend and choose a new derived .blend output")
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    report = {"source": source.name, "output": output.name, "groom": {}}
    baked_names = {material for material, _, _ in GROOM.values()}
    bake_materials = {
        name: groom_bake_material(bpy.data.materials[name], "Group.001" if name.startswith("hedgehog-hat") else "Group")
        for name in baked_names
    }
    for part, (material, stride, sizes) in GROOM.items():
        obj = bpy.data.objects[f"GEO-hhog-{part}"]
        metrics = retain_strands(obj, stride, sizes) if stride > 1 else {"vertices": len(obj.data.vertices)}
        metrics.update(bake_groom_color(obj, bake_materials[material], material, allow_uniform=part.startswith("hat")))
        if "custom_normal" in obj.data.attributes:
            metrics["source_normals"] = retain_groom_normals(obj)
        report["groom"][obj.name] = metrics
    for material in bake_materials.values():
        bpy.data.materials.remove(material)
    visible = set()
    collection = bpy.data.collections["CH-hedgehog"]
    for obj in list(collection.all_objects):
        if obj.hide_render or obj.name.startswith("HLP-"):
            for owner in list(obj.users_collection):
                if owner == collection or owner in collection.children_recursive:
                    owner.objects.unlink(obj)
            continue
        if obj.type == "MESH":
            visible.update(slot.material for slot in obj.material_slots if slot.material)
    for material in visible:
        adapt_material(material, baked_names)
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
