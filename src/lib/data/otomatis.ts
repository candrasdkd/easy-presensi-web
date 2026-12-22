// Penjadwal sinkron otomatis dan penanda online/offline. Aturannya sama
// dengan `layanan_sinkron.dart` & `penanda_sinkron.dart` di app Android.

export interface StatusSinkron {
  /** Ada jaringan menurut browser. Belum tentu internetnya jalan. */
  online: boolean;
  berjalan: boolean;
  /** Langkah yang sedang dikerjakan, selama `berjalan`. */
  kabar: string | null;
  /** Galat sinkron terakhir; null kalau yang terakhir berhasil. */
  galat: unknown;
  /** Waktu (ms) sinkron terakhir yang berhasil. */
  selesai: number | null;
}

export interface OpsiOtomatis {
  /** Menjalankan sinkron; panggilan bersamaan memakai proses yang sama. */
  jalankan: () => Promise<unknown>;
  sedangJalan: () => boolean;
  /** Sinkron otomatis hanya kalau true (mis. tidak wajib update). */
  boleh?: () => boolean;
  jedaPerubahanMs?: number;
  berkalaMs?: number;
  jedaKembaliMs?: number;
  sekarang?: () => number;
}

/**
 * Selama `mulai` (sudah login) dan ada jaringan, sinkron jalan sendiri:
 * - saat dibuka dan saat jaringan menyala lagi;
 * - beberapa detik setelah ada data baru (absen);
 * - tiap 5 menit, untuk menarik jamaah & wajah dari perangkat lain;
 * - saat tab tampil lagi, kalau percobaan terakhir sudah lewat 1 menit.
 * Kalau gagal, percobaan berikutnya makin jarang (30 dtk, 1, 2, 4 menit,
 * lalu tiap 5 menit) sampai berhasil atau jaringan menyala lagi.
 *
 * `saatMulai` / `saatSelesai` dipanggil untuk SETIAP sinkron, termasuk dari
 * tombol, supaya jadwalnya ikut menyesuaikan.
 */
export class SinkronOtomatis {
  private readonly o: Required<OpsiOtomatis>;
  private aktif = false;
  private latar = false;
  private online = true;
  private tahuJaringan = false;
  private gagal = 0;
  private belum: number | null = null;
  private coba: number | null = null;
  private perluLagi = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private jadwal: number | null = null;

  constructor(o: OpsiOtomatis) {
    this.o = { boleh: () => true, jedaPerubahanMs: 5_000, berkalaMs: 5 * 60_000, jedaKembaliMs: 60_000, sekarang: () => Date.now(), ...o };
  }

  mulai() {
    this.aktif = true;
  }

  berhenti() {
    this.aktif = false;
    this.tahuJaringan = false;
    this.belum = null;
    this.batal();
  }

  /** Event pertama = keadaan saat ini. */
  saatJaringan(ada: boolean) {
    const pertama = !this.tahuJaringan;
    const dulu = this.online;
    this.tahuJaringan = true;
    this.online = ada;
    if (!ada) this.batal();
    else if (pertama || !dulu) {
      this.gagal = 0;
      this.jadwalkan(pertama ? 0 : 2_000);
    }
  }

  /** Jumlah data belum terkirim. Hanya kenaikan (data baru) yang memicu. */
  saatBelum(n: number) {
    const dulu = this.belum;
    this.belum = n;
    if (dulu === null || n <= dulu) return;
    if (this.o.sedangJalan()) this.perluLagi = true;
    else if (this.gagal === 0) this.jadwalkan(this.o.jedaPerubahanMs);
  }

  keLatar() {
    this.latar = true;
    this.batal();
  }

  kembali() {
    if (!this.latar) return;
    this.latar = false;
    const lama = this.coba === null || this.o.sekarang() - this.coba >= this.o.jedaKembaliMs;
    this.jadwalkan(lama ? 0 : this.jedaSetelahSelesai());
  }

  saatMulai() {
    this.batal();
    this.perluLagi = false;
    this.coba = this.o.sekarang();
  }

  saatSelesai(berhasil: boolean) {
    this.gagal = berhasil ? 0 : this.gagal + 1;
    const lagi = this.perluLagi && berhasil;
    this.perluLagi = false;
    this.jadwalkan(lagi ? this.o.jedaPerubahanMs : this.jedaSetelahSelesai());
  }

  private async otomatis() {
    this.jadwal = null;
    if (!this.aktif || this.latar) return;
    if (this.o.sedangJalan()) {
      this.perluLagi = true;
      return;
    }
    let ok = false;
    try {
      ok = this.online && this.o.boleh();
    } catch {
      ok = false;
    }
    if (!ok) {
      this.jadwalkan(this.o.berkalaMs);
      return;
    }
    try {
      await this.o.jalankan();
    } catch {
      // Sudah tercatat di status; dicoba lagi sesuai jadwal (saatSelesai).
    }
  }

  private jedaSetelahSelesai() {
    if (this.gagal === 0) return this.o.berkalaMs;
    return Math.min(30_000 * 2 ** Math.min(this.gagal - 1, 10), this.o.berkalaMs);
  }

  /** Jadwal yang lebih cepat dipertahankan. */
  private jadwalkan(ms: number) {
    if (!this.aktif || this.latar || !this.tahuJaringan || !this.online) return;
    const pada = this.o.sekarang() + ms;
    if (this.jadwal !== null && this.jadwal <= pada) return;
    clearTimeout(this.timer);
    this.jadwal = pada;
    this.timer = setTimeout(() => void this.otomatis(), ms);
  }

  private batal() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.jadwal = null;
  }
}

/** Galat karena internet tidak jalan (bukan karena server menolak). */
export function galatJaringan(e: unknown): boolean {
  const pesan = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String(e.message) : String(e);
  return /failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(pesan);
}

export type JenisPenanda = 'online' | 'menyinkron' | 'offline' | 'tanpaInternet' | 'gagal';

export interface Penanda {
  jenis: JenisPenanda;
  label: string;
  /** Untuk tempat sempit (pojok layar scan). */
  labelPendek: string;
  keterangan: string;
}

export function relatif(ms: number, sekarang = Date.now()): string {
  const menit = Math.floor((sekarang - ms) / 60_000);
  if (menit < 1) return 'baru saja';
  if (menit < 60) return `${menit} menit lalu`;
  const jam = Math.floor(menit / 60);
  if (jam < 24) return `${jam} jam lalu`;
  return `${Math.floor(jam / 24)} hari lalu`;
}

/** `terakhir`: waktu sinkron terakhir yang tersimpan (ms), untuk setelah muat ulang. */
export function penandaSinkron(s: StatusSinkron, belum: number, terakhir: number | null = null, sekarang = Date.now()): Penanda {
  if (s.berjalan) return { jenis: 'menyinkron', label: 'Menyinkron', labelPendek: 'Sinkron', keterangan: s.kabar ?? 'Menghubungi server…' };
  if (!s.online) {
    return {
      jenis: 'offline',
      label: 'Offline',
      labelPendek: 'Offline',
      keterangan: belum ? `${belum} data dikirim otomatis saat ada internet` : 'Absen tetap bisa, tersimpan di perangkat',
    };
  }
  if (s.galat != null) {
    return galatJaringan(s.galat)
      ? {
          jenis: 'tanpaInternet',
          label: 'Tidak ada internet',
          labelPendek: 'Offline',
          keterangan: belum ? `${belum} data menunggu · dicoba lagi otomatis` : 'Dicoba lagi otomatis',
        }
      : { jenis: 'gagal', label: 'Gagal sinkron', labelPendek: 'Gagal', keterangan: 'Dicoba lagi otomatis' };
  }
  const kapan = s.selesai ?? terakhir;
  return {
    jenis: 'online',
    label: 'Online',
    labelPendek: 'Online',
    keterangan: belum ? `${belum} data segera dikirim` : kapan === null ? 'Belum pernah sinkron' : `Tersinkron ${relatif(kapan, sekarang)}`,
  };
}
