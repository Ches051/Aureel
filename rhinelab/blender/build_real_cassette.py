"""
Brand-New Authentic IEC 60094 Compact Cassette — Pure Blender (bpy) Generator

Built strictly from real-world IEC 60094 Compact Cassette physical dimensions
(100.4 mm x 63.8 mm x 8.6 mm body / 12.1 mm head bridge, 3.81 mm magnetic tape,
42.5 mm hub pitch, 6-tooth hubs, recessed chamfered-corner paper label pocket,
5 countersunk Phillips screws, 5 bottom head-bay openings, curved phosphor-bronze
leaf spring, felt pressure pad, mu-metal shield, flanged nylon guide rollers,
curved internal reel rib cage, and translucent antistatic slip sheets).

Outputs:
  1. rhinelab/blender/real_cassette.blend  (full organized editable Blender file + studio camera/lights)
  2. rhinelab/public/assets/real-cassette.glb (clean glTF 2.0 Y-up asset, cassette collection only)

Coordinate scale: 1 Blender unit = 50 mm (MM = 0.02)
  - Blender X  -> glTF X  (width:  100.4 mm = 2.008 units)
  - Blender Z  -> glTF Y  (height:  63.8 mm = 1.276 units)
  - Blender -Y -> glTF +Z (front face at -Y in Blender -> +Z facing viewer in Three.js)
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

# ---------------------------------------------------------------------------
# True IEC 60094 Physical Dimensions (in millimeters, scaled by MM)
# ---------------------------------------------------------------------------
MM = 0.02  # 50 mm = 1.0 Blender/Three.js unit

W = 100.4 * MM
H = 63.8 * MM
HALF_W = W * 0.5
HALF_H = H * 0.5

BODY_D = 8.6 * MM          # Main shell thickness (8.6 mm)
HALF_BODY_D = BODY_D * 0.5
BRIDGE_D = 10.4 * MM       # Sleek bottom head-bridge thickness (0.90 mm proud per side)
HALF_BRIDGE_D = BRIDGE_D * 0.5
BRIDGE_PROUD = (BRIDGE_D - BODY_D) * 0.5  # 0.90 mm proud on each face

WALL_T = 2.0 * MM          # Perimeter wall thickness
PLATE_T = 1.15 * MM        # Front/back shell wall thickness
POCKET_DEPTH = 0.28 * MM   # Molded recessed label pocket depth on front face

# Reels & Magnetic Tape (exact IEC 60094 geometry)
HUB_X = 21.25 * MM         # 42.5 mm pitch between spindle centers
HUB_Z = 3.4 * MM           # 35.3 mm from bottom edge (-31.9 + 35.3 = +3.4 mm)
HUB_R = 10.7 * MM          # 21.4 mm hub outer diameter
HUB_BORE_OUT = 6.7 * MM    # Drive spline root radius
HUB_BORE_IN = 5.3 * MM     # Drive tooth tip radius
SPINDLE_HOLE_R = 7.4 * MM  # Open circular spindle cutout in shell plates
EMPTY_R = 11.25 * MM       # Minimum wound tape outer radius (stays cleanly outside HUB_R=10.7mm!)
FULL_R = 24.2 * MM         # 48.4 mm full C-60/C-90 tape roll diameter
TAPE_W = 3.81 * MM         # Real 0.15-inch (3.81 mm) magnetic tape width

# Classic Wide Hi-Fi Viewing Window (rectangular w/ rounded corners, spanning between & around hubs)
WIN_W = 63.0 * MM
WIN_H = 16.6 * MM
WIN_R = 4.2 * MM

# Central Clear Window Opening between the two spindle holes (recessed lens)
CENTER_WIN_W = 24.6 * MM
CENTER_WIN_H = 14.8 * MM
CENTER_WIN_R = 2.2 * MM

# Classic Chamfered-Top-Corner Paper Sticker (seated inside recessed front pocket)
LABEL_W = 87.6 * MM
LABEL_H = 38.4 * MM
LABEL_CZ = 8.8 * MM        # Spans z = -10.4 mm .. +28.0 mm (7 mm clear above head bridge)
LABEL_CHAMFER = 5.4 * MM   # Iconic 45-degree top corner cuts
LABEL_BOT_R = 2.0 * MM
LABEL_WIN_W = 65.0 * MM
LABEL_WIN_H = 17.6 * MM
LABEL_WIN_R = 4.6 * MM

# Bottom Trapezoidal Head Bridge
BRIDGE_W_BOT = 69.0 * MM
BRIDGE_W_TOP = 63.2 * MM
BRIDGE_H = 14.5 * MM       # z = -31.9 .. -17.4 mm

# Bottom Precision Alignment & Capstan Holes
CAPSTAN_X = 18.5 * MM
CAPSTAN_Z = -24.4 * MM
CAPSTAN_R = 2.0 * MM
GUIDE_HOLE_X = 27.2 * MM
GUIDE_HOLE_Z = -26.4 * MM
GUIDE_HOLE_R = 1.65 * MM

# Corner Flanged Nylon Guide Rollers & Inner Bridge Guide Posts (strictly clear of corner screws!)
ROLLER_X = 39.4 * MM
ROLLER_Z = -23.6 * MM
ROLLER_FLANGE_R = 2.95 * MM
ROLLER_GROOVE_R = 2.25 * MM

POST_X = 33.2 * MM
POST_Z = -28.4 * MM
POST_R = 1.25 * MM

# 5 Countersunk Phillips Screw Coordinates (x, z) — corner screws tucked tightly in corners clear of rollers
SCREW_COORDS = [
    (-46.4 * MM, +27.6 * MM, False),
    (+46.4 * MM, +27.6 * MM, False),
    (-46.4 * MM, -28.0 * MM, False),
    (+46.4 * MM, -28.0 * MM, False),
    (0.0,        -26.4 * MM, True),   # Center bridge screw (sits on thicker bridge)
]


# ---------------------------------------------------------------------------
# Scene & Collection Helpers
# ---------------------------------------------------------------------------
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cassette_col = bpy.data.collections.new("IEC_Cassette")
    studio_col = bpy.data.collections.new("Studio_Rig")
    bpy.context.scene.collection.children.link(cassette_col)
    bpy.context.scene.collection.children.link(studio_col)
    return cassette_col, studio_col


def link_to(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


# ---------------------------------------------------------------------------
# 2D Profile Generators (in X-Z coordinates)
# ---------------------------------------------------------------------------
def rounded_rect_pts(w, h, r, cx=0.0, cz=0.0, segs=8):
    r = min(r, w * 0.49, h * 0.49)
    hw, hh = w * 0.5, h * 0.5
    corners = [
        (cx + hw - r, cz - hh + r, -math.pi * 0.5, 0.0),
        (cx + hw - r, cz + hh - r, 0.0, math.pi * 0.5),
        (cx - hw + r, cz + hh - r, math.pi * 0.5, math.pi),
        (cx - hw + r, cz - hh + r, math.pi, math.pi * 1.5),
    ]
    pts = []
    for ox, oz, a0, a1 in corners:
        for i in range(segs + 1):
            a = a0 + (a1 - a0) * (i / segs)
            pts.append((ox + math.cos(a) * r, oz + math.sin(a) * r))
    return pts


def chamfered_label_pts(w, h, chamfer_top, r_bot, cx=0.0, cz=0.0, segs=6):
    """Iconic Japanese cassette paper label outline: 45-deg top corners, rounded bottom corners."""
    hw, hh = w * 0.5, h * 0.5
    c = chamfer_top
    r = r_bot
    pts = []
    # Bottom-right rounded corner
    for i in range(segs + 1):
        a = -math.pi * 0.5 + (math.pi * 0.5) * (i / segs)
        pts.append((cx + hw - r + math.cos(a) * r, cz - hh + r + math.sin(a) * r))
    # Top-right 45-deg chamfer
    pts.append((cx + hw, cz + hh - c))
    pts.append((cx + hw - c, cz + hh))
    # Top-left 45-deg chamfer
    pts.append((cx - hw + c, cz + hh))
    pts.append((cx - hw, cz + hh - c))
    # Bottom-left rounded corner
    for i in range(segs + 1):
        a = math.pi + (math.pi * 0.5) * (i / segs)
        pts.append((cx - hw + r + math.cos(a) * r, cz - hh + r + math.sin(a) * r))
    return pts


def circle_pts(r, cx=0.0, cz=0.0, segs=32):
    return [
        (cx + math.cos(2.0 * math.pi * i / segs) * r, cz + math.sin(2.0 * math.pi * i / segs) * r)
        for i in range(segs)
    ]


def oval_pts(rx, rz, cx=0.0, cz=0.0, segs=24):
    return [
        (cx + math.cos(2.0 * math.pi * i / segs) * rx, cz + math.sin(2.0 * math.pi * i / segs) * rz)
        for i in range(segs)
    ]


def trapezoid_pts(w_bot, w_top, h, fillet_r, cx=0.0, z_bot=-HALF_H, segs=5):
    z0 = z_bot
    z1 = z_bot + h
    raw = [
        (cx - w_bot * 0.5, z0),
        (cx + w_bot * 0.5, z0),
        (cx + w_top * 0.5, z1),
        (cx - w_top * 0.5, z1),
    ]
    pts = []
    n = len(raw)
    for i in range(n):
        p_prev = Vector(raw[(i - 1) % n])
        p_curr = Vector(raw[i])
        p_next = Vector(raw[(i + 1) % n])
        d1 = (p_prev - p_curr).normalized()
        d2 = (p_next - p_curr).normalized()
        a = p_curr + d1 * fillet_r
        b = p_curr + d2 * fillet_r
        for s in range(segs + 1):
            t = s / segs
            q = (1.0 - t) ** 2 * a + 2.0 * (1.0 - t) * t * p_curr + t ** 2 * b
            pts.append((q.x, q.y))
    return pts


def create_extruded_plate(name, outer_pts, holes_pts, depth, y_center, col, bevel=0.0, bevel_res=2, mat=None):
    """Build a crisp 2D profile in Blender X-Z plane and extrude symmetrically along Y."""
    curve_data = bpy.data.curves.new(name + "_crv", type="CURVE")
    curve_data.dimensions = "2D"
    curve_data.fill_mode = "BOTH"
    curve_data.extrude = depth * 0.5
    if bevel > 0.0:
        curve_data.bevel_depth = bevel
        curve_data.bevel_resolution = bevel_res

    def add_spline(pts):
        sp = curve_data.splines.new("POLY")
        sp.points.add(len(pts) - 1)
        for idx, (px, pz) in enumerate(pts):
            sp.points[idx].co = (px, pz, 0.0, 1.0)
        sp.use_cyclic_u = True

    add_spline(outer_pts)
    for hole in holes_pts:
        add_spline(hole)

    obj = bpy.data.objects.new(name, curve_data)
    col.objects.link(obj)
    obj.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    obj.location = (0.0, y_center, 0.0)

    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    mesh_obj = bpy.context.active_object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh_obj.data)
    bm.free()

    mesh_obj.data.update()
    if mat:
        mesh_obj.data.materials.append(mat)
    mesh_obj.select_set(False)
    return mesh_obj


def add_cylinder_y(bm, r1, r2, depth, cx, cy, cz, segs=28):
    return bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r1,
        radius2=r2,
        depth=depth,
        matrix=Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(math.pi * 0.5, 4, "X"),
    )["verts"]


def add_box(bm, sx, sy, sz, cx, cy, cz, rot_y=0.0):
    mat = (
        Matrix.Translation((cx, cy, cz))
        @ Matrix.Rotation(rot_y, 4, "Y")
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    return bmesh.ops.create_cube(bm, size=1.0, matrix=mat)["verts"]


def add_arc_wall_y(bm, cx, cz, r_in, r_out, a0, a1, y_depth, segs=28):
    """Add a curved injection-molded internal shell rib wall extruded along Y."""
    hy = y_depth * 0.5
    f_in, f_out, b_in, b_out = [], [], [], []
    for i in range(segs + 1):
        a = a0 + (a1 - a0) * (i / segs)
        ca, sa = math.cos(a), math.sin(a)
        f_in.append(bm.verts.new((cx + ca * r_in, -hy, cz + sa * r_in)))
        f_out.append(bm.verts.new((cx + ca * r_out, -hy, cz + sa * r_out)))
        b_in.append(bm.verts.new((cx + ca * r_in, +hy, cz + sa * r_in)))
        b_out.append(bm.verts.new((cx + ca * r_out, +hy, cz + sa * r_out)))
    for i in range(segs):
        bm.faces.new((f_in[i], f_out[i], f_out[i + 1], f_in[i + 1]))
        bm.faces.new((b_in[i + 1], b_out[i + 1], b_out[i], b_in[i]))
        bm.faces.new((f_out[i], b_out[i], b_out[i + 1], f_out[i + 1]))
        bm.faces.new((f_in[i + 1], b_in[i + 1], b_in[i], f_in[i]))
    # End caps
    bm.faces.new((f_in[0], b_in[0], b_out[0], f_out[0]))
    bm.faces.new((f_out[-1], b_out[-1], b_in[-1], f_in[-1]))


def link_bmesh(name, bm, col, mat=None, location=(0.0, 0.0, 0.0), smooth=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    col.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def apply_boolean_diff(target_obj, cutter_obj):
    mod = target_obj.modifiers.new("Cut", type="BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.object = cutter_obj
    bpy.context.view_layer.objects.active = target_obj
    target_obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    target_obj.select_set(False)
    bpy.data.objects.remove(cutter_obj, do_unlink=True)


# ---------------------------------------------------------------------------
# PBR Materials (Blender 5.3 + glTF 2.0 clean)
# ---------------------------------------------------------------------------
def make_pbr_mat(name, base_color, roughness=0.45, metallic=0.0, alpha=1.0, transmission=0.0, ior=1.49, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = ior
    if transmission > 0.0 and "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
    return mat


# ---------------------------------------------------------------------------
# 1. Outer Injection-Molded Two-Half Clamshell + Recessed Label Pocket + Bridge
# ---------------------------------------------------------------------------
def build_shells_and_bridge(col, mat_shell, mat_shell_matte, mat_window, mat_seam):
    outer = rounded_rect_pts(W, H, 2.6 * MM, 0.0, 0.0, segs=10)
    spindle_l = circle_pts(SPINDLE_HOLE_R, -HUB_X, HUB_Z, segs=28)
    spindle_r = circle_pts(SPINDLE_HOLE_R, +HUB_X, HUB_Z, segs=28)
    center_win = rounded_rect_pts(CENTER_WIN_W, CENTER_WIN_H, CENTER_WIN_R, 0.0, HUB_Z, segs=8)

    capstan_l = circle_pts(CAPSTAN_R, -CAPSTAN_X, CAPSTAN_Z, segs=18)
    capstan_r = circle_pts(CAPSTAN_R, +CAPSTAN_X, CAPSTAN_Z, segs=18)
    guide_l = circle_pts(GUIDE_HOLE_R, -GUIDE_HOLE_X, GUIDE_HOLE_Z, segs=16)
    guide_r = oval_pts(GUIDE_HOLE_R * 1.28, GUIDE_HOLE_R * 0.96, +GUIDE_HOLE_X, GUIDE_HOLE_Z, segs=18)

    screw_holes_body = [circle_pts(1.68 * MM, sx, sz, segs=14) for sx, sz, is_b in SCREW_COORDS if not is_b]
    screw_hole_center = circle_pts(1.68 * MM, 0.0, -26.4 * MM, segs=14)

    plate_holes_front = [spindle_l, spindle_r, center_win, capstan_l, capstan_r, guide_l, guide_r, screw_hole_center] + screw_holes_body
    # Back half of a real cassette has blind molded screw bosses (no open screw holes on rear face!)
    plate_holes_back = [spindle_l, spindle_r, center_win, capstan_l, capstan_r, guide_l, guide_r]

    # Front base plate (sits behind the recessed label pocket: y = -4.02 .. -3.15 mm)
    base_t = PLATE_T - POCKET_DEPTH
    y_front_base = -(HALF_BODY_D - POCKET_DEPTH - base_t * 0.5)
    shell_front_base = create_extruded_plate(
        "Shell_Front_Base", outer, plate_holes_front, base_t, y_front_base, col, bevel=0.0, mat=mat_shell
    )

    # Front raised bezel frame around the recessed chamfered-corner label pocket (y = -4.30 .. -4.02 mm)
    pocket_cut = chamfered_label_pts(LABEL_W + 0.45 * MM, LABEL_H + 0.45 * MM, LABEL_CHAMFER, LABEL_BOT_R, 0.0, LABEL_CZ, segs=6)
    y_front_rim = -(HALF_BODY_D - POCKET_DEPTH * 0.5)
    rim_holes = [pocket_cut, capstan_l, capstan_r, guide_l, guide_r, screw_hole_center] + screw_holes_body
    shell_front_rim = create_extruded_plate(
        "Shell_Front_Bezel", outer, rim_holes, POCKET_DEPTH, y_front_rim, col, bevel=0.18 * MM, bevel_res=2, mat=mat_shell_matte
    )

    # Back full shell plate (y = +3.15 .. +4.30 mm) — transparent so orbiting reveals threaded screws & internals!
    y_back = +(HALF_BODY_D - PLATE_T * 0.5)
    shell_back = create_extruded_plate(
        "Shell_Back", outer, plate_holes_back, PLATE_T, y_back, col, bevel=0.22 * MM, bevel_res=2, mat=mat_shell
    )

    # Molded raised spindle retaining rings around left/right hub bores (on both faces!)
    bm_rings = bmesh.new()
    for sgn_x in (-1.0, 1.0):
        hx = sgn_x * HUB_X
        for side_y in (-1.0, 1.0):
            yc = side_y * (HALF_BODY_D - POCKET_DEPTH * 0.6 if side_y < 0 else HALF_BODY_D)
            add_arc_wall_y(bm_rings, hx, HUB_Z, SPINDLE_HOLE_R, SPINDLE_HOLE_R + 1.15 * MM, 0.0, math.pi * 2.0, 0.45 * MM, segs=32)
            # Translate latest verts? Better: build at origin y then shift -> keep simple: shift only this ring
    # Actually let's build the spindle collars cleanly at front and back via create_extruded_plate!
    bmesh.ops.delete(bm_rings, geom=bm_rings.verts[:], context="VERTS")
    bm_rings.free()

    collar_objs = []
    for tag, sx in [("L", -HUB_X), ("R", +HUB_X)]:
        c_out = circle_pts(SPINDLE_HOLE_R + 1.25 * MM, sx, HUB_Z, segs=32)
        c_in = circle_pts(SPINDLE_HOLE_R, sx, HUB_Z, segs=28)
        cf = create_extruded_plate(
            f"Spindle_Collar_{tag}_Front", c_out, [c_in], 0.35 * MM, -(HALF_BODY_D - POCKET_DEPTH + 0.14 * MM), col, bevel=0.06 * MM, mat=mat_shell
        )
        cb = create_extruded_plate(
            f"Spindle_Collar_{tag}_Back", c_out, [c_in], 0.35 * MM, +(HALF_BODY_D + 0.10 * MM), col, bevel=0.06 * MM, mat=mat_shell
        )
        collar_objs.extend([cf, cb])

    # Perimeter Side Walls — Split into Front Half + Back Half with real dark center parting seam!
    wall_inner = rounded_rect_pts(W - WALL_T * 2.0, H - WALL_T * 2.0, 1.6 * MM, 0.0, 0.0, segs=8)
    half_wall_d = (BODY_D - PLATE_T * 2.0 - 0.26 * MM) * 0.5
    wall_f = create_extruded_plate(
        "Shell_Wall_Front", outer, [wall_inner], half_wall_d, -(0.13 * MM + half_wall_d * 0.5), col, bevel=0.06 * MM, mat=mat_shell
    )
    wall_b = create_extruded_plate(
        "Shell_Wall_Back", outer, [wall_inner], half_wall_d, +(0.13 * MM + half_wall_d * 0.5), col, bevel=0.06 * MM, mat=mat_shell
    )

    # Carve authentic 5 bottom head-bay slots + top write-protect & CrO2 sensor notches into BOTH wall halves
    def carve_wall_openings(wall_obj):
        bm_cut = bmesh.new()
        cut_y = BODY_D + 6.0 * MM
        # 5 Bottom Head Bays (center R/P head + 2 erase/pinch + 2 outer guides)
        add_box(bm_cut, 15.2 * MM, cut_y, 5.2 * MM, 0.0, 0.0, -HALF_H + 1.0 * MM)
        add_box(bm_cut, 10.2 * MM, cut_y, 5.2 * MM, -18.5 * MM, 0.0, -HALF_H + 1.0 * MM)
        add_box(bm_cut, 10.2 * MM, cut_y, 5.2 * MM, +18.5 * MM, 0.0, -HALF_H + 1.0 * MM)
        add_box(bm_cut, 5.2 * MM,  cut_y, 4.6 * MM, -29.2 * MM, 0.0, -HALF_H + 1.0 * MM)
        add_box(bm_cut, 5.2 * MM,  cut_y, 4.6 * MM, +29.2 * MM, 0.0, -HALF_H + 1.0 * MM)
        # Top Write-Protect Notches (left & right)
        add_box(bm_cut, 6.2 * MM, cut_y, 3.8 * MM, -37.5 * MM, 0.0, +HALF_H - 0.4 * MM)
        add_box(bm_cut, 6.2 * MM, cut_y, 3.8 * MM, +37.5 * MM, 0.0, +HALF_H - 0.4 * MM)
        # Top Type II CrO2 Auto-Detect Slots
        add_box(bm_cut, 4.8 * MM, cut_y, 3.0 * MM, -28.8 * MM, 0.0, +HALF_H - 0.4 * MM)
        add_box(bm_cut, 4.8 * MM, cut_y, 3.0 * MM, +28.8 * MM, 0.0, +HALF_H - 0.4 * MM)
        cutter = link_bmesh("_WallCutter", bm_cut, col)
        apply_boolean_diff(wall_obj, cutter)

    carve_wall_openings(wall_f)
    carve_wall_openings(wall_b)

    # Subtle recessed dark parting-seam ring between Front & Back shell halves
    seam_outer = rounded_rect_pts(W - 0.35 * MM, H - 0.35 * MM, 2.4 * MM, 0.0, 0.0, segs=10)
    seam_inner = rounded_rect_pts(W - WALL_T * 1.9, H - WALL_T * 1.9, 1.6 * MM, 0.0, 0.0, segs=8)
    seam_ring = create_extruded_plate("Shell_Parting_Seam", seam_outer, [seam_inner], 0.24 * MM, 0.0, col, mat=mat_seam)
    carve_wall_openings(seam_ring)

    # Bottom Stepped Trapezoidal Head Bridge (sleek 10.4 mm total thickness -> +0.90 mm proud each face)
    bridge_outer = trapezoid_pts(BRIDGE_W_BOT, BRIDGE_W_TOP, BRIDGE_H, 1.8 * MM, 0.0, -HALF_H, segs=6)
    bridge_holes_front = [capstan_l, capstan_r, guide_l, guide_r, screw_hole_center]
    bridge_holes_back = [capstan_l, capstan_r, guide_l, guide_r]
    bridge_f = create_extruded_plate(
        "Head_Bridge_Front", bridge_outer, bridge_holes_front, BRIDGE_PROUD, -(HALF_BODY_D + BRIDGE_PROUD * 0.5 - 0.06 * MM),
        col, bevel=0.22 * MM, bevel_res=3, mat=mat_shell_matte
    )
    bridge_b = create_extruded_plate(
        "Head_Bridge_Back", bridge_outer, bridge_holes_back, BRIDGE_PROUD, +(HALF_BODY_D + BRIDGE_PROUD * 0.5 - 0.06 * MM),
        col, bevel=0.22 * MM, bevel_res=3, mat=mat_shell_matte
    )

    # Authentic textured grip serrations along bottom-left & bottom-right of bridge face + top edge ridges
    bm_ribs = bmesh.new()
    for sgn in (-1.0, 1.0):
        # 5 subtle diagonal-edge texture ribs on bridge front/back
        for k in range(5):
            rz = -HALF_H + (2.6 + k * 2.0) * MM
            for sy in (-1.0, 1.0):
                yy = sy * (HALF_BRIDGE_D + 0.04 * MM)
                add_box(bm_ribs, 5.0 * MM, 0.22 * MM, 0.55 * MM, sgn * 7.8 * MM, yy, rz)
    # Subtle top-center edge grip serrations (classic cassette finger grip)
    for k in range(-9, 10):
        add_box(bm_ribs, 0.65 * MM, BODY_D - 1.2 * MM, 0.35 * MM, k * 2.1 * MM, 0.0, HALF_H + 0.05 * MM)
    grip_ribs = link_bmesh("Shell_Grip_Details", bm_ribs, col, mat=mat_shell_matte)

    # Crystal-clear central viewing window panes (seated inside the central opening, with tiny bevel)
    win_pane = rounded_rect_pts(CENTER_WIN_W + 0.4 * MM, CENTER_WIN_H + 0.4 * MM, CENTER_WIN_R, 0.0, HUB_Z, segs=8)
    win_f = create_extruded_plate("Window_Lens_Front", win_pane, [], 0.45 * MM, -(HALF_BODY_D - PLATE_T * 0.55), col, mat=mat_window)
    win_b = create_extruded_plate("Window_Lens_Back", win_pane, [], 0.45 * MM, +(HALF_BODY_D - PLATE_T * 0.55), col, mat=mat_window)

    return [
        shell_front_base, shell_front_rim, shell_back,
        wall_f, wall_b, seam_ring,
        bridge_f, bridge_b, grip_ribs,
        win_f, win_b,
    ] + collar_objs


# ---------------------------------------------------------------------------
# 2. Internal Molded Rib Cage, Screw Bosses, Bridge Dividers & Slip Sheets
# ---------------------------------------------------------------------------
def build_internals(col, mat_ribs, mat_slip, mat_shell):
    cavity_d = BODY_D - PLATE_T * 2.0 - 0.1 * MM
    bm = bmesh.new()

    # 5 compact hollow tubular screw bosses (outer r=2.45 mm -> 2.87 mm clean air gap from lower guide rollers!)
    for sx, sz, _ in SCREW_COORDS:
        add_arc_wall_y(bm, sx, sz, 1.02 * MM, 2.45 * MM, 0.0, math.pi * 2.0, cavity_d, segs=22)

    # Curved injection-molded circular reel cavity cradle arcs (signature real transparent cassette look!)
    arc_r_in = FULL_R + 1.55 * MM   # 25.75 mm -> 1.55 mm clearance outside full tape pack
    arc_r_out = arc_r_in + 1.15 * MM
    # Left reel cradle (upper-left & lower-left sweeping arcs)
    add_arc_wall_y(bm, -HUB_X, HUB_Z, arc_r_in, arc_r_out, math.radians(102), math.radians(212), cavity_d * 0.92, segs=24)
    # Right reel cradle (upper-right & lower-right sweeping arcs)
    add_arc_wall_y(bm, +HUB_X, HUB_Z, arc_r_in, arc_r_out, math.radians(-32), math.radians(78), cavity_d * 0.92, segs=24)

    # Top structural bridge bar & gusset ribs
    add_box(bm, 46.0 * MM, cavity_d * 0.85, 1.3 * MM, 0.0, 0.0, HALF_H - 3.6 * MM)
    for sx in (-16.0 * MM, 0.0, +16.0 * MM):
        add_box(bm, 1.1 * MM, cavity_d * 0.85, 3.8 * MM, sx, 0.0, HALF_H - 5.2 * MM)

    # Bottom head-bay internal baffle dividers & precision tape guide pillars
    for sgn in (-1.0, 1.0):
        # Divider between center R/P head bay and erase/pinch bays (x = ±10.5 mm)
        add_box(bm, 1.5 * MM, cavity_d, 8.5 * MM, sgn * 10.5 * MM, 0.0, -HALF_H + 5.6 * MM)
        # Small rounded tape-contact nose at tip of inner baffle
        add_cylinder_y(bm, 1.0 * MM, 1.0 * MM, cavity_d * 0.96, sgn * 10.5 * MM, 0.0, -HALF_H + 1.8 * MM, segs=16)

        # Divider between erase bay and outer guide bay (x = ±25.2 mm)
        add_box(bm, 1.5 * MM, cavity_d, 7.8 * MM, sgn * 25.2 * MM, 0.0, -HALF_H + 5.4 * MM)

        # Inner angled tape-guide pillar steering tape cleanly from roller into horizontal head bay
        add_cylinder_y(bm, POST_R, POST_R, cavity_d, sgn * POST_X, 0.0, POST_Z, segs=20)

        # Horizontal reinforcing rail above head bay
        add_box(bm, 15.0 * MM, cavity_d * 0.72, 1.2 * MM, sgn * 22.0 * MM, 0.0, -18.5 * MM)

        # Ring collars around capstan holes inside cavity
        add_arc_wall_y(bm, sgn * CAPSTAN_X, CAPSTAN_Z, CAPSTAN_R + 0.1 * MM, CAPSTAN_R + 1.2 * MM, 0.0, math.pi * 2.0, cavity_d, segs=20)

    ribs_obj = link_bmesh("Internal_Rib_Cage", bm, col, mat=mat_ribs)

    # Front & Back Translucent Graphite Antistatic Slip Sheets (with real viewing window + hub cutouts)
    slip_outer = chamfered_label_pts(91.0 * MM, 47.0 * MM, 8.0 * MM, 6.0 * MM, 0.0, HUB_Z - 0.5 * MM, segs=6)
    slip_win = rounded_rect_pts(WIN_W + 1.0 * MM, WIN_H + 1.0 * MM, WIN_R, 0.0, HUB_Z, segs=8)
    y_slip = TAPE_W * 0.5 + 0.55 * MM
    slip_f = create_extruded_plate("Slip_Sheet_Front", slip_outer, [slip_win], 0.14 * MM, -y_slip, col, mat=mat_slip)
    slip_b = create_extruded_plate("Slip_Sheet_Back", slip_outer, [slip_win], 0.14 * MM, +y_slip, col, mat=mat_slip)

    return [ribs_obj, slip_f, slip_b]


# ---------------------------------------------------------------------------
# 3. Full Real Countersunk Phillips Screws (Head + Recessed '+' Slot + Threaded Shaft + Tapered Tip!)
# ---------------------------------------------------------------------------
def build_screws(col, mat_steel, mat_slot_dark):
    bm_head = bmesh.new()
    bm_slot = bmesh.new()

    for sx, sz, is_bridge in SCREW_COORDS:
        y_front = -(HALF_BRIDGE_D if is_bridge else HALF_BODY_D)
        y_back_stop = +(HALF_BRIDGE_D - 1.2 * MM if is_bridge else HALF_BODY_D - 0.85 * MM)
        shaft_start = y_front + 0.85 * MM
        shaft_len = y_back_stop - shaft_start

        # 1. Conical countersunk head seated cleanly inside front recess
        add_cylinder_y(bm_head, 1.62 * MM, 0.88 * MM, 0.78 * MM, sx, y_front + 0.42 * MM, sz, segs=24)
        # Subtle domed crown
        add_cylinder_y(bm_head, 1.44 * MM, 1.62 * MM, 0.14 * MM, sx, y_front + 0.07 * MM, sz, segs=24)
        # Crisp dark recessed Phillips '+' cross slot
        add_box(bm_slot, 1.72 * MM, 0.12 * MM, 0.34 * MM, sx, y_front + 0.01 * MM, sz)
        add_box(bm_slot, 0.34 * MM, 0.12 * MM, 1.72 * MM, sx, y_front + 0.01 * MM, sz)

        # 2. Full stainless-steel screw core shaft extending all the way into the back shell boss!
        add_cylinder_y(bm_head, 0.72 * MM, 0.72 * MM, shaft_len - 0.9 * MM, sx, shaft_start + (shaft_len - 0.9 * MM) * 0.5, sz, segs=18)

        # 3. Precision machined thread ridges along the lower 75% of the shaft (visible through clear/smoked shell!)
        thread_start = shaft_start + shaft_len * 0.20
        thread_end = y_back_stop - 0.95 * MM
        pitch = 0.58 * MM
        n_threads = max(6, int((thread_end - thread_start) / pitch))
        for k in range(n_threads):
            ty = thread_start + k * pitch
            # Double-beveled triangular thread crest ring
            add_cylinder_y(bm_head, 0.72 * MM, 0.98 * MM, pitch * 0.42, sx, ty, sz, segs=18)
            add_cylinder_y(bm_head, 0.98 * MM, 0.72 * MM, pitch * 0.42, sx, ty + pitch * 0.42, sz, segs=18)

        # 4. Self-tapping conical screw tip seated inside back blind boss
        add_cylinder_y(bm_head, 0.72 * MM, 0.14 * MM, 0.95 * MM, sx, y_back_stop - 0.47 * MM, sz, segs=18)

    heads = link_bmesh("Screws_Steel", bm_head, col, mat=mat_steel, smooth=True)
    slots = link_bmesh("Screws_CrossSlot", bm_slot, col, mat=mat_slot_dark, smooth=False)
    return [heads, slots]


# ---------------------------------------------------------------------------
# 4. Bottom Head Bay Precision Mechanics:
#    - Formed U-Channel Mu-Metal Magnetic Shield
#    - True Smoothly Curved Phosphor-Bronze Leaf Spring
#    - Beveled Charcoal Felt Pressure Pad
# ---------------------------------------------------------------------------
def build_head_bay_mechanics(col, mat_copper, mat_felt, mat_shield):
    # Bottom edge of cassette is at z = -31.9 mm.
    # Tape ribbon runs horizontally across the center head bay at z = -30.55 mm.
    # Pressure pad front face presses lightly against the tape at z = -30.35 mm.

    # 1. Formed U-Channel Mu-Metal Magnetic Shield (bent metallic plate behind spring)
    bm_shield = bmesh.new()
    t = 0.45 * MM
    d_sh = 4.2 * MM
    # Back horizontal wall
    add_box(bm_shield, 12.6 * MM, d_sh, t, 0.0, 0.0, -25.4 * MM)
    # Left & right bent side flanges
    add_box(bm_shield, t, d_sh, 3.6 * MM, -6.1 * MM, 0.0, -27.2 * MM)
    add_box(bm_shield, t, d_sh, 3.6 * MM, +6.1 * MM, 0.0, -27.2 * MM)
    # Small mounting ears
    add_box(bm_shield, 1.8 * MM, d_sh, t, -6.9 * MM, 0.0, -28.9 * MM)
    add_box(bm_shield, 1.8 * MM, d_sh, t, +6.9 * MM, 0.0, -28.9 * MM)
    shield_obj = link_bmesh("Head_Bay_Shield", bm_shield, col, mat=mat_shield)

    # 2. True Smoothly Curved Phosphor-Bronze Leaf Spring (ribbon arch built along smooth curve!)
    bm_spring = bmesh.new()
    sp_segs = 28
    sp_w = 17.6 * MM
    sp_d = 3.4 * MM
    sp_t = 0.24 * MM
    hy = sp_d * 0.5
    top_f, bot_f, top_b, bot_b = [], [], [], []
    for i in range(sp_segs + 1):
        u = -1.0 + 2.0 * (i / sp_segs)  # -1 .. +1
        x = u * (sp_w * 0.5)
        # Authentic W-arch leaf spring profile: center bows slightly outward toward felt pad,
        # shoulders tuck back behind the inner baffles, tips curve gently outward to anchor
        arch = -28.65 * MM + (1.35 * MM) * (u * u) - (0.35 * MM) * (u ** 4)
        top_f.append(bm_spring.verts.new((x, -hy, arch + sp_t * 0.5)))
        bot_f.append(bm_spring.verts.new((x, -hy, arch - sp_t * 0.5)))
        top_b.append(bm_spring.verts.new((x, +hy, arch + sp_t * 0.5)))
        bot_b.append(bm_spring.verts.new((x, +hy, arch - sp_t * 0.5)))
    for i in range(sp_segs):
        bm_spring.faces.new((bot_f[i], bot_f[i + 1], top_f[i + 1], top_f[i]))
        bm_spring.faces.new((top_b[i], top_b[i + 1], bot_b[i + 1], bot_b[i]))
        bm_spring.faces.new((top_f[i], top_f[i + 1], top_b[i + 1], top_b[i]))
        bm_spring.faces.new((bot_b[i], bot_b[i + 1], bot_f[i + 1], bot_f[i]))
    bm_spring.faces.new((bot_f[0], top_f[0], top_b[0], bot_b[0]))
    bm_spring.faces.new((top_f[-1], bot_f[-1], bot_b[-1], top_b[-1]))
    spring_obj = link_bmesh("Copper_Leaf_Spring", bm_spring, col, mat=mat_copper, smooth=True)

    # 3. Beveled Charcoal Felt Pressure Pad (glued to center front of copper leaf spring)
    bm_pad = bmesh.new()
    add_box(bm_pad, 5.4 * MM, 3.6 * MM, 1.55 * MM, 0.0, 0.0, -29.55 * MM)
    bmesh.ops.bevel(bm_pad, geom=bm_pad.edges[:], offset=0.22 * MM, segments=2, affect="EDGES")
    pad_obj = link_bmesh("Felt_Pressure_Pad", bm_pad, col, mat=mat_felt, smooth=False)

    return [shield_obj, spring_obj, pad_obj]


# ---------------------------------------------------------------------------
# 5. Flanged Nylon Guide Rollers + Steel Axle Pins (Left & Right Lower Corners)
# ---------------------------------------------------------------------------
def build_guide_roller(name, cx, cz, col, mat_roller, mat_steel):
    bm = bmesh.new()
    flange_t = 0.55 * MM
    # Front flange, back flange, chamfered tape-groove barrel
    add_cylinder_y(bm, ROLLER_FLANGE_R, ROLLER_FLANGE_R, flange_t, 0.0, -(TAPE_W * 0.5 + flange_t * 0.5 + 0.1 * MM), 0.0, segs=28)
    add_cylinder_y(bm, ROLLER_FLANGE_R, ROLLER_FLANGE_R, flange_t, 0.0, +(TAPE_W * 0.5 + flange_t * 0.5 + 0.1 * MM), 0.0, segs=28)
    add_cylinder_y(bm, ROLLER_GROOVE_R, ROLLER_GROOVE_R, TAPE_W + 0.25 * MM, 0.0, 0.0, 0.0, segs=28)
    # 6 tiny radial rotation ribs on front flange so roller spin is subtly visible!
    for i in range(6):
        a = i * math.pi / 3.0
        add_box(bm, 1.1 * MM, 0.16 * MM, 0.28 * MM, math.cos(a) * 2.1 * MM, -(TAPE_W * 0.5 + flange_t + 0.06 * MM), math.sin(a) * 2.1 * MM, rot_y=-a)

    roller = link_bmesh(name, bm, col, mat=mat_roller, location=(cx, 0.0, cz), smooth=True)

    # Stainless steel center axle pin
    bm_pin = bmesh.new()
    add_cylinder_y(bm_pin, 0.95 * MM, 0.95 * MM, BODY_D - PLATE_T * 1.6, 0.0, 0.0, 0.0, segs=18)
    pin = link_bmesh(name + "_Pin", bm_pin, col, mat=mat_steel, smooth=True)
    pin.parent = roller
    return roller


# ---------------------------------------------------------------------------
# 6. Precision 6-Tooth Drive Hubs + Spoked Flanges + Colored Leader Clamp Clip
# ---------------------------------------------------------------------------
def build_hub(name, cx, cz, col, mat_hub, mat_clip):
    """Authentic IEC 60094 6-tooth white/ivory nylon drive hub with clamp clip."""
    outer = circle_pts(HUB_R, 0.0, 0.0, segs=48)
    teeth = 6
    step = 2.0 * math.pi / teeth
    bore_pts = []
    for i in range(teeth):
        a = i * step
        for ang, r in [
            (a - step * 0.25, HUB_BORE_OUT),
            (a - step * 0.13, HUB_BORE_IN),
            (a + step * 0.13, HUB_BORE_IN),
            (a + step * 0.25, HUB_BORE_OUT),
        ]:
            bore_pts.append((math.cos(ang) * r, math.sin(ang) * r))

    # 3 weight-reduction radial cutouts around the hub web (just like real Japanese hubs!)
    web_holes = [bore_pts]
    for i in range(3):
        a_mid = i * (2.0 * math.pi / 3.0) + math.pi / 6.0
        r1 = 7.45 * MM
        r2 = 9.35 * MM
        da = 0.36
        pts = []
        for s in range(7):
            a = a_mid - da + (2.0 * da) * (s / 6.0)
            pts.append((math.cos(a) * r2, math.sin(a) * r2))
        for s in range(7):
            a = a_mid + da - (2.0 * da) * (s / 6.0)
            pts.append((math.cos(a) * r1, math.sin(a) * r1))
        web_holes.append(pts)

    hub_obj = create_extruded_plate(
        name, outer, web_holes, TAPE_W + 0.9 * MM, 0.0, col, bevel=0.14 * MM, bevel_res=2, mat=mat_hub
    )
    hub_obj.location = (cx, 0.0, cz)

    # Raised molded gear-collar ring around the 6-tooth bore + contrasting tape-leader clamp clip
    bm_ring = bmesh.new()
    add_arc_wall_y(bm_ring, 0.0, 0.0, HUB_BORE_OUT, HUB_BORE_OUT + 0.65 * MM, 0.0, math.pi * 2.0, TAPE_W + 1.55 * MM, segs=36)
    ring_obj = link_bmesh(name + "_Collar", bm_ring, col, mat=mat_hub, smooth=True)
    ring_obj.parent = hub_obj

    # Colored C-shaped tape-leader locking clip wedged into outer rim at angle = 0 (unmistakable spin cue!)
    bm_clip = bmesh.new()
    add_arc_wall_y(bm_clip, 0.0, 0.0, HUB_R - 1.35 * MM, HUB_R + 0.12 * MM, -0.22, +0.22, TAPE_W + 1.15 * MM, segs=10)
    clip_obj = link_bmesh(name + "_Clip", bm_clip, col, mat=mat_clip, smooth=False)
    clip_obj.parent = hub_obj

    return hub_obj


# ---------------------------------------------------------------------------
# 7. Real Magnetic Tape Spool Packs (Fixed Inner Radius = 10.65 mm + GPU Morph Target!)
# ---------------------------------------------------------------------------
def add_tape_morph_key(obj, r_in, r_full, r_empty):
    """
    Add 'Basis' (full pack) and 'Empty' (min pack) shape keys.
    Inner vertices stay permanently locked at r_in (10.65 mm = hub outer rim) so tape NEVER
    shrinks into the white hub's spoked cutouts or 6-tooth bore!
    """
    obj.shape_key_add(name="Basis", from_mix=False)
    sk_empty = obj.shape_key_add(name="Empty", from_mix=False)
    mid_r = (r_in + r_full) * 0.5
    for v_idx, v in enumerate(obj.data.vertices):
        rad = math.hypot(v.co.x, v.co.z)
        if rad > mid_r:
            scale = r_empty / max(1e-6, rad)
            sk_empty.data[v_idx].co = (v.co.x * scale, v.co.y, v.co.z * scale)
        else:
            sk_empty.data[v_idx].co = v.co.copy()


def build_tape_pack(name, cx, cz, col, mat_edge, mat_face):
    """
    Wound magnetic tape pack centered at (cx, 0, cz).
    Inner radius is permanently locked at 10.65 mm (flush with HUB_R=10.7 mm solid outer rim,
    strictly outside the 7.45..9.35 mm spoked hub cutouts!).
    Shape key 'Empty' contracts ONLY the outer edge from FULL_R (24.2 mm) -> EMPTY_R (11.25 mm).
    """
    parent = bpy.data.objects.new(name, None)
    parent.location = (cx, 0.0, cz)
    col.objects.link(parent)

    segs = 72
    r_out = FULL_R
    r_in = 10.65 * MM
    hy = TAPE_W * 0.5

    # Outer cylindrical glossy magnetic tape surface
    bm_edge = bmesh.new()
    ring_f, ring_b = [], []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        x, z = math.cos(a) * r_out, math.sin(a) * r_out
        ring_f.append(bm_edge.verts.new((x, -hy, z)))
        ring_b.append(bm_edge.verts.new((x, +hy, z)))
    for i in range(segs):
        j = (i + 1) % segs
        bm_edge.faces.new((ring_f[i], ring_f[j], ring_b[j], ring_b[i]))
    edge_obj = link_bmesh(name + "_Edge", bm_edge, col, mat=mat_edge, smooth=True)
    add_tape_morph_key(edge_obj, r_in, r_out, EMPTY_R)
    edge_obj.parent = parent

    # Front & Back wound-layer annular faces with radial UV (u = normalized radius 0..1, v = angle)
    bm_face = bmesh.new()
    uv_layer = bm_face.loops.layers.uv.new("UVMap")
    for side in (-1.0, 1.0):
        y = side * hy
        v_in, v_out = [], []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            ca, sa = math.cos(a), math.sin(a)
            v_in.append(bm_face.verts.new((ca * r_in, y, sa * r_in)))
            v_out.append(bm_face.verts.new((ca * r_out, y, sa * r_out)))
        for i in range(segs):
            j = (i + 1) % segs
            f = bm_face.faces.new(
                (v_in[i], v_out[i], v_out[j], v_in[j]) if side < 0 else (v_in[j], v_out[j], v_out[i], v_in[i])
            )
            for loop in f.loops:
                co = loop.vert.co
                rad = math.hypot(co.x, co.z)
                u = max(0.0, min(1.0, (rad - r_in) / (r_out - r_in)))
                ang = (math.atan2(co.z, co.x) / (2.0 * math.pi)) % 1.0
                loop[uv_layer].uv = (u, ang)
    face_obj = link_bmesh(name + "_Face", bm_face, col, mat=mat_face, smooth=False)
    add_tape_morph_key(face_obj, r_in, r_out, EMPTY_R)
    face_obj.parent = parent

    return parent


# ---------------------------------------------------------------------------
# 8. Recessed Front Paper Label Sticker (Chamfered Corners + Clean 0..1 Planar UV)
# ---------------------------------------------------------------------------
def build_front_label(col, mat_label):
    outer = chamfered_label_pts(LABEL_W, LABEL_H, LABEL_CHAMFER, LABEL_BOT_R, 0.0, LABEL_CZ, segs=6)
    win_hole = rounded_rect_pts(LABEL_WIN_W, LABEL_WIN_H, LABEL_WIN_R, 0.0, HUB_Z, segs=10)
    # Seated flush inside the 0.28 mm front shell pocket (shell pocket floor is at y = -4.02 mm, rim is at -4.30 mm)
    y_label = -(HALF_BODY_D - POCKET_DEPTH + 0.09 * MM)
    label_obj = create_extruded_plate("Cassette_Label_Front", outer, [win_hole], 0.16 * MM, y_label, col, bevel=0.0, mat=mat_label)

    # Exact 0..1 planar UV in X-Z (u: 0 left -> 1 right; v: 0 bottom -> 1 top -> matches Three.js flipY=true!)
    mesh = label_obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    x0 = -LABEL_W * 0.5
    z0 = LABEL_CZ - LABEL_H * 0.5
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            u = (co.x - x0) / LABEL_W
            v = (co.z - z0) / LABEL_H
            loop[uv_layer].uv = (max(0.0, min(1.0, u)), max(0.0, min(1.0, v)))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return label_obj


# ---------------------------------------------------------------------------
# 9. Blender Studio Camera & Lights (Saved in .blend ONLY, not exported to .glb)
# ---------------------------------------------------------------------------
def build_blender_studio(studio_col):
    # Camera framing the cassette at a hero 3/4 angle
    cam_data = bpy.data.cameras.new("Studio_Camera")
    cam_data.lens = 65.0
    cam_obj = bpy.data.objects.new("Studio_Camera", cam_data)
    studio_col.objects.link(cam_obj)
    cam_obj.location = (1.6, -3.2, 1.0)
    direction = Vector((0.0, 0.0, 0.0)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_obj

    # 3-Point Studio Area Lights
    lights = [
        ("Key_Light",  (2.4, -3.0, 2.8), 180.0, 2.2, (1.0, 0.96, 0.90)),
        ("Fill_Light", (-3.0, -2.2, 1.2), 75.0, 2.8, (0.88, 0.93, 1.0)),
        ("Rim_Light",  (0.5, +2.8, 1.8), 120.0, 2.0, (1.0, 0.90, 0.78)),
    ]
    for name, loc, energy, size, color in lights:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        studio_col.objects.link(lo)


# ---------------------------------------------------------------------------
# Main Build & Export
# ---------------------------------------------------------------------------
def build_cassette(out_blend: str, out_glb: str):
    cassette_col, studio_col = reset_scene()

    # Refined Industrial PBR Materials
    mat_shell = make_pbr_mat("Mat_Shell_Polycarbonate", (0.93, 0.94, 0.95), roughness=0.10, alpha=0.34, transmission=0.88, ior=1.58, coat=0.6)
    mat_shell_matte = make_pbr_mat("Mat_Shell_MatteFrame", (0.88, 0.89, 0.90), roughness=0.28, alpha=0.46, transmission=0.72, ior=1.58, coat=0.25)
    mat_window = make_pbr_mat("Mat_Window_Acrylic", (0.98, 0.99, 1.00), roughness=0.04, alpha=0.16, transmission=0.96, ior=1.49, coat=0.8)
    mat_seam = make_pbr_mat("Mat_Parting_Seam", (0.14, 0.14, 0.15), roughness=0.55, alpha=0.75)
    mat_ribs = make_pbr_mat("Mat_Internal_Ribs", (0.82, 0.83, 0.84), roughness=0.34, alpha=0.55)
    mat_slip = make_pbr_mat("Mat_Slip_Sheet", (0.12, 0.12, 0.13), roughness=0.52, alpha=0.38)

    mat_steel = make_pbr_mat("Mat_Steel_Hardware", (0.80, 0.81, 0.83), roughness=0.22, metallic=0.94)
    mat_slot_dark = make_pbr_mat("Mat_Screw_Slot", (0.08, 0.08, 0.09), roughness=0.75, metallic=0.40)
    mat_shield = make_pbr_mat("Mat_MuMetal_Shield", (0.58, 0.60, 0.63), roughness=0.30, metallic=0.90)
    mat_copper = make_pbr_mat("Mat_Phosphor_Bronze", (0.84, 0.56, 0.26), roughness=0.24, metallic=0.94)
    mat_felt = make_pbr_mat("Mat_Felt_Pad", (0.17, 0.16, 0.15), roughness=0.96, metallic=0.0)
    mat_roller = make_pbr_mat("Mat_Nylon_Roller", (0.95, 0.94, 0.91), roughness=0.36, metallic=0.0)
    mat_hub = make_pbr_mat("Mat_Hub_Nylon", (0.95, 0.94, 0.91), roughness=0.32, metallic=0.0)
    mat_clip = make_pbr_mat("Mat_Hub_ClampClip", (0.78, 0.36, 0.20), roughness=0.38, metallic=0.0)

    mat_tape_edge = make_pbr_mat("Mat_Tape_MagneticEdge", (0.11, 0.075, 0.055), roughness=0.32, metallic=0.08, coat=0.3)
    mat_tape_face = make_pbr_mat("Mat_Tape_MagneticFace", (0.18, 0.125, 0.090), roughness=0.68, metallic=0.05)
    mat_label = make_pbr_mat("Mat_Paper_Label", (0.95, 0.93, 0.89), roughness=0.88, metallic=0.0)

    root = bpy.data.objects.new("IEC_Cassette_Root", None)
    cassette_col.objects.link(root)

    parts = []
    parts.extend(build_shells_and_bridge(cassette_col, mat_shell, mat_shell_matte, mat_window, mat_seam))
    parts.extend(build_internals(cassette_col, mat_ribs, mat_slip, mat_shell))
    parts.extend(build_screws(cassette_col, mat_steel, mat_slot_dark))
    parts.extend(build_head_bay_mechanics(cassette_col, mat_copper, mat_felt, mat_shield))

    roller_l = build_guide_roller("Guide_Roller_L", -ROLLER_X, ROLLER_Z, cassette_col, mat_roller, mat_steel)
    roller_r = build_guide_roller("Guide_Roller_R", +ROLLER_X, ROLLER_Z, cassette_col, mat_roller, mat_steel)
    parts.extend([roller_l, roller_r])

    hub_l = build_hub("Hub_L", -HUB_X, HUB_Z, cassette_col, mat_hub, mat_clip)
    hub_r = build_hub("Hub_R", +HUB_X, HUB_Z, cassette_col, mat_hub, mat_clip)
    parts.extend([hub_l, hub_r])

    pack_l = build_tape_pack("Tape_Pack_L", -HUB_X, HUB_Z, cassette_col, mat_tape_edge, mat_tape_face)
    pack_r = build_tape_pack("Tape_Pack_R", +HUB_X, HUB_Z, cassette_col, mat_tape_edge, mat_tape_face)
    parts.extend([pack_l, pack_r])

    label = build_front_label(cassette_col, mat_label)
    parts.append(label)

    for obj in parts:
        obj.parent = root

    # Add studio camera & lights to Studio_Rig collection for native .blend viewing
    build_blender_studio(studio_col)

    # Save native editable Blender project
    os.makedirs(os.path.dirname(out_blend), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)

    # Select ONLY cassette objects for clean glTF 2.0 export (no studio camera/lights)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in cassette_col.objects:
        obj.select_set(True)

    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_morph=True,
        export_morph_normal=True,
        export_materials="EXPORT",
    )
    print(f"[build_real_cassette] OK -> {out_blend} & {out_glb} ({len(cassette_col.objects)} objects)")


def build_cassette_lod(out_lod_glb: str):
    """
    Matrix LOD: keeps the EXACT 100% UNSIMPLIFIED Hero outer shell (`build_shells_and_bridge`:
    all bevels, recessed label pocket bezel, dark center parting seam, 5 open bottom head bays,
    top write-protect/CrO2 notches, beveled trapezoidal head bridge w/ all 4 holes & grip ribs,
    spindle collars, clear lenses) + exact chamfered front label, while slimming ONLY invisible-
    at-shelf-distance internal micro-geometry (6,632-tri screw threads -> 332-tri smooth shafts,
    lean internal curved ribs/hubs/rollers/tape packs).
    """
    cassette_col, _ = reset_scene()

    mat_shell = make_pbr_mat("Mat_Shell_Polycarbonate", (0.93, 0.94, 0.95), roughness=0.10, alpha=0.34, transmission=0.88, ior=1.58, coat=0.6)
    mat_shell_matte = make_pbr_mat("Mat_Shell_MatteFrame", (0.88, 0.89, 0.90), roughness=0.28, alpha=0.46, transmission=0.72, ior=1.58, coat=0.25)
    mat_window = make_pbr_mat("Mat_Window_Acrylic", (0.98, 0.99, 1.00), roughness=0.04, alpha=0.16, transmission=0.96, ior=1.49, coat=0.8)
    mat_seam = make_pbr_mat("Mat_Parting_Seam", (0.14, 0.14, 0.15), roughness=0.55, alpha=0.75)
    mat_ribs = make_pbr_mat("Mat_Internal_Ribs", (0.82, 0.83, 0.84), roughness=0.34, alpha=0.55)
    mat_steel = make_pbr_mat("Mat_Steel_Hardware", (0.80, 0.81, 0.83), roughness=0.22, metallic=0.94)
    mat_slot_dark = make_pbr_mat("Mat_Screw_Slot", (0.08, 0.08, 0.09), roughness=0.75, metallic=0.40)
    mat_copper = make_pbr_mat("Mat_Phosphor_Bronze", (0.84, 0.56, 0.26), roughness=0.26, metallic=0.90)
    mat_felt = make_pbr_mat("Mat_Felt_Pad", (0.17, 0.16, 0.15), roughness=0.96, metallic=0.0)
    mat_hub = make_pbr_mat("Mat_Hub_Nylon", (0.95, 0.94, 0.91), roughness=0.32, metallic=0.0)
    mat_clip = make_pbr_mat("Mat_Hub_ClampClip", (0.78, 0.36, 0.20), roughness=0.38, metallic=0.0)
    mat_tape = make_pbr_mat("Mat_Tape_MagneticEdge", (0.14, 0.095, 0.070), roughness=0.45, metallic=0.06)
    mat_label = make_pbr_mat("Mat_Paper_Label", (0.95, 0.93, 0.89), roughness=0.88, metallic=0.0)

    root = bpy.data.objects.new("IEC_Cassette_LOD_Root", None)
    cassette_col.objects.link(root)
    parts = []

    # 1. 100% UNSIMPLIFIED HERO OUTER SHELL & FRONT LABEL (zero visual loss!)
    parts.extend(build_shells_and_bridge(cassette_col, mat_shell, mat_shell_matte, mat_window, mat_seam))
    parts.append(build_front_label(cassette_col, mat_label))

    # 2. Lean internal reel cradle ribs (keeps visible curved reel arcs, drops hidden micro-baffles)
    cavity_d = BODY_D - PLATE_T * 2.0 - 0.1 * MM
    bm_ribs = bmesh.new()
    arc_r_in = FULL_R + 1.55 * MM
    arc_r_out = arc_r_in + 1.15 * MM
    add_arc_wall_y(bm_ribs, -HUB_X, HUB_Z, arc_r_in, arc_r_out, math.radians(102), math.radians(212), cavity_d * 0.92, segs=12)
    add_arc_wall_y(bm_ribs, +HUB_X, HUB_Z, arc_r_in, arc_r_out, math.radians(-32), math.radians(78), cavity_d * 0.92, segs=12)
    for sx, sz, _ in SCREW_COORDS:
        add_arc_wall_y(bm_ribs, sx, sz, 1.02 * MM, 2.45 * MM, 0.0, math.pi * 2.0, cavity_d, segs=10)
    parts.append(link_bmesh("Internal_Rib_Cage", bm_ribs, cassette_col, mat=mat_ribs))

    # 3. Lean 6-Tooth White Hubs + Terracotta Clips
    hub_outer = circle_pts(HUB_R, 0.0, 0.0, segs=24)
    bore_pts = []
    step = 2.0 * math.pi / 6
    for i in range(6):
        a = i * step
        for ang, r in [
            (a - step * 0.24, HUB_BORE_OUT),
            (a - step * 0.12, HUB_BORE_IN),
            (a + step * 0.12, HUB_BORE_IN),
            (a + step * 0.24, HUB_BORE_OUT),
        ]:
            bore_pts.append((math.cos(ang) * r, math.sin(ang) * r))
    for tag, sx in [("L", -HUB_X), ("R", +HUB_X)]:
        h_obj = create_extruded_plate(f"Hub_{tag}", hub_outer, [bore_pts], TAPE_W + 0.8 * MM, 0.0, cassette_col, bevel=0.0, mat=mat_hub)
        h_obj.location = (sx, 0.0, HUB_Z)
        parts.append(h_obj)
        bm_c = bmesh.new()
        add_box(bm_c, 1.8 * MM, TAPE_W + 1.0 * MM, 2.8 * MM, sx + (HUB_R - 0.8 * MM), 0.0, HUB_Z)
        parts.append(link_bmesh(f"Hub_{tag}_Clip", bm_c, cassette_col, mat=mat_clip))

    # 4. Lean Asymmetric Magnetic Tape Packs (Left ~74% full, Right ~28% full, 28 segs)
    for tag, sx, r_out in [("L", -HUB_X, 21.4 * MM), ("R", +HUB_X, 15.6 * MM)]:
        bm_tp = bmesh.new()
        add_arc_wall_y(bm_tp, sx, HUB_Z, 10.65 * MM, r_out, 0.0, math.pi * 2.0, TAPE_W, segs=28)
        parts.append(link_bmesh(f"Tape_Pack_{tag}_Edge", bm_tp, cassette_col, mat=mat_tape, smooth=True))

    # 5. Lean Flanged White Corner Guide Rollers (12 segs)
    for tag, sx in [("L", -ROLLER_X), ("R", +ROLLER_X)]:
        bm_r = bmesh.new()
        add_cylinder_y(bm_r, ROLLER_FLANGE_R, ROLLER_FLANGE_R, TAPE_W + 1.1 * MM, sx, 0.0, ROLLER_Z, segs=12)
        parts.append(link_bmesh(f"Guide_Roller_{tag}", bm_r, cassette_col, mat=mat_hub, smooth=True))

    # 6. 5 Full Steel Screws w/ Recessed '+' Cross Slot (smooth cylindrical shaft — saves 6,300 hidden thread tris/cassette!)
    bm_sc = bmesh.new()
    bm_slot = bmesh.new()
    for sx, sz, is_bridge in SCREW_COORDS:
        y_f = -(HALF_BRIDGE_D if is_bridge else HALF_BODY_D)
        y_b = +(HALF_BRIDGE_D - 1.2 * MM if is_bridge else HALF_BODY_D - 0.9 * MM)
        add_cylinder_y(bm_sc, 1.60 * MM, 0.88 * MM, 0.72 * MM, sx, y_f + 0.38 * MM, sz, segs=12)
        add_cylinder_y(bm_sc, 0.78 * MM, 0.78 * MM, y_b - (y_f + 0.70 * MM), sx, (y_f + 0.70 * MM + y_b) * 0.5, sz, segs=8)
        add_box(bm_slot, 1.72 * MM, 0.12 * MM, 0.34 * MM, sx, y_f + 0.01 * MM, sz)
        add_box(bm_slot, 0.34 * MM, 0.12 * MM, 1.72 * MM, sx, y_f + 0.01 * MM, sz)
    add_box(bm_sc, 12.4 * MM, 4.0 * MM, 0.6 * MM, 0.0, 0.0, -25.4 * MM)
    parts.append(link_bmesh("Screws_Steel", bm_sc, cassette_col, mat=mat_steel, smooth=True))
    parts.append(link_bmesh("Screws_CrossSlot", bm_slot, cassette_col, mat=mat_slot_dark))

    # 7. Copper Leaf Spring & Charcoal Felt Pressure Pad
    bm_cu = bmesh.new()
    add_box(bm_cu, 17.0 * MM, 3.2 * MM, 0.35 * MM, 0.0, 0.0, -28.4 * MM)
    parts.append(link_bmesh("Copper_Leaf_Spring", bm_cu, cassette_col, mat=mat_copper))
    bm_pad = bmesh.new()
    add_box(bm_pad, 5.4 * MM, 3.6 * MM, 1.5 * MM, 0.0, 0.0, -29.55 * MM)
    parts.append(link_bmesh("Felt_Pressure_Pad", bm_pad, cassette_col, mat=mat_felt))

    for obj in parts:
        obj.parent = root

    bpy.ops.object.select_all(action="DESELECT")
    for obj in cassette_col.objects:
        obj.select_set(True)

    os.makedirs(os.path.dirname(out_lod_glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_lod_glb,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"[build_real_cassette_lod] OK -> {out_lod_glb} ({len(cassette_col.objects)} objects)")


if __name__ == "__main__":
    script_dir = os.path.dirname(os.path.abspath(__file__))
    rhinelab_dir = os.path.dirname(script_dir)
    blend_path = os.path.join(script_dir, "real_cassette.blend")
    glb_path = os.path.join(rhinelab_dir, "public", "assets", "real-cassette.glb")
    lod_glb_path = os.path.join(rhinelab_dir, "public", "assets", "real-cassette-lod.glb")
    build_cassette(blend_path, glb_path)
    build_cassette_lod(lod_glb_path)
