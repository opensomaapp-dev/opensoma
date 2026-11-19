"""
El **edificio** de la Oficina, hecho en Blender con las piezas, la luz y la cámara de `robot.py`: cuando un proyecto
se trabaja en varias oficinas (una por PC), el juego las muestra como un edificio en corte, un piso por oficina.

Se arma **por piezas que se apilan**, todas con la misma cámara, así encajan solas:

- `edificio-base.png`: la vereda y la planta baja, con la entrada.
- `edificio-piso.png`: un piso en corte y **vacío** (la losa, las paredes del fondo con sus ventanas, las columnas, el
  hall del medio y los rieles de los tres ascensores). Cada piso tiene **dos alas**, una oficina en cada una, con el
  hall y los ascensores entre las dos: así el edificio es ancho y no una torre. El juego lo repite y en cada ala
  dibuja la oficina de verdad de ese equipo (la misma sala de la Oficina, achicada): por eso cada ala mide lo que una
  sala (`SALA`).
- `edificio-techo.png`: la terraza, con los equipos de aire y la antena.
- `edificio-cabina.png`: la cabina de un ascensor (el juego la sube y la baja, con Vos adentro).
- `edificio-dron.png`: un dron de los que vuelan sobre la terraza (el juego le pone las hélices girando y sus luces).

La sala de cada piso, quien viaja en el ascensor, el vidrio y las luces que se mueven los pone el juego (`building.ts`). Además escribe
`edificio.json`: dónde cae el origen del modelo en la imagen y cuántos píxeles mide una unidad hacia cada lado, que
es lo que usa el juego para ubicar cada cosa sin repetir la cuenta de la cámara. Las medidas del modelo (`MEDIDAS`)
también van ahí: si cambian acá, el juego las toma solo.

Uso (desde `panel/`):  blender --background --python src/lib/office/art/blender/edificio.py
Después:               node src/lib/office/art/building.mjs   (arma `art/building-atlas.ts`)

El edificio es **de día**, como la oficina (`edificio-clara-*.png` → `art/building-atlas-clara.ts`): el modelo se armó
primero de noche y sus colores se pasan a los de día en un solo lugar (blanco,
con vidrio celeste, sin contornos y con la luz pareja de `oficina_clara.py`) y **más hondo**, porque ahí cada sala
trae su cocina adelante. Los colores se cambian en un solo lugar (`CLAROS`: el de noche → el de día).

La cámara mira desde +X −Y: las caras que se ven son la de −Y (el frente abierto, a la izquierda en la pantalla,
donde están los ascensores) y la de +X (el costado, a la derecha).
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import robot as R  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
# El edificio de la oficina clara (de día)
CLARA = True

g = math.radians
CIAN = (0.10, 0.95, 1.0)
AMBAR = (1.0, 0.70, 0.22)
METAL = (0.16, 0.18, 0.30)
OSCURO = (0.09, 0.10, 0.19)
LOSA = (0.20, 0.23, 0.36)
PARED = (0.11, 0.13, 0.25)
PISO = (0.07, 0.10, 0.22)
VIOLETA = (0.62, 0.36, 1.0)

# Medidas del modelo, en unidades de Blender (una unidad = una baldosa de la Oficina a escala 1). El juego las lee
# de `edificio.json`.
# La sala de la Oficina para un equipo de hasta 7 agentes mide 20 × 17 baldosas (`world.room`), y sus paredes, 80
# píxeles. En el edificio va a la mitad: cada ala de un piso mide lo que esa sala.
# (en la oficina clara la sala trae su cocina adelante: 8,5 baldosas más de fondo, `KITCHEN_DEPTH` en `engine.ts`)
SALA = (24 if CLARA else 20, 25.5 if CLARA else 17, 0.5)  # baldosas a lo largo de X, a lo largo de Y, y a qué escala se dibuja
ALA = SALA[0] * SALA[2]  # lo que mide un ala a lo largo de X
# Entre las dos alas, el hall: ahí paran los ascensores y por ahí va cada persona a su oficina
HALL = 4.6
ANCHO = 2 * ALA + HALL  # a lo largo de X (el hall queda centrado en X = 0)
FONDO = SALA[1] * SALA[2]  # a lo largo de Y
# De losa a losa. Alto a propósito: la losa de arriba tapa lo que queda detrás, y con menos no se ve la sala.
# (en la oficina clara, más alto todavía: la sala es más honda, con la cocina adelante, y si no solo se vería la cocina)
ALTO = 6.0 if CLARA else 4.4
LOSA_ALTO = 0.16
BASE_ALTO = 2.2  # la planta baja
# Los tres ascensores, sobre el frente (la cara −Y), delante del hall: dónde está el centro de cada cabina
CABINA = (1.15, 1.15, 1.9)
CABINA_Y = -FONDO / 2 - 0.8
CABINAS = [(-1.5, CABINA_Y), (0.0, CABINA_Y), (1.5, CABINA_Y)]
# Los equipos de la terraza (x, y). La torre de comunicaciones va en la punta de adelante a la izquierda; al fondo, el
# radar (su antena, que gira, la dibuja el juego), el radomo, el plato satelital y dos mástiles. El juego les pone
# encima lo que se mueve (`roofGear`) con las medidas que salen en `terraza`.
ANTENA = (-ANCHO / 2 + 1.25, -FONDO / 2 + 1.25)
TORRE_ALTO = 3.5  # hasta la punta de la aguja
TORRE_RETICULA = 2.8  # hasta donde llega el reticulado
TORRE_PLATAFORMA = 1.75
RADAR = (ANCHO / 2 - 1.5, FONDO / 2 - 1.35)
RADAR_ALTO = 1.05  # hasta el plato giratorio
RADOMO = (-3.6, 2.7)
RADOMO_RADIO = 0.8
RADOMO_Z = 0.95  # el centro de la esfera
PLATO = (3.5, 2.8)
PLATO_Z = 1.15  # donde se apoya el plato
PLATO_DIR = (0.45, -0.45, 0.77)  # hacia dónde mira: arriba y hacia la cámara
PLATO_FOCO = 0.78  # a cuánto del plato queda el receptor
MASTILES = [(-ANCHO / 2 + 0.8, FONDO / 2 - 0.8, 1.6), (ANCHO / 2 - 0.8, -FONDO / 2 + 0.9, 1.25)]

# La playa de los frentes, en la vereda delante del ala de la izquierda: una tarima con un lugar marcado para el cubo de
# cada frente del proyecto. Dónde va el primero (x, y), cada cuánto van los demás y cuántos entran; el juego pone los
# cubos con esto (`frontSpot`).
FRENTES = {"x": -ANCHO / 2 + 0.75, "y": -FONDO / 2 - 1.25, "dx": 0.96, "dy": -1.21, "columnas": 9, "filas": 3, "alto": 0.06}

VISTA = 43.0 if CLARA else 31.0  # unidades que entran en el cuadro

# El color de día de cada color del modelo (el de noche → el de la oficina clara). Lo que no está acá queda igual.
CLAROS = {
    CIAN: (0.36, 0.60, 0.96),
    AMBAR: (0.98, 0.62, 0.22),
    METAL: (0.62, 0.67, 0.75),
    OSCURO: (0.30, 0.35, 0.44),
    LOSA: (0.93, 0.95, 0.98),
    PARED: (0.91, 0.93, 0.97),
    (0.06, 0.30, 0.50): (0.70, 0.82, 0.96),  # el vidrio encendido
    (0.05, 0.24, 0.42): (0.60, 0.75, 0.93),
    (0.24, 0.27, 0.40): (0.95, 0.96, 0.98),  # las macetas
    (0.34, 0.86, 0.66): (0.33, 0.68, 0.36),  # las hojas
    (0.04, 0.11, 0.30): (0.66, 0.82, 0.98),  # las ventanas: el cielo de día
    (0.10, 0.12, 0.22): (0.78, 0.81, 0.86),  # la vereda
    (0.13, 0.15, 0.28): (0.90, 0.92, 0.96),  # la planta baja
    (0.03, 0.05, 0.12): (0.25, 0.32, 0.45),  # el hueco de la entrada
    (0.10, 0.62, 0.88): (0.62, 0.80, 0.97),  # las hojas de la puerta
    (0.06, 0.08, 0.17): (0.70, 0.74, 0.81),  # la playa de los frentes
    (0.05, 0.22, 0.38): (0.55, 0.72, 0.95),
    (0.04, 0.07, 0.16): (0.86, 0.89, 0.94),
    (0.17, 0.20, 0.33): (0.93, 0.95, 0.98),  # la terraza
    (0.22, 0.25, 0.40): (0.80, 0.84, 0.90),  # los equipos
    (0.46, 0.53, 0.76): (0.56, 0.63, 0.75),  # los caños
    (0.80, 0.86, 0.96): (0.97, 0.98, 1.0),
    (0.55, 0.95, 1.0): (0.95, 0.97, 1.0),
    (0.05, 0.10, 0.24): (0.78, 0.86, 0.96),  # el fondo de la cabina
    (0.20, 0.25, 0.46): (0.96, 0.97, 1.0),  # el dron: el casco, lo claro y la cúpula
    (0.42, 0.50, 0.74): (0.62, 0.76, 0.95),
    (0.30, 0.37, 0.62): (0.22, 0.47, 0.88),
}

if CLARA:
    import oficina_clara as C  # noqa: E402

    # Las piezas de `robot.py`, con el material de la oficina clara (la sombra suave, sin contorno) y el color de día
    def _de_dia(color):
        return CLAROS.get(tuple(color), color)

    R.terminar = lambda ob, color, padre, contorno=0.05, luz=0.0: C.terminar(ob, _de_dia(color), padre, luz)
    R.mat = lambda color, luz=0.0: C.mat(_de_dia(color), luz)
LADO = 2000  # píxeles del cuadro


def cilindro(nombre, radio, alto, pos, color, padre, contorno=0.04, luz=0.0, lados=24):
    bpy.ops.mesh.primitive_cylinder_add(vertices=lados, radius=radio, depth=alto, location=pos)
    ob = bpy.context.object
    ob.name = nombre
    return R.terminar(ob, color, padre, contorno, luz)


def barra(nombre, p0, p1, radio, color, padre, contorno=0.015, luz=0.0, lados=6):
    """Un caño de un punto a otro (para reticulados y soportes)."""
    a, b = Vector(p0), Vector(p1)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=lados, radius=radio, depth=d.length, location=(a + b) / 2)
    ob = bpy.context.object
    ob.name = nombre
    ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    return R.terminar(ob, color, padre, contorno, luz)


def aro(radio, grosor, pos, color, padre, luz=1.0):
    bpy.ops.mesh.primitive_torus_add(major_radius=radio, minor_radius=grosor, major_segments=48, minor_segments=8, location=pos)
    return R.terminar(bpy.context.object, color, padre, contorno=0, luz=luz)


def escena():
    s = R.escena()
    if CLARA:
        # Luz de día, más pareja (la de `oficina_clara.py`)
        C.MATS.clear()
        for o in s.collection.objects:
            if o.type == "LIGHT":
                o.data.energy = 1.0 if o.name == "sol" else 0.45
    s.render.resolution_x = LADO
    s.render.resolution_y = LADO
    s.camera.data.ortho_scale = VISTA
    # La cámara apunta al medio del edificio más alto que se arma de prueba; da igual: todas las piezas usan la misma
    mira = Vector((0, 0, 1.4))
    d = 40
    cam = s.camera
    cam.location = mira + Vector((d * math.cos(g(30)) / math.sqrt(2), -d * math.cos(g(30)) / math.sqrt(2), d * math.sin(g(30))))
    cam.rotation_euler = (mira - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.clip_end = 200
    return s


def foto(destino, s):
    s.render.filepath = destino
    bpy.ops.render.render(write_still=True)


def en_pixeles(s, p):
    """Dónde cae un punto del modelo en la imagen (x a la derecha, y hacia abajo)."""
    from bpy_extras.object_utils import world_to_camera_view

    bpy.context.view_layer.update()
    u, v, _ = world_to_camera_view(s, s.camera, Vector(p))
    return (u * LADO, (1 - v) * LADO)


# ── Lo que se repite ───────────────────────────────────────────────────────────────────────────────────────────────
def losa(raiz, z, color=LOSA, borde=True):
    """Una losa: la placa y, en los dos cantos que se ven, su filo de luz."""
    R.caja("losa", (ANCHO, FONDO, LOSA_ALTO), (0, 0, z + LOSA_ALTO / 2), color, raiz, bisel=0.03)
    if borde:
        R.caja("filo_frente", (ANCHO + 0.02, 0.03, 0.035), (0, -FONDO / 2 - 0.012, z + LOSA_ALTO / 2), CIAN, raiz, contorno=0, luz=1.0)
        R.caja("filo_costado", (0.03, FONDO + 0.02, 0.035), (ANCHO / 2 + 0.012, 0, z + LOSA_ALTO / 2), CIAN, raiz, contorno=0, luz=1.0)


def rieles(raiz, z0, alto):
    """Los rieles de los ascensores sobre el frente (−Y): van detrás de la cabina; cada pieza trae su tramo."""
    for cx, _ in CABINAS:
        # Solo las dos guías y la luz: sin placa de fondo, que taparía el piso del hall
        for dx in (-CABINA[0] / 2 - 0.10, CABINA[0] / 2 + 0.10):
            R.caja("guia", (0.09, 0.16, alto), (cx + dx, -FONDO / 2 - 0.16, z0 + alto / 2), METAL, raiz, contorno=0.03)
        R.caja("guia_luz", (0.05, 0.03, alto), (cx, -FONDO / 2 - 0.115, z0 + alto / 2), CIAN, raiz, contorno=0, luz=1.0)
        # Un travesaño por tramo (se ve el ritmo de los pisos)
        R.caja("travesano", (CABINA[0] + 0.30, 0.12, 0.07), (cx, -FONDO / 2 - 0.14, z0 + 0.10), METAL, raiz, contorno=0.02)


def planta(raiz, x, y, z):
    cilindro("maceta", 0.16, 0.26, (x, y, z + 0.13), (0.24, 0.27, 0.40), raiz, contorno=0.03, lados=8)
    for i, (dx, dy, alto) in enumerate(((0, 0, 0.62), (0.10, 0.06, 0.46), (-0.09, -0.05, 0.50))):
        hoja = R.esfera("hoja", (0.20, 0.20, alto), (x + dx, y + dy, z + 0.26 + alto / 2), (0.34, 0.86, 0.66), raiz, contorno=0.03)
        hoja.rotation_euler = (g(8 * (i - 1)), g(10 * (1 - i)), 0)


def ventanas(raiz, z, alto):
    """Las dos paredes del fondo (+Y y −X), con sus ventanas a la ciudad de noche."""
    R.caja("pared_fondo", (ANCHO, 0.12, alto), (0, FONDO / 2 - 0.06, z + alto / 2), PARED, raiz, contorno=0.03)
    R.caja("pared_lado", (0.12, FONDO, alto), (-ANCHO / 2 + 0.06, 0, z + alto / 2), PARED, raiz, contorno=0.03)
    noche = (0.04, 0.11, 0.30)
    luces = [(1.0, 0.80, 0.35), (0.35, 0.90, 1.0), (0.70, 0.45, 1.0)]
    n = 18
    for i in range(n):
        x = -ANCHO / 2 + 0.62 + i * (ANCHO - 1.24) / (n - 1)
        R.caja("ventana", (0.92, 0.02, alto - 0.62), (x, FONDO / 2 - 0.13, z + alto / 2 + 0.10), noche, raiz, contorno=0, luz=1.0)
        # Las luces de la ciudad: unos puntitos, distintos en cada ventana (de día no hay)
        for j in range(0 if CLARA else 12):
            if (i * 3 + j * 5) % 4 == 0:
                continue
            R.caja("lucecita", (0.07, 0.01, 0.05), (x - 0.30 + ((i * 7 + j * 3) % 5) * 0.15, FONDO / 2 - 0.145, z + 0.80 + j * 0.27), luces[(i + j) % 3], raiz, contorno=0, luz=1.0)
    m = 7
    for i in range(m):
        y = -FONDO / 2 + 0.66 + i * (FONDO - 1.32) / (m - 1)
        R.caja("ventana", (0.02, 0.86, alto - 0.62), (-ANCHO / 2 + 0.13, y, z + alto / 2 + 0.10), noche, raiz, contorno=0, luz=1.0)
        for j in range(0 if CLARA else 12):
            if (i * 5 + j * 3) % 4 == 1:
                continue
            R.caja("lucecita", (0.01, 0.07, 0.05), (-ANCHO / 2 + 0.145, y - 0.28 + ((i * 3 + j * 7) % 5) * 0.14, z + 0.80 + j * 0.27), luces[(i + j + 1) % 3], raiz, contorno=0, luz=1.0)
    # El zócalo de luz al pie de las paredes
    R.caja("zocalo", (ANCHO - 0.3, 0.02, 0.04), (0, FONDO / 2 - 0.13, z + LOSA_ALTO + 0.05), CIAN, raiz, contorno=0, luz=1.0)
    R.caja("zocalo", (0.02, FONDO - 0.3, 0.04), (-ANCHO / 2 + 0.13, 0, z + LOSA_ALTO + 0.05), CIAN, raiz, contorno=0, luz=1.0)


def columnas(raiz, z, alto):
    """Las columnas de las esquinas que dan a la cámara (finas: no tienen que tapar la sala)."""
    for x, y in ((ANCHO / 2 - 0.07, -FONDO / 2 + 0.07), (-ANCHO / 2 + 0.07, -FONDO / 2 + 0.07), (ANCHO / 2 - 0.07, FONDO / 2 - 0.07)):
        R.caja("columna", (0.12, 0.12, alto), (x, y, z + alto / 2), METAL, raiz, contorno=0.03)


# ── Las piezas ─────────────────────────────────────────────────────────────────────────────────────────────────────
def piso(destino):
    s = escena()
    raiz = R.vacio("piso")
    losa(raiz, 0)
    ventanas(raiz, 0, ALTO)
    columnas(raiz, 0, ALTO)
    # El hall del medio: una guarda de luz a cada lado, que lo separa de las dos alas, y la marca frente a cada puerta
    # (el piso, con las mismas baldosas que las salas, lo dibuja el juego)
    for x in (-HALL / 2 + 0.05, HALL / 2 - 0.05):
        R.caja("guarda", (0.05, FONDO - 0.5, 0.02), (x, 0, LOSA_ALTO + 0.025), CIAN, raiz, contorno=0, luz=1.0)
    for cx, _ in CABINAS:
        R.caja("umbral", (CABINA[0] - 0.1, 0.9, 0.02), (cx, -FONDO / 2 + 0.6, LOSA_ALTO + 0.025), (0.06, 0.30, 0.50), raiz, contorno=0, luz=1.0)
        R.caja("umbral_luz", (CABINA[0] - 0.1, 0.04, 0.02), (cx, -FONDO / 2 + 1.07, LOSA_ALTO + 0.03), AMBAR, raiz, contorno=0, luz=1.0)
    for x in (-HALL / 2 + 0.6, HALL / 2 - 0.6):
        planta(raiz, x, FONDO / 2 - 0.5, LOSA_ALTO)
    rieles(raiz, 0, ALTO)
    foto(destino, s)
    return s


def base(destino):
    s = escena()
    raiz = R.vacio("base")
    # La vereda: una placa más grande que el edificio (más hacia el frente, donde paran los ascensores), con su filo de luz
    # (hacia el frente llega más lejos: ahí va la playa de los frentes, con aire alrededor)
    vw, vd, vy = ANCHO + 2.6, FONDO + 6.2, -2.0
    R.caja("vereda", (vw, vd, 0.16), (0.2, vy, -BASE_ALTO - 0.08), (0.10, 0.12, 0.22), raiz, bisel=0.05)
    R.caja("filo", (vw + 0.04, 0.03, 0.035), (0.2, vy - vd / 2 - 0.012, -BASE_ALTO - 0.06), CIAN, raiz, contorno=0, luz=1.0)
    R.caja("filo", (0.03, vd + 0.04, 0.035), (0.2 + vw / 2 + 0.012, vy, -BASE_ALTO - 0.06), CIAN, raiz, contorno=0, luz=1.0)
    # La planta baja: maciza, con una franja de vidrio encendido en cada cara
    R.caja("cuerpo", (ANCHO, FONDO, BASE_ALTO), (0, 0, -BASE_ALTO / 2), (0.13, 0.15, 0.28), raiz, bisel=0.03)
    R.caja("vidrio_frente", (ANCHO - 0.5, 0.02, 0.62), (0, -FONDO / 2 - 0.012, -BASE_ALTO / 2 + 0.22), (0.06, 0.30, 0.50), raiz, contorno=0, luz=1.0)
    R.caja("vidrio_costado", (0.02, FONDO - 0.5, 0.62), (ANCHO / 2 + 0.012, 0, -BASE_ALTO / 2 + 0.22), (0.05, 0.24, 0.42), raiz, contorno=0, luz=1.0)
    for i in range(25):
        x = -ANCHO / 2 + 0.55 + i * (ANCHO - 1.1) / 24
        R.caja("parante", (0.05, 0.03, 0.66), (x, -FONDO / 2 - 0.02, -BASE_ALTO / 2 + 0.22), METAL, raiz, contorno=0)
    # La entrada, sobre el frente (−Y), en el ala de la derecha (el medio es de los ascensores): el pórtico ámbar, la
    # puerta y los escalones
    ex = HALL / 2 + ALA / 2
    fy = -FONDO / 2
    R.caja("portico", (1.50, 0.60, 1.55), (ex, fy - 0.30, -BASE_ALTO + 0.775), AMBAR, raiz, bisel=0.04)
    R.caja("hueco", (1.10, 0.04, 1.20), (ex, fy - 0.61, -BASE_ALTO + 0.62), (0.03, 0.05, 0.12), raiz, contorno=0, luz=1.0)
    for dx in (-0.27, 0.27):
        R.caja("hoja", (0.48, 0.02, 1.08), (ex + dx, fy - 0.625, -BASE_ALTO + 0.58), (0.10, 0.62, 0.88), raiz, contorno=0, luz=1.0)
    R.caja("cartel", (1.60, 0.10, 0.34), (ex, fy - 0.62, -BASE_ALTO + 1.74), OSCURO, raiz, bisel=0.03, contorno=0.03)
    R.texto("nombre", "opensoma", 0.24, (ex, fy - 0.68, -BASE_ALTO + 1.74), AMBAR, raiz)
    for i in range(3):
        R.caja("escalon", (1.70, 0.30, 0.10), (ex, fy - 0.78 - i * 0.26, -BASE_ALTO + 0.25 - i * 0.10), (0.20, 0.23, 0.36), raiz, bisel=0.02, contorno=0.03)
    # Al pie de los ascensores, la parada de planta baja
    rieles(raiz, -BASE_ALTO, BASE_ALTO)
    for cx, cy in CABINAS:
        R.caja("parada", (CABINA[0] + 0.3, CABINA[1] + 0.5, 0.08), (cx, cy, -BASE_ALTO + 0.04), METAL, raiz, bisel=0.02, contorno=0.03)
        R.caja("parada_luz", (CABINA[0] + 0.1, CABINA[1] + 0.3, 0.02), (cx, cy, -BASE_ALTO + 0.09), (0.06, 0.30, 0.50), raiz, contorno=0, luz=1.0)
    # Unas plantas en la vereda
    planta(raiz, ANCHO / 2 - 0.6, -FONDO / 2 - 1.0, -BASE_ALTO)
    # La playa de los frentes: la tarima con su filo de luz y, para cada cubo, su lugar encendido
    f = FRENTES
    fw = (f["columnas"] - 1) * f["dx"] + 1.1
    fd = (f["filas"] - 1) * -f["dy"] + 1.1
    fx = f["x"] + (f["columnas"] - 1) * f["dx"] / 2
    fy = f["y"] + (f["filas"] - 1) * f["dy"] / 2
    R.caja("playa", (fw, fd, f["alto"]), (fx, fy, -BASE_ALTO + f["alto"] / 2), (0.06, 0.08, 0.17), raiz, bisel=0.02, contorno=0.03)
    for dx, dy, medida in ((0, -fd / 2, (fw, 0.03, 0.03)), (0, fd / 2, (fw, 0.03, 0.03)), (-fw / 2, 0, (0.03, fd, 0.03)), (fw / 2, 0, (0.03, fd, 0.03))):
        R.caja("playa_filo", medida, (fx + dx, fy + dy, -BASE_ALTO + f["alto"] + 0.005), CIAN, raiz, contorno=0, luz=1.0)
    for i in range(f["columnas"]):
        for j in range(f["filas"]):
            x, y = f["x"] + i * f["dx"], f["y"] + j * f["dy"]
            R.caja("lugar", (0.78, 0.78, 0.012), (x, y, -BASE_ALTO + f["alto"] + 0.006), (0.05, 0.22, 0.38), raiz, contorno=0, luz=1.0)
            R.caja("lugar_centro", (0.62, 0.62, 0.012), (x, y, -BASE_ALTO + f["alto"] + 0.012), (0.04, 0.07, 0.16), raiz, contorno=0, luz=1.0)
    # Unas plantas en las puntas de la playa, del lado de la calle (lejos de los cubos)
    for x in (fx - fw / 2 - 0.45, fx + fw / 2 + 0.45):
        planta(raiz, x, fy - fd / 2 - 0.1, -BASE_ALTO)
    planta(raiz, ANCHO / 2 + 0.9, FONDO / 2 - 0.4, -BASE_ALTO)
    foto(destino, s)


CLARO = (0.80, 0.86, 0.96)
EQUIPO = (0.22, 0.25, 0.40)
TUBO = (0.46, 0.53, 0.76)


def equipos(raiz):
    """
    Los equipos de comunicaciones de la terraza: la torre reticulada con sus paneles y sus enlaces, el pedestal del
    radar, el radomo, el plato satelital y los mástiles. Todo quieto: lo que gira, titila o emite lo dibuja el juego.
    """
    z0 = LOSA_ALTO
    # ── La torre: cuatro patas que se cierran hacia arriba, con sus anillos y sus diagonales ──
    x, y = ANTENA
    r0, r1, alto, niveles = 0.44, 0.11, TORRE_RETICULA, 7
    radio = lambda h: r0 + (r1 - r0) * h / alto  # noqa: E731
    esquinas = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    punto = lambda i, h: (x + esquinas[i % 4][0] * radio(h), y + esquinas[i % 4][1] * radio(h), z0 + h)  # noqa: E731
    R.caja("torre_base", (1.15, 1.15, 0.10), (x, y, z0 + 0.05), OSCURO, raiz, bisel=0.02, contorno=0.03)
    for i in range(4):
        barra("torre_pata", punto(i, 0.08), punto(i, alto), 0.032, TUBO, raiz, contorno=0.018)
    for n in range(niveles + 1):
        h = 0.08 + (alto - 0.08) * n / niveles
        for i in range(4):
            barra("torre_anillo", punto(i, h), punto(i + 1, h), 0.016, TUBO, raiz, contorno=0.012)
            if n < niveles:
                h2 = 0.08 + (alto - 0.08) * (n + 1) / niveles
                a, b = (i, i + 1) if n % 2 == 0 else (i + 1, i)
                barra("torre_diagonal", punto(a, h), punto(b, h2), 0.012, METAL, raiz, contorno=0.01)
    # La plataforma, con su baranda de luz
    hp = TORRE_PLATAFORMA
    R.caja("torre_plataforma", (0.92, 0.92, 0.05), (x, y, z0 + hp), METAL, raiz, bisel=0.01, contorno=0.025)
    for dx, dy, medida in ((0, -0.47, (0.92, 0.015, 0.03)), (0.47, 0, (0.015, 0.92, 0.03))):
        R.caja("torre_plataforma_luz", medida, (x + dx, y + dy, z0 + hp), CIAN, raiz, contorno=0, luz=1.0)
    # Los paneles de celular (tres caras) y dos enlaces de microondas (los tambores)
    for dx, dy, giro in ((0, -1, 0), (1, 0, 90), (0, 1, 0), (-1, 0, 90)):
        panel = R.caja("torre_panel", (0.17, 0.06, 0.58), (x + dx * 0.33, y + dy * 0.33, z0 + 2.32), CLARO, raiz, bisel=0.015, contorno=0.02)
        panel.rotation_euler = (0, 0, g(giro))
    for dx, dy, h in ((0, -1, 1.25), (1, 0, 0.95)):
        tambor = cilindro("torre_tambor", 0.21, 0.13, (x + dx * 0.52, y + dy * 0.52, z0 + h), CLARO, raiz, contorno=0.02, lados=20)
        tambor.rotation_euler = (g(90), 0, 0) if dx == 0 else (0, g(90), 0)
        frente = cilindro("torre_tambor_frente", 0.15, 0.02, (x + dx * 0.595, y + dy * 0.595, z0 + h), (0.06, 0.30, 0.50), raiz, contorno=0, luz=1.0, lados=20)
        frente.rotation_euler = tambor.rotation_euler
    # La aguja, con dos látigos
    cilindro("torre_aguja", 0.022, TORRE_ALTO - alto, (x, y, z0 + (alto + TORRE_ALTO) / 2), CLARO, raiz, contorno=0.015, lados=8)
    cilindro("torre_tope", 0.13, 0.05, (x, y, z0 + alto + 0.02), METAL, raiz, contorno=0.02, lados=12)
    for dx, dy in ((-0.09, 0.09), (0.09, -0.09)):
        cilindro("torre_latigo", 0.008, 0.42, (x + dx, y + dy, z0 + alto + 0.23), METAL, raiz, contorno=0.008, lados=6)
    # El gabinete de los equipos, al pie, con sus luces
    gx, gy = x + 1.45, y - 0.2
    R.caja("gabinete", (0.95, 0.55, 0.78), (gx, gy, z0 + 0.39), EQUIPO, raiz, bisel=0.03, contorno=0.03)
    for k, color in enumerate((CIAN, AMBAR, CIAN, (0.43, 0.91, 0.66))):
        R.caja("gabinete_luz", (0.13, 0.02, 0.05), (gx - 0.30 + k * 0.20, gy - 0.28, z0 + 0.60), color, raiz, contorno=0, luz=1.0)
    R.caja("gabinete_rejilla", (0.70, 0.02, 0.22), (gx, gy - 0.28, z0 + 0.30), OSCURO, raiz, contorno=0)
    barra("cable", (gx - 0.47, gy, z0 + 0.04), (x + 0.5, y, z0 + 0.04), 0.03, OSCURO, raiz, contorno=0)

    # ── El radar: el pedestal, la columna y el plato giratorio (la antena que gira va en el juego) ──
    x, y = RADAR
    R.caja("radar_base", (1.25, 1.25, 0.42), (x, y, z0 + 0.21), EQUIPO, raiz, bisel=0.05)
    aro(0.50, 0.02, (x, y, z0 + 0.43), CIAN, raiz)
    cilindro("radar_columna", 0.20, RADAR_ALTO - 0.50, (x, y, z0 + 0.42 + (RADAR_ALTO - 0.50) / 2), TUBO, raiz, contorno=0.025, lados=14)
    cilindro("radar_giro", 0.33, 0.08, (x, y, z0 + RADAR_ALTO - 0.04), METAL, raiz, contorno=0.025, lados=20)
    for k in range(3):
        R.caja("radar_luz", (0.02, 0.16, 0.05), (x + 0.63, y - 0.3 + k * 0.3, z0 + 0.26), AMBAR if k == 1 else CIAN, raiz, contorno=0, luz=1.0)

    # ── El radomo: una esfera facetada sobre su base ──
    x, y = RADOMO
    cilindro("radomo_base", 0.62, RADOMO_Z - RADOMO_RADIO * 0.72, (x, y, z0 + (RADOMO_Z - RADOMO_RADIO * 0.72) / 2), EQUIPO, raiz, contorno=0.03, lados=16)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=RADOMO_RADIO, location=(x, y, z0 + RADOMO_Z))
    bola = R.terminar(bpy.context.object, CLARO, raiz, contorno=0.03)
    for p in bola.data.polygons:  # facetada: cada cara con su tono
        p.use_smooth = False
    aro(0.66, 0.02, (x, y, z0 + RADOMO_Z - RADOMO_RADIO * 0.70), CIAN, raiz)

    # ── El plato satelital: mira arriba y hacia adelante ──
    x, y = PLATO
    R.caja("plato_base", (0.85, 0.85, 0.30), (x, y, z0 + 0.15), EQUIPO, raiz, bisel=0.04)
    cilindro("plato_columna", 0.10, PLATO_Z - 0.30, (x, y, z0 + 0.30 + (PLATO_Z - 0.30) / 2), TUBO, raiz, contorno=0.02, lados=10)
    R.esfera("plato_rotula", (0.30, 0.30, 0.30), (x, y, z0 + PLATO_Z), METAL, raiz, contorno=0.025)
    cabeza = R.vacio("plato", (x, y, z0 + PLATO_Z), raiz)
    cabeza.rotation_euler = Vector(PLATO_DIR).to_track_quat("Z", "Y").to_euler()
    R.cono("plato_cuenco", 0.14, 0.92, 0.30, (0, 0, 0.22), CLARO, cabeza, contorno=0.03)
    cilindro("plato_fondo", 0.80, 0.012, (0, 0, 0.376), (0.60, 0.68, 0.86), cabeza, contorno=0, lados=32)
    aro(0.52, 0.014, (0, 0, 0.385), CIAN, cabeza)
    aro(0.24, 0.012, (0, 0, 0.385), CIAN, cabeza)
    for a in (90, 210, 330):
        barra("plato_soporte", (math.cos(g(a)) * 0.86, math.sin(g(a)) * 0.86, 0.37), (0, 0, PLATO_FOCO), 0.014, METAL, cabeza, contorno=0.01)
    R.esfera("plato_receptor", (0.16, 0.16, 0.16), (0, 0, PLATO_FOCO), OSCURO, cabeza, contorno=0.02)

    # ── Los mástiles: un caño fino con sus travesaños y un par de dipolos ──
    for x, y, h in MASTILES:
        cilindro("mastil_pie", 0.14, 0.10, (x, y, z0 + 0.05), OSCURO, raiz, contorno=0.03, lados=10)
        cilindro("mastil", 0.03, h, (x, y, z0 + h / 2), TUBO, raiz, contorno=0.018, lados=8)
        for f, largo in ((0.55, 0.50), (0.72, 0.38), (0.88, 0.26)):
            R.caja("mastil_brazo", (largo, 0.025, 0.025), (x, y, z0 + h * f), CLARO, raiz, contorno=0.012)
        for sx in (-1, 1):
            barra("mastil_tensor", (x + sx * 0.45, y + 0.3, z0 + 0.02), (x, y, z0 + h * 0.5), 0.006, METAL, raiz, contorno=0)


def terraza_verde(raiz):
    """
    La terraza de un edificio inteligente: en el ala izquierda, un **jardín** (césped, canteros con árboles, un deck de
    madera con bancos y una sombrilla); en la derecha, los **paneles solares**; sobre el hall, dos lucernarios; y al
    fondo, los equipos de aire, chicos y blancos. Nada de antenas, radares ni drones.
    """
    z0 = LOSA_ALTO
    pasto = (0.52, 0.78, 0.42)
    pasto2 = (0.44, 0.70, 0.36)
    madera = (0.80, 0.66, 0.48)
    copa = (0.30, 0.62, 0.34)
    tronco = (0.52, 0.38, 0.26)
    blanco = (0.97, 0.98, 1.0)
    xi0, xi1 = -ANCHO / 2 + 0.6, -HALL / 2 - 0.5
    xd0, xd1 = HALL / 2 + 0.5, ANCHO / 2 - 0.6
    y0, y1 = -FONDO / 2 + 0.6, FONDO / 2 - 0.6
    # El jardín: el césped, un sendero de madera en diagonal y el deck
    R.caja("cesped", (xi1 - xi0, y1 - y0, 0.07), ((xi0 + xi1) / 2, (y0 + y1) / 2, z0 + 0.035), pasto, raiz, bisel=0.05, contorno=0)
    for k in range(5):
        R.caja("franja", (xi1 - xi0 - 0.6, 0.5, 0.012), ((xi0 + xi1) / 2, y0 + 1.2 + k * 2.3, z0 + 0.075), pasto2, raiz, contorno=0)
    R.caja("deck", (4.2, 3.4, 0.10), (xi1 - 2.5, y0 + 2.2, z0 + 0.06), madera, raiz, bisel=0.03, contorno=0)
    for k in range(7):
        R.caja("tabla", (0.03, 3.3, 0.012), (xi1 - 4.4 + k * 0.63, y0 + 2.2, z0 + 0.115), (0.68, 0.54, 0.38), raiz, contorno=0)
    R.caja("sendero", (0.9, y1 - y0 - 4.2, 0.09), (xi1 - 2.5, y0 + 3.9 + (y1 - y0 - 4.2) / 2, z0 + 0.05), madera, raiz, bisel=0.02, contorno=0)
    # Los bancos y la mesa con su sombrilla
    for dx in (-1.2, 1.2):
        R.caja("banco", (0.5, 1.5, 0.22), (xi1 - 2.5 + dx, y0 + 2.2, z0 + 0.23), blanco, raiz, bisel=0.05, contorno=0)
    cilindro("mesa", 0.42, 0.05, (xi1 - 2.5, y0 + 2.2, z0 + 0.42), blanco, raiz, contorno=0, lados=24)
    cilindro("mastil", 0.03, 1.3, (xi1 - 2.5, y0 + 2.2, z0 + 0.75), METAL, raiz, contorno=0, lados=8)
    R.cono("sombrilla", 1.15, 0.05, 0.36, (xi1 - 2.5, y0 + 2.2, z0 + 1.48), (0.98, 0.62, 0.22), raiz, contorno=0)
    # Los canteros con sus árboles, y unos arbustos
    for x, y, alto in ((xi0 + 1.2, y1 - 1.3, 1.5), (xi0 + 4.4, y1 - 1.5, 1.2), (xi0 + 7.8, y1 - 1.2, 1.6), (xi0 + 1.3, y0 + 4.6, 1.3), (xi0 + 1.2, y0 + 1.3, 1.1), (xi0 + 5.2, y0 + 5.6, 1.0)):
        R.caja("cantero", (0.95, 0.95, 0.30), (x, y, z0 + 0.15), blanco, raiz, bisel=0.05, contorno=0)
        cilindro("tronco", 0.07, alto * 0.55, (x, y, z0 + 0.30 + alto * 0.275), tronco, raiz, contorno=0, lados=8)
        R.esfera("copa", (alto * 0.95, alto * 0.95, alto * 0.85), (x, y, z0 + 0.30 + alto * 0.80), copa, raiz, contorno=0)
        R.esfera("copa2", (alto * 0.6, alto * 0.6, alto * 0.55), (x + alto * 0.25, y - alto * 0.2, z0 + 0.30 + alto * 1.05), (0.38, 0.70, 0.40), raiz, contorno=0)
    for x, y in ((xi0 + 3.0, y0 + 0.9), (xi0 + 3.8, y0 + 0.9), (xi0 + 8.6, y0 + 6.6), (xi0 + 9.3, y0 + 6.9)):
        R.esfera("arbusto", (0.7, 0.7, 0.5), (x, y, z0 + 0.28), copa, raiz, contorno=0)
    # Los paneles solares: cuatro filas inclinadas hacia el frente
    panel = (0.12, 0.24, 0.52)
    for fila in range(4):
        y = y0 + 1.5 + fila * 2.35
        for col in range(5):
            x = xd0 + 1.3 + col * 2.05
            if fila == 3 and col > 2:
                continue
            p = R.caja("panel", (1.85, 1.25, 0.05), (x, y, z0 + 0.42), panel, raiz, bisel=0.01, contorno=0)
            p.rotation_euler = (g(22), 0, 0)
            m = R.caja("marco", (1.92, 0.05, 0.06), (x, y - 0.56, z0 + 0.20), blanco, raiz, contorno=0)
            m.rotation_euler = (g(22), 0, 0)
            for dx in (-0.31, 0.31):
                r = R.caja("celda", (0.02, 1.2, 0.055), (x + dx, y, z0 + 0.425), (0.30, 0.46, 0.80), raiz, contorno=0)
                r.rotation_euler = (g(22), 0, 0)
            for dx in (-0.8, 0.8):
                R.caja("pata", (0.05, 0.05, 0.62), (x + dx, y + 0.5, z0 + 0.31), METAL, raiz, contorno=0)
    # Los equipos de aire (chicos, blancos), al fondo del ala derecha
    for x in (xd1 - 1.0, xd1 - 2.6):
        R.caja("aire", (1.2, 0.9, 0.55), (x, y1 - 0.9, z0 + 0.275), blanco, raiz, bisel=0.05, contorno=0)
        R.caja("rejilla", (0.9, 0.02, 0.32), (x, y1 - 1.36, z0 + 0.30), METAL, raiz, contorno=0)
    # Los lucernarios del hall
    for y in (-0.6, 2.9):
        R.caja("lucernario_marco", (HALL - 1.2, 2.4, 0.16), (0, y, z0 + 0.08), blanco, raiz, bisel=0.03, contorno=0)
        R.caja("lucernario", (HALL - 1.6, 2.0, 0.05), (0, y, z0 + 0.17), (0.66, 0.84, 0.98), raiz, contorno=0, luz=1.0)


def techo(destino):
    s = escena()
    raiz = R.vacio("techo")
    losa(raiz, 0, color=(0.17, 0.20, 0.33))
    # El parapeto
    for medida, pos in (
        ((ANCHO, 0.10, 0.22), (0, -FONDO / 2 + 0.05, LOSA_ALTO + 0.11)),
        ((ANCHO, 0.10, 0.22), (0, FONDO / 2 - 0.05, LOSA_ALTO + 0.11)),
        ((0.10, FONDO, 0.22), (ANCHO / 2 - 0.05, 0, LOSA_ALTO + 0.11)),
        ((0.10, FONDO, 0.22), (-ANCHO / 2 + 0.05, 0, LOSA_ALTO + 0.11)),
    ):
        R.caja("parapeto", medida, pos, METAL, raiz, contorno=0.03)
    # La casilla de los ascensores, sobre sus rieles
    R.caja("casilla", (HALL + 0.4, 1.3, 0.62), (0, -FONDO / 2 + 0.72, LOSA_ALTO + 0.31), (0.20, 0.23, 0.36), raiz, bisel=0.04)
    R.caja("casilla_luz", (HALL, 0.02, 0.08), (0, -FONDO / 2 + 0.06, LOSA_ALTO + 0.46), AMBAR, raiz, contorno=0, luz=1.0)
    for cx, _ in CABINAS:
        R.caja("cabezal", (CABINA[0] + 0.40, 0.50, 0.30), (cx, -FONDO / 2 - 0.26, 0.02), METAL, raiz, bisel=0.03, contorno=0.03)
        R.caja("cabezal_luz", (CABINA[0] + 0.10, 0.02, 0.06), (cx, -FONDO / 2 - 0.52, 0.02), CIAN, raiz, contorno=0, luz=1.0)
    terraza_verde(raiz)
    foto(destino, s)


def cabina(destino):
    """La cabina: el piso con su aro de luz, los parantes y el techo. El vidrio y quien viaja los pone el juego."""
    s = escena()
    raiz = R.vacio("cabina", (CABINAS[0][0], CABINAS[0][1], 0))
    w, d, h = CABINA
    R.caja("piso", (w, d, 0.10), (0, 0, 0.05), METAL, raiz, bisel=0.02, contorno=0.03)
    R.caja("piso_luz", (w - 0.16, d - 0.16, 0.02), (0, 0, 0.11), (0.06, 0.30, 0.50), raiz, contorno=0, luz=1.0)
    # El fondo de la cabina da al edificio (+Y)
    R.caja("fondo", (w - 0.06, 0.04, h - 0.12), (0, d / 2 - 0.03, h / 2 + 0.02), (0.05, 0.10, 0.24), raiz, contorno=0, luz=1.0)
    for x, y in ((-w / 2 + 0.04, -d / 2 + 0.04), (-w / 2 + 0.04, d / 2 - 0.04), (w / 2 - 0.04, d / 2 - 0.04)):
        R.caja("parante", (0.06, 0.06, h), (x, y, h / 2), METAL, raiz, contorno=0.02)
    R.caja("techo", (w + 0.06, d + 0.06, 0.12), (0, 0, h + 0.04), METAL, raiz, bisel=0.02, contorno=0.03)
    R.caja("techo_luz", (0.02, d - 0.10, 0.05), (w / 2 + 0.035, 0, h + 0.04), AMBAR, raiz, contorno=0, luz=1.0)
    R.caja("techo_luz", (w - 0.10, 0.02, 0.05), (0, -d / 2 - 0.035, h + 0.04), AMBAR, raiz, contorno=0, luz=1.0)
    foto(destino, s)


# El dron de la terraza: dónde van sus cuatro rotores (x, y), a qué altura giran, cuánto mide cada hélice y a qué
# altura quedan la luz de la panza y la baliza de arriba. El juego dibuja con esto lo que se mueve (`roofLife`).
DRON_ROTORES = [(0.58, 0.58), (-0.58, 0.58), (-0.58, -0.58), (0.58, -0.58)]
DRON_ROTOR_Z = 0.19
DRON_HELICE = 0.27
DRON_LUZ_Z = -0.27
DRON_BALIZA_Z = 0.42


def dron(destino):
    """
    Un dron de la terraza: un cuadricóptero con su cuerpo, la cúpula, los cuatro brazos con su motor y su aro
    protector, los patines y la cámara que cuelga. Va **sin hélices y sin luces de color**: las hélices girando, la luz
    de la panza y la baliza (cada dron de su color) las dibuja el juego encima.
    """
    s = escena()
    raiz = R.vacio("dron")
    casco = (0.20, 0.25, 0.46)
    claro = (0.42, 0.50, 0.74)
    # Los brazos (por debajo del cuerpo en la lista: el cuerpo los tapa en el medio)
    for i, (x, y) in enumerate(DRON_ROTORES):
        brazo = R.caja("brazo", (0.74, 0.085, 0.055), (x / 2, y / 2, 0.02), METAL, raiz, bisel=0.015, contorno=0.025)
        brazo.rotation_euler = (0, 0, g(45 + 90 * i))
        cilindro("motor", 0.085, 0.20, (x, y, 0.07), claro, raiz, contorno=0.025, lados=14)
        cilindro("motor_tapa", 0.05, 0.03, (x, y, DRON_ROTOR_Z + 0.01), OSCURO, raiz, contorno=0, lados=12)
        # El aro que protege la hélice
        bpy.ops.mesh.primitive_torus_add(major_radius=DRON_HELICE + 0.035, minor_radius=0.022, major_segments=40, minor_segments=8, location=(x, y, DRON_ROTOR_Z - 0.03))
        R.terminar(bpy.context.object, claro, raiz, contorno=0.02)
        # (dos rayos que lo sostienen)
        for a in (45 + 90 * i + 90, 45 + 90 * i):
            rayo = R.caja("rayo", (2 * DRON_HELICE + 0.05, 0.025, 0.02), (x, y, DRON_ROTOR_Z - 0.06), METAL, raiz, contorno=0)
            rayo.rotation_euler = (0, 0, g(a))
    # El cuerpo: un casco chato, la cúpula de arriba y una franja clara que lo rodea
    R.esfera("cuerpo", (0.70, 0.70, 0.34), (0, 0, 0), casco, raiz, contorno=0.03)
    R.esfera("cupula", (0.40, 0.40, 0.26), (0, 0, 0.10), (0.30, 0.37, 0.62), raiz, contorno=0.025)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.345, minor_radius=0.018, major_segments=48, minor_segments=8, location=(0, 0, 0.0))
    R.terminar(bpy.context.object, (0.78, 0.92, 1.0), raiz, contorno=0, luz=1.0)
    # La antena
    cilindro("antena", 0.012, 0.22, (-0.10, 0.10, 0.30), METAL, raiz, contorno=0.012, lados=6)
    # Los patines, con sus cuatro patas
    for x in (-0.20, 0.20):
        R.caja("patin", (0.05, 0.78, 0.04), (x, 0, -0.34), claro, raiz, bisel=0.012, contorno=0.025)
        for y in (-0.22, 0.22):
            R.caja("pata", (0.035, 0.035, 0.22), (x, y, -0.24), METAL, raiz, contorno=0.02)
    # La cámara que cuelga (su luz la pone el juego)
    cilindro("cuello", 0.05, 0.08, (0, 0, -0.18), METAL, raiz, contorno=0.02, lados=10)
    R.esfera("camara", (0.20, 0.20, 0.18), (0, 0, DRON_LUZ_Z), OSCURO, raiz, contorno=0.025)
    foto(destino, s)


def main():
    args = ARGS
    solo = set(args[args.index("--solo") + 1].split(",")) if "--solo" in args else None
    os.makedirs(R.SALIDA, exist_ok=True)
    s = None
    prefijo = "edificio-clara" if CLARA else "edificio"
    for nombre, arma in (("piso", piso), ("base", base), ("techo", techo), ("cabina", cabina), ("dron", dron)):
        if not solo or nombre in solo:
            arma(os.path.join(R.SALIDA, f"{prefijo}-{nombre}.png"))
            s = bpy.context.scene
    # Dónde cae el origen y cuánto mide una unidad hacia cada lado, en píxeles de la imagen
    o = en_pixeles(s, (0, 0, 0))
    eje = lambda p: [round(c - o[i], 4) for i, c in enumerate(en_pixeles(s, p))]  # noqa: E731
    datos = {
        "lado": LADO,
        "origen": [round(o[0], 3), round(o[1], 3)],
        "x": eje((1, 0, 0)),
        "y": eje((0, 1, 0)),
        "z": eje((0, 0, 1)),
        "medidas": {
            "ancho": ANCHO,
            "fondo": FONDO,
            "alto": ALTO,
            "losa": LOSA_ALTO,
            "base": BASE_ALTO,
            "hall": HALL,
            "cabinas": [list(c) for c in CABINAS],
            "cabina": list(CABINA),
            "sala": list(SALA),
            "antena": [ANTENA[0], ANTENA[1], LOSA_ALTO + TORRE_ALTO + 0.04],
            # Los equipos de la terraza, medidos desde su losa (como `antena`)
            "terraza": {
                "torre": {"plataforma": LOSA_ALTO + TORRE_PLATAFORMA, "radio": 0.46},
                "radar": [RADAR[0], RADAR[1], LOSA_ALTO + RADAR_ALTO],
                "radomo": [RADOMO[0], RADOMO[1], LOSA_ALTO + RADOMO_Z, RADOMO_RADIO],
                "plato": {
                    "foco": [round(c, 4) for c in (Vector((PLATO[0], PLATO[1], LOSA_ALTO + PLATO_Z)) + Vector(PLATO_DIR).normalized() * PLATO_FOCO)],
                    "dir": [round(c, 4) for c in Vector(PLATO_DIR).normalized()],
                },
                "mastiles": [[x, y, LOSA_ALTO + h] for x, y, h in MASTILES],
            },
            "frentes": FRENTES,
            "dron": {"rotores": [list(r) for r in DRON_ROTORES], "rotorZ": DRON_ROTOR_Z, "helice": DRON_HELICE, "luzZ": DRON_LUZ_Z, "balizaZ": DRON_BALIZA_Z},
        },
    }
    with open(os.path.join(R.SALIDA, f"{prefijo}.json"), "w", encoding="utf-8") as f:
        json.dump(datos, f, indent=1)
    print("edificio: listo")


main()
