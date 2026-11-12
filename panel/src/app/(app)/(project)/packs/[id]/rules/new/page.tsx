import { NuevaRulePage } from "@/components/packs/NewRulePage";

type Props = { params: Promise<{ id: string }> };

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <NuevaRulePage packId={id} />;
}
