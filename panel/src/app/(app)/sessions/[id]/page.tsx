import { RunLive } from "@/components/runs/RunLive";

export default async function CorridaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RunLive id={id} />;
}
