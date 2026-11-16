# opensoma — Guía de instalación y prueba

Guía paso a paso para instalar **opensoma** con todos sus agentes en una PC con Windows (en Linux, el
[documento 15](15-instalar-en-linux.md)) y probar el
**equipo backend** (pack `java-v8.4`), que combina agentes **pagos** y **gratis**, y opcionalmente **modelos
locales** (Ollama) si tu PC los corre.

Los modelos locales son **opcionales**: el equipo por defecto no los usa y anda en cualquier PC. Los
ejemplos de modelos locales de esta guía están pensados para esta PC:

| Componente | Modelo | Para qué importa |
|---|---|---|
| Procesador | AMD Ryzen 7 5700G (8 núcleos / 16 hilos) | Compila Java rápido; corre la parte de un modelo local que no entre en la placa |
| Memoria | 32 GB de RAM | Alcanza para opensoma, Maven, el panel y modelos locales grandes repartidos entre placa y RAM |
| Placa de video | NVIDIA RTX 5060 Ti de 8 GB | Corre los modelos locales (Ollama) rápido |

> Los comandos sirven para cualquier Windows 10 u 11. Lo único propio de esta PC son los modelos locales
> recomendados (documento 4); si no vas a usar modelos locales, salteá ese documento.

---

## Qué trae el paquete

```
Windows/
├── opensoma-Setup-<versión>.exe   ← el instalador (motor + panel + opensoma)
└── GUIA-INSTALACION.md                    ← guía corta del paquete
Linux/
├── opensoma_<versión>_amd64.deb      ← Linux: ver el documento 15
└── GUIA-INSTALACION.md
packs/
└── java-v8.4.zip                          ← pack de agentes del equipo backend (y los de front, QA, UX…)
```

## Orden de lectura

Seguilos en orden. Cada uno termina con una **verificación**: no pases al siguiente si algo falla.

| # | Documento | Qué hacés | Tiempo |
|---|---|---|---|
| 1 | [Preparar Windows](01-preparar-windows.md) | Driver de NVIDIA, Node, Git, Java, Maven | 30 min |
| 2 | [Instalar opensoma](02-instalar-opensoma.md) | El instalador de opensoma (motor y panel) y los packs | 10 min |
| 3 | [Instalar los agentes](03-agentes.md) | Claude Code, Codex, Cursor, OpenCode, Kiro, Kilo Code, CodeBuddy, Qoder, GitHub Copilot, Antigravity CLI, Qwen Code, Mistral Vibe y MiMo Code: instalar e iniciar sesión | 30 min |
| 4 | [Ollama y modelos locales (opcional)](04-ollama-modelos-locales.md) | Modelos gratis y privados en la placa de video | 30 min (más la descarga) |
| 5 | [El equipo backend (pack java-v8.4)](05-equipo-backend.md) | Qué agente usa qué, y por qué | 10 min de lectura |
| 6 | [Prueba paso a paso](06-prueba.md) | Proyecto real, primera corrida y qué medir | 1 a 3 horas |
| 7 | [Problemas frecuentes](07-problemas.md) | Si algo no anda | — |
| 8 | [Publicar el puente del celular](08-celular-puente.md) | Tu puente en Cloudflare (gratis) para usar opensoma desde el celular | 10 min |
| 9 | [Probar la app del celular](09-celular-app.md) | Emulador de Android desde VS Code, tu celular con Expo Go, y el APK | 30 a 60 min |
| 10 | [Cambiar de cuenta en cada herramienta](10-cambiar-de-cuenta.md) | Entrar con otro mail en cada herramienta (Claude Code, Codex, Cursor, Kiro, Copilot, OpenCode, Kilo Code, CodeBuddy, Qoder, Gemini CLI, Antigravity, Qwen Code, Mistral Vibe y MiMo Code) para usar su cupo | 5 min |
| 11 | [Ejemplo completo: Meridian](11-ejemplo-meridian.md) | Los 14 pasos para crear Meridian de cero (UX, backend, web, mobile, Docker y QA): qué equipo, qué especificación de Notion, qué diseño de Penpot y qué orden en cada uno | Un par de días de sesiones |
| 12 | [Las pantallas de opensoma](12-pantallas.md) | Qué hay en el inicio de opensoma y en cada pantalla del panel (Avance, Memoria, Observabilidad, Oficina, Pisos, Configuración…) | 10 min de lectura |
| 13 | [Armar equipos con IA](13-armar-equipos-con-ia.md) | Que el arquitecto lea tu fuente (Notion) y tu proyecto, te proponga uno o varios equipos, los ensaye, y guardarlos como pack para otro proyecto | 20 min |
| 14 | [Ahorro de tokens](14-ahorro-de-tokens.md) | Qué hace opensoma para que los agentes gasten menos (mapa, memoria, índice de la especificación) y cómo medirlo | 10 min de lectura |
| 15 | [Instalar en Linux (Ubuntu)](15-instalar-en-linux.md) | Lo mismo que los documentos 1 a 3, en Ubuntu: requisitos, el instalador (`.deb` o `.AppImage`), las herramientas de IA y un proyecto de prueba | 30 min |
| 16 | [Vincular tus PCs (los pisos)](16-vincular-pcs.md) | Preparar el puente publicado (una vez) y entrar con tu cuenta en cada PC para mirar las sesiones de las otras: Otros pisos y el selector Piso de la Oficina. Con un guion para demos | 20 min |

**Integraciones de los agentes** (Notion, GitHub, Google, redes sociales, n8n…): un documento por cada una en
[docs/es/integraciones](../integraciones/README.md).

## Lo que vas a necesitar

**Cuentas** (cada una la usás vos; opensoma nunca te pide contraseñas):

| Cuenta | Plan | Costo | La usa |
|---|---|---|---|
| Claude (claude.ai) | Pro | USD 20/mes | Claude Code: desarrolladores |
| ChatGPT (chatgpt.com) | Plus | USD 20/mes | Codex: tech lead, tester y DevOps |
| Kiro (kiro.dev) | Free | Gratis (50 créditos/mes) | Solo en la variante `backend-java-kiro` |
| Cursor | La de la empresa | Sin costo para vos | Reviewer |
| Notion | La que tenga la especificación | — | El analista lee la especificación |
| GitHub | La tuya | Gratis | Clonar el proyecto de prueba |
| Cloudflare (opcional) | Free | Gratis | El puente para usar opensoma desde el celular (documento 8) |
| Expo (opcional) | Free | Gratis | Armar la app del celular como APK (documento 9) |

OpenCode y Ollama no necesitan cuenta: corren en tu PC.

**Espacio en disco:** unos 40 GB libres (programas, modelos locales y el proyecto).

## Vocabulario

- **Agente:** un rol del equipo (analista, dev, tester…) que trabaja solo en una herramienta (Claude Code, Codex…).
- **Herramienta:** el programa que ejecuta al agente: Claude Code, Codex, Cursor, OpenCode o Kiro.
- **Modelo:** el "cerebro" que usa la herramienta. Puede ser **pago** (el de tu plan), o **local** (Ollama, en tu placa).
- **Pack:** un paquete de skills (cómo hacer las cosas) y rules (reglas del proyecto), más un equipo armado.
- **Corrida:** una orden que le das al equipo ("implementá X"): planifican, programan, prueban, revisan y entregan.
- **Respaldo:** si a una herramienta se le acaba el plan, el paso sigue en otra, sin perder nada.
