"""Read rig and animation metadata without decoding or mutating the existing GLBs."""
import json
import struct
from pathlib import Path

ROOT = Path("assets/models")
PLAYERS = {
    "ensign": ["ensign-engineer.glb", "ensign-engineer-run-v2.anim.glb", "ensign-engineer-roll-fire.anim.glb", "ensign-engineer-death.anim.glb", "ensign-engineer-heavy-minigun.anim.glb", "ensign-support-scout.glb"],
    "lieutenant": ["lieutenant-astronaut.glb", "lieutenant-astronaut-run.anim.glb", "lieutenant-mech-walk.glb", "lieutenant-mech-run.anim.glb"],
    "captain": ["captain-engineer-walk.glb", "captain-engineer-run.glb", "captain-mech-walk.glb", "captain-mech-run.glb"],
}
ENEMIES = {
    role: [f"zeknovan-{role}-walk.glb", f"zeknovan-{role}-run.glb"]
    for role in ("stalker", "spitter", "saboteur", "skyray", "juggernaut")
}
ENEMIES["burrower"] = ["zeknovan-burrower.glb"]
WEAPONS = ("voidsting", "singularity", "thunderclaw")

def inventory(filename):
    path = ROOT / filename
    if not path.exists():
        return {"path": str(path), "missing": True}
    with path.open("rb") as stream:
        magic, version, _ = struct.unpack("<4sII", stream.read(12))
        assert magic == b"glTF" and version == 2
        size, kind = struct.unpack("<II", stream.read(8))
        assert kind == 0x4e4f534a
        doc = json.loads(stream.read(size))
    nodes = doc.get("nodes", [])
    primitives = [p for mesh in doc.get("meshes", []) for p in mesh["primitives"]]
    skin = [[nodes[n].get("name", str(n)) for n in s["joints"]] for s in doc.get("skins", [])]
    bounds = []
    for primitive in primitives:
        index = primitive["attributes"].get("POSITION")
        if index is not None:
            accessor = doc["accessors"][index]
            if "min" in accessor and "max" in accessor:
                bounds.append({"accessor": index, "min": accessor["min"], "max": accessor["max"]})
    clips = []
    for clip in doc.get("animations", []):
        durations = [doc["accessors"][s["input"]].get("max", [0])[0] for s in clip["samplers"]]
        channels = [
            {"bone": nodes[c["target"]["node"]].get("name"), "path": c["target"]["path"]}
            for c in clip["channels"] if "node" in c["target"]
        ]
        clips.append({"name": clip.get("name"), "duration": max(durations, default=0), "channels": channels})
    roots = [
        {k: nodes[i][k] for k in ("name", "translation", "rotation", "scale", "matrix") if k in nodes[i]}
        for scene in doc.get("scenes", []) for i in scene.get("nodes", [])
    ]
    return {
        "path": str(path), "sourceSceneRootTransforms": roots, "accessorBounds": bounds,
        "skins": skin, "weightedPrimitives": sum("JOINTS_0" in p["attributes"] and "WEIGHTS_0" in p["attributes"] for p in primitives),
        "clips": clips, "compressed": doc.get("extensionsUsed", []),
    }

result = {
    "characters": {rank: [inventory(filename) for filename in files] for rank, files in PLAYERS.items()},
    "enemies": {role: [inventory(filename) for filename in files] for role, files in ENEMIES.items()},
    "weapons": {id: inventory(f"weapon-{id}.glb") for id in WEAPONS},
    "playableScale": {"targetMeters": 1.82, "capsuleRadius": .34, "dominantSocket": "RightHand", "supportSocket": "ZGE support grip", "muzzleSocket": "ZGE muzzle"},
}
Path("docs/engine/evidence/zge25/rig-inventory.json").write_text(json.dumps(result, indent=2) + "\n")
