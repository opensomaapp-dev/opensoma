import { PackAgentsPage } from "@/components/packs/PackAgentsPage";

type Props = { params: Promise<{ id: string }> };

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <PackAgentsPage packId={id} />;
}
