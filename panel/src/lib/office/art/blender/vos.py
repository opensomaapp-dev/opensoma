"""
«Vos» (la persona) hecho en Blender: un muñeco de cabeza grande, con saco azul, la tablet y, cuando toma café, su taza.
Saca sus 13 animaciones como tiras de 4 cuadros con el mismo nombre que las de Qwen (`vos-fila-N.png`), para que las
tome `art/clean.mjs`. Usa las piezas, los materiales y la cámara de `robot.py` (la misma vista y la misma luz que los
robots).

Brazos y piernas están articulados (hombro y codo, cadera y rodilla): cada animación es una lista de 4 poses. Como es
siempre el mismo modelo, mide lo mismo parado, caminando o festejando (con imágenes generadas, caminando salía con el
cuerpo más largo que parado).

No borra nada: escribe en `art/blender/raw/`, y el limpiador pone esas imágenes por encima de las de `art/raw/`.

Uso (desde `panel/`):  blender --background --python src/lib/office/art/blender/vos.py   (`-- --filas 1,2` para algunas)

Filas (ver `drawBoss` en `draw.ts`): 1 quieto con la tablet · 2 y 3 caminando de frente y de espaldas · 4 escribiendo
en la tablet · 5 aprueba (pulgar arriba) · 6 anota (devuelve) · 7 festeja · 8 saluda · 9 piensa · 10 sentado con su
café · 11 y 12 caminando con la taza · 13 parado con la taza.
"""
import json
import math
import os
import sys

import bpy

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import robot as R  # noqa: E402  (las piezas y la escena de los robots)

PIEL = (0.99, 0.80, 0.66)
PELO = (0.11, 0.11, 0.18)
SACO = (0.14, 0.24, 0.56)
CAMISA = (0.94, 0.96, 1.0)
PANTALON = (0.20, 0.21, 0.28)
ZAPATO = (0.09, 0.09, 0.12)
OJO = (0.05, 0.05, 0.09)
TABLET = (0.15, 0.85, 1.0)
TAZA = (0.96, 0.96, 0.98)
CAFE = (0.36, 0.20, 0.10)
VERDE = (0.30, 0.95, 0.40)
NARANJA = (1.0, 0.60, 0.15)

g = math.radians


def piel(ob):
    """La piel con su sombra cálida (la sombra azulada de los robots la dejaría gris)."""
    m = R.mat(PIEL).copy()
    for n in m.node_tree.nodes:
        if n.type == "VALTORGB":
            n.color_ramp.elements[0].color = (0.80**2.2, 0.52**2.2, 0.42**2.2, 1)
    ob.data.materials[0] = m
    return ob


class Miembro:
    """Un brazo o una pierna: dos tramos con su articulación (hombro y codo, o cadera y rodilla)."""

    def __init__(self, nombre, pos, largos, grosor, color, padre):
        l1, l2 = largos
        self.arriba = R.vacio(nombre, pos, padre)
        R.caja(nombre + "_1", (grosor, grosor, l1 + 0.06), (0, 0, -l1 / 2), color, self.arriba, bisel=grosor * 0.45)
        self.medio = R.vacio(nombre + "_medio", (0, 0, -l1), self.arriba)
        R.caja(nombre + "_2", (grosor * 0.92, grosor * 0.92, l2 + 0.06), (0, 0, -l2 / 2), color, self.medio, bisel=grosor * 0.42)
        self.punta = R.vacio(nombre + "_punta", (0, 0, -l2), self.medio)

    def pose(self, adelante=0, abrir=0, doblar=0, lado=1, atras=False):
        # `adelante`: hacia donde mira (-Y) · `abrir`: hacia afuera del cuerpo · `doblar`: el codo hacia adelante o,
        # con `atras`, la rodilla hacia atrás
        self.arriba.rotation_euler = (-g(adelante), -lado * g(abrir), 0)
        self.medio.rotation_euler = (g(doblar) if atras else -g(doblar), 0, 0)


class Vos:
    def __init__(self):
        self.raiz = R.vacio("vos")
        # Todo lo de arriba de la cadera cuelga de `cuerpo`
        self.cuerpo = R.vacio("cuerpo", (0, 0, 0.62), self.raiz)
        c = self.cuerpo
        # Torso: el saco, con la camisa asomando adelante
        R.caja("saco", (0.62, 0.42, 0.60), (0, 0, 0.27), SACO, c, bisel=0.14)
        R.caja("camisa", (0.17, 0.04, 0.34), (0, -0.20, 0.36), CAMISA, c, bisel=0.02, contorno=0)
        R.caja("cadera", (0.52, 0.36, 0.20), (0, 0, 0.02), PANTALON, c, bisel=0.08)
        # Cabeza
        self.cabeza = R.vacio("cabeza", (0, 0, 1.02), c)
        h = self.cabeza
        piel(R.esfera("cara", (1.0, 0.98, 0.96), (0, 0, 0), PIEL, h))
        for x in (-0.50, 0.50):
            piel(R.esfera("oreja", (0.16, 0.20, 0.24), (x, 0.04, -0.06), PIEL, h, contorno=0.03))
        # El pelo: un casco que cubre arriba y atrás, y el flequillo peinado al costado
        R.esfera("pelo", (1.10, 1.06, 0.72), (0, 0.13, 0.26), PELO, h)
        R.esfera("pelo_atras", (1.06, 0.80, 0.92), (0, 0.22, 0.0), PELO, h)
        f1 = R.esfera("flequillo", (0.66, 0.30, 0.24), (0.14, -0.36, 0.37), PELO, h, contorno=0.03)
        f1.rotation_euler = (0, g(-14), 0)
        f2 = R.esfera("flequillo_2", (0.42, 0.28, 0.22), (-0.27, -0.33, 0.33), PELO, h, contorno=0.03)
        f2.rotation_euler = (0, g(22), 0)
        R.esfera("mechon", (0.36, 0.36, 0.20), (0.10, 0.0, 0.60), PELO, h, contorno=0.03)
        # Las caras: se muestra una por vez
        self.caras = {}
        normal = R.vacio("normal", padre=h)
        for x in (-0.18, 0.18):
            R.esfera("ojo", (0.13, 0.06, 0.20), (x, -0.455, -0.04), OJO, normal, luz=1.0)
            R.esfera("brillo", (0.05, 0.03, 0.06), (x + 0.025, -0.485, 0.01), (1, 1, 1), normal, luz=1.0)
        R.caja("boca", (0.11, 0.02, 0.03), (0, -0.475, -0.23), (0.62, 0.30, 0.26), normal, luz=1.0)
        self.caras["normal"] = normal
        feliz = R.vacio("feliz", padre=h)
        for x in (-0.18, 0.18):
            R.figura("arco", [[(-0.09, -0.05), (-0.055, -0.07), (0.0, 0.01), (0.0, 0.06)], [(0.09, -0.05), (0.0, 0.06), (0.0, 0.01), (0.055, -0.07)]], (x, -0.49, -0.04), OJO, feliz)
        R.esfera("sonrisa", (0.17, 0.04, 0.12), (0, -0.465, -0.23), (0.62, 0.22, 0.22), feliz, luz=1.0)
        self.caras["feliz"] = feliz
        sorbo = R.vacio("sorbo", padre=h)
        for x in (-0.18, 0.18):
            R.caja("ojo_cerrado", (0.13, 0.02, 0.03), (x, -0.47, -0.05), OJO, sorbo, luz=1.0)
        self.caras["sorbo"] = sorbo
        # Brazos (cuelgan del cuerpo) y piernas (de la raíz). «Izq» es el del lado de la cámara (+X).
        self.brazos = {}
        self.manos = {}
        for nombre, lado in (("izq", 1), ("der", -1)):
            b = Miembro("brazo_" + nombre, (lado * 0.37, 0, 0.50), (0.27, 0.23), 0.19, SACO, c)
            self.manos[nombre] = piel(R.esfera("mano_" + nombre, (0.20, 0.20, 0.22), (0, 0, -0.04), PIEL, b.punta, contorno=0.04))
            self.brazos[nombre] = (b, lado)
        self.piernas = {}
        for nombre, lado in (("izq", 1), ("der", -1)):
            p = Miembro("pierna_" + nombre, (lado * 0.15, 0, 0.60), (0.27, 0.25), 0.22, PANTALON, self.raiz)
            R.caja("zapato_" + nombre, (0.21, 0.32, 0.13), (0, -0.05, -0.04), ZAPATO, p.punta, bisel=0.05, contorno=0.04)
            self.piernas[nombre] = (p, lado)
        # La tablet (delante del pecho, o bajo el brazo cuando lleva la taza)
        self.tablet = R.vacio("tablet", (0.20, -0.36, 0.26), c)
        R.caja("tablet_marco", (0.40, 0.035, 0.30), (0, 0.012, 0), (0.10, 0.12, 0.20), self.tablet, bisel=0.02, contorno=0.03)
        R.caja("tablet_luz", (0.34, 0.02, 0.24), (0, -0.012, 0), TABLET, self.tablet, luz=1.0)
        self.lapiz = R.cono("lapiz", 0.022, 0.022, 0.24, (0.02, -0.46, 0.44), NARANJA, c, luz=1.0)
        # La taza, con su vapor
        self.taza = R.vacio("taza", (-0.30, -0.36, 0.30), c)
        R.cono("taza_cuerpo", 0.085, 0.10, 0.17, (0, 0, 0), TAZA, self.taza, contorno=0.03)
        R.cono("taza_cafe", 0.085, 0.085, 0.02, (0, 0, 0.085), CAFE, self.taza, luz=1.0)
        self.vapor = [R.esfera("vapor", (0.06, 0.06, 0.08), (0, 0, 0.2), (0.85, 0.90, 1.0), self.taza, luz=1.0) for _ in range(2)]
        # Los signos de arriba de la cabeza
        self.signos = {
            "check": R.figura("check", [[(-0.20, 0.02), (-0.13, 0.09), (-0.04, -0.01), (-0.04, -0.15)], [(-0.04, -0.15), (-0.04, -0.01), (0.20, 0.22), (0.26, 0.15)]], (0, -0.1, 2.75), VERDE, self.raiz),
            "pregunta": R.texto("pregunta", "?", 0.5, (0.05, -0.1, 2.72), (1, 1, 1), self.raiz),
        }

    def pose(self, **p):
        self.raiz.rotation_euler = (0, 0, g(p.get("giro", 0)))
        self.raiz.location = (0, 0, p.get("sube", 0))
        self.cuerpo.rotation_euler = (-g(p.get("inclina", 0)), g(p.get("ladea", 0)), 0)
        self.cuerpo.location = (0, 0, 0.62 + p.get("agacha", 0))
        self.cabeza.rotation_euler = (g(p.get("cabeza_baja", 0)), g(p.get("cabeza_ladea", 0)), g(p.get("cabeza_gira", 0)))
        cara = p.get("cara", "normal")
        for nombre, ob in self.caras.items():
            for o in [ob, *ob.children_recursive]:
                o.hide_render = nombre != cara
        for nombre, (b, lado) in self.brazos.items():
            adelante, abrir, doblar = p.get("brazo_" + nombre, (0, 6, 8))
            b.pose(adelante, abrir, doblar, lado)
        for nombre, (pi, lado) in self.piernas.items():
            adelante, doblar = p.get("pierna_" + nombre, (0, 0))
            pi.pose(adelante, 0, doblar, lado, atras=True)
            # Al agacharse o sentarse, las piernas bajan con la cadera
            pi.arriba.location = (lado * 0.15, 0, 0.60 + p.get("agacha", 0))
        # Tablet: "frente" (la sostiene delante), "costado" (bajo el brazo) o nada
        t = p.get("tablet", "frente")
        for o in [self.tablet, *self.tablet.children]:
            o.hide_render = not t
        if t == "costado":
            self.tablet.location = (0.36, 0.02, 0.20)
            self.tablet.rotation_euler = (0, 0, g(90))
        elif t == "falda":
            self.tablet.location = (0.05, -0.42, 0.10)
            self.tablet.rotation_euler = (g(70), 0, 0)
        else:
            self.tablet.location = (0.20, -0.36, 0.26)
            self.tablet.rotation_euler = (g(-22), 0, g(-12))
        self.lapiz.hide_render = not p.get("lapiz", False)
        self.lapiz.location = (0.02 + p.get("lapiz_x", 0), -0.46, 0.44)
        self.lapiz.rotation_euler = (g(-30), g(20), 0)
        # Taza: dónde la tiene (delante, o en la boca cuando toma)
        taza = p.get("taza")
        for o in [self.taza, *self.taza.children]:
            o.hide_render = not taza
        if taza == "boca":
            self.taza.location = (-0.12, -0.50, 0.78)
            self.taza.rotation_euler = (g(-28), 0, 0)
        else:
            self.taza.location = (-0.30, -0.40, 0.30)
            self.taza.rotation_euler = (0, 0, 0)
        v = p.get("vapor", 0)
        for i, o in enumerate(self.vapor):
            o.hide_render = not taza or taza == "boca"
            o.location = (0.03 * (1 if (i + v) % 2 else -1), 0, 0.20 + 0.10 * i + 0.03 * (v % 2))
        signo = p.get("signo")
        for nombre, ob in self.signos.items():
            ob.hide_render = nombre != signo
            # Los signos miran a la cámara aunque Vos esté de espaldas
            ob.rotation_euler = (g(90) if nombre == "pregunta" else 0, 0, -g(p.get("giro", 0)))


# ── Poses que se repiten ───────────────────────────────────────────────────────────────────────────────────────────
SOSTIENE = (38, 4, 88)  # el brazo izquierdo con la tablet delante del pecho
COLGANDO = (0, 6, 8)
CON_TAZA = (30, 6, 86)  # el brazo derecho con la taza delante
EN_LA_BOCA = (62, 10, 120)
LLEVA = (36, 26, 74)  # el brazo derecho adelante y un poco afuera, con la mano abierta: ahí va el cubo
LLEVA_ESPALDAS = (8, 62, 78)  # de espaldas, el brazo al costado: así el cubo no queda tapado por el cuerpo


def paso(i):
    """El paso `i` (0 a 3) de la caminata: piernas, cuánto sube el cuerpo y el vaivén del brazo libre."""
    a = [30, 0, -30, 0][i]
    izq = (a, 26 if a < 0 else 6)
    der = (-a, 26 if -a < 0 else 6)
    if a == 0:
        # El cruce: una pierna pasa doblada
        izq, der = ((8, 38), (0, 0)) if i == 1 else ((0, 0), (8, 38))
    return dict(pierna_izq=izq, pierna_der=der, sube=0.04 if a == 0 else 0.0), -a * 0.9


def filas():
    f = {}
    # 1 · Quieto, mirando la tablet (respira apenas)
    f[1] = [dict(brazo_izq=SOSTIENE, sube=s, cabeza_baja=b) for s, b in [(0, 4), (0.012, 4), (0.02, 6), (0.01, 4)]]
    # 2 y 3 · Caminando con la tablet, de frente y de espaldas
    f[2] = []
    for i in range(4):
        piernas, vaiven = paso(i)
        f[2].append(dict(brazo_izq=SOSTIENE, brazo_der=(vaiven, 8, 14), inclina=4, **piernas))
    f[3] = [dict(giro=180, **p) for p in f[2]]
    # 4 · Escribiendo en la tablet: la otra mano va y viene sobre la pantalla
    f[4] = [dict(brazo_izq=SOSTIENE, brazo_der=(34 + a, -14, 96), cabeza_baja=10, sube=0.01 * (i % 2)) for i, a in enumerate([0, 8, 2, 10])]
    # 5 · Aprueba: levanta el pulgar y aparece la tilde verde
    f[5] = [
        dict(tablet=None, brazo_der=(a, 14, d), cara=c, signo=s, sube=u)
        for a, d, c, s, u in [(30, 60, "normal", None, 0), (60, 80, "feliz", None, 0.02), (72, 86, "feliz", "check", 0.04), (70, 84, "feliz", "check", 0.02)]
    ]
    # 6 · Anota en la tablet (cuando devuelve algo): el lápiz naranja se mueve
    f[6] = [dict(brazo_izq=SOSTIENE, brazo_der=(36, -12, 94), cabeza_baja=12, lapiz=True, lapiz_x=x) for x in [0.0, 0.07, 0.02, 0.09]]
    # 7 · Festeja: se agacha, salta con los brazos arriba y cae
    f[7] = [
        dict(tablet=None, cara="feliz", agacha=-0.10, pierna_izq=(34, 62), pierna_der=(34, 62), brazo_izq=(40, 40, 60), brazo_der=(40, 40, 60)),
        dict(tablet=None, cara="feliz", sube=0.22, brazo_izq=(10, 128, 14), brazo_der=(10, 128, 14), pierna_izq=(10, 30), pierna_der=(-6, 20)),
        dict(tablet=None, cara="feliz", sube=0.42, brazo_izq=(10, 152, 8), brazo_der=(10, 152, 8), pierna_izq=(16, 44), pierna_der=(-10, 30)),
        dict(tablet=None, cara="feliz", sube=0.16, brazo_izq=(10, 118, 24), brazo_der=(10, 118, 24), pierna_izq=(6, 16), pierna_der=(0, 8)),
    ]
    # 8 · Saluda con la mano libre
    f[8] = [dict(brazo_izq=SOSTIENE, cara="feliz", brazo_der=(0, a, d), cabeza_ladea=l) for a, d, l in [(120, 30, 0), (140, 10, -4), (120, 40, 0), (146, 6, -4)]]
    # 9 · Piensa: la mano en el mentón y el signo de pregunta
    f[9] = [dict(brazo_izq=SOSTIENE, brazo_der=(46, -6, 128), cabeza_ladea=l, cabeza_baja=-4, signo=s) for l, s in [(4, None), (6, "pregunta"), (8, "pregunta"), (6, "pregunta")]]
    # 10 · Sentado con su café (el juego lo dibuja sobre el sillón): la tablet en la falda, toma un sorbo
    sentado = dict(agacha=-0.24, pierna_izq=(82, 84), pierna_der=(82, 84), inclina=-8, tablet="falda", brazo_izq=(28, 6, 60))
    f[10] = [
        dict(taza="frente", brazo_der=CON_TAZA, vapor=0, **sentado),
        dict(taza="frente", brazo_der=CON_TAZA, vapor=1, **sentado),
        dict(taza="boca", brazo_der=EN_LA_BOCA, cara="sorbo", cabeza_baja=-6, **sentado),
        dict(taza="frente", brazo_der=CON_TAZA, vapor=1, cara="feliz", **sentado),
    ]
    # 11 y 12 · Caminando con la taza (la tablet bajo el brazo)
    f[11] = []
    for i in range(4):
        piernas, _ = paso(i)
        f[11].append(dict(tablet="costado", brazo_izq=(6, 4, 30), brazo_der=CON_TAZA, taza="frente", vapor=i, inclina=3, **piernas))
    f[12] = [dict(giro=180, **p) for p in f[11]]
    # 13 · Parado con la taza: mira, toma un sorbo
    f[13] = [
        dict(tablet="costado", brazo_izq=(6, 4, 30), brazo_der=CON_TAZA, taza="frente", vapor=0),
        dict(tablet="costado", brazo_izq=(6, 4, 30), brazo_der=CON_TAZA, taza="frente", vapor=1, sube=0.01),
        dict(tablet="costado", brazo_izq=(6, 4, 30), brazo_der=EN_LA_BOCA, taza="boca", cara="sorbo", cabeza_baja=-6),
        dict(tablet="costado", brazo_izq=(6, 4, 30), brazo_der=CON_TAZA, taza="frente", vapor=1, cara="feliz"),
    ]
    # 14 a 16 · Llevando un cubo (la orden, tu respuesta) en la mano libre: caminando de frente, de espaldas y parado.
    # El cubo lo dibuja el juego, de su color; `main` avisa en qué punto del cuadro queda la mano
    f[14] = []
    for i in range(4):
        piernas, _ = paso(i)
        f[14].append(dict(brazo_izq=SOSTIENE, brazo_der=LLEVA, inclina=3, **piernas))
    f[15] = [dict(giro=180, **{**p, "brazo_der": LLEVA_ESPALDAS}) for p in f[14]]
    f[16] = [dict(brazo_izq=SOSTIENE, brazo_der=LLEVA, sube=s) for s in (0, 0.012, 0.02, 0.01)]
    return f


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    pedidas = R.lista(args, "--filas")
    os.makedirs(R.SALIDA, exist_ok=True)
    os.makedirs(R.TMP, exist_ok=True)
    s = R.escena()
    vos = Vos()
    for fila, cuadros in sorted(filas().items()):
        if pedidas and fila not in pedidas:
            continue
        archivos = []
        for i, p in enumerate(cuadros):
            vos.pose(**p)
            if fila >= 14:
                # Para `HOLD` de draw.ts: ahí dibuja el juego el cubo
                print(f"AGARRE vos fila {fila} cuadro {i}: {R.en_cuadro(vos.brazos['der'][0].punta)}", flush=True)
            s.render.filepath = os.path.join(R.TMP, f"vos-f{fila}-{i}.png")
            bpy.ops.render.render(write_still=True)
            archivos.append(s.render.filepath)
        R.tira(archivos, os.path.join(R.SALIDA, f"vos-fila-{fila}.png"))
        print(f"· vos-fila-{fila}.png", flush=True)
    px = R.LADO / R.ANCHO_VISTA
    with open(os.path.join(R.SALIDA, "vos.json"), "w", encoding="utf-8") as f:
        json.dump({"alineado": True, "px_por_unidad": px, "piso": R.LADO / 2 + R.MIRA_Z * math.cos(math.radians(30)) * px, "hecho_con": "art/blender/vos.py"}, f)
    for a in os.listdir(R.TMP):
        os.remove(os.path.join(R.TMP, a))
    os.rmdir(R.TMP)


if __name__ == "__main__":
    main()
