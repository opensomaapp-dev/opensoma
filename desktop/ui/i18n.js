/**
 * Traductor de opensoma por fuera del panel: el proceso principal (menú, avisos) y las pantallas propias (inicio,
 * cargando). El mismo archivo sirve a los dos: en Node con require, en la pantalla con <script src="i18n.js">.
 *
 * La clave es el texto en castellano (la referencia): `tr("Abrir carpeta…")`. El diccionario inglés
 * (ui/locales/en.json) lo pasa a inglés; lo que todavía no tiene traducción se ve en castellano. Las variables van con
 * llaves (`tr("{n} en esta PC", { n })`) y los plurales con el formato ICU de siempre:
 * `{n, plural, one {# proyecto} other {# proyectos}}` (también `=0 {…}`). La prueba test/i18n.test.cjs revisa que
 * cada texto que se traduce esté en el diccionario y con las mismas variables.
 */
(function (root) {
  /** Espacios juntos y en los bordes no cuentan: el texto del HTML viene con saltos de línea y sangría. */
  const normalize = (s) => String(s).replace(/\s+/g, " ").trim();

  // Busca la llave que cierra la que abre en `from` (las llaves se pueden anidar dentro de un plural)
  function closing(s, from) {
    let depth = 0;
    for (let i = from; i < s.length; i++) {
      if (s[i] === "{") depth++;
      else if (s[i] === "}" && --depth === 0) return i;
    }
    return -1;
  }

  /** Opciones de un plural: `one {…} other {…} =0 {…}` → { one: "…", other: "…", "=0": "…" } */
  function options(s) {
    const out = {};
    let i = 0;
    while (i < s.length) {
      const m = /^\s*(=?\w+)\s*\{/.exec(s.slice(i));
      if (!m) break;
      const open = i + m[0].length - 1;
      const close = closing(s, open);
      if (close < 0) break;
      out[m[1]] = s.slice(open + 1, close);
      i = close + 1;
    }
    return out;
  }

  /**
   * Arma el texto con sus variables y plurales. Una variable que no vino queda como está ({x}), así se nota.
   * @param {string} msg
   * @param {Record<string, unknown>} [vars]
   * @param {string} [locale]
   */
  function format(msg, vars = {}, locale = "es") {
    let out = "";
    for (let i = 0; i < msg.length; i++) {
      if (msg[i] !== "{") {
        out += msg[i];
        continue;
      }
      const close = closing(msg, i);
      if (close < 0) return out + msg.slice(i);
      const inner = msg.slice(i + 1, close);
      const plural = /^\s*(\w+)\s*,\s*plural\s*,([\s\S]*)$/.exec(inner);
      if (plural) {
        const n = Number(vars[plural[1]]);
        const opts = options(plural[2]);
        const branch = opts[`=${n}`] ?? opts[new Intl.PluralRules(locale).select(n)] ?? opts.other ?? "";
        out += format(branch.replace(/#/g, String(vars[plural[1]])), vars, locale);
      } else {
        const name = inner.trim();
        out += name in vars ? String(vars[name]) : `{${inner}}`;
      }
      i = close;
    }
    return out;
  }

  /**
   * El traductor de un idioma: `tr(textoEnCastellano, variables)`.
   * @param {"es"|"en"} locale
   * @param {Record<string, string>} messages  castellano → idioma (vacío para castellano)
   */
  function translator(locale, messages) {
    const dict = messages || {};
    const tr = (src, vars) => format(dict[normalize(src)] ?? src, vars, locale);
    tr.has = (src) => Object.prototype.hasOwnProperty.call(dict, normalize(src));
    tr.locale = locale;
    return tr;
  }

  // Atributos con texto para la persona (data-periodo es un molde con {p} que completa la pantalla)
  const ATTRS = ["title", "aria-label", "alt", "placeholder", "data-periodo"];

  /** Traduce el HTML fijo de una pantalla: los textos y los atributos de ATTRS que estén en el diccionario. */
  function translateDom(rootEl, tr) {
    const doc = rootEl.ownerDocument || rootEl;
    const walker = doc.createTreeWalker(rootEl, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const tag = n.parentNode && n.parentNode.nodeName;
      if (tag === "SCRIPT" || tag === "STYLE") continue;
      const v = n.nodeValue;
      if (!tr.has(v)) continue;
      // Se conservan los espacios de los bordes: separan el texto de un <b> o un <strong> vecino
      const lead = /^\s*/.exec(v)[0] ? " " : "";
      const trail = /\s*$/.exec(v)[0] ? " " : "";
      n.nodeValue = lead + tr(v) + trail;
    }
    for (const a of ATTRS) {
      for (const node of doc.querySelectorAll(`[${a}]`)) {
        const v = node.getAttribute(a);
        if (tr.has(v)) node.setAttribute(a, tr(v));
      }
    }
    if (doc.documentElement) doc.documentElement.lang = tr.locale;
    if (doc.title && tr.has(doc.title)) doc.title = tr(doc.title);
  }

  const api = { normalize, format, translator, translateDom, ATTRS };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.studioI18n = api;
})(typeof self !== "undefined" ? self : this);
