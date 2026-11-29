import { redirect } from "next/navigation";

/** Las plantillas son un bloque del equipo, en Equipos (los enlaces de antes llegan ahí). */
export default function TemplatesPage() {
  redirect("/teams");
}
