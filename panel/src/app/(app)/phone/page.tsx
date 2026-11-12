import { redirect } from "next/navigation";

/** "Celular" pasó a llamarse "Mobile": la dirección vieja sigue funcionando. */
export default function CelularPage() {
  redirect("/mobile");
}
