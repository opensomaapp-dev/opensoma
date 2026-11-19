"""
Las piezas base del arte de la Oficina hecho en Blender: la escena (la cámara del juego y la luz), los materiales y
las formas con las que se arma todo lo demás (`caja`, `esfera`, `cono`, `vacio`, `texto`). Lo importan
`oficina_clara.py` (los muebles), `persona.py` (las personas) y `edificio.py` (el edificio), que lo usan como `R`.

(Se llama `robot.py` porque acá se armaban los robots de la primera Oficina: de eso quedaron solo las piezas.)

La vista es la del juego: isométrica 2:1 (la cámara mira 30° hacia abajo, girada 45°). Un modelo que mira hacia -Y
queda, en pantalla, mirando «abajo a la izquierda».
"""
import math
import os

import bpy
from mathutils import Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
SALIDA = os.path.join(AQUI, "raw")
LADO = 512  # píxeles de cada cuadro (cada script pone el suyo)
ANCHO_VISTA = 4.4  # unidades de Blender que entran en el cuadro
MIRA_Z = 0.95  # altura a la que apunta la cámara

CONTORNO = (0.012, 0.03, 0.07)


def material(nombre, color, luz=0.0):
    """
    Sin `luz`, sombreado de dibujo animado: tres tonos planos (sombra, color y brillo) según cuánta luz le da, en vez
    del degradé suave del 3D, que en chico se ve lavado. Con `luz`, un color plano que brilla solo (ojos, llama).
    """
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    t = m.node_tree
    for n in list(t.nodes):
        t.nodes.remove(n)
    salida = t.nodes.new("ShaderNodeOutputMaterial")
    if luz:
        e = t.nodes.new("ShaderNodeEmission")
        e.inputs["Color"].default_value = (*color, 1)
        e.inputs["Strength"].default_value = luz
        t.links.new(e.outputs["Emission"], salida.inputs["Surface"])
        return m
    difuso = t.nodes.new("ShaderNodeBsdfDiffuse")
    difuso.inputs["Color"].default_value = (1, 1, 1, 1)
    a_color = t.nodes.new("ShaderNodeShaderToRGB")
    rampa = t.nodes.new("ShaderNodeValToRGB")
    rampa.color_ramp.interpolation = "CONSTANT"
    r, g, b = color
    # Los colores muy oscuros (el violeta, el azul noche) necesitan un brillo más marcado para no ser una mancha
    oscuro = max(r, g, b) < 0.45
    sombra = (r * 0.50, g * 0.56, b * 0.66)
    sube = 0.16 if oscuro else 0.30
    brillo = (r + (1 - r) * sube, g + (1 - g) * sube, b + (1 - b) * sube)
    e0 = rampa.color_ramp.elements[0]
    e0.position = 0.0
    e0.color = (*sombra, 1)
    e1 = rampa.color_ramp.elements[1]
    e1.position = 0.22
    e1.color = (*color, 1)
    e2 = rampa.color_ramp.elements.new(0.80)
    e2.color = (*brillo, 1)
    plano = t.nodes.new("ShaderNodeEmission")
    t.links.new(difuso.outputs["BSDF"], a_color.inputs["Shader"])
    t.links.new(a_color.outputs["Color"], rampa.inputs["Fac"])
    t.links.new(rampa.outputs["Color"], plano.inputs["Color"])
    t.links.new(plano.outputs["Emission"], salida.inputs["Surface"])
    return m


def material_contorno():
    """El borde oscuro del dibujo: una cáscara un poco más grande que solo se ve por atrás."""
    m = bpy.data.materials.new("contorno")
    m.use_nodes = True
    m.use_backface_culling = True
    t = m.node_tree
    for n in list(t.nodes):
        t.nodes.remove(n)
    salida = t.nodes.new("ShaderNodeOutputMaterial")
    e = t.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (*CONTORNO, 1)
    t.links.new(e.outputs["Emission"], salida.inputs["Surface"])
    return m


MATS = {}


def mat(color, luz=0.0):
    """El material de un color (se arma una sola vez por color y por robot)."""
    clave = "contorno" if color == "contorno" else (tuple(round(c, 3) for c in color), luz)
    if clave not in MATS:
        # Los colores de arriba están escritos como se ven en pantalla; Blender los quiere «lineales»
        MATS[clave] = material_contorno() if color == "contorno" else material(str(clave), tuple(c**2.2 for c in color), luz)
    return MATS[clave]


# ── Piezas ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def terminar(ob, color, padre, contorno=0.05, luz=0.0):
    ob.data.materials.append(mat(color, luz))
    for p in ob.data.polygons:
        p.use_smooth = True
    if contorno and not luz:
        ob.data.materials.append(mat("contorno"))
        s = ob.modifiers.new("contorno", "SOLIDIFY")
        s.thickness = contorno
        s.offset = 1
        s.use_flip_normals = True
        s.use_rim = False
        s.material_offset = 1
    ob.parent = padre
    return ob


def caja(nombre, medida, pos, color, padre, bisel=0.0, contorno=0.05, luz=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    ob = bpy.context.object
    ob.name = nombre
    ob.scale = medida
    # Solo la medida: si también se «aplica» el lugar, la pieza después gira alrededor del centro del modelo y no del suyo
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bisel:
        b = ob.modifiers.new("bisel", "BEVEL")
        b.width = min(bisel, min(medida) * 0.49)
        b.segments = 6
    return terminar(ob, color, padre, contorno, luz)


def esfera(nombre, medida, pos, color, padre, contorno=0.05, luz=0.0):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.5, segments=24, ring_count=12, location=pos)
    ob = bpy.context.object
    ob.name = nombre
    ob.scale = medida
    # Solo la medida: si también se «aplica» el lugar, la pieza después gira alrededor del centro del modelo y no del suyo
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return terminar(ob, color, padre, contorno, luz)


def cono(nombre, r1, r2, alto, pos, color, padre, contorno=0.0, luz=0.0):
    bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=r1, radius2=r2, depth=alto, location=pos)
    ob = bpy.context.object
    ob.name = nombre
    return terminar(ob, color, padre, contorno, luz)


def vacio(nombre, pos=(0, 0, 0), padre=None):
    ob = bpy.data.objects.new(nombre, None)
    ob.location = pos
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = padre
    return ob


def texto(nombre, t, alto, pos, color, padre):
    """Un signo en el visor (? o !), parado sobre la cara de adelante."""
    bpy.ops.object.text_add(location=pos, rotation=(math.radians(90), 0, 0))
    ob = bpy.context.object
    ob.name = nombre
    ob.data.body = t
    ob.data.align_x = "CENTER"
    ob.data.align_y = "CENTER"
    ob.data.size = alto
    ob.data.extrude = 0.01
    ob.data.materials.append(mat(color, 1.0))
    ob.parent = padre
    return ob


# ── Escena ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def escena():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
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
    mundo = bpy.data.worlds.new("mundo")
    mundo.use_nodes = True
    fondo = mundo.node_tree.nodes["Background"]
    fondo.inputs["Color"].default_value = (0.55, 0.62, 0.75, 1)
    fondo.inputs["Strength"].default_value = 0.2
    s.world = mundo
    # La cámara del juego: sin perspectiva, 30° hacia abajo, girada 45°
    cam = bpy.data.objects.new("camara", bpy.data.cameras.new("camara"))
    s.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = ANCHO_VISTA
    mira = Vector((0, 0, MIRA_Z))
    d = 12
    cam.location = mira + Vector((d * math.cos(math.radians(30)) / math.sqrt(2), -d * math.cos(math.radians(30)) / math.sqrt(2), d * math.sin(math.radians(30))))
    cam.rotation_euler = (mira - cam.location).to_track_quat("-Z", "Y").to_euler()
    s.camera = cam
    # Luz principal desde arriba a la izquierda (como en el resto de la oficina) y un relleno suave del otro lado
    for nombre, desde, fuerza in (("sol", (-0.5, -1.6, 2.2), 1.15), ("relleno", (1.6, 0.4, 0.8), 0.2)):
        luz = bpy.data.objects.new(nombre, bpy.data.lights.new(nombre, "SUN"))
        luz.data.energy = fuerza
        # Sin sombras arrojadas: con tres tonos planos, la sombra suave de una pieza sobre otra sale como un punteado
        luz.data.use_shadow = False
        s.collection.objects.link(luz)
        luz.rotation_euler = (-Vector(desde)).to_track_quat("-Z", "Y").to_euler()
    return s


def lista(args, clave):
    return {int(x) for x in args[args.index(clave) + 1].split(",")} if clave in args else None
