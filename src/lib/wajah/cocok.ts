// Port `lib/core/face/face_matcher.dart`.
export interface SampelWajah {
  idJamaah: string;
  embedding: Float32Array;
}

export type StatusCocok = 'hadir' | 'ragu' | 'tidakDikenali';

export interface SkorJamaah {
  idJamaah: string;
  skor: number;
}

export interface HasilCocok {
  status: StatusCocok;
  peringkat: SkorJamaah[];
}

export function normalisasiL2(v: ArrayLike<number>): Float32Array {
  let jumlah = 0;
  for (let i = 0; i < v.length; i++) jumlah += v[i] * v[i];
  const panjang = Math.sqrt(jumlah);
  const hasil = new Float32Array(v.length);
  if (panjang === 0) return hasil;
  for (let i = 0; i < v.length; i++) hasil[i] = v[i] / panjang;
  return hasil;
}

export function kemiripan(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) throw new Error(`Panjang sidik wajah berbeda: ${a.length} vs ${b.length}`);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na === 0 || nb === 0 ? 0 : dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function cocokkan(
  kueri: ArrayLike<number>,
  sampel: Iterable<SampelWajah>,
  ambang = 0.75,
  selisihMinimal = 0.1,
): HasilCocok {
  const terbaik = new Map<string, number>();
  for (const s of sampel) {
    const skor = kemiripan(kueri, s.embedding);
    const lama = terbaik.get(s.idJamaah);
    if (lama === undefined || skor > lama) terbaik.set(s.idJamaah, skor);
  }
  const peringkat = [...terbaik].map(([idJamaah, skor]) => ({ idJamaah, skor })).sort((a, b) => b.skor - a.skor);
  let status: StatusCocok = 'hadir';
  if (peringkat.length === 0 || peringkat[0].skor < ambang) status = 'tidakDikenali';
  else if (peringkat.length > 1 && peringkat[0].skor - peringkat[1].skor < selisihMinimal) status = 'ragu';
  return { status, peringkat };
}

/**
 * Penjelasan angka untuk hasil yang gagal, supaya pengurus tahu nyaris lolos
 * atau jauh. Tanpa nama, karena layarnya terlihat semua orang.
 */
export function rincianSkor(h: HasilCocok, ambang = 0.75): string | undefined {
  // Dipotong, bukan dibulatkan: 0,748 tidak boleh tampil "0,75 · perlu 0,75".
  const angka = (s: number) => (Math.floor(s * 100 + 1e-6) / 100).toFixed(2).replace('.', ',');
  const [terbaik, kedua] = h.peringkat;
  if (!terbaik || h.status === 'hadir') return undefined;
  if (h.status === 'tidakDikenali') return `Kemiripan ${angka(terbaik.skor)} · perlu ${angka(ambang)}`;
  return `Kemiripan ${angka(terbaik.skor)}` + (kedua ? ` · orang kedua ${angka(kedua.skor)}` : '');
}

/**
 * Port `GabungFrame`: kalau frame pertama sangat yakin (≥ ambang + 0,05)
 * langsung diputuskan; kalau belum, ambil sampai [maksFrame] frame dan pakai
 * yang terbaik. Frame yang menunjuk orang berbeda → "ragu", tidak menebak.
 */
export class GabungFrame {
  private frame: HasilCocok[] = [];

  constructor(
    private readonly ambang = 0.75,
    private readonly selisih = 0.1,
    private readonly maksFrame = 3,
    private readonly yakinLangsung = 0.05,
  ) {}

  get sedangMengumpulkan() {
    return this.frame.length > 0;
  }

  reset() {
    this.frame = [];
  }

  tambah(sidik: ArrayLike<number>, sampel: Iterable<SampelWajah>): HasilCocok | null {
    const h = cocokkan(sidik, sampel, this.ambang, this.selisih);
    this.frame.push(h);
    if (h.status === 'hadir' && h.peringkat[0].skor >= this.ambang + this.yakinLangsung) return this.selesai(h);
    if (this.frame.length < this.maksFrame) return null;
    return this.selesai(this.putuskan());
  }

  private putuskan(): HasilCocok {
    const hadir = this.frame.filter((f) => f.status === 'hadir').sort((a, b) => b.peringkat[0].skor - a.peringkat[0].skor);
    if (hadir.length) {
      const orang = new Set(hadir.map((f) => f.peringkat[0].idJamaah));
      return orang.size === 1 ? hadir[0] : { status: 'ragu', peringkat: hadir[0].peringkat };
    }
    return [...this.frame].sort((a, b) => (b.peringkat[0]?.skor ?? 0) - (a.peringkat[0]?.skor ?? 0))[0];
  }

  private selesai(h: HasilCocok) {
    this.frame = [];
    return h;
  }
}
