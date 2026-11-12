import { Button } from "@/components/ui/button";

type EmptyStateProps = {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
};

/** Estado vacío sin filtros — nombra el espacio + CTA. Sin ilustración. */
export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-start gap-3 px-4 py-12">
      <h2 className="text-[15px] font-medium leading-[22px] text-ink">{title}</h2>
      {description ? (
        <p className="max-w-[72ch] text-body text-ink-muted">{description}</p>
      ) : null}
      {actionLabel && onAction ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" type="button" onClick={onAction}>
            {actionLabel}
          </Button>
          {secondaryActionLabel && onSecondaryAction ? (
            <Button variant="secondary" type="button" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
