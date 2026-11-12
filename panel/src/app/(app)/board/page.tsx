import { redirect } from "next/navigation";

/** "Tablero" pasó a llamarse "Avance" (en /tasks): la dirección vieja sigue funcionando. */
export default function TableroPage() {
  redirect("/tasks");
}
