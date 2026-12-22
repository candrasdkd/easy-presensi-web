// Komponen tampilan bersama.
import type { ReactNode } from 'react';

const WARNA_AVATAR = [
  'bg-brand-100 text-brand-800',
  'bg-amber-100 text-amber-800',
  'bg-sky-100 text-sky-800',
  'bg-rose-100 text-rose-800',
  'bg-violet-100 text-violet-800',
  'bg-teal-100 text-teal-800',
];

export function inisial(nama: string): string {
  const k = nama.trim().split(/\s+/).filter(Boolean);
  return ((k[0]?.[0] ?? '') + (k.length > 1 ? k[k.length - 1][0] : (k[0]?.[1] ?? ''))).toUpperCase();
}

export function Avatar({ nama, ukuran = 'md' }: { nama: string; ukuran?: 'sm' | 'md' | 'lg' }) {
  let h = 0;
  for (const c of nama) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const besar = ukuran === 'lg' ? 'h-16 w-16 text-xl' : ukuran === 'sm' ? 'h-9 w-9 text-xs' : 'h-11 w-11 text-sm';
  return (
    <span className={`grid shrink-0 place-items-center rounded-full font-semibold ${besar} ${WARNA_AVATAR[h % WARNA_AVATAR.length]}`}>
      {inisial(nama)}
    </span>
  );
}

export function Logo({ ukuran = 40 }: { ukuran?: number }) {
  return <img src="/ikon/192.png" alt="" width={ukuran} height={ukuran} className="rounded-[28%] shadow-sm" />;
}

/** Cincin progres (0–1). */
export function Cincin({ nilai, ukuran = 96, tebal = 9, children }: { nilai: number; ukuran?: number; tebal?: number; children?: ReactNode }) {
  const r = (ukuran - tebal) / 2;
  const k = 2 * Math.PI * r;
  return (
    <div className="relative grid place-items-center" style={{ width: ukuran, height: ukuran }}>
      <svg width={ukuran} height={ukuran} className="-rotate-90">
        <circle cx={ukuran / 2} cy={ukuran / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth={tebal} />
        <circle
          cx={ukuran / 2}
          cy={ukuran / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={tebal}
          strokeLinecap="round"
          strokeDasharray={k}
          strokeDashoffset={k * (1 - Math.min(Math.max(nilai, 0), 1))}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function Judul({ kembali, judul, kanan }: { kembali?: () => void; judul: string; kanan?: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      {kembali && (
        <button onClick={kembali} aria-label="Kembali" className="-ml-2 grid h-10 w-10 place-items-center rounded-full text-stone-700 active:bg-stone-200">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
      )}
      <h1 className="text-xl font-bold tracking-tight">{judul}</h1>
      <div className="ml-auto">{kanan}</div>
    </div>
  );
}
