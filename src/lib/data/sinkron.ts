// Port `lib/core/sinkron/sinkron.dart`, versi web: unduh dulu (jamaah, wajah,
// sesi, absensi) lalu kirim sesi & absensi. Web tidak mengubah data jamaah
// atau wajah, jadi keduanya hanya diunduh. `jalankan(kabar, false)` hanya
// mengunduh (sinkron otomatis); absen baru terkirim lewat tombol Sinkron.
import type { DbPresensi, SesiRow, AbsensiRow } from './db';

export interface ServerSinkron {
  /** Baris yang updated_at-nya > [sejak] (null = semua), urut updated_at. */
  ambil(tabel: string, sejak: string | null, dari: number, jumlah: number): Promise<Record<string, unknown>[]>;
  /** Upsert. [abaikanDuplikat] = baris yang sudah ada di server tidak ditimpa. */
  kirim(tabel: string, baris: Record<string, unknown>[], kunci: string, abaikanDuplikat?: boolean): Promise<void>;
}

export interface HasilSinkron {
  diterima: Record<string, number>;
  terkirim: Record<string, number>;
  /** False kalau hanya mengunduh: tidak ada yang dikirim. */
  kirim: boolean;
}

const TUMPANG_MS = 2 * 60 * 1000;
const TABEL = ['jamaah', 'wajah', 'sesi', 'absensi'] as const;

const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());

/** Isi dua baris sama (termasuk embedding), tidak termasuk kolom [abaikan]. */
function sama(a: object | undefined, b: object, abaikan: string[] = []): boolean {
  if (!a) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const kunci = Object.keys(y).filter((k) => !abaikan.includes(k));
  if (Object.keys(x).filter((k) => !abaikan.includes(k)).length !== kunci.length) return false;
  return kunci.every((k) => {
    const v = x[k];
    const w = y[k];
    if (ArrayBuffer.isView(v) && ArrayBuffer.isView(w)) {
      const p = v as unknown as ArrayLike<number>;
      const q = w as unknown as ArrayLike<number>;
      return p.length === q.length && Array.prototype.every.call(p, (n: number, i: number) => n === q[i]);
    }
    return v === w;
  });
}

export class MesinSinkron {
  constructor(
    private readonly db: DbPresensi,
    private readonly server: ServerSinkron,
    private readonly versiModel: string,
    private readonly ukuranHalaman = 500,
  ) {}

  async jalankan(kabar?: (s: string) => void, kirim = true): Promise<HasilSinkron> {
    const diterima: Record<string, number> = {};
    for (const t of TABEL) {
      kabar?.(`Mengambil data ${t}…`);
      diterima[t] = await this.unduh(t);
    }
    if (!kirim) {
      await this.db.simpan('last_sync_at', new Date().toISOString());
      return { diterima, terkirim: {}, kirim: false };
    }
    kabar?.('Mengirim sesi…');
    const terkirim = { sesi: await this.kirimSesi(), absensi: 0 };
    kabar?.('Mengirim absensi…');
    terkirim.absensi = await this.kirimAbsensi();
    await this.db.simpan('last_sync_at', new Date().toISOString());
    return { diterima, terkirim, kirim: true };
  }

  private async unduh(tabel: (typeof TABEL)[number]): Promise<number> {
    const kunci = `kursor_${tabel}`;
    const kursor = (await this.db.baca(kunci)) ?? null;
    const sejak = kursor ? new Date(new Date(kursor).getTime() - TUMPANG_MS).toISOString() : null;
    let total = 0;
    let terbaru = kursor;
    for (let dari = 0; ; dari += this.ukuranHalaman) {
      const baris = await this.server.ambil(tabel, sejak, dari, this.ukuranHalaman);
      if (baris.length === 0) break;
      await this.db.transaction('rw', [this.db.jamaah, this.db.wajah, this.db.sesi, this.db.absensi], async () => {
        for (const b of baris) {
          if (await this.simpanDariServer(tabel, b)) total++;
          const u = b.updated_at as string | undefined;
          if (u && (!terbaru || new Date(u) > new Date(terbaru))) terbaru = u;
        }
      });
      if (baris.length < this.ukuranHalaman) break;
    }
    if (terbaru && terbaru !== kursor) await this.db.simpan(kunci, terbaru);
    return total;
  }

  /**
   * True kalau isi baris di perangkat berubah (baris baru atau isinya beda).
   * Baris yang sama persis dilewati: unduhan selalu mengulang beberapa menit
   * terakhir, dan absen yang baru terkirim ikut kembali.
   */
  private async simpanDariServer(tabel: string, b: Record<string, unknown>): Promise<boolean> {
    switch (tabel) {
      case 'jamaah': {
        const baru = {
          id: b.id as string,
          nama: b.nama as string,
          panggilan: (b.nama_panggilan as string | null) ?? null,
          kelompok: (b.kelompok as string | null) ?? null,
          deleted: Boolean(b.deleted),
        };
        if (sama(await this.db.jamaah.get(baru.id), baru)) return false;
        await this.db.jamaah.put(baru);
        return true;
      }
      case 'wajah': {
        const angka = (b.embedding as number[] | null) ?? [];
        if (b.deleted || b.versi_model !== this.versiModel || angka.length === 0) {
          if (!(await this.db.wajah.get(b.id as string))) return false;
          await this.db.wajah.delete(b.id as string);
          return true;
        }
        const baru = {
          id: b.id as string,
          idJamaah: b.id_jamaah as string,
          embedding: Float32Array.from(angka),
          versiModel: b.versi_model as string,
          deleted: false,
        };
        if (sama(await this.db.wajah.get(baru.id), baru)) return false;
        await this.db.wajah.put(baru);
        return true;
      }
      case 'sesi': {
        const lokal = await this.db.sesi.get(b.id as string);
        if (lokal && lokal.statusUpload === 0) return false;
        const tutup = iso(b.jam_tutup);
        const baru: SesiRow = {
          id: b.id as string,
          tanggal: b.tanggal as string,
          jamBuka: iso(b.jam_buka)!,
          jamTutup: tutup,
          dibukaOleh: (b.dibuka_oleh as string | null) ?? null,
          idHp: b.id_hp as string,
          status: tutup == null ? 'buka' : 'tutup',
          ditutupOtomatis: Boolean(b.ditutup_otomatis),
          statusUpload: 1,
        };
        if (sama(lokal, baru)) return false;
        await this.db.sesi.put(baru);
        return !lokal || !sama(lokal, baru, ['statusUpload']);
      }
      case 'absensi': {
        // Catatan di server selalu menang: dialah yang pertama tercatat.
        const baru: AbsensiRow = {
          idJamaah: b.id_jamaah as string,
          tanggal: b.tanggal as string,
          idSesi: b.id_sesi as string,
          jamMasuk: iso(b.jam_masuk)!,
          cara: b.cara as AbsensiRow['cara'],
          skor: (b.skor as number | null) ?? null,
          idHp: b.id_hp as string,
          statusUpload: 1,
        };
        const lokal = await this.db.absensi.get([baru.idJamaah, baru.tanggal]);
        if (sama(lokal, baru)) return false;
        await this.db.absensi.put(baru);
        // Absen sendiri yang baru terkirim hanya berganti tanda terkirimnya.
        return !lokal || !sama(lokal, baru, ['statusUpload']);
      }
    }
    return false;
  }

  private *potong<T>(semua: T[]): Generator<T[]> {
    for (let i = 0; i < semua.length; i += this.ukuranHalaman) yield semua.slice(i, i + this.ukuranHalaman);
  }

  private async kirimSesi(): Promise<number> {
    const semua = await this.db.sesi.where('statusUpload').equals(0).toArray();
    for (const bagian of this.potong(semua)) {
      await this.server.kirim(
        'sesi',
        bagian.map((s) => ({
          id: s.id,
          tanggal: s.tanggal,
          jam_buka: s.jamBuka,
          jam_tutup: s.jamTutup,
          dibuka_oleh: s.dibukaOleh,
          id_hp: s.idHp,
          ditutup_otomatis: s.ditutupOtomatis,
        })),
        'id',
      );
      // Tandai terkirim hanya kalau tidak berubah selama dikirim.
      for (const s of bagian) {
        await this.db.sesi
          .where('id')
          .equals(s.id)
          .filter((x: SesiRow) => x.statusUpload === 0 && x.status === s.status && x.jamTutup === s.jamTutup)
          .modify({ statusUpload: 1 });
      }
    }
    return semua.length;
  }

  private async kirimAbsensi(): Promise<number> {
    const semua = await this.db.absensi.where('statusUpload').equals(0).toArray();
    for (const bagian of this.potong(semua)) {
      await this.server.kirim(
        'absensi',
        bagian.map((a) => ({
          id_jamaah: a.idJamaah,
          tanggal: a.tanggal,
          id_sesi: a.idSesi,
          jam_masuk: a.jamMasuk,
          cara: a.cara,
          skor: a.skor,
          id_hp: a.idHp,
        })),
        'id_jamaah,tanggal',
        true,
      );
      for (const a of bagian) await this.db.absensi.update([a.idJamaah, a.tanggal], { statusUpload: 1 });
    }
    return semua.length;
  }
}
