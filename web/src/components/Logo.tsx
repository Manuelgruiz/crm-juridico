/** Ionic column mark with the product wordmark, echoing the Derecho Virtual logo. */
export function Logo({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const word = tone === "dark" ? "text-ink-800" : "text-paper";
  return (
    <span className="inline-flex items-center gap-3">
      <ColumnMark className="h-10 w-10" />
      <span className="flex flex-col leading-none">
        <span className={`font-label text-lg font-medium tracking-wide uppercase ${word}`}>
          Despacho
        </span>
        <span className="font-label text-[0.7rem] tracking-[0.3em] text-gold-muted uppercase">
          Virtual
        </span>
      </span>
    </span>
  );
}

export function ColumnMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dv-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e3c574" />
          <stop offset="0.6" stopColor="#c9a227" />
          <stop offset="1" stopColor="#ab831f" />
        </linearGradient>
      </defs>
      <g fill="url(#dv-gold)">
        <path d="M6 8h36v4H6z" />
        <circle cx="10" cy="15" r="4" />
        <circle cx="38" cy="15" r="4" />
        <path d="M14 13h20v4H14z" />
        <path d="M14 19h3v19h-3zM20 19h3v19h-3zM25 19h3v19h-3zM31 19h3v19h-3z" />
        <path d="M10 39h28v4H10z" />
      </g>
    </svg>
  );
}
