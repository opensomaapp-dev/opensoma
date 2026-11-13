/** El agente por defecto de la persona (lo elige en la pantalla de inicio de opensoma). */
export type Preferences = { defaultTool: string | null; defaultModel: string | null };

export async function getPreferences(): Promise<Preferences> {
  const res = await fetch("/api/preferences");
  if (!res.ok) return { defaultTool: null, defaultModel: null };
  return res.json();
}
