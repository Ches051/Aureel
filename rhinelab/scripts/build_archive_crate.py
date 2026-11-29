"""
WALNUT ARCHIVE · 写实工业级 3D 磁带收纳盒 (archive-crate.glb) v2 — Blender 5.3
美学基准：Leica / Braun / Sony DAT Studio Rack / 写实胶片摄影级硬件（与 real-cassette.glb 同一现实物理基准）
关键写实特征：
  - 锐利 CNC 微倒角 (0.004–0.007) + 真实水平拉丝阳极氧化深灰铝（程序化各向异性拉丝微法线与粗糙度变化）
  - 细孔缎面美国黑胡桃木颊板 + 与铝机身之间的 3mm 深色工艺暗缝（Reveal Seam）
  - 18 盘真实比例 Norelco 水晶磁带盒脊侧（外层半透聚苯乙烯水晶壳 + 内嵌真实印刷 J-Card 纸标图集）
  - 左侧精细控制面板：内凹高密度 VFD 琥珀荧光点阵屏 + 微型多层镀膜光学投影镜头 + Braun 矩形微动键 + 精密散热百叶槽 + M2 沉头螺丝
  - 零冗余内部机械，导出 GLB 自动 Y-Up (+Z 朝前)
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
RHINELAB_DIR = os.path.dirname(SCRIPT_DIR)
TEX_DIR = os.path.join(SCRIPT_DIR, "_gen_tex")
GLB_OUT = os.path.join(RHINELAB_DIR, "public", "assets", "archive-crate.glb")
PREVIEW_DIR = os.environ.get("CRATE_PREVIEW_DIR", os.path.join(RHINELAB_DIR, "_preview"))
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def ensure_collection(name, parent=None):
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col


def link_obj(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def set_bsdf(bsdf, name, value):
    if name in bsdf.inputs:
        bsdf.inputs[name].default_value = value


def make_pbr_mat(
    name,
    color=(0.5, 0.5, 0.5, 1.0),
    metallic=0.0,
    roughness=0.5,
    specular=0.5,
    coat=0.0,
    coat_roughness=0.1,
    transmission=0.0,
    ior=1.48,
    alpha=1.0,
    emission=None,
    emission_strength=0.0,
):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    if transmission > 0.5:
        # 建筑光学玻璃（Light Path Shadow Ray 直通透明，让灯光真实照亮水晶盒内部印刷磁带纸标）
        lp = nt.nodes.new("ShaderNodeLightPath")
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        tr.inputs["Color"].default_value = (0.94, 0.96, 0.98, 1.0)
        mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(lp.outputs["Is Shadow Ray"], mix.inputs["Fac"])
        nt.links.new(bsdf.outputs["BSDF"], mix.inputs[1])
        nt.links.new(tr.outputs["BSDF"], mix.inputs[2])
        nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    else:
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    set_bsdf(bsdf, "Base Color", color)
    set_bsdf(bsdf, "Metallic", metallic)
    set_bsdf(bsdf, "Roughness", roughness)
    set_bsdf(bsdf, "Specular IOR Level", specular)
    set_bsdf(bsdf, "Coat Weight", coat)
    set_bsdf(bsdf, "Coat Roughness", coat_roughness)
    set_bsdf(bsdf, "Transmission Weight", transmission)
    set_bsdf(bsdf, "IOR", ior)
    set_bsdf(bsdf, "Alpha", alpha)
    if emission is not None:
        set_bsdf(bsdf, "Emission Color", emission)
        set_bsdf(bsdf, "Emission Strength", emission_strength)
    return mat


def make_brushed_anodized_mat(name="Mat_CrateBody", base_rgb=(0.095, 0.112, 0.135)):
    """真实 CNC 细拉丝阳极氧化枪灰铝（水平细纹 + 微粗糙度起伏 + 细微凹凸，零塑料平滑感）"""
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (4.0, 46.0, 46.0)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 9.0
    noise.inputs["Detail"].default_value = 10.0
    noise.inputs["Roughness"].default_value = 0.65

    # 极细微色彩微变（避免死板单色）
    cr_col = nt.nodes.new("ShaderNodeValToRGB")
    cr_col.color_ramp.elements[0].position = 0.30
    cr_col.color_ramp.elements[0].color = (base_rgb[0] * 0.88, base_rgb[1] * 0.88, base_rgb[2] * 0.88, 1.0)
    cr_col.color_ramp.elements[1].position = 0.75
    cr_col.color_ramp.elements[1].color = (base_rgb[0] * 1.12, base_rgb[1] * 1.12, base_rgb[2] * 1.12, 1.0)

    # 粗糙度微起伏 (0.27 ~ 0.39)
    cr_rough = nt.nodes.new("ShaderNodeValToRGB")
    cr_rough.color_ramp.elements[0].position = 0.25
    cr_rough.color_ramp.elements[0].color = (0.27, 0.27, 0.27, 1.0)
    cr_rough.color_ramp.elements[1].position = 0.80
    cr_rough.color_ramp.elements[1].color = (0.39, 0.39, 0.39, 1.0)

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.022
    bump.inputs["Distance"].default_value = 0.0015

    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], cr_col.inputs["Fac"])
    nt.links.new(noise.outputs["Fac"], cr_rough.inputs["Fac"])
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(cr_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(cr_rough.outputs["Color"], bsdf.inputs["Roughness"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    set_bsdf(bsdf, "Metallic", 0.86)
    set_bsdf(bsdf, "Specular IOR Level", 0.55)
    set_bsdf(bsdf, "Coat Weight", 0.06)
    set_bsdf(bsdf, "Coat Roughness", 0.32)
    return mat


def make_realistic_walnut_mat(name="Mat_WalnutWood"):
    """写实开孔缎面美国黑胡桃木（高密度细直导管 + 低饱和深褐木色，零橘色塑料感）"""
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord")

    # 主木纹（细密纵纹）
    mp1 = nt.nodes.new("ShaderNodeMapping")
    mp1.inputs["Scale"].default_value = (6.0, 2.2, 26.0)
    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = 5.5
    n1.inputs["Detail"].default_value = 12.0
    n1.inputs["Roughness"].default_value = 0.68
    n1.inputs["Distortion"].default_value = 0.9

    # 细微开孔导管（提升写实微质感）
    mp2 = nt.nodes.new("ShaderNodeMapping")
    mp2.inputs["Scale"].default_value = (12.0, 12.0, 95.0)
    n2 = nt.nodes.new("ShaderNodeTexNoise")
    n2.inputs["Scale"].default_value = 18.0
    n2.inputs["Detail"].default_value = 6.0

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.068, 0.040, 0.024, 1.0)
    e_mid = ramp.color_ramp.elements.new(0.55)
    e_mid.color = (0.140, 0.086, 0.052, 1.0)
    ramp.color_ramp.elements[2].position = 0.84
    ramp.color_ramp.elements[2].color = (0.205, 0.132, 0.082, 1.0)

    r_rough = nt.nodes.new("ShaderNodeValToRGB")
    r_rough.color_ramp.elements[0].position = 0.30
    r_rough.color_ramp.elements[0].color = (0.44, 0.44, 0.44, 1.0)
    r_rough.color_ramp.elements[1].position = 0.78
    r_rough.color_ramp.elements[1].color = (0.62, 0.62, 0.62, 1.0)

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    bump.inputs["Distance"].default_value = 0.0025

    nt.links.new(tc.outputs["Object"], mp1.inputs["Vector"])
    nt.links.new(mp1.outputs["Vector"], n1.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], mp2.inputs["Vector"])
    nt.links.new(mp2.outputs["Vector"], n2.inputs["Vector"])
    nt.links.new(n1.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(n2.outputs["Fac"], r_rough.inputs["Fac"])
    nt.links.new(n2.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(r_rough.outputs["Color"], bsdf.inputs["Roughness"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    set_bsdf(bsdf, "Metallic", 0.0)
    set_bsdf(bsdf, "Specular IOR Level", 0.38)
    set_bsdf(bsdf, "Coat Weight", 0.12)
    set_bsdf(bsdf, "Coat Roughness", 0.34)
    return mat


def load_packed_image(filepath, colorspace="sRGB"):
    img = bpy.data.images.load(filepath, check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    img.pack()
    return img


def create_beveled_box(name, size, loc, bevel=0.006, segments=2, mat=None, col=None):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            offset_type="OFFSET",
            segments=segments,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    for p in mesh.polygons:
        p.use_smooth = True
    if mat is not None:
        obj.data.materials.append(mat)
    if col is not None:
        link_obj(obj, col)
    return obj


def create_cylinder(name, radius, depth, loc, rot=(0, 0, 0), segs=32, bevel=0.0025, mat=None, col=None):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=radius,
        depth=depth,
    )
    if bevel > 0:
        cap_edges = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4]
        bmesh.ops.bevel(
            bm,
            geom=cap_edges,
            offset=bevel,
            segments=2,
            affect="EDGES",
            clamp_overlap=True,
        )
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = Euler(rot, "XYZ")
    for p in mesh.polygons:
        p.use_smooth = True
    if mat is not None:
        obj.data.materials.append(mat)
    if col is not None:
        link_obj(obj, col)
    return obj


def create_front_quad(name, width, height, loc, u0=0.0, u1=1.0, v0=0.0, v1=1.0, mat=None, col=None):
    """Blender Z-Up 正面朝向 -Y 的精立 UV 平面"""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    hw, hh = width * 0.5, height * 0.5
    verts = [(-hw, 0.0, -hh), (hw, 0.0, -hh), (hw, 0.0, hh), (-hw, 0.0, hh)]
    faces = [(0, 1, 2, 3)]
    mesh.from_pydata(verts, [], faces)
    uv_layer = mesh.uv_layers.new(name="UVMap")
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    for i, loop in enumerate(mesh.loops):
        uv_layer.data[i].uv = uvs[i]
    obj.location = loc
    if mat is not None:
        obj.data.materials.append(mat)
    if col is not None:
        link_obj(obj, col)
    return obj


def build_crate():
    export_col = ensure_collection("CrateExport")
    preview_col = ensure_collection("PreviewOnly")

    mat_alu_body = make_brushed_anodized_mat("Mat_CrateBody", (0.092, 0.106, 0.125))
    mat_alu_face = make_brushed_anodized_mat("Mat_CrateFaceplate", (0.072, 0.082, 0.096))
    mat_alu_dark = make_pbr_mat(
        "Mat_CrateTrimDark",
        color=(0.025, 0.029, 0.035, 1.0),
        metallic=0.72,
        roughness=0.36,
    )
    mat_cavity = make_pbr_mat(
        "Mat_CrateCavity",
        color=(0.010, 0.012, 0.015, 1.0),
        metallic=0.08,
        roughness=0.92,
    )
    mat_brass_trim = make_pbr_mat(
        "Mat_BrassTrim",
        color=(0.68, 0.52, 0.28, 1.0),
        metallic=0.94,
        roughness=0.22,
    )
    mat_walnut = make_realistic_walnut_mat("Mat_WalnutWood")

    # 高写实超清低雾烟熏亚克力前防尘玻璃（透光极佳，绝不遮糊内部磁带印刷字）
    mat_glass_cover = make_pbr_mat(
        "Mat_SmokedAcrylic",
        color=(0.94, 0.96, 0.98, 1.0),
        metallic=0.0,
        roughness=0.025,
        specular=0.58,
        coat=0.45,
        coat_roughness=0.02,
        transmission=0.96,
        ior=1.49,
        alpha=0.14,
    )
    mat_screen_glass = make_pbr_mat(
        "Mat_ScreenGlass",
        color=(0.92, 0.94, 0.97, 1.0),
        metallic=0.0,
        roughness=0.025,
        transmission=0.93,
        ior=1.52,
        alpha=0.14,
    )
    # 写实多层防反射镀膜蓝青光学镜头（深邃低反，绝非白球！）
    mat_holo_lens = make_pbr_mat(
        "Mat_HoloLens",
        color=(0.03, 0.10, 0.16, 1.0),
        metallic=0.12,
        roughness=0.02,
        specular=0.85,
        coat=1.0,
        coat_roughness=0.015,
        transmission=0.55,
        ior=1.62,
        emission=(0.22, 0.68, 0.96, 1.0),
        emission_strength=0.42,
    )
    mat_led = make_pbr_mat(
        "Mat_StatusLed",
        color=(1.0, 0.56, 0.12, 1.0),
        metallic=0.0,
        roughness=0.12,
        emission=(1.0, 0.54, 0.10, 1.0),
        emission_strength=4.2,
    )
    mat_screw = make_pbr_mat(
        "Mat_TitaniumScrew",
        color=(0.22, 0.24, 0.27, 1.0),
        metallic=0.92,
        roughness=0.26,
    )

    # 写实 VFD 琥珀荧光屏贴图材质
    oled_img = load_packed_image(os.path.join(TEX_DIR, "oled_vfd.png"))
    mat_pixel_screen = bpy.data.materials.new("Mat_PixelScreen")
    nt = mat_pixel_screen.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = oled_img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    set_bsdf(bsdf, "Roughness", 0.18)
    set_bsdf(bsdf, "Emission Strength", 2.15)

    # 写实磁带 J-Card 纸标材质（外覆清晰聚苯乙烯水晶光泽清漆层，同时给 J-Card 正面留足漫反射亮度）
    spine_img = load_packed_image(os.path.join(TEX_DIR, "spine_atlas.png"))
    mat_spine_paper = bpy.data.materials.new("Mat_CassettePaperAtlas")
    snt = mat_spine_paper.node_tree
    snt.nodes.clear()
    s_out = snt.nodes.new("ShaderNodeOutputMaterial")
    s_bsdf = snt.nodes.new("ShaderNodeBsdfPrincipled")
    s_tex = snt.nodes.new("ShaderNodeTexImage")
    s_tex.image = spine_img
    snt.links.new(s_tex.outputs["Color"], s_bsdf.inputs["Base Color"])
    snt.links.new(s_bsdf.outputs["BSDF"], s_out.inputs["Surface"])
    set_bsdf(s_bsdf, "Roughness", 0.52)
    set_bsdf(s_bsdf, "Specular IOR Level", 0.42)
    set_bsdf(s_bsdf, "Coat Weight", 0.55)
    set_bsdf(s_bsdf, "Coat Roughness", 0.06)

    # 写实磁带水晶壳材质（超清高透聚苯乙烯，边角反光锐利且清晰透出内嵌 J-Card 纸标印刷）
    mat_jewel_case = make_pbr_mat(
        "Mat_CassetteJewelCase",
        color=(0.95, 0.97, 0.99, 1.0),
        metallic=0.0,
        roughness=0.035,
        specular=0.72,
        coat=0.65,
        coat_roughness=0.03,
        transmission=0.96,
        ior=1.55,
        alpha=0.16,
    )
    mat_cassette_dark = make_pbr_mat(
        "Mat_CassetteInnerShell",
        color=(0.032, 0.035, 0.040, 1.0),
        metallic=0.06,
        roughness=0.34,
    )

    # -----------------------------------------------------------------------
    # 1) CNC 精密阳极铝机箱 (W=3.26, D=1.26, H=1.08 — 锐利工业比例，微倒角 0.005)
    # -----------------------------------------------------------------------
    body_parts = []
    # 顶板 & 底板（薄而锐利：厚 0.056）
    body_parts.append(create_beveled_box("_TopPlate", (3.24, 1.24, 0.056), (0.0, 0.0, 0.512), 0.006, 2, mat_alu_body, export_col))
    body_parts.append(create_beveled_box("_BotPlate", (3.24, 1.24, 0.056), (0.0, 0.0, -0.512), 0.006, 2, mat_alu_body, export_col))
    # 背板
    body_parts.append(create_beveled_box("_BackWall", (3.22, 0.056, 0.98), (0.0, 0.592, 0.0), 0.005, 2, mat_alu_body, export_col))
    # 左右侧内壁（与胡桃木颊板之间留 0.012 工艺暗缝！）
    body_parts.append(create_beveled_box("_LeftInnerWall", (0.04, 1.20, 0.98), (-1.59, 0.0, 0.0), 0.004, 2, mat_alu_dark, export_col))
    body_parts.append(create_beveled_box("_RightInnerWall", (0.04, 1.20, 0.98), (1.59, 0.0, 0.0), 0.004, 2, mat_alu_dark, export_col))
    # 中间立柱隔墙（分隔左侧控制舱 X=[-1.57, -0.55] 与右侧 18 盘磁带仓 X=[-0.52, +1.57]）
    body_parts.append(create_beveled_box("_MidDivider", (0.032, 1.18, 0.98), (-0.545, 0.0, 0.0), 0.004, 2, mat_alu_body, export_col))
    # 左侧控制舱主芯 + 精密前脸四边框（围出 VFD 屏内凹窗 X=[-1.47, -0.65], Z=[+0.02, +0.39]）
    body_parts.append(create_beveled_box("_LeftCore", (1.01, 1.14, 0.96), (-1.06, 0.03, 0.0), 0.004, 2, mat_alu_face, export_col))
    body_parts.append(create_beveled_box("_FaceTop", (1.01, 0.055, 0.095), (-1.06, -0.585, 0.438), 0.004, 2, mat_alu_face, export_col))
    body_parts.append(create_beveled_box("_FaceBot", (1.01, 0.055, 0.505), (-1.06, -0.585, -0.233), 0.004, 2, mat_alu_face, export_col))
    body_parts.append(create_beveled_box("_FaceL", (0.095, 0.055, 0.39), (-1.517, -0.585, 0.205), 0.004, 2, mat_alu_face, export_col))
    body_parts.append(create_beveled_box("_FaceR", (0.095, 0.055, 0.39), (-0.603, -0.585, 0.205), 0.004, 2, mat_alu_face, export_col))

    # 磁带仓上下精密导槽齿条（19 条微细铝导轨，极大增强工业精密感！）
    for i in range(19):
        rx = -0.515 + i * 0.114
        body_parts.append(create_beveled_box(f"_SlotTop_{i}", (0.009, 0.44, 0.024), (rx, -0.34, 0.474), 0.0015, 1, mat_alu_dark, export_col))
        body_parts.append(create_beveled_box(f"_SlotBot_{i}", (0.009, 0.44, 0.024), (rx, -0.34, -0.474), 0.0015, 1, mat_alu_dark, export_col))

    bpy.ops.object.select_all(action="DESELECT")
    for p in body_parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = body_parts[0]
    bpy.ops.object.join()
    bpy.context.active_object.name = "CrateBody"

    # 2) 左右开孔黑胡桃木颊板（带 0.010 工艺暗缝 + 锐利 0.007 倒角）
    create_beveled_box("CrateWoodSide_L", (0.068, 1.26, 1.076), (-1.652, 0.0, 0.0), 0.007, 2, mat_walnut, export_col)
    create_beveled_box("CrateWoodSide_R", (0.068, 1.26, 1.076), (1.652, 0.0, 0.0), 0.007, 2, mat_walnut, export_col)

    # 3) 底部 4 颗精密车削防震垫脚
    feet_objs = []
    for sx in (-1.40, 1.40):
        for sy in (-0.44, 0.44):
            feet_objs.append(create_cylinder("_Foot", 0.072, 0.032, (sx, sy, -0.556), segs=24, bevel=0.003, mat=mat_alu_dark, col=export_col))
    bpy.ops.object.select_all(action="DESELECT")
    for f in feet_objs:
        f.select_set(True)
    bpy.context.view_layer.objects.active = feet_objs[0]
    bpy.ops.object.join()
    bpy.context.active_object.name = "CrateFeet"

    # 4) 磁带收纳仓深黑吸光内衬
    create_beveled_box("CrateCavity", (2.08, 0.03, 0.96), (0.52, -0.04, 0.0), 0.0, 1, mat_cavity, export_col)

    # 5) 左侧 VFD 琥珀点阵屏（精锐暗铝内框 + 高密度 VFD 贴图面 + 防眩覆盖玻璃）
    create_beveled_box("CrateScreenBezel", (0.83, 0.032, 0.382), (-1.06, -0.580, 0.205), 0.003, 2, mat_alu_dark, export_col)
    create_front_quad("CratePixelScreen", 0.80, 0.356, (-1.06, -0.598, 0.205), mat=mat_pixel_screen, col=export_col)
    create_beveled_box("CrateScreenGlass", (0.81, 0.006, 0.366), (-1.06, -0.610, 0.205), 0.001, 1, mat_screen_glass, export_col)

    # 6) 微型精密光学投射镜头组（精致小口径 r=0.056，阶梯哑黑镜筒 + 极细黄铜光圈环 + 深邃防反射蓝膜镜头）
    create_cylinder("CrateHoloRing", 0.074, 0.036, (-1.36, -0.614, -0.22), rot=(math.pi / 2, 0, 0), segs=40, bevel=0.003, mat=mat_alu_dark, col=export_col)
    create_cylinder("CrateHoloBarrel", 0.060, 0.046, (-1.36, -0.620, -0.22), rot=(math.pi / 2, 0, 0), segs=40, bevel=0.002, mat=mat_alu_dark, col=export_col)
    create_cylinder("CrateHoloGoldRing", 0.063, 0.012, (-1.36, -0.630, -0.22), rot=(math.pi / 2, 0, 0), segs=40, bevel=0.0015, mat=mat_brass_trim, col=export_col)
    lens_mesh = bpy.data.meshes.new("CrateHoloLens")
    lens_obj = bpy.data.objects.new("CrateHoloLens", lens_mesh)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=14, radius=0.050)
    bmesh.ops.scale(bm, vec=(1.0, 0.28, 1.0), verts=bm.verts)
    bm.to_mesh(lens_mesh)
    bm.free()
    lens_obj.location = (-1.36, -0.635, -0.22)
    for p in lens_mesh.polygons:
        p.use_smooth = True
    lens_obj.data.materials.append(mat_holo_lens)
    link_obj(lens_obj, export_col)

    # 7) 真实录音棚机架细节：3 颗 Braun 矩形微动键 + 7 条 CNC 散热微百叶槽 + 铭牌条 + 4 颗 M2 沉头螺丝
    hw_parts = []
    # 3 颗纤薄矩形金属按键（带暗色凹槽底座）
    for ki in range(3):
        kx = -1.14 + ki * 0.145
        hw_parts.append(create_beveled_box(f"_KeyCollar_{ki}", (0.118, 0.012, 0.048), (kx, -0.612, -0.175), 0.002, 1, mat_cavity, export_col))
        hw_parts.append(create_beveled_box(f"_KeyCap_{ki}", (0.104, 0.022, 0.036), (kx, -0.618, -0.175), 0.003, 2, mat_alu_dark, export_col))

    # 7 条超细 CNC 水平散热百叶槽（右下控制区，极强真实工业机械质感）
    for li in range(7):
        lz = -0.275 - li * 0.022
        hw_parts.append(create_beveled_box(f"_Louver_{li}", (0.42, 0.012, 0.008), (-0.98, -0.613, lz), 0.001, 1, mat_cavity, export_col))

    # 左侧镜头下方细长蚀刻铭牌框
    hw_parts.append(create_beveled_box("_SerialPlate", (0.18, 0.008, 0.030), (-1.35, -0.613, -0.375), 0.0015, 1, mat_alu_dark, export_col))

    # 4 颗极细 M2 沉头内六角微螺丝
    for sx in (-1.515, -0.605):
        for sz in (0.445, -0.445):
            hw_parts.append(create_cylinder("_Screw", 0.011, 0.008, (sx, -0.614, sz), rot=(math.pi / 2, 0, 0), segs=12, bevel=0.0015, mat=mat_screw, col=export_col))

    bpy.ops.object.select_all(action="DESELECT")
    for h in hw_parts:
        h.select_set(True)
    bpy.context.view_layer.objects.active = hw_parts[0]
    bpy.ops.object.join()
    bpy.context.active_object.name = "CrateHardware"

    # 极细针尖级琥珀指示灯（直径仅 2.2cm 等比缩微）
    create_cylinder("CrateLed", 0.011, 0.014, (-0.67, -0.615, -0.175), rot=(math.pi / 2, 0, 0), segs=16, bevel=0.002, mat=mat_led, col=export_col)

    # 8) 18 盘真实比例 Norelco 水晶磁带盒脊侧 (CrateTapeSpine_00 .. 17)
    # 每盘含：外层锐利半透水晶壳 + 内部暗色磁带衬芯 + 正面独立 UV 映射的真实印刷 J-Card 纸标！
    y_jitter = [-0.006, 0.010, -0.014, 0.004, -0.010, 0.014, -0.003, -0.016, 0.008, -0.007, 0.012, -0.013, 0.003, -0.009, 0.008, -0.011, 0.006, -0.004]
    z_jitter = [0.0, 0.004, -0.003, 0.002, -0.004, 0.003, 0.0, -0.003, 0.005, -0.002, 0.003, 0.0, -0.004, 0.003, -0.002, 0.004, -0.003, 0.001]

    num_tapes = 18
    x_start = -0.458
    x_step = 0.114
    # 仅给磁带盒内芯预先建立空 UVMap，防止 join 时覆盖 J-Card 的精确 UV 坐标！
    for i in range(num_tapes):
        cx = x_start + i * x_step
        cy = -0.34 + y_jitter[i]
        cz = 0.0 + z_jitter[i]

        inner = create_beveled_box(f"_TInner_{i:02d}", (0.094, 0.448, 0.884), (cx, cy, cz), 0.004, 2, mat_cassette_dark, export_col)
        inner.data.uv_layers.new(name="UVMap")
        u0 = (i + 0.04) / num_tapes
        u1 = (i + 0.96) / num_tapes
        jcard = create_front_quad(f"_TJCard_{i:02d}", 0.084, 0.848, (cx, cy - 0.227, cz), u0=u0, u1=u1, v0=0.02, v1=0.98, mat=mat_spine_paper, col=export_col)
        case_shell = create_beveled_box(f"_TCase_{i:02d}", (0.096, 0.452, 0.026), (cx, cy, cz + 0.436), 0.003, 2, mat_jewel_case, export_col)
        case_shell.data.uv_layers.new(name="UVMap")

        bpy.ops.object.select_all(action="DESELECT")
        inner.select_set(True)
        jcard.select_set(True)
        case_shell.select_set(True)
        bpy.context.view_layer.objects.active = jcard
        bpy.ops.object.join()
        spine_obj = bpy.context.active_object
        spine_obj.name = f"CrateTapeSpine_{i:02d}"
        bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")

    # 9) 烟熏高透亚克力前防尘挡板 + 极细拉丝铝抽拉条
    create_beveled_box("CrateGlassCover", (2.09, 0.014, 0.96), (0.525, -0.606, 0.0), 0.0025, 2, mat_glass_cover, export_col)
    create_beveled_box("CrateGlassLip", (0.52, 0.024, 0.022), (0.525, -0.616, 0.474), 0.003, 2, mat_alu_body, export_col)

    # 导出纯净 GLB (export_yup=True 自动转为 Three.js Y-Up、+Z 朝前)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in export_col.objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    total_tris = sum(
        sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
        for obj in export_col.objects
        if obj.type == "MESH"
    )
    print(f"[build_archive_crate v2] Exported {GLB_OUT} ({len(export_col.objects)} objects, ~{total_tris} triangles)")

    # -----------------------------------------------------------------------
    # 工作室预览：超清现代全息投影卡片 (holo_hud.png) + 极细微透镜体积光束
    # -----------------------------------------------------------------------
    holo_img = load_packed_image(os.path.join(TEX_DIR, "holo_hud.png"))
    mat_holo_card = bpy.data.materials.new("Mat_HoloPreviewCard")
    hnt = mat_holo_card.node_tree
    hnt.nodes.clear()
    h_out = hnt.nodes.new("ShaderNodeOutputMaterial")
    h_mix = hnt.nodes.new("ShaderNodeMixShader")
    h_transp = hnt.nodes.new("ShaderNodeBsdfTransparent")
    h_emit = hnt.nodes.new("ShaderNodeEmission")
    h_tex = hnt.nodes.new("ShaderNodeTexImage")
    h_tex.image = holo_img
    h_emit.inputs["Strength"].default_value = 1.65
    hnt.links.new(h_tex.outputs["Color"], h_emit.inputs["Color"])
    hnt.links.new(h_tex.outputs["Alpha"], h_mix.inputs["Fac"])
    hnt.links.new(h_transp.outputs["BSDF"], h_mix.inputs[1])
    hnt.links.new(h_emit.outputs["Emission"], h_mix.inputs[2])
    hnt.links.new(h_mix.outputs["Shader"], h_out.inputs["Surface"])

    holo_card = create_front_quad("PreviewHoloCard", 1.96, 0.785, (0.42, -0.96, 0.06), mat=mat_holo_card, col=preview_col)
    holo_card.rotation_euler = Euler((math.radians(2.2), 0.0, math.radians(-3.5)), "XYZ")
    bpy.context.view_layer.update()

    # 极克制微弱光学光锥（如真实投影仪在暗房空气中的一丝浮光，绝不泛白抢镜）
    mat_beam = bpy.data.materials.new("Mat_HoloBeam")
    bnt = mat_beam.node_tree
    bnt.nodes.clear()
    b_out = bnt.nodes.new("ShaderNodeOutputMaterial")
    b_add = bnt.nodes.new("ShaderNodeAddShader")
    b_tr = bnt.nodes.new("ShaderNodeBsdfTransparent")
    b_em = bnt.nodes.new("ShaderNodeEmission")
    b_em.inputs["Color"].default_value = (0.45, 0.78, 1.0, 1.0)
    b_em.inputs["Strength"].default_value = 0.028
    bnt.links.new(b_tr.outputs["BSDF"], b_add.inputs[0])
    bnt.links.new(b_em.outputs["Emission"], b_add.inputs[1])
    bnt.links.new(b_add.outputs["Shader"], b_out.inputs["Surface"])

    beam_mesh = bpy.data.meshes.new("PreviewHoloBeam")
    beam_obj = bpy.data.objects.new("PreviewHoloBeam", beam_mesh)
    lens_pt = Vector((-1.36, -0.642, -0.22))
    c_corners = [
        holo_card.matrix_world @ Vector((-0.98, 0.0, -0.392)),
        holo_card.matrix_world @ Vector((0.98, 0.0, -0.392)),
        holo_card.matrix_world @ Vector((0.98, 0.0, 0.392)),
        holo_card.matrix_world @ Vector((-0.98, 0.0, 0.392)),
    ]
    beam_mesh.from_pydata([lens_pt] + c_corners, [], [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1)])
    beam_obj.data.materials.append(mat_beam)
    link_obj(beam_obj, preview_col)


def render_studio_previews():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 12
    scene.cycles.transmission_bounces = 12
    scene.cycles.transparent_max_bounces = 12
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.016, 0.022, 0.032, 1.0)
        bg.inputs["Strength"].default_value = 0.72

    studio_col = ensure_collection("StudioStage")
    # 哑光石板黑展陈台面（微颗粒，真实倒影而不像镜子塑料）
    mat_shelf = make_brushed_anodized_mat("Mat_StudioShelf", (0.022, 0.028, 0.036))
    create_beveled_box("StudioShelf", (14.0, 6.0, 0.08), (0.0, 0.0, -0.612), 0.008, 1, mat_shelf, studio_col)

    def add_area_light(name, loc, target, energy, size, color):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name=name, object_data=ldata)
        lobj.location = Vector(loc)
        direction = Vector(target) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        link_obj(lobj, studio_col)

    # 影棚写实级三点硬柔结合光（锐利金属倒角高光 + 自然木纹暗部层次）
    add_area_light("KeyWarm", (-3.6, -4.2, 3.2), (0.0, 0.0, 0.0), 195, 2.2, (1.0, 0.94, 0.86))
    add_area_light("RimCool", (4.0, -1.6, 2.6), (0.0, 0.0, 0.0), 150, 1.8, (0.72, 0.86, 1.0))
    add_area_light("TopStrip", (0.0, -0.9, 4.0), (0.0, -0.25, 0.0), 90, 3.6, (0.94, 0.96, 1.0))
    add_area_light("FrontFill", (0.1, -5.0, 0.35), (0.0, 0.0, 0.0), 36, 2.8, (0.88, 0.92, 0.98))
    # 磁带仓顶部前缘隐藏式微暖陈列灯带（位于防尘玻璃内侧 y=-0.590、斜照向磁带正面 J-Card 印刷脊面！）
    bay_ldata = bpy.data.lights.new(name="BayWarmStrip", type="AREA")
    bay_ldata.shape = "RECTANGLE"
    bay_ldata.size = 1.98
    bay_ldata.size_y = 0.04
    bay_ldata.energy = 8.5
    bay_ldata.color = (1.0, 0.90, 0.76)
    bay_lobj = bpy.data.objects.new("BayWarmStrip", bay_ldata)
    bay_lobj.location = Vector((0.52, -0.592, 0.462))
    # 指向磁带正面中心 (0.52, -0.566, -0.04)
    bay_dir = Vector((0.52, -0.550, -0.05)) - bay_lobj.location
    bay_lobj.rotation_euler = bay_dir.to_track_quat("-Z", "Y").to_euler()
    link_obj(bay_lobj, studio_col)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    link_obj(cam_obj, studio_col)
    scene.camera = cam_obj

    def shoot(filename, cam_loc, target, lens=54):
        cam_data.lens = lens
        cam_obj.location = Vector(cam_loc)
        direction = Vector(target) - Vector(cam_loc)
        cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(PREVIEW_DIR, filename)
        bpy.ops.render.render(write_still=True)
        print(f"[build_archive_crate v2] Rendered {scene.render.filepath}")

    shoot("crate_preview_front.png", (0.04, -5.95, 0.24), (0.02, -0.15, 0.02), lens=54)
    shoot("crate_preview_angle.png", (-3.35, -4.85, 1.28), (0.06, -0.15, 0.0), lens=52)
    shoot("crate_preview_detail.png", (2.65, -4.45, 0.95), (-0.06, -0.20, 0.0), lens=56)


if __name__ == "__main__":
    reset_scene()
    build_crate()
    render_studio_previews()
