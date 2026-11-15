"""
El **edificio** de la Oficina, hecho en Blender con las piezas, la luz y la cámara de `robot.py`: cuando un proyecto
se trabaja en varias oficinas (una por PC), el juego las muestra como un edificio en corte, un piso por oficina.

Se arma **por piezas que se apilan**, todas con la misma cámara, así encajan solas:

- `edificio-base.png`: la vereda y la planta baja, con la entrada.
- `edificio-piso.png`: un piso en corte (la losa, las paredes del fondo con sus ventanas, los puestos, el sillón y
  los rieles de los dos ascensores). El juego lo repite, uno por oficina.
- `edificio-techo.png`: la terraza, con los equipos de aire y la antena.
- `edificio-cabina.png`: la cabina de un ascensor (el juego la sube y la baja, con Vos adentro).

Los robots, Vos, el vidrio y las luces que se mueven los pone el juego (`building.ts`). Además escribe
`edificio.json`: dónde cae el origen del modelo en la imagen y cuántos píxeles mide una unidad hacia cada lado, que
es lo que usa el juego para ubicar cada cosa sin repetir la cuenta de la cámara. Las medidas del modelo (`MEDIDAS`)
también van ahí: si cambian acá, el juego las toma solo.

Uso (desde `panel/`):  blender --background --python src/lib/office/art/blender/edificio.py
Después:               node src/lib/office/art/building.mjs   (arma `art/building-atlas.ts`)

La cámara mira desde +X −Y: las caras que se ven son la de −Y (el frente abierto, a la izquierda en la pantalla) y la
de +X (el costado de los ascensores, a la derecha).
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

g = math.radians
CIAN = (0.10, 0.95, 1.0)
AMBAR = (1.0, 0.70, 0.22)
METAL = (0.16, 0.18, 0.30)
OSCURO = (0.09, 0.10, 0.19)
LOSA = (0.20, 0.23, 0.36)
PARED = (0.11, 0.13, 0.25)
PISO = (0.07, 0.10, 0.22)
VIOLETA = (0.62, 0.36, 1.0)

# Medidas del modelo, en unidades de Blender. El juego las lee de `edificio.json`.
ANCHO = 6.4  # a lo largo de X
FONDO = 4.2  # a lo largo de Y
ALTO = 2.5  # de un piso (de losa a losa): alto, para que por el frente abierto se vea la sala hasta el fondo
LOSA_ALTO = 0.14
BASE_ALTO = 1.9  # la planta baja
# Los dos ascensores, sobre la cara +X: dónde está el centro de cada cabina
CABINA_X = ANCHO / 2 + 0.68
CABINAS_Y = (-1.2, 0.95)
CABINA = (1.05, 1.0, 1.9)
# Los puestos del fondo (donde trabajan los robots) y los lugares de adelante (donde descansan)
PUESTOS = [(-2.25, 0.85), (-0.95, 0.85), (0.35, 0.85), (1.65, 0.85)]
DESCANSO = [(-1.3, -0.7), (-0.1, -1.3), (1.1, -0.6), (2.2, -1.3), (-2.6, -1.4), (0.5, -0.1)]
# Por dónde entra Vos a un piso al bajar del ascensor
LLEGADA = (ANCHO / 2 - 0.55, -0.15)

VISTA = 15.0  # unidades que entran en el cuadro
LADO = 1100  # píxeles del cuadro


def cilindro(nombre, radio, alto, pos, color, padre, contorno=0.04, luz=0.0, lados=24):
    bpy.ops.mesh.primitive_cylinder_add(vertices=lados, radius=radio, depth=alto, location=pos)
    ob = bpy.context.object
    ob.name = nombre
    return R.terminar(ob, color, padre, contorno, luz)


def escena():
    s = R.escena()
    s.render.resolution_x = LADO
    s.render.resolution_y = LADO
    s.camera.data.ortho_scale = VISTA
    # La cámara apunta al medio del edificio más alto que se arma de prueba; da igual: todas las piezas usan la misma
    mira = Vector((0, 0, 2.2))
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
    """Los rieles de los dos ascensores sobre la cara +X: van detrás de la cabina; cada pieza trae su tramo."""
    for cy in CABINAS_Y:
        # La placa del fondo del hueco y sus dos guías
        R.caja("hueco", (0.10, CABINA[1] + 0.34, alto), (ANCHO / 2 + 0.05, cy, z0 + alto / 2), OSCURO, raiz, contorno=0.03)
        for dy in (-CABINA[1] / 2 - 0.10, CABINA[1] / 2 + 0.10):
            R.caja("guia", (0.16, 0.09, alto), (ANCHO / 2 + 0.16, cy + dy, z0 + alto / 2), METAL, raiz, contorno=0.03)
        R.caja("guia_luz", (0.03, 0.05, alto), (ANCHO / 2 + 0.115, cy, z0 + alto / 2), CIAN, raiz, contorno=0, luz=1.0)
        # Un travesaño por tramo (se ve el ritmo de los pisos)
        R.caja("travesano", (0.12, CABINA[1] + 0.30, 0.07), (ANCHO / 2 + 0.14, cy, z0 + 0.10), METAL, raiz, contorno=0.02)


def puesto(raiz, x, y, z):
    """Un puesto de trabajo: el escritorio y su pantalla encendida, mirando hacia el frente (−Y)."""
    R.caja("mesa", (0.86, 0.42, 0.06), (x, y + 0.62, z + 0.50), (0.24, 0.27, 0.40), raiz, bisel=0.02, contorno=0.03)
    R.caja("pata", (0.10, 0.30, 0.46), (x, y + 0.66, z + 0.24), OSCURO, raiz, contorno=0.02)
    R.caja("monitor", (0.62, 0.05, 0.40), (x, y + 0.80, z + 0.78), OSCURO, raiz, bisel=0.02, contorno=0.02)
    R.caja("imagen", (0.54, 0.02, 0.32), (x, y + 0.77, z + 0.78), (0.10, 0.62, 0.88), raiz, contorno=0, luz=1.0)
    for i, c in enumerate((CIAN, (0.55, 0.95, 1.0), AMBAR)):
        R.caja("renglon", (0.30 - i * 0.07, 0.01, 0.035), (x - 0.08 + i * 0.035, y + 0.755, z + 0.86 - i * 0.08), c, raiz, contorno=0, luz=1.0)


def planta(raiz, x, y, z):
    cilindro("maceta", 0.16, 0.26, (x, y, z + 0.13), (0.24, 0.27, 0.40), raiz, contorno=0.03, lados=8)
    for i, (dx, dy, alto) in enumerate(((0, 0, 0.62), (0.10, 0.06, 0.46), (-0.09, -0.05, 0.50))):
        hoja = R.esfera("hoja", (0.20, 0.20, alto), (x + dx, y + dy, z + 0.26 + alto / 2), (0.34, 0.86, 0.66), raiz, contorno=0.03)
        hoja.rotation_euler = (g(8 * (i - 1)), g(10 * (1 - i)), 0)


def sillon(raiz, x, y, z):
    tela = (0.16, 0.20, 0.38)
    R.caja("sillon", (1.30, 0.50, 0.26), (x, y, z + 0.16), tela, raiz, bisel=0.06, contorno=0.03)
    R.caja("respaldo", (1.30, 0.16, 0.50), (x, y + 0.24, z + 0.30), tela, raiz, bisel=0.06, contorno=0.03)
    R.caja("luz_sillon", (1.20, 0.44, 0.03), (x, y, z + 0.02), CIAN, raiz, contorno=0, luz=1.0)


def ventanas(raiz, z, alto):
    """Las dos paredes del fondo (+Y y −X), con sus ventanas a la ciudad de noche."""
    R.caja("pared_fondo", (ANCHO, 0.12, alto), (0, FONDO / 2 - 0.06, z + alto / 2), PARED, raiz, contorno=0.03)
    R.caja("pared_lado", (0.12, FONDO, alto), (-ANCHO / 2 + 0.06, 0, z + alto / 2), PARED, raiz, contorno=0.03)
    noche = (0.04, 0.11, 0.30)
    luces = [(1.0, 0.80, 0.35), (0.35, 0.90, 1.0), (0.70, 0.45, 1.0)]
    n = 5
    for i in range(n):
        x = -ANCHO / 2 + 0.62 + i * (ANCHO - 1.24) / (n - 1)
        R.caja("ventana", (0.92, 0.02, alto - 0.62), (x, FONDO / 2 - 0.13, z + alto / 2 + 0.10), noche, raiz, contorno=0, luz=1.0)
        # Las luces de la ciudad: unos puntitos, distintos en cada ventana
        for j in range(7):
            if (i * 3 + j * 5) % 4 == 0:
                continue
            R.caja("lucecita", (0.07, 0.01, 0.05), (x - 0.30 + ((i * 7 + j * 3) % 5) * 0.15, FONDO / 2 - 0.145, z + 0.70 + j * 0.24), luces[(i + j) % 3], raiz, contorno=0, luz=1.0)
    m = 4
    for i in range(m):
        y = -FONDO / 2 + 0.66 + i * (FONDO - 1.32) / (m - 1)
        R.caja("ventana", (0.02, 0.86, alto - 0.62), (-ANCHO / 2 + 0.13, y, z + alto / 2 + 0.10), noche, raiz, contorno=0, luz=1.0)
        for j in range(7):
            if (i * 5 + j * 3) % 4 == 1:
                continue
            R.caja("lucecita", (0.01, 0.07, 0.05), (-ANCHO / 2 + 0.145, y - 0.28 + ((i * 3 + j * 7) % 5) * 0.14, z + 0.70 + j * 0.24), luces[(i + j + 1) % 3], raiz, contorno=0, luz=1.0)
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
    # El suelo de la sala: oscuro, con una guarda de luz que marca el pasillo
    R.caja("suelo", (ANCHO - 0.30, FONDO - 0.30, 0.02), (0, 0, LOSA_ALTO + 0.01), PISO, raiz, contorno=0, luz=1.0)
    R.caja("pasillo", (ANCHO - 1.2, 0.03, 0.02), (0.2, 0.25, LOSA_ALTO + 0.025), (0.10, 0.45, 0.75), raiz, contorno=0, luz=1.0)
    ventanas(raiz, 0, ALTO)
    columnas(raiz, 0, ALTO)
    for x, y in PUESTOS:
        puesto(raiz, x, y, LOSA_ALTO)
    sillon(raiz, -2.3, -0.1, LOSA_ALTO)
    planta(raiz, -2.75, 1.6, LOSA_ALTO)
    planta(raiz, 2.8, 1.6, LOSA_ALTO)
    rieles(raiz, 0, ALTO)
    foto(destino, s)
    return s


def base(destino):
    s = escena()
    raiz = R.vacio("base")
    # La vereda: una placa más grande que el edificio, con su filo de luz
    R.caja("vereda", (ANCHO + 2.6, FONDO + 2.6, 0.16), (0.2, -0.2, -BASE_ALTO - 0.08), (0.10, 0.12, 0.22), raiz, bisel=0.05)
    R.caja("filo", (ANCHO + 2.64, 0.03, 0.035), (0.2, -0.2 - (FONDO + 2.6) / 2 - 0.012, -BASE_ALTO - 0.06), CIAN, raiz, contorno=0, luz=1.0)
    R.caja("filo", (0.03, FONDO + 2.64, 0.035), (0.2 + (ANCHO + 2.6) / 2 + 0.012, -0.2, -BASE_ALTO - 0.06), CIAN, raiz, contorno=0, luz=1.0)
    # La planta baja: maciza, con una franja de vidrio encendido en cada cara
    R.caja("cuerpo", (ANCHO, FONDO, BASE_ALTO), (0, 0, -BASE_ALTO / 2), (0.13, 0.15, 0.28), raiz, bisel=0.03)
    R.caja("vidrio_frente", (ANCHO - 0.5, 0.02, 0.62), (0, -FONDO / 2 - 0.012, -BASE_ALTO / 2 + 0.22), (0.06, 0.30, 0.50), raiz, contorno=0, luz=1.0)
    R.caja("vidrio_costado", (0.02, FONDO - 0.5, 0.62), (ANCHO / 2 + 0.012, 0, -BASE_ALTO / 2 + 0.22), (0.05, 0.24, 0.42), raiz, contorno=0, luz=1.0)
    for i in range(7):
        x = -ANCHO / 2 + 0.55 + i * (ANCHO - 1.1) / 6
        R.caja("parante", (0.05, 0.03, 0.66), (x, -FONDO / 2 - 0.02, -BASE_ALTO / 2 + 0.22), METAL, raiz, contorno=0)
    # La entrada, sobre el frente (−Y): el pórtico ámbar, la puerta y los escalones
    ex = 0.9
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
    for cy in CABINAS_Y:
        R.caja("parada", (CABINA[0] + 0.5, CABINA[1] + 0.5, 0.08), (CABINA_X, cy, -BASE_ALTO + 0.04), METAL, raiz, bisel=0.02, contorno=0.03)
        R.caja("parada_luz", (CABINA[0] + 0.3, CABINA[1] + 0.3, 0.02), (CABINA_X, cy, -BASE_ALTO + 0.09), (0.06, 0.30, 0.50), raiz, contorno=0, luz=1.0)
    # Unas plantas en la vereda
    planta(raiz, -2.6, -3.3, -BASE_ALTO)
    planta(raiz, 3.9, 2.4, -BASE_ALTO)
    foto(destino, s)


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
    # Los dos equipos de aire, con su ventilador
    for x, y in ((-1.7, 0.8), (-0.1, 0.8)):
        R.caja("aire", (1.25, 1.25, 0.46), (x, y, LOSA_ALTO + 0.23), (0.22, 0.25, 0.40), raiz, bisel=0.05)
        cilindro("boca", 0.46, 0.06, (x, y, LOSA_ALTO + 0.49), OSCURO, raiz, contorno=0.03, lados=28)
        cilindro("aspas", 0.36, 0.02, (x, y, LOSA_ALTO + 0.53), (0.06, 0.30, 0.50), raiz, contorno=0, luz=1.0, lados=28)
        for a in (0, 60, 120):
            pala = R.caja("pala", (0.66, 0.07, 0.02), (x, y, LOSA_ALTO + 0.55), (0.55, 0.95, 1.0), raiz, contorno=0, luz=1.0)
            pala.rotation_euler = (0, 0, g(a + 15))
    # La casilla de los ascensores, sobre sus rieles, y la antena
    R.caja("casilla", (1.1, 3.4, 0.62), (ANCHO / 2 - 0.62, -0.12, LOSA_ALTO + 0.31), (0.20, 0.23, 0.36), raiz, bisel=0.04)
    R.caja("casilla_luz", (0.02, 3.1, 0.08), (ANCHO / 2 - 0.06, -0.12, LOSA_ALTO + 0.46), AMBAR, raiz, contorno=0, luz=1.0)
    for cy in CABINAS_Y:
        R.caja("cabezal", (0.50, CABINA[1] + 0.40, 0.30), (ANCHO / 2 + 0.26, cy, 0.02), METAL, raiz, bisel=0.03, contorno=0.03)
        R.caja("cabezal_luz", (0.02, CABINA[1] + 0.10, 0.06), (ANCHO / 2 + 0.52, cy, 0.02), CIAN, raiz, contorno=0, luz=1.0)
    cilindro("antena", 0.04, 1.5, (-2.6, -1.5, LOSA_ALTO + 0.75), METAL, raiz, contorno=0.02, lados=8)
    cilindro("antena_pie", 0.16, 0.12, (-2.6, -1.5, LOSA_ALTO + 0.06), OSCURO, raiz, contorno=0.03, lados=10)
    for dz in (0.7, 1.05):
        R.caja("antena_brazo", (0.44, 0.03, 0.03), (-2.6, -1.5, LOSA_ALTO + dz), METAL, raiz, contorno=0)
    # El helipuerto: un aro de luz en el piso de la terraza
    bpy.ops.mesh.primitive_torus_add(major_radius=0.62, minor_radius=0.03, major_segments=48, location=(1.1, -1.0, LOSA_ALTO + 0.02))
    R.terminar(bpy.context.object, CIAN, raiz, luz=1.0)
    foto(destino, s)


def cabina(destino):
    """La cabina: el piso con su aro de luz, los cuatro parantes y el techo. El vidrio y quien viaja los pone el juego."""
    s = escena()
    raiz = R.vacio("cabina", (CABINA_X, CABINAS_Y[0], 0))
    w, d, h = CABINA
    R.caja("piso", (w, d, 0.10), (0, 0, 0.05), METAL, raiz, bisel=0.02, contorno=0.03)
    R.caja("piso_luz", (w - 0.16, d - 0.16, 0.02), (0, 0, 0.11), (0.06, 0.30, 0.50), raiz, contorno=0, luz=1.0)
    R.caja("fondo", (0.04, d - 0.06, h - 0.12), (-w / 2 + 0.03, 0, h / 2 + 0.02), (0.05, 0.10, 0.24), raiz, contorno=0, luz=1.0)
    for x, y in ((-w / 2 + 0.04, -d / 2 + 0.04), (-w / 2 + 0.04, d / 2 - 0.04), (w / 2 - 0.04, d / 2 - 0.04)):
        R.caja("parante", (0.06, 0.06, h), (x, y, h / 2), METAL, raiz, contorno=0.02)
    R.caja("techo", (w + 0.06, d + 0.06, 0.12), (0, 0, h + 0.04), METAL, raiz, bisel=0.02, contorno=0.03)
    R.caja("techo_luz", (0.02, d - 0.10, 0.05), (w / 2 + 0.035, 0, h + 0.04), AMBAR, raiz, contorno=0, luz=1.0)
    R.caja("techo_luz", (w - 0.10, 0.02, 0.05), (0, -d / 2 - 0.035, h + 0.04), AMBAR, raiz, contorno=0, luz=1.0)
    foto(destino, s)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    solo = set(args[args.index("--solo") + 1].split(",")) if "--solo" in args else None
    os.makedirs(R.SALIDA, exist_ok=True)
    s = None
    for nombre, arma in (("piso", piso), ("base", base), ("techo", techo), ("cabina", cabina)):
        if not solo or nombre in solo:
            arma(os.path.join(R.SALIDA, f"edificio-{nombre}.png"))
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
            "cabinaX": CABINA_X,
            "cabinasY": list(CABINAS_Y),
            "cabina": list(CABINA),
            "puestos": [list(p) for p in PUESTOS],
            "descanso": [list(p) for p in DESCANSO],
            "llegada": list(LLEGADA),
            "antena": [-2.6, -1.5, LOSA_ALTO + 1.55],
        },
    }
    with open(os.path.join(R.SALIDA, "edificio.json"), "w", encoding="utf-8") as f:
        json.dump(datos, f, indent=1)
    print("edificio: listo")


main()
