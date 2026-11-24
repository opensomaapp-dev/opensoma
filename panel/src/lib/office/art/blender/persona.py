"""
Las **personas** de la oficina clara, hechas en Blender como un maniquí que se viste: un cuerpo (dos siluetas), la
ropa de arriba (remera, camisa, saco o buzo), la de abajo (pantalón, short o pollera) y el pelo (varios peinados).

Para que cada agente se pueda configurar sin dibujar cada combinación de colores, las piezas no salen con su color
final sino con un **color marcador** por zona (la piel en magenta, el pelo en verde, lo de arriba en rojo, lo de abajo
en azul, el calzado en amarillo). El juego cambia cada marcador por el color elegido (`people.ts`), conservando las
luces y las sombras. Lo que no es marcador (los ojos, la boca, el cuello de la camisa) queda como está.

Salen dos clases de tiras, con las mismas 9 animaciones que los robots (mismo orden que `frameOf` en sprites.ts):
- `persona-<cuerpo>-<arriba>-<abajo>-fila-N.png`: el cuerpo vestido, sin pelo.
- `pelo-<peinado>-fila-N.png`: solo el pelo, ya recortado por lo que lo tapa (el juego lo pone encima).

Usa las piezas y los materiales de `robot.py` (el sombreado de tres tonos planos), con su propia cámara: el cuadro es
más alto que ancho (una persona parada) y el piso cae cerca del borde de abajo.

Uso (desde `panel/`):  blender --background --python src/lib/office/art/blender/persona.py
  (`-- --solo a-camisa-pantalon,pelo-corto` para algunas; `-- --filas 1,3` para algunas animaciones)

Filas 10 a 14, las de la **cocina** (donde descansan): 10 toma café parada · 11 come algo parada · 12 sentada de
frente (en una banqueta, una silla o un sillón: toma, charla) · 13 charla parada · 14 usa algo de espaldas (la cafetera,
la heladera, el microondas) · 15 juega a la consola: sentada de espaldas, mirando la tele, con el joystick en las
manos (corrido a su derecha para que asome). La taza, lo que come y el joystick van con colores sin
tinte (el juego no los cambia).

Filas 17 a 20, las de **sin trabajo** (en la cocina): 17 lee sentada de frente, con el libro abierto en las dos manos
(da vuelta una hoja) · 18 habla por celular parada (en la oreja, y gesticula con la otra mano) · 19 escribe en el
celular parada (con las dos manos, la cabeza baja) · 20 lo mismo, sentada de frente. El libro tiene la tapa verde
azulada (el único tono fuerte lejos de todos los marcadores) y el celular es oscuro, con la pantalla clara.

Fila 16, la del **rack** (mientras se verifica o se integra): parada de espaldas, con los pies quietos, toca los
equipos: aprieta algo arriba, revisa con la otra mano a media altura y se inclina a mirar uno de más abajo.

Filas: 1 parada · 2 trabajando sentada, de espaldas y de tres cuartos (tecleando) · 3 y 4 caminando de frente y de
espaldas · 5 llevando algo con las dos manos adelante · 6 consulta (levanta la mano) · 7 festeja · 8 descansa (cuadros
1 y 2: cabecea; 3 y 4: se estira) · 9 error (las manos en la cabeza).
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import robot as R  # noqa: E402  (las piezas y los materiales)

SALIDA = os.path.join(AQUI, "raw-personas")
# (`PERSONAS_TMP`: un sufijo para la carpeta temporal, así se pueden sacar varias tandas `--solo` a la vez sin pisarse)
TMP = os.path.join(AQUI, "tmp-personas" + os.environ.get("PERSONAS_TMP", ""))
# El cuadro: 96 × 128 píxeles en el atlas (48 × 64 del juego), sacado a 4 veces esa medida
ANCHO, ALTO = 384, 512
ALTO_VISTA = 3.37  # unidades de Blender que entran a lo alto
PISO_ABAJO = 24  # píxeles entre el piso (z = 0, bajo los pies) y el borde de abajo del cuadro

# Los marcadores (como se ven en pantalla): el juego los cambia por el color elegido
PIEL = (0.85, 0.25, 0.85)
PELO = (0.25, 0.80, 0.25)
ARRIBA = (0.90, 0.25, 0.25)
ABAJO = (0.25, 0.35, 0.90)
CALZADO = (0.85, 0.80, 0.20)
# Lo que no cambia
BLANCO = (0.96, 0.97, 1.0)
# Lo que come: tonos casi sin color (un color fuerte lo tomaría el juego por un marcador)
PAN = (0.93, 0.89, 0.82)
RELLENO = (0.50, 0.44, 0.40)
# La tapa del libro: verde azulado, el único tono fuerte que queda lejos de todos los marcadores (a más de 45° de
# cada uno: ver `recolor` en people.ts). Los renglones y el celular, casi sin color
TAPA = (0.16, 0.58, 0.60)
RENGLON = (0.62, 0.64, 0.68)
CELULAR = (0.16, 0.17, 0.21)
PANTALLA_CEL = (0.82, 0.92, 0.97)
OJO = (0.10, 0.10, 0.14)
BOCA = (0.30, 0.24, 0.24)

CUERPOS = {
    # hombros, cintura, cadera (anchos)
    "a": dict(hombros=0.60, cintura=0.52, cadera=0.46, brazo=0.15),
    "b": dict(hombros=0.50, cintura=0.40, cadera=0.50, brazo=0.13),
}
ARRIBAS = ("remera", "camisa", "saco", "buzo")
ABAJOS = ("pantalon", "short", "pollera")
PELOS = ("corto", "rapado", "largo", "colita", "rodete", "rulos", "melena")

g = math.radians


class Miembro:
    """Un brazo o una pierna: dos tramos con su articulación, cada uno de su color (manga corta, short)."""

    def __init__(self, nombre, pos, largos, grosor, colores, padre):
        l1, l2 = largos
        c1, c2 = colores
        self.arriba = R.vacio(nombre, pos, padre)
        R.caja(nombre + "_1", (grosor, grosor, l1 + 0.05), (0, 0, -l1 / 2), c1, self.arriba, bisel=grosor * 0.45, contorno=0)
        self.medio = R.vacio(nombre + "_medio", (0, 0, -l1), self.arriba)
        R.caja(nombre + "_2", (grosor * 0.9, grosor * 0.9, l2 + 0.05), (0, 0, -l2 / 2), c2, self.medio, bisel=grosor * 0.42, contorno=0)
        self.punta = R.vacio(nombre + "_punta", (0, 0, -l2), self.medio)

    def pose(self, adelante=0, abrir=0, doblar=0, lado=1, atras=False):
        self.arriba.rotation_euler = (-g(adelante), -lado * g(abrir), 0)
        self.medio.rotation_euler = (g(doblar) if atras else -g(doblar), 0, 0)


class Persona:
    CADERA_Z = 1.02

    def __init__(self, cuerpo="a", arriba="camisa", abajo="pantalon", pelo=None):
        m = CUERPOS[cuerpo]
        self.raiz = R.vacio("persona")
        self.cuerpo = R.vacio("cuerpo", (0, 0, self.CADERA_Z), self.raiz)
        c = self.cuerpo
        ancho = m["hombros"] + (0.05 if arriba in ("saco", "buzo") else 0)
        fondo = 0.30 + (0.04 if arriba == "buzo" else 0)
        # El torso: el pecho y la cintura (más angosta en la silueta «b»)
        R.caja("pecho", (ancho, fondo, 0.38), (0, 0, 0.56), ARRIBA, c, bisel=0.12, contorno=0)
        R.caja("cintura", (m["cintura"] + (0.06 if arriba == "buzo" else 0), fondo - 0.03, 0.36), (0, 0, 0.26), ARRIBA, c, bisel=0.10, contorno=0)
        R.caja("cadera", (m["cadera"], 0.29, 0.22), (0, 0, 0.03), ABAJO, c, bisel=0.09, contorno=0)
        if arriba == "saco":
            R.caja("camisa", (0.13, 0.03, 0.38), (0, -fondo / 2 - 0.002, 0.52), BLANCO, c, bisel=0.01, contorno=0)
        if arriba == "camisa":
            R.caja("cuello_camisa", (0.24, 0.20, 0.07), (0, -0.02, 0.755), BLANCO, c, bisel=0.02, contorno=0)
        if arriba == "buzo":
            R.esfera("capucha", (0.38, 0.26, 0.30), (0, 0.17, 0.70), ARRIBA, c, contorno=0)
            R.caja("bolsillo", (0.30, 0.03, 0.12), (0, -fondo / 2 - 0.002, 0.20), ARRIBA, c, bisel=0.02, contorno=0)
        self.pollera = None
        if abajo == "pollera":
            self.pollera = R.cono("pollera", 0.36, 0.23, 0.46, (0, 0, -0.14), ABAJO, c)
        # Cuello y cabeza
        R.cono("cuello", 0.07, 0.07, 0.14, (0, 0, 0.79), PIEL, c)
        self.cabeza = R.vacio("cabeza", (0, 0, 1.02), c)
        h = self.cabeza
        # (un poco más grande que al natural: en chico, la cabeza es lo que se reconoce)
        h.scale = (1.12, 1.12, 1.12)
        R.esfera("cara", (0.46, 0.46, 0.50), (0, 0, 0), PIEL, h, contorno=0)
        for x in (-0.23, 0.23):
            R.esfera("oreja", (0.07, 0.10, 0.12), (x, 0.01, -0.03), PIEL, h, contorno=0)
        self.caras = {}
        normal = R.vacio("normal", padre=h)
        for x in (-0.09, 0.09):
            R.esfera("ojo", (0.07, 0.04, 0.10 if cuerpo == "a" else 0.12), (x, -0.215, 0.0), OJO, normal, luz=1.0)
        R.caja("boca", (0.07, 0.02, 0.02), (0, -0.215, -0.11), BOCA, normal, luz=1.0)
        self.caras["normal"] = normal
        feliz = R.vacio("feliz", padre=h)
        for x in (-0.09, 0.09):
            R.caja("ojo_feliz", (0.08, 0.02, 0.035), (x, -0.22, 0.01), OJO, feliz, luz=1.0)
        R.esfera("sonrisa", (0.11, 0.03, 0.07), (0, -0.21, -0.11), BOCA, feliz, luz=1.0)
        self.caras["feliz"] = feliz
        dormida = R.vacio("dormida", padre=h)
        for x in (-0.09, 0.09):
            R.caja("ojo_cerrado", (0.08, 0.02, 0.02), (x, -0.22, -0.01), OJO, dormida, luz=1.0)
        self.caras["dormida"] = dormida
        # El pelo: cuelga de la cabeza. Sus piezas se anotan aparte (salen en su propia tira)
        self.pelo = []
        if pelo:
            self.peinar(pelo)
        # Brazos (del cuerpo) y piernas (de la raíz). «Izq» es el del lado de la cámara (+X)
        manga = (ARRIBA, PIEL if arriba == "remera" else ARRIBA)
        self.brazos = {}
        for nombre, lado in (("izq", 1), ("der", -1)):
            b = Miembro("brazo_" + nombre, (lado * (ancho / 2 + 0.05), 0, 0.66), (0.34, 0.32), m["brazo"] + (0.02 if arriba in ("saco", "buzo") else 0), manga, c)
            R.esfera("mano_" + nombre, (0.14, 0.14, 0.16), (0, 0, -0.03), PIEL, b.punta, contorno=0)
            self.brazos[nombre] = (b, lado)
        # Lo que tiene en la mano derecha en la cocina: la taza o algo para comer (se muestra uno por vez)
        punta = self.brazos["der"][0].punta
        self.taza = [R.cono("taza", 0.055, 0.065, 0.12, (0, -0.06, -0.04), BLANCO, punta), R.cono("cafe", 0.05, 0.05, 0.01, (0, -0.06, 0.022), RELLENO, punta)]
        self.comida = [
            R.caja("pan", (0.17, 0.07, 0.13), (0, -0.07, -0.03), PAN, punta, bisel=0.02, contorno=0),
            R.caja("relleno", (0.175, 0.02, 0.135), (0, -0.07, -0.03), RELLENO, punta, contorno=0),
        ]
        # El joystick (en la mano derecha, con las dos manos juntas adelante): oscuro, con sus palancas y sus botones
        self.joystick = [
            R.caja("joystick", (0.30, 0.13, 0.07), (0.07, -0.03, -0.07), (0.18, 0.20, 0.26), punta, bisel=0.03, contorno=0),
            R.esfera("palanca", (0.05, 0.05, 0.05), (-0.02, -0.03, -0.02), (0.55, 0.58, 0.64), punta, contorno=0),
            R.esfera("palanca_2", (0.05, 0.05, 0.05), (0.15, -0.03, -0.02), (0.55, 0.58, 0.64), punta, contorno=0),
            R.caja("botones", (0.06, 0.04, 0.02), (0.07, -0.09, -0.03), BLANCO, punta, contorno=0, luz=1.0),
        ]
        # El libro abierto (fila 17): va delante del pecho, sostenido con las dos manos, con la tapa hacia la cámara y
        # las hojas hacia la cara. Cuelga del cuerpo (no de una mano) para que quede derecho en cualquier cuadro. Una
        # hoja suelta da vuelta de un lado al otro (`hoja`: su ángulo)
        self.libro_raiz = R.vacio("libro", (0, -0.50, 0.50), c)
        self.libro_raiz.rotation_euler = (g(-42), 0, 0)
        self.libro = []
        self.hojas = {}
        for nombre, lado in (("izq", 1), ("der", -1)):
            mitad = R.vacio("libro_" + nombre, (0, 0, 0), self.libro_raiz)
            mitad.rotation_euler = (0, lado * g(-14), 0)
            self.libro += [
                R.caja("tapa_" + nombre, (0.29, 0.40, 0.025), (lado * 0.145, 0, -0.012), TAPA, mitad, bisel=0.008, contorno=0),
                R.caja("paginas_" + nombre, (0.27, 0.37, 0.035), (lado * 0.140, 0, 0.018), BLANCO, mitad, bisel=0.006, contorno=0),
            ]
            for i in range(3):
                self.libro.append(R.caja("renglon", (0.18, 0.012, 0.004), (lado * 0.14, 0.12 - i * 0.06, 0.037), RENGLON, mitad, contorno=0, luz=1.0))
        self.hoja = R.vacio("hoja", (0, 0, 0.03), self.libro_raiz)
        self.libro.append(R.caja("hoja_suelta", (0.26, 0.36, 0.006), (0.13, 0, 0), BLANCO, self.hoja, contorno=0))
        # El celular: en la mano, delante del pecho, mirando la pantalla (filas 19 y 20); o en la oreja (fila 18).
        # Oscuro, con la pantalla encendida (los dos sin color: el juego no los toma por un marcador)
        self.cel_frente_raiz = R.vacio("cel_frente", (0.0, -0.44, 0.56), c)
        self.cel_frente_raiz.rotation_euler = (g(-55), 0, g(8))
        self.cel_frente = [
            R.caja("celular", (0.13, 0.24, 0.022), (0, 0, 0), CELULAR, self.cel_frente_raiz, bisel=0.012, contorno=0),
            R.caja("pantalla", (0.11, 0.20, 0.004), (0, 0.004, 0.012), PANTALLA_CEL, self.cel_frente_raiz, contorno=0, luz=1.0),
        ]
        self.cel_oreja_raiz = R.vacio("cel_oreja", (-0.25, -0.07, -0.04), h)
        self.cel_oreja_raiz.rotation_euler = (g(-12), 0, g(-8))
        self.cel_oreja = [R.caja("celular_oreja", (0.03, 0.12, 0.24), (0, 0, 0), CELULAR, self.cel_oreja_raiz, bisel=0.012, contorno=0)]
        pierna = (ABAJO if abajo != "pollera" else PIEL, ABAJO if abajo == "pantalon" else PIEL)
        self.piernas = {}
        for nombre, lado in (("izq", 1), ("der", -1)):
            p = Miembro("pierna_" + nombre, (lado * 0.125, 0, self.CADERA_Z), (0.50, 0.46), 0.20 if abajo != "pollera" else 0.17, pierna, self.raiz)
            R.caja("zapato_" + nombre, (0.17, 0.30, 0.11), (0, -0.05, -0.005), CALZADO, p.punta, bisel=0.045, contorno=0)
            self.piernas[nombre] = (p, lado)

    def peinar(self, pelo):
        h = self.cabeza
        mas = lambda *a, **k: self.pelo.append(R.esfera(*a, **k, contorno=0))
        if pelo == "rapado":
            mas("pelo", (0.49, 0.49, 0.36), (0, 0.035, 0.10), PELO, h)
            return
        if pelo == "rulos":
            mas("pelo", (0.70, 0.66, 0.58), (0, 0.07, 0.13), PELO, h)
            for x, y, z in ((-0.26, 0.0, 0.26), (0.26, 0.0, 0.26), (0.0, -0.10, 0.36), (0.0, 0.26, 0.30)):
                mas("rulo", (0.26, 0.26, 0.24), (x, y, z), PELO, h)
            return
        # El casco de todos los demás: cubre arriba y atrás, con el flequillo al costado
        mas("pelo", (0.52, 0.52, 0.40), (0, 0.04, 0.11), PELO, h)
        mas("pelo_atras", (0.50, 0.36, 0.44), (0, 0.09, 0.0), PELO, h)
        f = R.esfera("flequillo", (0.34, 0.16, 0.14), (0.07, -0.17, 0.17), PELO, h, contorno=0)
        f.rotation_euler = (0, g(-16), 0)
        self.pelo.append(f)
        if pelo == "largo":
            self.pelo.append(R.caja("pelo_largo", (0.50, 0.20, 0.62), (0, 0.17, -0.22), PELO, h, bisel=0.09, contorno=0))
            for x in (-0.22, 0.22):
                self.pelo.append(R.caja("mechon", (0.10, 0.22, 0.48), (x, 0.06, -0.16), PELO, h, bisel=0.045, contorno=0))
        elif pelo == "colita":
            mas("nudo", (0.14, 0.14, 0.14), (0, 0.27, 0.10), PELO, h)
            cola = R.esfera("cola", (0.16, 0.18, 0.46), (0, 0.34, -0.10), PELO, h, contorno=0)
            cola.rotation_euler = (g(-18), 0, 0)
            self.pelo.append(cola)
        elif pelo == "rodete":
            mas("rodete", (0.24, 0.24, 0.22), (0, 0.10, 0.36), PELO, h)
        elif pelo == "melena":
            mas("melena", (0.60, 0.50, 0.46), (0, 0.10, -0.06), PELO, h)

    def pose(self, **p):
        self.raiz.rotation_euler = (0, 0, g(p.get("giro", 0)))
        self.raiz.location = (0, 0, p.get("sube", 0))
        agacha = p.get("agacha", 0)
        self.cuerpo.rotation_euler = (-g(p.get("inclina", 0)), g(p.get("ladea", 0)), 0)
        self.cuerpo.location = (0, 0, self.CADERA_Z + agacha)
        self.cabeza.rotation_euler = (g(p.get("cabeza_baja", 0)), g(p.get("cabeza_ladea", 0)), g(p.get("cabeza_gira", 0)))
        cara = p.get("cara", "normal")
        for nombre, ob in self.caras.items():
            for o in [ob, *ob.children_recursive]:
                o.hide_render = nombre != cara
        for nombre, (b, lado) in self.brazos.items():
            adelante, abrir, doblar = p.get("brazo_" + nombre, (0, 5, 8))
            b.pose(adelante, abrir, doblar, lado)
        for nombre, (pi, lado) in self.piernas.items():
            adelante, doblar = p.get("pierna_" + nombre, (0, 0))
            pi.pose(adelante, 0, doblar, lado, atras=True)
            pi.arriba.location = (lado * 0.125, 0, self.CADERA_Z + agacha)
        for o in self.taza:
            o.hide_render = p.get("mano") != "taza"
        for o in self.comida:
            o.hide_render = p.get("mano") != "comida"
        for o in self.joystick:
            o.hide_render = p.get("mano") != "joystick"
        for o in self.libro:
            o.hide_render = p.get("mano") != "libro"
        self.hoja.rotation_euler = (0, g(p.get("hoja", 0)), 0)
        # (la hoja suelta solo se ve mientras da vuelta: quieta, queda pegada a las páginas de la derecha)
        self.libro[-1].hide_render = p.get("mano") != "libro" or not p.get("hoja")
        for o in self.cel_frente:
            o.hide_render = p.get("mano") != "celular"
        for o in self.cel_oreja:
            o.hide_render = p.get("mano") != "llamada"
        if self.pollera:
            # Sentada, la pollera acompaña a las piernas
            self.pollera.rotation_euler = (g(70) if p.get("sentada") else 0, 0, 0)
            self.pollera.location = (0, -0.16, -0.02) if p.get("sentada") else (0, 0, -0.14)

    def partes(self):
        return [o for o in self.raiz.children_recursive if o.type == "MESH" or o.type == "FONT"]


COLGANDO = (0, 5, 8)
LLEVA = (40, 2, 70)  # los dos brazos adelante, con las manos juntas: ahí va lo que lleva


def paso(i):
    """El paso `i` (0 a 3) de la caminata: piernas, cuánto sube el cuerpo y el vaivén de los brazos."""
    a = [26, 0, -26, 0][i]
    izq = (a, 22 if a < 0 else 4)
    der = (-a, 22 if -a < 0 else 4)
    if a == 0:
        izq, der = ((10, 40), (0, 0)) if i == 1 else ((0, 0), (10, 40))
    return dict(pierna_izq=izq, pierna_der=der, sube=0.03 if a == 0 else 0.0), a * 0.9


def filas():
    f = {}
    # 1 · Parada: respira apenas
    f[1] = [dict(sube=s, cabeza_baja=b) for s, b in [(0, 0), (0.008, 0), (0.014, 2), (0.006, 0)]]
    # 2 · Trabajando: sentada frente a su escritorio, casi de espaldas (`giro=160`: la silla de `oficina_clara.py` va girada igual), tecleando
    sentada = dict(giro=160, agacha=-0.42, sentada=True, pierna_izq=(84, 86), pierna_der=(84, 86), inclina=6, cabeza_baja=6)
    f[2] = [dict(brazo_izq=(34 + a, 2, 62), brazo_der=(34 + b, 2, 62), **sentada) for a, b in [(6, 0), (0, 6), (6, 3), (2, 6)]]
    # 3 y 4 · Caminando, de frente y de espaldas
    f[3] = []
    for i in range(4):
        piernas, vaiven = paso(i)
        f[3].append(dict(brazo_izq=(vaiven, 5, 16), brazo_der=(-vaiven, 5, 16), inclina=3, **piernas))
    f[4] = [dict(giro=180, **p) for p in f[3]]
    # 5 · Llevando algo con las dos manos adelante (lo que lleva lo pone el juego: ver «AGARRE»)
    f[5] = []
    for i in range(4):
        piernas, _ = paso(i)
        f[5].append(dict(brazo_izq=LLEVA, brazo_der=LLEVA, inclina=2, **piernas))
    # 6 · Consulta: levanta la mano
    f[6] = [dict(brazo_der=(0, a, d), cabeza_ladea=l, sube=0.01 * (i % 2)) for i, (a, d, l) in enumerate([(120, 40, 0), (150, 14, 4), (158, 6, 6), (150, 14, 4)])]
    # 7 · Festeja: se agacha, salta con los brazos arriba y cae
    f[7] = [
        dict(cara="feliz", agacha=-0.10, pierna_izq=(30, 56), pierna_der=(30, 56), brazo_izq=(40, 30, 60), brazo_der=(40, 30, 60)),
        dict(cara="feliz", sube=0.16, brazo_izq=(10, 130, 14), brazo_der=(10, 130, 14), pierna_izq=(8, 26), pierna_der=(-6, 18)),
        dict(cara="feliz", sube=0.30, brazo_izq=(10, 154, 8), brazo_der=(10, 154, 8), pierna_izq=(14, 40), pierna_der=(-10, 28)),
        dict(cara="feliz", sube=0.12, brazo_izq=(10, 120, 24), brazo_der=(10, 120, 24), pierna_izq=(6, 14), pierna_der=(0, 8)),
    ]
    # 8 · Descansa: cabecea (cuadros 1 y 2) y se estira (3 y 4)
    f[8] = [
        dict(cara="dormida", cabeza_baja=16, inclina=4),
        dict(cara="dormida", cabeza_baja=22, inclina=6),
        dict(cara="dormida", cabeza_baja=-8, brazo_izq=(6, 140, 30), brazo_der=(6, 140, 30), sube=0.02),
        dict(cara="feliz", cabeza_baja=-4, brazo_izq=(6, 120, 50), brazo_der=(6, 120, 50)),
    ]
    # 9 · Error: las manos en la cabeza y niega
    f[9] = [dict(brazo_izq=(20, 112, 138), brazo_der=(20, 112, 138), ladea=l, cabeza_ladea=-l, cabeza_baja=6) for l in [-4, 4, -3, 3]]
    # ── La cocina ──
    EN_LA_BOCA = (64, 8, 124)
    A_MEDIA = (34, 4, 92)
    # 10 · Toma café parada: la taza delante, la sube, toma un sorbo y la baja
    f[10] = [
        dict(mano="taza", brazo_der=A_MEDIA),
        dict(mano="taza", brazo_der=(50, 6, 110), sube=0.006),
        dict(mano="taza", brazo_der=EN_LA_BOCA, cara="dormida", cabeza_baja=-6),
        dict(mano="taza", brazo_der=(46, 5, 104), cara="feliz"),
    ]
    # 11 · Come algo parada: lo mira, muerde, mastica
    f[11] = [
        dict(mano="comida", brazo_der=A_MEDIA, cabeza_baja=6),
        dict(mano="comida", brazo_der=EN_LA_BOCA),
        dict(mano="comida", brazo_der=(52, 6, 112), cara="feliz", cabeza_ladea=4),
        dict(mano="comida", brazo_der=(44, 5, 100), cara="feliz", cabeza_ladea=-4),
    ]
    # 12 · Sentada de frente (banqueta, silla o sillón): con la taza, toma un sorbo y charla moviendo la otra mano
    sentada_frente = dict(agacha=-0.42, sentada=True, pierna_izq=(84, 86), pierna_der=(84, 86), inclina=-4)
    f[12] = [
        dict(mano="taza", brazo_der=A_MEDIA, brazo_izq=(24, 4, 50), **sentada_frente),
        dict(mano="taza", brazo_der=EN_LA_BOCA, brazo_izq=(24, 4, 50), cara="dormida", **sentada_frente),
        dict(mano="taza", brazo_der=A_MEDIA, brazo_izq=(40, 30, 80), cara="feliz", cabeza_ladea=5, **sentada_frente),
        dict(mano="taza", brazo_der=A_MEDIA, brazo_izq=(46, 14, 96), cara="feliz", cabeza_ladea=-4, **sentada_frente),
    ]
    # 13 · Charla parada: mueve las manos mientras habla
    f[13] = [
        dict(brazo_der=(40, 20, 84), cara="feliz"),
        dict(brazo_der=(52, 30, 70), brazo_izq=(30, 16, 70), cara="feliz", cabeza_ladea=5),
        dict(brazo_izq=(44, 24, 84), cabeza_ladea=-4),
        dict(brazo_der=(34, 10, 96), brazo_izq=(34, 10, 96), cara="feliz", sube=0.008),
    ]
    # 14 · Usa algo de espaldas (la cafetera, la heladera, el microondas): estira una mano, la otra, espera
    f[14] = [
        dict(giro=180, brazo_der=(62, 4, 40), cabeza_baja=6),
        dict(giro=180, brazo_der=(70, 4, 26), cabeza_baja=6),
        dict(giro=180, brazo_izq=(56, 4, 50), brazo_der=(40, 4, 70), cabeza_baja=8),
        dict(giro=180, brazo_izq=(30, 4, 60), cabeza_baja=2, cabeza_ladea=5),
    ]
    # 15 · Juega a la consola: sentada mirando la tele, casi de espaldas (las piernas van hacia la tele, no hacia el
    # apoyabrazos), con el joystick en las dos manos, corrido a su derecha para que asome; se inclina a un lado y al otro
    jugando = dict(giro=166, agacha=-0.42, sentada=True, pierna_izq=(84, 86), pierna_der=(84, 86), mano="joystick")
    f[15] = [
        dict(brazo_der=(44, 26, 86), brazo_izq=(40, -8, 72), inclina=6, **jugando),
        dict(brazo_der=(50, 28, 92), brazo_izq=(44, -8, 78), inclina=10, ladea=5, cabeza_ladea=4, **jugando),
        dict(brazo_der=(44, 26, 86), brazo_izq=(40, -8, 72), inclina=6, cabeza_baja=-4, **jugando),
        dict(brazo_der=(52, 30, 94), brazo_izq=(46, -8, 80), inclina=10, ladea=-5, cabeza_ladea=-4, cara="feliz", **jugando),
    ]
    # 16 · En el rack (verificando o integrando): de espaldas, con los pies quietos, tocando los equipos. Aprieta algo
    # arriba, lo suelta, revisa con la otra mano a media altura y se inclina a mirar un equipo de más abajo
    f[16] = [
        dict(giro=180, brazo_der=(92, 6, 14), brazo_izq=(38, 4, 72), cabeza_baja=-10),
        dict(giro=180, brazo_der=(80, 6, 34), brazo_izq=(38, 4, 72), cabeza_baja=-6, cabeza_ladea=4),
        dict(giro=180, brazo_der=(46, 4, 66), brazo_izq=(70, 4, 24), cabeza_baja=4, cabeza_ladea=-4),
        dict(giro=180, agacha=-0.07, pierna_izq=(12, 24), pierna_der=(12, 24), inclina=10, brazo_izq=(52, 4, 34), brazo_der=(48, 6, 44), cabeza_baja=12),
    ]
    # ── Sin trabajo: leer y el celular ──
    # 17 · Lee sentada de frente (en el sillón del rincón de lectura): el libro abierto con las dos manos, mira las
    # hojas; da vuelta una hoja con la mano izquierda y sigue leyendo
    leyendo = dict(mano="libro", cabeza_baja=16, **sentada_frente)
    SOSTIENE_IZQ = (42, -6, 74)
    SOSTIENE_DER = (42, -6, 74)
    f[17] = [
        dict(brazo_izq=SOSTIENE_IZQ, brazo_der=SOSTIENE_DER, **leyendo),
        dict(brazo_izq=(48, -14, 84), brazo_der=SOSTIENE_DER, hoja=-60, **leyendo),
        dict(brazo_izq=(44, -20, 80), brazo_der=SOSTIENE_DER, hoja=-140, cabeza_ladea=3, **leyendo),
        dict(brazo_izq=SOSTIENE_IZQ, brazo_der=SOSTIENE_DER, cabeza_ladea=-3, cara="feliz", **leyendo),
    ]
    # 18 · Habla por celular parada: el celular en la oreja (mano derecha) y gesticula con la otra mano
    OREJA = (112, -6, 121)
    f[18] = [
        dict(mano="llamada", brazo_der=OREJA, cabeza_ladea=-6),
        dict(mano="llamada", brazo_der=OREJA, brazo_izq=(40, 18, 80), cara="feliz", cabeza_ladea=-6),
        dict(mano="llamada", brazo_der=OREJA, brazo_izq=(50, 26, 66), cabeza_ladea=-4, sube=0.006),
        dict(mano="llamada", brazo_der=OREJA, cabeza_ladea=-7, cabeza_baja=4),
    ]
    # 19 · Escribe en el celular parada: lo sostiene con las dos manos delante del pecho, la cabeza baja; los pulgares
    # van y vienen
    CEL_IZQ = (34, -28, 96)
    CEL_DER = (28, -26, 110)
    f[19] = [
        dict(mano="celular", brazo_izq=CEL_IZQ, brazo_der=CEL_DER, cabeza_baja=20),
        dict(mano="celular", brazo_izq=(36, -28, 100), brazo_der=CEL_DER, cabeza_baja=20),
        dict(mano="celular", brazo_izq=CEL_IZQ, brazo_der=(30, -26, 114), cabeza_baja=20),
        dict(mano="celular", brazo_izq=CEL_IZQ, brazo_der=CEL_DER, cabeza_baja=16, cara="feliz"),
    ]
    # 20 · Escribe en el celular sentada de frente (sola en un sillón, una silla o una banqueta)
    f[20] = [dict(p, **sentada_frente) for p in f[19]]
    return f


def escena():
    s = R.escena()
    s.render.resolution_x = ANCHO
    s.render.resolution_y = ALTO
    cam = s.camera
    cam.data.ortho_scale = ALTO_VISTA
    # Que el piso (z = 0) caiga a `PISO_ABAJO` píxeles del borde de abajo
    px = ALTO / ALTO_VISTA
    mira_z = (ALTO / 2 - PISO_ABAJO) / px / math.cos(g(30))
    mira = Vector((0, 0, mira_z))
    d = 12
    cam.location = mira + Vector((d * math.cos(g(30)) / math.sqrt(2), -d * math.cos(g(30)) / math.sqrt(2), d * math.sin(g(30))))
    cam.rotation_euler = (mira - cam.location).to_track_quat("-Z", "Y").to_euler()
    try:
        s.eevee.taa_render_samples = 16
    except Exception:
        pass
    return s, mira_z


def en_cuadro(s, ob, mira_z):
    """Dónde cae un objeto en el cuadro, en píxeles del atlas: (a la derecha del centro, arriba del piso)."""
    from bpy_extras.object_utils import world_to_camera_view

    bpy.context.view_layer.update()
    u, v, _ = world_to_camera_view(s, s.camera, ob.matrix_world.translation)
    return (round((u - 0.5) * ANCHO / 4, 1), round(v * ALTO / 4 - PISO_ABAJO / 4, 1))


def tira(archivos, destino):
    cuadros = []
    for a in archivos:
        im = bpy.data.images.load(a)
        cuadros.append(np.array(im.pixels[:], dtype=np.float32).reshape(ALTO, ANCHO, 4))
        bpy.data.images.remove(im)
    junto = np.concatenate(cuadros, axis=1)
    out = bpy.data.images.new("tira", ANCHO * len(cuadros), ALTO, alpha=True)
    out.pixels.foreach_set(junto.ravel())
    out.filepath_raw = destino
    out.file_format = "PNG"
    out.save()
    bpy.data.images.remove(out)


def sacar(nombre, persona, s, mira_z, pedidas, solo_pelo=False):
    if solo_pelo:
        # Solo el pelo: lo demás no se ve, pero lo tapa (así el juego lo puede poner encima de cualquier cuerpo)
        for o in persona.partes():
            o.is_holdout = o not in persona.pelo
    for fila, cuadros in sorted(filas().items()):
        if pedidas and fila not in pedidas:
            continue
        archivos = []
        for i, p in enumerate(cuadros):
            persona.pose(**p)
            if solo_pelo:
                for ob in persona.caras.values():
                    for o in [ob, *ob.children_recursive]:
                        o.hide_render = True
            elif fila == 5 and nombre.startswith("persona-a-camisa-pantalon"):
                print(f"AGARRE persona cuadro {i}: {en_cuadro(s, persona.brazos['izq'][0].punta, mira_z)} {en_cuadro(s, persona.brazos['der'][0].punta, mira_z)}", flush=True)
            s.render.filepath = os.path.join(TMP, f"{nombre}-f{fila}-{i}.png")
            bpy.ops.render.render(write_still=True)
            archivos.append(s.render.filepath)
        tira(archivos, os.path.join(SALIDA, f"{nombre}-fila-{fila}.png"))
    print(f"· {nombre}", flush=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    pedidas = R.lista(args, "--filas")
    solo = set(args[args.index("--solo") + 1].split(",")) if "--solo" in args else None
    os.makedirs(SALIDA, exist_ok=True)
    os.makedirs(TMP, exist_ok=True)
    for cuerpo in CUERPOS:
        for arriba in ARRIBAS:
            for abajo in ABAJOS:
                clave = f"{cuerpo}-{arriba}-{abajo}"
                if solo and clave not in solo:
                    continue
                s, mira_z = escena()
                sacar(f"persona-{clave}", Persona(cuerpo, arriba, abajo), s, mira_z, pedidas)
    for pelo in PELOS:
        if solo and f"pelo-{pelo}" not in solo:
            continue
        s, mira_z = escena()
        sacar(f"pelo-{pelo}", Persona("a", "camisa", "pantalon", pelo), s, mira_z, pedidas, solo_pelo=True)
    with open(os.path.join(SALIDA, "personas.json"), "w", encoding="utf-8") as f:
        json.dump(
            {
                "celda": [ANCHO // 4, ALTO // 4],
                "filas": sorted(filas()),
                "cuerpos": list(CUERPOS),
                "arribas": list(ARRIBAS),
                "abajos": list(ABAJOS),
                "pelos": list(PELOS),
                "marcadores": {"piel": PIEL, "pelo": PELO, "arriba": ARRIBA, "abajo": ABAJO, "calzado": CALZADO},
                "hecho_con": "art/blender/persona.py",
            },
            f,
        )
    for a in os.listdir(TMP):
        os.remove(os.path.join(TMP, a))
    os.rmdir(TMP)


if __name__ == "__main__":
    main()
