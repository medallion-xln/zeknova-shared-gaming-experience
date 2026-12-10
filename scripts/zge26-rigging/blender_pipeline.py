"""Non-destructive Blender import audit, Mixamo handoff and candidate retarget/export."""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

SPEC = json.loads(Path(__file__).with_name("humanoid.json").read_text())


def import_model(path):
    before = set(bpy.data.objects)
    if path.suffix.lower() == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(path))
    else:
        bpy.ops.import_scene.gltf(filepath=str(path))
    return [item for item in bpy.context.scene.objects if item not in before]


def inspect(objects):
    meshes = [o for o in objects if o.type == "MESH"]
    rigs = [o for o in objects if o.type == "ARMATURE"]
    bounds = [mesh.matrix_world @ Vector(corner) for mesh in meshes for corner in mesh.bound_box]
    stats = {
        "meshes": len(meshes), "vertices": sum(len(mesh.data.vertices) for mesh in meshes),
        "armatures": [{"name": rig.name, "bones": len(rig.data.bones)} for rig in rigs],
        "height": max((point.z for point in bounds), default=0) - min((point.z for point in bounds), default=0),
        "weightedVertices": 0, "unweightedSkinVertices": 0, "sumOutsideTolerance": 0, "overFourInfluences": 0,
    }
    for mesh in meshes:
        armature = mesh.find_armature()
        if not armature:
            continue
        bone_groups = {group.index for group in mesh.vertex_groups if group.name in armature.data.bones}
        for vertex in mesh.data.vertices:
            weights = [item.weight for item in vertex.groups if item.group in bone_groups and item.weight > 1e-6]
            if not weights:
                stats["unweightedSkinVertices"] += 1
                continue
            stats["weightedVertices"] += 1
            stats["sumOutsideTolerance"] += abs(sum(weights) - 1) > .002
            stats["overFourInfluences"] += len(weights) > 4
    return stats


def sample_pose_bounds(objects):
    scene = bpy.context.scene
    actions = {o.animation_data.action for o in objects if o.animation_data and o.animation_data.action}
    if not actions:
        return {"activeActions": [], "samples": []}
    begin = min(action.frame_range[0] for action in actions)
    end = max(action.frame_range[1] for action in actions)
    previous = scene.frame_current
    samples = []
    try:
        for frame in sorted({round(begin + (end - begin) * i / 4) for i in range(5)}):
            scene.frame_set(frame)
            depsgraph = bpy.context.evaluated_depsgraph_get()
            points = []
            for mesh in (obj for obj in objects if obj.type == "MESH"):
                evaluated = mesh.evaluated_get(depsgraph)
                points.extend(evaluated.matrix_world @ Vector(corner) for corner in evaluated.bound_box)
            if not points or any(not math.isfinite(value) for point in points for value in point):
                raise ValueError(f"Invalid evaluated mesh bounds at frame {frame}")
            size = [max(point[i] for point in points) - min(point[i] for point in points) for i in range(3)]
            samples.append({"frame": frame, "dimensions": size})
    finally:
        scene.frame_set(previous)
    return {"activeActions": sorted(action.name for action in actions), "samples": samples}


def select_only(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)


def export_handoff(objects, output):
    meshes = [obj for obj in objects if obj.type == "MESH"]
    if not meshes:
        raise ValueError("A Mixamo handoff needs the original mesh geometry")
    transforms = [obj.matrix_world.copy() for obj in meshes]
    corners = [matrix @ Vector(corner) for obj, matrix in zip(meshes, transforms) for corner in obj.bound_box]
    minimum = Vector(tuple(min(p[i] for p in corners) for i in range(3)))
    maximum = Vector(tuple(max(p[i] for p in corners) for i in range(3)))
    height = maximum.z - minimum.z
    if not math.isfinite(height) or height <= 0:
        raise ValueError("Mesh has invalid rest height")
    center = Vector(((minimum.x + maximum.x) / 2, (minimum.y + maximum.y) / 2, minimum.z))
    normalize = Matrix.Scale(SPEC["limits"]["officerGameplayHeightMeters"] / height, 4) @ Matrix.Translation(-center)
    for obj, matrix in zip(meshes, transforms):
        obj.parent = None
        obj.animation_data_clear()
        for modifier in list(obj.modifiers):
            if modifier.type == "ARMATURE":
                obj.modifiers.remove(modifier)
        obj.matrix_world = normalize @ matrix
    select_only(meshes)
    bpy.ops.export_scene.fbx(filepath=str(output), use_selection=True, object_types={"MESH"},
                             axis_forward="-Z", axis_up="Y", bake_anim=False,
                             path_mode="COPY", embed_textures=True)


def require_rig(objects, role):
    rigs = [obj for obj in objects if obj.type == "ARMATURE"]
    if len(rigs) != 1:
        raise ValueError(f"{role} must contain one armature")
    return rigs[0]


def retarget(source, target, start, end, style):
    if end <= start or end - start > 7200:
        raise ValueError("Choose an explicit bounded source frame range")
    names = {bone.name.rsplit(":", 1)[-1]: bone.name for bone in source.pose.bones}
    pairs = {}
    for mapping in SPEC["joints"].values():
        src = names.get(mapping[style])
        dst = mapping["zge"]
        if not src or dst not in target.pose.bones:
            raise ValueError("Missing canonical joint mapping: " + dst)
        pairs[dst] = src
    target.animation_data_clear()
    align = target.matrix_world.to_quaternion().inverted() @ source.matrix_world.to_quaternion()
    for frame in range(start, end + 1):
        bpy.context.scene.frame_set(frame)
        for dst, src in pairs.items():
            source_bone = source.pose.bones[src]
            bone = target.pose.bones[dst]
            target_rest = bone.bone.matrix_local.to_quaternion()
            source_delta = source_bone.matrix.to_quaternion() @ source_bone.bone.matrix_local.to_quaternion().inverted()
            world_delta = align @ source_delta @ align.inverted()
            parent_delta = bone.parent.matrix.to_quaternion() @ bone.parent.bone.matrix_local.to_quaternion().inverted() if bone.parent else world_delta.__class__()
            local = target_rest.inverted() @ parent_delta.inverted() @ world_delta @ target_rest
            bone.rotation_mode = "QUATERNION"
            if bone.rotation_quaternion.dot(local) < 0:
                local.negate()
            bone.rotation_quaternion = local
            bpy.context.view_layer.update()
            bone.keyframe_insert("rotation_quaternion", frame=frame, group=dst)
    target.animation_data.action.name = "ZGE_RetargetCandidate"


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["inspect", "pose-audit", "neutral-fbx", "retarget"])
    parser.add_argument("model", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--source", type=Path)
    parser.add_argument("--source-profile", choices=["zge", "mixamo"], default="mixamo")
    parser.add_argument("--frames", type=int, nargs=2)
    parser.add_argument("--fps", type=int, default=30)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if args.output:
        args.output = args.output.resolve()
        if args.output.exists():
            raise FileExistsError("Refusing to replace output: " + str(args.output))
        args.output.parent.mkdir(parents=True, exist_ok=True)
    if args.mode == "retarget":
        if not args.source or not args.frames or not args.output or not 1 <= args.fps <= 120:
            parser.error("Retarget requires --source, --frames start end, --output and FPS 1–120")
        source_objects = import_model(args.source.resolve())
    objects = import_model(args.model.resolve())
    report = inspect(objects)
    if args.mode == "pose-audit":
        report["poseBounds"] = sample_pose_bounds(objects)
    if args.mode == "neutral-fbx":
        if not args.output or args.output.suffix != ".fbx":
            parser.error("Provide a fresh .fbx output")
        export_handoff(objects, args.output)
    if args.mode == "retarget":
        if args.output.suffix not in (".glb", ".blend"):
            parser.error("Provide a fresh .glb or .blend output")
        bpy.context.scene.render.fps = args.fps
        bpy.context.scene.frame_start, bpy.context.scene.frame_end = args.frames
        retarget(require_rig(source_objects, "Source"), require_rig(objects, "Target"),
                 *args.frames, args.source_profile)
        for item in source_objects:
            bpy.data.objects.remove(item, do_unlink=True)
        bpy.context.scene.frame_set(args.frames[0])
        if args.output.suffix == ".blend":
            bpy.ops.wm.save_as_mainfile(filepath=str(args.output))
        else:
            select_only(objects)
            bpy.ops.export_scene.gltf(filepath=str(args.output), use_selection=True, export_format="GLB",
                                      export_animations=True, export_animation_mode="ACTIVE_ACTIONS")
    print("ZGE26_BLENDER " + json.dumps(report, sort_keys=True))


run()
