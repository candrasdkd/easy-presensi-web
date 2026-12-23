// Port `lib/core/db/sesi_db.dart`: satu sesi per tanggal per HP, absen tidak
// pernah menimpa catatan yang sudah ada.
import { formatTanggal, type AbsensiRow, type Cara, type DbPresensi, type SesiRow } from './db';
import type { BelumTerkirim } from './otomatis';

const akhirHari = (iso: string) => {
  const t = new Date(iso);
  return new Date(t.getFullYear(), t.getMonth(), t.getDate(), 23, 59, 59).toISOString();
};

/** Sesi hari ini milik HP ini yang masih terbuka (kalau ada). Hanya membaca, aman di liveQuery. */
export async function sesiTerbuka(db: DbPresensi, waktu = new Date()): Promise<SesiRow | undefined> {
  const hp = await db.baca('id_hp');
  if (!hp) return undefined;
  const s = await db.sesi.where({ tanggal: formatTanggal(waktu), idHp: hp }).toArray();
  return s.find((x) => x.status === 'buka');
}

/**
 * Buka sesi hari ini. Sesi terbuka hari ini dipakai lagi; sesi hari ini yang
 * sudah ditutup dibuka lagi; sesi hari lain yang lupa ditutup ditutup otomatis.
 */
export function bukaSesi(db: DbPresensi, opsi: { waktu?: Date; dibukaOleh?: string | null } = {}): Promise<SesiRow> {
  const sekarang = opsi.waktu ?? new Date();
  const tanggal = formatTanggal(sekarang);
  return db.transaction('rw', db.sesi, db.pengaturan, async () => {
    const hp = await db.idHp();
    const basi = await db.sesi.where('status').equals('buka').filter((s) => s.idHp === hp && s.tanggal !== tanggal).toArray();
    for (const s of basi) {
      await db.sesi.update(s.id, { status: 'tutup', jamTutup: akhirHari(s.jamBuka), ditutupOtomatis: true, statusUpload: 0 });
    }
    const hariIni = (await db.sesi.where({ tanggal, idHp: hp }).toArray()).sort((a, b) => b.jamBuka.localeCompare(a.jamBuka))[0];
    if (hariIni) {
      if (hariIni.status === 'buka') return hariIni;
      await db.sesi.update(hariIni.id, { status: 'buka', jamTutup: null, ditutupOtomatis: false, statusUpload: 0 });
      return (await db.sesi.get(hariIni.id))!;
    }
    const baru: SesiRow = {
      id: crypto.randomUUID(),
      tanggal,
      jamBuka: sekarang.toISOString(),
      jamTutup: null,
      dibukaOleh: opsi.dibukaOleh ?? null,
      idHp: hp,
      status: 'buka',
      ditutupOtomatis: false,
      statusUpload: 0,
    };
    await db.sesi.add(baru);
    return baru;
  });
}

export async function tutupSesi(db: DbPresensi, id: string, waktu = new Date()): Promise<void> {
  await db.sesi.update(id, { status: 'tutup', jamTutup: waktu.toISOString(), statusUpload: 0 });
}

export type HasilAbsen = { jenis: 'tercatat'; absen: AbsensiRow } | { jenis: 'sudah'; absen: AbsensiRow };

/** Catat kehadiran. Kalau sudah tercatat di tanggal itu (dari HP mana pun), tidak ditimpa. */
export function absen(
  db: DbPresensi,
  sesi: SesiRow,
  idJamaah: string,
  opsi: { cara: Cara; skor?: number | null; waktu?: Date },
): Promise<HasilAbsen> {
  return db.transaction('rw', db.absensi, db.pengaturan, async () => {
    const ada = await db.absensi.get([idJamaah, sesi.tanggal]);
    if (ada) return { jenis: 'sudah', absen: ada } as const;
    const baru: AbsensiRow = {
      idJamaah,
      tanggal: sesi.tanggal,
      idSesi: sesi.id,
      jamMasuk: (opsi.waktu ?? new Date()).toISOString(),
      cara: opsi.cara,
      skor: opsi.cara === 'wajah' ? (opsi.skor ?? null) : null,
      idHp: await db.idHp(),
      statusUpload: 0,
    };
    await db.absensi.add(baru);
    return { jenis: 'tercatat', absen: baru } as const;
  });
}

/**
 * Menghapus data jamaah, sidik wajah, sesi, absensi, PIN admin, dan posisi
 * sinkron dari perangkat ini, mis. saat keluar akun di iPhone yang dipakai
 * bergantian. ID perangkat tetap. Ditolak kalau masih ada data yang belum
 * terkirim, supaya absensi tidak hilang. Semua bisa diunduh lagi lewat sinkron.
 */
export async function hapusDataPerangkat(db: DbPresensi): Promise<void> {
  await db.transaction('rw', [db.jamaah, db.wajah, db.sesi, db.absensi, db.pengaturan], async () => {
    const belum = await jumlahBelumTerkirim(db);
    if (belum > 0) throw new Error(`Masih ada ${belum} data yang belum dikirim. Kirim dulu.`);
    await Promise.all([db.jamaah.clear(), db.wajah.clear(), db.sesi.clear(), db.absensi.clear()]);
    await db.pengaturan.where('kunci').notEqual('id_hp').delete();
  });
}

/** Data perangkat ini yang belum terkirim, dirinci per jenis. */
export async function hitungBelumTerkirim(db: DbPresensi): Promise<BelumTerkirim> {
  const [sesi, absensi] = await Promise.all([db.sesi.where('statusUpload').equals(0).count(), db.absensi.where('statusUpload').equals(0).count()]);
  return { sesi, absensi };
}

export const jumlahBelumTerkirim = (db: DbPresensi): Promise<number> => hitungBelumTerkirim(db).then((b) => b.sesi + b.absensi);
