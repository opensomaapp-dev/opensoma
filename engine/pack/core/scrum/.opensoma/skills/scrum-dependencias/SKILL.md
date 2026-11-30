---
name: scrum-dependencias
description: Encontrar las dependencias reales entre los ítems de un backlog, escribir el acuerdo de cada una como un archivo, armar los sprints que salen de ellas y comprobar que cada criterio de aceptación se pueda cumplir con lo que el ítem tiene.
license: MIT
compatibility: claude-code, codex, cursor, copilot, opencode, kiro
---

# Dependencias, acuerdos y sprints

Las dependencias deciden qué se puede hacer hoy y en paralelo. Una que **falta** hace que una oficina arranque sin lo
que necesita; una que **sobra** hace esperar un sprint entero sin motivo. Las dos cuestan caro.

## 1. Qué usa cada ítem

Por cada ítem, hacé la lista de **lo que usa y no produce él mismo**. Preguntas que sirven en cualquier rubro:

- ¿Qué **datos o información** necesita que otro ítem junta, define o carga?
- ¿Qué **definición o decisión** necesita ya tomada (un formato, una regla, un criterio, una plantilla, una interfaz)?
- ¿Qué **pieza hecha** necesita para apoyarse (una base, un componente, un documento aprobado, un entorno)?
- ¿Quién **identifica o autoriza** a quien lo usa (cuentas, permisos, firmas, aprobaciones), y qué ítem deja eso?
- ¿Sus **criterios de aceptación** se pueden comprobar sin algo de otro ítem?

Lo que diga la fuente («depende de…») es el punto de partida. Igual se hace la lista: las fuentes suelen nombrar la
dependencia obvia y olvidar la que cruza de un área a otra.

## 2. Quién lo deja hecho

Por cada cosa de la lista:

| Lo deja… | Entonces… |
|----------|-----------|
| Otro ítem del backlog | Es una **dependencia**: su clave va en `depende_de` |
| Algo que ya existe en el proyecto | No es dependencia: va en «Datos de entrada», con dónde está |
| Nadie | Falta un ítem, o es un dato que hay que preguntar: es del Product Owner |

## 3. El acuerdo de cada dependencia

Cada dependencia tiene su **acuerdo**: lo que un ítem le deja escrito al otro. Es un archivo del proyecto, con su
ruta, y queda nombrado en la `entrega` del ítem que lo produce y en los «Datos de entrada» del que lo usa.

Un buen acuerdo dice qué es, con qué forma y con un ejemplo, de modo que quien lo usa pueda trabajar sin ver cómo se
hizo.

## 4. Las que sobran

Antes de dejar una dependencia, preguntate: **¿alcanza con el acuerdo, o hace falta el ítem entero?** Si con el
acuerdo ya escrito el otro puede trabajar, se puede sacar el acuerdo a un ítem chico y propio que cierre antes, y los
dos trabajan en paralelo. Esa decisión es del Product Owner.

## 5. Los sprints que salen

No se numeran a mano. Se arman así:

1. **Sprint 1**: los ítems con `depende_de` vacío.
2. **Sprint n**: los ítems cuyas dependencias están todas en sprints anteriores, y al menos una en el n−1.
3. Si queda algún ítem sin ubicar, hay un círculo.

Mirá lo que salió:

- **Un objetivo por sprint**, que diga algo que se pueda mostrar o usar al cerrar. Si no podés escribirlo, ese sprint
  junta cosas que no tienen que ver.
- **El sprint 1 con trabajo para más de una oficina.** Si tiene un solo ítem, casi siempre sobra una dependencia.
- **Ningún sprint con un solo ítem** mientras otros esperan sin necesidad.
- **Lo de más valor, lo antes posible**: que no quede al final solo por una dependencia que se podía cortar.

## 6. Cada criterio, con lo que el ítem tiene

Por cada criterio de aceptación: ¿se puede contestar sí o no usando **solo** lo que entrega este ítem y lo que ya
entregaron los ítems de los que depende?

- Si necesita algo de un ítem del **mismo sprint** o de uno **posterior**: o falta la dependencia (y el ítem pasa a
  un sprint después), o el criterio está en el ítem equivocado y va en el otro, o se reescribe para comprobarlo con
  lo propio.
- Un ítem que solo se puede dar por terminado «cuando esté todo junto» no está bien cortado.

## Quién hace qué con lo que encuentra

- **Product Owner**: escribe y corrige `depende_de`, parte o junta ítems, y los objetivos.
- **Analista**: escribe el acuerdo en la entrega y en los datos de entrada, y reescribe un criterio para que se
  compruebe con lo propio. Una dependencia que falta o sobra se la **devuelve** al Product Owner.
- **Scrum Master**: lo revisa todo y devuelve lo que no cierra a quien le toca.

## Checklist

- [ ] Por cada ítem está la lista de lo que usa, y cada cosa tiene quién la deja
- [ ] Cada dependencia tiene su acuerdo con ruta de archivo, en los dos ítems
- [ ] No hay círculos ni dos ítems que se necesiten mutuamente
- [ ] Hay exactamente un objetivo por cada sprint que sale
- [ ] Ningún criterio necesita algo de un ítem del mismo sprint o de uno posterior
