// Database lokal di browser (IndexedDB lewat Dexie). Bentuknya mengikuti
// tabel drift app Android supaya sinkronnya sama persis.
import Dexie, { type EntityTable } from 'dexie';

export interface JamaahRow {
  id: string;
  nama: string;
  panggilan: string | null;
  kelompok: string | null;
  deleted: boolean;
}

export interface WajahRow {
  id: string;
  idJamaah: string;
  embedding: Float32Array;
  versiModel: string;
  deleted: boolean;
}

export type StatusSesi = 'buka' | 'tutup';

export interface SesiRow {
  id: string;
  /** YYYY-MM-DD, jam HP (WIB). */
  tanggal: string;
  /** ISO 8601 UTC. */
  jamBuka: string;
  jamTutup: string | null;
  dibukaOleh: string | null;
  idHp: string;
  status: StatusSesi;
  ditutupOtomatis: boolean;
  /** 0 = belum terkirim, 1 = sudah. */
  statusUpload: 0 | 1;
}

export type Cara = 'wajah' | 'manual';

export interface AbsensiRow {
  idJamaah: string;
  tanggal: string;
  idSesi: string;
  jamMasuk: string;
  cara: Cara;
  skor: number | null;
  idHp: string;
  statusUpload: 0 | 1;
}

export interface PengaturanRow {
  kunci: string;
  nilai: string;
}

export class DbPresensi extends Dexie {
  jamaah!: EntityTable<JamaahRow, 'id'>;
  wajah!: EntityTable<WajahRow, 'id'>;
  sesi!: EntityTable<SesiRow, 'id'>;
  absensi!: Dexie.Table<AbsensiRow, [string, string]>;
  pengaturan!: EntityTable<PengaturanRow, 'kunci'>;

  constructor(nama = 'easy-presensi') {
    super(nama);
    this.version(1).stores({
      jamaah: 'id',
      wajah: 'id, idJamaah',
      sesi: 'id, [tanggal+idHp], status, statusUpload',
      // Kunci anti-duplikat sama dengan server: satu jamaah satu kali per tanggal.
      absensi: '[idJamaah+tanggal], tanggal, statusUpload',
      pengaturan: 'kunci',
    });
  }

  async baca(kunci: string): Promise<string | undefined> {
    return (await this.pengaturan.get(kunci))?.nilai;
  }

  async simpan(kunci: string, nilai: string): Promise<void> {
    await this.pengaturan.put({ kunci, nilai });
  }

  /** ID perangkat ini (dibuat sekali). Diawali "web-" supaya terlihat di rekap. */
  async idHp(): Promise<string> {
    const ada = await this.baca('id_hp');
    if (ada) return ada;
    const baru = `web-${crypto.randomUUID()}`;
    await this.simpan('id_hp', baru);
    return baru;
  }
}

export const db = new DbPresensi();

/** Tanggal lokal YYYY-MM-DD (sama dengan `formatTanggal` di Android). */
export function formatTanggal(t: Date): string {
  const d = (n: number) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${d(t.getMonth() + 1)}-${d(t.getDate())}`;
}

export function formatJam(iso: string): string {
  const t = new Date(iso);
  const d = (n: number) => String(n).padStart(2, '0');
  return `${d(t.getHours())}.${d(t.getMinutes())}`;
}

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const formatTanggalPanjang = (t: Date) =>
  `${HARI[t.getDay()]}, ${t.getDate()} ${BULAN[t.getMonth()]} ${t.getFullYear()}`;

export const namaTampil = (j?: Pick<JamaahRow, 'nama' | 'panggilan'>) => (j ? j.panggilan || j.nama : 'Jamaah');
