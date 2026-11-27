"""Bind an OVERGROWN character to a game skeleton derived from its source weights."""
import argparse
from collections import defaultdict
import json
from math import atan2, cos, pi, radians, sin
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.kdtree import KDTree


UP = Vector((0, 0, 1))
PART_PREFIXES = {"raccoon": "GEO-raccoon-", "hedgehog": "GEO-hhog-"}


def source_joints(body):
    indexes = {group.index: group.name[4:] for group in body.vertex_groups if group.name.startswith("DEF-")}
    sums = defaultdict(Vector)
    weights = defaultdict(float)
    for vertex in body.data.vertices:
        point = body.matrix_world @ vertex.co
        for item in vertex.groups:
            name = indexes.get(item.group)
            if name and item.weight > .01:
                sums[name] += item.weight * point
                weights[name] += item.weight
    return {name: total / weights[name] for name, total in sums.items()}


def build_skeleton(collection, j, forward, species):
    armature = bpy.data.armatures.new(f"OVERGROWN {species} game bones")
    rig = bpy.data.objects.new(f"OVERGROWN_{species}_rig", armature)
    rig["bone_prefix"] = species.capitalize() + "_"
    prefix = rig["bone_prefix"]
    collection.objects.link(rig)
    rig.show_in_front = True
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")

    def bone(name, head, tail, parent=None):
        edit = armature.edit_bones.new(prefix + name)
        edit.head, edit.tail = head, tail
        if parent:
            edit.parent = armature.edit_bones[prefix + parent]

    bone("Hips", j["Hips"], j["Spine"])
    bone("Spine", j["Spine"], j["Chest"], "Hips")
    bone("Chest", j["Chest"], j["Neck"], "Spine")
    bone("Head", j["Head_Base"], j["Head"], "Chest")
    bone("Jaw", j["Jaw"] - forward * .025, j["Jaw_Front"], "Head")
    if species == "raccoon":
        bone("Bag", j["Hips"] + Vector((-.09, -.06, .12)), j["Hips"] + Vector((-.1, -.07, .06)), "Hips")
        tail = ("Tail_Root", "Tail1", "Tail2", "Tail3")
        for i, group in enumerate(tail[:-1]):
            bone(group, j[group], j[tail[i + 1]], tail[i - 1] if i else "Hips")
        bone("Tail3", j["Tail3"], j["Tail3"] + (j["Tail3"] - j["Tail2"]) * .5, "Tail2")

    for side in (".L", ".R"):
        shoulder = j["Shoulder" + side].lerp(j["UpperArm_1" + side], .48)
        elbow = j["UpperArm_2" + side].lerp(j["Forearm_1" + side], .27)
        wrist = j["Forearm_2" + side].lerp(j["Hand" + side], .55)
        hip = j["Hips"].lerp(j["Thigh_1" + side], .78) + UP * .06
        knee = j["Thigh_2" + side].lerp(j["Knee_1" + side], .4)
        ankle = j["Knee_2" + side].lerp(j["Foot" + side], .5)
        bone("Arm" + side, shoulder, elbow, "Chest")
        bone("Forearm" + side, elbow, wrist, "Arm" + side)
        bone("Hand" + side, wrist, wrist + (j["Hand" + side] - elbow) * .48, "Forearm" + side)
        bone("Thigh" + side, hip, knee, "Hips")
        bone("Shin" + side, knee, ankle, "Thigh" + side)
        bone("Foot" + side, ankle, j["Toes" + side], "Shin" + side)
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def game_group(name):
    if name in ("Hips", "Crotch") or name.startswith("COR-Thigh"):
        return "Hips"
    if name == "Spine" or name == "Tweak_Back":
        return "Spine"
    if name in ("Neck", "Chest"):
        return "Chest"
    if name.startswith(("Jaw", "Lip_Lower", "Chin", "Teeth_Lower", "Tongue")):
        return "Jaw"
    if name.startswith("Tail"):
        return name if name in ("Tail_Root", "Tail1", "Tail2", "Tail3") else "Tail3"
    if name.startswith("Satchel_strap"):
        return "Chest" if name.endswith(("2", "3", "4")) else "Bag"
    suffix = name[-2:]
    if suffix in (".L", ".R"):
        for prefixes, bone in (
            (("Shoulder", "UpperArm"), "Arm"), (("Elbow", "Forearm", "Tuft_Elbow"), "Forearm"),
            (("Hand", "Finger"), "Hand"), (("Thigh",), "Thigh"),
            (("Knee",), "Shin"), (("Foot", "Toe"), "Foot"),
        ):
            if name.startswith(prefixes):
                return bone + suffix
    return "Head"


def source_weights(obj):
    mapping = {g.index: game_group(g.name[4:]) for g in obj.vertex_groups if g.name.startswith("DEF-")}
    for vertex in obj.data.vertices:
        weights = defaultdict(float)
        for item in vertex.groups:
            name = mapping.get(item.group)
            if name and item.weight > 0:
                weights[name] += item.weight
        yield vertex, weights


def sample_body(body):
    samples = [(body.matrix_world @ vertex.co, weights) for vertex, weights in source_weights(body) if weights]
    tree = KDTree(len(samples))
    for index, (point, _) in enumerate(samples):
        tree.insert(point, index)
    tree.balance()
    return tree, [weights for _, weights in samples]


def transfer_weights(point, samples):
    tree, source = samples
    merged = defaultdict(float)
    for _, index, distance in tree.find_n(point, 4):
        factor = 1 / max(distance, .003) ** 2
        for name, weight in source[index].items():
            merged[name] += factor * weight
    return merged


def bind_mesh(obj, rig, samples, part_prefix):
    name = obj.name.removeprefix(part_prefix)
    prefix = rig["bone_prefix"]
    rigid = None
    if name.startswith(("eye.", "highlight.", "eye_highlight.", "teeth_upper", "hat")):
        rigid = "Head"
    elif name.startswith(("teeth_lower", "tongue")):
        rigid = "Jaw"
    elif name != "satchel_strap" and (name.startswith("satchel") or name in ("backknob", "knobbie", "metal_ring")):
        rigid = "Bag"
    elif name.startswith(("fur_spikes", "spikes_")):
        rigid = "Spine"
    groups = {}
    original, transferred = 0, 0
    for vertex, weights in source_weights(obj):
        if rigid:
            weights = {rigid: 1}
        elif weights:
            original += 1
        else:
            weights = transfer_weights(obj.matrix_world @ vertex.co, samples)
            transferred += 1
        influences = sorted(weights.items(), key=lambda item: item[1], reverse=True)[:4]
        total = sum(w for _, w in influences)
        if total <= 0:
            raise RuntimeError(f"Missing skin weight on {obj.name} vertex {vertex.index}")
        for bone, weight in influences:
            if bone not in groups:
                groups[bone] = obj.vertex_groups.new(name=prefix + bone)
            groups[bone].add([vertex.index], weight / total, "REPLACE")
    modifier = obj.modifiers.new("OVERGROWN game deformation", "ARMATURE")
    modifier.object = rig
    pose = obj.matrix_world.copy()
    obj.parent = rig
    obj.matrix_world = pose
    return {"vertices": len(obj.data.vertices), "mapped_source": original, "transferred": transferred, "rigid_bone": rigid}


def sole_samples(body, prefix):
    vertices = [(body.matrix_world @ v.co, v) for v in body.data.vertices]
    sole = min(point.z for point, _ in vertices)
    groups = {g.index: g.name for g in body.vertex_groups if g.name.startswith(prefix)}
    return [
        (point, [(groups[item.group], item.weight) for item in vertex.groups if item.group in groups])
        for point, vertex in vertices if point.z <= sole + .04
    ]


def animate(rig, side, forward, contacts):
    bones = rig.pose.bones
    prefix = rig["bone_prefix"]
    axes = {name: bone.bone.matrix_local.to_3x3().inverted() for name, bone in bones.items()}
    rest = {name: bone.bone.matrix_local.copy() for name, bone in bones.items()}
    inverse_rest = {name: matrix.inverted() for name, matrix in rest.items()}
    rest_floor = min(point.z for point, _ in contacts)

    def grounded_height():
        posed, deformation = {}, {}
        for bone in bones:
            name = bone.name
            base = rest[name]
            if bone.parent:
                parent = bone.parent.name
                base = posed[parent] @ inverse_rest[parent] @ base
            posed[name] = base @ bone.matrix_basis
            deformation[name] = posed[name] @ inverse_rest[name]
        return min(sum(weight * (deformation[name] @ point).z for name, weight in weights) for point, weights in contacts)

    def rotate(name, axis, angle):
        bone = bones.get(prefix + name)
        if bone:
            bone.rotation_quaternion @= Quaternion(axes[bone.name] @ axis, radians(angle))

    def pose(action, phase):
        for bone in bones:
            bone.rotation_quaternion = Quaternion()
            bone.location = Vector()

        # Lower the arms from the cinematic bind pose into the gameplay idle.
        rotate("Arm.L", forward, -29)
        rotate("Arm.R", forward, 22)
        rotate("Forearm.L", side, -12)
        step = sin(phase * 2 * pi)
        rotate("Chest", side, 1.4 * step)
        rotate("Tail1", UP, 5 * step)
        rotate("Head", forward, 2 * step)
        motion = 0
        if action in ("Walk", "Run"):
            pace = 1 if action == "Walk" else 1.45
            for index, suffix in enumerate((".L", ".R")):
                stride = sin(2 * pi * phase + index * pi)
                lift = max(0, cos(2 * pi * phase + index * pi))
                rotate("Thigh" + suffix, side, stride * 23 * pace)
                rotate("Shin" + suffix, side, -lift * 24 * pace)
                rotate("Foot" + suffix, side, -stride * 6)
                rotate("Arm" + suffix, side, -stride * 18 * pace)
            motion = .018 * abs(step) * pace
            rotate("Tail_Root", UP, 9 * step)
        elif action in ("Sit", "StandUp"):
            seated = .5 - .5 * cos(pi * min(1, phase * 1.65)) if action == "Sit" else .5 + .5 * cos(pi * phase)
            motion = -.125 * seated
            for suffix in (".L", ".R"):
                rotate("Thigh" + suffix, side, -48 * seated)
                rotate("Shin" + suffix, side, 48 * seated)
            rotate("Spine", side, -8 * seated)
        elif action == "Turn":
            rotate("Hips", UP, 6 * step)
            rotate("Chest", UP, 13 * step)
            rotate("Head", UP, 10 * step)
            rotate("Tail_Root", UP, -9 * step)
        elif action == "Greeting":
            envelope = sin(pi * phase)
            rotate("Arm.L", forward, 61 * envelope)
            rotate("Forearm.L", forward, 30 * envelope)
            rotate("Hand.L", UP, step * envelope * 25)
        elif action == "Talk":
            rotate("Jaw", side, 9 * abs(sin(phase * 4 * pi)))
            rotate("Head", side, 5 * step)
        root = bones[prefix + "Hips"]
        root.location = axes[root.name] @ (UP * motion)
        lift = .035 * step * step if action == "Run" else 0
        root.location += axes[root.name] @ (UP * (rest_floor + lift - grounded_height()))

    timing = {"Idle": 60, "Walk": 32, "Run": 24, "Turn": 27, "Sit": 60, "StandUp": 30, "Greeting": 48, "Talk": 45}
    data = rig.animation_data_create()
    for name, duration in timing.items():
        action = bpy.data.actions.new(name)
        data.action = action
        for frame in range(1, duration + 2, 2):
            pose(name, (frame - 1) / duration)
            for bone in bones:
                bone.keyframe_insert(data_path="rotation_quaternion", frame=frame, group=bone.name)
            bones[prefix + "Hips"].keyframe_insert(data_path="location", frame=frame, group=prefix + "Hips")
        if duration % 2:
            pose(name, 1)
            for bone in bones:
                bone.keyframe_insert(data_path="rotation_quaternion", frame=duration + 1, group=bone.name)
            bones[prefix + "Hips"].keyframe_insert(data_path="location", frame=duration + 1, group=prefix + "Hips")
        data.action = None
        track = data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 1, action)
    return timing


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--species", choices=PART_PREFIXES, default="raccoon")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    source = Path(bpy.data.filepath).resolve()
    output = args.output.resolve()
    if output == source or output.exists() or output.suffix != ".blend":
        parser.error("choose a new derived .blend output")
    part_prefix = PART_PREFIXES[args.species]
    collection = bpy.data.collections["CH-" + args.species]
    body = bpy.data.objects[part_prefix + "body"]
    bpy.context.view_layer.update()
    joints = source_joints(body)
    forward = joints["Jaw_Front"] - joints["Head_Base"]
    forward.z = 0
    forward.normalize()
    side = UP.cross(forward)
    bpy.ops.object.select_all(action="DESELECT")
    rig = build_skeleton(collection, joints, forward, args.species)
    samples = sample_body(body)
    report = {"source": source.name, "output": output.name, "meshes": {}, "bones": len(rig.data.bones)}
    feet = []
    render_objects = list(collection.all_objects)
    for obj in render_objects:
        if obj == rig:
            continue
        if obj.type != "MESH" or obj.hide_render or not obj.name.startswith(part_prefix) or "_curve." in obj.name:
            for owner in list(obj.users_collection):
                if owner == collection or owner in collection.children_recursive:
                    owner.objects.unlink(obj)
            continue
        if obj.name in (part_prefix + "body", part_prefix + "fur_paws"):
            feet.extend((obj.matrix_world @ Vector(point)).z for point in obj.bound_box)
        report["meshes"][obj.name] = bind_mesh(obj, rig, samples, part_prefix)
    heading = -pi / 2 - atan2(forward.y, forward.x)
    center = Vector((joints["Hips"].x, joints["Hips"].y, min(feet)))
    contacts = sole_samples(body, rig["bone_prefix"])
    rig.matrix_world = Matrix.Rotation(heading, 4, "Z") @ Matrix.Translation(-center)
    report["sole_samples"] = len(contacts)
    report["actions_frames"] = animate(rig, side, forward, contacts)
    bpy.context.scene.render.fps = 30
    bpy.context.scene.frame_set(1)
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
