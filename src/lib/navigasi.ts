// Pindah halaman lewat riwayat browser, supaya tombol back HP dan
// geser-kembali di iPhone kembali ke beranda, bukan keluar dari aplikasi
// (yang berarti memuat semuanya dari awal lagi).
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

export type Halaman = 'beranda' | 'scan' | 'manual' | 'uji';

/**
 * Diingat supaya memuat ulang halaman saat mode scan tetap kembali ke mode
 * scan: keluar dari mode scan hanya lewat PIN admin.
 */
const KUNCI_MODE_SCAN = 'mode-scan';
const modeScan = () => localStorage.getItem(KUNCI_MODE_SCAN) !== null;

/** Halaman untuk satu catatan riwayat. Selama mode scan selalu 'scan'. */
export function halamanDari(catatan: unknown, scan: boolean): Halaman {
  if (scan) return 'scan';
  const h = (catatan as { halaman?: unknown } | null)?.halaman;
  return h === 'manual' || h === 'uji' ? h : 'beranda';
}

const catat = (halaman: Halaman) => history.pushState({ halaman }, '');

export function useHalaman() {
  const [halaman, setHalaman] = useState(() => halamanDari(history.state, modeScan()));

  useEffect(() => {
    // Aplikasi ditutup saat mode scan lalu dibuka lagi: riwayatnya kosong.
    if (modeScan() && history.state?.halaman !== 'scan') catat('scan');
    const mundur = (e: PopStateEvent) => {
      if (modeScan()) {
        catat('scan');
        toast('Tahan tombol keluar di pojok kanan atas, lalu masukkan PIN.');
        return;
      }
      setHalaman(halamanDari(e.state, false));
    };
    addEventListener('popstate', mundur);
    return () => removeEventListener('popstate', mundur);
  }, []);

  const buka = (h: Halaman) => {
    if (h === 'scan') localStorage.setItem(KUNCI_MODE_SCAN, '1');
    catat(h);
    setHalaman(h);
  };

  /** Kembali ke beranda. Dari mode scan hanya dipanggil setelah PIN benar. */
  const kembali = () => {
    localStorage.removeItem(KUNCI_MODE_SCAN);
    // Langsung pindah, supaya ketukan kedua tidak mundur dua kali.
    setHalaman('beranda');
    if (history.state?.halaman) history.back();
  };

  return { halaman, buka, kembali };
}
