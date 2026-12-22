import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import toast from 'react-hot-toast';
import { CircleCheck, Search, X } from 'lucide-react';
import { db, formatJam, namaTampil, type JamaahRow } from '../lib/data/db';
import { absen, sesiTerbuka } from '../lib/data/sesi';
import { Avatar, Judul } from '../komponen/ui';

type Saring = 'semua' | 'belum' | 'hadir';

export default function Manual({ kembali }: { kembali: () => void }) {
  const sesi = useLiveQuery(() => sesiTerbuka(db), []);
  const jamaah = useLiveQuery(() => db.jamaah.filter((j) => !j.deleted).toArray(), [], []);
  const hadir = useLiveQuery(
    async () => new Map((sesi ? await db.absensi.where('tanggal').equals(sesi.tanggal).toArray() : []).map((a) => [a.idJamaah, a])),
    [sesi?.tanggal],
  );
  const [cari, setCari] = useState('');
  const [saring, setSaring] = useState<Saring>('belum');
  const [pilih, setPilih] = useState<JamaahRow | null>(null);

  const daftar = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return jamaah
      .filter((j) => !q || j.nama.toLowerCase().includes(q) || j.panggilan?.toLowerCase().includes(q) || j.kelompok?.toLowerCase().includes(q))
      .filter((j) => saring === 'semua' || (saring === 'hadir') === Boolean(hadir?.get(j.id)))
      .sort((a, b) => namaTampil(a).localeCompare(namaTampil(b)));
  }, [jamaah, cari, saring, hadir]);

  async function catat(j: JamaahRow) {
    setPilih(null);
    if (!sesi) return;
    const r = await absen(db, sesi, j.id, { cara: 'manual' });
    if (r.jenis === 'tercatat') toast.success(`${namaTampil(j)} tercatat hadir`);
    else toast(`${namaTampil(j)} sudah absen jam ${formatJam(r.absen.jamMasuk)}`);
  }

  const jumlahHadir = hadir?.size ?? 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col bg-stone-50">
      <header className="sticky top-0 z-10 flex flex-col gap-3 border-b border-stone-200/70 bg-stone-50/90 px-4 pb-3 backdrop-blur" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <Judul
          kembali={kembali}
          judul="Absen manual"
          kanan={
            <span className="rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700 tabular-nums">
              {jumlahHadir}/{jamaah.length} hadir
            </span>
          }
        />
        <label className="flex items-center gap-2 rounded-2xl border border-stone-200 bg-white px-4 py-3 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-100">
          <Search size={18} className="text-stone-400" />
          <input className="w-full bg-transparent outline-none" placeholder="Cari nama atau kelompok" value={cari} onChange={(e) => setCari(e.target.value)} />
          {cari && (
            <button onClick={() => setCari('')} aria-label="Hapus pencarian" className="text-stone-400">
              <X size={18} />
            </button>
          )}
        </label>
        <div className="flex gap-2">
          {(
            [
              ['belum', `Belum (${jamaah.length - jumlahHadir})`],
              ['hadir', `Hadir (${jumlahHadir})`],
              ['semua', 'Semua'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setSaring(k)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${saring === k ? 'bg-brand-600 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {!sesi && <p className="m-4 rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">Tidak ada sesi terbuka. Buka sesi dari beranda.</p>}

      <ul className="flex flex-col gap-2 p-4">
        {daftar.map((j) => {
          const a = hadir?.get(j.id);
          return (
            <li key={j.id}>
              <button
                disabled={!sesi || !!a}
                onClick={() => setPilih(j)}
                className="flex w-full items-center gap-3 rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-stone-200/70 transition active:scale-[0.99] disabled:active:scale-100"
              >
                <Avatar nama={namaTampil(j)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{namaTampil(j)}</span>
                  <span className="block truncate text-sm text-stone-500">
                    {[j.panggilan && j.panggilan !== j.nama ? j.nama : null, j.kelompok].filter(Boolean).join(' · ') || ' '}
                  </span>
                </span>
                {a ? (
                  <span className="flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
                    <CircleCheck size={14} /> {formatJam(a.jamMasuk)}
                  </span>
                ) : (
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-500">Belum</span>
                )}
              </button>
            </li>
          );
        })}
        {daftar.length === 0 && <li className="py-16 text-center text-stone-400">{cari ? 'Tidak ada yang cocok' : saring === 'belum' ? 'Semua sudah hadir' : 'Belum ada'}</li>}
      </ul>

      {pilih && (
        <div className="fixed inset-0 z-20 flex items-end bg-black/40 backdrop-blur-[2px]" onClick={() => setPilih(null)}>
          <div className="animate-naik mx-auto w-full max-w-lg rounded-t-[2rem] bg-white p-6" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }} onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-5 h-1.5 w-10 rounded-full bg-stone-200" />
            <div className="flex items-center gap-4">
              <Avatar nama={namaTampil(pilih)} ukuran="lg" />
              <div className="min-w-0">
                <p className="truncate text-xl font-bold">{namaTampil(pilih)}</p>
                <p className="truncate text-stone-500">{[pilih.nama !== namaTampil(pilih) ? pilih.nama : null, pilih.kelompok].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
            <p className="mt-5 text-stone-600">Catat jamaah ini hadir secara manual?</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button onClick={() => setPilih(null)} className="rounded-2xl bg-stone-100 py-3.5 font-semibold text-stone-700 active:bg-stone-200">
                Batal
              </button>
              <button onClick={() => catat(pilih)} className="tombol-utama">
                Catat hadir
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
