import { EditarPackPage } from "@/components/packs/EditPackPage";

type Props = { params: Promise<{ id: string }> };

export default async function EditarPage({ params }: Props) {
  const { id } = await params;
  return <EditarPackPage packId={id} />;
}
