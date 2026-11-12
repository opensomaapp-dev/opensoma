import { PackAgentPage } from "@/components/packs/PackAgentPage";

type Props = { params: Promise<{ id: string; agentId: string }> };

export default async function Page({ params }: Props) {
  const { id, agentId } = await params;
  return <PackAgentPage packId={id} agentId={agentId} />;
}
