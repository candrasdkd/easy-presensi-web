// Penjadwal sinkron otomatis dan penanda online/offline. Aturannya sama
// dengan `layanan_sinkron.dart` & `penanda_sinkron.dart` di app Android.

export interface StatusSinkron {
  /** Ada jaringan menurut browser. Belum tentu internetnya jalan. */
  online: boolean;
  berjalan: boolean;
  /** Yang sedang / terakhir berjalan dari tombol (mengirim), bukan unduhan otomatis. */
  kirim: boolean;
  /** Langkah yang sedang dikerjakan, selama `berjalan`. */
  kabar: string | null;
  /** Galat sinkron terakhir; null kalau yang terakhir berhasil. */
  galat: unknown;
  /** Galat pengiriman terakhir; bertahan sampai data dikirim lagi, supaya sebabnya sempat dibaca. */
  galatKirim: unknown;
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
  if (s.berjalan) return { jenis: 'menyinkron', label: s.kirim ? 'Mengirim' : 'Memperbarui', labelPendek: 'Memuat', keterangan: s.kabar ?? 'Menghubungi server…' };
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
      : { jenis: 'gagal', label: 'Ada masalah', labelPendek: 'Gagal', keterangan: 'Lihat Kirim data di beranda' };
  }
  const kapan = s.selesai ?? terakhir;
  return {
    jenis: 'online',
    label: 'Online',
    labelPendek: 'Online',
    keterangan: belum ? `${belum} data belum dikirim` : kapan === null ? 'Belum ada data dari server' : `Diperbarui ${relatif(kapan, sekarang)}`,
  };
}

/** Penjelasan galat untuk pengurus: apa yang terjadi dan harus berbuat apa. */
export function pesanGalat(e: unknown): string {
  if (galatJaringan(e)) return 'Tidak ada internet. Coba lagi saat ada sinyal.';
  const kode = typeof e === 'object' && e && 'code' in e ? String(e.code) : '';
  const pesan = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String(e.message) : String(e);
  if (kode === '42501') return 'Akun ini belum diizinkan mengirim data. Minta pengelola server menjadikannya admin.';
  if (kode === 'PGRST204' || kode === '42703') return 'Server belum siap menerima data ini. Minta pengelola server menjalankan file SQL terbaru.';
  return /[.!?]$/.test(pesan) ? pesan : `${pesan}.`;
}

/** Data perangkat ini yang belum terkirim, per jenis. */
export interface BelumTerkirim {
  absensi: number;
  sesi: number;
}

export const teksBelum = (b: BelumTerkirim) => [b.absensi && `${b.absensi} absen`, b.sesi && `${b.sesi} sesi`].filter(Boolean).join(' · ');

export type JenisKirim = 'terkirim' | 'menunggu' | 'berjalan' | 'offline' | 'gagal' | 'kosong';

export interface KeadaanKirim {
  jenis: JenisKirim;
  judul: string;
  keterangan: string;
  /** Teks tombol; null = tidak ada yang perlu ditekan. */
  tombol: string | null;
  /** Tombolnya hal utama yang harus dilakukan, bukan sekadar pilihan. */
  utama: boolean;
}

/**
 * Jawaban untuk "data di perangkat ini sudah masuk server belum, dan saya
 * harus apa?". Sama dengan `keadaan_kirim.dart` di Android. Istilahnya hanya
 * dua: **kirim** (ditekan sendiri) dan **ambil** (otomatis). Unduhan otomatis
 * tidak pernah menutupi kabar bahwa masih ada data yang belum dikirim.
 */
export function keadaanKirim(s: StatusSinkron, belum: BelumTerkirim, terakhir: number | null = null, sekarang = Date.now()): KeadaanKirim {
  const n = belum.absensi + belum.sesi;
  const mengambil = s.berjalan && !s.kirim;
  const kapan = s.selesai ?? terakhir;
  const kabar = s.kabar ?? 'Menghubungi server…';

  if (s.berjalan && s.kirim) {
    // Semua sudah masuk server (atau memang tidak ada yang dikirim) tapi
    // langkah terakhirnya belum selesai.
    if (!n && kabar.startsWith('Mengirim')) return { jenis: 'berjalan', judul: 'Hampir selesai', keterangan: 'Memeriksa sekali lagi…', tombol: null, utama: false };
    return { jenis: 'berjalan', judul: n ? 'Sedang mengirim data' : 'Sedang mengambil data', keterangan: kabar, tombol: null, utama: false };
  }
  if (!s.online || (s.galat != null && galatJaringan(s.galat))) {
    return n
      ? { jenis: 'offline', judul: `${n} data menunggu internet`, keterangan: 'Aman tersimpan di perangkat ini. Kirim nanti saat ada internet.', tombol: 'Coba kirim', utama: false }
      : { jenis: 'offline', judul: 'Tidak ada internet', keterangan: 'Absen tetap bisa dipakai dan tersimpan di perangkat ini.', tombol: 'Coba lagi', utama: false };
  }
  // Pengiriman yang putus karena internet boleh langsung dicoba lagi, jadi
  // kembali ke "belum dikirim" begitu internet jalan.
  const masalah = n === 0 ? s.galat : s.galatKirim != null && !galatJaringan(s.galatKirim) ? s.galatKirim : null;
  if (masalah != null) {
    return {
      jenis: 'gagal',
      judul: n ? 'Gagal mengirim data' : 'Gagal mengambil data',
      keterangan: `${pesanGalat(masalah)} Data di perangkat ini tetap aman.`,
      tombol: 'Coba lagi',
      utama: true,
    };
  }
  if (n) {
    return {
      jenis: 'menunggu',
      judul: `${n} data belum dikirim`,
      keterangan: 'Baru tersimpan di perangkat ini. Tekan Kirim supaya masuk ke server dan terlihat di HP lain.',
      tombol: 'Kirim sekarang',
      utama: true,
    };
  }
  if (kapan === null) {
    return mengambil
      ? { jenis: 'berjalan', judul: 'Sedang mengambil data', keterangan: kabar, tombol: null, utama: false }
      : { jenis: 'kosong', judul: 'Belum ada data dari server', keterangan: 'Ambil dulu data jamaah dan wajah yang sudah ada di server.', tombol: 'Ambil data', utama: true };
  }
  return {
    jenis: 'terkirim',
    judul: 'Semua data sudah terkirim',
    keterangan: mengambil ? 'Mengambil data terbaru…' : `Data terbaru diambil ${relatif(kapan, sekarang)}.`,
    tombol: mengambil ? null : 'Ambil data terbaru',
    utama: false,
  };
}
