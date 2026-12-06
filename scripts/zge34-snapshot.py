#!/usr/bin/env python3
"""Inventory the checkout and optionally assemble a dependency-free release review copy."""

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import subprocess


ROOT = Path(__file__).resolve().parents[1]
INPUT_ROOTS = {"api", "assets", "azl", "examples", "games", "packages", "platform", "scripts", "src", "tests"}
BUILDS = {"artifacts/runtime-reconstruction/index-reconstructed.js", "artifacts/runtime-reconstruction/model-runtime-reconstructed.js"}
INPUT_FILES = {
    ".env.example", ".htaccess", ".node-version", "index.html", "index.php", "package-lock.json", "package.json", "start-local.mjs", "version.php",
    "docs/engine/ZGE17_MOVEMENT_PARITY_BASELINE.json",
}
PRIVATE_ROOTS = {"data", ".local", ".playwright-mcp", ".cursor", ".claude", ".lingcode"}


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args]).decode("utf-8", errors="surrogateescape")


def records(*args):
    return [row for row in git(*args).split("\0") if row]


def hash_file(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def category(name, mode):
    parts = PurePosixPath(name).parts
    if parts[0] in PRIVATE_ROOTS or name in {".env", ".env.production"}:
        return "excluded_private"
    if mode == "160000" or parts[0] in {"sentinel-grid", "stable-fast-3d"}:
        return "excluded_separate_project"
    if "node_modules" in parts:
        return "installed_dependency"
    if name in BUILDS:
        return "reconstruction_output"
    if name.startswith("assets/source-art/"):
        return "art_source"
    if name in INPUT_FILES or parts[0] in INPUT_ROOTS or name.startswith("docs/governance/"):
        return "review_input"
    return "other_workspace_file"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory", type=Path, required=True)
    parser.add_argument("--snapshot", type=Path, help="New directory for reviewed inputs only")
    args = parser.parse_args()
    if args.snapshot:
        args.snapshot.resolve().mkdir(parents=True, exist_ok=False)

    head = {}
    for row in records("ls-tree", "-rz", "HEAD"):
        entry, name = row.split("\t", 1)
        mode, _, oid = entry.split()
        head[name] = (mode, oid)
    index = {}
    for row in records("ls-files", "--stage", "-z"):
        entry, name = row.split("\t", 1)
        mode, oid, stage = entry.split()
        if stage != "0":
            raise ValueError(f"Resolve the index conflict before snapshotting {name}")
        index[name] = (mode, oid)
    status = {row[3:]: row[:2] for row in records("status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all")}
    untracked = set(records("ls-files", "--others", "--exclude-standard", "-z"))
    # Inventory ignored deployment assets explicitly. Keep private saves and dependency trees out of the copy.
    ignored_assets = set(records("ls-files", "--others", "--ignored", "--exclude-standard", "-z", "--", "assets"))
    files = []
    counts = {}
    input_digest = hashlib.sha256()
    for name in sorted(set(head) | set(index) | untracked | ignored_assets):
        mode, original = head.get(name, (None, None))
        index_mode, staged = index.get(name, (None, None))
        lane = category(name, index_mode or mode)
        if name in ignored_assets and lane == "review_input":
            lane = "ignored_asset"
        counts[lane] = counts.get(lane, 0) + 1
        if lane == "excluded_private":
            continue
        path = ROOT / name
        file = {"path": name, "category": lane, "status": status.get(name, "!!" if name in ignored_assets else "  "),
                "headMode": mode, "headBlob": original, "indexMode": index_mode, "indexBlob": staged}
        if path.is_symlink():
            file["symlink"] = str(path.readlink())
        elif path.is_file():
            file["bytes"] = path.stat().st_size
            if lane in {"review_input", "reconstruction_output", "ignored_asset", "art_source"}:
                file["sha256"] = hash_file(path)
        if lane == "review_input" and "sha256" in file:
            input_digest.update(f'{file["sha256"]} {name}\n'.encode("utf-8", errors="surrogateescape"))
            if args.snapshot:
                destination = args.snapshot / name
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(path, destination)
                if hash_file(destination) != file["sha256"]:
                    raise ValueError(f"Input changed while being copied {name}")
        files.append(file)

    report = {"schema": "zeknova.zge34.source-inventory.v1", "head": git("rev-parse", "HEAD").strip(),
              "branch": git("branch", "--show-current").strip(), "counts": counts, "inputSha256": input_digest.hexdigest(),
              "files": files}
    args.inventory.parent.mkdir(parents=True, exist_ok=True)
    args.inventory.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({key: value for key, value in report.items() if key != "files"}, indent=2))


if __name__ == "__main__":
    main()
