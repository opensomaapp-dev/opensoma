# 5. El equipo backend (pack java-v8.4)

El pack `java-v8.4.zip` trae las **skills** y **rules** para microservicios Java / Spring Boot / Maven y **tres
equipos armados** que reparten el trabajo según lo que cuesta cada herramienta:

- **`backend-java`** (se instala por defecto): **sin modelos locales** y sin Kiro. Anda en cualquier PC con las
  herramientas instaladas: no necesita Ollama ni placa de video.
- **`backend-java-kiro`** (opcional): analista, arquitecto y documentador con **Kiro** (sus créditos gratis).
- **`backend-java-local`** (opcional): DevOps y documentador trabajan con **modelos locales** (Ollama). Solo si
  tenés una PC que los corra bien (documento 4).

Las variantes se suman desde **Equipos → Equipos de tus packs → Instalar** y se eligen al crear la sesión (o se
dejan como el equipo por defecto).

## 5.1 Cómo trabaja el equipo

```
                 PLANIFICACIÓN                          POR CADA TAREA                       CIERRE                     ENTREGA
 analista ──► arquitecto ──► tech-lead ──► dev-backend ×2 ──► tester ──► reviewer       devops ──► documentador     pr-publisher ──► pr-reviewer
 (Cursor)     (Cursor)       (Codex)       (Claude Code)      (Codex)    (Cursor)        (Codex)    (OpenCode)       (Claude Code)    (Copilot)
    │                                            ▲                           │
    └─ te pide aprobación                         └──── si hay que corregir ──┘
```

1. **Planificación:** el analista lee la especificación (Notion) y escribe los requisitos; el arquitecto define
   la estructura; el tech lead parte el trabajo en tareas chicas en el tablero.
2. **Por cada tarea:** un dev la programa (hay dos trabajando a la vez, cada uno en su copia), el tester escribe
   y corre los tests, el reviewer revisa. Si encuentra problemas, vuelve al dev con la lista numerada.
   Después de integrar cada tarea se corre `mvn -q -B test`: si falla, vuelve al dev con el error.
3. **Cierre:** el DevOps escribe Dockerfile, compose y CI. El documentador deja el `README.md`, Swagger con
   ejemplos en cada endpoint (y `delivery/openapi/openapi.json` y `.yaml`), la colección de **Postman** con su
   entorno, la colección de **Bruno** y `delivery/` (uso de la API, arquitectura y manual de QA).
4. **Entrega:** el pr-publisher publica la rama y abre el **pull request** en GitHub; el pr-reviewer lo revisa ahí
   y pide cambios si hace falta.
5. Al final opensoma deja el informe **`ENTREGA.md`** (en `.opensoma\runs\<id>\`) con el resumen de lo hecho.

Si un agente tiene una duda, le pregunta a otro (por ejemplo, el dev al arquitecto) y sigue con la respuesta.

## 5.2 Quién usa qué, y por qué (`backend-java`)

| Agente | Herramienta | Modelo | Costo | Por qué ahí | Si se agota, sigue en |
|---|---|---|---|---|---|
| **analista** | Cursor | auto | 🟢 Sin costo para vos | Lee la especificación y escribe requisitos: pocos pasos | Claude Code → Codex → Copilot |
| **arquitecto** | Cursor | auto | 🟢 Sin costo para vos | Igual que el analista | Claude Code → Codex → Copilot |
| **tech-lead** | Codex | el de Codex | 🔵 Pago | Planifica bien y deja el plan de Claude libre para programar | Claude Code → Cursor → Copilot |
| **dev-backend ×2** | Claude Code | el de Claude | 🔵 Pago | Es el que más trabaja y donde más importa la calidad del código | Codex → Cursor → Copilot |
| **tester** | Codex | el de Codex | 🔵 Pago | Escribe y corre tests; un plan distinto al de los devs reparte el uso | Claude Code → Cursor → Copilot |
| **reviewer** | Cursor | auto | 🟢 Sin costo para vos | Solo lee y opina (pocos tokens); revisa con otro modelo que el que escribió | Codex → Claude Code → Copilot |
| **devops** | Codex | el de Codex | 🔵 Pago | Escribe Dockerfile, compose y CI y prueba los comandos | Claude Code → Cursor → Copilot |
| **documentador** | OpenCode | un modelo gratis de OpenRouter | 🟢 Gratis | README, Swagger con ejemplos y `openapi.json`, colecciones Postman y Bruno: 1 o 2 pasos por corrida | Cursor → Codex → Copilot |
| **pr-publisher** | Claude Code | el de Claude | 🔵 Pago | Publica la rama y abre el PR (en Windows, el sandbox de Codex no deja que git use tus credenciales para el push) | Cursor → Copilot → Codex |
| **pr-reviewer** | GitHub Copilot | auto | 🟢 Gratis | Revisa el PR en GitHub con otro modelo | Cursor → Codex → Claude Code |

**Leyenda:** 🔵 Pago = consume tu plan de USD 20 · 🟢 Gratis = plan gratis o pagado por otro.

### Variante `backend-java-local` (opcional, con modelos locales)

Igual que la anterior, salvo DevOps y documentador:

| Agente | Herramienta | Modelo (ejemplo) | Costo | Si el modelo local no logra terminar |
|---|---|---|---|---|
| **devops** | OpenCode | `ollama/qwen2.5-coder:7b` | 🟣 Local | sigue en Codex |
| **documentador** | OpenCode | `ollama/qwen3:8b` | 🟣 Local | sigue en Codex |

🟣 Local = corre en tu PC: gratis y privado. Los modelos son de ejemplo: elegí los que entren en tu PC
(documento 4). Un modelo local no se agota, pero puede no poder con una parte (falla, o termina sin contestar
con la línea `RESULTADO`): ahí el paso pasa a Codex y lo ves en la actividad en vivo. Si preferís que no gaste
nada, sacale el respaldo en el panel: el paso se reintenta con el modelo local.

**Cuánto se gasta:** una corrida mediana (un servicio con 6 a 10 tareas) puede usar todo el límite de
5 horas de Claude Pro en los devs y una porción del de Codex (tech lead, tester y DevOps). Analista, arquitecto,
reviewer, documentador y revisor del PR van en planes gratis (Cursor auto, OpenRouter, Copilot). Con la variante
`backend-java-kiro`, analista, arquitecto y documentador gastan 2 a 5 créditos de Kiro por corrida. Con la variante local, DevOps y documentador no gastan nada. Si Claude llega a su límite, los devs siguen en Codex y después en Cursor,
sin perder trabajo.

## 5.3 Qué skills y rules recibe cada agente

| Agente (base) | Skills | Rules |
|---|---|---|
| analista (`functional-analyst`) | functional-analyst-specs | core, clarifying-questions, java-project-identity, stack |
| arquitecto (`planner`) | backend-java-architect, java-microservices, java-spring-development, backend-java-scaffold, api-versioning, error-contract | core, architecture, stack, java-project-identity |
| tech-lead (`tech-lead`) | tech-lead-backlog, backend-java-architect, java-microservices | core, board-coverage, clarifying-questions, architecture, stack, quality-gates, java-project-identity |
| dev-backend (`feature-executor`) | backend-java-feature, java-spring-development, java-maven, maven-dependency-hygiene, java-best-practices, java-code-style, backend-java-scaffold, api-versioning, error-contract | core, architecture, stack, code-quality, quality-gates, java-project-identity |
| tester (`test-generator`) | backend-java-test, java-testing, maven-dependency-hygiene, java-best-practices, java-code-style, api-versioning, error-contract | core, quality-gates, code-quality, stack |
| reviewer (`code-reviewer`) | backend-java-review, java-code-review, java-security-owasp, maven-dependency-hygiene, java-best-practices, java-code-style, api-versioning, error-contract | core, architecture, code-quality, quality-gates, stack |
| devops (`devops-engineer`) | backend-java-devops, docker-support, java-docker, java-maven, maven-dependency-hygiene | core, devops, stack, quality-gates, java-project-identity |
| documentador (`documenter`) | backend-java-document, api-openapi-docs, api-collections, maven-dependency-hygiene, java-best-practices, java-code-style, api-versioning, error-contract | core, documentation, architecture, stack, java-project-identity |
| pr-publisher (`pr-publisher`) | github-pr-publish | core, pr-safety, pr-workflow, pr-base-branch, pr-output-format |
| pr-reviewer (`pr-code-reviewer`) | github-pr-review, java-security-owasp, java-best-practices, java-code-style, error-contract, api-versioning, maven-dependency-hygiene, docker-support | core, pr-review-scope, pr-review-workflow, pr-review-verdict, pr-review-output-format, architecture, stack |

Las especificaciones son las nativas de opensoma (`specs/`, con `spec_write` y `spec_read`) y el tablero, el MCP
`opensoma`.

## 5.4 Otras combinaciones (para probar)

Todo se cambia desde el panel (**Equipo → Armar equipo**) sin tocar archivos. Algunas variantes:

| Variante | Qué cambiar | Cuándo conviene |
|---|---|---|
| **Con modelos locales** | equipo `backend-java-local` | Si tenés una PC que los corra (documento 4) |
| **Más calidad local** | en la variante local: documentador → un modelo más grande | Si la documentación queda corta y tu PC lo banca |
| **Sin Codex** | tech-lead y tester → Claude Code | Si todavía no tenés ChatGPT Plus (Claude se agota antes) |
| **Con Kiro** | equipo `backend-java-kiro` | Si tenés los créditos gratis de Kiro y querés liberar Cursor |
| **Documentador pago** | documentador → Codex | Si el modelo gratis de OpenRouter no alcanza o no tenés crédito ahí |

## 5.5 El archivo del equipo

Al instalar el pack, el equipo queda en `team.yaml` (en la carpeta del proyecto). En la variante local, la
parte de los modelos locales es así:

```yaml
ollama:
  url: http://localhost:11434     # Ollama en esta PC
  model: qwen3:8b

roles:
  devops:
    tool: opencode
    model: ollama/qwen2.5-coder:7b
    fallback: [codex]      # solo si el modelo local no logra terminar su parte
  documentador:
    tool: opencode
    model: ollama/qwen3:8b
    fallback: [codex]
```

Y un respaldo explícito, por ejemplo el de los devs:

```yaml
  dev-backend:
    tool: claude-code
    fallback: [codex, cursor]
```

## 5.6 Qué queda en cada herramienta

opensoma genera para cada herramienta **solo los agentes del equipo** que trabajan en ella (`team-<rol>`):

| Herramienta | Agentes del equipo backend | Dónde |
|---|---|---|
| Cursor | analista, arquitecto, reviewer (y los que lo usan de respaldo) | `.cursor/agents/` |
| Codex | tech-lead, tester, devops (y los que lo usan de respaldo) | `.codex/agents/` |
| Claude Code | dev-backend, pr-publisher (y los que lo usan de respaldo) | `.claude/agents/` |
| OpenCode | documentador (y en la variante local, devops) | `.opencode/agents/team-*.md` |
| GitHub Copilot | pr-reviewer (y los que lo usan de respaldo) | `.github/agents/` |
| Kiro | solo en `backend-java-kiro`: analista, arquitecto, documentador | `.kiro/agents/` |

Cada carpeta aparece **solo si algún agente del equipo trabaja con esa herramienta** (o la usa de respaldo y
está instalada en tu PC). Con el equipo `backend-java` no hay `.kiro/`: ningún rol usa Kiro.

La **biblioteca de opensoma** está en `.opensoma/library/`: las plantillas de agentes del framework, todas las
skills y rules (del framework y de los packs) y los equipos que traen los packs. De ahí se arma cada agente, y a
cada herramienta se le copian **solo las skills de sus roles**. No es de ninguna herramienta y no va al
repositorio.

> Proyectos de versiones anteriores tenían esa biblioteca en `.opencode/`. opensoma la mueve sola a
> `.opensoma/library/` la próxima vez que abras el proyecto en opensoma, importes un pack o se compile el equipo.
>
> Lo mismo con la carpeta `packs/` que quedaba en la raíz del proyecto (la copia de cada pack que guardaba el panel):
> ahora va en `.opensoma/packs/` y se muda sola la próxima vez que abrís el proyecto en opensoma (Proyecto → Packs) o
> importás un pack. Si en `packs/` tenías algo propio que no es un pack de opensoma, queda donde está.

## 5.7 Plantillas

Las **plantillas** son archivos base con placeholders `{{NOMBRE}}` (un `pom.xml`, un Dockerfile, una clase…) que los
agentes usan para no empezar de cero: leen la plantilla, reemplazan cada placeholder con los datos del proyecto
(`project.yaml`, `pom.xml`) y la adaptan. El pack `java-v8.4` trae:

| Plantilla | La usan |
|---|---|
| `pom.xml`, `application.yml`, `Application.java` | la skill `backend-java-scaffold` (arquitecto y dev, al crear el servicio) |
| `Dockerfile`, `Dockerfile.native`, `docker-compose.yml` | DevOps (la nativa, solo con `service.optimization: native`) |

En el panel, sección **Plantillas**: ver, crear, editar y borrar. Cada plantilla se asigna a **skills** (todo rol con
esa skill la recibe) o a **agentes base** (ej. todos los DevOps); y a un rol puntual, desde **Equipo → Armar equipo**
(ficha del rol → Plantillas adicionales). Al guardar, los agentes se regeneran solos. Viven en
`.opensoma/library/templates/` y viajan cuando exportás el equipo.

Los parámetros del scaffold van en `project.yaml`:

```yaml
java:
  group_id: com.bank
  base_package: com.bank.users
  version: 21
  # spring_boot: 3.3.5      # opcional: si no está, la última estable de Spring Boot 3.x
service:
  port: 8080
  database: postgresql      # postgresql | mysql | mongodb | h2
  optimization: none        # none | native
```

Seguí con [6. Prueba paso a paso](06-prueba.md).
