// Penanda online/offline & sinkron. Sama dengan `penanda_sinkron.dart` di Android.
import { useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, CloudAlert, CloudCheck, CloudDownload, CloudOff, CloudUpload, LoaderCircle, RefreshCw, Send } from 'lucide-react';
import { db } from '../lib/data/db';
import { jumlahBelumTerkirim } from '../lib/data/sesi';
import { pantauStatusSinkron, statusSinkron } from '../lib/data/layanan';
import { keadaanKirim, penandaSinkron, teksBelum, type BelumTerkirim, type JenisKirim, type JenisPenanda, type Penanda } from '../lib/data/otomatis';

export const useStatusSinkron = () => useSyncExternalStore(pantauStatusSinkron, statusSinkron);

export function usePenandaSinkron(): Penanda {
  const status = useStatusSinkron();
  const belum = useLiveQuery(() => jumlahBelumTerkirim(db), [], 0);
  const terakhir = useLiveQuery(() => db.baca('last_sync_at'), [], undefined);
  return penandaSinkron(status, belum, terakhir ? Date.parse(terakhir) : null);
}

/** Warna di atas kamera / latar gelap. */
const WARNA_GELAP: Record<JenisPenanda, string> = {
  online: 'text-emerald-300',
  menyinkron: 'text-white',
  offline: 'text-white/60',
  tanpaInternet: 'text-white/60',
  gagal: 'text-amber-300',
};

export function IkonPenanda({ jenis, size = 18 }: { jenis: JenisPenanda; size?: number }) {
  switch (jenis) {
    case 'menyinkron':
      return <RefreshCw size={size} className="shrink-0 animate-spin" />;
    case 'offline':
    case 'tanpaInternet':
      return <CloudOff size={size} className="shrink-0" />;
    case 'gagal':
      return <CloudAlert size={size} className="shrink-0" />;
    default:
      return <CloudCheck size={size} className="shrink-0" />;
  }
}

/** Pil kecil di header mode scan. */
export function PenandaScan() {
  const p = usePenandaSinkron();
  return (
    <div className={`kaca flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold ${WARNA_GELAP[p.jenis]}`} role="status" aria-label={`${p.label}. ${p.keterangan}`}>
      <IkonPenanda jenis={p.jenis} size={16} />
      {p.labelPendek}
    </div>
  );
}

/** Satu baris "Offline · 3 data belum dikirim…" untuk layar istirahat. */
export function BarisSinkronGelap() {
  const p = usePenandaSinkron();
  return (
    <p className={`mt-3 flex max-w-full items-center gap-1.5 text-sm ${WARNA_GELAP[p.jenis]}`} role="status">
      <IkonPenanda jenis={p.jenis} size={15} />
      <span className="truncate">
        {p.label} · <span className="text-white/70">{p.keterangan}</span>
      </span>
    </p>
  );
}

const GAYA_KIRIM: Record<JenisKirim, { ikon: typeof CloudCheck; warna: string }> = {
  terkirim: { ikon: CloudCheck, warna: 'bg-brand-50 text-brand-700' },
  menunggu: { ikon: CloudUpload, warna: 'bg-amber-100 text-amber-800' },
  berjalan: { ikon: LoaderCircle, warna: 'bg-sky-50 text-sky-700' },
  offline: { ikon: CloudOff, warna: 'bg-stone-100 text-stone-600' },
  gagal: { ikon: CloudAlert, warna: 'bg-red-50 text-red-700' },
  kosong: { ikon: CloudDownload, warna: 'bg-sky-50 text-sky-700' },
};

/** Kartu "Kirim data" di beranda: status, rincian yang belum terkirim, satu tombol. */
export function KartuKirim({ belum, terakhir, kirim }: { belum: BelumTerkirim; terakhir: string | null; kirim: () => void }) {
  const k = keadaanKirim(useStatusSinkron(), belum, terakhir ? Date.parse(terakhir) : null);
  const { ikon: Ikon, warna } = GAYA_KIRIM[k.jenis];
  const rincian = teksBelum(belum);
  return (
    <section className={`kartu p-4 ${k.jenis === 'menunggu' ? 'border-amber-200' : k.jenis === 'gagal' ? 'border-red-200' : ''}`} aria-label="Kirim data">
      <div className="flex items-start gap-4">
        <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${warna}`} aria-hidden="true">
          <Ikon size={24} className={k.jenis === 'berjalan' ? 'animate-spin' : ''} />
        </span>
        <div className="min-w-0 flex-1" role="status">
          <p className="font-semibold">{k.judul}</p>
          {rincian && k.jenis !== 'berjalan' && <p className="text-sm font-medium text-stone-700">{rincian}</p>}
          <p className="mt-0.5 text-sm text-stone-600">{k.keterangan}</p>
        </div>
      </div>
      {k.tombol && (
        <button onClick={kirim} className={`mt-4 w-full ${k.utama ? 'tombol-utama' : 'tombol-kedua'}`}>
          {k.jenis === 'menunggu' ? <Send size={18} aria-hidden="true" /> : k.jenis === 'kosong' ? <CloudDownload size={18} aria-hidden="true" /> : <RefreshCw size={18} aria-hidden="true" />}
          {k.tombol}
        </button>
      )}
      <details className="group mt-3 border-t border-stone-100 pt-1 text-sm text-stone-600">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between [&::-webkit-details-marker]:hidden">
          Kapan harus kirim?
          <ChevronRight size={18} className="text-stone-400 transition group-open:rotate-90" aria-hidden="true" />
        </summary>
        <ul className="flex flex-col gap-2 pb-1">
          <li>
            <b className="font-semibold text-stone-800">Kirim: tekan tombol.</b> Setiap selesai pengajian, supaya absen dari perangkat ini masuk ke server.
          </li>
          <li>
            <b className="font-semibold text-stone-800">Ambil: otomatis.</b> Data dari HP lain masuk sendiri tiap 5 menit kalau ada internet.
          </li>
        </ul>
      </details>
    </section>
  );
}
