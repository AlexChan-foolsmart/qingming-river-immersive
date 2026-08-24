"""Build the On99 hero mascot and export editable Blender + web GLB assets.

Run from the repository root:
    blender --background --python blender/build_hero.py
"""

import math
from pathlib import Path

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
ASSET_DIR = ROOT / "assets" / "models"
SOURCE_DIR = ROOT / "blender"
BLEND_PATH = SOURCE_DIR / "on99-hero.blend"
GLB_PATH = ASSET_DIR / "on99-hero.glb"

ASSET_DIR.mkdir(parents=True, exist_ok=True)


COLORS = {
    "paper_white": (0.86, 0.83, 0.76, 1.0),
    "paper_shadow": (0.66, 0.62, 0.54, 1.0),
    "purple": (0.20, 0.12, 0.58, 1.0),
    "purple_dark": (0.10, 0.055, 0.31, 1.0),
    "green": (0.12, 0.72, 0.19, 1.0),
    "gold": (0.95, 0.55, 0.035, 1.0),
    "mouth": (0.07, 0.025, 0.10, 1.0),
}


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials):
        if datablocks != bpy.data.materials:
            for datablock in list(datablocks):
                if datablock.users == 0:
                    datablocks.remove(datablock)


def make_material(name, color, roughness=0.9):
    material = bpy.data.materials.new(name)
    material.diffuse_color = color
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = color
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = 0.0
    return material


def assign_material(obj, material):
    if obj.data and hasattr(obj.data, "materials"):
        obj.data.materials.append(material)


def flat_shade(obj):
    if obj.type == "MESH":
        for polygon in obj.data.polygons:
            polygon.use_smooth = False


def set_name(obj, name, parent=None):
    obj.name = name
    if obj.data:
        obj.data.name = f"{name}_Mesh"
    if parent:
        obj.parent = parent
    flat_shade(obj)
    return obj


def add_bevel(obj, width=0.025, segments=1):
    bpy.context.view_layer.objects.active = obj
    modifier = obj.modifiers.new(name="Folded edges", type="BEVEL")
    modifier.width = width
    modifier.segments = segments
    modifier.limit_method = "ANGLE"
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def add_cube(name, location, scale, material, parent, bevel=0.025):
    bpy.ops.mesh.primitive_cube_add(location=location)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        add_bevel(obj, bevel)
    assign_material(obj, material)
    return set_name(obj, name, parent)


def add_ico(name, location, scale, material, parent, subdivisions=2):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=1, location=location)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    assign_material(obj, material)
    return set_name(obj, name, parent)


def add_cylinder(name, location, radius, depth, material, parent, vertices=12, rotation=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=location)
    obj = bpy.context.object
    if rotation:
        obj.rotation_euler = rotation
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    assign_material(obj, material)
    return set_name(obj, name, parent)


def add_torus(name, location, major_radius, minor_radius, material, parent, rotation=None):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_radius,
        minor_radius=minor_radius,
        major_segments=16,
        minor_segments=5,
        location=location,
    )
    obj = bpy.context.object
    if rotation:
        obj.rotation_euler = rotation
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    assign_material(obj, material)
    return set_name(obj, name, parent)


def create_prism(name, width, height, depth, location, material, parent):
    x = width / 2
    z = height / 2
    y = depth / 2
    vertices = [
        (-x, -y, -z), (x, -y, -z), (0, -y, z),
        (-x, y, -z), (x, y, -z), (0, y, z),
    ]
    faces = [
        (0, 2, 1), (3, 4, 5),
        (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5),
    ]
    mesh_data = bpy.data.meshes.new(f"{name}_Mesh")
    mesh_data.from_pydata(vertices, [], faces)
    mesh_data.update()
    obj = bpy.data.objects.new(name, mesh_data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    assign_material(obj, material)
    return set_name(obj, name, parent)


def create_extruded_outline(name, outline, y_front, y_back, material, parent):
    vertex_count = len(outline)
    vertices = [(x, y_front, z) for x, z in outline]
    vertices += [(x, y_back, z) for x, z in outline]
    faces = []
    faces.append(tuple(range(vertex_count)))
    faces.append(tuple(range(vertex_count * 2 - 1, vertex_count - 1, -1)))
    for index in range(vertex_count):
        next_index = (index + 1) % vertex_count
        faces.append((index, next_index, next_index + vertex_count, index + vertex_count))
    mesh_data = bpy.data.meshes.new(f"{name}_Mesh")
    mesh_data.from_pydata(vertices, [], faces)
    mesh_data.update()
    obj = bpy.data.objects.new(name, mesh_data)
    bpy.context.collection.objects.link(obj)
    assign_material(obj, material)
    return set_name(obj, name, parent)


def create_cape(name, material, parent):
    vertices = [
        (-0.48, 0.36, 1.50),
        (0.48, 0.36, 1.50),
        (0.88, 0.62, 0.40),
        (0.15, 0.52, 0.52),
        (-0.72, 0.58, 0.42),
        (0.0, 0.72, 0.93),
    ]
    faces = [(0, 1, 5), (1, 2, 3, 5), (3, 4, 0, 5)]
    mesh_data = bpy.data.meshes.new(f"{name}_Mesh")
    mesh_data.from_pydata(vertices, [], faces)
    mesh_data.update()
    obj = bpy.data.objects.new(name, mesh_data)
    bpy.context.collection.objects.link(obj)
    assign_material(obj, material)
    solidify = obj.modifiers.new(name="Paper thickness", type="SOLIDIFY")
    solidify.thickness = 0.025
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=solidify.name)
    return set_name(obj, name, parent)


def add_text(name, body, location, size, material, parent, extrude=0.008, align="CENTER"):
    curve = bpy.data.curves.new(f"{name}_Curve", type="FONT")
    curve.body = body
    curve.align_x = align
    curve.align_y = "CENTER"
    curve.size = size
    curve.extrude = extrude
    curve.bevel_depth = min(extrude * 0.35, 0.004)
    curve.bevel_resolution = 0
    curve.materials.append(material)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (math.pi / 2, 0, 0)
    obj.parent = parent
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj.select_set(False)
    return set_name(obj, name, parent)


def add_shoe(prefix, x, materials, parent):
    add_cube(
        f"{prefix}_Shoe",
        (x, -0.10, 0.18),
        (0.25, 0.35, 0.13),
        materials["purple"],
        parent,
        bevel=0.06,
    )
    add_cube(
        f"{prefix}_Sole",
        (x, -0.10, 0.055),
        (0.28, 0.38, 0.055),
        materials["paper_white"],
        parent,
        bevel=0.025,
    )
    add_cube(
        f"{prefix}_ToeCap",
        (x, -0.36, 0.19),
        (0.23, 0.09, 0.10),
        materials["paper_white"],
        parent,
        bevel=0.035,
    )
    for index, z in enumerate((0.23, 0.29, 0.35), start=1):
        add_cube(
            f"{prefix}_Lace_{index}",
            (x, -0.28 + (index - 2) * 0.015, z),
            (0.16, 0.018, 0.018),
            materials["paper_white"],
            parent,
            bevel=0.006,
        )


def build_model():
    clear_scene()
    materials = {name: make_material(name.replace("_", " ").title(), color) for name, color in COLORS.items()}

    root = bpy.data.objects.new("On99_Hero", None)
    bpy.context.collection.objects.link(root)
    root["asset_type"] = "hero_mascot"
    root["source_reference"] = "assets/on99-mascot-turnaround.png"
    root["front_authority"] = "ChatGPT Image Aug 18, 2026 at 11_13_09 AM.png"

    # Cape first so the costume layers correctly from the back.
    create_cape("Cape", materials["purple_dark"], root)

    # Feet, legs, and shorts.
    for side, label in ((-1, "Left"), (1, "Right")):
        x = side * 0.26
        add_cylinder(
            f"{label}_LowerLeg",
            (x, 0, 0.28),
            0.145,
            0.30,
            materials["paper_white"],
            root,
            vertices=8,
        )
        add_cube(
            f"{label}_Short",
            (x, 0, 0.52),
            (0.235, 0.29, 0.23),
            materials["purple_dark"],
            root,
            bevel=0.045,
        )
        add_shoe(label, x, materials, root)

    # Rounded but visibly faceted sweatshirt and hood.
    body = add_ico("Hoodie_Body", (0, 0, 1.05), (0.68, 0.49, 0.66), materials["purple"], root, 2)
    body.scale.z = 1.08
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    add_torus(
        "Hoodie_Hem",
        (0, 0, 0.58),
        0.59,
        0.045,
        materials["purple"],
        root,
        rotation=(math.pi / 2, 0, 0),
    )
    add_torus(
        "Hood",
        (0, 0.06, 1.51),
        0.51,
        0.11,
        materials["purple"],
        root,
        rotation=(math.pi / 2, 0, 0),
    )
    add_cube("Kangaroo_Pocket", (0, -0.49, 0.82), (0.31, 0.055, 0.11), materials["purple_dark"], root, 0.035)

    add_text("Chest_Label", "on99.life", (0, -0.515, 1.06), 0.18, materials["paper_white"], root, 0.006)

    # Medallion and collar mark.
    add_cylinder(
        "Medallion",
        (0, -0.54, 1.43),
        0.165,
        0.075,
        materials["gold"],
        root,
        vertices=16,
        rotation=(math.pi / 2, 0, 0),
    )
    add_text("Medallion_e", "e", (0, -0.585, 1.43), 0.22, materials["green"], root, 0.007)

    # Arms and faceted gloves.
    for side, label in ((-1, "Left"), (1, "Right")):
        x = side * 0.61
        arm = add_cylinder(
            f"{label}_Arm",
            (x, -0.005, 1.07),
            0.15,
            0.72,
            materials["purple"],
            root,
            vertices=8,
        )
        arm.rotation_euler.y = side * 0.18
        add_ico(f"{label}_Glove", (side * 0.67, -0.015, 0.68), (0.17, 0.15, 0.17), materials["paper_white"], root, 1)

    # Oversized paper head.
    add_ico("Head", (0, 0, 2.06), (0.69, 0.61, 0.64), materials["paper_white"], root, 2)

    # White outer ears with smaller purple insets and confirmed symbols.
    for side, label, symbol in ((-1, "Left", "e"), (1, "Right", "9")):
        x = side * 0.38
        ear = create_prism(f"{label}_Ear", 0.50, 0.78, 0.17, (x, -0.005, 2.63), materials["paper_white"], root)
        ear.rotation_euler.y = side * -0.10
        inner = create_prism(f"{label}_Ear_Inset", 0.35, 0.59, 0.045, (x, -0.105, 2.64), materials["purple"], root)
        inner.rotation_euler.y = side * -0.10
        mark = add_text(f"{label}_Ear_Mark", symbol, (x, -0.142, 2.65), 0.26, materials["paper_white"], root, 0.006)
        mark.rotation_euler.y = side * -0.10

    # Sculptural visor matching the supplied silhouette.
    visor_outline = [
        (-0.68, 2.27), (-0.74, 2.09), (-0.57, 1.82), (-0.14, 1.85),
        (0.0, 1.97), (0.14, 1.85), (0.57, 1.82), (0.74, 2.09),
        (0.68, 2.27), (0.16, 2.24), (0.0, 2.15), (-0.16, 2.24),
    ]
    create_extruded_outline("Visor", visor_outline, -0.70, -0.56, materials["purple"], root)
    add_text("Visor_Left_e", "e", (-0.29, -0.785, 2.05), 0.31, materials["green"], root, 0.008)
    add_text("Visor_Right_e", "e", (0.29, -0.785, 2.05), 0.31, materials["green"], root, 0.008)

    # Faceted muzzle, polygon nose, nostrils, and mouth.
    for side, label in ((-1, "Left"), (1, "Right")):
        add_ico(
            f"{label}_Muzzle",
            (side * 0.17, -0.56, 1.88),
            (0.28, 0.18, 0.19),
            materials["paper_white"],
            root,
            1,
        )
    add_ico("Nose", (0, -0.75, 1.94), (0.17, 0.11, 0.12), materials["purple"], root, 1)
    for side, label in ((-1, "Left"), (1, "Right")):
        add_ico(f"{label}_Nostril", (side * 0.052, -0.848, 1.95), (0.022, 0.014, 0.018), materials["mouth"], root, 1)
    add_ico("Mouth", (0, -0.60, 1.70), (0.17, 0.035, 0.085), materials["mouth"], root, 1)
    add_ico("Inner_Mouth", (0, -0.638, 1.70), (0.105, 0.018, 0.035), materials["purple"], root, 1)

    # Authoring metadata survives in the GLB extras.
    root["detail_level"] = "hero"
    root["estimated_use"] = "near-camera LOD"
    root["model_version"] = 2

    return root


def export_assets():
    root = build_model()
    bpy.context.view_layer.objects.active = root
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))
    bpy.ops.export_scene.gltf(
        filepath=str(GLB_PATH),
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_extras=True,
        export_animations=False,
    )
    print(f"Saved Blender source: {BLEND_PATH}")
    print(f"Saved web model: {GLB_PATH}")


if __name__ == "__main__":
    export_assets()
