# Propuesta: el portero (hooks de las herramientas)

> **Estado: propuesta, sin implementar.** Investigada en noviembre de 2026 para retomarla más adelante. No hay
> código; si se implementa, este documento pasa a describir lo hecho.

## La idea

Hoy opensoma controla a los agentes **desde afuera**: lee lo que imprime cada herramienta (`parse*`, `*Activity` en
`src/run/runners.mjs`), les pide por el prompt que respeten las reglas y el guardián de consolas
(`src/run/console-guard.mjs`) corta el paso **después** de que se abrieron ventanas.

Casi todas las herramientas de IA tienen **hooks**: puntos en los que la propia herramienta corre un programa nuestro
antes y después de cada acción. El **portero** sería ese programa: uno solo de opensoma (`node`, liviano) que la
herramienta consulta en cuatro momentos.

| Momento | Qué hace el portero |
|---|---|
| Antes de una acción (leer, escribir, correr un comando) | La deja, la frena con un motivo que vuelve al agente, o le suma un aviso |
| Después de una acción | Anota qué pasó (mismo formato para todas las herramientas) |
| Cuando el agente dice «terminé» | Verifica lo que pida el rol; si falta, el agente sigue |
| Algo delicado | Puede preguntarle a la persona (panel o celular) |

Es una **capa extra opcional**: el motor sigue funcionando igual en las herramientas sin hooks o donde fallan.

## Tiene que ser agnóstico

Las reglas no hablan de código; se escriben en el equipo en términos de cualquier área:

- «este rol solo escribe en estas carpetas»;
- «este rol no corre comandos» (un redactor legal o de marketing);
- «antes de terminar, verificar X» (pruebas en software, el informe en legal, el entregable en marketing).

Cada herramienta llama distinto a la misma acción (`Bash`, `execute_bash`, `run_command`, `exec`, `shell`): hace
falta un **traductor por herramienta**, como los adaptadores de `src/team/adapters.mjs`.

## Qué herramientas lo soportan (investigado en noviembre de 2026)

| Familia | Herramientas | Cómo |
|---|---|---|
| **A. Script externo con JSON** (el modelo de Claude Code; casi todas frenan con código de salida 2) | Claude Code, Codex, Copilot, Gemini, Qwen Code, Droid, Qoder, CodeBuddy, Auggie, Devin, Grok, Kiro, Kimi, Junie, Antigravity, Goose, Mistral Vibe (`hooks.toml`), Crush (solo «antes») | Archivo de hooks del proyecto o del usuario |
| A, con reparos | Cursor (en modo sin interfaz andan solo algunos eventos), Cline (**no anda en Windows**), OpenClaude (probable, sin documentar) | — |
| **B. Plugin JS/TS** | OpenCode, Kilo Code, MiMo, Ollama (por OpenCode), pi, oh-my-pi, Amp | `tool.execute.before` o `on("tool_call")` |
| **C. Plugin Python** | Hermes | `register_hook("pre_tool_call")` |
| **Sin hooks útiles** | Continue (no tiene; CLI en alfa), Rovo Dev (solo avisos, no frena ni recibe datos) | Siguen con el control de hoy |

Documentación de cada una: [Claude Code](https://code.claude.com/docs/en/hooks),
[Codex](https://developers.openai.com/codex/hooks), [Kiro](https://kiro.dev/docs/cli/hooks/),
[Copilot](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-hooks-reference),
[Gemini](https://geminicli.com/docs/hooks/), [Qwen](https://qwenlm.github.io/qwen-code-docs/en/users/features/hooks/),
[Droid](https://docs.factory.ai/reference/hooks-reference), [Qoder](https://docs.qoder.com/en/cli/hooks),
[Auggie](https://docs.augmentcode.com/cli/hooks), [Devin](https://docs.devin.ai/cli/extensibility/hooks/lifecycle-hooks),
[Grok](https://docs.x.ai/build/features/hooks), [Kimi](https://www.kimi.com/code/docs/en/kimi-code-cli/customization/hooks.html),
[Junie](https://junie.jetbrains.com/docs/junie-cli-hooks.html), [Antigravity](https://antigravity.google/docs/hooks?tab=cli),
[Mistral Vibe](https://docs.mistral.ai/vibe/code/cli/hooks), [Crush](https://next-docs.charm.land/crush/configuration/hooks.html),
[Cline](https://docs.cline.bot/customization/hooks), [OpenCode](https://opencode.ai/docs/fr/plugins),
[Kilo](https://kilo.ai/docs/automate/extending/plugins),
[Hermes](https://hermes-agent.nousresearch.com/docs/developer-guide/observer-hooks).

## Beneficios (sobre problemas que ya pasaron)

1. **Consolas con ventana que trababan la PC**: el portero ve el comando **antes** (`start`, `docker run` sin `-d`,
   Maven sin modo batch) y lo frena con el motivo, en vez de cortar el paso después.
2. **«Terminé» sin la entrega**: no deja terminar al rol si falta lo que tiene que entregar.
3. **Ahorro de tokens**: avisa cuando el agente vuelve a leer un archivo grande que ya leyó o que está en el mapa.
4. **Secretos**: que ningún agente lea `.env` ni archivos de claves pasa a cumplirse siempre (regla 2 de AGENTS.md).
5. **Devs en paralelo**: cada uno escribe solo en los archivos de su tarea → menos choques al juntar ramas.
6. **Oficina, consola y observabilidad exactas**: la actividad sale de la herramienta, igual en todas, en vez de
   adivinarla de su salida.

## Desventajas

1. **Más lento**: cada acción espera al portero (~50–100 ms en Windows); un paso de 300 acciones suma 15–30 s.
2. **Puede trabar a un agente** con una regla mal pensada (peor con «no termines hasta…»: un círculo). Solución: tras
   3 rechazos deja pasar y avisa a la persona.
3. **No es igual en todas**: algunas no tienen hooks; Kimi y Grok **dejan pasar si el hook falla o tarda**; Gemini,
   Codex, Antigravity, Grok, Junie y Mistral **ignoran o piden aprobar** los hooks de proyecto nuevos (hay que probar
   cómo se comportan sin interfaz). Por eso **no reemplaza** el control de hoy, lo complementa. El panel tendría que
   mostrar qué herramienta tiene portero.
4. **Mantenimiento**: los formatos cambian seguido (Codex los cambió en abril de 2026; Kiro tiene dos formatos
   conviviendo en su CLI 3). Cada tanto hay que ajustar un traductor, como los adaptadores.
5. **Más difícil entender qué pasó**: cada decisión del portero tiene que verse en la consola de la sesión.
6. **Algo más para configurar**: hacen falta buenas reglas por defecto.

## Cuidados al implementarlo

- **Nada de opensoma en el repo** (regla 6): los archivos de hooks del proyecto se generan y se excluyen en
  `.git/info/exclude`, como los de MCP; mejor aún, pasarlos por paso al lanzar (Claude acepta un archivo de
  configuración por línea de comandos; Codex `-c`, a probar).
- Donde solo se pueden poner a nivel usuario (Junie), el portero **no hace nada fuera de una sesión de opensoma**
  (lo sabe por una variable de entorno que pone el motor), para no meterse en el uso personal de la herramienta.
- Procesos: `spawn` con `windowsHide`, nada de PowerShell (tarda en arrancar).

## Plan sugerido

1. **Solo observar**: el portero anota y no frena. Sin riesgo; muestra qué hacen los agentes en sesiones reales.
2. **Tres reglas fijas** que sirven a cualquier equipo: secretos, consolas con ventana, no terminar sin la entrega.
3. **Reglas por rol** en el equipo, con valores por defecto.

Empezar por las herramientas más usadas (Claude Code, Codex, Kiro, Kilo Code) y extender por familia: A (casi gratis
con el traductor hecho) → B (un plugin JS) → el resto. No forzarlo en Continue, Rovo Dev ni Cline en Windows.

**Toca el motor de sesiones** (adaptadores y lanzamiento de cada herramienta).
