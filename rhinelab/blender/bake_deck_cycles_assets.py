"""
Offline Cycles Studio Asset Baker for Aureel Slab-01 (Blender 4.2.3 LTS).
Produces two photoreal runtime assets directly from aureel_cassette_player.blend:
  1) slab01_cycles_studio.hdr  - True 32-bit 360° Equirectangular HDRI of the EXACT
     Blender Cycles photography studio (Poly Haven studio_small_09_2k + Key_Softbox +
     Fill_Softbox + Matte Tabletop), axis-aligned to Three.js PMREMGenerator!
  2) slab01_cycles_ao_2k.png   - True Cycles ray-traced 2K Ambient Occlusion atlas
     (15mm precision contact distance) baked onto a clean non-overlapping UV2
     (`UVMap_AO`) shared across all exterior Slab-01 meshes, then re-exports
     aureel-cassette-player.glb with UV0 + UV1 preserved!
"""
import math
import os
import shutil
import sys
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
RHINELAB_DIR = os.path.dirname(SCRIPT_DIR)
BLEND_PATH = os.path.join(SCRIPT_DIR, "aureel_cassette_player.blend")
GLB_PATH = os.path.join(RHINELAB_DIR, "public", "assets", "aureel-cassette-player.glb")
GLB_BAK_PATH = os.path.join(RHINELAB_DIR, "public", "assets", "aureel-cassette-player.glb.bak")
TEX_OUT_DIR = os.path.join(RHINELAB_DIR, "public", "assets", "textures", "cassette-pbr")
HDR_OUT_PATH = os.path.join(TEX_OUT_DIR, "slab01_cycles_studio.hdr")
AO_OUT_PATH = os.path.join(TEX_OUT_DIR, "slab01_cycles_ao_2k.png")
HDRI_SRC_PATH = os.path.join(SCRIPT_DIR, "textures", "cassette_player", "studio_small_09_2k.hdr")

MM = 0.02
BODY_CX = 14.7 * MM

BAKE_TARGET_NAMES = [
    "Deck_Body_RearMonoblock",
    "Deck_Body_LeftChassis",
    "Deck_RightWing_Core",
    "Deck_RightWing_KeyFrame",
    "Btn_Play",
    "Btn_Rew",
    "Btn_FF",
    "Btn_StopEject",
    "Slider_Volume_Bar",
    "Deck_Top_DoorTab",
    "Door_Alabaster_Slab",
    "Deck_Bay_Backplate",
]


def configure_cycles_fast(scene, samples=32):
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


def ensure_world_hdri(scene):
    world = scene.world
    if not world or not world.use_nodes:
        return
    for n in world.node_tree.nodes:
        if n.type == "TEX_ENVIRONMENT":
            if n.image is None or (not n.image.packed_file and not os.path.isfile(bpy.path.abspath(n.image.filepath))):
                if os.path.isfile(HDRI_SRC_PATH):
                    n.image = bpy.data.images.load(HDRI_SRC_PATH, check_existing=True)
                    print("[bake] Relinked HDRI:", HDRI_SRC_PATH)


def render_studio_hdri(scene):
    print("[1/3] Rendering true 360° Cycles Studio HDRI ->", HDR_OUT_PATH)
    os.makedirs(TEX_OUT_DIR, exist_ok=True)
    ensure_world_hdri(scene)

    # Hide deck + fitcheck cassette so we capture ONLY the pure studio light field + tabletop
    hidden_state = {}
    for col_name in ("Aureel_Cassette_Player", "FitCheck_RealCassette"):
        col = bpy.data.collections.get(col_name)
        if col:
            for obj in col.objects:
                hidden_state[obj.name] = (obj.hide_render, obj.hide_viewport)
                obj.hide_render = True
                obj.hide_viewport = True

    # Ensure studio AREA softboxes are directly visible to panoramic camera rays so they bake
    # as crisp glowing HDR softbox panels inside the equirectangular reflection map!
    studio_col = bpy.data.collections.get("Studio_Rig")
    if studio_col:
        for obj in studio_col.objects:
            obj.hide_render = False
            if obj.type == "LIGHT":
                obj.visible_camera = True
                obj.visible_glossy = True
                obj.visible_diffuse = True

    # Create 360° Panoramic Equirectangular Camera aligned 1:1 with Three.js EquirectangularReflectionMapping:
    # Blender (x, y, z) -> Three.js (x, z, -y)
    # Three.js u=0.5 is +X, u=0.75 is +Z_three (-Y_blender), v=1.0 is +Y_three (+Z_blender)
    # Camera rotation_euler=(pi/2, 0, -pi/2) gives:
    #   forward (-Z_cam) = +X_blender, right (+X_cam) = -Y_blender, up (+Y_cam) = +Z_blender!
    cam_data = bpy.data.cameras.new("Aureel_HDRI_Pano_Cam")
    cam_data.type = "PANO"
    cam_data.panorama_type = "EQUIRECTANGULAR"
    cam_data.clip_start = 0.01
    cam_data.clip_end = 200.0
    cam_obj = bpy.data.objects.new("Aureel_HDRI_Pano_Cam", cam_data)
    cam_obj.location = (BODY_CX, 0.0, 0.0)
    cam_obj.rotation_euler = (math.pi * 0.5, 0.0, -math.pi * 0.5)
    scene.collection.objects.link(cam_obj)

    prev_cam = scene.camera
    scene.camera = cam_obj
    configure_cycles_fast(scene, samples=32)
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3

    scene.render.resolution_x = 1024
    scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "HDR"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = HDR_OUT_PATH

    bpy.ops.render.render(write_still=True)

    # Verify luminance range of the rendered HDRI
    img = bpy.data.images.load(HDR_OUT_PATH, check_existing=False)
    px = list(img.pixels)
    lums = [0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2] for i in range(0, len(px), 4)]
    lums.sort()
    n = len(lums)
    print(
        f"[1/3] HDRI stats ({os.path.getsize(HDR_OUT_PATH)/1024:.1f} KB): "
        f"min={lums[0]:.3f}, p50={lums[n//2]:.3f}, p95={lums[int(n*0.95)]:.3f}, "
        f"p99={lums[int(n*0.99)]:.3f}, max={lums[-1]:.3f}"
    )
    bpy.data.images.remove(img)

    # Restore scene state and remove temporary pano camera
    scene.camera = prev_cam
    bpy.data.objects.remove(cam_obj, do_unlink=True)
    bpy.data.cameras.remove(cam_data, do_unlink=True)
    for name, (hr, hv) in hidden_state.items():
        obj = bpy.data.objects.get(name)
        if obj:
            obj.hide_render = hr
            obj.hide_viewport = hv


def bake_cycles_ao_atlas(scene):
    print("[2/3] Generating UV2 (UVMap_AO) and baking 2K Cycles Ray-Traced AO ->", AO_OUT_PATH)

    # Ensure neutral closed pose for bake
    if "Door_Pivot" in bpy.data.objects:
        bpy.data.objects["Door_Pivot"].rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    # Hide FitCheck_RealCassette, Studio_Rig, and Window_Acrylic_Glass so ONLY real solid deck parts cast AO!
    restore_vis = {}
    for col_name in ("FitCheck_RealCassette", "Studio_Rig"):
        col = bpy.data.collections.get(col_name)
        if col:
            for obj in col.objects:
                restore_vis[obj.name] = (obj.hide_render, obj.hide_viewport)
                obj.hide_render = True
                obj.hide_viewport = True

    for hide_name in ("Window_Acrylic_Glass", "Deck_Bottom_RubberPads", "Deck_Back_GripRails"):
        obj = bpy.data.objects.get(hide_name)
        if obj:
            restore_vis[obj.name] = (obj.hide_render, obj.hide_viewport)
            obj.hide_render = True
            obj.hide_viewport = True

    targets = [bpy.data.objects[n] for n in BAKE_TARGET_NAMES if n in bpy.data.objects]
    print(f"[2/3] Bake targets ({len(targets)}): {[o.name for o in targets]}")

    # Add non-overlapping UV2 (`UVMap_AO`) to all bake targets WITHOUT touching UV0!
    for obj in targets:
        mesh = obj.data
        uv_ao = mesh.uv_layers.get("UVMap_AO")
        if uv_ao is None:
            uv_ao = mesh.uv_layers.new(name="UVMap_AO")
        mesh.uv_layers.active = uv_ao
        uv_ao.active_render = False  # keep UV0 active_render for albedo/roughness/normal!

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
        island_margin=0.012,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    # Create 2048x2048 non-color AO image
    ao_img = bpy.data.images.new(name="Slab01_Cycles_AO_2K", width=2048, height=2048, alpha=False, float_buffer=False)
    ao_img.colorspace_settings.name = "Non-Color"
    ao_img.filepath_raw = AO_OUT_PATH
    ao_img.file_format = "PNG"

    # Temporary Cycles AO bake material using ShaderNodeAmbientOcclusion(distance=0.30 -> 15mm crisp CNC contact AO!)
    # Routed through Emission so we get exact, clean, gamma-free 0..1 ray-traced occlusion!
    bake_mat = bpy.data.materials.new("Temp_Cycles_AO_Baker")
    bake_mat.use_nodes = True
    nt = bake_mat.node_tree
    nt.nodes.clear()
    n_out = nt.nodes.new("ShaderNodeOutputMaterial")
    n_em = nt.nodes.new("ShaderNodeEmission")
    n_ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    n_ao.samples = 32
    n_ao.only_local = False
    n_ao.inputs["Distance"].default_value = 0.30  # 15mm real-world contact radius (crisp 1mm key gaps + 4mm window bevel)
    n_ao.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(n_ao.outputs["AO"], n_em.inputs["Color"])
    nt.links.new(n_em.outputs["Emission"], n_out.inputs["Surface"])

    # Active Image Texture node targeted by Cycles bake
    n_tex = nt.nodes.new("ShaderNodeTexImage")
    n_tex.image = ao_img
    n_tex.select = True
    nt.nodes.active = n_tex

    # Swap materials temporarily on bake targets (preserve originals!)
    saved_mats = {}
    for obj in targets:
        saved_mats[obj.name] = [slot.material for slot in obj.material_slots]
        obj.data.materials.clear()
        obj.data.materials.append(bake_mat)

    configure_cycles_fast(scene, samples=48)
    scene.cycles.bake_type = "EMIT"
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.margin = 16
    scene.render.bake.margin_type = "EXTEND"
    scene.render.bake.use_clear = True

    # Bake 1: Fixed chassis + 4 keys + volume bar + bay (with Door hidden during chassis-left-lip? No, keep Door visible
    # so the right-wing vertical seam gets realistic contact shadow, while Door itself gets baked cleanly too!)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in targets:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    bpy.ops.object.bake(type="EMIT")

    # Save raw linear 8-bit grayscale PNG (MUST use Raw view_transform so 1.0 AO saves as exact 255, not AgX-rolled!)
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

    # Verify AO distribution
    px = list(ao_img.pixels)
    vals = [px[i] for i in range(0, len(px), 4)]
    vals.sort()
    n = len(vals)
    print(
        f"[2/3] AO 2K stats ({os.path.getsize(AO_OUT_PATH)/1024:.1f} KB): "
        f"min={vals[0]:.3f}, p05={vals[int(n*0.05)]:.3f}, p25={vals[int(n*0.25)]:.3f}, "
        f"p50={vals[n//2]:.3f}, p95={vals[int(n*0.95)]:.3f}, max={vals[-1]:.3f}"
    )

    # Restore original materials and set UV0 active again (while KEEPING UVMap_AO at index 1!)
    for obj in targets:
        obj.data.materials.clear()
        for m in saved_mats[obj.name]:
            obj.data.materials.append(m)
        if len(obj.data.uv_layers) >= 2:
            obj.data.uv_layers.active_index = 0
            obj.data.uv_layers[0].active_render = True

    bpy.data.materials.remove(bake_mat, do_unlink=True)
    bpy.data.images.remove(ao_img, do_unlink=True)

    for name, (hr, hv) in restore_vis.items():
        obj = bpy.data.objects.get(name)
        if obj:
            obj.hide_render = hr
            obj.hide_viewport = hv


def export_updated_glb():
    print("[3/3] Re-exporting aureel-cassette-player.glb with UV0 + UV1 (UVMap_AO) preserved...")
    if os.path.isfile(GLB_PATH) and not os.path.isfile(GLB_BAK_PATH):
        shutil.copy2(GLB_PATH, GLB_BAK_PATH)
        print("[3/3] Backed up original GLB ->", GLB_BAK_PATH)

    deck_col = bpy.data.collections.get("Aureel_Cassette_Player")
    if not deck_col:
        raise RuntimeError("Missing Aureel_Cassette_Player collection!")

    if "Door_Pivot" in bpy.data.objects:
        bpy.data.objects["Door_Pivot"].rotation_euler = (0.0, 0.0, 0.0)
    if "Cassette_Seat_Anchor" in bpy.data.objects and "Aureel_Deck_Root" in bpy.data.objects:
        seat = bpy.data.objects["Cassette_Seat_Anchor"]
        seat.parent = bpy.data.objects["Aureel_Deck_Root"]
        seat.location = (0.0, 0.0, 0.0)
        seat.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    for obj in deck_col.objects:
        obj.hide_viewport = False
        obj.hide_render = False
        obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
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
    sz_mb = os.path.getsize(GLB_PATH) / (1024 * 1024)
    print(f"[3/3] Exported updated GLB -> {GLB_PATH} ({sz_mb:.2f} MB)")


def main():
    if SCRIPT_DIR not in sys.path:
        sys.path.insert(0, SCRIPT_DIR)
    import build_cassette_player

    build_cassette_player.build_player()
    scene = bpy.context.scene
    render_studio_hdri(scene)
    bake_cycles_ao_atlas(scene)
    export_updated_glb()
    print("[bake_deck_cycles_assets] ALL DONE!")


if __name__ == "__main__":
    main()
