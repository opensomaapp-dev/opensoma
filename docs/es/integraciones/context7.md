# Context7 (documentación)

**Qué hace:** le da al agente la **documentación actualizada** de librerías y frameworks (Spring, React, Next.js,
JUnit, Django…), con ejemplos de código de la versión que usa el proyecto. Evita que el agente invente funciones
que no existen o use APIs viejas.

Es el servidor de Upstash (Context7). Corre **en tu PC** y consulta la documentación por internet. No hay cuenta
que conectar.

**Para qué la usan los agentes, por ejemplo:**

- El desarrollador consulta cómo se usa la versión nueva de una librería antes de escribir código.
- El tester busca cómo se escribe una prueba con la versión de JUnit del proyecto.
- El planificador revisa qué ofrece un framework antes de proponer una solución.

| | |
|---|---|
| Forma de conexión | Local, sin cuenta |
| Servidor | `npx -y @upstash/context7-mcp` (en tu PC) |
| Nombre en `team.yaml` | `context7` |
| Se tilda sola en | Los roles con base `feature-executor`, `test-generator` o `planner` |

**Qué necesitás:** Node.js (ya lo tenés si instalaste opensoma) e internet.

---

## 1. Conectar

1. opensoma → **Configuración → Integraciones** → **Desarrollo y documentación** → **Context7 (documentación)** →
   **Agregar**.
2. **¿Qué agentes la usan?**: revisá los roles tildados → **Guardar** (arriba).

No hace falta nada más.

## 2. Probar

**Probar conexión** → *Conectada: N funciones disponibles*. La primera vez tarda un poco: `npx` lo descarga.

Para que el agente la use, alcanza con pedirlo en la orden o en las reglas del rol:

> *"Antes de usar una librería, consultá su documentación con Context7."*

## 3. Cuidado

- Las consultas (nombre de la librería y lo que busca el agente) salen a internet, al servicio de Context7. **No**
  se manda el código del proyecto.
- Sin cuenta, Context7 tiene un límite de consultas. Si un equipo grande lo usa mucho, Context7 ofrece una API key
  gratuita con más margen (context7.com): se agrega en **Ver configuración técnica** de la tarjeta, como variable
  `CONTEXT7_API_KEY` con valor `${CONTEXT7_API_KEY}`, y el valor en **Claves**.

## 4. Quitar

El **tacho** de la tarjeta → **Guardar**.

## 5. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| Tarda o falla la primera vez | Está descargando; necesita internet. |
| No encuentra una librería | Probá con el nombre exacto del paquete (ej. `spring-boot`, `next.js`). Librerías internas de la empresa no están. |
| "Rate limit" | Se alcanzó el límite sin cuenta: esperá o cargá una API key (sección 3). |
