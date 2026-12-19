import { createRoot } from "react-dom/client";
import { Guard } from "./Guard";
import { Home } from "./Home";

/**
 * La entrada del inicio de opensoma (lo arma scripts/build-home.mjs y lo carga desktop/ui/home.html).
 *
 * El idioma ya está en el `lang` de la página antes de que corra esto (lo pone home.html con lo que trae la app): así
 * `tr()` sale bien también en las constantes. El tema es el que informa la app (opensoma lo cambia con el selector
 * «Tema»): acá se pasa a la clase `dark`, que es con lo que se pintan los colores del panel.
 */
const dark = matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => document.documentElement.classList.toggle("dark", dark.matches);
applyTheme();
dark.addEventListener("change", applyTheme);

createRoot(document.getElementById("inicio")!).render(
  <Guard>
    <Home />
  </Guard>,
);
