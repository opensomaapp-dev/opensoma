import { Suspense } from "react";
import { PacksHub } from "@/components/packs/PacksHub";

export default function PacksPage() {
  // (lee la dirección: ?nuevo=1 / ?importar=1)
  return (
    <Suspense fallback={null}>
      <PacksHub />
    </Suspense>
  );
}
