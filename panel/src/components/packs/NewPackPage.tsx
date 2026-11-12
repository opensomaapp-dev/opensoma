"use client";

import { PackForm } from "@/components/packs/PackForm";
import { can } from "@/lib/permissions";
import { ErrorState } from "@/components/feedback";
import { tr } from "@/i18n/text";

export function NuevoPackPage() {
  if (!can("pack:create")) {
    return (
      <ErrorState
        title={tr("Sin permiso")}
        description={tr("No tenés permiso para crear packs.")}
      />
    );
  }
  return <PackForm mode="create" />;
}
