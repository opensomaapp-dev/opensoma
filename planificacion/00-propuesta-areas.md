# Propuesta: el edificio dividido en áreas

**Estado:** borrador para revisar. No se tocó código.
**Fecha:** 8 de diciembre de 2026.

**Cómo dejar notas:** escribí debajo de cada punto, en la línea que dice `> NOTA:`. Podés tachar, cambiar el orden o
agregar riesgos nuevos al final. Cuando termines avisame y armo el diseño concreto con tus cambios antes de desarrollar.

---

## 0. Decisiones ya tomadas (8 de diciembre de 2026)

Salen de tus notas en este documento y en [el plan 1](01-donde-se-guarda-el-trabajo.md). Donde algo de más abajo
las contradiga, vale esto:

- **Siempre agnóstico:** el diseño no piensa en ningún tipo de empresa.
- **Lo de opensoma (backlog, decisiones, memoria) va siempre en git.** El trabajo va donde el área elija: git, una
  carpeta, un drive, la nube.
- **Lo de opensoma es siempre privado**, solo para la organización: nunca en un repositorio público.
- **El repositorio de opensoma se conecta en el inicio de la app**, antes de crear o abrir un proyecto. El lugar
  del trabajo se elige en la configuración de cada proyecto.
- **La organización define varios repositorios** y cada área o proyecto usa el suyo.
- **Cada área tiene su backlog y no lo comparte con las otras.** El riesgo 5 (pedidos entre áreas) ya no se
  resuelve con un backlog compartido: entre áreas hay solo videollamadas.
- **Un área no toma el trabajo de otra.** Para sumar manos se suma una oficina con el mismo equipo y se le
  comparte el backlog.

---

## 1. La idea

opensoma corre en una empresa real: hay equipos de desarrollo trabajando en proyectos y, al mismo tiempo, equipos de
marketing, legales, operaciones o cualquier otra área, cada uno con sus sesiones en paralelo.

El edificio se divide en **áreas**. Cada área maneja su propio equipo scrum y su propio backlog.

> NOTA: Me parece bien el uso de repositorios, yo le daria la posibilidad a la empresa utilizar su propio repositorio git, git ub, bitbatck, servidor de archvio etc, este punto deberia ser configurable desde oepnsoma de una forma interactiva dandole al usuario todads las posibilidads hasta la posibilidad de usasr sus propios repositorios de las nueble con goog, amazon etc. Que se configure desde oensoma con usuarios, permisos etce. Vasa tener que hacer una investigacion completa y alicarlos.

---

## 2. Qué hay hoy

- El edificio se organiza por **proyecto**: un backlog, un sprint y un equipo scrum por proyecto.
- Cada proyecto es **un repositorio de git**, y las oficinas se encuentran ahí.
- Los permisos son cuatro (mirar, lanzar, aprobar, administrar) y valen para toda la organización.
- Los topes de costo son por ítem y por PC.
- El "área" no existe como concepto. Para desarrollo alcanza, porque un proyecto es un área. Para una empresa con
  marketing, legales u operaciones, no.

> NOTA:

---

## 3. Riesgos y cómo resolverlos

Están ordenados por gravedad. En cada uno digo si lo comprobé en el código o en la documentación, o si es una
deducción mía.

### Riesgo 1 — Las áreas que no son de código no pueden compartir trabajo entre oficinas

Es el más grave. Todo lo compartido (backlog, sprints, memoria, costos) viaja por git. Un proyecto de documentos o
planillas hoy corre sin git y queda encerrado en una PC.

- **Comprobado:** la documentación de varias oficinas lo anota como riesgo sin resolver.
- **Cómo resolverlo:** que opensoma le cree y maneje un repositorio a esos proyectos sin que la persona lo vea.
  Marketing sigue viendo carpetas y documentos.
- **Falta decidir:** dónde vive ese repositorio (un servidor de la empresa, GitHub, otro).

> NOTA:

### Riesgo 2 — No hay áreas: todos ven y tocan todo

Quien tiene permiso de "lanzar" lo tiene sobre el backlog de cualquier área. En un banco, sistemas no puede ver el
backlog de riesgo crediticio.

- **Comprobado:** los permisos son cuatro niveles para toda la organización.
- **Cómo resolverlo:** el área como nivel nuevo entre la organización y el proyecto. Cada área tiene sus proyectos, sus
  personas, sus permisos y su equipo scrum. Los cuatro permisos pasan a darse por área.

> NOTA:

### Riesgo 3 — El dinero y el cupo no se reparten por área

Los topes son por ítem y por PC. Si marketing gasta el cupo del mes de una herramienta, desarrollo se queda parado.
Ya pasó algo parecido dentro de una sola sesión, cuando Kiro llegó a su límite mensual.

- **Comprobado:** los costos y topes existen por ítem y por PC, no por área. El estado de los límites de cada
  herramienta se guarda por PC.
- **Cómo resolverlo:** presupuesto mensual por área, y reserva de cupo por herramienta para que un área no deje sin
  nada a otra.

> NOTA:

### Riesgo 4 — Nada limita cuántas sesiones corren a la vez en una PC

Con varias áreas lanzando en paralelo, la PC se satura, todas las sesiones se vuelven lentas y eso dispara los cortes
por tiempo.

- **Comprobado a medias:** busqué un tope de sesiones simultáneas por PC y no encontré ninguno. No medí cuántas
  aguanta una PC.
- **Cómo resolverlo:** una cola por PC con prioridad por área, que decide el motor.

> NOTA:

### Riesgo 5 — El trabajo entre áreas no tiene camino

Hoy una oficina le pide algo a otra dentro del mismo proyecto. Marketing no puede pedirle una página a desarrollo si
están en proyectos distintos.

- **Comprobado:** los pedidos entre oficinas viven en el tablero de un proyecto.
- **Cómo resolverlo:** extender los pedidos entre oficinas a pedidos entre áreas. El pedido entra como ítem al backlog
  del área que lo recibe y lo prioriza su propio equipo scrum.

> NOTA:

### Riesgo 6 — La revisión está pensada para código

La verificación automática corre un comando, y "arreglo chico" se mide en líneas cambiadas. Para una campaña o un
contrato eso no significa nada.

- **Comprobado:** la regla de arreglo chico cuenta líneas de un diff.
- **Cómo resolverlo:** que cada equipo declare cómo se comprueba su trabajo, y medir el tamaño de un arreglo por
  archivos tocados cuando no es código.

> NOTA:

### Riesgo 7 — Los datos sensibles de un área llegan a herramientas que esa área no aprobó

Para un banco puede ser el más importante. Hoy cualquier rol usa cualquier herramienta instalada, y el respaldo pasa
el paso a otra herramienta automáticamente.

- **Deducción mía:** no encontré una lista de herramientas permitidas por proyecto ni por organización; no lo revisé
  a fondo.
- **Cómo resolverlo:** lista de herramientas permitidas por área, que el respaldo respete. Si no queda ninguna
  permitida, la sesión espera y le pregunta a la persona.

> NOTA:

### Riesgo 8 — La auditoría no separa por área

Existe, pero es por proyecto. Un banco va a pedir "todo lo que hizo el área X este mes, quién lo aprobó y con qué
herramienta".

- **Cómo resolverlo:** sale casi solo una vez que el área existe (riesgo 2).

> NOTA:

### Riesgo 9 — Nada de varias oficinas se probó con equipos reales

Las pruebas son automáticas. La documentación lista como pendiente: tres PCs reales en el mismo proyecto, cerrar un
sprint entre dos PCs, dos PCs cerrando a la vez, conflictos reales al integrar, una sesión real del equipo scrum de
punta a punta, y una organización con dos cuentas.

- **Cómo resolverlo:** no se arregla con código. Hace falta una prueba con dos o tres PCs antes de mostrarlo.

> NOTA:

### Riesgos que quieras agregar

> NOTA:

---

## 4. Cómo quedaría, pensado como empresa

```
Organización (la empresa)
 └─ Área (sistemas, marketing, riesgo…)
     ├─ sus personas y permisos
     ├─ su presupuesto y sus herramientas permitidas
     ├─ su equipo scrum
     └─ Proyectos
         └─ backlog → sprints → ítems → sesiones (en las oficinas del área)
```

El edificio se divide en áreas, y cada piso pertenece a una. Dentro de un área todo sigue como hoy.

> NOTA:

---

## 5. Preguntas que necesito que contestes

1. **¿Una PC (un piso) pertenece a una sola área o puede trabajar para varias?**
   > NOTA:
2. **¿El backlog es por área o por proyecto dentro del área?** Hoy es por proyecto. Un área con varios proyectos podría
   tener un backlog por proyecto (como hoy) o uno solo para toda el área.
   > NOTA:
3. **¿Una persona puede estar en más de un área?** Y con permisos distintos en cada una.
   > NOTA:
4. **¿Quién crea las áreas y reparte el presupuesto?** ¿Solo quien administra la organización, o cada área tiene su
   responsable?
   > NOTA:
5. **Una sola PC, sin organización: ¿ve áreas?** Mi propuesta es que no, igual que hoy no ve backlog ni sprints.
   > NOTA:
6. **Para la demo al banco, ¿qué tienen que ver funcionando sí o sí?**
   > NOTA:

---

## 6. Orden que propongo

1. **Riesgo 9**: una prueba real con dos PCs de lo que ya existe. Si eso falla, las áreas se construyen sobre algo que
   no anda.
2. **Riesgos 2 y 8**: el área como nivel, con permisos y auditoría. Es la base de todo lo demás.
3. **Riesgos 3, 4 y 7**: presupuesto, cola y herramientas por área. Son lo que un banco va a preguntar primero.
4. **Riesgo 1**: proyectos sin código compartidos. Es lo que habilita marketing y el resto.
5. **Riesgos 5 y 6**: pedidos entre áreas y revisión para trabajo que no es código.

> NOTA:

---

## 7. Lo que no entra en esta propuesta

- Facturación por área.
- Dónde corre el puente de una empresa (hoy es una pregunta abierta de la documentación de varias oficinas).
- Sprints con fecha fija.

> NOTA:
