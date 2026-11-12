# opensoma

opensoma pone a trabajar un **equipo de agentes de IA** sobre tus proyectos: un analista, un tech lead, varios
desarrolladores, un tester, un revisor, quien entrega… Cada rol trabaja con la herramienta de IA que elijas (Claude
Code, Codex, Cursor, OpenCode, Kiro, Copilot y más, o modelos locales con Ollama). opensoma no llama a modelos: arma
el equipo para cada herramienta y coordina el trabajo. Vos das la orden, aprobás donde lo pediste y respondés lo que
el equipo te consulta.

Sirve para cualquier área: software, legal, marketing, contenidos. El equipo se arma a mano o **con IA**, a partir de
lo que contás de tu empresa y del proceso.

## Las apps

| App | Para qué |
|-----|----------|
| **opensoma Studio** (Windows y Linux) | Todo: abrir proyectos, armar equipos, lanzar sesiones, seguirlas en vivo (o como robots en la **Oficina**), aprobar, responder, revisar el código, ver el consumo de IA |
| **La app del celular** (Android) | Seguir las sesiones desde cualquier lado, aprobar, responder consultas, chatear con un agente y dar órdenes nuevas. Se conecta a tus PCs por el puente de opensoma |

Desde Studio también se ven las sesiones de tus **otras PCs** (los «pisos» de la Oficina), si entraron con la misma
cuenta.

## Empezar

- **Instalar y la primera prueba, paso a paso:** [docs/es/guia/README.md](docs/es/guia/README.md).
- **Toda la documentación:** [docs/es/README.md](docs/es/README.md) (in English: [docs/en/README.md](docs/en/README.md)).

## Cómo se trabaja

1. **Abrí un proyecto** en Studio (una carpeta, mejor con git). La primera vez lo prepara.
2. **Armá el equipo:** importá un pack (Proyecto → Packs), armalo a mano (Equipos → Armar equipo) o **con IA**
   (Equipos → Armar con IA).
3. **Dale una orden** (Sesiones → Nueva sesión): qué hay que hacer y, si hay, la especificación (un link de Notion, un
   archivo o un texto).
4. **El equipo trabaja solo:** planifica, crea las tareas, las hace en paralelo, se consulta entre roles, revisa, corre
   las pruebas en cada integración y entrega. Vos aprobás donde lo pediste y respondés sus consultas, desde la PC o el
   celular.

Si una herramienta se queda sin uso, el trabajo sigue con otra; si una sesión se frena, la app dice por qué y cómo
destrabarla.

## Para desarrollar opensoma

| Carpeta | Qué es |
|---------|--------|
| `engine/` | El motor (equipos, sesiones, tablero, biblioteca, arquitecto) y su ejecutor interno |
| `panel/` | La interfaz de Studio (Next.js) |
| `desktop/` | opensoma Studio (Electron) y sus instaladores |
| `mobile/app/` | La app del celular (Expo) |
| `mobile/bridge/` | El puente entre el celular, las PCs y Studio (Cloudflare Worker) |
| `docs/` | La documentación, en castellano (`docs/es/`) e inglés (`docs/en/`) |

- **Compilar y levantar todo:** [docs/es/desarrollo/compilar-y-levantar.md](docs/es/desarrollo/compilar-y-levantar.md).
- **Los instaladores:** [Windows](docs/es/escritorio/instalador-windows.md) y [Linux](docs/es/escritorio/instalador-linux.md).
- **La arquitectura y el código:** [docs/es/arquitectura/](docs/es/arquitectura/README.md).
- **Para agentes de IA que trabajan en este repositorio:** [AGENTS.md](AGENTS.md).

```bash
npm run install:all     # las dependencias de cada parte
npm run build:panel     # compila la interfaz
npm run desktop         # abre opensoma Studio desde el código
npm test                # las pruebas
```
