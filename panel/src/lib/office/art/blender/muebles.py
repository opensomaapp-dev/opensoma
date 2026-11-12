"""
Piezas de la Oficina hechas en Blender, con las piezas, la luz y la cámara de `robot.py`: el **sillón**, la **ventana**
con la ciudad de noche, el **robot de limpieza** (sus 4 animaciones y su base de carga), la **base de carga** de los
agentes, la **planta** en su cúpula de vidrio, el **dron**, el **ascensor** (`ascensor.png`: la estructura; el tubo de
vidrio, las luces que suben y el robot adentro los pone el juego), la **mesa holográfica** (lo que flota encima lo pone
el juego) y lo de las paredes, de frente como la ventana: la **pared** (una textura que se repite), el **pizarrón**, la
**pantalla** y la **puerta** (el juego corre sus dos hojas para abrirla: `DOOR_LEAVES` en `draw.ts`). Y la **consola de
cada puesto** (`puesto.png`: el riel en arco con el proyector; los tres paneles los proyecta el juego, `desk.ts`).

Escribe en `art/blender/raw/` con los mismos nombres que las imágenes de Qwen (`sofa.png`, `ventana.png`,
`limpieza-fila-N.png`, `limpieza-dock.png`, `carga.png`, `planta.png`, `dron.png`), y el limpiador las pone por encima de las de `art/raw/`. No borra nada.

Uso (desde `panel/`):  blender --background --python src/lib/office/art/blender/muebles.py
                       (`-- --solo sofa,ventana,limpieza,carga,planta,dron,ascensor,puesto,mesa,pared,tablero,pantalla,puerta`
                       para algunas)

Medidas: en el sillón y la base, una unidad es una baldosa del piso. El sillón mira hacia -Y («abajo a la izquierda» en
el juego), con el respaldo atrás y el diván en la punta izquierda, como el de siempre.
"""
import json
import math
import os
import random
import sys

import bpy
from mathutils import Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import robot as R  # noqa: E402

g = math.radians
CIAN = (0.10, 0.95, 1.0)


def cilindro(nombre, radio, alto, pos, color, padre, contorno=0.04, luz=0.0, lados=36):
    bpy.ops.mesh.primitive_cylinder_add(vertices=lados, radius=radio, depth=alto, location=pos)
    ob = bpy.context.object
    ob.name = nombre
    return R.terminar(ob, color, padre, contorno, luz)


def foto(destino, s):
    s.render.filepath = destino
    bpy.ops.render.render(write_still=True)


# ── El sillón ──────────────────────────────────────────────────────────────────────────────────────────────────────
def sillon(destino):
    s = R.escena()
    tela = (0.16, 0.20, 0.38)
    almohadon = (0.24, 0.29, 0.50)
    raiz = R.vacio("sillon")
    # La luz de abajo (el sillón flota apenas sobre su resplandor)
    R.caja("luz", (2.50, 1.04, 0.05), (0, 0, 0.03), CIAN, raiz, luz=1.0)
    R.caja("luz_divan", (1.02, 1.0, 0.05), (-0.74, -0.98, 0.03), CIAN, raiz, luz=1.0)
    # La base, el diván (la punta izquierda sale hacia adelante), el respaldo y los apoyabrazos
    R.caja("base", (2.56, 1.10, 0.30), (0, 0, 0.22), tela, raiz, bisel=0.07)
    R.caja("divan", (1.08, 1.06, 0.30), (-0.74, -1.0, 0.22), tela, raiz, bisel=0.07)
    R.caja("respaldo", (2.56, 0.30, 0.86), (0, 0.50, 0.50), tela, raiz, bisel=0.10)
    R.caja("brazo_der", (0.28, 1.10, 0.56), (1.28, 0, 0.36), tela, raiz, bisel=0.09)
    R.caja("brazo_izq", (0.28, 2.12, 0.56), (-1.28, -0.50, 0.36), tela, raiz, bisel=0.09)
    # Almohadones: dos de asiento, el del diván y dos de respaldo
    for x in (-0.58, 0.58):
        R.caja("asiento", (1.08, 0.78, 0.16), (x if x > 0 else x + 0.02, -0.10, 0.44), almohadon, raiz, bisel=0.06, contorno=0.03)
        R.caja("espalda", (1.08, 0.22, 0.50), (x if x > 0 else x + 0.02, 0.30, 0.74), almohadon, raiz, bisel=0.08, contorno=0.03)
    R.caja("asiento_divan", (0.82, 0.92, 0.16), (-0.66, -0.98, 0.44), almohadon, raiz, bisel=0.06, contorno=0.03)
    # Centrado en el cuadro
    raiz.location = (0, 0.45, 0.45)
    foto(destino, s)


# ── La ventana: la ciudad de noche, vista de frente (el juego la inclina sobre la pared) ───────────────────────────────
def ventana(destino):
    s = R.escena()
    ancho, alto = 4.8, 2.8
    s.render.resolution_x = 960
    s.render.resolution_y = 560
    cam = s.camera
    cam.data.ortho_scale = ancho
    cam.location = (0, -10, 0)
    cam.rotation_euler = (g(90), 0, 0)
    for o in list(bpy.data.objects):
        if o.type == "LIGHT":
            o.rotation_euler = (-Vector((-0.6, -1.0, 0.8))).to_track_quat("-Z", "Y").to_euler()
    raiz = R.vacio("ventana")
    rnd = random.Random(7)
    # El cielo, en franjas: más claro contra el horizonte
    for i, c in enumerate([(0.02, 0.03, 0.10), (0.04, 0.05, 0.17), (0.08, 0.07, 0.26), (0.16, 0.09, 0.34)]):
        R.caja("cielo", (ancho - 0.3, 0.02, 0.62), (0, 0.30, 0.92 - i * 0.60), c, raiz, luz=1.0)
    for _ in range(26):
        t = rnd.choice([0.018, 0.018, 0.03])
        R.caja("estrella", (t, 0.02, t), (rnd.uniform(-2.2, 2.2), 0.27, rnd.uniform(0.15, 1.2)), (0.85, 0.90, 1.0), raiz, luz=1.0)
    R.esfera("luna", (0.34, 0.04, 0.34), (1.55, 0.26, 0.85), (0.95, 0.93, 0.80), raiz, luz=1.0)
    # Dos filas de edificios: los de atrás más claros y azulados, los de adelante casi negros, con sus ventanitas
    luces = [(1.0, 0.82, 0.35), (0.20, 0.90, 1.0), (1.0, 0.40, 0.85), (1.0, 0.82, 0.35)]
    for capa, (color, y, base, tope) in enumerate([((0.10, 0.11, 0.30), 0.22, 0.5, 1.5), ((0.03, 0.04, 0.12), 0.14, 0.35, 1.15)]):
        x = -2.3
        while x < 2.3:
            w = rnd.uniform(0.28, 0.55)
            h = rnd.uniform(base, tope)
            cx = x + w / 2
            R.caja("edificio", (w, 0.04, h), (cx, y, -1.25 + h / 2), color, raiz, luz=1.0)
            if rnd.random() < 0.3:
                R.caja("antena", (0.02, 0.02, 0.22), (cx, y, -1.25 + h + 0.11), color, raiz, luz=1.0)
            # Ventanitas prendidas (no todas)
            col = luces[rnd.randrange(len(luces))]
            nx = max(1, int(w / 0.12))
            for ix in range(nx):
                for iz in range(int(h / 0.13)):
                    if rnd.random() < (0.30 if capa else 0.18):
                        R.caja("ventanita", (0.05, 0.02, 0.06), (x + 0.07 + ix * (w - 0.10) / max(1, nx - 0.5), y - 0.03, -1.20 + 0.07 + iz * 0.13), col, raiz, luz=1.0)
            x += w + rnd.uniform(0.0, 0.06)
    # El marco, de metal oscuro, con un filo violeta por dentro y los tornillos de las esquinas
    marco = (0.16, 0.18, 0.30)
    for x, z, w, h in ((0, 1.29, ancho, 0.22), (0, -1.29, ancho, 0.22), (-2.29, 0, 0.22, alto), (2.29, 0, 0.22, alto)):
        R.caja("marco", (w, 0.20, h), (x, 0, z), marco, raiz, bisel=0.05, contorno=0)
    for x, z, w, h in ((0, 1.16, ancho - 0.44, 0.03), (0, -1.16, ancho - 0.44, 0.03), (-2.16, 0, 0.03, alto - 0.44), (2.16, 0, 0.03, alto - 0.44)):
        R.caja("filo", (w, 0.04, h), (x, -0.08, z), (0.62, 0.36, 1.0), raiz, luz=1.0)
    for x in (-2.29, 2.29):
        for z in (-1.29, 1.29):
            R.esfera("tornillo", (0.07, 0.05, 0.07), (x, -0.11, z), (1.0, 0.70, 0.25), raiz, luz=1.0)
    # Un parante al medio, como las ventanas de una nave
    R.caja("parante", (0.07, 0.14, alto - 0.40), (0, -0.02, 0), marco, raiz, contorno=0)
    foto(destino, s)


# ── El robot de limpieza ───────────────────────────────────────────────────────────────────────────────────────────
class Limpieza:
    def __init__(self):
        blanco = (0.93, 0.92, 0.88)
        naranja = (1.0, 0.62, 0.14)
        self.raiz = R.vacio("limpieza")
        r = self.raiz
        cilindro("aro", 0.84, 0.07, (0, 0, 0.07), CIAN, r, luz=1.0)
        cilindro("base", 0.80, 0.26, (0, 0, 0.24), blanco, r)
        cilindro("franja", 0.815, 0.07, (0, 0, 0.30), naranja, r, contorno=0)
        R.esfera("lomo", (1.50, 1.50, 0.42), (0, 0, 0.38), blanco, r)
        cilindro("boton", 0.24, 0.10, (0, 0.12, 0.60), naranja, r, contorno=0.03)
        R.esfera("boton_tapa", (0.40, 0.40, 0.16), (0, 0.12, 0.65), naranja, r, contorno=0.03)
        # La cara: una pantallita oscura adelante, recostada sobre el lomo
        self.cara = R.vacio("cara", (0, -0.40, 0.585), r)
        self.cara.rotation_euler = (g(-58), 0, 0)
        R.caja("pantalla", (0.62, 0.05, 0.36), (0, 0, 0), R.VISOR, self.cara, bisel=0.04, luz=1.0)
        self.caras = {}
        ojos = R.vacio("ojos", padre=self.cara)
        for x in (-0.12, 0.12):
            R.caja("ojo", (0.11, 0.02, 0.14), (x, -0.035, 0), CIAN, ojos, luz=1.0)
        self.caras["ojos"] = ojos
        feliz = R.vacio("feliz", padre=self.cara)
        for x in (-0.12, 0.12):
            R.figura("arco", [[(-0.07, -0.04), (-0.04, -0.06), (0.0, 0.0), (0.0, 0.05)], [(0.07, -0.04), (0.0, 0.05), (0.0, 0.0), (0.04, -0.06)]], (x, -0.035, 0), CIAN, feliz)
        self.caras["feliz"] = feliz
        dormido = R.vacio("dormido", padre=self.cara)
        for x in (-0.12, 0.12):
            R.caja("raya", (0.10, 0.02, 0.025), (x, -0.035, -0.02), CIAN, dormido, luz=1.0)
        self.caras["dormido"] = dormido
        # Los dos cepillos de adelante: giran
        self.cepillos = []
        for x in (-0.40, 0.40):
            eje = R.vacio("cepillo", (x, -0.80, 0.08), r)
            for a in (0, 60, 120):
                c = R.caja("cerda", (0.34, 0.06, 0.05), (0, 0, 0), naranja, eje, contorno=0.02)
                c.rotation_euler = (0, 0, g(a))
            self.cepillos.append(eje)
        # El polvo que levanta al barrer y la «z» de cuando duerme
        self.polvo = [R.caja("polvo", (0.05, 0.05, 0.05), (0, -1.0, 0.05), (0.95, 0.90, 0.75), r, luz=1.0) for _ in range(4)]
        self.zetas = [R.texto("z", "z", 0.30 + 0.10 * i, (0.30 + 0.16 * i, -0.2, 1.0 + 0.30 * i), (1, 1, 1), r) for i in range(2)]

    def pose(self, giro=0, cara="ojos", cepillo=0, polvo=0, zeta=0, sube=0, ladea=0):
        self.raiz.rotation_euler = (0, g(ladea), g(giro))
        self.raiz.location = (0, 0, sube)
        for nombre, ob in self.caras.items():
            for o in [ob, *ob.children_recursive]:
                o.hide_render = nombre != cara
        for i, eje in enumerate(self.cepillos):
            eje.rotation_euler = (0, 0, g(cepillo * (1 if i else -1)))
        for i, p in enumerate(self.polvo):
            p.hide_render = i >= polvo
            a = i * 1.9 + cepillo * 0.05
            p.location = (math.cos(a) * 0.45, -0.98 - 0.06 * ((i + cepillo // 30) % 3), 0.06 + 0.07 * ((i * 2 + cepillo // 30) % 3))
        for i, z in enumerate(self.zetas):
            z.hide_render = zeta <= i
            # La «z» mira a la cámara y sube un poco en cada cuadro
            z.rotation_euler = (g(90), 0, g(45) - g(giro))
            z.location = (0.30 + 0.16 * i, -0.2, 0.95 + 0.30 * i + 0.05 * (zeta % 2))


def limpieza():
    s = R.escena()
    robot = Limpieza()
    filas = {
        # 1 y 2 · Barriendo, de frente y de espaldas: giran los cepillos y salta polvo
        1: [dict(cepillo=a, polvo=p) for a, p in [(0, 2), (30, 3), (60, 4), (90, 3)]],
        2: [dict(giro=180, cepillo=a, polvo=p) for a, p in [(0, 2), (30, 3), (60, 4), (90, 3)]],
        # 3 · Dormido en su base: los ojos cerrados y la «z»
        3: [dict(cara="dormido", zeta=z) for z in [1, 1, 2, 2]],
        # 4 · Contento (terminó de barrer): salta y se ladea
        4: [dict(cara="feliz", sube=u, ladea=l) for u, l in [(0, 0), (0.12, -8), (0.20, 0), (0.10, 8)]],
    }
    for n, cuadros in filas.items():
        archivos = []
        for i, p in enumerate(cuadros):
            robot.pose(**p)
            s.render.filepath = os.path.join(R.TMP, f"limpieza-f{n}-{i}.png")
            bpy.ops.render.render(write_still=True)
            archivos.append(s.render.filepath)
        R.tira(archivos, os.path.join(R.SALIDA, f"limpieza-fila-{n}.png"))
        print(f"· limpieza-fila-{n}.png", flush=True)
    px = R.LADO / R.ANCHO_VISTA
    with open(os.path.join(R.SALIDA, "limpieza.json"), "w", encoding="utf-8") as f:
        json.dump({"alineado": True, "px_por_unidad": px, "piso": R.LADO / 2 + R.MIRA_Z * math.cos(g(30)) * px, "hecho_con": "art/blender/muebles.py"}, f)


def base_de_carga(destino):
    s = R.escena()
    raiz = R.vacio("dock", (0, 0, 0.9))
    R.caja("placa", (1.9, 1.9, 0.16), (0, 0, 0.08), (0.16, 0.18, 0.26), raiz, bisel=0.30)
    R.caja("filo", (1.66, 1.66, 0.02), (0, 0, 0.165), CIAN, raiz, bisel=0.24, luz=1.0)
    R.caja("tapa", (1.58, 1.58, 0.03), (0, 0, 0.17), (0.11, 0.13, 0.20), raiz, bisel=0.22, luz=1.0)
    R.esfera("led", (0.10, 0.10, 0.06), (0.62, 0.62, 0.19), (1.0, 0.70, 0.20), raiz, luz=1.0)
    foto(destino, s)


# ── La base de carga de cada agente ─────────────────────────────────────────────────────────────────────────────────
def carga(destino):
    s = R.escena()
    raiz = R.vacio("carga", (0, 0, 0.85))
    piedra = (0.24, 0.27, 0.38)
    cilindro("borde", 1.0, 0.24, (0, 0, 0.12), piedra, raiz, lados=48)
    # Las juntas del borde: bloques apenas más oscuros alrededor
    for i in range(12):
        a = i * math.pi / 6
        b = R.caja("junta", (0.03, 0.10, 0.20), (math.cos(a) * 0.98, math.sin(a) * 0.98, 0.12), (0.12, 0.14, 0.22), raiz, luz=1.0)
        b.rotation_euler = (0, 0, a + math.pi / 2)
    cilindro("plato", 0.86, 0.03, (0, 0, 0.245), (0.07, 0.10, 0.24), raiz, contorno=0, luz=1.0, lados=48)
    # El aro de luz y el punto del medio
    bpy.ops.mesh.primitive_torus_add(major_radius=0.80, minor_radius=0.045, major_segments=64, location=(0, 0, 0.265))
    R.terminar(bpy.context.object, CIAN, raiz, luz=1.0)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.50, minor_radius=0.012, major_segments=48, location=(0, 0, 0.262))
    R.terminar(bpy.context.object, (0.16, 0.24, 0.46), raiz, luz=1.0)
    cilindro("centro_base", 0.12, 0.03, (0, 0, 0.265), (0.10, 0.12, 0.20), raiz, contorno=0, luz=1.0, lados=6)
    cilindro("centro", 0.075, 0.04, (0, 0, 0.275), (1.0, 0.75, 0.20), raiz, contorno=0, luz=1.0, lados=6)
    foto(destino, s)


# ── La planta en su cúpula de vidrio ───────────────────────────────────────────────────────────────────────────────
def vidrio():
    """El vidrio de la cúpula: solo se ve su pared de atrás (por dentro), así la planta queda delante de un fondo azulado."""
    m = bpy.data.materials.new("vidrio")
    m.use_nodes = True
    m.use_backface_culling = True
    t = m.node_tree
    for n in list(t.nodes):
        t.nodes.remove(n)
    salida = t.nodes.new("ShaderNodeOutputMaterial")
    e = t.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (0.20**2.2, 0.33**2.2, 0.52**2.2, 1)
    t.links.new(e.outputs["Emission"], salida.inputs["Surface"])
    return m


def planta(destino):
    s = R.escena()
    raiz = R.vacio("planta", (0, 0, 0.15))
    oscuro = (0.13, 0.15, 0.26)
    # La base: un tambor de seis lados con sus lucecitas, el aro de luz y la tierra
    cilindro("base", 0.62, 0.50, (0, 0, 0.25), oscuro, raiz, lados=6)
    for i in range(6):
        a = i * math.pi / 3 + math.pi / 6
        for dz in (0.14, 0.30):
            if (i + (dz > 0.2)) % 2 == 0:
                R.caja("lucecita", (0.06, 0.06, 0.05), (math.cos(a) * 0.545, math.sin(a) * 0.545, dz), (1.0, 0.70, 0.20), raiz, luz=1.0)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.54, minor_radius=0.04, major_segments=48, location=(0, 0, 0.51))
    R.terminar(bpy.context.object, CIAN, raiz, luz=1.0)
    cilindro("tierra", 0.44, 0.06, (0, 0, 0.52), (0.07, 0.07, 0.11), raiz, contorno=0, luz=1.0)
    # La cúpula: un tubo con la punta redonda (media esfera). Se le dan vuelta las caras para que se vea por dentro: la
    # pared de atrás hace de fondo azulado y la planta queda delante. Su contorno es otra cúpula apenas más grande y
    # oscura, también dada vuelta, que asoma como un filo alrededor.
    def media_esfera(nombre, radio, z):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=radio, segments=40, ring_count=20, location=(0, 0, z))
        ob = bpy.context.object
        ob.name = nombre
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.bisect(plane_co=(0, 0, z), plane_no=(0, 0, 1), clear_inner=True)
        bpy.ops.object.mode_set(mode="OBJECT")
        ob.parent = raiz
        return ob

    mat_vidrio = vidrio()
    for radio, material in ((0.50, mat_vidrio), (0.54, R.mat("contorno"))):
        tubo = cilindro("cupula", radio, 0.90, (0, 0, 0.98), oscuro, raiz, contorno=0, lados=40)
        punta = media_esfera("cupula_punta", radio, 1.43)
        for ob in (tubo, punta):
            ob.data.flip_normals()
            ob.data.materials.clear()
            ob.data.materials.append(material)
            for pol in ob.data.polygons:
                pol.use_smooth = True
    # Los reflejos del vidrio: dos rayitas claras del lado de la cámara
    cilindro("reflejo", 0.022, 0.46, (-0.33, -0.33, 1.14), (0.80, 0.93, 1.0), raiz, contorno=0, luz=1.0, lados=8)
    cilindro("reflejo_2", 0.022, 0.12, (-0.33, -0.33, 1.52), (0.80, 0.93, 1.0), raiz, contorno=0, luz=1.0, lados=8)
    # El tallo violeta y las hojas menta, de a pares que suben girando
    tallo = (0.62, 0.30, 0.95)
    hoja = (0.34, 0.86, 0.66)
    cilindro("tallo", 0.035, 0.84, (0, 0, 0.94), tallo, raiz, contorno=0, luz=1.0, lados=8)
    for z, largo, giro in [(0.72, 0.30, 20), (0.92, 0.33, 110), (1.12, 0.28, 200), (1.28, 0.22, 290)]:
        for lado in (0, 180):
            # Cada hoja cuelga de un punto del tallo: sale hacia afuera y un poco hacia arriba
            nudo = R.vacio("nudo", (0, 0, z), raiz)
            nudo.rotation_euler = (0, -g(30), g(giro + lado))
            R.esfera("hoja", (largo, 0.16, 0.06), (largo * 0.52, 0, 0), hoja, nudo, contorno=0.03)
    R.esfera("hoja_punta", (0.14, 0.10, 0.30), (0, 0, 1.48), hoja, raiz, contorno=0.03)
    foto(destino, s)


# ── El dron que lleva los cubos y escanea ──────────────────────────────────────────────────────────────────────────
def dron(destino):
    s = R.escena()
    raiz = R.vacio("dron", (0, 0, 0.95))
    cuerpo = (0.20, 0.25, 0.46)
    R.esfera("cuerpo", (1.60, 1.60, 1.02), (0, 0, 0), cuerpo, raiz)
    # La franja de luz alrededor y las lucecitas naranjas arriba y abajo de ella
    bpy.ops.mesh.primitive_torus_add(major_radius=0.80, minor_radius=0.05, major_segments=64, location=(0, 0, 0))
    R.terminar(bpy.context.object, CIAN, raiz, luz=1.0)
    for i in range(8):
        a = i * math.pi / 4 + 0.2
        for dz in (0.20, -0.20):
            if (i + (dz > 0)) % 2 == 0:
                r = 0.80 * math.sqrt(1 - (dz / 0.51) ** 2) + 0.01
                R.esfera("lucecita", (0.11, 0.11, 0.09), (math.cos(a) * r, math.sin(a) * r, dz), (1.0, 0.70, 0.20), raiz, luz=1.0)
    # Las dos hélices de arriba
    for x, y, giro in ((-0.44, 0.30, 20), (0.44, -0.30, 65)):
        cilindro("eje", 0.05, 0.30, (x, y, 0.52), (0.30, 0.34, 0.46), raiz, contorno=0.02, lados=12)
        # Girando: un disco claro con sus dos palas marcadas encima
        cilindro("giro", 0.30, 0.02, (x, y, 0.68), (0.62, 0.72, 0.90), raiz, contorno=0.03, lados=24)
        for a in (0, 90):
            # (por encima del contorno del disco, que si no las tapa en el medio)
            pala = R.caja("pala", (0.52, 0.09, 0.02), (x, y, 0.745), (0.93, 0.95, 1.0), raiz, luz=1.0)
            pala.rotation_euler = (0, 0, g(giro + a))
        cilindro("tapa", 0.06, 0.05, (x, y, 0.77), (0.30, 0.34, 0.46), raiz, contorno=0, luz=1.0, lados=12)
    # La luz de abajo (desde donde escanea y de donde cuelga el cubo)
    cilindro("boca", 0.20, 0.08, (0, 0, -0.50), (0.12, 0.14, 0.24), raiz, contorno=0.03, lados=16)
    R.cono("luz", 0.0, 0.20, 0.40, (0, 0, -0.73), CIAN, raiz, luz=1.0)
    foto(destino, s)


# ── El ascensor: por donde llegan y se van los robots ──────────────────────────────────────────────────────────────
def ascensor(destino):
    """
    Un ascensor de tubo: la plataforma con su aro de luz, la columna de atrás con su guía, dos parantes a los costados y
    la tapa de arriba con su baliza. Todo lo que es estructura queda **detrás** de quien se sube (la cámara mira desde
    +X −Y: «atrás» es −X +Y); el vidrio del tubo y las luces los dibuja el juego por delante. La tapa se vuelve a dibujar
    por delante del robot (`CAP` en `draw.ts`): así, al subir, se mete en ella.
    """
    s = R.escena()
    s.camera.data.ortho_scale = 6.2
    raiz = R.vacio("ascensor", (0, 0, -1.0))
    metal = (0.16, 0.18, 0.30)
    oscuro = (0.09, 0.10, 0.19)
    ambar = (1.0, 0.72, 0.20)
    # La plataforma
    cilindro("borde", 1.12, 0.24, (0, 0, 0.12), (0.24, 0.27, 0.38), raiz, lados=48)
    for i in range(12):
        a = i * math.pi / 6
        b = R.caja("junta", (0.03, 0.10, 0.20), (math.cos(a) * 1.10, math.sin(a) * 1.10, 0.12), (0.12, 0.14, 0.22), raiz, luz=1.0)
        b.rotation_euler = (0, 0, a + math.pi / 2)
    cilindro("plato", 0.98, 0.03, (0, 0, 0.245), (0.06, 0.09, 0.22), raiz, contorno=0, luz=1.0, lados=48)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.90, minor_radius=0.05, major_segments=64, location=(0, 0, 0.265))
    R.terminar(bpy.context.object, CIAN, raiz, luz=1.0)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.55, minor_radius=0.014, major_segments=48, location=(0, 0, 0.262))
    R.terminar(bpy.context.object, (0.16, 0.24, 0.46), raiz, luz=1.0)
    # La columna de atrás, con su guía de luz y los peldaños de la guía
    atras = Vector((-0.74, 0.74, 0))
    col = R.caja("columna", (0.66, 0.26, 2.9), (atras.x, atras.y, 1.60), metal, raiz, bisel=0.05)
    col.rotation_euler = (0, 0, g(45))
    guia = R.caja("guia", (0.12, 0.04, 2.5), (atras.x + 0.10, atras.y - 0.10, 1.62), CIAN, raiz, contorno=0, luz=1.0)
    guia.rotation_euler = (0, 0, g(45))
    for z in (0.7, 1.15, 1.6, 2.05, 2.5):
        p = R.caja("peldano", (0.44, 0.05, 0.05), (atras.x + 0.10, atras.y - 0.10, z), oscuro, raiz, contorno=0, luz=1.0)
        p.rotation_euler = (0, 0, g(45))
    # Los parantes de los costados (a la izquierda y a la derecha en la pantalla, los dos detrás del medio)
    for x, y in ((-1.02, 0.0), (0.0, 1.02)):
        cilindro("parante", 0.07, 2.75, (x, y, 1.60), metal, raiz, contorno=0.03, lados=12)
        for z in (0.55, 1.6, 2.65):
            cilindro("abrazadera", 0.11, 0.10, (x, y, z), oscuro, raiz, contorno=0.03, lados=12)
        cilindro("luz_parante", 0.075, 0.5, (x, y, 1.6), ambar, raiz, contorno=0, luz=1.0, lados=12)
    # La tapa: el techo del tubo, con su aro de luz por debajo, la corona y la baliza
    cilindro("tapa", 1.12, 0.34, (0, 0, 3.14), metal, raiz, lados=48)
    bpy.ops.mesh.primitive_torus_add(major_radius=1.0, minor_radius=0.05, major_segments=64, location=(0, 0, 2.96))
    R.terminar(bpy.context.object, CIAN, raiz, luz=1.0)
    cilindro("franja", 1.135, 0.07, (0, 0, 3.16), CIAN, raiz, contorno=0, luz=1.0, lados=48)
    cilindro("corona", 0.72, 0.16, (0, 0, 3.39), oscuro, raiz, lados=36)
    cilindro("baliza_pie", 0.16, 0.10, (0, 0, 3.52), metal, raiz, contorno=0.03, lados=12)
    R.esfera("baliza", (0.26, 0.26, 0.26), (0, 0, 3.66), ambar, raiz, contorno=0.03, luz=1.0)
    # El indicador del frente (mira a la cámara): una pantallita oscura con dos flechas
    frente = R.vacio("frente", (0.80, -0.80, 3.14), raiz)
    frente.rotation_euler = (0, 0, g(45))
    R.caja("indicador", (0.62, 0.05, 0.22), (0, 0, 0), R.VISOR, frente, bisel=0.03, contorno=0.02, luz=1.0)
    for x, c in ((-0.16, (0.25, 1.0, 0.55)), (0.16, ambar)):
        R.caja("flecha", (0.14, 0.02, 0.10), (x, -0.035, 0), c, frente, contorno=0, luz=1.0)
    foto(destino, s)


# ── Lo de las paredes: de frente, como la ventana (el juego lo inclina sobre la pared) ──────────────────────────────
METAL = (0.16, 0.18, 0.30)
FONDO = (0.012, 0.035, 0.11)
VIOLETA = (0.62, 0.36, 1.0)
AMBAR = (1.0, 0.70, 0.22)


def de_frente(ancho, alto, px=200):
    """La escena con la cámara de frente (desde −Y) y un cuadro de `ancho × alto` unidades justas."""
    s = R.escena()
    s.render.resolution_x = round(ancho * px)
    s.render.resolution_y = round(alto * px)
    cam = s.camera
    # La medida de la cámara es la del lado más largo del cuadro
    cam.data.ortho_scale = max(ancho, alto)
    cam.location = (0, -10, 0)
    cam.rotation_euler = (g(90), 0, 0)
    for o in list(bpy.data.objects):
        if o.type == "LIGHT":
            o.rotation_euler = (-Vector((-0.6, -1.0, 0.8))).to_track_quat("-Z", "Y").to_euler()
    return s


def marco_de_luz(raiz, ancho, alto, color, y=-0.08, grosor=0.035, margen=0.0):
    """Un filo de luz rectangular (cuatro tiras) de `ancho × alto`."""
    a, h = ancho - margen * 2, alto - margen * 2
    for x, z, w, t in ((0, h / 2, a, grosor), (0, -h / 2, a, grosor), (-a / 2, 0, grosor, h), (a / 2, 0, grosor, h)):
        R.caja("filo", (w + (grosor if t == grosor else 0), 0.04, t), (x, y, z), color, raiz, contorno=0, luz=1.0)


def esquinas(raiz, ancho, alto, largo, color, y=-0.07, grosor=0.02, cx=0.0, cz=0.0):
    """Las cuatro escuadras de un panel técnico: dos rayitas en cada esquina."""
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = cx + sx * ancho / 2, cz + sz * alto / 2
            R.caja("escuadra", (largo, 0.03, grosor), (x - sx * largo / 2, y, z), color, raiz, contorno=0, luz=1.0)
            R.caja("escuadra", (grosor, 0.03, largo), (x, y, z - sz * largo / 2), color, raiz, contorno=0, luz=1.0)


def tablero(destino):
    """
    El pizarrón de tareas (192 × 80): cuatro columnas iguales. El juego escribe encima los títulos (al 15 % del alto) y
    las tarjetas, con las columnas del 6 % al 94 % del ancho (`drawBoard`): las tres divisiones van al 28, 50 y 72 %.
    """
    ancho, alto = 9.6, 4.0
    s = de_frente(ancho, alto)
    raiz = R.vacio("tablero")
    # El cuerpo de metal con su bisel, el vidrio oscuro y el filo de luz
    R.caja("cuerpo", (ancho - 0.10, 0.24, alto - 0.10), (0, 0.06, 0), METAL, raiz, bisel=0.10)
    R.caja("vidrio", (ancho - 0.42, 0.04, alto - 0.42), (0, -0.07, 0), FONDO, raiz, contorno=0, luz=1.0)
    marco_de_luz(raiz, ancho - 0.42, alto - 0.42, CIAN, y=-0.10, grosor=0.05)
    # La franja violeta de abajo, como un estante de luz
    R.caja("estante", (ancho - 0.30, 0.10, 0.07), (0, -0.10, -alto / 2 + 0.11), VIOLETA, raiz, contorno=0, luz=1.0)
    # Las cuatro columnas: un panel apenas más claro cada una, con sus escuadras, y las tres divisiones de luz
    util = ancho * 0.88
    col = util / 4
    for i in range(4):
        cx = -util / 2 + col * (i + 0.5)
        R.caja("columna", (col - 0.30, 0.03, alto - 1.50), (cx, -0.09, -0.28), (0.018, 0.05, 0.15), raiz, contorno=0, luz=1.0)
        esquinas(raiz, col - 0.30, alto - 1.50, 0.22, (0.10, 0.30, 0.52), y=-0.11, cx=cx, cz=-0.28)
        # La pestaña del título: una rayita arriba de la columna
        R.caja("pestana", (col * 0.42, 0.03, 0.025), (cx, -0.11, alto / 2 - 0.86), (0.10, 0.30, 0.52), raiz, contorno=0, luz=1.0)
    for i in (1, 2, 3):
        R.caja("division", (0.04, 0.04, alto - 0.95), (-util / 2 + col * i, -0.11, -0.05), CIAN, raiz, contorno=0, luz=1.0)
    # Las luces de las esquinas de arriba y los tornillos del marco
    for x in (-1, 1):
        R.esfera("led", (0.13, 0.06, 0.13), (x * (ancho / 2 - 0.45), -0.11, alto / 2 - 0.42), AMBAR, raiz, contorno=0, luz=1.0)
        for z in (-1, 1):
            R.caja("grampa", (0.22, 0.30, 0.34), (x * (ancho / 2 - 0.11), 0.04, z * (alto / 2 - 0.30)), (0.24, 0.27, 0.40), raiz, bisel=0.05)
    foto(destino, s)


def pantalla(destino):
    """Una pantalla de pared (64 × 48): el juego escribe su título al 17 % del alto y los números debajo (`drawScreen`)."""
    ancho, alto = 4.8, 3.6
    s = de_frente(ancho, alto)
    raiz = R.vacio("pantalla")
    R.caja("cuerpo", (ancho - 0.10, 0.22, alto - 0.10), (0, 0.06, 0), METAL, raiz, bisel=0.12)
    R.caja("vidrio", (ancho - 0.40, 0.04, alto - 0.40), (0, -0.07, 0), (0.014, 0.022, 0.10), raiz, contorno=0, luz=1.0)
    marco_de_luz(raiz, ancho - 0.40, alto - 0.40, VIOLETA, y=-0.10, grosor=0.05)
    # El marco técnico de adentro: escuadras y una rayita bajo el título
    esquinas(raiz, ancho - 0.90, alto - 0.90, 0.38, (0.22, 0.20, 0.55), y=-0.11, grosor=0.025)
    R.caja("renglon", (ancho * 0.36, 0.03, 0.025), (0, -0.11, alto / 2 - 0.92), (0.22, 0.20, 0.55), raiz, contorno=0, luz=1.0)
    for x in (-1, 1):
        R.esfera("led", (0.12, 0.06, 0.12), (x * (ancho / 2 - 0.50), -0.11, alto / 2 - 0.50), AMBAR, raiz, contorno=0, luz=1.0)
    # El pie de abajo: una pestaña de metal con su lucecita
    R.caja("pie", (0.9, 0.24, 0.14), (0, 0.04, -alto / 2 + 0.07), (0.24, 0.27, 0.40), raiz, bisel=0.04)
    R.caja("pie_luz", (0.30, 0.04, 0.03), (0, -0.10, -alto / 2 + 0.07), CIAN, raiz, contorno=0, luz=1.0)
    foto(destino, s)


def puerta(destino):
    """
    La puerta (48 × 80), cerrada. El juego la abre corriendo sus dos hojas dentro del marco: las hojas tienen que ocupar
    justo lo que dice `DOOR_LEAVES` en `draw.ts` (del 12,5 % al 87,5 % del ancho y del 8,3 % al 94,7 % del alto).
    """
    ancho, alto = 3.0, 5.0
    s = de_frente(ancho, alto)
    raiz = R.vacio("puerta")
    x0, x1 = -ancho / 2 + ancho * 0.125, -ancho / 2 + ancho * 0.875
    z1 = alto / 2 - alto * 0.083
    z0 = z1 - alto * 0.864
    marco = (0.14, 0.16, 0.28)
    hoja = (0.10, 0.13, 0.25)
    # El marco: dos parantes, el dintel y el umbral (más salidos que las hojas)
    for x in (-1, 1):
        R.caja("parante", (ancho * 0.125, 0.40, alto), (x * (ancho / 2 - ancho * 0.0625), 0, 0), marco, raiz, bisel=0.05, contorno=0)
        R.caja("guia", (0.03, 0.04, alto * 0.74), (x * (ancho / 2 - ancho * 0.0625), -0.21, 0.05), (0.26, 0.30, 0.46), raiz, contorno=0, luz=1.0)
    R.caja("dintel", (ancho, 0.40, alto * 0.083), (0, 0, alto / 2 - alto * 0.0415), marco, raiz, bisel=0.05, contorno=0)
    R.caja("umbral", (ancho, 0.44, alto - (alto / 2 - z0) ), (0, -0.02, (z0 - alto / 2) / 2), (0.20, 0.23, 0.36), raiz, bisel=0.04, contorno=0)
    # El cartel de arriba, encendido
    R.caja("cartel_caja", (0.74, 0.06, 0.20), (0, -0.21, alto / 2 - alto * 0.0415), (0.05, 0.05, 0.10), raiz, contorno=0, luz=1.0)
    R.caja("cartel", (0.56, 0.04, 0.07), (0, -0.25, alto / 2 - alto * 0.0415), AMBAR, raiz, contorno=0, luz=1.0)
    # Las dos hojas: cada una con dos paneles hundidos, sus escuadras, la franja de luz del medio y el canto del centro
    ah = (x1 - x0) / 2
    hh = z1 - z0
    zc = (z0 + z1) / 2
    for sx in (-1, 1):
        cx = sx * ah / 2
        R.caja("hoja", (ah - 0.012, 0.16, hh), (cx, 0.08, zc), hoja, raiz, bisel=0.02, contorno=0)
        for sz in (-1, 1):
            pz = zc + sz * (hh / 4 + 0.03)
            R.caja("panel", (ah - 0.30, 0.03, hh / 2 - 0.44), (cx, -0.005, pz), (0.07, 0.09, 0.20), raiz, contorno=0, luz=1.0)
            R.caja("panel_luz", (ah - 0.30, 0.03, 0.02), (cx, -0.02, pz + (hh / 2 - 0.44) / 2), (0.24, 0.29, 0.48), raiz, contorno=0, luz=1.0)
            esquinas(raiz, ah - 0.44, hh / 2 - 0.58, 0.14, (0.30, 0.36, 0.58), y=-0.025, grosor=0.018, cx=cx, cz=pz)
        R.caja("franja_caja", (ah - 0.10, 0.04, 0.16), (cx, -0.01, zc), (0.04, 0.04, 0.09), raiz, contorno=0, luz=1.0)
        R.caja("franja", (ah - 0.24, 0.04, 0.05), (cx - sx * 0.02, -0.03, zc), AMBAR, raiz, contorno=0, luz=1.0)
        R.caja("canto", (0.035, 0.05, hh), (sx * 0.02, -0.01, zc), (0.03, 0.04, 0.09), raiz, contorno=0, luz=1.0)
    foto(destino, s)


def pared(destino):
    """
    La pared (32 × 80): una textura que el juego repite a lo largo, cada dos baldosas. Llena el cuadro entero (no se
    recorta) y sus bordes de los costados son iguales, para que no se note la unión: placas de metal en dos columnas,
    unas lucecitas, el remate de arriba y el zócalo con su tira de luz violeta, que queda continua de punta a punta.
    """
    ancho, alto = 1.6, 4.0
    s = de_frente(ancho, alto)
    raiz = R.vacio("pared")
    rnd = random.Random(11)
    R.caja("fondo", (ancho + 0.2, 0.02, alto + 0.2), (0, 0.10, 0), (0.040, 0.046, 0.100), raiz, contorno=0, luz=1.0)
    # Las placas: dos columnas, con juntas finas; cada placa con un tono apenas distinto y un filo claro arriba
    tonos = [(0.085, 0.098, 0.200), (0.098, 0.112, 0.225), (0.075, 0.088, 0.185)]
    z = alto / 2 - 0.34
    fila = 0
    while z > -alto / 2 + 0.62:
        h = rnd.choice([0.46, 0.58, 0.70])
        h = min(h, z - (-alto / 2 + 0.56))
        # Una fila de cada tres es una sola placa ancha (partida en el borde: así el borde repite igual de los dos lados)
        anchas = [(0.0, ancho - 0.05)] if fila % 3 == 2 else [(-ancho / 4, ancho / 2 - 0.05), (ancho / 4, ancho / 2 - 0.05)]
        for cx, w in anchas:
            c = rnd.choice(tonos)
            R.caja("placa", (w, 0.02, h - 0.05), (cx, 0.05, z - h / 2), c, raiz, contorno=0, luz=1.0)
            R.caja("placa_filo", (w, 0.02, 0.016), (cx, 0.03, z - 0.033), (c[0] + 0.035, c[1] + 0.04, c[2] + 0.07), raiz, contorno=0, luz=1.0)
            if rnd.random() < 0.45:
                R.caja("lucecita", (0.035, 0.02, 0.035), (cx + rnd.uniform(-w / 2 + 0.12, w / 2 - 0.12), 0.02, z - rnd.uniform(0.14, h - 0.14)), AMBAR, raiz, contorno=0, luz=1.0)
            if rnd.random() < 0.35:
                R.caja("rejilla", (0.22, 0.02, 0.012), (cx, 0.02, z - h + 0.14), (0.02, 0.022, 0.05), raiz, contorno=0, luz=1.0)
                R.caja("rejilla", (0.22, 0.02, 0.012), (cx, 0.02, z - h + 0.18), (0.02, 0.022, 0.05), raiz, contorno=0, luz=1.0)
        z -= h
        fila += 1
    # El remate de arriba: una viga más clara con su filo
    R.caja("viga", (ancho + 0.1, 0.02, 0.26), (0, 0.04, alto / 2 - 0.13), (0.13, 0.15, 0.27), raiz, contorno=0, luz=1.0)
    R.caja("viga_filo", (ancho + 0.1, 0.02, 0.022), (0, 0.02, alto / 2 - 0.02), (0.20, 0.23, 0.38), raiz, contorno=0, luz=1.0)
    R.caja("viga_sombra", (ancho + 0.1, 0.02, 0.03), (0, 0.02, alto / 2 - 0.275), (0.016, 0.018, 0.045), raiz, contorno=0, luz=1.0)
    # El zócalo: una caja oscura con la tira de luz
    R.caja("zocalo", (ancho + 0.1, 0.02, 0.50), (0, 0.04, -alto / 2 + 0.25), (0.11, 0.125, 0.23), raiz, contorno=0, luz=1.0)
    R.caja("zocalo_filo", (ancho + 0.1, 0.02, 0.02), (0, 0.02, -alto / 2 + 0.50), (0.17, 0.20, 0.34), raiz, contorno=0, luz=1.0)
    R.caja("canal", (ancho + 0.1, 0.02, 0.16), (0, 0.02, -alto / 2 + 0.27), (0.020, 0.020, 0.050), raiz, contorno=0, luz=1.0)
    R.caja("tira", (ancho + 0.1, 0.02, 0.05), (0, 0.0, -alto / 2 + 0.27), VIOLETA, raiz, contorno=0, luz=1.0)
    foto(destino, s)


# ── La mesa holográfica ────────────────────────────────────────────────────────────────────────────────────────────
def mesa(destino):
    """
    La mesa redonda del medio (64 × 48). Lo que flota encima (los cubos de la orden, el mapa del código, el informe) lo
    dibuja el juego (`drawTable`): acá va la mesa con su emisor en el centro, apagado de cosas.
    """
    s = R.escena()
    raiz = R.vacio("mesa", (0, 0, 0.35))
    oscuro = (0.09, 0.10, 0.19)
    # El pie: una base de ocho lados, la columna con sus luces y el cuello
    cilindro("base", 0.62, 0.12, (0, 0, 0.06), METAL, raiz, lados=8)
    cilindro("columna", 0.44, 0.86, (0, 0, 0.54), oscuro, raiz, lados=8)
    for i in range(8):
        a = i * math.pi / 4 + math.pi / 8
        b = R.caja("luz_pie", (0.12, 0.03, 0.04) if i % 2 else (0.04, 0.03, 0.10), (math.cos(a) * 0.415, math.sin(a) * 0.415, 0.40), AMBAR, raiz, contorno=0, luz=1.0)
        b.rotation_euler = (0, 0, a + math.pi / 2)
    cilindro("cuello", 0.52, 0.08, (0, 0, 1.00), METAL, raiz, lados=24)
    # La tabla: un disco con su canto de luz, la tapa oscura y los aros del emisor
    cilindro("tabla", 1.16, 0.12, (0, 0, 1.10), METAL, raiz, lados=64)
    cilindro("canto", 1.175, 0.035, (0, 0, 1.135), CIAN, raiz, contorno=0, luz=1.0, lados=64)
    cilindro("tapa", 1.10, 0.02, (0, 0, 1.165), (0.035, 0.045, 0.11), raiz, contorno=0, luz=1.0, lados=64)
    for radio, grosor, color in ((0.98, 0.012, (0.10, 0.20, 0.42)), (0.62, 0.014, (0.14, 0.32, 0.60)), (0.34, 0.03, CIAN)):
        bpy.ops.mesh.primitive_torus_add(major_radius=radio, minor_radius=grosor, major_segments=64, location=(0, 0, 1.178))
        R.terminar(bpy.context.object, color, raiz, luz=1.0)
    # Las marcas alrededor, como las de un instrumento
    for i in range(16):
        a = i * math.pi / 8
        m = R.caja("marca", (0.10 if i % 4 == 0 else 0.05, 0.016, 0.01), (math.cos(a) * 0.82, math.sin(a) * 0.82, 1.178), (0.16, 0.36, 0.66), raiz, contorno=0, luz=1.0)
        m.rotation_euler = (0, 0, a)
    # El emisor del centro: un plato de luz (de ahí sale lo que flota)
    cilindro("emisor", 0.26, 0.012, (0, 0, 1.18), (0.05, 0.30, 0.55), raiz, contorno=0, luz=1.0, lados=32)
    cilindro("nucleo", 0.10, 0.02, (0, 0, 1.19), (0.75, 0.98, 1.0), raiz, contorno=0, luz=1.0, lados=16)
    foto(destino, s)


# ── La consola de cada puesto ──────────────────────────────────────────────────────────────────────────────────────
# El arco de los tres paneles, en baldosas desde el emisor del puesto (x a la derecha del puesto, y hacia el robot):
# lo mismo que `ARC` de `desk.ts`, que proyecta los paneles justo encima de estos tres tramos.
ARCO = [(-1.25, 0.25), (-0.45, 0.0), (0.45, 0.0), (1.25, 0.25)]


def puesto(destino):
    """
    La consola de un puesto: un riel bajo en arco (tres tramos, abiertos hacia el robot) con su filo de luz, un poste
    emisor en cada unión y el proyector al medio. Los paneles, el aro del piso y la energía los dibuja el juego, del
    color del estado. El origen del modelo (el emisor) cae en el centro exacto del cuadro: `desk.ts` la ubica por ahí.
    """
    s = R.escena()
    raiz = R.vacio("puesto", (0, 0, R.MIRA_Z))
    oscuro = (0.09, 0.10, 0.19)
    # En el juego «y» va hacia abajo a la izquierda: es −Y de Blender
    pts = [Vector((x, -y, 0)) for x, y in ARCO]
    for a, b in zip(pts, pts[1:]):
        medio = (a + b) / 2
        largo = (b - a).length
        giro = math.atan2(b.y - a.y, b.x - a.x)
        for nombre, medida, z, color, luz in (
            ("zocalo", (largo + 0.06, 0.26, 0.07), 0.035, oscuro, 0.0),
            ("riel", (largo, 0.15, 0.15), 0.135, METAL, 0.0),
            ("filo", (largo - 0.16, 0.05, 0.02), 0.215, CIAN, 1.0),
        ):
            o = R.caja(nombre, medida, (medio.x, medio.y, z), color, raiz, bisel=0.03 if not luz else 0.0, contorno=0 if luz else 0.035, luz=luz)
            o.rotation_euler = (0, 0, giro)
    # Un poste emisor en cada unión (los de las puntas, más bajos), con su punta de luz
    for i, p in enumerate(pts):
        alto = 0.30 if i in (0, 3) else 0.38
        cilindro("poste", 0.085, alto, (p.x, p.y, alto / 2), METAL, raiz, contorno=0.03, lados=10)
        cilindro("anillo", 0.105, 0.05, (p.x, p.y, alto - 0.07), oscuro, raiz, contorno=0.03, lados=10)
        R.esfera("punta", (0.11, 0.11, 0.11), (p.x, p.y, alto + 0.03), CIAN if i in (1, 2) else AMBAR, raiz, contorno=0, luz=1.0)
    # El proyector, al medio del tramo central: una caja baja con su lente hacia arriba y dos lucecitas al frente
    R.caja("proyector", (0.50, 0.36, 0.20), (0, 0, 0.11), METAL, raiz, bisel=0.06)
    cilindro("lente_aro", 0.15, 0.04, (0, 0, 0.225), oscuro, raiz, contorno=0.02, lados=20)
    cilindro("lente", 0.11, 0.03, (0, 0, 0.245), (0.75, 0.98, 1.0), raiz, contorno=0, luz=1.0, lados=20)
    for x in (-0.14, 0.14):
        R.caja("testigo", (0.07, 0.02, 0.035), (x, -0.185, 0.12), AMBAR, raiz, contorno=0, luz=1.0)
    foto(destino, s)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    solo = set(args[args.index("--solo") + 1].split(",")) if "--solo" in args else None
    os.makedirs(R.SALIDA, exist_ok=True)
    os.makedirs(R.TMP, exist_ok=True)
    if not solo or "sofa" in solo:
        sillon(os.path.join(R.SALIDA, "sofa.png"))
        print("· sofa.png", flush=True)
    if not solo or "ventana" in solo:
        ventana(os.path.join(R.SALIDA, "ventana.png"))
        print("· ventana.png", flush=True)
    if not solo or "limpieza" in solo:
        limpieza()
        base_de_carga(os.path.join(R.SALIDA, "limpieza-dock.png"))
        print("· limpieza-dock.png", flush=True)
    if not solo or "carga" in solo:
        carga(os.path.join(R.SALIDA, "carga.png"))
        print("· carga.png", flush=True)
    if not solo or "dron" in solo:
        dron(os.path.join(R.SALIDA, "dron.png"))
        print("· dron.png", flush=True)
    if not solo or "planta" in solo:
        planta(os.path.join(R.SALIDA, "planta.png"))
        print("· planta.png", flush=True)
    if not solo or "ascensor" in solo:
        ascensor(os.path.join(R.SALIDA, "ascensor.png"))
        print("· ascensor.png", flush=True)
    for nombre, hacer in (("puesto", puesto), ("mesa-holo", mesa), ("pared", pared), ("tablero", tablero), ("pantalla", pantalla), ("puerta", puerta)):
        if not solo or nombre.split("-")[0] in solo:
            hacer(os.path.join(R.SALIDA, f"{nombre}.png"))
            print(f"· {nombre}.png", flush=True)
    for a in os.listdir(R.TMP):
        os.remove(os.path.join(R.TMP, a))
    os.rmdir(R.TMP)


if __name__ == "__main__":
    main()
