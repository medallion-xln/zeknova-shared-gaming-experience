"""Audit the native ZGE character roster and every character/weapon GLB in assets/models."""
import argparse
import hashlib
import json
import math
import re
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "assets/models"
HUMANOID = (
    "Hips", "Spine02", "Spine01", "Spine", "neck", "Head",
    *(side + joint for side in ("Left", "Right") for joint in
      ("Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase")),
)
GUARDIAN_ASSETS = dict(zip(
    ("desert_sunscar_colossus", "wetlands_mire_siren", "forest_ancient_thornwarden",
     "highlands_stormback", "arctic_white_screecher", "wetlands_drowned_tremor",
     "arctic_archive_shade", "forest_serephina", "desert_cinder_scrapper",
     "wetlands_broodwarden", "highlands_sentinel_prime", "forest_max_orphanage"),
    ("sunscar-colossus", "mire-siren", "ancient-thornwarden", "stormback",
     "white-screecher", "drowned-tremor", "archive-shade", "serephina",
     "obsidian-knight", "insect-king", "sentinel-prime", "max-orphanage"),
))
ALIASES = {
    "Reverie": "idle", "Resonance": "cast", "Observation": "phase_1",
    "Adaptation": "phase_2", "PrimeAscension": "phase_3",
    "SimulationZero": "attack_ultimate", "NullDischarge": "attack_discharge", "AegisPulse": "attack_defense",
    "Burrower Run": "run", "Burrower Walk": "walk",
}
SUFFIXES = {
    "walking_man": "walk", "running": "run", "Axe_Stance": "idle",
    "run-v2": "run", "roll-fire": "dodge_fire", "heavy-minigun": "fire_heavy",
    "rifle-fire": "fire_rifle", "run": "run", "idle": "idle", "death": "death",
    "judgment": "attack_judgment", "combo": "attack_combo", "spin": "attack_spin",
    "slash": "attack_slash", "dive": "attack_dive", "slam": "attack_slam", "throw": "attack_throw",
    "ritual": "cast", "volley": "attack_volley", "hook": "attack_hook", "roar": "attack_roar",
}
LEGACY_CORRUPT_RUNS = {
    f"{rig}-run.anim.glb" for rig in (
        "captain-mech", "zeknovan-juggernaut", "zeknovan-saboteur",
        "zeknovan-skyray", "zeknovan-spitter", "zeknovan-stalker",
    )
}


def glb_document(data):
    magic, version, length = struct.unpack_from("<4sII", data)
    size, kind = struct.unpack_from("<I4s", data, 12)
    if magic != b"glTF" or version != 2 or length != len(data) or kind != b"JSON" or size + 20 > length:
        raise ValueError("Invalid GLB 2.0 container")
    return json.loads(data[20:20 + size])


def clip_id(path, name):
    if name in ALIASES:
        return ALIASES[name]
    for suffix, label in SUFFIXES.items():
        if path.name.endswith("-" + suffix + ".anim.glb") or "|" + suffix + "|" in name:
            return label
    return None


def asset(path):
    data = path.read_bytes()
    doc = glb_document(data)
    nodes, accessors = doc.get("nodes", []), doc.get("accessors", [])
    name = lambda i: nodes[i].get("name", "node-" + str(i))
    parents = {child: i for i, node in enumerate(nodes) for child in node.get("children", [])}
    skins, warnings = [], []
    for skin in doc.get("skins", []):
        joints = skin["joints"]
        if len(set(joints)) != len(joints) or len({name(i) for i in joints}) != len(joints):
            warnings.append("duplicate_skin_joint_or_name")
        bind = skin.get("inverseBindMatrices")
        if bind is not None and accessors[bind]["count"] != len(joints):
            warnings.append("bind_matrix_count_mismatch")
        skins.append([{"name": name(i), "parent": name(parents[i]) if i in parents else None} for i in joints])
    meshes = doc.get("meshes", [])
    primitives = [p for mesh in meshes for p in mesh["primitives"]]
    weighted = 0
    for primitive in primitives:
        attributes = primitive["attributes"]
        for field in ("JOINTS_0", "WEIGHTS_0"):
            if field in attributes and accessors[attributes[field]]["count"] != accessors[attributes["POSITION"]]["count"]:
                warnings.append("skin_vertex_count_mismatch")
        if ("JOINTS_0" in attributes) != ("WEIGHTS_0" in attributes):
            warnings.append("unpaired_joint_weight_attribute")
        weighted += "JOINTS_0" in attributes and "WEIGHTS_0" in attributes
    clips = []
    for animation in doc.get("animations", []):
        label = animation.get("name", "")
        durations = [accessors[s["input"]].get("max", [None])[0] for s in animation["samplers"]]
        valid = bool(durations) and all(isinstance(t, (int, float)) and math.isfinite(t) and 0 <= t <= 300 for t in durations)
        if not valid:
            warnings.append("invalid_declared_clip_time:" + label)
        channels = [(name(c["target"]["node"]), c["target"]["path"]) for c in animation["channels"] if "node" in c["target"]]
        clips.append({"name": label, "standardId": clip_id(path, label), "declaredSeconds": max(durations) if valid else None,
                      "channels": len(channels), "targets": sorted({n for n, _ in channels}),
                      "translationTargets": sorted({n for n, property_name in channels if property_name == "translation"})})
    return {
        "path": str(path.relative_to(ROOT)), "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
        "nodes": len(nodes), "meshPrimitives": len(primitives), "weightedPrimitives": weighted,
        "vertices": sum(accessors[p["attributes"]["POSITION"]]["count"] for p in primitives),
        "triangles": sum((accessors[p["indices"]]["count"] if "indices" in p else accessors[p["attributes"]["POSITION"]]["count"]) // 3
                         for p in primitives if p.get("mode", 4) == 4),
        "materialCount": len(doc.get("materials", [])), "textureCount": len(doc.get("textures", [])),
        "extensions": doc.get("extensionsRequired", []), "skins": skins,
        "roots": [{k: nodes[i][k] for k in ("name", "matrix", "translation", "rotation", "scale") if k in nodes[i]}
                  for i in doc["scenes"][doc.get("scene", 0)].get("nodes", [])],
        "clips": clips, "warnings": sorted(set(warnings)),
    }


def build_inventory():
    files = {}
    for path in sorted([*MODELS.glob("*.glb"), *(MODELS / "motion").glob("*.glb")]):
        if path.name.startswith(("boss-", "zeknovan-", "ensign-", "lieutenant-", "captain-", "weapon-")):
            key = path.relative_to(MODELS).as_posix()
            try:
                files[key] = asset(path)
                if key in LEGACY_CORRUPT_RUNS:
                    files[key]["quarantined"] = True
            except (ValueError, KeyError, IndexError, struct.error) as error:
                files[key] = {"path": str(path.relative_to(ROOT)), "warnings": [str(error)], "invalid": True}

    characters = []

    def add(id, label, category, preferred, prefix=None, controller=None, note=None, status=None):
        matching = {name: v for name, v in files.items()
                    if name == preferred or (prefix and Path(name).name.startswith(prefix))}
        payload = matching.get(preferred)
        names = {joint["name"] for skin in (payload or {}).get("skins", []) for joint in skin}
        status = status or (
            "BLOCKED_MISSING_ASSET" if not payload else "REQUIRES_MESH_REPAIR" if payload.get("invalid") else
            "MIXAMO_RETARGETABLE" if set(HUMANOID) <= names else "CUSTOM_NONHUMANOID_RIG"
        )
        actions = sorted({clip["standardId"] for v in matching.values() if not v.get("quarantined")
                          for clip in v.get("clips", []) if clip["standardId"]})
        companion_clips = {}
        for name, model in sorted(matching.items(), key=lambda item: not item[0].startswith('motion/')):
            if model.get("quarantined") or (not name.startswith("motion/") and not name.endswith(".anim.glb")):
                continue
            for clip in model.get("clips", []):
                if clip["name"] and clip["declaredSeconds"]:
                    companion_clips.setdefault(clip["name"], {"path": model["path"], "name": clip["name"], "action": clip["standardId"]})
        expected = {
            "officer": ["idle", "walk", "run", "strafe_left", "strafe_right", "jump", "land", "dodge",
                        "fire_rifle", "fire_heavy", "reload", "hit", "death", "respawn"],
            "enemy": ["idle", "walk", "run", "attack", "hit", "death"],
            "guardian": ["idle", "attack", "defeat"],
            "support": ["idle", "walk", "run"],
        }.get(category, [])
        scoped = {"renderRigValidation": "STRUCTURE_ONLY", "motionReview": "PENDING",
                  "gameplayCertification": "NOT_CERTIFIED"}
        characters.append({"id": id, "name": label, "category": category, "rigStatus": status,
                           "model": (payload or {}).get("path"), "files": sorted(matching),
                           "companionClips": list(companion_clips.values()),
                           "actionsWithEmbeddedOrCompanionClips": actions,
                           "actionsWithoutExactFileId": [action for action in expected if action not in actions],
                           "runtimeController": controller, "remediation": note, "certification": scoped})

    officer = "src/game/OfficerPresentation.js + assets/model-runtime-c96327ba.js"
    for rank, name, marine, companion, marine_prefix, companion_prefix in (
        ("ensign", "Ensign", "ensign-engineer.glb", "ensign-support-scout.glb", "ensign-engineer", "ensign-support-scout"),
        ("lieutenant", "Lieutenant", "lieutenant-astronaut.glb", "lieutenant-mech-walk.glb", "lieutenant-astronaut", "lieutenant-mech-"),
        ("captain", "Captain", "captain-engineer-walk.glb", "captain-mech-walk.glb", "captain-engineer", "captain-mech-"),
    ):
        add(rank, name, "officer", marine, marine_prefix, officer, "1.82 m actor target; 0.34 m capsule radius; right hand mount and weapon-specific secondary support. Verify full sole contact/direction/respawn.")
        add(rank + "-support", name + " support unit", "support", companion, companion_prefix,
            "assets/model-runtime-c96327ba.js", "Validate independent rig and motion in command mode.")
    enemy_source = (ROOT / "src/game/Enemies.js").read_text()
    enemy_ids = re.findall(r'"([^"]+)"', re.search(r'ENEMY_ROSTER = Object.freeze\(\[(.*?)\]\)', enemy_source)[1])
    for id in enemy_ids:
        add(id, id.title(), "enemy", "zeknovan-" + id + (".glb" if id == "burrower" else "-walk.glb"),
            "zeknovan-" + id, "native enemy loader + OfficerPresentation", "Native role collider/AI. Validate authored turns, telegraphs, contact, reactions and asset fallback.")
    source = (ROOT / "src/game/BossSystem.js").read_text().split("const bossRows = [", 1)[1].split("];", 1)[0]
    for mission, id, display in re.findall(r'\["([^"]+)", "([^"]+)", "([^"]+)"', source):
        model = GUARDIAN_ASSETS[id]
        classification = "CUSTOM_HUMANOID_RIG" if id == "forest_serephina" else (
            "CUSTOM_NONHUMANOID_RIG" if id in ("forest_max_orphanage", "highlands_sentinel_prime") else None)
        add(id, display, "guardian", "boss-" + model + ".glb", "boss-" + model,
            "BossEncounterDirector / native mission: " + mission,
            "Preserve encounter-controlled scale, weak point and authored phases. Inspect all phase, damage and exit motion.",
            classification)
    assert sum(c["category"] == "guardian" for c in characters) == len(GUARDIAN_ASSETS)
    for id, title, category, file, note in (
        ("resident-villager", "Local villager", "npc", "zeknovan-saboteur-walk.glb", "Procedural fallback in five biome palettes; native promotion can select Saboteur or Spitter."),
        ("resident-traveler", "Traveling resident", "npc", "zeknovan-stalker-walk.glb", "Procedural fallback; native promotion can select Stalker, Saboteur or Spitter."),
        ("remote-officer", "Remote officer", "network", "ensign-engineer.glb", "The authority deck loads the Ensign from accepted movement and shot events. The current replica has no rank field. Legacy rooms retain their procedural remote group."),
        ("officer-placeholder", "Officer loading/legacy fallback", "fallback", None, "Native primitive actor when player art is absent; shares officer gameplay collider."),
        ("enemy-placeholder", "Enemy procedural fallback and allied roles", "fallback", None, "Per-role procedural meshes before HQ residency. Allies reuse native enemy archetypes."),
        ("guardian-placeholder", "Guardian procedural fallback", "fallback", None, "Per-encounter procedural geometry while loading/unavailable; no separate approved GLB."),
        ("lieutenant-companion-source", "Alternate Lieutenant companion asset", "alternate", "lieutenant-companion-mech.glb", "Repository asset; active Lieutenant uses the skinned walk/run mech."),
    ):
        controller = "src/multiplayer/RemoteOfficerMotion.js" if category == "network" else "native reconstructed runtime"
        add(id, title, category, file, controller=controller, note=note,
            status=None if file else "CUSTOM_NONHUMANOID_RIG")
    return {"schema": "ZGE26_CHARACTER_INVENTORY_V1", "scope": "Roster archetypes and procedural variants, not individual live instances",
            "assetValidation": "Container, schema references and declared timing only. Skin deformation, exact weight quality and bound track targets require decode and visual inspection.",
            "characters": characters, "assets": files,
            "officerBounds": {"heightMeters": 1.82, "colliderRadiusMeters": 0.34}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = build_inventory()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    print(f"{len(result['characters'])} roster rows; {len(result['assets'])} GLBs; "
          f"{sum(bool(asset['warnings']) for asset in result['assets'].values())} assets with structural warnings")
