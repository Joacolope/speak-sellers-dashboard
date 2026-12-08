'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Círculo gris con una "i": al tocarlo (o al pasar el mouse) muestra la aclaración.
 * Reemplaza los textos explicativos que antes iban pegados debajo de cada cuadro.
 */
export default function Info({ children, className = '' }: { children: ReactNode; className?: string }) {
  const [abierto, setAbierto] = useState(false);
  const [fijo, setFijo] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) { setAbierto(false); setFijo(false); } };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAbierto(false); setFijo(false); } };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc); };
  }, [abierto]);

  return (
    <span
      ref={ref}
      className={`relative inline-flex shrink-0 ${className}`}
      onMouseEnter={() => setAbierto(true)}
      onMouseLeave={() => { if (!fijo) setAbierto(false); }}
    >
      <button
        type="button"
        aria-label="Más información"
        aria-expanded={abierto}
        onClick={() => { const v = !fijo; setFijo(v); setAbierto(v); }}
        className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[var(--text-disabled)] text-[11px] font-semibold italic leading-none text-[var(--surface)] transition-colors hover:bg-[var(--text-muted)] [font-family:Georgia,serif]"
      >
        i
      </button>
      {abierto && (
        <span
          role="tooltip"
          className="absolute right-0 top-full z-30 mt-2 block w-[min(320px,calc(100vw-32px))] whitespace-normal rounded-xl border border-border bg-surface px-3.5 py-3 text-left text-[13px] font-normal normal-case leading-relaxed tracking-normal text-text-muted shadow-lg"
        >
          {children}
        </span>
      )}
    </span>
  );
}
