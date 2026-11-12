"use client";

import { PackDetail } from "@/components/packs/PackDetail";

export function PackDetailPage({ packId }: { packId: string }) {
  return <PackDetail packId={packId} variant="page" />;
}
