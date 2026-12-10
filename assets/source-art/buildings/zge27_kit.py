"""ZGE-27 construction building kit (Blender 5.2, run through Blender MCP).

Geometry is written straight into one bmesh per LOD so each building exports
as a handful of draw calls: one mesh per LOD with a material slot per PBR
material. Units are metres, Z up, the main entrance faces -Y (which becomes
+Z, the game's "front", after glTF export).

Every building root carries:
  LOD0       full detail, bevelled
  LOD1       reduced segments, no bevels or fine detail (used beyond ~45 m)
  UPGRADE    optional level-2 module, hidden by the game unless level >= 2
  COL_n      axis-aligned collision boxes (no material, hidden in game)
and custom properties zk_type, zk_radius, zk_height, zk_kit exported as glTF extras.
"""
import bpy, bmesh, math, json
from mathutils import Matrix, Vector, Euler

KIT_VERSION = "zge27-3"
SKIRT = 2.4

# ---------------------------------------------------------------- materials
PALETTE = {
    # name: (base rgb, metallic, roughness, emission rgb or None, emission strength)
    "HullLight":  ((0.60, 0.64, 0.68), 0.70, 0.36, None, 0),
    "HullWhite":  ((0.82, 0.84, 0.86), 0.35, 0.30, None, 0),
    "HullDark":   ((0.085, 0.10, 0.12), 0.65, 0.48, None, 0),
    "Frame":      ((0.20, 0.22, 0.25), 0.88, 0.30, None, 0),
    "Foundation": ((0.27, 0.28, 0.29), 0.05, 0.86, None, 0),
    "Glass":      ((0.035, 0.09, 0.12), 0.20, 0.06, None, 0),
    "Solar":      ((0.025, 0.05, 0.16), 0.55, 0.18, (0.02, 0.06, 0.2), 0.6),
    "Copper":     ((0.72, 0.42, 0.24), 0.95, 0.34, None, 0),
    "Hazard":     ((0.85, 0.62, 0.08), 0.20, 0.55, None, 0),
    "GlowCyan":   ((0.10, 0.55, 0.70), 0.0, 0.30, (0.25, 0.85, 1.0), 6.0),
    "GlowAmber":  ((0.70, 0.40, 0.08), 0.0, 0.30, (1.0, 0.58, 0.16), 6.0),
    "GlowRed":    ((0.60, 0.08, 0.06), 0.0, 0.30, (1.0, 0.16, 0.10), 6.0),
    "GlowGreen":  ((0.20, 0.65, 0.30), 0.0, 0.30, (0.41, 0.98, 0.44), 5.0),
    "GlowWhite":  ((0.80, 0.85, 0.90), 0.0, 0.30, (0.85, 0.95, 1.0), 4.0),
    "WaterSurf":  ((0.08, 0.32, 0.55), 0.10, 0.04, (0.05, 0.25, 0.45), 1.2),
    # ZekNovan aid language: living shell, deep resin, violet and green light
    "ZekShell":   ((0.17, 0.48, 0.64), 0.35, 0.34, None, 0),
    "ZekResin":   ((0.07, 0.21, 0.18), 0.25, 0.55, None, 0),
    "ZekBark":    ((0.20, 0.13, 0.09), 0.05, 0.80, None, 0),
    "ZekLeaf":    ((0.16, 0.52, 0.30), 0.05, 0.55, (0.10, 0.45, 0.20), 0.8),
    "ZekViolet":  ((0.45, 0.28, 0.80), 0.0, 0.25, (0.70, 0.47, 1.0), 6.0),
    "ZekGreen":   ((0.25, 0.75, 0.35), 0.0, 0.25, (0.41, 0.98, 0.44), 5.0),
}


def material(name):
    mat = bpy.data.materials.get("ZK_" + name)
    if mat:
        return mat
    base, metal, rough, emit, strength = PALETTE[name]
    mat = bpy.data.materials.new("ZK_" + name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*base, 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1)
        bsdf.inputs["Emission Strength"].default_value = strength
    mat.diffuse_color = (*base, 1)
    return mat


# ---------------------------------------------------------------- builder
class Builder:
    """Accumulates one LOD of one building."""

    def __init__(self, lod):
        self.lod = lod
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.slots = []
        self.colliders = []

    # -- helpers
    def seg(self, n):
        return max(6, n if self.lod == 0 else n // 2)

    def slot(self, mat):
        if mat not in self.slots:
            self.slots.append(mat)
        return self.slots.index(mat)

    def _finish(self, verts, mat, bevel=0.0, solid=False):
        faces = {f for v in verts for f in v.link_faces}
        index = self.slot(mat)
        for f in faces:
            f.material_index = index
            f.smooth = False
        if solid:
            co = [v.co for v in verts]
            lo = Vector((min(c.x for c in co), min(c.y for c in co), min(c.z for c in co)))
            hi = Vector((max(c.x for c in co), max(c.y for c in co), max(c.z for c in co)))
            self.colliders.append((lo, hi))
        if bevel and self.lod == 0:
            # Sorted by index: a set's order follows memory addresses, which made
            # exports differ run to run in vertex order (geometry was identical).
            self.bm.edges.index_update()
            edges = sorted({e for v in verts for e in v.link_edges}, key=lambda e: e.index)
            try:
                result = bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, offset_type="OFFSET",
                                         segments=1, profile=0.5, affect="EDGES", clamp_overlap=True)
                for f in result.get("faces", []):
                    f.material_index = index
            except Exception:
                pass
            verts = [v for v in verts if v.is_valid]
        return verts

    @staticmethod
    def _matrix(loc, rot=(0, 0, 0), scale=(1, 1, 1)):
        return (Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4()
                @ Matrix.Diagonal((*scale, 1)))

    # -- primitives (loc is the centre; z up)
    def box(self, size, loc, mat, rot=(0, 0, 0), bevel=0.03, solid=False, detail=False):
        if detail and self.lod:
            return []
        r = bmesh.ops.create_cube(self.bm, size=1.0, matrix=self._matrix(loc, rot, size), calc_uvs=True)
        return self._finish(r["verts"], mat, bevel, solid)

    def cyl(self, r1, depth, loc, mat, r2=None, n=24, rot=(0, 0, 0), bevel=0.0, solid=False, detail=False, caps=True):
        if detail and self.lod:
            return []
        r = bmesh.ops.create_cone(self.bm, cap_ends=caps, cap_tris=False, segments=self.seg(n),
                                  radius1=r1, radius2=r1 if r2 is None else r2, depth=depth,
                                  matrix=self._matrix(loc, rot), calc_uvs=True)
        return self._finish(r["verts"], mat, bevel, solid)

    def sphere(self, radius, loc, mat, n=24, scale=(1, 1, 1), rot=(0, 0, 0), solid=False, detail=False):
        if detail and self.lod:
            return []
        r = bmesh.ops.create_uvsphere(self.bm, u_segments=self.seg(n), v_segments=self.seg(n // 2),
                                      radius=radius, matrix=self._matrix(loc, rot, scale), calc_uvs=True)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.smooth = True
        verts = r["verts"]
        self._finish(verts, mat, 0, solid)
        for f in {f for v in verts for f in v.link_faces}:
            f.smooth = True
        return verts

    def dome(self, radius, loc, mat, n=28, scale=(1, 1, 1), solid=False):
        """Upper hemisphere; base sits at loc."""
        r = bmesh.ops.create_uvsphere(self.bm, u_segments=self.seg(n), v_segments=self.seg(n // 2),
                                      radius=radius, matrix=Matrix.Identity(4), calc_uvs=True)
        lower = [v for v in r["verts"] if v.co.z < -1e-4]
        bmesh.ops.delete(self.bm, geom=lower, context="VERTS")
        verts = [v for v in r["verts"] if v.is_valid]
        bmesh.ops.transform(self.bm, matrix=self._matrix(loc, (0, 0, 0), scale), verts=verts)
        self._finish(verts, mat, 0, solid)
        for f in {f for v in verts for f in v.link_faces}:
            f.smooth = True
        return verts

    def torus(self, major, minor, loc, mat, rot=(0, 0, 0), n=32, m=8, arc=math.tau, detail=False):
        if detail and self.lod:
            return []
        n, m = self.seg(n), max(4, self.seg(m))
        closed = abs(arc - math.tau) < 1e-6
        rings = n if closed else n + 1
        M = self._matrix(loc, rot)
        grid = []
        for i in range(rings):
            u = arc * i / n
            row = []
            for j in range(m):
                v = math.tau * j / m
                p = Vector(((major + minor * math.cos(v)) * math.cos(u),
                            (major + minor * math.cos(v)) * math.sin(u),
                            minor * math.sin(v)))
                row.append(self.bm.verts.new(M @ p))
            grid.append(row)
        for i in range(n):
            a, b = grid[i], grid[(i + 1) % rings]
            for j in range(m):
                k = (j + 1) % m
                f = self.bm.faces.new((a[j], b[j], b[k], a[k]))
                for loop, uv in zip(f.loops, ((i / n, j / m), ((i + 1) / n, j / m), ((i + 1) / n, (j + 1) / m), (i / n, (j + 1) / m))):
                    loop[self.uv].uv = uv
        verts = [v for row in grid for v in row]
        self._finish(verts, mat)
        for f in {f for v in verts for f in v.link_faces}:
            f.smooth = True
        return verts

    def pipe(self, a, b, radius, mat, n=10, detail=False):
        if detail and self.lod:
            return []
        a, b = Vector(a), Vector(b)
        d = b - a
        rot = d.to_track_quat("Z", "Y").to_euler()
        return self.cyl(radius, d.length, (a + b) / 2, mat, n=n, rot=rot)

    # -- architectural kit
    def foundation(self, radius, height=0.45, sides=8, mat="Foundation", trim="Frame", glow="GlowCyan"):
        # skirt continues 2.4 m into the ground so the pad never hovers on a slope
        self.cyl(radius * 0.97, SKIRT, (0, 0, -SKIRT / 2), mat, n=sides, caps=False)
        self.cyl(radius, height, (0, 0, height / 2), mat, r2=radius * 0.94, n=sides, bevel=0.05, solid=False)
        self.cyl(radius * 0.9, 0.08, (0, 0, height + 0.04), trim, n=sides)
        self.torus(radius * 0.97, 0.035, (0, 0, height * 0.72), glow, n=sides * 4, m=6, detail=False)
        # anchor feet
        for i in range(sides):
            a = (i + 0.5) / sides * math.tau
            self.box((0.32, 0.32, 0.5), (math.cos(a) * radius * 0.98, math.sin(a) * radius * 0.98, 0.18),
                     trim, rot=(0, 0, a), detail=True)
        return height + 0.08

    def door(self, x, y, z, w=1.1, h=2.1, face=-1, frame="Frame", glow="GlowCyan"):
        """Entry on a wall whose outer face is at y (face=-1 means facing -Y)."""
        d = 0.18 * face
        self.box((w + 0.3, 0.22, h + 0.25), (x, y + d * 0.2, z + (h + 0.25) / 2), frame, bevel=0.03)
        self.box((w, 0.08, h), (x, y + d * 0.75, z + h / 2), "HullDark", bevel=0.0)
        self.box((w * 0.04, 0.05, h * 0.9), (x, y + d * 1.0, z + h * 0.47), "Frame", detail=True)
        self.box((w + 0.1, 0.06, 0.07), (x, y + d * 1.05, z + h + 0.12), glow)
        self.box((w + 0.6, 0.9, 0.12), (x, y + face * 0.55, z - 0.04), "Frame", bevel=0.02, detail=True)

    def window_band(self, w, h, x, y, z, face=-1, mullions=6):
        self.box((w, 0.06, h), (x, y + face * 0.03, z), "Glass", bevel=0.0)
        for i in range(mullions + 1):
            mx = x - w / 2 + w * i / mullions
            self.box((0.06, 0.09, h + 0.04), (mx, y + face * 0.05, z), "Frame", detail=True)

    def vents(self, x, y, z, count=5, w=0.9, face=-1, axis="x"):
        for i in range(count):
            off = (i - (count - 1) / 2) * 0.12
            loc = (x + off, y + face * 0.04, z) if axis == "x" else (x, y + face * 0.04, z + off)
            size = (0.06, 0.06, w) if axis == "x" else (w, 0.06, 0.05)
            self.box(size, loc, "HullDark", detail=True, bevel=0)

    def railing(self, points, z, mat="Frame", post=1.0):
        for (ax, ay), (bx, by) in zip(points, points[1:]):
            self.pipe((ax, ay, z + 1.0), (bx, by, z + 1.0), 0.035, mat, detail=True)
            length = math.dist((ax, ay), (bx, by))
            for k in range(int(length / post) + 1):
                t = k / max(1, int(length / post))
                px, py = ax + (bx - ax) * t, ay + (by - ay) * t
                self.cyl(0.03, 1.0, (px, py, z + 0.5), mat, n=6, detail=True)

    def antenna(self, x, y, z, h=2.2, glow="GlowRed"):
        self.cyl(0.05, h, (x, y, z + h / 2), "Frame", n=8)
        self.sphere(0.09, (x, y, z + h), glow, n=8)

    def dish(self, radius, loc, tilt=0.6, yaw=0.0, mat="HullWhite"):
        rot = (tilt, 0, yaw)
        M = self._matrix(loc, rot)
        r = bmesh.ops.create_uvsphere(self.bm, u_segments=self.seg(24), v_segments=self.seg(12), radius=1, matrix=Matrix.Identity(4), calc_uvs=True)
        upper = [v for v in r["verts"] if v.co.z > -0.35]
        bmesh.ops.delete(self.bm, geom=upper, context="VERTS")
        verts = [v for v in r["verts"] if v.is_valid]
        bmesh.ops.transform(self.bm, matrix=M @ Matrix.Diagonal((radius, radius, radius * 0.45, 1)) @ Matrix.Translation((0, 0, 1)), verts=verts)
        self._finish(verts, mat)
        self.cyl(0.04, radius * 0.9, M @ Vector((0, 0, radius * 0.45)), "Frame", n=6, rot=rot, detail=True)
        self.sphere(0.08, M @ Vector((0, 0, radius * 0.9)), "GlowCyan", n=8, detail=True)

    def solar_array(self, cx, cy, z, w=2.2, d=1.3, tilt=0.42, yaw=0.0):
        rot = (tilt, 0, yaw)
        self.box((w, d, 0.06), (cx, cy, z), "Solar", rot=rot, bevel=0.0)
        self.box((w + 0.08, d + 0.08, 0.04), (cx, cy, z - 0.04), "Frame", rot=rot, bevel=0.0)
        for i in (-1, 1):
            self.cyl(0.05, z, (cx + i * w * 0.35, cy, z / 2), "Frame", n=8)
        # cell grid lines
        for k in range(1, 4):
            off = Euler(rot).to_matrix() @ Vector((-w / 2 + w * k / 4, 0, 0.035))
            self.box((0.02, d, 0.01), (cx + off.x, cy + off.y, z + off.z), "Frame", rot=rot, detail=True, bevel=0)

    def column(self, x, y, z, h, r=0.18, mat="HullWhite"):
        self.cyl(r * 1.35, 0.18, (x, y, z + 0.09), "Frame", n=12)
        self.cyl(r, h - 0.36, (x, y, z + h / 2), mat, n=14, bevel=0)
        self.cyl(r * 1.35, 0.18, (x, y, z + h - 0.09), "Frame", n=12)
        self.box((0.04, 0.04, h - 0.6), (x, y - r, z + h / 2), "GlowCyan", detail=True, bevel=0)

    def lattice_tower(self, base, top, h, z0=0.0, mat="Frame", bays=5):
        corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        for cx, cy in corners:
            self.pipe((cx * base, cy * base, z0), (cx * top, cy * top, z0 + h), 0.07, mat)
        for k in range(bays):
            t0, t1 = k / bays, (k + 1) / bays
            s0, s1 = base + (top - base) * t0, base + (top - base) * t1
            za, zb = z0 + h * t0, z0 + h * t1
            for i in range(4):
                (ax, ay), (bx, by) = corners[i], corners[(i + 1) % 4]
                self.pipe((ax * s1, ay * s1, zb), (bx * s1, by * s1, zb), 0.04, mat, detail=False)
                self.pipe((ax * s0, ay * s0, za), (bx * s1, by * s1, zb), 0.03, mat, detail=True)

    # -- output
    def to_object(self, name, collection):
        mesh = bpy.data.meshes.new(name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for mat in self.slots:
            mesh.materials.append(material(mat))
        obj = bpy.data.objects.new(name, mesh)
        collection.objects.link(obj)
        return obj


# ---------------------------------------------------------------- assembly
def collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(col)
    return col


def remove_building(btype):
    root = bpy.data.objects.get("ZK_" + btype)
    if root:
        for child in list(root.children_recursive) + [root]:
            data = child.data
            bpy.data.objects.remove(child, do_unlink=True)
            if data is not None and getattr(data, "users", 1) == 0:
                bpy.data.meshes.remove(data)


def assemble(btype, design, upgrade=None, offset=(0, 0, 0)):
    """design(builder) writes geometry. Returns the root object."""
    remove_building(btype)
    col = collection("ZK_Buildings")
    root = bpy.data.objects.new("ZK_" + btype, None)
    col.objects.link(root)
    lods = []
    colliders = []
    for lod in (0, 1):
        b = Builder(lod)
        design(b)
        if lod == 0:
            colliders = b.colliders
        obj = b.to_object(f"{btype}_LOD{lod}", col)
        obj.parent = root
        lods.append(obj)
    if upgrade:
        b = Builder(0)
        upgrade(b)
        obj = b.to_object(f"{btype}_UPGRADE", col)
        obj.name = f"{btype}_UPGRADE"
        obj.parent = root
    for i, (lo, hi) in enumerate(colliders):
        mesh = bpy.data.meshes.new(f"{btype}_COL_{i}")
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((lo + hi) / 2) @ Matrix.Diagonal((*(hi - lo), 1)))
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"{btype}_COL_{i}", mesh)
        obj.display_type = "WIRE"
        col.objects.link(obj)
        obj.parent = root
    co = [v.co for v in lods[0].data.vertices]
    radius = max(math.hypot(c.x, c.y) for c in co)
    height = max(c.z for c in co)
    root["zk_type"] = btype
    root["zk_kit"] = KIT_VERSION
    root["zk_radius"] = round(radius, 3)
    root["zk_height"] = round(height, 3)
    root["zk_tris"] = sum(len(p.vertices) - 2 for p in lods[0].data.polygons)
    root.location = offset
    return root


def export(btype, path):
    root = bpy.data.objects["ZK_" + btype]
    saved = root.location.copy()
    root.location = (0, 0, 0)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in [root] + list(root.children_recursive):
        obj.hide_set(False)
        obj.select_set(True)
    bpy.context.view_layer.objects.active = root
    # Keep tool state (e.g. the Blender MCP addon's scene properties) out of shipped assets.
    scene = bpy.context.scene
    stashed = {key: scene[key] for key in list(scene.keys()) if not key.startswith('_')}
    for key in stashed:
        del scene[key]
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True,
                              export_extras=True, export_yup=True, export_animations=False,
                              export_texcoords=True, export_normals=True, export_materials="EXPORT",
                              export_cameras=False, export_lights=False)
    for key, value in stashed.items():
        scene[key] = value
    root.location = saved
    return {"type": btype, "radius": root["zk_radius"], "height": root["zk_height"], "tris": root["zk_tris"]}
