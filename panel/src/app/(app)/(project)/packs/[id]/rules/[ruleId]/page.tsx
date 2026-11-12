import { PackRulePage } from "@/components/packs/PackRulePage";

type Props = { params: Promise<{ id: string; ruleId: string }> };

export default async function Page({ params }: Props) {
  const { id, ruleId } = await params;
  return <PackRulePage packId={id} ruleId={decodeURIComponent(ruleId)} />;
}
