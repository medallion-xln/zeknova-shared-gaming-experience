"""ZGE-27 building designs. One function per construction type.

Footprints stay inside the radius the game reserves for each building (see
docs/engine/ZGE_27_SCC_BUILDING_MANIFEST.json); bridge and skiff keep the native
deck and hull dimensions because traversal depends on them.
"""
import math

TAU = math.tau
cos, sin, pi = math.cos, math.sin, math.pi


def ring(n, r, phase=0.0):
    return [(cos(phase + i / n * TAU) * r, sin(phase + i / n * TAU) * r, phase + i / n * TAU) for i in range(n)]


# =============================================================== ENSIGN COLONY
def power(b):
    """Solar Grid: inverter core with a fusion stack and four tracking arrays."""
    top = b.foundation(2.8)
    b.box((1.9, 1.5, 1.4), (0, 0.35, top + 0.7), "HullLight", solid=True, bevel=0.07)
    b.box((1.95, 1.55, 0.12), (0, 0.35, top + 1.46), "Frame", bevel=0.03)
    b.door(0, 0.35 - 0.76, top, w=0.85, h=1.15, glow="GlowAmber")
    b.vents(0.98, 0.35, top + 0.75, count=6, w=0.7, face=1, axis="z")
    # fusion stack
    b.cyl(0.42, 1.5, (0, 0.55, top + 2.2), "HullDark", r2=0.34, n=16, bevel=0.0, solid=True)
    for k in range(3):
        b.torus(0.45 - k * 0.03, 0.06, (0, 0.55, top + 1.7 + k * 0.45), "GlowAmber", n=24, m=6)
    b.sphere(0.28, (0, 0.55, top + 3.1), "GlowAmber", n=16)
    b.antenna(0.6, 0.9, top + 1.52, h=1.4)
    for x, y, a in ring(4, 1.95, pi / 4):
        b.solar_array(x, y, top + 1.25, w=1.9, d=1.15, tilt=0.45, yaw=a + pi / 2)
        b.pipe((x * 0.55, y * 0.55, top + 0.15), (x * 0.28, y * 0.28 + 0.3, top + 0.15), 0.06, "Copper", detail=True)


def water(b):
    """Water Works: twin purification towers, pump house, filter dome."""
    top = b.foundation(2.8)
    for side in (-1, 1):
        x = side * 1.15
        b.cyl(0.78, 3.2, (x, 0.55, top + 1.6), "HullLight", n=24, solid=True)
        b.dome(0.78, (x, 0.55, top + 3.2), "HullLight", n=24, scale=(1, 1, 0.45))
        for k in range(4):
            b.torus(0.8, 0.045, (x, 0.55, top + 0.4 + k * 0.85), "Frame", n=28, m=6)
        b.box((0.08, 0.04, 2.4), (x, 0.55 - 0.79, top + 1.6), "GlowCyan", bevel=0)
        b.railing([(x - 0.6, 0.55 - 0.6), (x + 0.6, 0.55 - 0.6)], top + 3.15)
    b.box((1.5, 1.1, 1.3), (0, -0.85, top + 0.65), "HullDark", solid=True, bevel=0.06)
    b.door(0, -1.4, top, w=0.8, h=1.1)
    b.dome(0.62, (0, 0.55, top + 0.9), "Glass", n=20)
    b.cyl(0.66, 0.9, (0, 0.55, top + 0.45), "Frame", n=20)
    b.pipe((-0.4, 0.55, top + 2.6), (0.4, 0.55, top + 2.6), 0.12, "Copper")
    b.pipe((-1.15, -0.2, top + 0.5), (-0.6, -0.85, top + 0.5), 0.1, "Copper", detail=True)
    b.pipe((1.15, -0.2, top + 0.5), (0.6, -0.85, top + 0.5), 0.1, "Copper", detail=True)
    for x, y, a in ring(6, 2.25, pi / 6):
        b.cyl(0.12, 0.4, (x, y, top + 0.2), "GlowCyan", n=8, detail=True)


def communications(b):
    """Quantum Communications Hub: lattice mast, uplink dish, entanglement ring."""
    top = b.foundation(2.6)
    b.box((1.6, 1.2, 1.25), (0, -0.9, top + 0.62), "HullLight", solid=True, bevel=0.06)
    b.door(0, -1.5, top, w=0.8, h=1.1)
    b.box((1.62, 1.22, 0.1), (0, -0.9, top + 1.3), "Frame")
    b.lattice_tower(0.75, 0.25, 6.6, z0=top, bays=6)
    b.box((0.6, 0.6, 6.0), (0, 0, top + 3.0), "HullDark", bevel=0.0, solid=True, detail=True)
    b.torus(0.85, 0.08, (0, 0, top + 6.2), "GlowCyan", n=36, m=8)
    b.torus(0.62, 0.05, (0, 0, top + 6.2), "GlowCyan", rot=(pi / 2, 0, 0), n=32, m=6)
    b.sphere(0.24, (0, 0, top + 6.2), "GlowWhite", n=14)
    b.antenna(0, 0, top + 6.6, h=1.6)
    b.dish(1.0, (0.85, 0.65, top + 3.9), tilt=0.7, yaw=-0.6)
    b.dish(0.55, (-0.7, 0.55, top + 2.4), tilt=0.9, yaw=2.4)
    b.pipe((0, -0.4, top + 1.25), (0, -0.05, top + 2.2), 0.07, "Copper", detail=True)


def habitat(b):
    """Habitat: two stacked residence modules with balcony, airlock and roof plant."""
    top = b.foundation(2.8)
    b.box((3.6, 2.6, 1.55), (0, 0.2, top + 0.78), "HullWhite", solid=True, bevel=0.22)
    b.box((2.8, 2.2, 1.35), (0.25, 0.4, top + 2.25), "HullWhite", solid=True, bevel=0.2)
    b.window_band(3.0, 0.45, 0, 0.2 - 1.3, top + 0.95, mullions=6)
    b.window_band(2.2, 0.45, 0.25, 0.4 - 1.1, top + 2.35, mullions=4)
    b.box((3.62, 2.62, 0.12), (0, 0.2, top + 1.6), "Frame")
    b.door(-1.1, 0.2 - 1.3, top, w=0.85, h=1.25)
    # balcony on upper module
    b.box((1.2, 0.7, 0.08), (-0.75, 0.4 - 1.35, top + 1.62), "Frame", bevel=0.02)
    b.railing([(-1.35, -1.3), (-0.15, -1.3)], top + 1.62)
    # roof plant
    b.box((0.9, 0.7, 0.45), (0.8, 0.8, top + 3.15), "HullDark", bevel=0.04)
    b.vents(0.8, 0.8 - 0.36, top + 3.15, count=5, w=0.35)
    b.solar_array(-0.55, 0.55, top + 3.05, w=1.2, d=0.8, tilt=0.35, yaw=0)
    b.box((0.12, 2.6, 0.08), (1.83, 0.2, top + 0.9), "GlowCyan", bevel=0, detail=True)
    b.box((3.0, 0.06, 0.06), (0.25, 0.4 - 1.12, top + 2.95), "GlowCyan", bevel=0)


def habitat_upgrade(b):
    b.box((1.4, 1.2, 1.0), (-0.6, 0.6, 3.85 + 0.53), "HullWhite", bevel=0.15)
    b.window_band(1.0, 0.35, -0.6, 0.0, 4.45, mullions=3)


def defense(b):
    """Defense Tower: hex bunker, armoured tower, twin-barrel turret, sensor dome."""
    top = b.foundation(2.6, sides=6, glow="GlowRed")
    b.cyl(1.7, 1.2, (0, 0, top + 0.6), "HullDark", r2=1.45, n=6, bevel=0.08, solid=True)
    b.door(0, -1.42, top, w=0.8, h=1.0, glow="GlowRed")
    for x, y, a in ring(6, 1.62, pi / 6):
        b.box((0.5, 0.08, 0.14), (x, y, top + 0.9), "GlowRed", rot=(0, 0, a + pi / 2), bevel=0, detail=True)
    b.cyl(0.85, 3.6, (0, 0, top + 3.0), "HullLight", r2=0.6, n=8, bevel=0.05, solid=True)
    for k in range(3):
        b.cyl(0.92 - k * 0.08, 0.14, (0, 0, top + 1.6 + k * 1.1), "Frame", r2=0.9 - k * 0.08, n=8)
    # turret
    b.box((1.5, 1.3, 0.75), (0, 0, top + 5.2), "HullDark", bevel=0.12, solid=True)
    for side in (-0.28, 0.28):
        b.cyl(0.09, 1.6, (side, -1.35, top + 5.2), "Frame", n=10, rot=(pi / 2, 0, 0))
        b.cyl(0.13, 0.25, (side, -2.1, top + 5.2), "HullDark", n=10, rot=(pi / 2, 0, 0))
    b.box((0.9, 0.06, 0.12), (0, -0.66, top + 5.45), "GlowRed", bevel=0)
    b.dome(0.38, (0, 0.2, top + 5.58), "Glass", n=16)
    b.antenna(0.55, 0.45, top + 5.58, h=1.2)


def bridge(b):
    """Canopy Bridge: arched deck, truss railings and lit guide posts (14 m span)."""
    for k in range(-6, 7):
        y = k * 1.08
        z = 0.5 + cos(k * 0.2) * 0.28
        b.box((4.1, 1.0, 0.18), (0, y, z), "Frame" if k % 2 else "HullLight", rot=(sin(k * 0.2) * 0.05, 0, 0), bevel=0.02)
    for side in (-1.95, 1.95):
        pts = [(side, k * 1.08, 0.5 + cos(k * 0.2) * 0.28) for k in range(-6, 7)]
        for (ax, ay, az), (bx, by, bz) in zip(pts, pts[1:]):
            b.pipe((ax, ay, az + 1.0), (bx, by, bz + 1.0), 0.06, "Frame")
            b.pipe((ax, ay, az + 0.2), (bx, by, bz + 0.2), 0.08, "HullDark")
            b.pipe((ax, ay, az + 0.2), (bx, by, bz + 1.0), 0.03, "Frame", detail=True)
        for x, y, z in pts[::2]:
            b.cyl(0.07, 1.05, (x, y, z + 0.6), "Frame", n=8)
            b.sphere(0.09, (x, y, z + 1.15), "GlowCyan", n=8)
    for y in (-6.6, 6.6):
        for x in (-1.6, 1.6):
            b.cyl(0.26, 2.4, (x, y, -0.65), "Foundation", r2=0.2, n=10)
        b.box((4.3, 0.5, 0.3), (0, y, 0.25), "Foundation", bevel=0.03)
    # canopy arches
    for y in (-3.3, 0.0, 3.3):
        b.torus(2.0, 0.07, (0, y, 1.1), "HullLight", rot=(pi / 2, 0, 0), arc=pi, n=24, m=6)
        b.torus(1.92, 0.03, (0, y, 1.1), "GlowCyan", rot=(pi / 2, 0, 0), arc=pi, n=24, m=4, detail=True)


def boat(b):
    """Survey Skiff: catamaran hull, pilot cabin, sensor mast, twin thrusters (bow at -Y)."""
    for side in (-0.85, 0.85):
        b.cyl(0.42, 5.2, (side, 0.2, 0.18), "HullLight", r2=0.3, n=12, rot=(pi / 2, 0, 0), bevel=0)
        b.sphere(0.42, (side, -2.4, 0.18), "HullLight", n=12, scale=(1, 2.0, 1))
        b.box((0.06, 4.6, 0.08), (side * 1.47, 0.2, 0.32), "GlowCyan", bevel=0)
        b.cyl(0.24, 0.5, (side, 2.95, 0.3), "HullDark", n=12, rot=(pi / 2, 0, 0))
        b.cyl(0.18, 0.06, (side, 3.22, 0.3), "GlowCyan", n=12, rot=(pi / 2, 0, 0))
    b.box((2.3, 4.2, 0.22), (0, 0.4, 0.62), "Frame", bevel=0.05, solid=True)
    b.box((1.5, 1.6, 0.85), (0, 0.6, 1.15), "HullWhite", bevel=0.14, solid=True)
    b.box((1.38, 0.08, 0.38), (0, -0.22, 1.32), "Glass", rot=(-0.35, 0, 0), bevel=0)
    b.box((0.08, 1.2, 0.3), (0.76, 0.6, 1.3), "Glass", bevel=0)
    b.box((0.08, 1.2, 0.3), (-0.76, 0.6, 1.3), "Glass", bevel=0)
    b.cyl(0.06, 1.6, (0, 1.1, 2.3), "Frame", n=8)
    b.dish(0.35, (0, 1.1, 2.9), tilt=0.5, yaw=pi)
    b.sphere(0.1, (0, 1.1, 3.15), "GlowRed", n=8)
    b.railing([(-1.1, -1.6), (1.1, -1.6)], 0.72)


# =============================================================== LIEUTENANT
def capitol(b):
    """Regional Capitol: stepped podium, colonnade and glazed rotunda."""
    top = b.foundation(3.4, sides=12)
    for k, (w, d) in enumerate(((5.2, 4.6), (4.6, 4.0), (4.0, 3.4))):
        b.box((w, d, 0.28), (0, 0.2, top + 0.14 + k * 0.28), "HullWhite", bevel=0.04, solid=k == 0)
    deck = top + 0.84
    b.box((3.6, 2.6, 2.0), (0, 0.5, deck + 1.0), "HullLight", solid=True, bevel=0.06)
    for i in range(6):
        b.column(-1.5 + i * 0.6, -1.15, deck, 2.3, r=0.14)
    b.box((3.9, 0.9, 0.22), (0, -1.0, deck + 2.42), "HullWhite", bevel=0.05)
    b.door(0, 0.5 - 1.3, deck, w=1.0, h=1.6)
    b.cyl(1.25, 0.9, (0, 0.5, deck + 2.45), "Frame", n=24, solid=True)
    b.cyl(1.18, 0.6, (0, 0.5, deck + 3.2), "Glass", n=24)
    b.dome(1.25, (0, 0.5, deck + 3.5), "HullLight", n=28, scale=(1, 1, 0.75))
    b.torus(1.28, 0.05, (0, 0.5, deck + 3.5), "GlowCyan", n=36, m=6)
    b.cyl(0.05, 1.3, (0, 0.5, deck + 4.9), "Frame", n=8)
    b.box((0.6, 0.02, 0.35), (0.3, 0.5, deck + 5.35), "GlowCyan", bevel=0)
    for x in (-2.3, 2.3):
        b.cyl(0.18, 1.3, (x, -2.0, top + 0.65), "Frame", n=10, detail=True)
        b.sphere(0.2, (x, -2.0, top + 1.4), "GlowWhite", n=10, detail=True)


def hospital(b):
    """Planetary Hospital: T-plan wards, glazed atrium, ambulance bay, roof helipad."""
    top = b.foundation(3.4, sides=10, glow="GlowGreen")
    b.box((5.0, 2.0, 2.6), (0, 0.9, top + 1.3), "HullWhite", solid=True, bevel=0.12)
    b.box((2.2, 2.4, 2.0), (0, -0.9, top + 1.0), "HullWhite", solid=True, bevel=0.12)
    b.window_band(4.6, 0.5, 0, 0.9 - 1.0, top + 1.95, mullions=10)
    b.window_band(1.8, 1.2, 0, -0.9 - 1.2, top + 1.0, mullions=4)
    b.door(0, -2.1, top, w=1.3, h=1.2, glow="GlowGreen")
    b.box((1.6, 0.9, 0.12), (0, -2.55, top + 1.55), "Frame", bevel=0.02)
    # emblem
    b.box((0.7, 0.06, 0.22), (1.6, 0.9 - 1.04, top + 2.35), "GlowGreen", bevel=0)
    b.box((0.22, 0.06, 0.7), (1.6, 0.9 - 1.04, top + 2.35), "GlowGreen", bevel=0)
    # helipad
    b.cyl(1.0, 0.12, (-1.1, 0.9, top + 2.68), "HullDark", n=24)
    b.torus(0.9, 0.04, (-1.1, 0.9, top + 2.76), "GlowWhite", n=32, m=4)
    for dx in (-0.25, 0.25):
        b.box((0.08, 0.06, 0.7), (-1.1 + dx, 0.9, top + 2.76), "Hazard", rot=(pi / 2, 0, 0), bevel=0)
    b.box((0.5, 0.06, 0.08), (-1.1, 0.9, top + 2.77), "Hazard", bevel=0)
    b.box((1.0, 0.8, 0.5), (1.5, 1.2, top + 2.85), "HullDark", bevel=0.04)
    b.vents(1.5, 1.2 - 0.41, top + 2.85, count=6, w=0.35)
    b.antenna(2.1, 1.6, top + 2.6, h=1.0)


def university(b):
    """University Campus: two lecture wings, glass atrium and observatory dome."""
    top = b.foundation(3.4, sides=10)
    for side in (-1, 1):
        b.box((1.7, 3.2, 1.9), (side * 1.75, 0.3, top + 0.95), "HullLight", solid=True, bevel=0.08)
        b.box((0.06, 2.8, 0.5), (side * 2.61, 0.3, top + 1.2), "Glass", bevel=0)
        b.box((1.5, 0.06, 0.5), (side * 1.75, 0.3 - 1.61, top + 1.2), "Glass", bevel=0)
        b.box((1.72, 3.22, 0.1), (side * 1.75, 0.3, top + 1.95), "Frame")
        b.solar_array(side * 1.75, 0.6, top + 2.2, w=1.3, d=1.0, tilt=0.3, yaw=0)
    b.box((1.8, 2.0, 2.4), (0, 0.4, top + 1.2), "Glass", bevel=0.02, solid=True)
    for i in range(5):
        b.box((0.06, 2.02, 2.42), (-0.9 + i * 0.45, 0.4, top + 1.2), "Frame", bevel=0, detail=True)
    b.door(0, 0.4 - 1.0, top, w=0.9, h=1.4)
    b.cyl(0.85, 1.4, (0, 0.6, top + 3.1), "HullWhite", n=24, solid=True)
    b.dome(0.88, (0, 0.6, top + 3.8), "HullWhite", n=28)
    b.box((0.25, 1.2, 0.08), (0, 0.6 - 0.1, top + 4.3), "HullDark", rot=(-0.9, 0, 0), bevel=0)
    b.cyl(0.08, 0.9, (0, 0.2, top + 4.2), "Copper", n=10, rot=(-0.9, 0, 0))
    b.torus(0.9, 0.04, (0, 0.6, top + 3.8), "GlowCyan", n=32, m=4)


def transit(b):
    """Planetary Transit Hub: maglev platform, arched canopy and docked pod."""
    top = b.foundation(3.4, sides=12)
    b.box((5.6, 1.6, 0.45), (0, 0.9, top + 0.22), "HullDark", bevel=0.05, solid=True)
    b.box((5.8, 0.25, 0.25), (0, 0.9, top + 0.55), "Frame", bevel=0.02)
    b.box((5.8, 0.05, 0.05), (0, 0.9, top + 0.7), "GlowCyan", bevel=0)
    # pod
    b.cyl(0.55, 3.0, (0, 0.9, top + 1.2), "HullWhite", n=20, rot=(0, pi / 2, 0), solid=True)
    for side in (-1, 1):
        b.sphere(0.55, (side * 1.5, 0.9, top + 1.2), "HullWhite", n=20, scale=(1.4, 1, 1))
    b.box((2.4, 0.04, 0.3), (0, 0.9 - 0.56, top + 1.35), "Glass", bevel=0)
    b.box((2.6, 0.03, 0.05), (0, 0.9 - 0.56, top + 1.05), "GlowCyan", bevel=0)
    # platform and canopy
    b.box((5.0, 1.8, 0.3), (0, -0.9, top + 0.15), "HullLight", bevel=0.04, solid=True)
    for x in (-2.2, -0.75, 0.75, 2.2):
        b.cyl(0.09, 2.6, (x, -1.6, top + 1.45), "Frame", n=10)
    for x in (-2.0, 0.0, 2.0):
        b.torus(1.7, 0.08, (x, 0.0, top + 0.9), "HullLight", rot=(0, pi / 2, 0), arc=pi, n=24, m=6)
    b.box((5.2, 3.6, 0.06), (0, 0.0, top + 2.65), "Glass", bevel=0)
    b.box((5.3, 0.12, 0.12), (0, -1.75, top + 2.62), "Frame", bevel=0)
    b.box((0.7, 0.5, 1.1), (-1.9, -1.25, top + 0.85), "HullDark", bevel=0.04)
    b.box((0.5, 0.04, 0.5), (-1.9, -1.51, top + 1.0), "GlowCyan", bevel=0)
    b.railing([(-2.4, -1.75), (2.4, -1.75)], top + 0.3)


def commerce(b):
    """Trade and Civic Center: cantilevered blocks, storefronts, holo sign, plaza canopy."""
    top = b.foundation(3.3, sides=8, glow="GlowAmber")
    b.box((3.8, 2.6, 1.6), (0, 0.5, top + 0.8), "HullLight", solid=True, bevel=0.06)
    b.window_band(3.4, 1.0, 0, 0.5 - 1.3, top + 0.75, mullions=7)
    b.box((3.0, 2.2, 1.4), (0.5, 0.2, top + 2.3), "HullDark", solid=True, bevel=0.06)
    b.window_band(2.6, 0.4, 0.5, 0.2 - 1.1, top + 2.4, mullions=5)
    b.box((2.0, 1.6, 1.0), (-0.6, 0.8, top + 3.5), "HullLight", solid=True, bevel=0.06)
    b.door(-1.2, 0.5 - 1.3, top, w=0.9, h=1.2, glow="GlowAmber")
    b.box((4.2, 1.4, 0.08), (0, -1.45, top + 1.65), "Frame", bevel=0.02)
    for x in (-1.9, 1.9):
        b.cyl(0.06, 1.6, (x, -2.1, top + 0.82), "Frame", n=8)
    # holo sign
    b.box((0.08, 1.6, 1.2), (2.12, 0.2, top + 3.0), "Frame", bevel=0.02)
    b.box((0.04, 1.4, 1.0), (2.18, 0.2, top + 3.0), "GlowAmber", bevel=0)
    b.box((2.4, 0.05, 0.08), (0.5, 0.2 - 1.12, top + 3.05), "GlowAmber", bevel=0)
    b.antenna(-0.9, 1.2, top + 4.0, h=1.0)


def planetary_capitol(b):
    """Planetary Capitol: grand stair, four corner towers, central spire with halo."""
    top = b.foundation(3.6, sides=12)
    b.box((5.4, 5.0, 0.6), (0, 0.3, top + 0.3), "HullWhite", bevel=0.08, solid=True)
    for k in range(4):
        b.box((2.0, 0.35, 0.15), (0, -2.35 - k * 0.0 + k * 0.35 - 0.7, top + 0.07 + k * 0.15), "HullWhite", bevel=0.02)
    deck = top + 0.6
    b.box((3.4, 3.0, 2.4), (0, 0.5, deck + 1.2), "HullLight", solid=True, bevel=0.08)
    b.window_band(2.8, 1.4, 0, 0.5 - 1.5, deck + 1.4, mullions=7)
    b.door(0, 0.5 - 1.5, deck, w=1.1, h=1.5)
    for x, y in ((-2.2, -1.6), (2.2, -1.6), (-2.2, 2.2), (2.2, 2.2)):
        b.cyl(0.42, 3.4, (x, y, deck + 1.7), "HullWhite", r2=0.3, n=8, solid=True)
        b.cyl(0.48, 0.12, (x, y, deck + 3.4), "Frame", n=8)
        b.sphere(0.18, (x, y, deck + 3.6), "GlowCyan", n=10)
    b.cyl(0.9, 1.6, (0, 0.5, deck + 3.2), "Frame", r2=0.6, n=12, solid=True)
    b.cyl(0.45, 3.4, (0, 0.5, deck + 5.7), "HullWhite", r2=0.12, n=12)
    b.torus(1.2, 0.07, (0, 0.5, deck + 5.0), "GlowCyan", n=40, m=8)
    b.torus(0.9, 0.04, (0, 0.5, deck + 5.9), "GlowCyan", rot=(0.4, 0, 0), n=32, m=6)
    b.sphere(0.16, (0, 0.5, deck + 7.45), "GlowWhite", n=10)


# =============================================================== CAPTAIN
def war_economy(b):
    """War Economy Complex: sawtooth factory hall, twin stacks, silos, conveyor."""
    top = b.foundation(3.6, sides=8, glow="GlowRed")
    b.box((4.4, 2.6, 1.8), (0, 0.6, top + 0.9), "HullDark", solid=True, bevel=0.06)
    for i in range(4):
        x = -1.65 + i * 1.1
        b.box((1.1, 2.6, 0.08), (x, 0.6, top + 2.15), "Frame", rot=(0, 0.55, 0), bevel=0)
        b.box((0.05, 2.5, 0.5), (x + 0.48, 0.6, top + 2.05), "GlowAmber", bevel=0, detail=True)
    b.box((1.8, 0.08, 1.4), (0.8, 0.6 - 1.32, top + 0.7), "Hazard", bevel=0)
    b.box((1.6, 0.06, 1.2), (0.8, 0.6 - 1.37, top + 0.65), "HullDark", bevel=0)
    b.door(-1.3, 0.6 - 1.3, top, w=0.8, h=1.1, glow="GlowRed")
    for x in (-1.5, -0.7):
        b.cyl(0.32, 4.6, (x, 1.4, top + 2.3), "Frame", r2=0.26, n=14, solid=True)
        b.torus(0.3, 0.05, (x, 1.4, top + 4.2), "GlowRed", n=20, m=6)
        b.cyl(0.36, 0.25, (x, 1.4, top + 4.65), "HullDark", n=14)
    for x in (1.4, 2.3):
        b.cyl(0.42, 2.6, (x, -1.6, top + 1.3), "HullLight", n=16, solid=True)
        b.dome(0.42, (x, -1.6, top + 2.6), "HullLight", n=16, scale=(1, 1, 0.5))
        b.box((0.06, 0.04, 2.0), (x, -2.03, top + 1.3), "GlowRed", bevel=0)
    b.box((0.5, 3.0, 0.18), (1.85, 0.1, top + 2.2), "Frame", rot=(0.35, 0, 0), bevel=0.02)


def defense_contractor(b):
    """Defense Contractor Campus: arched hangar, radar, angular office, missile rack."""
    top = b.foundation(3.6, sides=8, glow="GlowRed")
    b.box((3.4, 3.6, 0.3), (-0.6, 0.4, top + 0.15), "HullDark", bevel=0.03, solid=True)
    for y in (-1.2, -0.4, 0.4, 1.2, 2.0):
        b.torus(1.6, 0.12, (-0.6, y, top + 0.3), "HullLight", rot=(pi / 2, 0, 0), arc=pi, n=24, m=6)
    b.box((3.2, 3.4, 0.1), (-0.6, 0.4, top + 1.95), "Frame", bevel=0, detail=True)
    b.box((2.6, 0.12, 1.5), (-0.6, -1.3, top + 1.05), "Hazard", bevel=0)
    b.box((2.3, 0.1, 1.3), (-0.6, -1.36, top + 0.95), "HullDark", bevel=0)
    b.box((2.6, 0.06, 0.06), (-0.6, -1.4, top + 1.85), "GlowRed", bevel=0)
    b.box((1.6, 1.8, 2.8), (2.0, 0.8, top + 1.4), "HullLight", rot=(0, 0, 0.2), solid=True, bevel=0.06)
    b.box((1.5, 0.06, 0.5), (1.85, 0.8 - 0.92, top + 2.0), "Glass", rot=(0, 0, 0.2), bevel=0)
    b.box((1.5, 0.06, 0.5), (1.85, 0.8 - 0.92, top + 1.2), "Glass", rot=(0, 0, 0.2), bevel=0)
    b.door(1.9, 0.8 - 0.95, top, w=0.7, h=1.0, glow="GlowRed")
    b.cyl(0.12, 1.6, (2.1, 1.2, top + 3.6), "Frame", n=10)
    b.dish(0.8, (2.1, 1.2, top + 4.3), tilt=1.0, yaw=0.8)
    for i in range(3):
        b.cyl(0.12, 1.4, (2.6, -1.6 + i * 0.35, top + 0.9), "HullWhite", n=10, rot=(0.6, 0, 0))
        b.cyl(0.12, 0.3, (2.6, -2.0 + i * 0.35, top + 1.55), "GlowRed", r2=0.0, n=10, rot=(0.6, 0, 0))
    b.box((0.6, 1.4, 0.3), (2.6, -1.3, top + 0.4), "Frame", bevel=0.03)


def corporate_hq(b):
    """Fortune 500 Headquarters: tapering glass tower, crown ring and lobby canopy."""
    top = b.foundation(3.4, sides=8)
    b.box((3.6, 3.2, 1.0), (0, 0.4, top + 0.5), "HullLight", solid=True, bevel=0.06)
    b.box((3.0, 1.0, 0.1), (0, -1.6, top + 1.15), "Frame", bevel=0.02)
    b.door(0, 0.4 - 1.6, top, w=1.2, h=0.95)
    z = top + 1.0
    for k, (w, h) in enumerate(((2.6, 2.6), (2.3, 2.4), (2.0, 2.2), (1.6, 1.6))):
        b.box((w, w * 0.9, h), (0, 0.4, z + h / 2), "Glass", solid=True, bevel=0.0)
        for i in range(5):
            off = -w / 2 + w * i / 4
            b.box((0.05, w * 0.9 + 0.04, h), (off, 0.4, z + h / 2), "Frame", bevel=0, detail=True)
            b.box((w + 0.04, 0.05, h), (0, 0.4 + (-w * 0.45 + w * 0.9 * i / 4), z + h / 2), "Frame", bevel=0, detail=True)
        b.box((w + 0.12, w * 0.9 + 0.12, 0.14), (0, 0.4, z + h), "HullLight", bevel=0.03)
        z += h
    b.torus(1.0, 0.09, (0, 0.4, z + 0.5), "GlowCyan", n=40, m=8)
    b.cyl(0.5, 0.9, (0, 0.4, z + 0.45), "Frame", r2=0.3, n=12)
    b.antenna(0, 0.4, z + 0.9, h=1.4)


def stock_exchange(b):
    """ZekNova Stock Exchange: colonnaded facade, pediment, ticker ring, glass trading cube."""
    top = b.foundation(3.6, sides=12, glow="GlowAmber")
    for k in range(3):
        b.box((5.2 - k * 0.3, 1.0, 0.18), (0, -2.0 + k * 0.3, top + 0.09 + k * 0.18), "HullWhite", bevel=0.02)
    deck = top + 0.54
    b.box((4.6, 3.2, 2.6), (0, 0.6, deck + 1.3), "HullWhite", solid=True, bevel=0.06)
    for i in range(6):
        b.column(-2.0 + i * 0.8, -1.45, deck, 2.6, r=0.17)
    b.box((4.9, 0.9, 0.3), (0, -1.3, deck + 2.75), "HullWhite", bevel=0.04)
    # pediment
    b.cyl(2.5, 0.8, (0, -1.3, deck + 3.1), "HullWhite", r2=0.0, n=3, rot=(pi / 2, 0, 0))
    b.box((1.6, 0.05, 0.22), (0, -1.72, deck + 3.1), "GlowAmber", bevel=0)
    b.door(0, 0.6 - 1.6, deck, w=1.2, h=1.8, glow="GlowAmber")
    b.box((1.8, 1.8, 1.4), (0, 1.0, deck + 3.3), "Glass", solid=True, bevel=0.0)
    for i in range(4):
        b.box((1.82, 0.05, 1.42), (0, 0.1 + i * 0.6, deck + 3.3), "Frame", bevel=0, detail=True)
    b.torus(1.45, 0.16, (0, 1.0, deck + 4.25), "GlowAmber", n=40, m=8)
    b.torus(1.45, 0.05, (0, 1.0, deck + 4.47), "Frame", n=40, m=6)
    b.antenna(0.7, 1.6, deck + 4.0, h=1.2)


# =============================================================== ZEKNOVAN AID
def zek_base(b, radius=2.6):
    b.cyl(radius * 0.97, 2.4, (0, 0, -1.2), "ZekResin", n=9, caps=False)
    b.cyl(radius, 0.5, (0, 0, 0.25), "ZekResin", r2=radius * 0.9, n=9, bevel=0.05)
    b.torus(radius * 0.92, 0.07, (0, 0, 0.5), "ZekGreen", n=40, m=6)
    for x, y, a in ring(7, radius * 0.98, 0.3):
        b.cyl(0.18, 0.7, (x, y, 0.25), "ZekBark", r2=0.06, n=6, rot=(0.3 * cos(a), 0.3 * sin(a), 0), detail=True)
    return 0.5


def zek_clinic(b):
    top = zek_base(b)
    b.dome(1.9, (0, 0.2, top), "ZekShell", n=28, scale=(1, 1, 1.0), solid=True)
    for k in range(6):
        b.torus(1.92, 0.04, (0, 0.2, top), "ZekResin", rot=(pi / 2, 0, k * pi / 6), arc=pi, n=24, m=4, detail=True)
    b.sphere(0.5, (0, -1.55, top + 1.0), "ZekViolet", n=16)
    b.torus(0.62, 0.08, (0, -1.6, top + 1.0), "ZekResin", rot=(pi / 2, 0, 0), n=24, m=6)
    b.door(0, -1.75, top, w=0.9, h=0.85, frame="ZekResin", glow="ZekGreen")
    for x, y, a in ring(4, 2.0, pi / 4):
        b.sphere(0.5, (x, y + 0.2, top + 0.55), "ZekGreen", n=14, scale=(1.2, 1.0, 0.75))


def zek_watershed(b):
    top = zek_base(b)
    b.cyl(1.7, 0.8, (0, 0, top + 0.4), "ZekShell", r2=2.0, n=18, solid=True)
    b.cyl(1.55, 0.1, (0, 0, top + 0.82), "WaterSurf", n=24)
    b.cyl(0.24, 3.8, (0, 0, top + 2.6), "ZekResin", r2=0.12, n=10)
    for k in range(3):
        b.torus(0.7 - k * 0.15, 0.09, (0, 0, top + 2.6 + k * 0.9), "ZekViolet", n=24, m=6)
    b.sphere(0.25, (0, 0, top + 4.6), "ZekViolet", n=12)
    for x, y, a in ring(5, 1.9, 0):
        b.pipe((x, y, top + 0.6), (x * 0.4, y * 0.4, top + 1.4), 0.08, "ZekResin", detail=True)


def zek_beacon(b):
    top = zek_base(b)
    b.cyl(0.85, 4.6, (0, 0, top + 2.3), "ZekShell", r2=0.35, n=10, solid=True)
    for k in range(3):
        b.torus(1.15 - k * 0.2, 0.09, (0, 0, top + 1.6 + k * 1.15), "ZekGreen", n=30, m=6)
    for x, y, a in ring(3, 0.85, 0):
        b.cyl(0.45, 2.4, (x, y, top + 1.3), "ZekResin", r2=0.0, n=4, rot=(0.25 * -sin(a), 0.25 * cos(a), a))
    b.sphere(0.72, (0, 0, top + 5.25), "ZekViolet", n=18)
    b.torus(0.95, 0.05, (0, 0, top + 5.25), "ZekResin", rot=(0.5, 0, 0), n=30, m=4)


def zek_grove(b):
    top = zek_base(b)
    b.cyl(0.55, 3.4, (0, 0, top + 1.7), "ZekBark", r2=0.32, n=9, solid=True)
    for k, (r, z) in enumerate(((1.9, 3.2), (1.5, 3.95), (1.0, 4.6))):
        b.cyl(r, 1.2, (0, 0, top + z), "ZekLeaf", r2=0.15, n=9)
    b.sphere(0.4, (0, 0, top + 5.45), "ZekViolet", n=12)
    for x, y, a in ring(5, 1.8, 0.4):
        b.cyl(0.42, 0.4, (x, y, top + 0.2), "ZekResin", r2=0.48, n=10)
        b.cyl(0.32, 1.3, (x, y, top + 1.05), "ZekLeaf", r2=0.02, n=7)


def zek_habitat(b):
    top = zek_base(b, 2.7)
    for x, y, s in ((0, 0.4, 1.55), (-1.45, -0.5, 1.05), (1.45, -0.5, 1.05)):
        b.dome(1.35 * s, (x, y, top), "ZekShell", n=24, solid=True)
        b.torus(1.35 * s, 0.06, (x, y, top + 0.05), "ZekGreen", n=30, m=4)
        b.door(x, y - 1.3 * s, top, w=0.45 * s, h=0.8 * s, frame="ZekResin", glow="ZekGreen")
        b.sphere(0.12 * s, (x, y, top + 1.35 * s), "ZekViolet", n=8)


def zek_archive(b):
    top = zek_base(b)
    for i in range(5):
        a = i / 5 * TAU
        h = 2.4 + i * 0.42
        b.cyl(0.5, h, (cos(a) * 1.3, sin(a) * 1.3, top + h / 2), "ZekViolet" if i % 2 else "ZekGreen",
              r2=0.0, n=6, rot=(0.12 * sin(a), -0.12 * cos(a), 0), solid=True)
    b.torus(1.55, 0.12, (0, 0, top + 2.1), "ZekShell", n=36, m=6)
    b.cyl(0.6, 1.2, (0, 0, top + 0.6), "ZekResin", r2=0.4, n=10)
    b.sphere(0.35, (0, 0, top + 1.5), "ZekViolet", n=12)


def zek_market(b):
    top = zek_base(b)
    b.cyl(2.6, 1.6, (0, 0, top + 3.6), "ZekShell", r2=0.25, n=8, rot=(0, 0, pi / 8))
    b.torus(1.45, 0.28, (0, 0, top + 0.9), "ZekResin", n=30, m=8, )
    for x, y, a in ring(4, 1.65, 0):
        b.cyl(0.14, 2.9, (x, y, top + 1.45), "ZekBark", r2=0.2, n=7, solid=True)
        b.sphere(0.24, (x, y, top + 2.75), "ZekViolet", n=10)
    for x, y, a in ring(3, 0.9, 0.5):
        b.box((0.7, 0.45, 0.6), (x, y, top + 0.3), "ZekShell", rot=(0, 0, a), bevel=0.08)
        b.box((0.5, 0.3, 0.06), (x, y, top + 0.64), "ZekGreen", rot=(0, 0, a), bevel=0)


def zek_watch(b):
    top = zek_base(b)
    for side in (-1, 1):
        b.cyl(0.55, 4.25, (side * 1.05, 0, top + 2.12), "ZekShell", r2=0.32, n=9, solid=True)
        b.sphere(0.48, (side * 1.05, 0, top + 4.45), "ZekViolet", n=14)
    b.box((2.6, 0.5, 0.3), (0, 0, top + 3.2), "ZekResin", bevel=0.08)
    b.torus(0.8, 0.12, (0, 0, top + 4.95), "ZekGreen", rot=(pi / 2, 0, 0), n=28, m=6)


def zek_transit(b):
    top = zek_base(b, 2.8)
    b.torus(2.0, 0.25, (0, 0, top + 2.6), "ZekShell", rot=(pi / 2, 0, 0), n=36, m=8)
    b.torus(1.55, 0.08, (0, 0, top + 2.6), "ZekViolet", rot=(pi / 2, 0, 0), n=36, m=6)
    b.cyl(1.5, 0.02, (0, 0, top + 2.6), "ZekViolet", n=28, rot=(pi / 2, 0, 0))
    for side in (-1, 1):
        b.cyl(0.5, 3.0, (side * 2.0, 0, top + 1.5), "ZekResin", r2=0.35, n=8, solid=True)
        b.cyl(0.4, 1.0, (side * 2.0, 0, top + 3.6), "ZekGreen", r2=0.0, n=6)


DESIGNS = {
    "power": power, "water": water, "communications": communications, "habitat": habitat,
    "defense": defense, "bridge": bridge, "boat": boat,
    "capitol": capitol, "hospital": hospital, "university": university, "transit": transit,
    "commerce": commerce, "planetary_capitol": planetary_capitol,
    "war_economy": war_economy, "defense_contractor": defense_contractor,
    "corporate_hq": corporate_hq, "stock_exchange": stock_exchange,
    "zek_clinic": zek_clinic, "zek_watershed": zek_watershed, "zek_beacon": zek_beacon,
    "zek_grove": zek_grove, "zek_habitat": zek_habitat, "zek_archive": zek_archive,
    "zek_market": zek_market, "zek_watch": zek_watch, "zek_transit": zek_transit,
}

UPGRADES = {"habitat": habitat_upgrade}
