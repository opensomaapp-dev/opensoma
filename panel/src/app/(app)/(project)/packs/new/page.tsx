import { redirect } from "next/navigation";

/** Nuevo pack es una ventana de Packs (los enlaces de antes llegan ahí). */
export default function NuevaPage() {
  redirect("/packs?nuevo=1");
}
