"""
Los muebles de la **Oficina** (la sala de día, con personas): el escritorio con sus tres monitores, la silla, la
planta, el archivero y el **archivador** (cerrado y con un cajón abierto). La **sala de reuniones**: su mesa larga, la
pizarra y las sillas de tres colores (de frente y de espaldas). Y la **cocina**, donde descansa el equipo: la heladera (cerrada y
abierta), la mesada con la cafetera, la pileta, el microondas y las alacenas, el desayunador con sus banquetas, las
mesas con sus sillas, el sillón con su mesita, el dispenser de agua y el rincón de juegos (la tele con la consola y su
sillón, visto de atrás), las dos máquinas expendedoras (de gaseosas y de snacks) y el **rincón de lectura** (la
biblioteca alta de cubos —completa y sin el libro que alguien se llevó, de costado y de frente—, el sillón individual
—de frente y de costado—, la mesita, la lámpara de pie y la alfombra). La **biblioteca** baja va de
adorno contra la pared. Y la **aspiradora** robot (despierta, dormida y contenta), su base y el **dron** de cuatro
hélices, blancos con detalles azules. Blancos y grises claros con
acentos de color, sin contorno oscuro y con sombras suaves: una oficina de día.

Medidas: **una unidad es una baldosa del piso**, y el «y» del juego (hacia abajo a la izquierda) es −Y de Blender. El
origen de cada mueble es el punto del piso por el que el juego lo ubica (`piezas` en `atlas-clara.ts` trae dónde cae
ese punto dentro del dibujo). Del escritorio se anota además dónde quedan las pantallas de sus monitores, para que el
juego dibuje encima lo que hace el agente.

Escribe en `art/blender/raw-clara/` (`<mueble>.png` y `clara.json`); `art/light.mjs` arma con eso `atlas-clara.ts`.

Uso (desde `panel/`):  blender --background --python src/lib/office/art/blender/oficina_clara.py
                       (`-- --solo escritorio,silla` para algunos)
"""
import json
import math
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import robot as R  # noqa: E402

SALIDA = os.path.join(AQUI, "raw-clara")
# Píxeles del render por unidad de pantalla: 4 veces lo que mide en el atlas (una baldosa = 32 px del juego de ancho,
# el atlas va al doble; a lo ancho, una unidad hacia +X mide cos 45° unidades de pantalla)
PX = 4 * 2 * 16 / math.cos(math.radians(45))

BLANCO = (0.97, 0.98, 1.0)
GRIS = (0.80, 0.84, 0.90)
GRIS_MEDIO = (0.60, 0.66, 0.74)
GRIS_OSCURO = (0.30, 0.35, 0.44)
AZUL = (0.22, 0.47, 0.88)
AZUL_SUAVE = (0.62, 0.76, 0.95)
LIMA = (0.70, 0.84, 0.28)
MADERA = (0.88, 0.76, 0.58)
VERDE = (0.33, 0.68, 0.36)
VERDE_OSCURO = (0.22, 0.52, 0.30)
PANTALLA = (0.09, 0.14, 0.26)
NARANJA = (0.98, 0.62, 0.22)

g = math.radians
MATS = {}


def mat(color, luz=0.0):
    """Como el de los robots (tres tonos planos), pero con la sombra suave de una oficina de día."""
    clave = (tuple(round(c, 3) for c in color), luz)
    if clave in MATS:
        return MATS[clave]
    lin = tuple(c**2.2 for c in color)
    m = bpy.data.materials.new(str(clave))
    m.use_nodes = True
    t = m.node_tree
    for n in list(t.nodes):
        t.nodes.remove(n)
    salida = t.nodes.new("ShaderNodeOutputMaterial")
    plano = t.nodes.new("ShaderNodeEmission")
    if luz:
        plano.inputs["Color"].default_value = (*lin, 1)
        plano.inputs["Strength"].default_value = luz
    else:
        difuso = t.nodes.new("ShaderNodeBsdfDiffuse")
        difuso.inputs["Color"].default_value = (1, 1, 1, 1)
        a_color = t.nodes.new("ShaderNodeShaderToRGB")
        rampa = t.nodes.new("ShaderNodeValToRGB")
        rampa.color_ramp.interpolation = "CONSTANT"
        r, gg, b = color
        sombra = tuple(c**2.2 for c in (r * 0.74, gg * 0.78, b * 0.86))
        media = tuple(c**2.2 for c in (r * 0.88, gg * 0.90, b * 0.94))
        e0 = rampa.color_ramp.elements[0]
        e0.position = 0.0
        e0.color = (*sombra, 1)
        e1 = rampa.color_ramp.elements[1]
        e1.position = 0.16
        e1.color = (*media, 1)
        e2 = rampa.color_ramp.elements.new(0.55)
        e2.color = (*lin, 1)
        t.links.new(difuso.outputs["BSDF"], a_color.inputs["Shader"])
        t.links.new(a_color.outputs["Color"], rampa.inputs["Fac"])
        t.links.new(rampa.outputs["Color"], plano.inputs["Color"])
    t.links.new(plano.outputs["Emission"], salida.inputs["Surface"])
    MATS[clave] = m
    return m


def terminar(ob, color, padre, luz=0.0):
    ob.data.materials.append(mat(color, luz))
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.parent = padre
    return ob


def caja(nombre, medida, pos, color, padre, bisel=0.0, luz=0.0, giro=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    ob = bpy.context.object
    ob.name = nombre
    ob.scale = medida
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.rotation_euler = (0, 0, g(giro))
    if bisel:
        b = ob.modifiers.new("bisel", "BEVEL")
        b.width = min(bisel, min(medida) * 0.49)
        b.segments = 5
    return terminar(ob, color, padre, luz)


def cilindro(nombre, radio, alto, pos, color, padre, luz=0.0, lados=32, radio2=None):
    if radio2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=lados, radius=radio, depth=alto, location=pos)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=lados, radius1=radio, radius2=radio2, depth=alto, location=pos)
    ob = bpy.context.object
    ob.name = nombre
    return terminar(ob, color, padre, luz)


def esfera(nombre, medida, pos, color, padre, luz=0.0):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.5, segments=24, ring_count=12, location=pos)
    ob = bpy.context.object
    ob.name = nombre
    ob.scale = medida
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return terminar(ob, color, padre, luz)


def escena(ancho, alto, mira):
    """La cámara del juego, con un cuadro de `ancho × alto` unidades de pantalla mirando al punto `mira`."""
    s = R.escena()
    MATS.clear()
    s.render.resolution_x = round(ancho * PX)
    s.render.resolution_y = round(alto * PX)
    cam = s.camera
    cam.data.ortho_scale = max(ancho, alto)
    m = Vector(mira)
    d = 14
    cam.location = m + Vector((d * math.cos(g(30)) / math.sqrt(2), -d * math.cos(g(30)) / math.sqrt(2), d * math.sin(g(30))))
    cam.rotation_euler = (m - cam.location).to_track_quat("-Z", "Y").to_euler()
    # Luz de día: más pareja que la de los robots
    for o in s.collection.objects:
        if o.type == "LIGHT":
            o.data.energy = 1.0 if o.name == "sol" else 0.45
    try:
        s.eevee.taa_render_samples = 32
    except Exception:
        pass
    return s


def en_pixeles(s, punto):
    bpy.context.view_layer.update()
    u, v, _ = world_to_camera_view(s, s.camera, Vector(punto))
    return [round(u * s.render.resolution_x, 2), round((1 - v) * s.render.resolution_y, 2)]


# ── El escritorio: la tapa, sus patas, un panel de color, dos monitores, el teclado y el mouse ─────────────────────────
def escritorio(raiz):
    # El agente se sienta del lado −Y (hacia la cámara) y mira hacia +Y: los tres monitores van en el borde de atrás, de
    # frente a él, en abanico. El del medio, más grande, lleva la cámara arriba: ahí se ven las llamadas con otro agente
    caja("tapa", (1.96, 0.80, 0.05), (0, 0, 0.735), BLANCO, raiz, bisel=0.02)
    for x in (-0.93, 0.93):
        caja("pata", (0.05, 0.74, 0.71), (x, 0, 0.355), GRIS, raiz, bisel=0.015)
    caja("panel", (1.82, 0.03, 0.34), (0, 0.35, 0.53), LIMA, raiz, bisel=0.01)
    caja("cajonera", (0.40, 0.58, 0.50), (0.68, 0.02, 0.25), GRIS, raiz, bisel=0.02)
    for z in (0.16, 0.36):
        caja("tirador", (0.16, 0.02, 0.02), (0.68, -0.28, z), GRIS_MEDIO, raiz)
    pantallas = []
    # (izquierda, medio, derecha: en ese orden las usa el juego. Los de los costados van girados hacia adentro, apuntando
    # a quien está sentado: con el giro positivo la pantalla del de la izquierda mira hacia +X, y al revés el otro)
    for x, y, giro, ancho, alto in ((-0.72, 0.10, 26, 0.64, 0.42), (0.0, 0.26, 0, 0.80, 0.50), (0.72, 0.10, -26, 0.64, 0.42)):
        eje = R.vacio("monitor", (x, y, 0.76), raiz)
        eje.rotation_euler = (0, 0, g(giro))
        cilindro("base", 0.12, 0.02, (0, 0, 0.01), GRIS_MEDIO, eje)
        caja("cuello", (0.05, 0.04, 0.18), (0, 0.02, 0.10), GRIS_MEDIO, eje)
        medio = 0.16 + alto / 2
        caja("marco", (ancho + 0.05, 0.035, alto + 0.05), (0, 0, medio), GRIS_OSCURO, eje, bisel=0.012)
        vidrio = caja("vidrio", (ancho, 0.01, alto), (0, -0.02, medio), PANTALLA, eje, luz=1.0)
        pantallas.append((vidrio, ancho / 2, alto / 2))
        if giro == 0:
            # La cámara, arriba del monitor del medio
            caja("camara", (0.10, 0.04, 0.035), (0, -0.005, medio + alto / 2 + 0.045), GRIS_OSCURO, eje, bisel=0.01)
    caja("teclado", (0.46, 0.15, 0.02), (-0.04, -0.22, 0.77), GRIS, raiz, bisel=0.008)
    esfera("mouse", (0.07, 0.10, 0.035), (0.30, -0.22, 0.775), GRIS, raiz)
    cilindro("taza", 0.04, 0.08, (-0.74, -0.22, 0.80), NARANJA, raiz)
    return pantallas


def silla(raiz, giro=0.0):
    # El respaldo queda del lado −Y: quien se sienta mira hacia +Y (a su escritorio)
    if giro:
        eje = R.vacio("silla_girada", (0, 0, 0), raiz)
        eje.rotation_euler = (0, 0, g(giro))
        raiz = eje
    cilindro("pie", 0.26, 0.03, (0, 0, 0.035), GRIS_OSCURO, raiz, lados=5)
    cilindro("poste", 0.035, 0.36, (0, 0, 0.23), GRIS_MEDIO, raiz)
    caja("asiento", (0.46, 0.46, 0.08), (0, 0, 0.45), AZUL, raiz, bisel=0.035)
    caja("soporte", (0.06, 0.04, 0.26), (0, -0.23, 0.56), GRIS_OSCURO, raiz)
    caja("respaldo", (0.44, 0.07, 0.46), (0, -0.25, 0.86), AZUL, raiz, bisel=0.03)


def planta(raiz):
    cilindro("maceta", 0.20, 0.36, (0, 0, 0.18), BLANCO, raiz, radio2=0.26)
    cilindro("tierra", 0.24, 0.02, (0, 0, 0.355), (0.42, 0.32, 0.24), raiz)
    hojas = [(0, 0, 0.95, 0, 0), (0.20, 0.06, 0.78, 24, 20), (-0.20, -0.04, 0.80, -26, -10), (0.04, 0.22, 0.74, 8, 110), (-0.04, -0.22, 0.72, -10, -100), (0.16, -0.16, 0.62, 30, -40), (-0.16, 0.16, 0.64, -30, 140)]
    for i, (x, y, z, inclina, gira) in enumerate(hojas):
        h = esfera("hoja", (0.20, 0.09, 0.62), (x, y, z), VERDE if i % 2 == 0 else VERDE_OSCURO, raiz)
        h.rotation_euler = (0, g(inclina), g(gira))


def archivero(raiz):
    # Un mueble de estantes de 2 × 1 contra la pared: carpetas de colores, cajas y una planta chica arriba
    caja("cuerpo", (1.90, 0.56, 1.50), (0, 0, 0.75), BLANCO, raiz, bisel=0.02)
    for z in (0.28, 0.75, 1.22):
        caja("hueco", (1.78, 0.04, 0.40), (0, -0.275, z), GRIS, raiz)
    colores = (AZUL, LIMA, NARANJA, GRIS_MEDIO, AZUL_SUAVE)
    for fila, z in enumerate((0.28, 0.75, 1.22)):
        x = -0.82
        i = fila
        while x < 0.80:
            ancho = 0.07 + 0.03 * ((i * 7) % 3)
            if (i + fila) % 6 != 5:
                caja("carpeta", (ancho, 0.10, 0.30 + 0.03 * (i % 2)), (x + ancho / 2, -0.30, z - 0.03), colores[i % len(colores)], raiz, bisel=0.008)
            x += ancho + 0.02
            i += 1
    cilindro("maceta", 0.10, 0.16, (0.62, 0, 1.58), LIMA, raiz, radio2=0.13)
    esfera("mata", (0.34, 0.34, 0.30), (0.62, 0, 1.80), VERDE, raiz)


# ── La cocina (donde descansa el equipo) ───────────────────────────────────────────────────────────────────────────────
# Lo que va contra la pared izquierda (x = 0 en el juego) mira hacia +X: quien lo usa se para de ese lado.
ACERO = (0.78, 0.82, 0.88)
NEGRO = (0.16, 0.18, 0.24)


def heladera(raiz, abierta=False):
    # Dos puertas (el freezer arriba), de acero, con sus manijas; abierta, se ve la luz y los estantes
    caja("cuerpo", (0.78, 0.86, 2.0), (0, 0, 1.0), ACERO, raiz, bisel=0.04)
    if abierta:
        caja("interior", (0.03, 0.74, 1.22), (0.385, 0, 0.70), (1.0, 0.98, 0.86), raiz, luz=1.0)
        for z in (0.42, 0.78, 1.10):
            caja("estante", (0.05, 0.72, 0.03), (0.39, 0, z), GRIS, raiz)
        for y, z, c in ((-0.2, 0.52, NARANJA), (0.12, 0.52, VERDE), (-0.05, 0.88, AZUL), (0.22, 0.88, LIMA), (-0.22, 1.19, BLANCO)):
            caja("cosa", (0.06, 0.14, 0.17), (0.41, y, z), c, raiz, bisel=0.02)
        # La puerta de abajo, abierta hacia afuera (sobre su bisagra)
        puerta = R.vacio("bisagra", (0.39, 0.43, 0.70), raiz)
        puerta.rotation_euler = (0, 0, g(-78))
        caja("puerta", (0.05, 0.84, 1.30), (0.025, -0.42, 0), ACERO, puerta, bisel=0.02)
    else:
        caja("puerta", (0.05, 0.84, 1.30), (0.415, 0, 0.70), ACERO, raiz, bisel=0.02)
        caja("manija", (0.03, 0.03, 0.60), (0.455, -0.32, 0.80), GRIS_OSCURO, raiz)
    caja("freezer", (0.05, 0.84, 0.58), (0.415, 0, 1.68), ACERO, raiz, bisel=0.02)
    caja("manija_f", (0.03, 0.03, 0.30), (0.455, -0.32, 1.62), GRIS_OSCURO, raiz)


def mesada(raiz):
    # Corre a lo largo de Y contra la pared: bajo mesada blanco, tapa de madera, la pileta, la cafetera y el microondas;
    # arriba, las alacenas
    largo = 3.2
    caja("mueble", (0.62, largo, 0.86), (0, 0, 0.43), BLANCO, raiz, bisel=0.02)
    caja("tapa", (0.68, largo + 0.04, 0.05), (0.02, 0, 0.885), MADERA, raiz, bisel=0.012)
    for i in range(5):
        y = -largo / 2 + 0.32 + i * 0.64
        caja("puerta", (0.02, 0.58, 0.70), (0.32, y, 0.42), GRIS, raiz, bisel=0.01)
        caja("tirador", (0.02, 0.16, 0.025), (0.34, y, 0.70), GRIS_MEDIO, raiz)
    caja("zocalo", (0.60, largo, 0.08), (-0.01, 0, 0.04), GRIS_OSCURO, raiz)
    # La cafetera (en la punta de atrás: −Y de Blender es «adelante» en el juego)
    caja("cafetera", (0.34, 0.36, 0.44), (-0.04, 1.05, 1.13), NEGRO, raiz, bisel=0.04)
    caja("cafetera_frente", (0.02, 0.26, 0.12), (0.135, 1.05, 1.24), AZUL, raiz, luz=1.0)
    caja("cafetera_pico", (0.10, 0.10, 0.05), (0.16, 1.05, 1.10), GRIS_MEDIO, raiz)
    caja("bandeja", (0.14, 0.24, 0.02), (0.20, 1.05, 0.92), GRIS_MEDIO, raiz)
    for y, c in ((0.62, BLANCO), (0.50, NARANJA)):
        cilindro("taza", 0.045, 0.09, (0.10, y, 0.955), c, raiz)
    # La pileta, con su canilla
    caja("pileta", (0.40, 0.56, 0.02), (0.04, 0, 0.915), ACERO, raiz, bisel=0.01)
    caja("pileta_fondo", (0.30, 0.44, 0.012), (0.04, 0, 0.922), GRIS_MEDIO, raiz)
    cilindro("canilla", 0.022, 0.26, (-0.20, 0, 1.04), ACERO, raiz, lados=12)
    caja("canilla_pico", (0.16, 0.035, 0.035), (-0.12, 0, 1.17), ACERO, raiz)
    # El microondas
    caja("micro", (0.40, 0.56, 0.32), (-0.04, -1.05, 1.07), BLANCO, raiz, bisel=0.03)
    caja("micro_vidrio", (0.02, 0.36, 0.22), (0.165, -1.12, 1.07), NEGRO, raiz)
    caja("micro_botones", (0.02, 0.10, 0.22), (0.165, -0.84, 1.07), GRIS_MEDIO, raiz)
    # Las alacenas, colgadas
    caja("alacena", (0.36, largo, 0.56), (-0.14, 0, 1.92), BLANCO, raiz, bisel=0.02)
    for i in range(5):
        y = -largo / 2 + 0.32 + i * 0.64
        caja("alacena_puerta", (0.02, 0.58, 0.48), (0.05, y, 1.92), AZUL_SUAVE if i % 2 else GRIS, raiz, bisel=0.01)


def desayunador(raiz):
    # Una barra alta de madera clara, larga hacia X, sobre un frente blanco (los que se sientan quedan detrás, de frente)
    largo = 4.0
    caja("tapa", (largo, 0.62, 0.06), (0, 0, 1.03), MADERA, raiz, bisel=0.02)
    caja("frente", (largo - 0.2, 0.10, 1.0), (0, -0.20, 0.50), BLANCO, raiz, bisel=0.02)
    for x in (-largo / 2 + 0.12, largo / 2 - 0.12):
        caja("costado", (0.10, 0.50, 1.0), (x, 0, 0.50), BLANCO, raiz, bisel=0.02)
    caja("franja", (largo - 0.4, 0.02, 0.10), (0, -0.255, 0.80), LIMA, raiz)
    # Lo que quedó arriba: un frutero y un par de tazas
    cilindro("frutero", 0.16, 0.05, (-1.2, 0.02, 1.085), BLANCO, raiz, radio2=0.20)
    for dx, dy, c in ((-0.06, 0.0, NARANJA), (0.07, 0.04, (0.86, 0.22, 0.22)), (0.0, -0.07, LIMA)):
        esfera("fruta", (0.10, 0.10, 0.10), (-1.2 + dx, 0.02 + dy, 1.15), c, raiz)
    cilindro("taza", 0.045, 0.09, (0.9, 0.05, 1.105), BLANCO, raiz)


def banqueta(raiz):
    cilindro("pie", 0.20, 0.03, (0, 0, 0.015), GRIS_OSCURO, raiz, lados=24)
    cilindro("poste", 0.03, 0.66, (0, 0, 0.36), GRIS_MEDIO, raiz)
    cilindro("aro", 0.14, 0.02, (0, 0, 0.30), GRIS_MEDIO, raiz, lados=24)
    cilindro("asiento", 0.19, 0.07, (0, 0, 0.72), AZUL, raiz, lados=24)


def mesa_cocina(raiz):
    # Una mesa redonda chica, blanca, de un pie; con un platito
    cilindro("tapa", 0.52, 0.04, (0, 0, 0.74), BLANCO, raiz, lados=40)
    cilindro("pie", 0.05, 0.70, (0, 0, 0.37), GRIS_MEDIO, raiz)
    cilindro("base", 0.26, 0.03, (0, 0, 0.015), GRIS_OSCURO, raiz, lados=24)
    cilindro("plato", 0.11, 0.015, (0.14, 0.10, 0.768), LIMA, raiz, lados=20)
    cilindro("vaso", 0.04, 0.10, (-0.16, -0.08, 0.81), AZUL_SUAVE, raiz)


def silla_cocina(raiz):
    # Quien se sienta mira hacia −Y (de frente): el respaldo queda atrás (+Y)
    for x, y in ((-0.17, -0.17), (0.17, -0.17), (-0.17, 0.17), (0.17, 0.17)):
        cilindro("pata", 0.022, 0.44, (x, y, 0.22), GRIS_MEDIO, raiz, lados=10)
    caja("asiento", (0.44, 0.44, 0.06), (0, 0, 0.46), LIMA, raiz, bisel=0.03)
    caja("respaldo", (0.44, 0.05, 0.44), (0, 0.21, 0.78), LIMA, raiz, bisel=0.03)


def sillon_cocina(raiz):
    # Un sillón de dos cuerpos que mira hacia −Y (de frente), bajo y mullido
    tela = (0.96, 0.72, 0.38)
    almohadon = (0.99, 0.82, 0.52)
    caja("base", (1.90, 0.86, 0.26), (0, 0, 0.19), tela, raiz, bisel=0.07)
    caja("respaldo", (1.90, 0.24, 0.70), (0, 0.40, 0.42), tela, raiz, bisel=0.10)
    for x in (-0.95, 0.95):
        caja("brazo", (0.22, 0.86, 0.46), (x, 0, 0.30), tela, raiz, bisel=0.09)
    for x in (-0.42, 0.42):
        caja("asiento", (0.80, 0.62, 0.12), (x, -0.06, 0.37), almohadon, raiz, bisel=0.05)
        caja("espalda", (0.80, 0.18, 0.40), (x, 0.24, 0.62), almohadon, raiz, bisel=0.07)
    for x, y in ((-0.85, -0.34), (0.85, -0.34), (-0.85, 0.34), (0.85, 0.34)):
        cilindro("pata", 0.03, 0.07, (x, y, 0.035), GRIS_OSCURO, raiz)


def mesita(raiz):
    # La mesa baja de delante del sillón, con unas revistas
    caja("tapa", (0.90, 0.50, 0.04), (0, 0, 0.36), MADERA, raiz, bisel=0.015)
    for x, y in ((-0.38, -0.19), (0.38, -0.19), (-0.38, 0.19), (0.38, 0.19)):
        cilindro("pata", 0.022, 0.34, (x, y, 0.17), GRIS_MEDIO, raiz, lados=10)
    caja("revista", (0.26, 0.19, 0.012), (-0.18, 0.02, 0.386), AZUL, raiz, giro=14)
    caja("revista_2", (0.24, 0.18, 0.012), (0.20, -0.04, 0.386), NARANJA, raiz, giro=-10)


def dispenser(raiz):
    # El dispenser de agua: el bidón arriba, con sus dos canillas
    caja("cuerpo", (0.36, 0.36, 1.0), (0, 0, 0.50), BLANCO, raiz, bisel=0.03)
    cilindro("bidon", 0.15, 0.40, (0, 0, 1.22), AZUL_SUAVE, raiz, lados=24)
    cilindro("tapa", 0.06, 0.05, (0, 0, 1.44), AZUL, raiz, lados=16)
    for y, c in ((-0.07, AZUL), (0.07, (0.86, 0.22, 0.22))):
        caja("canilla", (0.04, 0.05, 0.05), (0.19, y, 0.78), c, raiz)
    caja("bandeja", (0.10, 0.24, 0.02), (0.20, 0, 0.60), GRIS_MEDIO, raiz)


def tv_juegos(raiz):
    # El rincón de juegos: un mueble bajo con la tele grande (mira hacia −Y: los que juegan se sientan de ese lado, de
    # espaldas a la cámara), la consola y un mando apoyado
    caja("mueble", (1.70, 0.44, 0.40), (0, 0, 0.24), BLANCO, raiz, bisel=0.02)
    caja("tapa", (1.76, 0.48, 0.04), (0, 0, 0.46), MADERA, raiz, bisel=0.012)
    for x in (-0.55, 0.0, 0.55):
        caja("puerta", (0.50, 0.02, 0.30), (x, -0.225, 0.24), GRIS, raiz, bisel=0.01)
    for x in (-0.75, 0.75):
        cilindro("pata", 0.03, 0.06, (x, 0, 0.03), GRIS_OSCURO, raiz)
    caja("pie", (0.50, 0.20, 0.03), (0, 0.04, 0.495), NEGRO, raiz, bisel=0.01)
    caja("cuello", (0.10, 0.05, 0.14), (0, 0.06, 0.57), NEGRO, raiz)
    caja("marco", (1.44, 0.05, 0.84), (0, 0.06, 1.06), NEGRO, raiz, bisel=0.015)
    vidrio = caja("vidrio", (1.36, 0.01, 0.76), (0, 0.03, 1.06), PANTALLA, raiz, luz=1.0)
    # La consola, con su luz, y un mando
    caja("consola", (0.34, 0.24, 0.07), (-0.58, -0.08, 0.515), BLANCO, raiz, bisel=0.02)
    caja("consola_luz", (0.10, 0.01, 0.015), (-0.58, -0.202, 0.515), AZUL, raiz, luz=1.0)
    caja("mando", (0.16, 0.10, 0.035), (0.50, -0.10, 0.50), GRIS_OSCURO, raiz, bisel=0.015, giro=18)
    return [(vidrio, 0.68, 0.38)]


def sillon_juegos(raiz):
    # El sillón del rincón de juegos: como el de la cocina pero mirando hacia +Y (a la tele): se lo ve de atrás
    eje = R.vacio("girado", (0, 0, 0), raiz)
    eje.rotation_euler = (0, 0, g(180))
    tela = (0.36, 0.44, 0.78)
    almohadon = (0.50, 0.58, 0.90)
    caja("base", (1.90, 0.86, 0.26), (0, 0, 0.19), tela, eje, bisel=0.07)
    caja("respaldo", (1.90, 0.24, 0.70), (0, 0.40, 0.42), tela, eje, bisel=0.10)
    for x in (-0.95, 0.95):
        caja("brazo", (0.22, 0.86, 0.46), (x, 0, 0.30), tela, eje, bisel=0.09)
    for x in (-0.42, 0.42):
        caja("asiento", (0.80, 0.62, 0.12), (x, -0.06, 0.37), almohadon, eje, bisel=0.05)
    for x, y in ((-0.85, -0.34), (0.85, -0.34), (-0.85, 0.34), (0.85, 0.34)):
        cilindro("pata", 0.03, 0.07, (x, y, 0.035), GRIS_OSCURO, eje)


def maquina(raiz, tipo):
    # Una máquina expendedora contra la pared (mira hacia +X): el gabinete, la vidriera iluminada con lo que vende, el
    # tablero para elegir y la boca por donde sale. `tipo`: "gaseosas" (latas, gabinete azul) o "snacks" (paquetes, naranja)
    color = AZUL if tipo == "gaseosas" else NARANJA
    caja("gabinete", (0.74, 0.88, 1.86), (0, 0, 0.93), color, raiz, bisel=0.04)
    caja("zocalo", (0.76, 0.90, 0.10), (0, 0, 0.05), GRIS_OSCURO, raiz, bisel=0.02)
    # La vidriera, con su luz
    caja("vidriera", (0.02, 0.56, 1.10), (0.375, -0.10, 1.18), (0.93, 0.97, 1.0), raiz, luz=1.0)
    colores = ((0.90, 0.22, 0.22), LIMA, (0.98, 0.80, 0.25), AZUL_SUAVE, (0.62, 0.36, 0.86), BLANCO)
    for fila in range(4):
        z = 0.74 + fila * 0.27
        caja("estante", (0.03, 0.56, 0.02), (0.385, -0.10, z - 0.085), GRIS_MEDIO, raiz)
        for k in range(4):
            y = -0.31 + k * 0.14
            c = colores[(fila * 3 + k) % len(colores)]
            if tipo == "gaseosas":
                cilindro("lata", 0.045, 0.14, (0.385, y, z), c, raiz, lados=14)
            else:
                caja("paquete", (0.03, 0.10, 0.15), (0.385, y, z), c, raiz, bisel=0.012)
    # El tablero (a la derecha de la vidriera): la pantallita, los botones y la ranura
    caja("tablero", (0.02, 0.18, 0.60), (0.375, 0.30, 1.30), GRIS_OSCURO, raiz)
    caja("pantallita", (0.022, 0.12, 0.08), (0.378, 0.30, 1.50), (0.55, 0.95, 0.70), raiz, luz=1.0)
    for k in range(6):
        caja("boton", (0.022, 0.035, 0.035), (0.378, 0.27 + (k % 2) * 0.06, 1.36 - (k // 2) * 0.07), BLANCO, raiz, luz=1.0)
    caja("ranura", (0.022, 0.03, 0.08), (0.378, 0.30, 1.10), NEGRO, raiz)
    # La boca por donde sale lo que se compró
    caja("boca", (0.03, 0.50, 0.20), (0.372, -0.10, 0.36), NEGRO, raiz, bisel=0.02)
    caja("cartel", (0.022, 0.70, 0.12), (0.375, 0, 1.78), BLANCO, raiz, luz=1.0)


def biblioteca_baja(raiz):
    # La biblioteca, de adorno: un mueble bajo de dos estantes contra la pared izquierda (mira hacia +X), con libros y
    # carpetas de colores, y una planta y un adorno arriba
    largo = 1.9
    caja("cuerpo", (0.44, largo, 0.92), (0, 0, 0.46), BLANCO, raiz, bisel=0.02)
    colores = (AZUL, LIMA, NARANJA, GRIS_MEDIO, AZUL_SUAVE, (0.86, 0.30, 0.34))
    for fila, z in enumerate((0.25, 0.68)):
        caja("hueco", (0.04, largo - 0.12, 0.36), (0.215, 0, z), GRIS, raiz)
        y = -largo / 2 + 0.10
        i = fila * 2
        while y < largo / 2 - 0.12:
            ancho = 0.06 + 0.03 * ((i * 7) % 3)
            if (i + fila) % 7 != 5:
                caja("libro", (0.10, ancho, 0.26 + 0.03 * (i % 2)), (0.24, y + ancho / 2, z - 0.03), colores[i % len(colores)], raiz, bisel=0.008)
            y += ancho + 0.02
            i += 1
    cilindro("maceta", 0.09, 0.14, (0, -0.60, 0.99), LIMA, raiz, radio2=0.11)
    esfera("mata", (0.30, 0.30, 0.26), (0, -0.60, 1.18), VERDE, raiz)
    caja("libros_arriba", (0.24, 0.30, 0.07), (0.02, 0.45, 0.955), AZUL, raiz, bisel=0.01, giro=8)
    caja("libros_arriba_2", (0.22, 0.26, 0.06), (0.02, 0.45, 1.02), NARANJA, raiz, bisel=0.01, giro=-6)


# ── El rincón de lectura de la cocina ──────────────────────────────────────────────────────────────────────────────
# La biblioteca alta, de cubos (contra la pared izquierda, mira hacia +X): de ahí saca un libro quien descansa y se
# sienta a leer en un sillón individual, con una lámpara de pie al lado.
# (los tabiques, más oscuros que los estantes: en la vista isométrica, lo que más se ve de cada cubo es el costado
# de un tabique y el estante de abajo; si fueran del mismo blanco, el mueble parecería una placa lisa)
ESTANTE = (0.96, 0.97, 0.99)
TABIQUE = (0.66, 0.71, 0.79)
FONDO_ESTANTE = (0.50, 0.56, 0.66)
CARPETA = (0.88, 0.66, 0.36)
CARPETA_LIMA = (0.82, 0.86, 0.34)
ROJO_LIBRO = (0.86, 0.30, 0.34)


def biblioteca_alta(raiz, sin_libro=False):
    # 3 cubos a lo largo (Y) por 4 de alto; cada cubo con carpetas, carpetas apiladas, libros o una plantita. Con
    # `sin_libro`, al cubo de los libros de la segunda fila le falta el que se llevó quien lee (queda el hueco)
    largo, alto, fondo = 2.16, 2.0, 0.36
    for y in (-largo / 2, largo / 2):
        caja("costado", (fondo, 0.07, alto), (0, y, alto / 2), TABIQUE, raiz, bisel=0.012)
    for y in (-largo / 6, largo / 6):
        caja("division", (fondo, 0.05, alto), (0, y, alto / 2), TABIQUE, raiz, bisel=0.008)
    for i in range(5):
        caja("estante", (fondo, largo + 0.07, 0.06), (0, 0, 0.03 + i * (alto - 0.06) / 4), ESTANTE, raiz, bisel=0.012)
    caja("fondo", (0.02, largo, alto), (-fondo / 2 + 0.01, 0, alto / 2), FONDO_ESTANTE, raiz)
    cubo = (largo / 3) - 0.04
    contenido = {
        (3, 0): "carpetas", (3, 1): "planta", (3, 2): "carpetas",
        (2, 0): "libros", (2, 1): "lima", (2, 2): "planta",
        (1, 0): "carpetas", (1, 1): "libros*", (1, 2): "lima",
        (0, 0): "lima", (0, 1): "carpetas", (0, 2): "libros",
    }
    colores_libro = (AZUL, ROJO_LIBRO, LIMA, NARANJA, AZUL_SUAVE, GRIS_MEDIO)
    for (fila, col), que in contenido.items():
        piso = 0.055 + fila * (alto - 0.06) / 4
        cy = -largo / 3 + col * largo / 3
        if que == "carpetas":
            for k in range(4):
                y = cy - cubo / 2 + 0.07 + k * 0.105
                caja("carpeta", (0.32, 0.09, 0.36), (0.03, y, piso + 0.18), CARPETA, raiz, bisel=0.01)
                caja("etiqueta", (0.012, 0.05, 0.10), (0.195, y, piso + 0.22), BLANCO, raiz)
                cilindro("anillo", 0.018, 0.012, (0.20, y, piso + 0.10), GRIS_OSCURO, raiz, lados=12)
        elif que == "lima":
            for k in range(3):
                caja("carpeta_acostada", (0.32, cubo - 0.10, 0.07), (0.03, cy, piso + 0.035 + k * 0.075), CARPETA_LIMA, raiz, bisel=0.01)
                caja("canto", (0.012, cubo - 0.20, 0.025), (0.195, cy, piso + 0.035 + k * 0.075), BLANCO, raiz)
        elif que.startswith("libros"):
            y = cy - cubo / 2 + 0.05
            k = 0
            while y < cy + cubo / 2 - 0.08:
                ancho = 0.05 + 0.02 * ((k * 5) % 3)
                alto_l = 0.26 + 0.05 * ((k * 3) % 3)
                # (el hueco del que se llevaron: el tercero)
                if not (que == "libros*" and sin_libro and k == 2):
                    caja("libro", (0.26, ancho, alto_l), (0.04, y + ancho / 2, piso + alto_l / 2), colores_libro[(k + fila) % len(colores_libro)], raiz, bisel=0.006)
                y += ancho + 0.012
                k += 1
            # Uno acostado al final, como en toda biblioteca de verdad
            caja("libro_acostado", (0.24, 0.16, 0.05), (0.04, cy + cubo / 2 - 0.10, piso + 0.025), NARANJA, raiz, bisel=0.006)
        elif que == "planta":
            cilindro("maceta", 0.085, 0.13, (0.04, cy, piso + 0.065), BLANCO, raiz, radio2=0.10)
            for dx, dy, h in ((0.0, 0.0, 0.20), (0.03, -0.05, 0.15), (-0.03, 0.05, 0.16), (0.04, 0.05, 0.13)):
                b = esfera("hoja", (0.07, 0.05, h), (0.04 + dx, cy + dy, piso + 0.13 + h / 2), VERDE if dx >= 0 else VERDE_OSCURO, raiz)
                b.rotation_euler = (g(dy * 300), g(dx * 300), 0)


def biblioteca_frente(raiz, sin_libro=False):
    # La misma biblioteca alta, girada para que mire hacia −Y (de frente): la del fondo del rincón de lectura
    eje = R.vacio("girado", (0, 0, 0), raiz)
    eje.rotation_euler = (0, 0, g(-90))
    biblioteca_alta(eje, sin_libro)


def sillon_lectura(raiz, giro=0.0):
    # Un sillón de un cuerpo que mira hacia −Y (de frente), mullido, verde azulado; con un almohadón. `giro=90`: mira
    # hacia +X (el del costado del rincón)
    if giro:
        eje = R.vacio("girado", (0, 0, 0), raiz)
        eje.rotation_euler = (0, 0, g(giro))
        raiz = eje
    tela = (0.36, 0.62, 0.62)
    almohadon = (0.52, 0.76, 0.74)
    caja("base", (0.98, 0.86, 0.26), (0, 0, 0.19), tela, raiz, bisel=0.07)
    caja("respaldo", (0.98, 0.24, 0.74), (0, 0.40, 0.44), tela, raiz, bisel=0.10)
    for x in (-0.44, 0.44):
        caja("brazo", (0.20, 0.86, 0.48), (x, 0, 0.31), tela, raiz, bisel=0.08)
    caja("asiento", (0.66, 0.62, 0.12), (0, -0.06, 0.37), almohadon, raiz, bisel=0.05)
    caja("espalda", (0.66, 0.18, 0.44), (0, 0.24, 0.64), almohadon, raiz, bisel=0.07)
    caja("almohadon", (0.30, 0.12, 0.26), (0.20, 0.18, 0.56), NARANJA, raiz, bisel=0.05, giro=-12)
    for x, y in ((-0.40, -0.34), (0.40, -0.34), (-0.40, 0.34), (0.40, 0.34)):
        cilindro("pata", 0.03, 0.07, (x, y, 0.035), GRIS_OSCURO, raiz)


def alfombra(raiz):
    # La alfombra del rincón de lectura (2,4 × 2,2 baldosas): color arena, con un borde más oscuro y un rombo en el medio
    caja("borde", (2.4, 2.2, 0.02), (0, 0, 0.01), (0.78, 0.62, 0.46), raiz, bisel=0.008)
    caja("centro", (2.1, 1.9, 0.024), (0, 0, 0.013), (0.92, 0.82, 0.66), raiz, bisel=0.006)
    caja("rombo", (0.70, 0.70, 0.026), (0, 0, 0.014), (0.40, 0.64, 0.64), raiz, giro=45)
    caja("rombo_centro", (0.40, 0.40, 0.028), (0, 0, 0.015), (0.92, 0.82, 0.66), raiz, giro=45)


def mesita_lectura(raiz):
    # La mesita redonda del rincón de lectura, entre los dos sillones: con una taza y un libro
    cilindro("tapa", 0.24, 0.04, (0, 0, 0.44), BLANCO, raiz, lados=32)
    cilindro("pie", 0.03, 0.42, (0, 0, 0.21), GRIS_MEDIO, raiz, lados=12)
    cilindro("base", 0.14, 0.02, (0, 0, 0.01), GRIS_OSCURO, raiz, lados=24)
    caja("libro", (0.16, 0.22, 0.03), (-0.06, 0.04, 0.475), (0.16, 0.58, 0.60), raiz, bisel=0.005, giro=18)
    cilindro("taza", 0.035, 0.07, (0.10, -0.08, 0.495), NARANJA, raiz, lados=16)


def lampara(raiz):
    # La lámpara de pie: una base redonda, el palo y una pantalla de tela encendida
    cilindro("base", 0.17, 0.03, (0, 0, 0.015), GRIS_OSCURO, raiz, lados=24)
    cilindro("palo", 0.018, 1.45, (0, 0, 0.75), GRIS_MEDIO, raiz, lados=12)
    cilindro("pantalla", 0.22, 0.30, (0, 0, 1.55), (1.0, 0.95, 0.82), raiz, lados=32, radio2=0.15, luz=0.8)


# ── La aspiradora y el dron ────────────────────────────────────────────────────────────────────────────────────────────
def aspiradora(raiz, cara="normal", cepillos=0.0):
    # Una aspiradora robot: un disco blanco bajo con su paragolpes gris, el aro de luz azul, la tapa con su pantallita
    # (los ojos) y dos cepillos al costado que giran. `cara`: normal, dormida o feliz
    # (oscura: sobre el piso claro, blanca casi no se veía)
    cilindro("cuerpo", 0.36, 0.10, (0, 0, 0.07), GRIS_OSCURO, raiz, lados=48)
    cilindro("paragolpes", 0.375, 0.05, (0, 0, 0.045), NEGRO, raiz, lados=48)
    cilindro("aro", 0.30, 0.012, (0, 0, 0.126), AZUL_SUAVE if cara == "dormida" else AZUL, raiz, luz=1.0, lados=48)
    cilindro("tapa", 0.27, 0.014, (0, 0, 0.132), GRIS_OSCURO, raiz, lados=48)
    cilindro("torre", 0.09, 0.05, (0.0, 0.10, 0.16), GRIS_MEDIO, raiz, lados=24)
    # La pantallita, adelante (hacia −Y), con los ojos
    caja("pantalla", (0.24, 0.13, 0.012), (0, -0.10, 0.142), PANTALLA, raiz, bisel=0.02, luz=1.0)
    celeste = (0.55, 0.85, 1.0)
    for x in (-0.055, 0.055):
        if cara == "dormida":
            caja("ojo", (0.05, 0.012, 0.004), (x, -0.10, 0.15), celeste, raiz, luz=1.0)
        elif cara == "feliz":
            caja("ojo", (0.05, 0.016, 0.004), (x, -0.085, 0.15), celeste, raiz, luz=1.0, giro=25 if x < 0 else -25)
            caja("ojo_2", (0.05, 0.016, 0.004), (x, -0.115, 0.15), celeste, raiz, luz=1.0, giro=-25 if x < 0 else 25)
        else:
            caja("ojo", (0.035, 0.05, 0.004), (x, -0.10, 0.15), celeste, raiz, luz=1.0)
    # Los cepillos: tres pelos cada uno, que giran
    for x in (-0.27, 0.27):
        for k in range(3):
            pelo = caja("pelo", (0.20, 0.018, 0.01), (x, -0.25, 0.012), NARANJA, raiz, giro=cepillos + k * 60)
            pelo.location = (x, -0.25, 0.012)


def dock_limpieza(raiz):
    # La base de la aspiradora: una placa blanca con su rampa, el borde azul y la torrecita de carga atrás
    caja("placa", (0.90, 0.90, 0.03), (0, 0, 0.015), BLANCO, raiz, bisel=0.10)
    caja("borde", (0.78, 0.78, 0.008), (0, 0, 0.034), AZUL_SUAVE, raiz, bisel=0.08, luz=1.0)
    caja("centro", (0.70, 0.70, 0.008), (0, 0, 0.038), GRIS, raiz, bisel=0.07)
    caja("torre", (0.50, 0.12, 0.26), (0, 0.42, 0.13), BLANCO, raiz, bisel=0.03)
    caja("luz", (0.16, 0.012, 0.03), (0, 0.357, 0.18), LIMA, raiz, luz=1.0)


def dron_claro(raiz):
    # Un dron de cuatro hélices, blanco con detalles azules: el cuerpo, los cuatro brazos con su motor y su hélice
    # girando (un disco translúcido con las palas), la cámara abajo y dos lucecitas. El origen es el centro del cuerpo
    # (azul y gris oscuro: contra las paredes blancas, blanco casi no se veía)
    caja("cuerpo", (0.34, 0.44, 0.12), (0, 0, 0), AZUL, raiz, bisel=0.05)
    caja("lomo", (0.20, 0.26, 0.04), (0, 0.02, 0.075), BLANCO, raiz, bisel=0.015)
    for x, y in ((-0.34, -0.30), (0.34, -0.30), (-0.34, 0.30), (0.34, 0.30)):
        largo = math.hypot(x, y)
        brazo = caja("brazo", (0.06, largo, 0.035), (x / 2, y / 2, 0.0), GRIS_OSCURO, raiz, bisel=0.012, giro=-math.degrees(math.atan2(x, y)))
        brazo.location = (x / 2, y / 2, 0.0)
        cilindro("motor", 0.055, 0.09, (x, y, 0.03), GRIS_OSCURO, raiz, lados=16)
        cilindro("giro", 0.21, 0.008, (x, y, 0.085), (0.62, 0.72, 0.92), raiz, lados=32)
        for a in (20, 110):
            caja("pala", (0.40, 0.045, 0.006), (x, y, 0.092), BLANCO, raiz, luz=1.0, giro=a + (40 if x * y > 0 else 0))
    # La cámara, abajo y adelante, y las lucecitas
    esfera("camara", (0.14, 0.14, 0.12), (0, -0.14, -0.09), GRIS_OSCURO, raiz)
    esfera("lente", (0.06, 0.04, 0.06), (0, -0.20, -0.09), AZUL_SUAVE, raiz, luz=1.0)
    esfera("luz_verde", (0.045, 0.045, 0.03), (-0.10, 0.20, 0.065), LIMA, raiz, luz=1.0)
    esfera("luz_roja", (0.045, 0.045, 0.03), (0.10, 0.20, 0.065), (0.95, 0.30, 0.30), raiz, luz=1.0)
    for x in (-0.13, 0.13):
        caja("patin", (0.03, 0.36, 0.02), (x, 0, -0.14), GRIS_MEDIO, raiz, bisel=0.008)
        for y in (-0.12, 0.12):
            caja("pata", (0.025, 0.025, 0.09), (x, y, -0.10), GRIS_MEDIO, raiz)


# ── El archivador ───────────────────────────────────────────────────────────────────────────────────────────────────────
def archivador(raiz, abierto=False):
    # Un archivador de oficina moderno, contra la pared izquierda (mira hacia +X): dos columnas de tres cajones blancos
    # con su tirador oscuro y su tarjetero azul, sobre un zócalo; arriba, una bandeja con papeles y una planta.
    # `abierto`: el cajón del medio de la columna de adelante, afuera, con sus carpetas colgantes de colores
    caja("zocalo", (0.56, 1.86, 0.08), (0, 0, 0.04), GRIS_OSCURO, raiz)
    caja("cuerpo", (0.62, 1.92, 1.20), (0, 0, 0.68), BLANCO, raiz, bisel=0.03)
    caja("tapa", (0.66, 1.96, 0.04), (0, 0, 1.30), GRIS, raiz, bisel=0.015)
    for col, y in enumerate((-0.48, 0.48)):
        for fila, z in enumerate((0.28, 0.68, 1.08)):
            sale = 0.52 if abierto and col == 0 and fila == 1 else 0.0
            caja("frente", (0.03, 0.90, 0.36), (0.315 + sale, y, z), BLANCO if not sale else GRIS, raiz, bisel=0.012)
            caja("tirador", (0.03, 0.34, 0.035), (0.34 + sale, y, z + 0.09), GRIS_OSCURO, raiz, bisel=0.01)
            caja("tarjeta", (0.012, 0.20, 0.07), (0.333 + sale, y, z - 0.06), AZUL_SUAVE, raiz, luz=1.0)
            if sale:
                # El cajón afuera: sus costados, el fondo y las carpetas colgantes
                caja("cajon_piso", (sale, 0.84, 0.03), (0.31 + sale / 2, y, z - 0.15), GRIS, raiz)
                for dy in (-0.43, 0.43):
                    caja("cajon_lado", (sale, 0.02, 0.30), (0.31 + sale / 2, y + dy, z - 0.02), GRIS, raiz)
                for k, color in enumerate((AZUL, NARANJA, LIMA, AMARILLO, VIOLETA, AZUL_SUAVE)):
                    caja("carpeta", (0.035, 0.76, 0.30 + 0.03 * (k % 2)), (0.36 + k * 0.075, y, z + 0.02), color, raiz, bisel=0.006)
                    caja("pestana", (0.036, 0.16, 0.05), (0.36 + k * 0.075, y - 0.26 + (k % 3) * 0.22, z + 0.20), BLANCO, raiz)
    caja("bandeja", (0.36, 0.50, 0.05), (0, -0.55, 1.345), GRIS_OSCURO, raiz, bisel=0.01)
    caja("papeles", (0.30, 0.42, 0.03), (0, -0.55, 1.375), BLANCO, raiz)
    cilindro("maceta", 0.11, 0.16, (0, 0.60, 1.40), AZUL, raiz, radio2=0.13)
    esfera("mata", (0.36, 0.36, 0.32), (0, 0.60, 1.63), VERDE, raiz)


# ── La sala de reuniones ───────────────────────────────────────────────────────────────────────────────────────────────
VIOLETA = (0.55, 0.42, 0.92)
ROJO = (0.90, 0.34, 0.30)
AMARILLO = (0.98, 0.78, 0.22)


def mesa_sala(raiz):
    # Una mesa larga (a lo largo de X) de tapa blanca con las puntas redondeadas, sobre dos pies anchos azulados; arriba,
    # lo de una reunión: tres notebooks, unas tazas, una libreta y un plato
    caja("tapa", (3.90, 1.40, 0.07), (0, 0, 0.74), BLANCO, raiz, bisel=0.30)
    caja("canto", (3.78, 1.28, 0.05), (0, 0, 0.69), AZUL_SUAVE, raiz, bisel=0.26)
    for x in (-1.25, 1.25):
        caja("pie", (0.16, 0.95, 0.66), (x, 0, 0.33), AZUL_SUAVE, raiz, bisel=0.04)
        caja("zapata", (0.30, 1.10, 0.05), (x, 0, 0.025), GRIS, raiz, bisel=0.02)
    for x, y, giro in ((-1.15, 0.30, 180), (0.10, 0.32, 172), (1.20, -0.30, 8)):
        caja("notebook", (0.36, 0.25, 0.018), (x, y, 0.785), GRIS_OSCURO, raiz, giro=giro)
        tapa = caja("pantalla", (0.36, 0.018, 0.24), (x + (0.02 if giro > 90 else -0.02), y + (-0.12 if giro > 90 else 0.12), 0.90), GRIS_OSCURO, raiz, giro=giro)
        caja("brillo", (0.30, 0.006, 0.18), (tapa.location[0], tapa.location[1] + (0.012 if giro > 90 else -0.012), 0.90), AZUL_SUAVE, raiz, luz=1.0, giro=giro)
    for x, y, color in ((-0.55, -0.28, AZUL), (0.62, 0.30, NARANJA), (1.55, 0.25, BLANCO)):
        cilindro("taza", 0.055, 0.09, (x, y, 0.82), color, raiz, lados=16)
    caja("libreta", (0.30, 0.22, 0.04), (0.55, -0.26, 0.795), VIOLETA, raiz, bisel=0.01, giro=-16)
    caja("hoja", (0.22, 0.30, 0.006), (-0.25, 0.22, 0.778), BLANCO, raiz, giro=14)
    cilindro("plato", 0.11, 0.014, (-1.55, -0.20, 0.782), ROJO, raiz, lados=20)
    cilindro("fruta", 0.07, 0.02, (-1.55, -0.20, 0.795), LIMA, raiz, lados=16)


def silla_sala(raiz, color, atras=False):
    # Una silla de oficina con ruedas, del color que le toca. De frente (quien se sienta mira hacia −Y, el respaldo queda
    # atrás); `atras`: de espaldas, como la del puesto (el respaldo hacia la cámara)
    eje = R.vacio("silla_sala", (0, 0, 0), raiz)
    eje.rotation_euler = (0, 0, g(-20 if atras else 180))
    for k in range(5):
        ang = g(k * 72 + 18)
        pata = caja("pata", (0.30, 0.05, 0.035), (0.15 * math.cos(ang), 0.15 * math.sin(ang), 0.07), GRIS_OSCURO, eje, giro=k * 72 + 18)
        pata.location = (0.15 * math.cos(ang), 0.15 * math.sin(ang), 0.07)
        esfera("rueda", (0.08, 0.08, 0.08), (0.30 * math.cos(ang), 0.30 * math.sin(ang), 0.04), NEGRO, eje)
    cilindro("poste", 0.035, 0.34, (0, 0, 0.25), GRIS_MEDIO, eje)
    caja("asiento", (0.50, 0.48, 0.09), (0, 0, 0.46), color, eje, bisel=0.04)
    caja("soporte", (0.07, 0.04, 0.30), (0, -0.25, 0.60), GRIS_OSCURO, eje)
    caja("respaldo", (0.48, 0.08, 0.56), (0, -0.27, 0.95), color, eje, bisel=0.05)
    for x in (-0.27, 0.27):
        caja("apoyabrazos", (0.05, 0.30, 0.04), (x, -0.02, 0.68), GRIS_OSCURO, eje, bisel=0.015)
        caja("parante", (0.04, 0.04, 0.20), (x, -0.12, 0.58), GRIS_OSCURO, eje)


def pizarra_sala(raiz):
    # La pantalla de la presentación: un panel sobre su pie, que mira hacia +X (a la mesa), con su encabezado azul y
    # unos gráficos (una torta, barras y renglones)
    for y in (-0.62, 0.62):
        caja("pata", (0.06, 0.06, 2.05), (0, y, 1.025), GRIS_MEDIO, raiz)
        caja("zapata", (0.50, 0.08, 0.05), (0, y, 0.025), GRIS_OSCURO, raiz, bisel=0.02)
    caja("panel", (0.07, 1.62, 1.36), (0, 0, 1.38), AZUL, raiz, bisel=0.03)
    caja("hoja", (0.02, 1.48, 1.22), (0.04, 0, 1.38), BLANCO, raiz, luz=1.0)
    caja("encabezado", (0.02, 1.48, 0.20), (0.046, 0, 1.89), AZUL_SUAVE, raiz, luz=1.0)
    caja("titulo", (0.02, 0.80, 0.06), (0.052, 0.26, 1.89), BLANCO, raiz, luz=1.0)
    # La torta (dos discos de canto, mirando hacia +X)
    for z, radio, color in ((1.52, 0.24, NARANJA), (1.05, 0.22, LIMA)):
        d = cilindro("torta", radio, 0.02, (0.052, -0.42, z), color, raiz, luz=1.0, lados=36)
        d.rotation_euler = (0, g(90), 0)
        caja("porcion", (0.022, radio * 0.95, radio * 0.95), (0.058, -0.42 - radio * 0.47, z + radio * 0.47), AZUL if color == NARANJA else ROJO, raiz, luz=1.0)
    # Los renglones y las barras
    for i, (largo, color) in enumerate(((0.62, GRIS), (0.46, AZUL_SUAVE), (0.56, GRIS), (0.36, ROJO), (0.52, LIMA), (0.40, GRIS))):
        caja("renglon", (0.02, largo, 0.055), (0.052, 0.60 - largo / 2 - 0.02, 1.66 - i * 0.135), color, raiz, luz=1.0)


PIEZAS = {
    # nombre: (constructor, ancho y alto del cuadro en unidades de pantalla, a qué altura mira la cámara)
    "escritorio": (escritorio, 3.0, 2.5, 0.65),
    # (girada como se sienta la persona que trabaja: `giro=160` en la fila 2 de persona.py)
    "silla": (lambda raiz: silla(raiz, -20), 1.2, 1.5, 0.50),
    "planta": (planta, 1.4, 1.9, 0.60),
    "archivero": (archivero, 2.6, 2.6, 0.80),
    # La cocina
    "heladera": (heladera, 2.0, 3.0, 1.0),
    "heladera-abierta": (lambda raiz: heladera(raiz, True), 2.6, 3.0, 1.0),
    "mesada": (mesada, 4.0, 4.2, 1.1),
    "desayunador": (desayunador, 4.4, 3.2, 0.5),
    "banqueta": (banqueta, 1.0, 1.4, 0.4),
    "mesa-cocina": (mesa_cocina, 1.8, 1.6, 0.4),
    "silla-cocina": (silla_cocina, 1.2, 1.5, 0.5),
    "sillon-cocina": (sillon_cocina, 3.0, 2.4, 0.35),
    "mesita": (mesita, 1.6, 1.2, 0.2),
    "dispenser": (dispenser, 1.2, 2.2, 0.75),
    "tv-juegos": (tv_juegos, 2.8, 2.6, 0.7),
    "maquina-gaseosas": (lambda raiz: maquina(raiz, "gaseosas"), 2.0, 3.0, 0.95),
    "maquina-snacks": (lambda raiz: maquina(raiz, "snacks"), 2.0, 3.0, 0.95),
    "biblioteca": (biblioteca_baja, 2.6, 2.4, 0.5),
    # El rincón de lectura de la cocina: la biblioteca alta (completa y sin el libro que alguien se llevó), el sillón y la lámpara
    "biblioteca-alta": (biblioteca_alta, 2.8, 3.4, 1.0),
    "biblioteca-alta-sin-libro": (lambda raiz: biblioteca_alta(raiz, True), 2.8, 3.4, 1.0),
    "sillon-lectura": (sillon_lectura, 1.8, 1.8, 0.4),
    # (el rincón está en la esquina de adelante: las bibliotecas del fondo miran de frente, y un sillón, a la derecha)
    "biblioteca-frente": (biblioteca_frente, 2.8, 3.4, 1.0),
    "biblioteca-frente-sin-libro": (lambda raiz: biblioteca_frente(raiz, True), 2.8, 3.4, 1.0),
    "sillon-lectura-lado": (lambda raiz: sillon_lectura(raiz, 90), 1.8, 1.8, 0.4),
    "alfombra": (alfombra, 3.4, 2.2, 0.0),
    "mesita-lectura": (mesita_lectura, 1.0, 1.0, 0.25),
    "lampara": (lampara, 1.0, 2.4, 0.85),
    # La aspiradora (despierta con los cepillos en dos posiciones, dormida y contenta), su base y el dron
    "aspiradora": (aspiradora, 1.4, 1.0, 0.08),
    "aspiradora-2": (lambda raiz: aspiradora(raiz, cepillos=30), 1.4, 1.0, 0.08),
    "aspiradora-dormida": (lambda raiz: aspiradora(raiz, cara="dormida"), 1.4, 1.0, 0.08),
    "aspiradora-feliz": (lambda raiz: aspiradora(raiz, cara="feliz", cepillos=15), 1.4, 1.0, 0.08),
    "dock-limpieza": (dock_limpieza, 1.8, 1.4, 0.1),
    "dron": (dron_claro, 1.8, 1.4, 0.0),
    "sillon-juegos": (sillon_juegos, 3.0, 2.4, 0.35),
    # El archivador (cerrado y con un cajón abierto)
    "archivador": (archivador, 2.8, 2.6, 0.70),
    "archivador-abierto": (lambda raiz: archivador(raiz, True), 2.8, 2.6, 0.70),
    # La sala de reuniones: la mesa larga, sus sillas (de frente y de espaldas, de tres colores) y la pantalla
    "mesa-sala": (mesa_sala, 4.8, 3.2, 0.45),
    "pizarra-sala": (pizarra_sala, 2.6, 3.2, 1.05),
    **{f"silla-sala-{nombre}": ((lambda c: lambda raiz: silla_sala(raiz, c))(color), 1.4, 1.8, 0.60) for nombre, color in (("verde", LIMA), ("amarilla", AMARILLO), ("azul", AZUL))},
    **{f"silla-sala-{nombre}-atras": ((lambda c: lambda raiz: silla_sala(raiz, c, True))(color), 1.4, 1.8, 0.60) for nombre, color in (("verde", LIMA), ("amarilla", AMARILLO), ("azul", AZUL))},
}


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    solo = set(args[args.index("--solo") + 1].split(",")) if "--solo" in args else None
    os.makedirs(SALIDA, exist_ok=True)
    archivo = os.path.join(SALIDA, "clara.json")
    datos = json.load(open(archivo, encoding="utf-8")) if os.path.exists(archivo) else {"piezas": {}}
    datos["px_por_unidad"] = PX
    for nombre, (hacer, ancho, alto, mira_z) in PIEZAS.items():
        if solo and nombre not in solo:
            continue
        s = escena(ancho, alto, (0, 0, mira_z))
        raiz = R.vacio(nombre)
        extra = hacer(raiz)
        info = {"origen": en_pixeles(s, (0, 0, 0))}
        if extra:
            # Las cuatro esquinas de cada pantalla (arriba izquierda, arriba derecha, abajo derecha, abajo izquierda)
            info["pantallas"] = []
            bpy.context.view_layer.update()
            for v, mx, mz in extra:
                w = v.matrix_world
                esquinas = [w @ Vector((x, -0.006, z)) for x, z in ((-mx, mz), (mx, mz), (mx, -mz), (-mx, -mz))]
                info["pantallas"].append([en_pixeles(s, p) for p in esquinas])
        s.render.filepath = os.path.join(SALIDA, f"{nombre}.png")
        bpy.ops.render.render(write_still=True)
        datos["piezas"][nombre] = info
        print(f"· {nombre}.png", flush=True)
    with open(archivo, "w", encoding="utf-8") as f:
        json.dump(datos, f, indent=1)


if __name__ == "__main__":
    main()
