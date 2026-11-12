import { Suspense } from "react";
import { ArchitectPage } from "@/components/architect/ArchitectPage";

export default function ArquitectoPage() {
  return (
    <Suspense>
      <ArchitectPage />
    </Suspense>
  );
}
