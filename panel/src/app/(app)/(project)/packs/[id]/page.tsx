import { PackDetailPage } from "@/components/packs/PackDetailPage";

type Props = { params: Promise<{ id: string }> };

export default async function PackPage({ params }: Props) {
  const { id } = await params;
  return <PackDetailPage packId={id} />;
}
