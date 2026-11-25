import { Suspense } from "react";
import { PackScreen } from "@/components/packs/PackScreen";

type Props = { params: Promise<{ id: string }> };

export default async function PackPage({ params }: Props) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <PackScreen packId={id} />
    </Suspense>
  );
}
