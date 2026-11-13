"""
El ícono de opensoma, hecho en Blender: **la neurona**. El «soma» es el cuerpo de la neurona (la esfera celeste: el
núcleo que coordina); de él salen las dendritas y el axón, que terminan en cubos (las herramientas de IA que usa cada
rol del equipo). Va de frente sobre la baldosa violeta de la marca.

Escribe en `assets/brand/render/` (1024 px):
  · icon.png          la neurona sobre la baldosa de esquinas redondeadas (escritorio)
  · icon-square.png   lo mismo con la baldosa a todo el cuadro (el celular recorta las esquinas por su cuenta)
  · mark.png          la neurona sola, fondo transparente (primer plano del ícono de Android, pantalla de arranque)
  · tile.png          la baldosa sola a todo el cuadro (fondo del ícono de Android)

Uso (desde la raíz):  blender --background --python assets/brand/icon.py
Después:              node assets/brand/generate.mjs   (reparte los íconos por la app; ver el README)

Los tamaños chicos (16 a 32 px) y los de un solo color no salen de acá: un render 3D ahí es una mancha. Los dibuja
`generate.mjs` con la misma neurona en plano. Si movés una rama acá, movela también en `GLYPH` de ese archivo.
"""
import math
import os

import bpy
from mathutils import Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
SALIDA = os.path.join(AQUI, "render")
LADO = 1024
VISTA = 4.0  # unidades de Blender que entran en el cuadro


def hexa(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def lin(c):
    # Los colores están escritos como se ven en pantalla; Blender los quiere «lineales»
    return tuple(x ** 2.2 for x in c)


VIOLETA = hexa("5b5bd6")
VIOLETA_CLARO = hexa("8a86f2")
VIOLETA_OSCURO = hexa("3d3aa8")
BLANCO = (0.93, 0.95, 1.0)
CIAN = (0.10, 0.95, 1.0)

# La neurona, en unidades del cuadro (x a la derecha, z arriba; el centro es 0,0). `generate.mjs` usa las mismas.
SOMA = (-0.36, -0.30)
RADIO_SOMA = 0.50
DENDRITAS = [(118, 0.98, 0.10), (178, 0.78, -0.10), (248, 0.84, 0.10), (322, 0.70, -0.12)]  # (ángulo, largo, curva)
CODO = (0.52, 0.40)  # donde el axón se abre en dos
PUNTAS = [(1.02, 1.04), (1.20, 0.06)]
GROSOR = 0.13
CUBO = 0.30


def escena():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "BLENDER_EEVEE"
    s.render.resolution_x = LADO
    s.render.resolution_y = LADO
    s.render.film_transparent = True
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    # Colores tal cual se eligen (sin el filtro «de cine», que los apaga)
    s.view_settings.view_transform = "Standard"
    s.view_settings.look = "None"
    try:
        s.eevee.taa_render_samples = 96
    except Exception:  # el nombre de este ajuste cambia entre versiones de Blender
        pass
    mundo = bpy.data.worlds.new("mundo")
    mundo.use_nodes = True
    fondo = mundo.node_tree.nodes["Background"]
    fondo.inputs["Color"].default_value = (0.75, 0.78, 1.0, 1)
    fondo.inputs["Strength"].default_value = 0.55
    s.world = mundo
    # De frente y sin perspectiva: un ícono, no una escena
    cam = bpy.data.objects.new("camara", bpy.data.cameras.new("camara"))
    s.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = VISTA
    cam.location = (0, -12, 0)
    cam.rotation_euler = (math.radians(90), 0, 0)
    s.camera = cam
    # Luz desde arriba a la izquierda (como en la Oficina), con sombra sobre la baldosa, y un relleno suave
    for nombre, desde, fuerza, sombra in (("sol", (-1.2, -2.4, 2.4), 3.2, True), ("relleno", (2.0, -1.5, -0.6), 0.7, False)):
        luz = bpy.data.objects.new(nombre, bpy.data.lights.new(nombre, "SUN"))
        luz.data.energy = fuerza
        luz.data.angle = math.radians(12)
        luz.data.use_shadow = sombra
        s.collection.objects.link(luz)
        luz.rotation_euler = (-Vector(desde)).to_track_quat("-Z", "Y").to_euler()
    return s


def material(nombre, color, aspereza=0.35, luz=0.0):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*lin(color), 1)
    p.inputs["Roughness"].default_value = aspereza
    if luz:
        p.inputs["Emission Color"].default_value = (*lin(color), 1)
        p.inputs["Emission Strength"].default_value = luz
    return m


def suave(ob):
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def baldosa(redonda=True):
    """El cuadrado violeta del fondo, con un degradé de arriba (claro) a abajo (oscuro)."""
    bpy.ops.mesh.primitive_plane_add(size=VISTA, location=(0, 0.6, 0), rotation=(math.radians(90), 0, 0))
    ob = bpy.context.object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if redonda:
        b = ob.modifiers.new("esquinas", "BEVEL")
        b.affect = "VERTICES"
        b.width = 0.92
        b.segments = 24
    m = bpy.data.materials.new("baldosa")
    m.use_nodes = True
    t = m.node_tree
    p = t.nodes["Principled BSDF"]
    p.inputs["Roughness"].default_value = 0.6
    coord = t.nodes.new("ShaderNodeTexCoord")
    sep = t.nodes.new("ShaderNodeSeparateXYZ")
    rampa = t.nodes.new("ShaderNodeValToRGB")
    rampa.color_ramp.elements[0].position = 0.0
    rampa.color_ramp.elements[0].color = (*lin(VIOLETA_OSCURO), 1)
    rampa.color_ramp.elements[1].position = 1.0
    rampa.color_ramp.elements[1].color = (*lin(VIOLETA_CLARO), 1)
    medio = rampa.color_ramp.elements.new(0.5)
    medio.color = (*lin(VIOLETA), 1)
    t.links.new(coord.outputs["Generated"], sep.inputs["Vector"])
    t.links.new(sep.outputs["Z"], rampa.inputs["Fac"])
    t.links.new(rampa.outputs["Color"], p.inputs["Base Color"])
    # Que el violeta se vea como se eligió: casi todo color propio, un poco de la luz
    t.links.new(rampa.outputs["Color"], p.inputs["Emission Color"])
    p.inputs["Emission Strength"].default_value = 0.55
    ob.data.materials.append(m)
    return ob


def esfera(radio, pos, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radio, segments=64, ring_count=32, location=pos)
    ob = bpy.context.object
    ob.data.materials.append(mat)
    return suave(ob)


def cubo(lado, pos, mat):
    bpy.ops.mesh.primitive_cube_add(size=lado, location=pos)
    ob = bpy.context.object
    b = ob.modifiers.new("bisel", "BEVEL")
    b.width = lado * 0.28
    b.segments = 12
    ob.data.materials.append(mat)
    return suave(ob)


def rama(a, b, r0, r1, mat, curva=0.0, y=-0.1, pasos=32):
    """Una rama que se afina de `a` a `b` (grosor r0 → r1), combada `curva` hacia un costado."""
    ax, az = a
    bx, bz = b
    cx, cz = (ax + bx) / 2 - (bz - az) * curva, (az + bz) / 2 + (bx - ax) * curva
    c = bpy.data.curves.new("rama", "CURVE")
    c.dimensions = "3D"
    c.bevel_depth = 1.0  # el grosor lo da el radio de cada punto
    c.bevel_resolution = 12
    c.use_fill_caps = True
    sp = c.splines.new("POLY")
    sp.points.add(pasos)
    for i, p in enumerate(sp.points):
        f = i / pasos
        p.co = ((1 - f) ** 2 * ax + 2 * f * (1 - f) * cx + f * f * bx, y, (1 - f) ** 2 * az + 2 * f * (1 - f) * cz + f * f * bz, 1)
        p.radius = r0 + (r1 - r0) * f
    ob = bpy.data.objects.new("rama", c)
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(mat)


def neurona():
    blanco = material("blanco", BLANCO, 0.22)
    soma = material("soma", CIAN, 0.3, luz=2.2)
    for ang, largo, curva in DENDRITAS:
        a = math.radians(ang)
        fin = (SOMA[0] + largo * math.cos(a), SOMA[1] + largo * math.sin(a))
        rama(SOMA, fin, GROSOR, GROSOR * 0.5, blanco, curva)
        cubo(CUBO, (fin[0], -0.1, fin[1]), blanco)
    rama(SOMA, CODO, GROSOR * 1.25, GROSOR * 0.8, blanco, 0.10)
    esfera(GROSOR * 1.05, (CODO[0], -0.1, CODO[1]), blanco)
    for i, fin in enumerate(PUNTAS):
        rama(CODO, fin, GROSOR * 0.8, GROSOR * 0.5, blanco, 0.12 if i == 0 else -0.12)
        cubo(CUBO * 1.1, (fin[0], -0.1, fin[1]), blanco)
    esfera(RADIO_SOMA, (SOMA[0], -0.22, SOMA[1]), soma)


# (archivo, baldosa: "redonda" | "cuadrada" | None, con la neurona)
TOMAS = [("icon.png", "redonda", True), ("icon-square.png", "cuadrada", True), ("mark.png", None, True), ("tile.png", "cuadrada", False)]

os.makedirs(SALIDA, exist_ok=True)
for archivo, fondo, con_neurona in TOMAS:
    s = escena()
    if fondo:
        baldosa(redonda=fondo == "redonda")
    if con_neurona:
        neurona()
    s.render.filepath = os.path.join(SALIDA, archivo)
    bpy.ops.render.render(write_still=True)
    print("ícono:", s.render.filepath)
