// Penanda online/offline & sinkron. Sama dengan `penanda_sinkron.dart` di Android.
import { useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CloudAlert, CloudCheck, CloudOff, RefreshCw } from 'lucide-react';
import { db } from '../lib/data/db';
import { jumlahBelumTerkirim } from '../lib/data/sesi';
import { pantauStatusSinkron, statusSinkron } from '../lib/data/layanan';
import { penandaSinkron, type JenisPenanda, type Penanda } from '../lib/data/otomatis';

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

/** Satu baris "Offline · 3 data dikirim otomatis…" untuk layar istirahat. */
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
