import { Button } from "@/components/ui/button";
import { tr } from "@/i18n/text";

type ErrorStateProps = {
  title?: string;
  description: string;
  onRetry?: () => void;
};

/** Error: qué pasó + qué hacer. Sin primera persona ni stacktrace. */
export function ErrorState({
  title = tr("No se pudo cargar"),
  description,
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-start gap-3 px-4 py-12" role="alert">
      <h2 className="text-[15px] font-medium leading-[22px] text-ink">{title}</h2>
      <p className="max-w-[72ch] text-body text-ink-muted">{description}</p>
      {onRetry ? (
        <Button variant="secondary" type="button" onClick={onRetry}>
          {tr("Reintentar")}
        </Button>
      ) : null}
    </div>
  );
}
