import { PackRulesPage } from "@/components/packs/PackRulesPage";

type Props = { params: Promise<{ id: string }> };

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <PackRulesPage packId={id} />;
}
