import { redirect } from "next/navigation";

type Props = { params: Promise<{ id: string }> };

/** Editar pack es una ventana de la pantalla del pack (los enlaces de antes llegan ahí). */
export default async function EditarPage({ params }: Props) {
  const { id } = await params;
  redirect(`/packs/${id}?editar=1`);
}
