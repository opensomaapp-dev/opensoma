import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { tr } from "@/i18n/text";

/**
 * Que el inicio **nunca quede en blanco**. Si una pantalla falla al dibujarse, React saca todo lo que había: sin esto
 * la persona ve una ventana vacía y no sabe qué pasó ni qué hacer. Acá se muestra qué falló y un botón para volver a
 * cargar el inicio (no se pierde nada: lo que estaba conectado o guardado sigue igual).
 */
export class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="mx-auto grid max-w-xl gap-3 p-8">
        <h1 className="text-[18px] font-semibold text-ink">{tr("Algo falló al mostrar el inicio")}</h1>
        <p className="text-ui text-ink-muted">{tr("No se perdió nada: lo que ya estaba guardado o conectado sigue igual. Volvé a cargar el inicio; si pasa de nuevo, este es el detalle para avisarnos:")}</p>
        <pre className="max-h-48 overflow-auto rounded-lg border border-line bg-panel p-3 font-mono text-meta whitespace-pre-wrap text-ink-muted select-all">{String(error?.stack || error?.message || error)}</pre>
        <div>
          <Button onClick={() => location.reload()}>{tr("Volver a cargar el inicio")}</Button>
        </div>
      </main>
    );
  }
}
