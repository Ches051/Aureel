"""
Offline Cycles Studio Asset Baker for IEC 60094 Cassette + 512x256 Studio HDRI + 1K Plastic Micrograin
(Blender 4.2+ / 5.3 LTS headless).

Produces:
  1) rhinelab/public/assets/textures/cassette-pbr/cassette_cycles_ao_2k.png
     - 3-pass ray-traced Cycles 2K AO atlas (Linear Raw 8-bit grayscale):
       * Pass 1: Rotating POM hubs/collars/clips & corner nylon guide rollers (rotationally symmetric occlusion only!)
       * Pass 2: Static internal ribs, screws, mu-metal shield, phosphor-bronze spring & felt pad
       * Pass 3: Outer molded polycarbonate shell & matte head bridge (6mm sharp bevel/boss/rib contact AO)
  2) rhinelab/public/assets/real-cassette.glb
     - Preserves Tape_Pack_L/R shape keys (morph targets) & Cassette_Label_Front UV0 100% untouched
     - Adds uniform-scale UV0 to unmapped plastic meshes (so EDM micro-grain normal/roughness tiles crisply)
     - Adds non-overlapping UV1 (`UVMap_AO` -> glTF TEXCOORD_1) on all AO-baked meshes
  3) rhinelab/public/assets/textures/cassette-pbr/slab01_cycles_studio.hdr
     - High-precision 512x256 32-bit float downsample of the 1024x512 Cycles Studio HDRI
       (matches Three.js PMREM 256px cube faces 1:1 while cutting cold-start download/decode/PMREM by 4x!)
  4) rhinelab/public/assets/textures/cassette-pbr/plastic_micrograin_normal.jpg &
     plastic_micrograin_roughness.jpg (1024x1024 seamless scanned polymer micro-grain from Plastic013A_2K)
"""
import math
import os
import sys
import bpy
import bmesh

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
RHINELAB_DIR = os.path.dirname(SCRIPT_DIR)
BLEND_PATH = os.path.join(SCRIPT_DIR, "real_cassette.blend")
GLB_PATH = os.path.join(RHINELAB_DIR, "public", "assets", "real-cassette.glb")
TEX_OUT_DIR = os.path.join(RHINELAB_DIR, "public", "assets", "textures", "cassette-pbr")
AO_OUT_PATH = os.path.join(TEX_OUT_DIR, "cassette_cycles_ao_2k.png")
HDR_IN_PATH = os.path.join(RHINELAB_DIR, "..", "rhinelab-backups", "pre-plastics-upgrade", "slab01_cycles_studio_1024.hdr")
HDR_OUT_PATH = os.path.join(TEX_OUT_DIR, "slab01_cycles_studio.hdr")

PLASTIC_SRC_DIR = os.path.join(SCRIPT_DIR, "textures", "cassette_player", "matte_rubber")
PLASTIC_NORM_SRC = os.path.join(PLASTIC_SRC_DIR, "Plastic013A_2K-JPG_NormalGL.jpg")
PLASTIC_ROUGH_SRC = os.path.join(PLASTIC_SRC_DIR, "Plastic013A_2K-JPG_Roughness.jpg")
PLASTIC_NORM_OUT = os.path.join(TEX_OUT_DIR, "plastic_micrograin_normal.jpg")
PLASTIC_ROUGH_OUT = os.path.join(TEX_OUT_DIR, "plastic_micrograin_roughness.jpg")

PASS1_ROTATING_PLASTICS = [
    "Hub_L", "Hub_L_Collar", "Hub_L_Clip",
    "Hub_R", "Hub_R_Collar", "Hub_R_Clip",
    "Guide_Roller_L", "Guide_Roller_R",
]
PASS1_EXTRA_OCCLUDERS = [
    "Guide_Roller_L_Pin", "Guide_Roller_R_Pin",
    "Tape_Pack_L_Face", "Tape_Pack_L_Edge",
    "Tape_Pack_R_Face", "Tape_Pack_R_Edge",
]
PASS2_STATIC_INTERNALS = [
    "Internal_Rib_Cage",
    "Head_Bay_Shield",
    "Copper_Leaf_Spring",
    "Felt_Pressure_Pad",
]
PASS2_EXTRA_OCCLUDERS = [
    "Screws_Steel",
    "Screws_CrossSlot",
]
PASS3_OUTER_SHELL = [
    "Shell_Front_Base",
    "Shell_Front_Bezel",
    "Shell_Back",
    "Shell_Wall_Front",
    "Shell_Wall_Back",
    "Head_Bridge_Front",
    "Head_Bridge_Back",
    "Shell_Grip_Details",
    "Spindle_Collar_L_Front",
    "Spindle_Collar_R_Front",
    "Spindle_Collar_L_Back",
    "Spindle_Collar_R_Back",
]

ALL_BAKE_TARGETS = PASS1_ROTATING_PLASTICS + PASS2_STATIC_INTERNALS + PASS3_OUTER_SHELL
PRESERVE_UV0_PREFIXES = ("Cassette_Label_Front", "Tape_Pack_")


def configure_cycles_fast(scene, samples=48):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass


def assign_box_uv0(obj, uv_scale=1.6):
    """Assign clean millimeter-uniform triplanar box UV0 to unmapped plastic/shell meshes."""
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers[0]
    mesh.uv_layers.active = uv_layer
    uv_layer.active_render = True

    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_bm = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if ay >= ax and ay >= az:
                u, v = co.x * uv_scale, co.z * uv_scale
            elif ax >= ay and ax >= az:
                u, v = co.y * uv_scale, co.z * uv_scale
            else:
                u, v = co.x * uv_scale, co.y * uv_scale
            loop[uv_bm].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def make_ao_bake_mat(ao_img, distance_units):
    mat = bpy.data.materials.new("Temp_Cassette_AO_Baker")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    n_out = nt.nodes.new("ShaderNodeOutputMaterial")
    n_em = nt.nodes.new("ShaderNodeEmission")
    n_ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    n_ao.samples = 32
    n_ao.only_local = False
    n_ao.inputs["Distance"].default_value = distance_units
    n_ao.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(n_ao.outputs["AO"], n_em.inputs["Color"])
    nt.links.new(n_em.outputs["Emission"], n_out.inputs["Surface"])

    n_tex = nt.nodes.new("ShaderNodeTexImage")
    n_tex.image = ao_img
    n_tex.select = True
    nt.nodes.active = n_tex
    return mat, n_ao


def bake_cassette_ao_and_export():
    os.makedirs(TEX_OUT_DIR, exist_ok=True)
    if os.path.isfile(BLEND_PATH):
        try:
            bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)
            print("[cassette-ao] Opened", BLEND_PATH)
        except Exception as exc:
            print("[cassette-ao] Fallback to build_real_cassette.py:", exc)
            sys.path.insert(0, SCRIPT_DIR)
            import build_real_cassette
            build_real_cassette.build_cassette(BLEND_PATH, GLB_PATH)
    else:
        sys.path.insert(0, SCRIPT_DIR)
        import build_real_cassette
        build_real_cassette.build_cassette(BLEND_PATH, GLB_PATH)

    scene = bpy.context.scene
    cassette_col = bpy.data.collections.get("IEC_Cassette")
    if not cassette_col:
        raise RuntimeError("Missing IEC_Cassette collection!")

    all_mesh_objs = [o for o in cassette_col.objects if o.type == "MESH"]
    obj_by_name = {o.name: o for o in all_mesh_objs}
    print(f"[cassette-ao] Found {len(all_mesh_objs)} meshes in IEC_Cassette")

    targets = [obj_by_name[n] for n in ALL_BAKE_TARGETS if n in obj_by_name]
    missing = [n for n in ALL_BAKE_TARGETS if n not in obj_by_name]
    if missing:
        print("[cassette-ao] Warning - missing optional meshes:", missing)

    # 1) Ensure clean uniform-scale UV0 on all plastic/shell meshes (never touching Label or Tape_Pack UV0!)
    for obj in targets:
        if any(obj.name.startswith(p) for p in PRESERVE_UV0_PREFIXES):
            continue
        assign_box_uv0(obj, uv_scale=1.6)

    # 2) Create non-overlapping UV1 (`UVMap_AO`) shared across all targets
    for obj in targets:
        mesh = obj.data
        uv_ao = mesh.uv_layers.get("UVMap_AO")
        if uv_ao is None:
            uv_ao = mesh.uv_layers.new(name="UVMap_AO")
        mesh.uv_layers.active = uv_ao
        uv_ao.active_render = False

    bpy.ops.object.select_all(action="DESELECT")
    for obj in targets:
        obj.hide_viewport = False
        obj.hide_render = False
        obj.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        island_margin=0.008,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    # Hide Studio_Rig during bake
    studio_col = bpy.data.collections.get("Studio_Rig")
    if studio_col:
        for obj in studio_col.objects:
            obj.hide_render = True
            obj.hide_viewport = True

    # Set Tape_Pack morphs to a clean representative mid-wound radius (0.35) so hub outer contact AO looks natural
    for tp_name in ("Tape_Pack_L_Face", "Tape_Pack_L_Edge", "Tape_Pack_R_Face", "Tape_Pack_R_Edge"):
        tp = obj_by_name.get(tp_name)
        if tp and tp.data.shape_keys and "Empty" in tp.data.shape_keys.key_blocks:
            tp.data.shape_keys.key_blocks["Empty"].value = 0.35

    ao_img = bpy.data.images.new(name="Cassette_Cycles_AO_2K", width=2048, height=2048, alpha=False, float_buffer=False)
    ao_img.colorspace_settings.name = "Non-Color"
    ao_img.filepath_raw = AO_OUT_PATH
    ao_img.file_format = "PNG"

    bake_mat, n_ao = make_ao_bake_mat(ao_img, 0.16)
    saved_mats = {}
    for obj in targets:
        saved_mats[obj.name] = [slot.material for slot in obj.material_slots]
        obj.data.materials.clear()
        obj.data.materials.append(bake_mat)

    configure_cycles_fast(scene, samples=48)
    scene.cycles.bake_type = "EMIT"
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.margin = 14
    scene.render.bake.margin_type = "EXTEND"

    def set_visibility(visible_names):
        vset = set(visible_names)
        for o in all_mesh_objs:
            show = o.name in vset
            o.hide_render = not show
            o.hide_viewport = not show

    def run_bake_pass(pass_label, bake_names, occluder_names, dist_units, use_clear):
        n_ao.inputs["Distance"].default_value = dist_units
        scene.render.bake.use_clear = use_clear
        set_visibility(list(bake_names) + list(occluder_names))
        bpy.ops.object.select_all(action="DESELECT")
        chosen = [obj_by_name[n] for n in bake_names if n in obj_by_name]
        for o in chosen:
            o.select_set(True)
        bpy.context.view_layer.objects.active = chosen[0]
        print(f"[cassette-ao] {pass_label}: baking {len(chosen)} meshes (dist={dist_units}, clear={use_clear})...")
        bpy.ops.object.bake(type="EMIT")

    # Pass 1: Rotating POM hubs/collars/clips & nylon guide rollers (strictly rotationally symmetric occluders!)
    run_bake_pass(
        "Pass 1/3 (Rotating POM Hubs & Guide Rollers)",
        PASS1_ROTATING_PLASTICS,
        PASS1_EXTRA_OCCLUDERS,
        dist_units=0.16,  # 8mm crisp tooth & flange crevice shading
        use_clear=True,
    )

    # Pass 2: Static internal ribs, shield, copper spring & felt pad (outer transparent plates hidden)
    run_bake_pass(
        "Pass 2/3 (Static Internals)",
        PASS2_STATIC_INTERNALS,
        PASS1_ROTATING_PLASTICS + PASS1_EXTRA_OCCLUDERS + PASS2_EXTRA_OCCLUDERS + ["Shell_Wall_Front", "Shell_Wall_Back", "Head_Bridge_Front", "Head_Bridge_Back"],
        dist_units=0.14,  # 7mm internal mechanical contact AO
        use_clear=False,
    )

    # Pass 3: Exterior polycarbonate shell & matte head bridge (window lenses & slip sheets hidden)
    run_bake_pass(
        "Pass 3/3 (Polycarbonate Shell & Matte Head Bridge)",
        PASS3_OUTER_SHELL,
        PASS1_ROTATING_PLASTICS + PASS2_STATIC_INTERNALS + PASS2_EXTRA_OCCLUDERS + ["Shell_Parting_Seam"],
        dist_units=0.12,  # 6mm sharp bevel, screw-boss & bridge-step contact AO
        use_clear=False,
    )

    # Save exact linear 8-bit Raw PNG (no AgX tone-curve compression!)
    prev_vt = scene.view_settings.view_transform
    prev_look = scene.view_settings.look
    prev_exp = scene.view_settings.exposure
    scene.view_settings.view_transform = "Raw"
    try:
        scene.view_settings.look = "None"
    except Exception:
        pass
    scene.view_settings.exposure = 0.0
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "BW"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 90
    ao_img.save_render(AO_OUT_PATH, scene=scene)
    scene.view_settings.view_transform = prev_vt
    try:
        scene.view_settings.look = prev_look
    except Exception:
        pass
    scene.view_settings.exposure = prev_exp

    px = list(ao_img.pixels)
    vals = [px[i] for i in range(0, len(px), 4)]
    vals.sort()
    n = len(vals)
    print(
        f"[cassette-ao] Saved 2K AO ({os.path.getsize(AO_OUT_PATH)/1024:.1f} KB): "
        f"min={vals[0]:.3f}, p05={vals[int(n*0.05)]:.3f}, p25={vals[int(n*0.25)]:.3f}, "
        f"p50={vals[n//2]:.3f}, p95={vals[int(n*0.95)]:.3f}, max={vals[-1]:.3f}"
    )

    # Restore materials, tape pack morph value = 0.0, visibility, and UV0 active (keeping UVMap_AO at index 1!)
    for obj in targets:
        obj.data.materials.clear()
        for m in saved_mats[obj.name]:
            obj.data.materials.append(m)
        if len(obj.data.uv_layers) >= 2:
            obj.data.uv_layers.active_index = 0
            obj.data.uv_layers[0].active_render = True

    for tp_name in ("Tape_Pack_L_Face", "Tape_Pack_L_Edge", "Tape_Pack_R_Face", "Tape_Pack_R_Edge"):
        tp = obj_by_name.get(tp_name)
        if tp and tp.data.shape_keys and "Empty" in tp.data.shape_keys.key_blocks:
            tp.data.shape_keys.key_blocks["Empty"].value = 0.0

    bpy.data.materials.remove(bake_mat, do_unlink=True)
    bpy.data.images.remove(ao_img, do_unlink=True)

    for o in cassette_col.objects:
        o.hide_viewport = False
        o.hide_render = False

    # Re-export real-cassette.glb preserving shape keys (morph targets) AND UV0 + UV1!
    bpy.ops.object.select_all(action="DESELECT")
    for obj in cassette_col.objects:
        obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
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
    print(f"[cassette-ao] Exported updated real-cassette.glb -> {GLB_PATH} ({os.path.getsize(GLB_PATH)/1024:.1f} KB)")


def downsample_hdri_and_micrograin():
    scene = bpy.context.scene
    prev_vt = scene.view_settings.view_transform
    prev_look = scene.view_settings.look
    prev_exp = scene.view_settings.exposure
    scene.view_settings.view_transform = "Raw"
    try:
        scene.view_settings.look = "None"
    except Exception:
        pass
    scene.view_settings.exposure = 0.0

    # 1) Downsample 1024x512 studio HDRI -> 512x256 true 32-bit float HDR (4x faster decode & PMREM, 1:1 with 256px PMREM faces!)
    src_hdr = HDR_IN_PATH if os.path.isfile(HDR_IN_PATH) else HDR_OUT_PATH
    if os.path.isfile(src_hdr):
        hdr_img = bpy.data.images.load(src_hdr, check_existing=False)
        print(f"[hdri] Source size: {hdr_img.size[0]}x{hdr_img.size[1]}")
        hdr_img.scale(512, 256)
        scene.render.image_settings.file_format = "HDR"
        scene.render.image_settings.color_mode = "RGB"
        hdr_img.save_render(HDR_OUT_PATH, scene=scene)
        bpy.data.images.remove(hdr_img, do_unlink=True)
        print(f"[hdri] Downsampled 512x256 HDRI -> {HDR_OUT_PATH} ({os.path.getsize(HDR_OUT_PATH)/1024:.1f} KB)")

    # 2) Downsample scanned 2K Plastic013A NormalGL & Roughness -> 1024x1024 crisp seamless micro-grain JPGs
    for src, dst, mode, qual in [
        (PLASTIC_NORM_SRC, PLASTIC_NORM_OUT, "RGB", 92),
        (PLASTIC_ROUGH_SRC, PLASTIC_ROUGH_OUT, "BW", 88),
    ]:
        if os.path.isfile(src):
            img = bpy.data.images.load(src, check_existing=False)
            img.colorspace_settings.name = "Non-Color"
            img.scale(1024, 1024)
            scene.render.image_settings.file_format = "JPEG"
            scene.render.image_settings.color_mode = mode
            scene.render.image_settings.quality = qual
            img.save_render(dst, scene=scene)
            bpy.data.images.remove(img, do_unlink=True)
            print(f"[micrograin] Exported 1K -> {dst} ({os.path.getsize(dst)/1024:.1f} KB)")

    scene.view_settings.view_transform = prev_vt
    try:
        scene.view_settings.look = prev_look
    except Exception:
        pass
    scene.view_settings.exposure = prev_exp


if __name__ == "__main__":
    bake_cassette_ao_and_export()
    downsample_hdri_and_micrograin()
    print("[bake_cassette_cycles_ao] ALL DONE!")
