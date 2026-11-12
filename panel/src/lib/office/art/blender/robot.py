"""
Arte de la Oficina hecho en Blender: arma los robots del equipo en 3D con código y saca sus animaciones como tiras de 4
cuadros, con el mismo nombre y formato que las de Qwen (`robot-N-fila-M.png`), para que las tome `art/clean.mjs`.

Como la cámara no se mueve y cada robot es siempre el mismo modelo, todos los cuadros salen del mismo tamaño, con las
mismas proporciones y la misma luz: lo que con imágenes generadas había que corregir después (cabezones, enanos, otro
robot de espaldas). Los diez comparten el esqueleto (cabeza con visor, torso, dos brazos con tenazas, propulsor) y las
animaciones; cada uno tiene su forma, sus colores y sus accesorios en `DISENOS`.

No borra nada: escribe en `art/blender/raw/`, y el limpiador pone esas imágenes por encima de las de `art/raw/`.

Uso (desde `panel/`, con la ruta de tu Blender):
  blender --background --python src/lib/office/art/blender/robot.py
  blender --background --python src/lib/office/art/blender/robot.py -- --robots 3,7 --filas 1,3

La vista es la del juego: isométrica 2:1 (la cámara mira 30° hacia abajo, girada 45°). El modelo mira hacia -Y, que en
pantalla es «abajo a la izquierda», como pide el juego para las filas de frente; de espaldas se lo gira 180°.
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
SALIDA = os.path.join(AQUI, "raw")
TMP = os.path.join(AQUI, "tmp")
LADO = 512  # píxeles de cada cuadro (el limpiador lo achica a la medida del juego)
ANCHO_VISTA = 4.4  # unidades de Blender que entran en el cuadro
MIRA_Z = 0.95  # altura a la que apunta la cámara

# ── Colores que comparten todos ────────────────────────────────────────────────────────────────────────────────────
VISOR = (0.012, 0.016, 0.05)
CONTORNO = (0.012, 0.03, 0.07)
CIAN = (0.10, 0.95, 1.0)
CUBO = (0.05, 0.55, 0.95)
TECLADO_FONDO = (0.05, 0.08, 0.34)
TECLADO_BORDE = (0.25, 0.85, 1.0)
TECLA = (0.42, 0.52, 1.0)
ALERTA = (1.0, 0.25, 0.25)
AMARILLO = (1.0, 0.85, 0.2)
GRIS = (0.16, 0.18, 0.24)

# ── Los diez robots ────────────────────────────────────────────────────────────────────────────────────────────────
# cabeza: (ancho, fondo, alto, redondeo) · torso: (ancho, fondo, alto, redondeo) · visor: "caja" u "ovalo"
# ojos: "cuadrado", "redondo", "alto" o "cruz" · accesorios: antenas, orejas, auriculares, hélices, capa, franja…
DISENOS = {
    1: dict(  # blanco y redondo, con una antena y la oreja celeste
        cabeza=(1.18, 1.10, 1.02, 0.46), color_cabeza=(0.86, 0.90, 0.95), torso=(0.66, 0.58, 0.60, 0.24), color_torso=(0.78, 0.83, 0.90),
        manos=(0.86, 0.90, 0.95), visor="ovalo", ojos="alto", luz=CIAN, llama=(0.10, 0.62, 1.0),
        antenas=[(0.0, 0.34, CIAN)], orejas=(0.25, 0.80, 0.95), detalle=(0.25, 0.80, 0.95),
    ),
    2: dict(  # cubo violeta oscuro con dos antenas
        cabeza=(1.20, 1.12, 0.96, 0.10), color_cabeza=(0.40, 0.28, 0.66), torso=(0.78, 0.70, 0.40, 0.08), color_torso=(0.30, 0.20, 0.52),
        manos=(0.46, 0.34, 0.72), visor="caja", ojos="alto", luz=(0.72, 0.36, 1.0), llama=(0.80, 0.30, 1.0),
        antenas=[(-0.32, 0.36, (0.80, 0.40, 1.0)), (0.32, 0.36, (0.80, 0.40, 1.0))], detalle=(0.62, 0.30, 0.95),
    ),
    3: dict(  # menta, de caja redondeada
        cabeza=(1.16, 0.98, 0.90, 0.24), color_cabeza=(0.30, 0.86, 0.62), torso=(0.60, 0.52, 0.60, 0.15), color_torso=(0.10, 0.62, 0.42),
        manos=(0.30, 0.86, 0.62), visor="caja", ojos="cuadrado", luz=CIAN, llama=(0.10, 0.62, 1.0),
        orejas=(0.10, 0.62, 0.42), detalle=CIAN,
    ),
    4: dict(  # cabeza azul noche con auriculares celestes y cuerpo naranja
        cabeza=(1.10, 1.04, 1.00, 0.46), color_cabeza=(0.17, 0.24, 0.52), torso=(0.74, 0.68, 0.64, 0.28), color_torso=(1.0, 0.50, 0.08),
        manos=(1.0, 0.50, 0.08), visor="ovalo", ojos="cuadrado", luz=(1.0, 0.62, 0.12), llama=(1.0, 0.55, 0.10),
        antenas=[(0.0, 0.22, (0.95, 0.97, 1.0))], auriculares=(0.12, 0.78, 0.95), detalle=(0.12, 0.78, 0.95),
    ),
    5: dict(  # el encapuchado azul, con capa
        cabeza=(1.06, 1.00, 0.98, 0.44), color_cabeza=(0.20, 0.32, 0.72), torso=(0.60, 0.52, 0.62, 0.18), color_torso=(0.15, 0.24, 0.58),
        manos=(0.52, 0.58, 0.72), visor="ovalo", ojos="alto", luz=CIAN, llama=(0.10, 0.80, 1.0),
        orejas=(0.36, 0.40, 0.52), capa=(0.13, 0.20, 0.56), detalle=(0.36, 0.40, 0.52),
    ),
    6: dict(  # cúpula de vidrio sobre un cuerpo coral
        cabeza=(1.20, 1.14, 1.06, 0.50), color_cabeza=(0.72, 0.82, 0.92), torso=(1.04, 0.96, 0.54, 0.24), color_torso=(0.95, 0.38, 0.36),
        manos=(0.95, 0.38, 0.36), visor="ovalo", ojos="cruz", luz=CIAN, llama=(0.10, 0.80, 1.0), detalle=CIAN, visor_grande=True,
    ),
    7: dict(  # blanco de caja, con detalles naranjas y la antena roja
        cabeza=(1.08, 0.98, 0.92, 0.16), color_cabeza=(0.84, 0.86, 0.90), torso=(0.62, 0.54, 0.62, 0.12), color_torso=(0.70, 0.73, 0.80),
        manos=(0.84, 0.86, 0.90), visor="caja", ojos="cruz", luz=CIAN, llama=(0.10, 0.55, 1.0),
        antenas=[(0.0, 0.26, (1.0, 0.22, 0.12))], orejas=(1.0, 0.58, 0.10), detalle=(1.0, 0.58, 0.10),
    ),
    8: dict(  # verde militar, de ojos ámbar
        cabeza=(1.14, 1.00, 0.98, 0.14), color_cabeza=(0.18, 0.62, 0.30), torso=(0.68, 0.56, 0.66, 0.12), color_torso=(0.12, 0.48, 0.22),
        manos=(0.18, 0.62, 0.30), visor="caja", ojos="alto", luz=(1.0, 0.80, 0.25), llama=(1.0, 0.55, 0.10),
        orejas=(1.0, 0.70, 0.20), detalle=(0.30, 1.0, 0.35),
    ),
    9: dict(  # lila, achatado, con dos hélices arriba
        cabeza=(1.30, 1.20, 0.84, 0.38), color_cabeza=(0.62, 0.48, 0.95), torso=(0.62, 0.56, 0.52, 0.22), color_torso=(0.50, 0.36, 0.86),
        manos=(0.62, 0.48, 0.95), visor="ovalo", ojos="alto", luz=CIAN, llama=(0.10, 0.80, 1.0),
        helices=(0.74, 0.62, 1.0), orejas=(0.50, 0.36, 0.86), detalle=CIAN,
    ),
    10: dict(  # rojo, con una franja amarilla
        cabeza=(1.12, 1.04, 0.98, 0.34), color_cabeza=(0.80, 0.10, 0.10), torso=(0.70, 0.62, 0.62, 0.20), color_torso=(0.62, 0.06, 0.07),
        manos=(0.80, 0.10, 0.10), visor="caja", ojos="cruz", luz=CIAN, llama=(0.10, 0.80, 1.0),
        orejas=(0.62, 0.06, 0.07), franja=(1.0, 0.80, 0.10), detalle=(1.0, 0.80, 0.10),
    ),
}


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


def figura(nombre, piezas, pos, color, padre):
    """Una figura plana sobre el visor (mirando hacia adelante): una lista de piezas, cada una con sus puntos (costado, alto)."""
    malla = bpy.data.meshes.new(nombre)
    verts, caras = [], []
    for pieza in piezas:
        base = len(verts)
        verts += [(x, 0, z) for x, z in pieza]
        caras.append(list(range(base, base + len(pieza))))
    malla.from_pydata(verts, [], caras)
    ob = bpy.data.objects.new(nombre, malla)
    ob.location = pos
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(mat(color, 1.0))
    ob.parent = padre
    return ob


class Brazo:
    """
    Un brazo de robot: hombro, dos tramos con su codo y una tenaza en la punta. La pose dice adónde va la muñeca y el
    codo se acomoda solo (hacia afuera y atrás), así cualquier animación sirve sin pensar ángulos.
    """

    LARGO = 0.34  # cada tramo

    def __init__(self, lado, hombro, color, padre):
        self.lado = lado
        self.hombro = Vector(hombro)
        esfera("hombro", (0.21, 0.21, 0.21), hombro, GRIS, padre, contorno=0.03)
        self.tramos = [caja("brazo", (0.13, 0.13, self.LARGO + 0.04), (0, 0, 0), color, padre, bisel=0.05, contorno=0.04) for _ in range(2)]
        self.codo = esfera("codo", (0.18, 0.18, 0.18), (0, 0, 0), GRIS, padre, contorno=0.03)
        # La tenaza: una muñeca y dos dedos con la punta doblada hacia adentro, que se abren y cierran
        self.muneca = vacio("muneca", (0, 0, 0), padre)
        cono("puno", 0.10, 0.13, 0.10, (0, 0, 0.03), GRIS, self.muneca, contorno=0.03)
        self.dedos = []
        for s in (-1, 1):
            eje = vacio("dedo", (s * 0.065, 0, 0.07), self.muneca)
            caja("dedo_1", (0.09, 0.16, 0.20), (0, 0, 0.09), color, eje, bisel=0.03, contorno=0.035)
            punta = caja("dedo_2", (0.09, 0.16, 0.15), (-s * 0.045, 0, 0.225), color, eje, bisel=0.03, contorno=0.035)
            punta.rotation_euler = (0, math.radians(-s * 40), 0)
            self.dedos.append((s, eje))

    def pose(self, destino, abre=14):
        """Lleva la muñeca a `destino` (si no llega, hasta donde da el brazo) y abre la tenaza `abre` grados."""
        largo = self.LARGO
        v = Vector(destino) - self.hombro
        d = max(0.12, min(v.length, 2 * largo - 0.01))
        u = v.normalized()
        polo = Vector((self.lado * 0.7, 0.55, -0.45))
        polo = (polo - u * polo.dot(u)).normalized()
        codo = self.hombro + u * (d / 2) + polo * math.sqrt(max(largo * largo - d * d / 4, 0))
        mano = self.hombro + u * d
        for tramo, a, b in ((self.tramos[0], self.hombro, codo), (self.tramos[1], codo, mano)):
            tramo.location = (a + b) / 2
            tramo.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler()
        self.codo.location = codo
        self.muneca.location = mano
        self.muneca.rotation_euler = (mano - codo).to_track_quat("Z", "Y").to_euler()
        for s, eje in self.dedos:
            eje.rotation_euler = (0, math.radians(s * abre), 0)


class Robot:
    """Un robot del equipo armado según su diseño (`DISENOS`)."""

    def __init__(self, d):
        self.d = d
        luz = d["luz"]
        cw, cd, ch, cb = d["cabeza"]
        tw, td, th, tb = d["torso"]
        self.raiz = vacio("robot")
        # Todo lo que se inclina al volar cuelga de `cuerpo`; gira sobre el pecho
        self.cuerpo = vacio("cuerpo", (0, 0, 0.95), self.raiz)
        c = self.cuerpo
        # La cabeza se apoya sobre el torso
        self.cabeza = vacio("cabeza", (0, 0, -0.10 + th / 2 + ch / 2 - 0.06), c)
        h = self.cabeza
        caja("casco", (cw, cd, ch), (0, 0, 0), d["color_cabeza"], h, bisel=cb)
        # El visor: una pantalla oscura adelante. En las cabezas redondas es un óvalo hundido en la cabeza.
        grande = d.get("visor_grande", False)
        if d["visor"] == "ovalo":
            vw, vh = (cw * 0.80, ch * 0.62) if grande else (cw * 0.70, ch * 0.46)
            self.frente = -cd / 2 - 0.088
            esfera("marco", (vw + 0.05, 0.34, vh + 0.05), (0, -cd / 2 + 0.118, -0.04), luz, h, luz=1.0)
            esfera("visor", (vw, 0.36, vh), (0, -cd / 2 + 0.10, -0.04), VISOR, h, luz=1.0)
        else:
            vw, vh = cw * 0.74, ch * 0.54
            self.frente = -cd / 2 - 0.055
            caja("marco", (vw + 0.08, 0.10, vh + 0.08), (0, -cd / 2 + 0.015, -0.04), luz, h, bisel=0.12, luz=1.0)
            caja("visor", (vw, 0.10, vh), (0, -cd / 2, -0.04), VISOR, h, bisel=0.10, luz=1.0)
        yf = self.frente
        # Las caras del visor: se muestra una por vez
        self.caras = {}
        ojos = vacio("ojos", padre=h)
        sep = vw * 0.24
        for x in (-sep, sep):
            forma = d["ojos"]
            if forma == "cuadrado":
                caja("ojo", (0.15, 0.03, 0.18), (x, yf, -0.04), luz, ojos, bisel=0.02, luz=1.0)
            elif forma == "alto":
                esfera("ojo", (0.13, 0.05, 0.24), (x, yf, -0.04), luz, ojos, luz=1.0)
            elif forma == "redondo":
                esfera("ojo", (0.17, 0.05, 0.17), (x, yf, -0.04), luz, ojos, luz=1.0)
            else:  # cruz
                caja("ojo", (0.19, 0.03, 0.07), (x, yf, -0.04), luz, ojos, luz=1.0)
                caja("ojo", (0.07, 0.03, 0.19), (x, yf, -0.04), luz, ojos, luz=1.0)
        self.caras["ojos"] = ojos
        feliz = vacio("feliz", padre=h)
        for x in (-sep, sep):
            figura("arco", [[(-0.10, -0.06), (-0.06, -0.08), (0.0, 0.01), (0.0, 0.07)], [(0.10, -0.06), (0.0, 0.07), (0.0, 0.01), (0.06, -0.08)]], (x, yf, -0.04), luz, feliz)
        self.caras["feliz"] = feliz
        dormido = vacio("dormido", padre=h)
        for x in (-sep, sep):
            caja("raya", (0.14, 0.03, 0.035), (x, yf, -0.07), GRIS, dormido, contorno=0, luz=1.0)
        self.caras["dormido"] = dormido
        self.caras["pregunta"] = texto("pregunta", "?", 0.42, (0, yf, -0.05), luz, h)
        self.caras["error"] = texto("error", "!", 0.42, (0, yf, -0.05), ALERTA, h)
        self.caras["rayo"] = figura("rayo", [[(0.07, 0.17), (-0.11, -0.03), (0.02, -0.03)], [(-0.07, -0.19), (0.11, 0.01), (-0.02, 0.01)]], (0, yf, -0.04), AMARILLO, h)

        # ── Accesorios de la cabeza ──
        if d.get("orejas"):
            for lado in (-1, 1):
                o = cono("oreja", 0.20, 0.20, 0.08, (lado * (cw / 2 + 0.02), 0.04, -0.04), d["orejas"], h, contorno=0.04)
                o.rotation_euler = (0, math.radians(90), 0)
                o2 = cono("oreja_luz", 0.10, 0.10, 0.03, (lado * (cw / 2 + 0.065), 0.04, -0.04), d["detalle"], h, luz=1.0)
                o2.rotation_euler = (0, math.radians(90), 0)
        if d.get("auriculares"):
            for lado in (-1, 1):
                o = cono("auricular", 0.27, 0.27, 0.16, (lado * (cw / 2 + 0.04), 0.02, -0.06), d["auriculares"], h, contorno=0.04)
                o.rotation_euler = (0, math.radians(90), 0)
            bpy.ops.mesh.primitive_torus_add(major_radius=cw / 2 + 0.04, minor_radius=0.055, location=(0, 0.02, -0.06), rotation=(math.radians(90), 0, 0))
            terminar(bpy.context.object, d["auriculares"], h, contorno=0.03)
        for x, alto, color in d.get("antenas", []):
            cono("antena", 0.028, 0.028, alto, (x, 0.05, ch / 2 + alto / 2 - 0.03), GRIS, h, contorno=0.02)
            esfera("antena_punta", (0.15, 0.15, 0.15), (x, 0.05, ch / 2 + alto + 0.02), color, h, luz=1.0)
        # Las hélices: giran (un cuarto de vuelta distinto en cada cuadro)
        self.helices = []
        if d.get("helices"):
            for x in (-0.36, 0.36):
                cono("eje", 0.035, 0.035, 0.20, (x, 0.05, ch / 2 + 0.07), GRIS, h, contorno=0.02)
                eje = vacio("helice", (x, 0.05, ch / 2 + 0.19), h)
                for a in (0, 90):
                    pala = caja("pala", (0.56, 0.11, 0.035), (0, 0, 0), d["helices"], eje, bisel=0.015, contorno=0.03)
                    pala.rotation_euler = (0, 0, math.radians(a))
                self.helices.append(eje)

        # ── Torso, propulsor y llama ──
        caja("torso", (tw, td, th), (0, 0, -0.10), d["color_torso"], c, bisel=tb)
        caja("pecho_luz", (0.12, 0.03, 0.07), (0, -td / 2 - 0.02, -0.07), d["detalle"], c, luz=1.0)
        if d.get("franja"):
            caja("franja", (tw + 0.03, td + 0.03, 0.13), (0, 0, -0.18), d["franja"], c, bisel=tb, contorno=0)
        if d.get("capa"):
            # La capa: cuelga de los hombros hacia atrás, más ancha abajo
            capa = cono("capa", 0.62, 0.34, 1.0, (0, td / 2 + 0.10, -0.34), d["capa"], c, contorno=0.04)
            capa.scale = (1, 0.36, 1)
            capa.rotation_euler = (math.radians(-14), 0, 0)
        base = -0.10 - th / 2
        cono("aro", 0.24, 0.24, 0.05, (0, 0, base), d["detalle"], c, luz=1.0)
        cono("propulsor", 0.20, 0.13, 0.14, (0, 0, base - 0.06), GRIS, c, contorno=0.03)
        cono("tobera", 0.13, 0.17, 0.08, (0, 0, base - 0.16), GRIS, c, contorno=0.03)
        fuego = d["llama"]
        claro = tuple(v + (1 - v) * 0.6 for v in fuego)
        self.base = base
        self.llama = vacio("llama", (0, 0, base - 0.20), c)
        cono("llama_afuera", 0.0, 0.17, 0.40, (0, 0, -0.20), fuego, self.llama, luz=1.0)
        cono("llama_adentro", 0.0, 0.10, 0.26, (0, 0, -0.13), claro, self.llama, luz=1.0)
        # La estela del vuelo: bolas de luz cada vez más chicas, del propulsor hacia atrás
        self.estela = [esfera("estela", (1, 1, 1), (0, 0, -1), fuego if i % 3 else claro, c, luz=1.0) for i in range(14)]
        self.chispas = [caja("chispa", (0.08, 0.08, 0.08), (0, 0, -1), fuego, c, luz=1.0) for _ in range(10)]
        # Los brazos: salen de los hombros y terminan en una tenaza (las poses dicen adónde va cada una)
        self.mano_x = tw / 2 + 0.28
        self.brazos = [Brazo(lado, (lado * (tw / 2 + 0.03), 0, -0.10 + th / 2 - 0.13), d["manos"], c) for lado in (-1, 1)]
        # Lo que lleva o usa (escondido salvo en su animación)
        # Dónde lleva el cubo: delante del pecho, entre las dos tenazas (igual en los diez). El cubo lo dibuja el juego,
        # de su color; acá solo va la pose de agarrarlo, y `main` avisa en qué punto del cuadro queda
        self.agarre = vacio("agarre", (0, -0.64, -0.14), c)
        # El teclado de luz: uno solo, ancho, delante del robot. En el juego el robot trabaja de espaldas: para que su
        # cuerpo no lo tape, la animación lo gira de tres cuartos (ver `filas`)
        self.teclado = vacio("teclado", (0, -td / 2 - 0.56, -0.18), c)
        self.teclado.rotation_euler = (math.radians(-16), 0, 0)
        self.teclas = []
        for ancho, x, y, giro, cols in ((1.36, 0, 0, 0, 8),):
            panel = vacio("panel", (x, y, 0), self.teclado)
            panel.rotation_euler = (0, 0, math.radians(giro))
            caja("borde", (ancho + 0.12, 0.52, 0.02), (0, 0, -0.014), TECLADO_BORDE, panel, contorno=0, luz=1.0)
            caja("fondo", (ancho, 0.40, 0.02), (0, 0, 0), TECLADO_FONDO, panel, contorno=0, luz=1.0)
            paso = ancho / cols
            for fila in range(3):
                for k in range(cols):
                    lugar = ((k - (cols - 1) / 2) * paso, (fila - 1) * 0.125, 0.016)
                    caja("tecla", (paso * 0.70, 0.085, 0.02), lugar, TECLA, panel, contorno=0, luz=1.0)
                    self.teclas.append((panel, giro, lugar))
        # Las teclas que se encienden al apretarlas (cambian de lugar en cada cuadro)
        self.destellos = [caja("destello", (0.15, 0.10, 0.03), (0, 0, 0), (1.0, 1.0, 1.0), self.teclado, contorno=0, luz=1.0) for _ in range(6)]

    def pose(self, **p):
        """Acomoda el robot. Todo es opcional; sin nada, queda quieto mirando al frente."""
        g = math.radians
        self.raiz.rotation_euler = (0, 0, g(p.get("giro", 0)))
        self.raiz.location = (0, 0, p.get("sube", 0))
        self.cuerpo.rotation_euler = (g(p.get("inclina", 0)), g(p.get("ladea", 0)), 0)
        self.cabeza.rotation_euler = (g(p.get("cabeza_baja", 0)), g(p.get("cabeza_ladea", 0)), g(p.get("cabeza_gira", 0)))
        cara = p.get("cara", "ojos")
        for nombre, ob in self.caras.items():
            ver = nombre == cara
            for o in [ob, *ob.children_recursive]:
                o.hide_render = not ver
        semilla = p.get("semilla", 0)
        for i, eje in enumerate(self.helices):
            eje.rotation_euler = (0, 0, g(semilla * 38 + i * 20))
        # Tenazas: (costado, adelante, arriba) respecto de su lugar de descanso, una por brazo. Con `teclea`, van sobre
        # los paneles de los costados del teclado y suben y bajan (cuánto, una por brazo)
        teclea = p.get("teclea")
        for i, (brazo, lado, clave) in enumerate(zip(self.brazos, (-1, 1), ("mano_izq", "mano_der"))):
            if teclea:
                t = self.teclado.location
                brazo.pose((lado * 0.38, t.y + 0.20, t.z + 0.17 + teclea[i]), p.get("pinza", 10))
                continue
            if p.get("agarra"):
                # Las tenazas, cerradas a los costados del cubo
                brazo.pose((lado * 0.33, -0.60, -0.16), p.get("pinza", 4))
                continue
            dx, dy, dz = p.get(clave, (0, 0, 0))
            brazo.pose((lado * (self.mano_x + dx), -0.04 - dy, -0.22 + dz), p.get("pinza", 14))
        largo = p.get("llama", 1.0)
        self.llama.scale = (1 + (largo - 1) * 0.45, 1 + (largo - 1) * 0.45, largo)
        for o in [self.llama, *self.llama.children]:
            o.hide_render = largo <= 0
        z0 = self.base - 0.25
        # La estela: solo volando (`estela` es su largo)
        est = p.get("estela", 0)
        for i, e in enumerate(self.estela):
            e.hide_render = est <= 0
            f = (i + ((semilla * 0.37) % 1)) / len(self.estela)
            a = i * 2.1 + semilla * 1.3
            ancho = 0.05 + f * 0.16
            e.location = (math.cos(a) * ancho, math.sin(a) * ancho, z0 - 0.15 - f * est)
            t = 0.30 * (1 - f) + 0.05
            e.scale = (t, t, t * 1.3)
        # Chispas que caen de la llama: `semilla` las cambia de lugar en cada cuadro
        n = p.get("chispas", 0)
        for i, c in enumerate(self.chispas):
            c.hide_render = i >= n or largo <= 0
            a = (i * 2.4 + semilla * 1.7) % 6.283
            lejos = 0.15 + ((i * 7 + semilla * 3) % 10) / 10 * 0.35 * max(1.0, largo * 0.8)
            c.location = (math.cos(a) * 0.10 * (1 + lejos), math.sin(a) * 0.10 * (1 + lejos), z0 + 0.10 - 0.34 * largo - lejos * 0.2)
            t = 0.6 + ((i + semilla) % 3) * 0.3
            c.scale = (t, t, t)
        for o in self.teclado.children_recursive:
            o.hide_render = not p.get("teclado", False)
        for i, destello in enumerate(self.destellos):
            panel, giro, lugar = self.teclas[(i * 7 + semilla * 5 + i * semilla) % len(self.teclas)]
            destello.location = panel.matrix_basis @ Vector((lugar[0], lugar[1], 0.022))
            destello.rotation_euler = (0, 0, g(giro))


# ── Las animaciones (una fila de 4 cuadros cada una; mismo orden que `frameOf` en sprites.ts) ───────────────────────────
def filas():
    f = {}
    # 1 · Flotando: sube y baja apenas, las manos acompañan
    f[1] = [dict(sube=s, mano_izq=(0, 0, m), mano_der=(0, 0, -m), llama=l, semilla=i) for i, (s, m, l) in enumerate([(0, 0.02, 1.0), (0.04, 0.04, 1.15), (0.06, 0.0, 1.0), (0.03, -0.03, 0.9)])]
    # 2 · Trabajando, de espaldas y girado de tres cuartos (así se le ve el teclado de luz), tecleando
    f[2] = [
        dict(giro=126, cabeza_gira=24, cabeza_baja=8, teclado=True, llama=0.7, chispas=2, semilla=i, teclea=(a, b))
        for i, (a, b) in enumerate([(0.09, 0), (0, 0.09), (0.09, 0.03), (0.02, 0.07)])
    ]
    # 3 y 4 · Volando hacia adelante y hacia atrás: inclinado, con la cabeza levantada (que se le vean los ojos), las
    # manos atrás y la estela
    vuelo = [(0.0, 2.2), (0.03, 2.5), (0.05, 2.3), (0.02, 2.7)]
    f[3] = [dict(inclina=30, cabeza_baja=-26, sube=s, llama=l, estela=1.5, chispas=10, semilla=i, mano_izq=(0.02, -0.26, -0.10), mano_der=(0.02, -0.26, -0.10)) for i, (s, l) in enumerate(vuelo)]
    f[4] = [dict(giro=180, **p) for p in f[3]]
    # 5 · Llevando un cubo con las dos tenazas adelante (el cubo lo pone el juego: ver `agarre`)
    f[5] = [dict(inclina=16, cabeza_baja=-12, sube=s, llama=l * 0.75, estela=0.9, chispas=8, semilla=i, agarra=True) for i, (s, l) in enumerate(vuelo)]
    # 6 · Consulta: un signo de pregunta en el visor y levanta la mano
    f[6] = [dict(cara="pregunta", cabeza_ladea=l, mano_der=(0.04, 0.0, h), llama=1.0, semilla=i, sube=0.02 * (i % 2)) for i, (h, l) in enumerate([(0.55, 0), (0.82, 5), (0.90, 8), (0.82, 5)])]
    # 7 · Festejo: contento, con los brazos arriba y las tenazas abiertas
    f[7] = [dict(cara="feliz", sube=s, llama=l, chispas=8, semilla=i, pinza=24 + 10 * (i % 2), mano_izq=(0.30, 0, h), mano_der=(0.30, 0, h)) for i, (s, h, l) in enumerate([(0, 0.35, 1.0), (0.14, 0.85, 1.6), (0.24, 1.0, 2.0), (0.12, 0.85, 1.5)])]
    # 8 · Sin batería (cuadros 1 y 2: apagado, caído) y cargándose (3 y 4: el rayo en el visor)
    f[8] = [
        dict(cara="dormido", cabeza_baja=18, sube=-0.14, llama=0, mano_izq=(-0.04, 0, -0.16), mano_der=(-0.04, 0, -0.16)),
        dict(cara="dormido", cabeza_baja=22, sube=-0.16, llama=0, mano_izq=(-0.04, 0, -0.18), mano_der=(-0.04, 0, -0.18)),
        dict(cara="rayo", sube=-0.04, llama=0.5, chispas=2, semilla=2),
        dict(cara="rayo", sube=0, llama=0.8, chispas=3, semilla=3, mano_izq=(0, 0, 0.04), mano_der=(0, 0, 0.04)),
    ]
    # 9 · Error: el signo de admiración y tiembla
    f[9] = [dict(cara="error", ladea=l, cabeza_ladea=-l, llama=0.8, semilla=i, mano_izq=(0.06, 0, 0.10), mano_der=(0.06, 0, 0.10)) for i, l in enumerate([-5, 5, -4, 4])]
    return f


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


def en_cuadro(ob):
    """Dónde cae un objeto en el cuadro: (unidades a la derecha del centro, unidades arriba del piso)."""
    from bpy_extras.object_utils import world_to_camera_view

    bpy.context.view_layer.update()
    s = bpy.context.scene
    u, v, _ = world_to_camera_view(s, s.camera, ob.matrix_world.translation)
    return (round((u - 0.5) * ANCHO_VISTA, 3), round((v - 0.5) * ANCHO_VISTA + MIRA_Z * math.cos(math.radians(30)), 3))


def tira(archivos, destino):
    """Pega los cuadros en una fila (una sola imagen de 4 cuadros de ancho), como las tiras de Qwen."""
    cuadros = []
    for a in archivos:
        im = bpy.data.images.load(a)
        cuadros.append(np.array(im.pixels[:], dtype=np.float32).reshape(LADO, LADO, 4))
        bpy.data.images.remove(im)
    junto = np.concatenate(cuadros, axis=1)
    out = bpy.data.images.new("tira", LADO * len(cuadros), LADO, alpha=True)
    out.pixels.foreach_set(junto.ravel())
    out.filepath_raw = destino
    out.file_format = "PNG"
    out.save()
    bpy.data.images.remove(out)


def lista(args, clave):
    return {int(x) for x in args[args.index(clave) + 1].split(",")} if clave in args else None


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    robots = lista(args, "--robots")
    pedidas = lista(args, "--filas")
    os.makedirs(SALIDA, exist_ok=True)
    os.makedirs(TMP, exist_ok=True)
    px = LADO / ANCHO_VISTA
    for n, diseno in sorted(DISENOS.items()):
        if robots and n not in robots:
            continue
        nombre = f"robot-{n}"
        s = escena()
        robot = Robot(diseno)
        for fila, cuadros in sorted(filas().items()):
            if pedidas and fila not in pedidas:
                continue
            archivos = []
            for i, p in enumerate(cuadros):
                robot.pose(**p)
                if fila == 5:
                    # Para `HOLD` de draw.ts: ahí dibuja el juego el cubo
                    print(f"AGARRE {nombre} cuadro {i}: {en_cuadro(robot.agarre)}", flush=True)
                s.render.filepath = os.path.join(TMP, f"{nombre}-f{fila}-{i}.png")
                bpy.ops.render.render(write_still=True)
                archivos.append(s.render.filepath)
            tira(archivos, os.path.join(SALIDA, f"{nombre}-fila-{fila}.png"))
            print(f"· {nombre}-fila-{fila}.png", flush=True)
        # Para el limpiador: estas tiras ya están alineadas (no hay que medir ni corregir nada), cuántos píxeles mide
        # una unidad del modelo y en qué renglón del cuadro cae el piso (z = 0, debajo del robot)
        with open(os.path.join(SALIDA, f"{nombre}.json"), "w", encoding="utf-8") as f:
            json.dump({"alineado": True, "px_por_unidad": px, "piso": LADO / 2 + MIRA_Z * math.cos(math.radians(30)) * px, "hecho_con": "art/blender/robot.py"}, f)
    for a in os.listdir(TMP):
        os.remove(os.path.join(TMP, a))
    os.rmdir(TMP)


# Solo si se lo corre directo: `vos.py` importa este archivo para usar sus piezas
if __name__ == "__main__":
    main()
