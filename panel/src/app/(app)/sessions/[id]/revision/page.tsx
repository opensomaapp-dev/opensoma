import { Suspense } from "react";
import { Reviewer } from "@/components/revision/Reviewer";

export default async function RevisorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <Reviewer runId={id} />
    </Suspense>
  );
}
