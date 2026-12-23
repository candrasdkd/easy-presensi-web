// Kesiapan offline: apa saja yang harus sudah tersimpan di perangkat supaya
// scan tetap jalan tanpa internet, plus langkah untuk menyiapkannya.
import { db } from './data/db';
import { unduhDataServer } from './data/layanan';
import { muatDetektor } from './wajah/detektor';
import { PembuatSidik, VERSI_MODEL } from './wajah/embedder';

/** Daftar file mesin & model yang benar-benar dipakai browser ini. */
const KUNCI_ASET = 'aset-mesin-offline';

/** Nama cache harus sama dengan `runtimeCaching` di vite.config.ts. */
const CACHE_LOKAL = 'mesin-wajah';
const CACHE_MODEL = 'model-mediapipe';

const POLA_ASET = /\/(litert|mediapipe|models)\/|storage\.googleapis\.com\/mediapipe-models\//;

export type IdSyarat = 'aplikasi' | 'layarUtama' | 'data' | 'mesin' | 'penyimpanan';

export interface Syarat {
  id: IdSyarat;
  judul: string;
  ok: boolean;
  /** Wajib untuk offline. Yang tidak wajib hanya anjuran. */
  wajib: boolean;
  keterangan: string;
}

export interface Kesiapan {
  syarat: Syarat[];
  siap: boolean;
  kurang: number;
}

export const iOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const dariLayarUtama = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function asetTercatat(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KUNCI_ASET) ?? '[]');
  } catch {
    return [];
  }
}

async function semuaTersimpan(url: string[]): Promise<boolean> {
  if (!('caches' in window) || url.length === 0) return false;
  const ada = await Promise.all(url.map((u) => caches.match(u)));
  return ada.every(Boolean);
}

export async function cekKesiapan(): Promise<Kesiapan> {
  const [jamaah, wajah, terakhir] = await Promise.all([
    db.jamaah.filter((j) => !j.deleted).count(),
    db.wajah.filter((w) => w.versiModel === VERSI_MODEL).toArray(),
    db.baca('last_sync_at'),
  ]);
  const berwajah = new Set(wajah.map((w) => w.idJamaah)).size;
  const aset = asetTercatat();
  const mesin = await semuaTersimpan(aset);
  const aplikasi = Boolean(navigator.serviceWorker?.controller);
  const permanen = (await navigator.storage?.persisted?.().catch(() => false)) ?? false;
  const layar = dariLayarUtama();

  const syarat: Syarat[] = [
    {
      id: 'aplikasi',
      judul: 'Aplikasi tersimpan',
      ok: aplikasi,
      wajib: true,
      keterangan: aplikasi ? 'Halaman bisa dibuka tanpa internet' : 'Buka ulang halaman ini sekali saat ada internet',
    },
    {
      id: 'data',
      judul: 'Data jamaah & wajah',
      ok: jamaah > 0 && berwajah > 0,
      wajib: true,
      keterangan:
        jamaah > 0 && berwajah > 0
          ? `${jamaah} jamaah · ${berwajah} berwajah${terakhir ? ` · diambil ${new Date(terakhir).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}` : ''}`
          : 'Belum ada. Tekan Siapkan offline (butuh internet)',
    },
    {
      id: 'mesin',
      judul: 'Model pengenal wajah',
      ok: mesin,
      wajib: true,
      keterangan: mesin ? 'Tersimpan di perangkat (±30 MB)' : 'Belum terunduh. Tekan Siapkan offline (±30 MB)',
    },
  ];
  if (iOS()) {
    syarat.push({
      id: 'layarUtama',
      judul: 'Dibuka dari Layar Utama',
      ok: layar,
      wajib: false,
      keterangan: layar
        ? 'Data aman dari pembersihan otomatis Safari'
        : 'Safari: Bagikan → Tambah ke Layar Utama, lalu siapkan offline lagi dari ikon itu (datanya terpisah dari tab Safari)',
    });
  }
  syarat.push({
    id: 'penyimpanan',
    judul: 'Penyimpanan permanen',
    ok: permanen || (iOS() && layar),
    wajib: false,
    keterangan: permanen || (iOS() && layar) ? 'Browser tidak akan menghapus data ini' : 'Diminta saat Siapkan offline',
  });

  const kurang = syarat.filter((s) => s.wajib && !s.ok).length;
  return { syarat, siap: kurang === 0, kurang };
}

/** Jalankan mesin sekali, lalu pastikan semua file yang dipakai masuk cache. */
export async function amankanMesin(): Promise<void> {
  await Promise.all([muatDetektor(), PembuatSidik.muat()]);
  const dipakai = performance
    .getEntriesByType('resource')
    .map((e) => e.name.split('#')[0])
    .filter((u) => POLA_ASET.test(u));
  const daftar = [...new Set([...asetTercatat(), ...dipakai])];
  if (!('caches' in window) || daftar.length === 0) throw new Error('Browser ini tidak mendukung penyimpanan offline');
  for (const u of daftar) {
    if (await caches.match(u)) continue;
    const lokal = new URL(u, location.href).origin === location.origin;
    const cache = await caches.open(lokal ? CACHE_LOKAL : CACHE_MODEL);
    await cache.add(new Request(u, { mode: lokal ? 'same-origin' : 'cors' }));
  }
  localStorage.setItem(KUNCI_ASET, JSON.stringify(daftar));
}

/** Satu tombol: unduh data server, unduh model, minta penyimpanan permanen. */
export async function siapkanOffline(kabar: (s: string) => void): Promise<void> {
  if (!navigator.onLine) throw new Error('Butuh internet untuk menyiapkan offline');
  kabar('Mengambil data jamaah & wajah…');
  await unduhDataServer();
  kabar('Mengunduh model wajah…');
  await amankanMesin();
  kabar('Mengamankan penyimpanan…');
  await navigator.storage?.persist?.().catch(() => false);
}
