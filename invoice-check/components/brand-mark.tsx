// The brand mark: a document with a highlighted line and a green check stamp (same as public/icon.svg).
export function BrandMark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
      <rect width="64" height="64" rx="14" fill="#f7f3e8" />
      <rect x="0.75" y="0.75" width="62.5" height="62.5" rx="13.25" stroke="#1e3a8a" strokeWidth="1.5" opacity="0.35" />
      <path d="M15 9h23l9 9v34a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3Z" fill="#ffffff" stroke="#1e3a8a" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M38 9v9h9" stroke="#1e3a8a" strokeWidth="2.6" strokeLinejoin="round" />
      <rect x="17" y="21" width="20" height="5" rx="1.5" fill="#fde68a" />
      <path d="M18 23.5h18M18 31h14M18 37h10" stroke="#1e3a8a" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="44" cy="44" r="11.5" fill="#f7f3e8" stroke="#2f7d4f" strokeWidth="3" />
      <circle cx="44" cy="44" r="8" stroke="#2f7d4f" strokeWidth="1.2" opacity="0.6" />
      <path d="M39.6 44.3l3.1 3.1 5.8-6.6" stroke="#2f7d4f" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
