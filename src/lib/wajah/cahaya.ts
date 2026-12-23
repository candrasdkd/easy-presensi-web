// Port `lib/core/face/cahaya.dart`: menilai cahaya di wajah untuk memberi saran.
// Angka batasnya harus sama dengan versi Android; ubah keduanya.
import type { GambarRgb } from './proses';

export type MasalahCahaya = 'membelakangi' | 'gelap' | 'silau' | 'samping';

export const PESAN_CAHAYA: Record<MasalahCahaya, string> = {
  membelakangi: 'Jangan membelakangi cahaya',
  gelap: 'Terlalu gelap, cari tempat lebih terang',
  silau: 'Terlalu silau, menjauh dari lampu',
  samping: 'Hadapkan wajah ke arah cahaya',
};

export interface NilaiCahaya {
  /** Rata-rata terang bagian tengah wajah (0–255). */
  wajah: number;
  /** Rata-rata di luar wajah, setinggi dagu ke atas. Null = tidak terlihat. */
  latar: number | null;
  /** Rata-rata separuh kiri & kanan wajah. */
  kiri: number;
  kanan: number;
  /** Bagian wajah yang putih rata (0–1). */
  bagianSilau: number;
}

/**
 * Sengaja longgar: kulit gelap di cahaya bagus juga terbaca rendah, jadi yang
 * ditandai hanya cahaya yang jelas buruk. Tidak pernah menolak absen.
 */
export function masalahCahaya(n: NilaiCahaya | null): MasalahCahaya | null {
  if (!n) return null;
  if (n.latar !== null && n.wajah < 90 && n.latar - n.wajah >= 70) return 'membelakangi';
  if (n.wajah < 50) return 'gelap';
  if (n.bagianSilau >= 0.3) return 'silau';
  const redup = Math.min(n.kiri, n.kanan);
  const terang = Math.max(n.kiri, n.kanan);
  if (terang - redup >= 40 && redup < terang * 0.45) return 'samping';
  return null;
}

const jepit = (n: number, min: number, maks: number) => Math.min(Math.max(n, min), maks);

/** Ukur cahaya dari kotak wajah. Null kalau kotaknya di luar gambar. */
export function ukurCahaya(
  gambar: GambarRgb,
  kotak: { kiri: number; atas: number; lebarKotak: number; tinggiKotak: number },
): NilaiCahaya | null {
  const LANGKAH_WAJAH = 4;
  const LANGKAH_LATAR = 8;
  const { lebar, tinggi, data } = gambar;
  const { kiri, atas, lebarKotak, tinggiKotak } = kotak;
  const terang = (x: number, y: number) => {
    const i = (y * lebar + x) * 3;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };

  // Bagian tengah kotak saja, supaya rambut & latar tidak ikut terhitung.
  const tengah = kiri + lebarKotak / 2;
  const x0 = jepit(Math.ceil(kiri + lebarKotak * 0.2), 0, lebar);
  const x1 = jepit(Math.floor(kiri + lebarKotak * 0.8), 0, lebar);
  const y0 = jepit(Math.ceil(atas + tinggiKotak * 0.2), 0, tinggi);
  const y1 = jepit(Math.floor(atas + tinggiKotak * 0.85), 0, tinggi);
  let jumlahKiri = 0, nKiri = 0, jumlahKanan = 0, nKanan = 0, silau = 0;
  for (let y = y0; y < y1; y += LANGKAH_WAJAH) {
    for (let x = x0; x < x1; x += LANGKAH_WAJAH) {
      const t = terang(x, y);
      if (t >= 249.5) silau++;
      if (x < tengah) {
        jumlahKiri += t;
        nKiri++;
      } else {
        jumlahKanan += t;
        nKanan++;
      }
    }
  }
  if (nKiri === 0 || nKanan === 0) return null;

  // Latar: di luar kotak yang dilebarkan (rambut/kerudung), dari atas gambar
  // sampai dagu. Di bawah dagu isinya baju, bukan cahaya ruangan.
  const kiriLuar = kiri - lebarKotak * 0.25;
  const kananLuar = kiri + lebarKotak * 1.25;
  const atasLuar = atas - tinggiKotak * 0.35;
  const dagu = jepit(atas + tinggiKotak, 0, tinggi);
  let jumlahLatar = 0, nLatar = 0;
  for (let y = 0; y < dagu; y += LANGKAH_LATAR) {
    for (let x = 0; x < lebar; x += LANGKAH_LATAR) {
      if (y >= atasLuar && x >= kiriLuar && x <= kananLuar) continue;
      jumlahLatar += terang(x, y);
      nLatar++;
    }
  }

  const n = nKiri + nKanan;
  return {
    wajah: (jumlahKiri + jumlahKanan) / n,
    latar: nLatar < 50 ? null : jumlahLatar / nLatar,
    kiri: jumlahKiri / nKiri,
    kanan: jumlahKanan / nKanan,
    bagianSilau: silau / n,
  };
}
