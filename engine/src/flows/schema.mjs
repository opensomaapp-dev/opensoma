/**
 * Campos de un flujo (n8n o cualquier webhook), armados visualmente en el panel: lo que se le manda y lo que
 * devuelve. De acá salen el JSON Schema que ven los agentes, el JSON de ejemplo y el control de lo que mandan.
 * Sin dependencias y sin Node: lo usa también el panel en el navegador (vista previa en vivo).
 *
 * @typedef {"texto"|"numero"|"si_no"|"fecha"|"lista"|"grupo"} FieldType
 * @typedef {{
 *   nombre: string,
 *   tipo: FieldType,
 *   obligatorio?: boolean,
 *   descripcion?: string,
 *   ejemplo?: string|number|boolean|null,
 *   de?: Exclude<FieldType, "lista">,  // lista: de qué son los elementos
 *   campos?: Field[],                  // grupo, o lista de grupos
 * }} Field
 */

export const FIELD_TYPES = /** @type {const} */ (["texto", "numero", "si_no", "fecha", "lista", "grupo"]);

export const TYPE_LABELS = {
  texto: "Texto",
  numero: "Número",
  si_no: "Sí / no",
  fecha: "Fecha",
  lista: "Lista de…",
  grupo: "Grupo de campos",
};

/** Nombre de la clave (en Claves) de un flujo: FLUJO_ALTA_CLIENTE_CLAVE. */
export function secretVarFor(id) {
  return `FLUJO_${String(id).toUpperCase().replace(/[^A-Z0-9]/g, "_")}_CLAVE`;
}

/** Nombre de la acción que ve el agente: flujo_alta_cliente. */
export function toolNameFor(id) {
  return `flujo_${String(id).replace(/-/g, "_")}`;
}

const FIELD_NAME = /^[A-Za-z_][\w-]{0,63}$/;
const DATE = /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;

/** JSON Schema (objeto) para los campos: es lo que ve el agente como parámetros de la acción. */
export function fieldsToJsonSchema(fields = []) {
  const properties = {};
  const required = [];
  for (const f of fields) {
    properties[f.nombre] = fieldSchema(f);
    if (f.obligatorio) required.push(f.nombre);
  }
  return { type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: true };
}

function fieldSchema(f) {
  const description = f.descripcion?.trim() || undefined;
  const withDesc = (s) => (description ? { ...s, description } : s);
  switch (f.tipo) {
    case "numero":
      return withDesc({ type: "number" });
    case "si_no":
      return withDesc({ type: "boolean" });
    case "fecha":
      return { type: "string", description: `${description ? `${description} ` : ""}(fecha AAAA-MM-DD)` };
    case "lista":
      return withDesc({ type: "array", items: f.de === "grupo" ? fieldsToJsonSchema(f.campos) : fieldSchema({ nombre: "item", tipo: f.de ?? "texto" }) });
    case "grupo":
      return withDesc(fieldsToJsonSchema(f.campos));
    default:
      return withDesc({ type: "string" });
  }
}

/** JSON de ejemplo con los campos (usa el ejemplo de cada campo si lo tiene). */
export function exampleFromFields(fields = []) {
  const out = {};
  for (const f of fields) out[f.nombre] = exampleOf(f);
  return out;
}

function exampleOf(f) {
  const ej = f.ejemplo;
  switch (f.tipo) {
    case "numero":
      return typeof ej === "number" ? ej : ej !== undefined && ej !== null && ej !== "" && !Number.isNaN(Number(ej)) ? Number(ej) : 0;
    case "si_no":
      return typeof ej === "boolean" ? ej : ej === "false" ? false : true;
    case "fecha":
      return typeof ej === "string" && ej ? ej : "2026-01-31";
    case "lista":
      return [f.de === "grupo" ? exampleFromFields(f.campos) : exampleOf({ nombre: "item", tipo: f.de ?? "texto" })];
    case "grupo":
      return exampleFromFields(f.campos);
    default:
      return typeof ej === "string" && ej ? ej : ej !== undefined && ej !== null && ej !== "" ? String(ej) : "texto";
  }
}

/**
 * Campos a partir de un JSON de ejemplo ("Tengo un ejemplo" / "Usar esta respuesta como modelo").
 * Un objeto suelto da sus campos; una lista de objetos, los campos del primero.
 * @returns {Field[]}
 */
export function fieldsFromExample(value) {
  const obj = Array.isArray(value) ? value.find((x) => x && typeof x === "object" && !Array.isArray(x)) : value;
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return [{ nombre: "resultado", tipo: typeOfValue(value), obligatorio: false, descripcion: "" }];
  return Object.entries(obj).map(([nombre, v]) => fieldFromValue(nombre, v));
}

function typeOfValue(v) {
  if (typeof v === "number") return "numero";
  if (typeof v === "boolean") return "si_no";
  if (typeof v === "string" && DATE.test(v)) return "fecha";
  if (Array.isArray(v)) return "lista";
  if (v && typeof v === "object") return "grupo";
  return "texto";
}

function fieldFromValue(nombre, v) {
  const tipo = typeOfValue(v);
  const base = { nombre: FIELD_NAME.test(nombre) ? nombre : nombre.replace(/[^\w-]/g, "_").replace(/^[^A-Za-z_]/, "_").slice(0, 64) || "campo", tipo, obligatorio: false, descripcion: "" };
  if (tipo === "grupo") return { ...base, campos: Object.entries(v).map(([k, x]) => fieldFromValue(k, x)) };
  if (tipo === "lista") {
    const first = v.find((x) => x !== null && x !== undefined);
    const de = first === undefined ? "texto" : typeOfValue(first);
    if (de === "grupo") return { ...base, de, campos: Object.entries(first).map(([k, x]) => fieldFromValue(k, x)) };
    return { ...base, de: de === "lista" ? "texto" : de };
  }
  return { ...base, ejemplo: v === null || v === undefined ? "" : v };
}

/** Problemas en la definición de los campos (nombres repetidos o inválidos, grupos vacíos…). */
export function checkFields(fields, where = "") {
  const problems = [];
  if (!Array.isArray(fields)) return [`${where || "campos"}: tiene que ser una lista`];
  const seen = new Set();
  for (const [i, f] of fields.entries()) {
    const at = `${where}${f?.nombre || `campo ${i + 1}`}`;
    if (!f || typeof f !== "object") {
      problems.push(`${at}: inválido`);
      continue;
    }
    if (!FIELD_NAME.test(f.nombre ?? "")) problems.push(`${at}: el nombre tiene que empezar con una letra y llevar solo letras, números, _ o - (sin espacios)`);
    if (seen.has(f.nombre)) problems.push(`${at}: hay dos campos con ese nombre`);
    seen.add(f.nombre);
    if (!FIELD_TYPES.includes(f.tipo)) problems.push(`${at}: tipo desconocido (${f.tipo})`);
    if (f.tipo === "lista" && f.de && !FIELD_TYPES.includes(f.de)) problems.push(`${at}: tipo de los elementos desconocido (${f.de})`);
    const nested = f.tipo === "grupo" || (f.tipo === "lista" && f.de === "grupo");
    if (nested) {
      if (!f.campos?.length) problems.push(`${at}: el grupo no tiene campos`);
      else problems.push(...checkFields(f.campos, `${at}.`));
    }
  }
  return problems;
}

/** Lo que mandó el agente contra los campos: faltantes y tipos equivocados (para avisarle antes de llamar). */
export function checkInput(fields = [], value, where = "") {
  const problems = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) return [`${where || "los datos"}: tiene que ser un objeto`];
  for (const f of fields) {
    const at = `${where}${f.nombre}`;
    const v = value[f.nombre];
    if (v === undefined || v === null || v === "") {
      if (f.obligatorio) problems.push(`falta ${at}`);
      continue;
    }
    problems.push(...checkValue(f, v, at));
  }
  return problems;
}

function checkValue(f, v, at) {
  switch (f.tipo) {
    case "numero":
      return typeof v === "number" ? [] : [`${at} tiene que ser un número`];
    case "si_no":
      return typeof v === "boolean" ? [] : [`${at} tiene que ser true o false`];
    case "fecha":
      return typeof v === "string" && DATE.test(v) ? [] : [`${at} tiene que ser una fecha AAAA-MM-DD`];
    case "lista":
      if (!Array.isArray(v)) return [`${at} tiene que ser una lista`];
      return v.flatMap((x, i) => (f.de === "grupo" ? checkInput(f.campos, x, `${at}[${i}].`) : checkValue({ nombre: "item", tipo: f.de ?? "texto" }, x, `${at}[${i}]`)));
    case "grupo":
      return checkInput(f.campos, v, `${at}.`);
    default:
      return typeof v === "string" || typeof v === "number" ? [] : [`${at} tiene que ser texto`];
  }
}

/** Texto legible de los campos (para la descripción de la acción: qué devuelve el flujo). */
export function describeFields(fields = [], indent = "") {
  return fields
    .flatMap((f) => {
      const tipo = f.tipo === "lista" ? `lista de ${TYPE_LABELS[f.de ?? "texto"].toLowerCase()}` : TYPE_LABELS[f.tipo].toLowerCase();
      const line = `${indent}- ${f.nombre} (${tipo})${f.descripcion ? `: ${f.descripcion}` : ""}`;
      const nested = f.tipo === "grupo" || (f.tipo === "lista" && f.de === "grupo") ? describeFields(f.campos, `${indent}  `) : "";
      return nested ? [line, nested] : [line];
    })
    .join("\n");
}
