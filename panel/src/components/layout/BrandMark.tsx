/** Marca de opensoma: tres agentes conectados (un equipo) sobre el color de acento. */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="8" fill="var(--accent, #5b5bd6)" />
      <path d="M10 21 L16 10 L22 21 Z" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="16" cy="10" r="3.2" fill="#fff" />
      <circle cx="10" cy="21" r="3.2" fill="#fff" />
      <circle cx="22" cy="21" r="3.2" fill="#fff" />
    </svg>
  );
}
