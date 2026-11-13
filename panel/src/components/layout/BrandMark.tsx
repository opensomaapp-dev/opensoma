/**
 * Marca de opensoma: la neurona. El «soma» (el círculo celeste) es el núcleo que coordina; sus ramas terminan en las
 * herramientas de IA del equipo. Es el dibujo en plano de `assets/brand/generate.mjs` (el mismo de la pestaña,
 * `app/icon.svg`): si cambia allá, se cambia acá.
 */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="8" fill="var(--accent, #5b5bd6)" />
      <path d="M13.12 18.4 L9.44 11.48" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M13.12 18.4 L6.88 18.18" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M13.12 18.4 L10.6 24.63" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M13.12 18.4 L17.53 21.85" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M13.12 18.4 L20.16 12.8" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <path d="M20.16 12.8 L24.16 7.68" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M20.16 12.8 L25.6 15.52" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="7.94" y="9.98" width="3" height="3" rx="0.84" fill="#fff" />
      <rect x="5.38" y="16.68" width="3" height="3" rx="0.84" fill="#fff" />
      <rect x="9.1" y="23.13" width="3" height="3" rx="0.84" fill="#fff" />
      <rect x="16.03" y="20.35" width="3" height="3" rx="0.84" fill="#fff" />
      <rect x="22.51" y="6.03" width="3.3" height="3.3" rx="0.92" fill="#fff" />
      <rect x="23.95" y="13.87" width="3.3" height="3.3" rx="0.92" fill="#fff" />
      <circle cx="13.12" cy="18.4" r="4.2" fill="#22e6f5" />
    </svg>
  );
}
