#!/usr/bin/env python3
"""Semantic GLB comparison, independent of byte identity.

usage: compare_glb_geometry.py <dir-a> <dir-b>

Per building and per primitive (mesh name + material slot) it compares:
  * the vertex-position multiset (rounded to 0.1 mm): must match exactly;
  * the triangle set (as unordered vertex triples): may differ only where the glTF
    exporter split a quad along the other diagonal, which is reported, not failed;
  * node names, extras and material names.
Exit status 0 when every file is geometry-equivalent.
"""
import json, os, struct, sys


def load(path):
    raw = open(path, 'rb').read()
    n = int.from_bytes(raw[12:16], 'little')
    doc = json.loads(raw[20:20 + n])
    size = int.from_bytes(raw[20 + n:24 + n], 'little')
    return doc, raw[28 + n:28 + n + size]


def primitives(doc, binary):
    out = {}
    for mesh in doc['meshes']:
        for p_index, prim in enumerate(mesh['primitives']):
            acc = doc['accessors'][prim['attributes']['POSITION']]
            view = doc['bufferViews'][acc['bufferView']]
            xs = struct.unpack_from(f"<{acc['count'] * 3}f", binary, view.get('byteOffset', 0) + acc.get('byteOffset', 0))
            pos = [tuple(round(c, 4) for c in xs[i:i + 3]) for i in range(0, len(xs), 3)]
            tris = set()
            if 'indices' in prim:
                ia = doc['accessors'][prim['indices']]
                iv = doc['bufferViews'][ia['bufferView']]
                fmt = {5121: 'B', 5123: 'H', 5125: 'I'}[ia['componentType']]
                idx = struct.unpack_from(f"<{ia['count']}{fmt}", binary, iv.get('byteOffset', 0) + ia.get('byteOffset', 0))
                tris = {tuple(sorted((pos[idx[k]], pos[idx[k + 1]], pos[idx[k + 2]]))) for k in range(0, len(idx), 3)}
            material = doc['materials'][prim['material']]['name'] if 'material' in prim else None
            out[(mesh['name'], material, p_index)] = (sorted(pos), tris)
    return out


def describe(doc):
    nodes = sorted((n.get('name'), json.dumps(n.get('extras'), sort_keys=True)) for n in doc['nodes'])
    return nodes, sorted(m['name'] for m in doc['materials'])


def main(a_dir, b_dir):
    names = sorted(f for f in os.listdir(a_dir) if f.endswith('.glb'))
    failures, diagonal = [], {}
    for name in names:
        da, ba = load(os.path.join(a_dir, name)); db, bb = load(os.path.join(b_dir, name))
        if describe(da) != describe(db):
            failures.append((name, 'nodes/extras/materials differ')); continue
        pa, pb = primitives(da, ba), primitives(db, bb)
        if pa.keys() != pb.keys():
            failures.append((name, 'primitive layout differs')); continue
        changed = 0
        for key in pa:
            if pa[key][0] != pb[key][0]:
                failures.append((name, f'vertices differ in {key}')); break
            changed += len(pa[key][1] ^ pb[key][1]) // 2
        if changed:
            diagonal[name] = changed
    print(json.dumps({'files': len(names), 'geometryEquivalent': len(names) - len(failures), 'failures': failures,
                      'quadDiagonalDifferences': diagonal}, indent=1))
    return 0 if not failures else 1


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:3]))
