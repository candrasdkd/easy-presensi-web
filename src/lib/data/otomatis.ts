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
  /** Mengunduh data server; panggilan bersamaan memakai proses yang sama. */
  jalankan: () => Promise<unknown>;
  sedangJalan: () => boolean;
  /** Sinkron otomatis hanya kalau true (mis. tidak wajib update). */
  boleh?: () => boolean;
  berkalaMs?: number;
  jedaKembaliMs?: number;
  sekarang?: () => number;
}

/**
 * Selama `mulai` (sudah login) dan ada jaringan, data server diunduh sendiri
 * (absen dari perangkat ini hanya terkirim lewat tombol Sinkron):
 * - saat dibuka dan saat jaringan menyala lagi;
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
  private coba: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private jadwal: number | null = null;

  constructor(o: OpsiOtomatis) {
    this.o = { boleh: () => true, berkalaMs: 5 * 60_000, jedaKembaliMs: 60_000, sekarang: () => Date.now(), ...o };
  }

  mulai() {
    this.aktif = true;
  }

  berhenti() {
    this.aktif = false;
    this.tahuJaringan = false;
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
    this.coba = this.o.sekarang();
  }

  saatSelesai(berhasil: boolean) {
    this.gagal = berhasil ? 0 : this.gagal + 1;
    this.jadwalkan(this.jedaSetelahSelesai());
  }

  private async otomatis() {
    this.jadwal = null;
    // Yang sedang berjalan juga mengunduh; jadwal berikutnya dibuat saat
    // ia selesai (saatSelesai).
    if (!this.aktif || this.latar || this.o.sedangJalan()) return;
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
      keterangan: belum ? `${belum} data belum dikirim · tersimpan di perangkat` : 'Absen tetap bisa, tersimpan di perangkat',
    };
  }
  if (s.galat != null) {
    return galatJaringan(s.galat)
      ? {
          jenis: 'tanpaInternet',
          label: 'Tidak ada internet',
          labelPendek: 'Offline',
          keterangan: belum ? `${belum} data belum dikirim · tersimpan di perangkat` : 'Dicoba lagi otomatis',
        }
      : { jenis: 'gagal', label: 'Gagal sinkron', labelPendek: 'Gagal', keterangan: 'Dicoba lagi otomatis' };
  }
  const kapan = s.selesai ?? terakhir;
  return {
    jenis: 'online',
    label: 'Online',
    labelPendek: 'Online',
    keterangan: belum ? `${belum} data belum dikirim · tekan Sinkron` : kapan === null ? 'Belum pernah sinkron' : `Diperbarui ${relatif(kapan, sekarang)}`,
  };
}
