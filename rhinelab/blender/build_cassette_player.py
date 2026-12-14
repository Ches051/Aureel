"""
Aureel Slab-01 — Original Horizontal Stepped Bauhaus Cassette Player (Blender 5.x bpy)
======================================================================================
Original Modern Minimalist Architectural Design (zero visual infringement, zero round
buttons or circular dials, all 4 planar keys 100% flush & unpressed in neutral state):
  - Crisp Horizontal Stepped Architectural Monolith (140.6 W x 84.0 H x 24.6 D mm)
    with sharp Bauhaus corner radii (R = 2.4 mm outer / R = 1.6 mm window aperture)
  - Left 79% (111.2 x 84.0 mm) — Floating Warm-Alabaster Matte Ceramic-Anodized Gallery
    Door stepped +1.8 mm proud, framing a flush diamond-beveled optical PMMA acrylic
    window (103.6 x 66.2 x 2.4 mm) with 100% unobstructed view of our real cassette
  - Right 21% (29.4 x 84.0 mm) — Stepped-Back Satin Brushed Silver Aluminum Wing
    housing a vertical stack of 4 flush flat rectangular mechanical keys (PLAY, REW, FF,
    STOP/EJECT — all 100% level/unpressed at rest with 1.0 mm hairline shadow seams &
    minimalist micro-glowing geometric glyphs), framed inside a continuous 3.6 mm silver
    perimeter lip
  - Top-right flush linear CNC volume slider; right-flank 3.5mm jack, USB-C & pinhole LED;
    pure uninterrupted left flank
  - Exact 1:1 IEC 60094 Fitment against `rhinelab/blender/real_cassette.blend` (MM=0.02):
      * Cassette_Seat_Anchor at world origin (0, 0, 0) -> zero scaling or translation!
      * Interleaved 6-tooth CNC drive spindles at (+/-21.25, +3.4) mm
      * Capstans (+/-18.5, -24.4) mm, guide pins (+/-27.2, -26.4) mm, Permalloy head,
        matte rubber pinch roller, and hinged left gallery door (Door_Pivot) swinging 0->35 deg.

All PBR materials use real 2K CC0 scanned maps (ambientCG Metal032, Metal049A, Plastic013A
+ Poly Haven metal_plate_02 + studio_small_09_2k.hdr).
"""

import json
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

# ---------------------------------------------------------------------------
# Metric Constants (exact 1:1 match with build_real_cassette.py)
# ---------------------------------------------------------------------------
MM = 0.02  # 50 mm = 1.0 Blender/Three.js unit

# Existing IEC 60094 cassette constants (seated at exact world origin 0, 0, 0)
CAS_W = 100.4 * MM
CAS_H = 63.8 * MM
HUB_X = 21.25 * MM
HUB_Z = 3.4 * MM
CAPSTAN_X = 18.5 * MM
CAPSTAN_Z = -24.4 * MM
GUIDE_X = 27.2 * MM
GUIDE_Z = -26.4 * MM

# Overall Horizontal Stepped Bauhaus Monolith (140.6 W x 84.0 H x 24.6 D mm)
BODY_X_MIN = -55.6 * MM
BODY_X_MAX = +85.0 * MM
BODY_W = BODY_X_MAX - BODY_X_MIN           # 140.6 mm
BODY_CX = (BODY_X_MIN + BODY_X_MAX) * 0.5  # +14.7 mm
BODY_H = 84.0 * MM                         # z in [-42.0, +42.0] mm
BODY_CZ = 0.0
OUTER_R = 2.4 * MM                         # Crisp architectural small corner radius!

# Depth Planes (Y: -Y = front facing viewer, +Y = rear)
BODY_Y_REAR = 14.6 * MM
BAY_Y_BACK = 6.1 * MM          # 0.74 mm clear behind real cassette rear (+5.36 mm)
BAY_Y_FRONT = -6.1 * MM        # 0.74 mm clear in front of real cassette front (-5.36 mm)
WING_Y_FRONT = -8.2 * MM       # Right brushed-silver key wing front face (flush keys!)

# Left Floating Warm-Alabaster Door Block (centered squarely on cassette x=0, z=0!)
DOOR_W = 111.2 * MM            # x in [-55.6, +55.6] mm
DOOR_H = 84.0 * MM             # z in [-42.0, +42.0] mm (full height!)
DOOR_Y_FRONT = -10.0 * MM      # Stepped +1.8 mm proud over right silver wing!
DOOR_Y_BACK = -6.1 * MM
DOOR_PIVOT_Z = -41.5 * MM      # Front-bottom hinge line -> zero tabletop dip on 0 -> 35 deg swing!
DOOR_PIVOT_Y = -9.4 * MM

# Crystal Optical PMMA Acrylic Window (centered on cassette 0, 0)
BAY_W = 102.4 * MM             # 1.0 mm clearance per side around 100.4 mm cassette
BAY_H = 65.6 * MM              # 0.9 mm clearance top/bottom around 63.8 mm cassette
WIN_W = 103.8 * MM             # Tight crisp rectangular aperture showing 100% of cassette!
WIN_H = 66.4 * MM
WIN_R = 1.6 * MM               # Sharp architectural inner window corner radius
ACRYLIC_Y_FRONT = -9.95 * MM   # Flush optical crystal surface
ACRYLIC_Y_BACK = -7.55 * MM    # 2.40 mm thick -> 2.19 mm clear in front of cassette (-5.36 mm)!

# Right Stepped Brushed-Silver Key Wing (x in [+55.6, +85.0] mm)
SPLIT_X = 55.6 * MM
WING_X_MIN = SPLIT_X
WING_X_MAX = BODY_X_MAX
KEY_POCKET_X_MIN = SPLIT_X + 1.1 * MM      # +56.7 mm (1.1 mm crisp vertical shadow reveal!)
KEY_POCKET_X_MAX = BODY_X_MAX - 3.6 * MM   # +81.4 mm (3.6 mm crisp right brushed-silver lip!)
KEY_POCKET_W = KEY_POCKET_X_MAX - KEY_POCKET_X_MIN  # 24.7 mm
KEY_POCKET_CX = (KEY_POCKET_X_MIN + KEY_POCKET_X_MAX) * 0.5  # +69.05 mm
KEY_POCKET_H = 76.8 * MM                   # z in [-38.4, +38.4] mm (3.6 mm top/bottom lip!)

SCRIPT_DIR = r"D:\播放器 - 副本\rhinelab\blender"
TEX_DIR = os.path.join(SCRIPT_DIR, "textures", "cassette_player")
MANIFEST_PATH = os.path.join(TEX_DIR, "manifest.json")
REAL_CASSETTE_BLEND = os.path.join(SCRIPT_DIR, "real_cassette.blend")
OUT_BLEND = os.path.join(SCRIPT_DIR, "aureel_cassette_player.blend")
OUT_GLB = r"D:\播放器 - 副本\rhinelab\public\assets\aureel-cassette-player.glb"


# ---------------------------------------------------------------------------
# Safe Live-Scene Cleaner (keeps live Blender MCP addon alive!)
# ---------------------------------------------------------------------------
def clear_scene_preserve_addons():
    scene = bpy.context.scene
    for col in list(scene.collection.children):
        scene.collection.children.unlink(col)
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)
    for light in list(bpy.data.lights):
        bpy.data.lights.remove(light)
    for cam in list(bpy.data.cameras):
        bpy.data.cameras.remove(cam)
    for world in list(bpy.data.worlds):
        if world != scene.world:
            bpy.data.worlds.remove(world)


# ---------------------------------------------------------------------------
# UV & BMesh Geometry Helpers
# ---------------------------------------------------------------------------
def apply_box_uv(bm, scale_mm=90.0):
    uv_layer = bm.loops.layers.uv.verify()
    inv = 1.0 / (scale_mm * MM)
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if ay >= ax and ay >= az:
                u, v = co.x * inv, co.z * inv
            elif az >= ax and az >= ay:
                u, v = co.x * inv, co.y * inv
            else:
                u, v = co.y * inv, co.z * inv
            loop[uv_layer].uv = (u + 0.5, v + 0.5)


def link_bmesh(name, bm, col, mat=None, smooth=False, uv_scale_mm=90.0, bevel_w=0.0, bevel_segs=3):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel_w > 0.0 and len(bm.edges) > 0:
        sharp_edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(22.0)]
        if sharp_edges:
            bmesh.ops.bevel(
                bm,
                geom=sharp_edges,
                offset=bevel_w,
                segments=bevel_segs,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    apply_box_uv(bm, scale_mm=uv_scale_mm)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    if bevel_w > 0.0 and smooth:
        try:
            mod = obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
            mod.keep_sharp = True
        except Exception:
            pass
    return obj


def rounded_rect_2d(w, h, r, cx=0.0, cz=0.0, segs=8):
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


def asym_rounded_rect_2d(w, h, r_left, r_right, cx=0.0, cz=0.0, segs=8):
    """Crisp left/right corner radii so left door has R=2.4mm on left edge & sharp R=0.8mm at central seam!"""
    hw, hh = w * 0.5, h * 0.5
    rl = min(r_left, w * 0.45, h * 0.45)
    rr = min(r_right, w * 0.45, h * 0.45)
    corners = [
        (cx + hw - rr, cz - hh + rr, -math.pi * 0.5, 0.0, rr),
        (cx + hw - rr, cz + hh - rr, 0.0, math.pi * 0.5, rr),
        (cx - hw + rl, cz + hh - rl, math.pi * 0.5, math.pi, rl),
        (cx - hw + rl, cz - hh + rl, math.pi, math.pi * 1.5, rl),
    ]
    pts = []
    for ox, oz, a0, a1, r in corners:
        for i in range(segs + 1):
            a = a0 + (a1 - a0) * (i / segs)
            pts.append((ox + math.cos(a) * r, oz + math.sin(a) * r))
    return pts


def add_extruded_frame_y(bm, outer_pts, inner_pts, y0, y1):
    n = len(outer_pts)
    assert len(inner_pts) == n
    o_f = [bm.verts.new((x, y0, z)) for (x, z) in outer_pts]
    o_b = [bm.verts.new((x, y1, z)) for (x, z) in outer_pts]
    i_f = [bm.verts.new((x, y0, z)) for (x, z) in inner_pts]
    i_b = [bm.verts.new((x, y1, z)) for (x, z) in inner_pts]
    for k in range(n):
        kn = (k + 1) % n
        bm.faces.new((o_f[k], o_f[kn], i_f[kn], i_f[k]))
        bm.faces.new((i_b[k], i_b[kn], o_b[kn], o_b[k]))
        bm.faces.new((o_b[k], o_b[kn], o_f[kn], o_f[k]))
        bm.faces.new((i_f[k], i_f[kn], i_b[kn], i_b[k]))


def add_slab_from_pts_y(bm, pts, y0, y1):
    vf = [bm.verts.new((x, y0, z)) for (x, z) in pts]
    vb = [bm.verts.new((x, y1, z)) for (x, z) in pts]
    n = len(pts)
    bm.faces.new(vf)
    bm.faces.new(list(reversed(vb)))
    for k in range(n):
        kn = (k + 1) % n
        bm.faces.new((vb[k], vb[kn], vf[kn], vf[k]))


def add_rounded_slab_y(bm, w, h, r, y0, y1, cx=0.0, cz=0.0, segs=8):
    add_slab_from_pts_y(bm, rounded_rect_2d(w, h, r, cx, cz, segs), y0, y1)


def add_box(bm, sx, sy, sz, cx=0.0, cy=0.0, cz=0.0):
    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def add_cylinder_y(bm, r1, r2, depth, cx, cy, cz, segs=32):
    rot = Matrix.Rotation(math.pi * 0.5, 4, "X")
    mat = Matrix.Translation((cx, cy, cz)) @ rot
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r1,
        radius2=r2,
        depth=depth,
        matrix=mat,
    )


def add_cylinder_x(bm, r1, r2, depth, cx, cy, cz, segs=28):
    rot = Matrix.Rotation(math.pi * 0.5, 4, "Y")
    mat = Matrix.Translation((cx, cy, cz)) @ rot
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r1,
        radius2=r2,
        depth=depth,
        matrix=mat,
    )


def add_tri_y(bm, cx, cz, y0, y1, size, pointing_right=True):
    s = size * 0.5
    if pointing_right:
        pts = [(cx - s * 0.72, cz - s * 0.88), (cx + s * 0.96, cz), (cx - s * 0.72, cz + s * 0.88)]
    else:
        pts = [(cx + s * 0.72, cz - s * 0.88), (cx - s * 0.96, cz), (cx + s * 0.72, cz + s * 0.88)]
    vf = [bm.verts.new((x, y0, z)) for (x, z) in pts]
    vb = [bm.verts.new((x, y1, z)) for (x, z) in pts]
    bm.faces.new(vf)
    bm.faces.new(list(reversed(vb)))
    for i in range(3):
        j = (i + 1) % 3
        bm.faces.new((vb[i], vb[j], vf[j], vf[i]))


# ---------------------------------------------------------------------------
# Real Scanned 2K CC0 PBR Material Library
# ---------------------------------------------------------------------------
def load_img_cached(path, colorspace="sRGB"):
    if not path or not os.path.isfile(path):
        return None
    norm = os.path.normpath(path)
    for img in bpy.data.images:
        if os.path.normpath(bpy.path.abspath(img.filepath)) == norm:
            return img
    img = bpy.data.images.load(norm)
    if colorspace:
        try:
            img.colorspace_settings.name = colorspace
        except Exception:
            pass
    return img


def set_input(bsdf, names, val):
    if isinstance(names, str):
        names = [names]
    for nm in names:
        if nm in bsdf.inputs:
            bsdf.inputs[nm].default_value = val
            return bsdf.inputs[nm]
    return None


def make_pbr_mat(
    name,
    maps,
    tint_rgb,
    tint_mix=0.72,
    rough_min=0.20,
    rough_max=0.34,
    metallic=0.92,
    normal_strength=0.12,
    uv_scale=(1.4, 1.4, 1.4),
    anisotropic=0.0,
    coat=0.0,
    coat_rough=0.10,
):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = uv_scale
    nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

    img_col = load_img_cached(maps.get("color"), "sRGB")
    if img_col:
        tex_c = nt.nodes.new("ShaderNodeTexImage")
        tex_c.image = img_col
        nt.links.new(mapping.outputs["Vector"], tex_c.inputs["Vector"])
        mix_c = nt.nodes.new("ShaderNodeMix")
        mix_c.data_type = "RGBA"
        mix_c.blend_type = "MIX"
        mix_c.inputs[0].default_value = tint_mix
        rgba_ins = [inp for inp in mix_c.inputs if inp.type == "RGBA"]
        rgba_out = next(out for out in mix_c.outputs if out.type == "RGBA")
        rgba_ins[1].default_value = (*tint_rgb, 1.0)
        nt.links.new(tex_c.outputs["Color"], rgba_ins[0])
        nt.links.new(rgba_out, bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*tint_rgb, 1.0)

    set_input(bsdf, ["Metallic"], metallic)

    img_r = load_img_cached(maps.get("roughness"), "Non-Color")
    if img_r:
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = img_r
        nt.links.new(mapping.outputs["Vector"], tex_r.inputs["Vector"])
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.clamp = True
        mr.inputs["From Min"].default_value = 0.0
        mr.inputs["From Max"].default_value = 1.0
        mr.inputs["To Min"].default_value = rough_min
        mr.inputs["To Max"].default_value = rough_max
        nt.links.new(tex_r.outputs["Color"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])
    else:
        set_input(bsdf, ["Roughness"], (rough_min + rough_max) * 0.5)

    img_n = load_img_cached(maps.get("normal"), "Non-Color")
    if img_n and normal_strength > 0.0:
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = img_n
        nt.links.new(mapping.outputs["Vector"], tex_n.inputs["Vector"])
        nrm = nt.nodes.new("ShaderNodeNormalMap")
        nrm.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_n.outputs["Color"], nrm.inputs["Color"])
        nt.links.new(nrm.outputs["Normal"], bsdf.inputs["Normal"])

    if anisotropic > 0.0:
        set_input(bsdf, ["Anisotropic"], anisotropic)
    if coat > 0.0:
        set_input(bsdf, ["Coat Weight", "Clearcoat"], coat)
        set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], coat_rough)

    return mat


def make_optical_acrylic_mat(name, micro_maps):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    bsdf.inputs["Base Color"].default_value = (0.988, 0.994, 1.0, 1.0)
    set_input(bsdf, ["Metallic"], 0.0)
    set_input(bsdf, ["IOR"], 1.492)
    set_input(bsdf, ["Transmission Weight", "Transmission"], 0.978)
    set_input(bsdf, ["Coat Weight", "Clearcoat"], 0.42)
    set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.010)
    set_input(bsdf, ["Specular IOR Level", "Specular"], 0.56)

    img_r = load_img_cached(micro_maps.get("roughness"), "Non-Color")
    if img_r:
        tex_coord = nt.nodes.new("ShaderNodeTexCoord")
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (1.6, 1.6, 1.6)
        nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = img_r
        nt.links.new(mapping.outputs["Vector"], tex_r.inputs["Vector"])
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.clamp = True
        mr.inputs["From Min"].default_value = 0.0
        mr.inputs["From Max"].default_value = 1.0
        mr.inputs["To Min"].default_value = 0.005
        mr.inputs["To Max"].default_value = 0.018
        nt.links.new(tex_r.outputs["Color"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])
    else:
        set_input(bsdf, ["Roughness"], 0.012)

    try:
        mat.use_raytrace_refraction = True
    except Exception:
        pass
    # Architectural optical-acrylic shadow bypass: lets real studio key light pass cleanly
    # into the cassette bay while keeping 100% physical Fresnel reflection & refraction!
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
    if out:
        lp = nt.nodes.new("ShaderNodeLightPath")
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        tr.inputs["Color"].default_value = (0.97, 0.98, 0.99, 1.0)
        mx = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(lp.outputs["Is Shadow Ray"], mx.inputs["Fac"])
        nt.links.new(bsdf.outputs["BSDF"], mx.inputs[1])
        nt.links.new(tr.outputs["BSDF"], mx.inputs[2])
        nt.links.new(mx.outputs["Shader"], out.inputs["Surface"])
    return mat


def make_emissive_mat(name, color_rgb=(1.0, 0.72, 0.34), strength=2.6):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color_rgb, 1.0)
    set_input(bsdf, ["Roughness"], 0.22)
    set_input(bsdf, ["Emission Color", "Emission"], (*color_rgb, 1.0))
    set_input(bsdf, ["Emission Strength"], strength)
    return mat


def build_materials(manifest):
    m = manifest.get("materials", {})
    brushed = m.get("brushed_metal", {})            # ambientCG Metal032 (2K satin brushed aluminum)
    polished = m.get("anodized_metal", {})          # ambientCG Metal049A (2K micro-hairline steel)
    ceramic_grain = m.get("matte_rubber", {})       # ambientCG Plastic013A (2K micro-pebbled ceramic/elastomer)
    dark_plate = m.get("polyhaven_dark_metal", {})  # Poly Haven metal_plate_02

    mats = {}
    # 1. Left Floating Warm-Alabaster Architectural Door Frame (#EEEDE9 fine matte ceramic-anodized)
    mats["alabaster_door"] = make_pbr_mat(
        "Mat_Slab_Alabaster_Matte",
        ceramic_grain,
        tint_rgb=(0.915, 0.908, 0.892),
        tint_mix=0.86,
        rough_min=0.28,
        rough_max=0.40,
        metallic=0.06,
        normal_strength=0.075,
        uv_scale=(3.2, 3.2, 3.2),
        coat=0.22,
        coat_rough=0.16,
    )
    # 2. Main Brushed Cool-Warm Silver Aluminum Unibody Chassis
    mats["silver_body"] = make_pbr_mat(
        "Mat_Slab_Brushed_Silver_Body",
        brushed,
        tint_rgb=(0.74, 0.75, 0.76),
        tint_mix=0.66,
        rough_min=0.21,
        rough_max=0.33,
        metallic=0.92,
        normal_strength=0.12,
        uv_scale=(1.5, 1.5, 1.5),
        anisotropic=0.32,
    )
    # 3. Flush Flat Rectangular Planar Keys (slightly brighter satin anodized aluminum for crisp planar separation!)
    mats["planar_key"] = make_pbr_mat(
        "Mat_Slab_Planar_Key_Aluminum",
        brushed,
        tint_rgb=(0.84, 0.845, 0.85),
        tint_mix=0.72,
        rough_min=0.18,
        rough_max=0.29,
        metallic=0.88,
        normal_strength=0.11,
        uv_scale=(2.0, 2.0, 2.0),
        anisotropic=0.36,
    )
    # 4. Warm Champagne-Amber Signature Accent (hidden actuator layer, spindle axles, 3.5mm jack rim)
    mats["amber_accent"] = make_pbr_mat(
        "Mat_Slab_Champagne_Amber",
        brushed,
        tint_rgb=(0.86, 0.62, 0.30),
        tint_mix=0.82,
        rough_min=0.18,
        rough_max=0.30,
        metallic=0.90,
        normal_strength=0.10,
        uv_scale=(2.2, 2.2, 2.2),
        anisotropic=0.30,
    )
    # 5. Deep Charcoal Satin Anodized Internal Bay & Key Shadow Pocket
    mats["dark_chassis"] = make_pbr_mat(
        "Mat_Slab_Dark_Anodized",
        dark_plate if dark_plate.get("roughness") else brushed,
        tint_rgb=(0.095, 0.102, 0.115),
        tint_mix=0.84,
        rough_min=0.34,
        rough_max=0.48,
        metallic=0.84,
        normal_strength=0.10,
        uv_scale=(1.8, 1.8, 1.8),
    )
    # 6. Mirror-Polished Steel (Permalloy head, capstans, guide pins, pocket rails, hinges, micro-screws)
    mats["chrome_steel"] = make_pbr_mat(
        "Mat_Slab_Polished_Steel",
        polished,
        tint_rgb=(0.88, 0.89, 0.91),
        tint_mix=0.65,
        rough_min=0.04,
        rough_max=0.12,
        metallic=0.99,
        normal_strength=0.06,
        uv_scale=(2.4, 2.4, 2.4),
    )
    # 7. Matte Elastomer Rubber (window gasket, pinch roller, linear feet)
    mats["matte_rubber"] = make_pbr_mat(
        "Mat_Slab_Matte_Elastomer",
        ceramic_grain,
        tint_rgb=(0.06, 0.064, 0.070),
        tint_mix=0.88,
        rough_min=0.66,
        rough_max=0.82,
        metallic=0.0,
        normal_strength=0.20,
        uv_scale=(3.2, 3.2, 3.2),
    )
    # 8. Crystal Optical PMMA Acrylic Window
    mats["optical_acrylic"] = make_optical_acrylic_mat("Mat_Slab_Optical_Acrylic", polished)
    # 9. Restrained Micro-Glowing Warm-Amber Play Glyph & Clean Charcoal/Ice-Silver Secondary Glyphs
    mats["glyph_play_glow"] = make_emissive_mat("Mat_Slab_Glyph_WarmGold", (1.0, 0.72, 0.34), 2.4)
    mats["glyph_subtle"] = make_pbr_mat(
        "Mat_Slab_Glyph_Charcoal",
        brushed,
        tint_rgb=(0.14, 0.145, 0.155),
        tint_mix=0.92,
        rough_min=0.26,
        rough_max=0.36,
        metallic=0.35,
        normal_strength=0.04,
    )
    return mats


# ---------------------------------------------------------------------------
# Bright Minimalist Industrial Photography Studio (Poly Haven HDRI)
# ---------------------------------------------------------------------------
def setup_studio(studio_col, hdri_path):
    scene = bpy.context.scene
    try:
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 48
        scene.cycles.use_denoising = True
        scene.cycles.max_bounces = 10
        scene.cycles.transmission_bounces = 8
        scene.cycles.glossy_bounces = 6
        scene.cycles.transparent_max_bounces = 8
    except Exception:
        pass

    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = 0.22

    world = bpy.data.worlds.new("Aureel_Studio_World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.12
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    if hdri_path and os.path.isfile(hdri_path):
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = load_img_cached(hdri_path, None)
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(40.0))
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    else:
        bg.inputs["Color"].default_value = (0.80, 0.80, 0.81, 1.0)

    # Bright matte architectural tabletop
    bm_fl = bmesh.new()
    add_box(bm_fl, 560.0 * MM, 560.0 * MM, 2.0 * MM, BODY_CX, 40.0 * MM, -BODY_H * 0.5 - 1.2 * MM)
    mat_fl = bpy.data.materials.new("Mat_Studio_Tabletop")
    mat_fl.use_nodes = True
    bsdf_fl = next(n for n in mat_fl.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf_fl.inputs["Base Color"].default_value = (0.80, 0.795, 0.785, 1.0)
    set_input(bsdf_fl, ["Roughness"], 0.46)
    link_bmesh("Studio_Tabletop", bm_fl, studio_col, mat=mat_fl)

    # Overhead-left architectural key softbox
    ld = bpy.data.lights.new("Key_Softbox", type="AREA")
    ld.energy = 24.0
    ld.shape = "RECTANGLE"
    ld.size = 2.2
    ld.size_y = 1.1
    ld.color = (1.0, 0.985, 0.96)
    l_obj = bpy.data.objects.new("Key_Softbox", ld)
    l_obj.location = (-1.8, -3.0, 2.4)
    l_obj.rotation_euler = (math.radians(52), 0.0, math.radians(-30))
    studio_col.objects.link(l_obj)

    # Soft cool right fill
    ld2 = bpy.data.lights.new("Fill_Softbox", type="AREA")
    ld2.energy = 11.5
    ld2.shape = "RECTANGLE"
    ld2.size = 2.2
    ld2.size_y = 1.2
    ld2.color = (0.94, 0.97, 1.0)
    l2_obj = bpy.data.objects.new("Fill_Softbox", ld2)
    l2_obj.location = (2.8, -1.9, 1.0)
    l2_obj.rotation_euler = (math.radians(74), 0.0, math.radians(52))
    studio_col.objects.link(l2_obj)

    cam_data = bpy.data.cameras.new("Studio_Camera")
    cam_data.lens = 85.0
    cam_data.clip_start = 0.01
    cam_data.clip_end = 100.0
    cam = bpy.data.objects.new("Studio_Camera", cam_data)
    cam.location = (2.4, -5.2, 0.75)
    direction = Vector((BODY_CX, 0.0, 0.0)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    studio_col.objects.link(cam)
    scene.camera = cam


# ---------------------------------------------------------------------------
# Main Original Horizontal Stepped Bauhaus Builder (Aureel Slab-01)
# ---------------------------------------------------------------------------
def build_player():
    clear_scene_preserve_addons()
    deck_col = bpy.data.collections.new("Aureel_Cassette_Player")
    studio_col = bpy.data.collections.new("Studio_Rig")
    bpy.context.scene.collection.children.link(deck_col)
    bpy.context.scene.collection.children.link(studio_col)

    manifest = {}
    if os.path.isfile(MANIFEST_PATH):
        with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
            manifest = json.load(f)

    mats = build_materials(manifest)
    setup_studio(studio_col, manifest.get("hdri", {}).get("path"))

    root = bpy.data.objects.new("Aureel_Deck_Root", None)
    root.empty_display_type = "PLAIN_AXES"
    root.empty_display_size = 15.0 * MM
    deck_col.objects.link(root)

    # Exact 1:1 Cassette Seat Anchor at world origin (0, 0, 0)
    seat_anchor = bpy.data.objects.new("Cassette_Seat_Anchor", None)
    seat_anchor.empty_display_type = "ARROWS"
    seat_anchor.empty_display_size = 10.0 * MM
    seat_anchor.location = (0.0, 0.0, 0.0)
    seat_anchor.parent = root
    deck_col.objects.link(seat_anchor)

    # =========================================================================
    # 1. CRISP HORIZONTAL BRUSHED-SILVER UNIBODY CHASSIS (140.6 x 84.0 mm, R=2.4)
    # =========================================================================
    # 1a. Rear solid brushed-silver monoblock spanning full 140.6 x 84.0 mm (y = BAY_Y_BACK .. BODY_Y_REAR)
    bm_rear = bmesh.new()
    add_rounded_slab_y(bm_rear, BODY_W, BODY_H, OUTER_R, BAY_Y_BACK, BODY_Y_REAR, BODY_CX, BODY_CZ, segs=8)
    obj_rear = link_bmesh(
        "Deck_Body_RearMonoblock",
        bm_rear,
        deck_col,
        mat=mats["silver_body"],
        smooth=True,
        uv_scale_mm=90.0,
        bevel_w=0.95 * MM,
        bevel_segs=4,
    )
    obj_rear.parent = root

    # 1b. Left Cassette Bay Structural Aluminum Collar (y = BAY_Y_FRONT .. BAY_Y_BACK + 0.5 mm)
    # Sits strictly behind the floating warm-alabaster front door so the side profile shows crisp silver aluminum + alabaster lid!
    bm_left_core = bmesh.new()
    lc_out = asym_rounded_rect_2d(DOOR_W, BODY_H, OUTER_R, 0.4 * MM, 0.0, 0.0, segs=8)
    lc_in = rounded_rect_2d(BAY_W + 2.0 * MM, BAY_H + 2.0 * MM, 1.8 * MM, 0.0, 0.0, segs=8)
    add_extruded_frame_y(bm_left_core, lc_out, lc_in, BAY_Y_FRONT, BAY_Y_BACK + 0.5 * MM)
    obj_left_core = link_bmesh(
        "Deck_Body_LeftChassis",
        bm_left_core,
        deck_col,
        mat=mats["silver_body"],
        smooth=True,
        uv_scale_mm=90.0,
        bevel_w=0.55 * MM,
        bevel_segs=3,
    )
    obj_left_core.parent = root

    # 1c. Right Stepped-Back Brushed-Silver Key Wing Housing (x in [SPLIT_X, BODY_X_MAX], y in [WING_Y_FRONT, BAY_Y_BACK + 0.5])
    # Solid rear half + front perimeter cradle framing the 4 vertical planar keys with crisp 3.6 mm top/bottom/right lip!
    wing_w = BODY_X_MAX - SPLIT_X  # 29.4 mm
    wing_cx = (SPLIT_X + BODY_X_MAX) * 0.5
    bm_rback = bmesh.new()
    rb_pts = asym_rounded_rect_2d(wing_w + 0.6 * MM, BODY_H, 0.3 * MM, OUTER_R, wing_cx - 0.3 * MM, 0.0, segs=8)
    add_slab_from_pts_y(bm_rback, rb_pts, -2.6 * MM, BAY_Y_BACK + 0.5 * MM)
    obj_rback = link_bmesh(
        "Deck_RightWing_Core",
        bm_rback,
        deck_col,
        mat=mats["silver_body"],
        smooth=True,
        uv_scale_mm=85.0,
        bevel_w=0.65 * MM,
        bevel_segs=3,
    )
    obj_rback.parent = root

    # Right Wing Front C-Frame Perimeter Surround (top lip, bottom lip, right wall — open toward left seam so keys sit razor-clean!)
    bm_rcradle = bmesh.new()
    rc_out = asym_rounded_rect_2d(wing_w, BODY_H, 0.4 * MM, OUTER_R, wing_cx, 0.0, segs=8)
    rc_in = rounded_rect_2d(KEY_POCKET_W, KEY_POCKET_H, 0.8 * MM, KEY_POCKET_CX, 0.0, segs=8)
    add_extruded_frame_y(bm_rcradle, rc_out, rc_in, WING_Y_FRONT, -2.4 * MM)
    obj_rcradle = link_bmesh(
        "Deck_RightWing_KeyFrame",
        bm_rcradle,
        deck_col,
        mat=mats["silver_body"],
        smooth=True,
        uv_scale_mm=85.0,
        bevel_w=0.45 * MM,
        bevel_segs=3,
    )
    obj_rcradle.parent = root

    # Dark Anodized Recessed Shadow Backing inside Right Key Pocket
    bm_kp_floor = bmesh.new()
    add_box(bm_kp_floor, KEY_POCKET_W + 0.4 * MM, 1.0 * MM, KEY_POCKET_H + 0.4 * MM, KEY_POCKET_CX, -2.8 * MM, 0.0)
    obj_kp_floor = link_bmesh("Deck_KeyPocket_ShadowBacking", bm_kp_floor, deck_col, mat=mats["dark_chassis"], smooth=False)
    obj_kp_floor.parent = root

    # =========================================================================
    # 2. INTERNAL DARK ANODIZED CASSETTE BAY & REAL IEC 60094 MECHANISM
    # =========================================================================
    bm_bay = bmesh.new()
    add_rounded_slab_y(bm_bay, BAY_W + 4.0 * MM, BAY_H + 4.0 * MM, 1.8 * MM, BAY_Y_BACK, BAY_Y_BACK + 1.0 * MM, 0.0, 0.0, segs=8)
    in_out = rounded_rect_2d(BAY_W + 2.4 * MM, BAY_H + 2.4 * MM, 1.8 * MM, 0.0, 0.0, segs=8)
    in_in = rounded_rect_2d(BAY_W + 0.6 * MM, BAY_H + 0.6 * MM, 1.5 * MM, 0.0, 0.0, segs=8)
    add_extruded_frame_y(bm_bay, in_out, in_in, BAY_Y_FRONT - 0.1 * MM, BAY_Y_BACK + 0.2 * MM)
    obj_bay = link_bmesh("Deck_Bay_Backplate", bm_bay, deck_col, mat=mats["dark_chassis"], smooth=True, uv_scale_mm=70.0, bevel_w=0.18 * MM, bevel_segs=2)
    obj_bay.parent = root

    # Twin milled circular reel accents visible through smoked crystal cassette (strictly < HUB_X=21.25mm so 0 overlap!)
    bm_rings = bmesh.new()
    for sx in (-HUB_X, +HUB_X):
        r_out = [(sx + math.cos(a) * 19.6 * MM, HUB_Z + math.sin(a) * 19.6 * MM) for a in [i * math.tau / 48 for i in range(48)]]
        r_in = [(sx + math.cos(a) * 18.4 * MM, HUB_Z + math.sin(a) * 18.4 * MM) for a in [i * math.tau / 48 for i in range(48)]]
        add_extruded_frame_y(bm_rings, r_out, r_in, BAY_Y_BACK - 0.16 * MM, BAY_Y_BACK + 0.05 * MM)
        b_out = [(sx + math.cos(a) * 10.2 * MM, HUB_Z + math.sin(a) * 10.2 * MM) for a in [i * math.tau / 36 for i in range(36)]]
        b_in = [(sx + math.cos(a) * 6.8 * MM, HUB_Z + math.sin(a) * 6.8 * MM) for a in [i * math.tau / 36 for i in range(36)]]
        add_extruded_frame_y(bm_rings, b_out, b_in, BAY_Y_BACK - 0.65 * MM, BAY_Y_BACK + 0.05 * MM)
    obj_rings = link_bmesh("Deck_Bay_ReelRings", bm_rings, deck_col, mat=mats["planar_key"], smooth=True, bevel_w=0.12 * MM, bevel_segs=2)
    obj_rings.parent = root

    # Twin Interleaved 6-Tooth CNC Drive Spindles (offset 30 deg -> 0 collision with cassette hubs!)
    for tag, sx in [("L", -HUB_X), ("R", +HUB_X)]:
        sp_empty = bpy.data.objects.new(f"Deck_Spindle_{tag}", None)
        sp_empty.location = (sx, 0.0, HUB_Z)
        sp_empty.parent = root
        deck_col.objects.link(sp_empty)

        bm_sp = bmesh.new()
        add_cylinder_y(bm_sp, 4.45 * MM, 4.65 * MM, 8.8 * MM, 0.0, 1.7 * MM, 0.0, segs=36)
        add_cylinder_y(bm_sp, 2.8 * MM, 4.45 * MM, 1.2 * MM, 0.0, -3.2 * MM, 0.0, segs=36)
        for k in range(6):
            ang = math.radians(k * 60.0 + 30.0)
            bm_fin = bmesh.new()
            add_box(bm_fin, 2.2 * MM, 7.6 * MM, 1.35 * MM, 5.05 * MM, 1.3 * MM, 0.0)
            bmesh.ops.rotate(bm_fin, cent=(0.0, 0.0, 0.0), matrix=Matrix.Rotation(ang, 3, "Y"), verts=bm_fin.verts)
            vmap = {v.index: bm_sp.verts.new(v.co) for v in bm_fin.verts}
            for f in bm_fin.faces:
                bm_sp.faces.new([vmap[v.index] for v in f.verts])
            bm_fin.free()
        obj_sp = link_bmesh(f"Deck_Spindle_{tag}_Mesh", bm_sp, deck_col, mat=mats["planar_key"], smooth=True, uv_scale_mm=30.0, bevel_w=0.14 * MM, bevel_segs=2)
        obj_sp.parent = sp_empty

        bm_pin = bmesh.new()
        add_cylinder_y(bm_pin, 1.95 * MM, 2.05 * MM, 10.6 * MM, 0.0, 0.8 * MM, 0.0, segs=28)
        add_cylinder_y(bm_pin, 1.35 * MM, 1.95 * MM, 0.55 * MM, 0.0, -4.7 * MM, 0.0, segs=28)
        obj_pin = link_bmesh(f"Deck_Spindle_{tag}_Axle", bm_pin, deck_col, mat=mats["amber_accent"], smooth=True, uv_scale_mm=20.0, bevel_w=0.10 * MM, bevel_segs=2)
        obj_pin.parent = sp_empty

    # Capstans, Alignment Guide Pins, Permalloy Magnetic Head & Matte Rubber Pinch Roller
    bm_pins = bmesh.new()
    for sx in (-CAPSTAN_X, +CAPSTAN_X):
        add_cylinder_y(bm_pins, 1.58 * MM, 1.58 * MM, 9.4 * MM, sx, 1.4 * MM, CAPSTAN_Z, segs=24)
        add_cylinder_y(bm_pins, 1.05 * MM, 1.58 * MM, 0.65 * MM, sx, -3.6 * MM, CAPSTAN_Z, segs=24)
    for sx in (-GUIDE_X, +GUIDE_X):
        add_cylinder_y(bm_pins, 1.28 * MM, 1.28 * MM, 8.8 * MM, sx, 1.7 * MM, GUIDE_Z, segs=20)
        add_cylinder_y(bm_pins, 0.80 * MM, 1.28 * MM, 0.55 * MM, sx, -2.95 * MM, GUIDE_Z, segs=20)
    obj_pins = link_bmesh("Deck_Capstans_And_GuidePins", bm_pins, deck_col, mat=mats["chrome_steel"], smooth=True, uv_scale_mm=25.0)
    obj_pins.parent = root

    bm_head = bmesh.new()
    add_box(bm_head, 12.2 * MM, 7.2 * MM, 4.4 * MM, 0.0, 0.0, -34.5 * MM)
    add_box(bm_head, 6.2 * MM, 5.2 * MM, 1.0 * MM, 0.0, 0.0, -32.35 * MM)
    add_box(bm_head, 7.6 * MM, 6.2 * MM, 4.0 * MM, -16.0 * MM, 0.4 * MM, -34.4 * MM)
    obj_head = link_bmesh("Deck_Magnetic_Head", bm_head, deck_col, mat=mats["chrome_steel"], smooth=True, uv_scale_mm=30.0, bevel_w=0.30 * MM, bevel_segs=3)
    obj_head.parent = root

    bm_pr = bmesh.new()
    add_cylinder_y(bm_pr, 3.6 * MM, 3.6 * MM, 6.0 * MM, CAPSTAN_X + 2.2 * MM, 0.0, -35.4 * MM, segs=28)
    obj_pr = link_bmesh("Deck_Pinch_Roller", bm_pr, deck_col, mat=mats["matte_rubber"], smooth=True, uv_scale_mm=25.0, bevel_w=0.18 * MM, bevel_segs=2)
    obj_pr.parent = root

    bm_pr_hub = bmesh.new()
    add_cylinder_y(bm_pr_hub, 1.65 * MM, 1.65 * MM, 6.4 * MM, CAPSTAN_X + 2.2 * MM, 0.0, -35.4 * MM, segs=20)
    obj_pr_hub = link_bmesh("Deck_Pinch_Roller_Hub", bm_pr_hub, deck_col, mat=mats["planar_key"], smooth=True)
    obj_pr_hub.parent = root

    # =========================================================================
    # 3. LEFT FLOATING WARM-ALABASTER DOOR BLOCK & OPTICAL PMMA ACRYLIC WINDOW
    # =========================================================================
    door_pivot = bpy.data.objects.new("Door_Pivot", None)
    door_pivot.empty_display_type = "SINGLE_ARROW"
    door_pivot.empty_display_size = 12.0 * MM
    door_pivot.location = (0.0, DOOR_PIVOT_Y, DOOR_PIVOT_Z)
    door_pivot.parent = root
    deck_col.objects.link(door_pivot)

    def to_door(y_w, z_w):
        return (y_w - DOOR_PIVOT_Y, z_w - DOOR_PIVOT_Z)

    dy_f, dz_door = to_door(DOOR_Y_FRONT, 0.0)
    dy_b, dz_win = to_door(DOOR_Y_BACK, 0.0)

    # 3a. Crisp Matte Warm-Alabaster Architectural Door Slab (R=2.4mm left outer corners, crisp R=1.0mm right step edge!)
    bm_dframe = bmesh.new()
    df_out = asym_rounded_rect_2d(DOOR_W, DOOR_H, OUTER_R, 1.0 * MM, 0.0, dz_door, segs=8)
    df_in = rounded_rect_2d(WIN_W, WIN_H, WIN_R, 0.0, dz_win, segs=8)
    add_extruded_frame_y(bm_dframe, df_out, df_in, dy_f, dy_b)
    obj_dframe = link_bmesh(
        "Door_Alabaster_Slab",
        bm_dframe,
        deck_col,
        mat=mats["alabaster_door"],
        smooth=True,
        uv_scale_mm=85.0,
        bevel_w=0.45 * MM,
        bevel_segs=4,
    )
    obj_dframe.parent = door_pivot

    # Hairline Dark Elastomer Optical Window Seal Gasket
    bm_gasket = bmesh.new()
    gk_out = rounded_rect_2d(WIN_W + 0.3 * MM, WIN_H + 0.3 * MM, WIN_R + 0.1 * MM, 0.0, dz_win, segs=8)
    gk_in = rounded_rect_2d(WIN_W - 0.9 * MM, WIN_H - 0.9 * MM, WIN_R - 0.2 * MM, 0.0, dz_win, segs=8)
    ay_gf, _ = to_door(ACRYLIC_Y_FRONT + 0.35 * MM, 0.0)
    ay_gb, _ = to_door(ACRYLIC_Y_BACK + 0.20 * MM, 0.0)
    add_extruded_frame_y(bm_gasket, gk_out, gk_in, ay_gf, ay_gb)
    obj_gasket = link_bmesh("Door_Window_Gasket", bm_gasket, deck_col, mat=mats["matte_rubber"], smooth=True, bevel_w=0.10 * MM, bevel_segs=2)
    obj_gasket.parent = door_pivot

    # 3b. FLUSH DIAMOND-BEVELED CRYSTAL OPTICAL PMMA ACRYLIC WINDOW PANE (103.2 x 65.8 x 2.4 mm)
    bm_acrylic = bmesh.new()
    ay_f, _ = to_door(ACRYLIC_Y_FRONT, 0.0)
    ay_b, _ = to_door(ACRYLIC_Y_BACK, 0.0)
    add_rounded_slab_y(bm_acrylic, WIN_W - 0.6 * MM, WIN_H - 0.6 * MM, WIN_R - 0.15 * MM, ay_f, ay_b, 0.0, dz_win, segs=8)
    obj_acrylic = link_bmesh(
        "Window_Acrylic_Glass",
        bm_acrylic,
        deck_col,
        mat=mats["optical_acrylic"],
        smooth=True,
        uv_scale_mm=90.0,
        bevel_w=0.45 * MM,
        bevel_segs=4,
    )
    obj_acrylic.parent = door_pivot

    # 3c. Internal Polished-Steel Cassette Retaining Pocket Rails (cleanly outside cassette +/-50.2 mm!)
    bm_rails = bmesh.new()
    ry_mid, _ = to_door(-0.4 * MM, 0.0)
    ry_rear, _ = to_door(5.55 * MM, 0.0)
    for sign in (-1.0, 1.0):
        add_box(bm_rails, 0.85 * MM, 12.0 * MM, 50.0 * MM, sign * 51.35 * MM, ry_mid, dz_win)
        add_box(bm_rails, 3.0 * MM, 0.65 * MM, 36.0 * MM, sign * 50.0 * MM, ry_rear, dz_win + 4.0 * MM)
    obj_rails = link_bmesh("Door_Pocket_Rails", bm_rails, deck_col, mat=mats["chrome_steel"], smooth=True, bevel_w=0.14 * MM, bevel_segs=2)
    obj_rails.parent = door_pivot

    # 3d. Twin Precision Hinge Barrels tucked cleanly inside bottom hinge slot (strictly hidden from front face!)
    bm_hinges = bmesh.new()
    hy_in, _ = to_door(-6.8 * MM, 0.0)
    for sx in (-34.0 * MM, +34.0 * MM):
        add_cylinder_x(bm_hinges, 1.15 * MM, 1.15 * MM, 8.5 * MM, sx, hy_in, 0.5 * MM, segs=20)
    obj_hinges = link_bmesh("Door_Hinges", bm_hinges, deck_col, mat=mats["chrome_steel"], smooth=True)
    obj_hinges.parent = door_pivot

    # =========================================================================
    # 4. RIGHT-SIDE VERTICAL STACK OF 4 FLUSH FLAT RECTANGULAR PLANAR KEYS
    #    (100% LEVEL & UNPRESSED AT 0 DEG — ZERO ROUND BUTTONS OR DIALS!)
    # =========================================================================
    # Pocket height 76.8 mm -> 4 equal keys of height 18.2 mm with 1.0 mm precision shadow gaps!
    # Centers: +28.8, +9.6, -9.6, -28.8 mm (span [-37.9, +37.9] -> 0.5 mm top/bottom breathing reveal!)
    key_w = KEY_POCKET_W - 0.6 * MM   # 24.1 mm crisp flat planar keycap width
    key_h = 18.2 * MM                 # 18.2 mm crisp rectangular height
    key_d = 4.8 * MM                  # sits cleanly from y = WING_Y_FRONT (-8.2) back to -3.4 mm
    key_specs = [
        ("Btn_Play",      +28.8 * MM, mats["glyph_play_glow"], "play"),
        ("Btn_Rew",        +9.6 * MM, mats["glyph_subtle"],    "rew"),
        ("Btn_FF",         -9.6 * MM, mats["glyph_subtle"],    "ff"),
        ("Btn_StopEject", -28.8 * MM, mats["glyph_subtle"],    "stop"),
    ]
    for kname, kz, gmat, gkind in key_specs:
        # Independent pivot empty along left edge of key (ready for smooth depress/rock animation in Three.js!)
        kpiv = bpy.data.objects.new(f"{kname}_Pivot", None)
        kpiv.location = (KEY_POCKET_X_MIN + 0.3 * MM, WING_Y_FRONT + key_d * 0.5, kz)
        kpiv.rotation_euler = (0.0, 0.0, 0.0)  # STRICTLY 0 DEG LEVEL UNPRESSED!
        kpiv.parent = root
        deck_col.objects.link(kpiv)

        # Flat planar rectangular satin brushed aluminum keycap (local X spans 0 .. key_w)
        bm_k = bmesh.new()
        add_box(bm_k, key_w, key_d * 0.72, key_h, key_w * 0.5, -key_d * 0.14, 0.0)
        obj_k = link_bmesh(
            kname,
            bm_k,
            deck_col,
            mat=mats["planar_key"],
            smooth=True,
            uv_scale_mm=55.0,
            bevel_w=0.28 * MM,
            bevel_segs=3,
        )
        obj_k.parent = kpiv

        # Concealed warm champagne-amber mechanical actuator backing layer behind keycap
        # (completely flush & hidden from straight front at rest; subtly visible on press animation!)
        bm_act = bmesh.new()
        add_box(bm_act, key_w - 0.8 * MM, key_d * 0.32, key_h - 0.8 * MM, key_w * 0.5, +key_d * 0.34, 0.0)
        obj_act = link_bmesh(f"{kname}_Actuator", bm_act, deck_col, mat=mats["amber_accent"], smooth=True, bevel_w=0.14 * MM, bevel_segs=2)
        obj_act.parent = kpiv

        # Minimalist flush geometric micro-glyph centered on keycap front face
        bm_g = bmesh.new()
        gy0 = -key_d * 0.50 - 0.10 * MM
        gy1 = -key_d * 0.50 + 0.06 * MM
        gx_mid = key_w * 0.5
        if gkind == "play":
            add_tri_y(bm_g, gx_mid + 0.2 * MM, 0.0, gy0, gy1, 2.7 * MM, pointing_right=True)
        elif gkind == "rew":
            add_tri_y(bm_g, gx_mid - 1.05 * MM, 0.0, gy0, gy1, 1.9 * MM, pointing_right=False)
            add_tri_y(bm_g, gx_mid + 1.05 * MM, 0.0, gy0, gy1, 1.9 * MM, pointing_right=False)
        elif gkind == "ff":
            add_tri_y(bm_g, gx_mid - 1.05 * MM, 0.0, gy0, gy1, 1.9 * MM, pointing_right=True)
            add_tri_y(bm_g, gx_mid + 1.05 * MM, 0.0, gy0, gy1, 1.9 * MM, pointing_right=True)
        else:
            add_box(bm_g, 2.3 * MM, 0.16 * MM, 2.3 * MM, gx_mid, (gy0 + gy1) * 0.5, 0.0)
        obj_g = link_bmesh(f"{kname}_Glyph", bm_g, deck_col, mat=gmat, smooth=False)
        obj_g.parent = kpiv

    # =========================================================================
    # 5. TOP FLUSH LINEAR VOLUME SLIDER, RIGHT-FLANK I/O & BAUHAUS REAR
    # =========================================================================
    # 5a. Top-Right Flush Linear CNC Volume Slider Bar (zero circular wheels!)
    bm_vslot = bmesh.new()
    add_box(bm_vslot, 20.0 * MM, 3.2 * MM, 0.9 * MM, KEY_POCKET_CX, 4.2 * MM, BODY_H * 0.5 - 0.18 * MM)
    obj_vslot = link_bmesh("Deck_Top_VolumeSlot", bm_vslot, deck_col, mat=mats["dark_chassis"], smooth=True, bevel_w=0.28 * MM, bevel_segs=2)
    obj_vslot.parent = root

    bm_vbar = bmesh.new()
    add_box(bm_vbar, 6.2 * MM, 2.5 * MM, 1.3 * MM, KEY_POCKET_CX + 2.2 * MM, 4.2 * MM, BODY_H * 0.5 + 0.35 * MM)
    obj_vbar = link_bmesh("Slider_Volume_Bar", bm_vbar, deck_col, mat=mats["planar_key"], smooth=True, bevel_w=0.25 * MM, bevel_segs=2)
    obj_vbar.parent = root

    # Top-Left Subtle Door Release Micro-Notch on Alabaster Top Edge (clean & recessed)
    bm_dtab = bmesh.new()
    add_box(bm_dtab, 14.0 * MM, 2.2 * MM, 0.65 * MM, 0.0, -7.8 * MM, BODY_H * 0.5 - 0.05 * MM)
    obj_dtab = link_bmesh("Deck_Top_DoorTab", bm_dtab, deck_col, mat=mats["silver_body"], smooth=True, bevel_w=0.18 * MM, bevel_segs=2)
    obj_dtab.parent = root

    # 5b. Right Flank Clean Architectural I/O Column (3.5mm jack, USB-C, pinhole amber LED — opposite left-side layouts!)
    rx = BODY_X_MAX
    port_y = 4.2 * MM

    # Gold-Rimmed 3.5mm Headphone Jack
    bm_jr = bmesh.new()
    add_cylinder_x(bm_jr, 3.15 * MM, 3.15 * MM, 0.95 * MM, rx - 0.12 * MM, port_y, +16.0 * MM, segs=28)
    obj_jr = link_bmesh("Jack_35mm_Ring", bm_jr, deck_col, mat=mats["amber_accent"], smooth=True, bevel_w=0.16 * MM, bevel_segs=2)
    obj_jr.parent = root
    bm_jh = bmesh.new()
    add_cylinder_x(bm_jh, 1.85 * MM, 1.85 * MM, 1.20 * MM, rx + 0.02 * MM, port_y, +16.0 * MM, segs=24)
    obj_jh = link_bmesh("Jack_35mm_Bore", bm_jh, deck_col, mat=mats["matte_rubber"], smooth=True)
    obj_jh.parent = root

    # Recessed USB-C Port
    bm_ur = bmesh.new()
    add_box(bm_ur, 0.7 * MM, 3.3 * MM, 9.0 * MM, rx - 0.10 * MM, port_y, -2.5 * MM)
    obj_ur = link_bmesh("Port_USBC_Bezel", bm_ur, deck_col, mat=mats["chrome_steel"], smooth=True, bevel_w=0.58 * MM, bevel_segs=3)
    obj_ur.parent = root
    bm_uc = bmesh.new()
    add_box(bm_uc, 0.75 * MM, 2.2 * MM, 7.8 * MM, rx + 0.04 * MM, port_y, -2.5 * MM)
    obj_uc = link_bmesh("Port_USBC_Cavity", bm_uc, deck_col, mat=mats["matte_rubber"], smooth=True, bevel_w=0.40 * MM, bevel_segs=3)
    obj_uc.parent = root
    bm_ut = bmesh.new()
    add_box(bm_ut, 0.45 * MM, 0.62 * MM, 5.6 * MM, rx + 0.24 * MM, port_y, -2.5 * MM)
    obj_ut = link_bmesh("Port_USBC_Tongue", bm_ut, deck_col, mat=mats["amber_accent"], smooth=False)
    obj_ut.parent = root

    # Minimalist Pinhole Power/Charge LED on Right Flank
    bm_led = bmesh.new()
    add_cylinder_x(bm_led, 0.65 * MM, 0.65 * MM, 0.45 * MM, rx - 0.05 * MM, port_y, -19.5 * MM, segs=18)
    obj_led = link_bmesh("LED_Indicator", bm_led, deck_col, mat=mats["glyph_play_glow"], smooth=True)
    obj_led.parent = root

    # 5c. Crisp Bauhaus Brushed-Silver Rear Backplate (tight R=2.4 corners, hairline seam, 4 micro-screws, twin linear feet)
    bm_rseam = bmesh.new()
    rs_out = rounded_rect_2d(122.0 * MM, 64.0 * MM, 1.8 * MM, BODY_CX, 0.0, segs=8)
    rs_in = rounded_rect_2d(121.2 * MM, 63.2 * MM, 1.6 * MM, BODY_CX, 0.0, segs=8)
    add_extruded_frame_y(bm_rseam, rs_out, rs_in, BODY_Y_REAR - 0.1 * MM, BODY_Y_REAR + 0.10 * MM)
    obj_rseam = link_bmesh("Deck_Back_ServiceSeam", bm_rseam, deck_col, mat=mats["dark_chassis"], smooth=True)
    obj_rseam.parent = root

    bm_rscrews = bmesh.new()
    for sx in (BODY_X_MIN + 7.2 * MM, BODY_X_MAX - 7.2 * MM):
        for sz in (-BODY_H * 0.5 + 7.2 * MM, +BODY_H * 0.5 - 7.2 * MM):
            add_cylinder_y(bm_rscrews, 1.25 * MM, 1.25 * MM, 0.32 * MM, sx, BODY_Y_REAR + 0.06 * MM, sz, segs=18)
    obj_rscrews = link_bmesh("Deck_Back_MicroScrews", bm_rscrews, deck_col, mat=mats["chrome_steel"], smooth=True, bevel_w=0.14 * MM, bevel_segs=2)
    obj_rscrews.parent = root

    bm_rfeet = bmesh.new()
    for sz in (-BODY_H * 0.5 + 6.5 * MM, +BODY_H * 0.5 - 6.5 * MM):
        add_box(bm_rfeet, 44.0 * MM, 0.60 * MM, 2.0 * MM, BODY_CX, BODY_Y_REAR + 0.20 * MM, sz)
    obj_rfeet = link_bmesh("Deck_Back_GripRails", bm_rfeet, deck_col, mat=mats["matte_rubber"], smooth=True, bevel_w=0.32 * MM, bevel_segs=3)
    obj_rfeet.parent = root

    # Bottom dual slim elastomer desk rails
    bm_bfeet = bmesh.new()
    for sx in (-26.0 * MM, +56.0 * MM):
        add_box(bm_bfeet, 26.0 * MM, 11.0 * MM, 0.70 * MM, sx, 4.0 * MM, -BODY_H * 0.5 - 0.20 * MM)
    obj_bfeet = link_bmesh("Deck_Bottom_RubberPads", bm_bfeet, deck_col, mat=mats["matte_rubber"], smooth=True, bevel_w=0.20 * MM, bevel_segs=2)
    obj_bfeet.parent = root

    print(f"[build_cassette_player] Built Aureel Slab-01 Horizontal Bauhaus Deck ({len(deck_col.objects)} objects)!")
    return deck_col, studio_col, root, door_pivot, seat_anchor


def attach_fitcheck_cassette(seat_anchor):
    if not os.path.isfile(REAL_CASSETTE_BLEND):
        print("WARNING: real_cassette.blend not found:", REAL_CASSETTE_BLEND)
        return None
    fit_col = bpy.data.collections.new("FitCheck_RealCassette")
    bpy.context.scene.collection.children.link(fit_col)
    with bpy.data.libraries.load(REAL_CASSETTE_BLEND, link=False) as (data_from, data_to):
        if "IEC_Cassette" in data_from.collections:
            data_to.collections = ["IEC_Cassette"]
    if data_to.collections:
        src_col = data_to.collections[0]
        for obj in list(src_col.objects):
            fit_col.objects.link(obj)
            if obj.parent is None:
                obj.parent = seat_anchor
                obj.location = (0.0, 0.0, 0.0)
                obj.rotation_euler = (0.0, 0.0, 0.0)
        try:
            bpy.data.collections.remove(src_col)
        except Exception:
            pass
    print(f"[fitcheck] Attached REAL IEC_Cassette ({len(fit_col.objects)} objects) at (0,0,0)")
    return fit_col


def export_assets(deck_col):
    if "Door_Pivot" in bpy.data.objects:
        bpy.data.objects["Door_Pivot"].rotation_euler = (0.0, 0.0, 0.0)
    if "Cassette_Seat_Anchor" in bpy.data.objects and "Aureel_Deck_Root" in bpy.data.objects:
        seat = bpy.data.objects["Cassette_Seat_Anchor"]
        seat.parent = bpy.data.objects["Aureel_Deck_Root"]
        seat.location = (0.0, 0.0, 0.0)
        seat.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    try:
        bpy.ops.file.pack_all()
    except Exception as e:
        print("pack_all note:", e)

    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print(f"[export] Saved studio blend -> {OUT_BLEND}")

    bpy.ops.object.select_all(action="DESELECT")
    for obj in deck_col.objects:
        obj.select_set(True)

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=82,
    )
    sz_mb = os.path.getsize(OUT_GLB) / (1024 * 1024)
    print(f"[export] Exported clean glTF 2.0 deck -> {OUT_GLB} ({sz_mb:.2f} MB)")


if __name__ == "__main__":
    deck_col, studio_col, root, door_pivot, seat_anchor = build_player()
    attach_fitcheck_cassette(seat_anchor)
    door_pivot.rotation_euler = (0.0, 0.0, 0.0)
    print("[build_cassette_player] AUREEL SLAB-01 READY FOR INSPECTION!")
