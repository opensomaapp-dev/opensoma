"""
Las personas **en una videollamada**: el busto de frente, mirando a la cámara, con auriculares y micrófono puestos.
Es el mismo maniquí que se viste de `persona.py` (las mismas siluetas, la misma ropa y los mismos peinados, con sus
colores marcadores: el juego les pone los colores elegidos), pero sacado como lo muestra una cámara de reunión: de
frente, de los hombros para arriba y en grande. En la oficina el muñequito se ve de costado y mide unos 60 píxeles:
agrandado para la ventanita de la llamada queda borroso y de perfil.

Los **auriculares** van modelados sobre la cabeza (una vincha por encima del pelo, una orejera en cada oreja y el
micrófono que baja hasta la boca), en grises sin color: el juego no los tiñe.

Salen dos clases de tiras, como en `persona.py`:
- `llamada-<cuerpo>-<arriba>-fila-N.png`: el busto vestido, con los auriculares, sin pelo.
- `llamada-pelo-<peinado>-fila-N.png`: solo el pelo, ya recortado por lo que lo tapa (la vincha y las orejeras).

Filas (4 cuadros cada una): 1 escucha (respira, ladea la cabeza, parpadea, asiente) · 2 habla (abre la boca y mueve
las manos) · 3 saluda (la mano levantada, de un lado al otro).

Uso (desde `panel/`):  blender --background --python src/lib/office/art/blender/llamada.py
  (`-- --solo a-saco,pelo-corto` para algunas). Después: `node src/lib/office/art/call.mjs` arma `atlas-llamada.ts`.
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import persona as P  # noqa: E402  (el maniquí que se viste)
import robot as R  # noqa: E402  (las piezas y los materiales)

SALIDA = os.path.join(AQUI, "raw-llamada")
TMP = os.path.join(AQUI, "tmp-llamada")
# El cuadro: 4:3, como una cámara. Se saca al doble de lo que va al juego (384 × 288)
ANCHO, ALTO = 768, 576
ANCHO_VISTA = 1.5  # unidades de Blender que entran a lo ancho (los hombros y una mano que gesticula)
MIRA_Z = 2.0  # altura a la que apunta la cámara: entre el mentón y los ojos

# Los auriculares: grises sin color (el juego solo cambia lo que tiene color)
OSCURO = (0.17, 0.18, 0.21)
MEDIO = (0.30, 0.31, 0.35)
CLARO = (0.80, 0.81, 0.84)

g = math.radians


def arco(nombre, radio, grosor, pos, color, padre, desde=-6, hasta=186, ancho=1.9):
    """Un tubo que sigue un arco parado (en el plano XZ): la vincha. `ancho`: cuánto más ancho que alto es."""
    me = bpy.data.meshes.new(nombre)
    bm = bmesh.new()
    n, m = 30, 10
    aros = []
    for i in range(n + 1):
        a = g(desde + (hasta - desde) * i / n)
        aro = []
        for j in range(m):
            b = 2 * math.pi * j / m
            r = radio + grosor * math.cos(b)
            aro.append(bm.verts.new((r * math.cos(a), grosor * ancho * math.sin(b), r * math.sin(a))))
        aros.append(aro)
    for i in range(n):
        for j in range(m):
            bm.faces.new((aros[i][j], aros[i][(j + 1) % m], aros[i + 1][(j + 1) % m], aros[i + 1][j]))
    bm.faces.new(aros[0])
    bm.faces.new(aros[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nombre, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = pos
    return R.terminar(ob, color, padre, contorno=0)


def barra(nombre, p0, p1, radio, color, padre):
    """Un cilindro fino de un punto a otro: los tramos del micrófono."""
    a, b = Vector(p0), Vector(p1)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=radio, depth=(b - a).length, location=(a + b) / 2)
    ob = bpy.context.object
    ob.name = nombre
    ob.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler()
    return R.terminar(ob, color, padre, contorno=0)


def auriculares(persona):
    """La vincha (por encima del pelo), las dos orejeras y el micrófono, colgados de la cabeza. Devuelve sus piezas."""
    h = persona.cabeza
    piezas = [arco("vincha", 0.315, 0.022, (0, 0.035, 0.0), OSCURO, h)]
    # (la almohadilla de arriba de la vincha)
    piezas.append(arco("almohadilla", 0.318, 0.028, (0, 0.035, 0.0), MEDIO, h, desde=62, hasta=118, ancho=2.1))
    for x in (-1, 1):
        piezas.append(R.esfera("orejera", (0.12, 0.20, 0.25), (x * 0.265, 0.02, -0.035), OSCURO, h, contorno=0))
        piezas.append(R.esfera("tapa", (0.07, 0.15, 0.19), (x * 0.305, 0.02, -0.035), MEDIO, h, contorno=0))
        piezas.append(R.esfera("aro", (0.03, 0.08, 0.10), (x * 0.335, 0.02, -0.035), CLARO, h, contorno=0))
    # El micrófono: sale de la orejera de la izquierda de la imagen (−X), baja por la mejilla y llega a la boca
    codo = (-0.245, -0.165, -0.165)
    punta = (-0.085, -0.262, -0.150)
    piezas.append(barra("brazo_mic_1", (-0.275, -0.03, -0.115), codo, 0.012, OSCURO, h))
    piezas.append(barra("brazo_mic_2", codo, punta, 0.012, OSCURO, h))
    piezas.append(R.esfera("codo_mic", (0.03, 0.03, 0.03), codo, OSCURO, h, contorno=0))
    piezas.append(R.esfera("mic", (0.075, 0.05, 0.055), punta, MEDIO, h, contorno=0))
    return piezas


def caras_de_llamada(persona, cuerpo):
    """Las caras que hacen falta de cerca: hablando (la boca abierta, de dos tamaños) y parpadeando (con su boca)."""
    h = persona.cabeza
    alto_ojo = 0.10 if cuerpo == "a" else 0.12

    def ojos(padre):
        for x in (-0.09, 0.09):
            R.esfera("ojo", (0.07, 0.04, alto_ojo), (x, -0.215, 0.0), P.OJO, padre, luz=1.0)

    for nombre, boca in (("habla", (0.085, 0.03, 0.075)), ("habla_poco", (0.07, 0.03, 0.04))):
        cara = R.vacio(nombre, padre=h)
        ojos(cara)
        R.esfera("boca_abierta", boca, (0, -0.212, -0.115), P.BOCA, cara, luz=1.0)
        persona.caras[nombre] = cara
    # Sonríe con los ojos abiertos (la «feliz» del juego los cierra: de cerca, saludando, parece dormida)
    sonrie = R.vacio("sonrie", padre=h)
    ojos(sonrie)
    R.esfera("sonrisa", (0.12, 0.03, 0.07), (0, -0.21, -0.105), P.BOCA, sonrie, luz=1.0)
    R.esfera("tapa_sonrisa", (0.14, 0.035, 0.06), (0, -0.212, -0.075), P.PIEL, sonrie, contorno=0)
    persona.caras["sonrie"] = sonrie
    parpadea = R.vacio("parpadea", padre=h)
    for x in (-0.09, 0.09):
        R.caja("ojo_cerrado", (0.08, 0.02, 0.02), (x, -0.22, -0.01), P.OJO, parpadea, luz=1.0)
    R.caja("boca", (0.07, 0.02, 0.02), (0, -0.215, -0.11), P.BOCA, parpadea, luz=1.0)
    persona.caras["parpadea"] = parpadea
    # El brillo de los ojos (en todas las caras con los ojos abiertos): de cerca les da vida
    for nombre in ("normal", "habla", "habla_poco", "sonrie"):
        for x in (-0.09, 0.09):
            R.esfera("brillo", (0.022, 0.012, 0.028), (x + 0.014, -0.238, 0.022), P.BLANCO, persona.caras[nombre], luz=1.0)


def filas():
    f = {}
    # 1 · Escucha: respira, ladea apenas la cabeza, parpadea y asiente
    f[1] = [
        dict(),
        dict(cara="sonrie", sube=0.006, cabeza_ladea=3),
        dict(cara="parpadea", sube=0.008),
        dict(cabeza_baja=5, cabeza_ladea=-2),
    ]
    # 2 · Habla: abre la boca y mueve las manos (una, la otra, las dos), con la cabeza que acompaña
    f[2] = [
        dict(cara="habla", brazo_der=(56, 36, 98), cabeza_ladea=3),
        dict(cara="habla_poco", brazo_der=(64, 34, 100), brazo_izq=(40, 14, 96), cabeza_ladea=-2, sube=0.006),
        dict(cara="habla", brazo_izq=(58, 26, 112), cabeza_ladea=-4),
        dict(cara="sonrie", brazo_der=(46, 12, 118), brazo_izq=(46, 12, 118), sube=0.008),
    ]
    # 3 · Saluda: la mano levantada al costado de la cabeza, de un lado al otro, sonriendo
    f[3] = [
        dict(cara="sonrie", brazo_izq=(10, 118, 96), cabeza_ladea=4),
        dict(cara="sonrie", brazo_izq=(10, 128, 70), cabeza_ladea=5, sube=0.006),
        dict(cara="habla_poco", brazo_izq=(10, 118, 96), cabeza_ladea=4),
        dict(cara="sonrie", brazo_izq=(10, 110, 116), cabeza_ladea=2),
    ]
    return f


def escena():
    s = R.escena()
    s.render.resolution_x = ANCHO
    s.render.resolution_y = ALTO
    cam = s.camera
    cam.data.ortho_scale = ANCHO_VISTA
    # De frente (la persona mira hacia −Y), apenas desde arriba, como una cámara sobre el monitor
    mira = Vector((0, 0, MIRA_Z))
    cam.location = mira + Vector((0, -12, 0.85))
    cam.rotation_euler = (mira - cam.location).to_track_quat("-Z", "Y").to_euler()
    # Una luz de frente (la de la pantalla): sin ella, la mitad de abajo de la cara queda en sombra
    luz = bpy.data.objects.new("frente", bpy.data.lights.new("frente", "SUN"))
    luz.data.energy = 0.85
    luz.data.use_shadow = False
    s.collection.objects.link(luz)
    luz.rotation_euler = (-Vector((0, -1, 0.35))).to_track_quat("-Z", "Y").to_euler()
    try:
        s.eevee.taa_render_samples = 32
    except Exception:
        pass
    return s


def sacar(nombre, persona, s, extras, solo_pelo=False):
    if solo_pelo:
        # Solo el pelo: lo demás (la cara, los auriculares) no se ve, pero lo tapa
        for o in persona.partes():
            o.is_holdout = o not in persona.pelo
    for fila, cuadros in sorted(filas().items()):
        archivos = []
        for i, p in enumerate(cuadros):
            persona.pose(**p)
            if solo_pelo:
                for ob in persona.caras.values():
                    for o in [ob, *ob.children_recursive]:
                        o.hide_render = True
            s.render.filepath = os.path.join(TMP, f"{nombre}-f{fila}-{i}.png")
            bpy.ops.render.render(write_still=True)
            archivos.append(s.render.filepath)
        P.tira(archivos, os.path.join(SALIDA, f"{nombre}-fila-{fila}.png"))
    print(f"· {nombre}", flush=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    solo = set(args[args.index("--solo") + 1].split(",")) if "--solo" in args else None
    os.makedirs(SALIDA, exist_ok=True)
    os.makedirs(TMP, exist_ok=True)
    # (`tira` de persona.py arma la tira con la medida de su cuadro: acá, la de la cámara)
    P.ANCHO, P.ALTO = ANCHO, ALTO
    for cuerpo in P.CUERPOS:
        for arriba in P.ARRIBAS:
            clave = f"{cuerpo}-{arriba}"
            if solo and clave not in solo:
                continue
            s = escena()
            persona = P.Persona(cuerpo, arriba, "pantalon")
            caras_de_llamada(persona, cuerpo)
            sacar(f"llamada-{clave}", persona, s, auriculares(persona))
    for pelo in P.PELOS:
        if solo and f"pelo-{pelo}" not in solo:
            continue
        s = escena()
        persona = P.Persona("a", "camisa", "pantalon", pelo)
        caras_de_llamada(persona, "a")
        sacar(f"llamada-pelo-{pelo}", persona, s, auriculares(persona), solo_pelo=True)
    with open(os.path.join(SALIDA, "llamada.json"), "w", encoding="utf-8") as f:
        json.dump(
            {
                "celda": [ANCHO // 2, ALTO // 2],
                "filas": {"escucha": 0, "habla": 1, "saluda": 2},
                "cuerpos": list(P.CUERPOS),
                "arribas": list(P.ARRIBAS),
                "pelos": list(P.PELOS),
                "marcadores": {"piel": P.PIEL, "pelo": P.PELO, "arriba": P.ARRIBA, "abajo": P.ABAJO, "calzado": P.CALZADO},
                "hecho_con": "art/blender/llamada.py",
            },
            f,
        )
    for a in os.listdir(TMP):
        os.remove(os.path.join(TMP, a))
    os.rmdir(TMP)


if __name__ == "__main__":
    main()
