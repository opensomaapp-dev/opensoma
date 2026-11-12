/** Estados de una propuesta del arquitecto, en palabras simples. */
export const PROPOSAL_STATUS: Record<string, { label: string; tone: 'cyan' | 'ok' | 'danger' | 'neutral' | 'warn' }> = {
  pendiente: { label: 'En cola', tone: 'neutral' },
  trabajando: { label: 'Armando', tone: 'cyan' },
  lista: { label: 'Lista para revisar', tone: 'warn' },
  fallo: { label: 'Falló', tone: 'danger' },
  instalada: { label: 'Instalada', tone: 'ok' },
};
