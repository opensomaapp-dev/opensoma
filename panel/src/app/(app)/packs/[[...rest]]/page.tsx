import { redirect } from "next/navigation";

/** Los packs ya no tienen pantalla propia: todo se arma en Equipos (los enlaces de antes llegan ahí). */
export default function PacksPage() {
  redirect("/teams");
}
