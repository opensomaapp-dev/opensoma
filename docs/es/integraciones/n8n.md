# n8n (flujos y webhooks)

Cada flujo de n8n que conectes es una **acción** que los agentes pueden usar: el agente completa los datos, opensoma
llama al flujo y le devuelve la respuesta. Sirve igual para Make, Zapier Webhooks o la API de tu empresa: cualquier
dirección que reciba un pedido HTTP.

> **Ojo:** el flujo se ejecuta de verdad. Si manda mails, carga datos o publica, el agente lo hace en serio. Dale la
> integración solo a los roles que la necesitan.

---

## 1. Preparar el flujo en n8n

1. El flujo empieza con un nodo **Webhook**:
   - **HTTP Method:** POST (lo normal). GET también funciona: los datos van en la dirección.
   - **Authentication:** **Header Auth** (recomendado) o **Basic Auth**. En la credencial de n8n ponés el nombre del
     encabezado (ej. `X-API-Key`) y un valor largo que inventes: ese valor es la clave que después cargás en opensoma.
   - **Respond:** **Using 'Respond to Webhook' Node** (o **When Last Node Finishes**). Si queda en *Immediately*, n8n
     contesta antes de terminar y el agente no recibe el resultado.
2. Al final del flujo, un nodo **Respond to Webhook** con lo que querés devolver (ej. `{ "id": 1042, "estado": "creado" }`).
3. **Activá** el flujo (arriba a la derecha, *Active*).
4. Copiá la **Production URL** del nodo Webhook: termina en `/webhook/…`.

> La **Test URL** (`/webhook-test/…`) solo funciona mientras el flujo está abierto en n8n con *Listen for test event*.
> Sirve para probar desde opensoma, pero los agentes tienen que usar la de producción. El panel te avisa si cargaste
> la de prueba.

## 2. Conectarlo en opensoma

1. opensoma → **Configuración → Integraciones** → **Automatizaciones** → **n8n (flujos y webhooks)** → **Agregar**.
2. Tildá los agentes que lo pueden usar → **Guardar** (arriba).
3. En la tarjeta, abajo: **Agregar flujo** y completá:
   - **Nombre:** ej. *Alta de cliente*. El identificador se arma solo; el agente ve la acción como `flujo_alta_de_cliente`.
   - **Para qué sirve:** contalo como a una persona nueva, ej. *"Crea el cliente en el CRM y devuelve su número. Usalo
     cuando haya que dar de alta un cliente nuevo."* Es lo que lee el agente para decidir cuándo usarlo.
   - **Conexión:** el método y la Production URL.
   - **Seguridad:** el mismo tipo que en n8n. Para *API key en un encabezado*, el nombre del encabezado (ej.
     `X-API-Key`) y el valor → **Guardar**. Se guarda cifrado con el almacén de tu sistema: no va a git, ni al archivo
     de flujos, ni a la configuración de los agentes.

## 3. Lo que se le manda (sin escribir JSON)

En **Lo que se le manda** agregás un campo por cada dato:

| Columna | Qué poner |
|---|---|
| Nombre | El nombre exacto que espera el flujo (ej. `email`). Sin espacios. |
| Tipo | Texto, Número, Sí / no, Fecha, **Lista de…** (varios valores) o **Grupo de campos** (datos anidados). |
| Obligatorio | Si el flujo no funciona sin ese dato. El agente no puede llamarlo si falta. |
| Qué es | Una frase para el agente: *"Email de contacto del cliente"*. |
| Ejemplo | Un valor de muestra (se usa para probar). |

A la derecha se ve el JSON que se va a mandar.

**Atajo — "Tengo un ejemplo":** si quien armó el flujo te pasó un JSON de ejemplo, pegalo y los campos se arman
solos. Después completá **Qué es** en cada uno.

## 4. Lo que devuelve

1. En **Probar el flujo** aparecen datos de ejemplo armados con tus campos. Cambialos si querés y tocá **Probar con
   estos datos**. Se llama al flujo de verdad: usá datos de prueba.
2. Si responde bien, tocá **Usar esta respuesta como modelo**: se arman los campos de **Lo que devuelve**.
3. Completá **Qué es** en cada campo de la respuesta. El agente lo lee para entender qué le contestó el flujo.
4. **Guardar flujos**.

Podés conectar todos los flujos que quieras: cada uno con su dirección, su clave y sus campos.

## 5. Verificar

- **Probar conexión** (arriba en la tarjeta) tiene que decir *Conectada: N funciones disponibles* (una por flujo).
- En la próxima sesión, los agentes con la integración tildada ven las acciones `flujo_…`.

Los flujos quedan en `.opensoma/flujos.json` del proyecto (fuera de git). Las claves, en Claves.

## 6. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| HTTP 404 con `/webhook-test/` | Es la dirección de prueba: en n8n tocá *Listen for test event*, o usá la Production URL con el flujo activo. |
| HTTP 404 con `/webhook/` | El flujo no está **activo**, o el método no coincide (POST vs GET). |
| HTTP 401 / 403 | La clave o el nombre del encabezado no coinciden con la credencial del nodo Webhook. |
| Responde pero vacío o `{"message":"Workflow was started"}` | El Webhook está en *Respond: Immediately*. Cambialo a *Using 'Respond to Webhook' Node*. |
| "no respondió en 120 segundos" | El flujo tarda: subí **Esperar la respuesta hasta** (máximo 600). |
| "Falta la clave del flujo" | Cargá la clave en la sección **Seguridad** del flujo. |
| El agente no ve las acciones | ¿Tildaste el agente en la tarjeta y tocaste **Guardar**? ¿Guardaste los flujos? |
