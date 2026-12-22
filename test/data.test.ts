import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DbPresensi } from '../src/lib/data/db';
import { absen, bukaSesi, hapusDataPerangkat, jumlahBelumTerkirim, sesiTerbuka, tutupSesi } from '../src/lib/data/sesi';
import { MesinSinkron, type ServerSinkron } from '../src/lib/data/sinkron';

let db: DbPresensi;
let n = 0;
beforeEach(async () => {
  db = new DbPresensi(`uji-${n++}`);
  await db.open();
});

describe('sesi & absen', () => {
  it('satu sesi per tanggal, dibuka lagi kalau sudah ditutup', async () => {
    const a = await bukaSesi(db, { waktu: new Date(2026, 11, 20, 19) });
    expect(await bukaSesi(db, { waktu: new Date(2026, 11, 20, 20) })).toEqual(a);
    await tutupSesi(db, a.id, new Date(2026, 11, 20, 21));
    const b = await bukaSesi(db, { waktu: new Date(2026, 11, 20, 21, 30) });
    expect(b.id).toBe(a.id);
    expect(b.status).toBe('buka');
    expect(b.jamTutup).toBeNull();
  });

  it('sesi kemarin yang lupa ditutup ditutup otomatis', async () => {
    const kemarin = await bukaSesi(db, { waktu: new Date(2026, 11, 19, 19) });
    const hari = await bukaSesi(db, { waktu: new Date(2026, 11, 20, 19) });
    expect(hari.id).not.toBe(kemarin.id);
    const k = (await db.sesi.get(kemarin.id))!;
    expect(k.status).toBe('tutup');
    expect(k.ditutupOtomatis).toBe(true);
    expect(new Date(k.jamTutup!).getHours()).toBe(23);
    expect((await sesiTerbuka(db, new Date(2026, 11, 20, 22)))?.id).toBe(hari.id);
  });

  it('sesiTerbuka hanya membaca (perangkat baru tanpa ID)', async () => {
    expect(await sesiTerbuka(db)).toBeUndefined();
    expect(await db.baca('id_hp')).toBeUndefined();
  });

  it('absen tidak pernah menimpa', async () => {
    const s = await bukaSesi(db, { waktu: new Date(2026, 11, 20, 19) });
    const r1 = await absen(db, s, 'j1', { cara: 'wajah', skor: 0.81, waktu: new Date(2026, 11, 20, 19, 5) });
    const r2 = await absen(db, s, 'j1', { cara: 'manual' });
    expect(r1.jenis).toBe('tercatat');
    expect(r2.jenis).toBe('sudah');
    expect(r2.absen.cara).toBe('wajah');
    expect(r2.absen.skor).toBeCloseTo(0.81);
    expect((await absen(db, s, 'j2', { cara: 'manual', skor: 0.9 })).absen.skor).toBeNull();
    expect(await jumlahBelumTerkirim(db)).toBe(3);
  });
});

describe('hapus data perangkat', () => {
  it('ditolak selama ada absen belum terkirim', async () => {
    const s = await bukaSesi(db, { waktu: new Date(2026, 11, 20, 19) });
    await absen(db, s, 'j1', { cara: 'manual' });
    await expect(hapusDataPerangkat(db)).rejects.toThrow('belum terkirim');
    expect(await db.absensi.count()).toBe(1);
  });

  it('semua terkirim: data, PIN & posisi sinkron dihapus, ID perangkat tetap', async () => {
    await db.jamaah.put({ id: 'j1', nama: 'Satu', panggilan: null, kelompok: null, deleted: false });
    await db.wajah.put({ id: 'w1', idJamaah: 'j1', embedding: new Float32Array([1, 0]), versiModel: 'm', deleted: false });
    const s = await bukaSesi(db, { waktu: new Date(2026, 11, 20, 19) });
    await absen(db, s, 'j1', { cara: 'manual' });
    await db.sesi.toCollection().modify({ statusUpload: 1 });
    await db.absensi.toCollection().modify({ statusUpload: 1 });
    await db.simpan('kursor_jamaah', '2026-12-20T00:00:00.000Z');
    await db.simpan('pin_hash', 'x');
    const hp = await db.idHp();

    await hapusDataPerangkat(db);

    for (const t of [db.jamaah, db.wajah, db.sesi, db.absensi]) expect(await t.count()).toBe(0);
    expect(await db.baca('kursor_jamaah')).toBeUndefined();
    expect(await db.baca('pin_hash')).toBeUndefined();
    expect(await db.idHp()).toBe(hp);
  });
});

class ServerTiruan implements ServerSinkron {
  tabel: Record<string, Record<string, unknown>[]> = { jamaah: [], wajah: [], sesi: [], absensi: [] };
  jam = 0;
  private cap = () => new Date(Date.UTC(2026, 11, 20, 12, 0, this.jam++)).toISOString();

  async ambil(t: string, sejak: string | null, dari: number, jumlah: number) {
    return this.tabel[t]
      .filter((b) => !sejak || (b.updated_at as string) > sejak)
      .sort((a, b) => (a.updated_at as string).localeCompare(b.updated_at as string))
      .slice(dari, dari + jumlah);
  }
  async kirim(t: string, baris: Record<string, unknown>[], kunci: string, abaikan = false) {
    const k = kunci.split(',');
    for (const b of baris) {
      const i = this.tabel[t].findIndex((x) => k.every((c) => x[c] === b[c]));
      if (i >= 0 && abaikan) continue;
      const isi = { ...b, updated_at: this.cap() };
      if (i >= 0) this.tabel[t][i] = isi;
      else this.tabel[t].push(isi);
    }
  }
  tambah(t: string, b: Record<string, unknown>) {
    this.tabel[t].push({ ...b, updated_at: this.cap() });
  }
}

describe('sinkron', () => {
  it('unduh master, kirim absensi, server menang untuk duplikat', async () => {
    const sv = new ServerTiruan();
    sv.tambah('jamaah', { id: 'j1', nama: 'Satu', nama_panggilan: 'S', deleted: false });
    sv.tambah('jamaah', { id: 'j2', nama: 'Dua', nama_panggilan: null, deleted: false });
    sv.tambah('wajah', { id: 'w1', id_jamaah: 'j1', embedding: [1, 0, 0], versi_model: 'mobilefacenet-v1', deleted: false });
    sv.tambah('wajah', { id: 'w2', id_jamaah: 'j2', embedding: [0, 1, 0], versi_model: 'model-lain', deleted: false });
    // HP Android sudah mencatat j2 hadir lebih dulu.
    sv.tambah('sesi', { id: 'sA', tanggal: '2026-12-20', jam_buka: '2026-12-20T11:00:00Z', jam_tutup: null, id_hp: 'android', ditutup_otomatis: false });
    const mesin = new MesinSinkron(db, sv, 'mobilefacenet-v1');

    const s = await bukaSesi(db, { waktu: new Date(2026, 11, 20, 19) });
    await absen(db, s, 'j1', { cara: 'wajah', skor: 0.8 });
    await absen(db, s, 'j2', { cara: 'manual' });
    sv.tambah('absensi', { id_jamaah: 'j2', tanggal: s.tanggal, id_sesi: 'sA', jam_masuk: '2026-12-20T11:30:00Z', cara: 'wajah', skor: 0.9, id_hp: 'android' });

    const h = await mesin.jalankan();
    expect(h.diterima.jamaah).toBe(2);
    expect(await db.wajah.count()).toBe(1); // versi model lain diabaikan
    expect(h.terkirim).toEqual({ sesi: 1, absensi: 1 });
    expect(sv.tabel.absensi).toHaveLength(2);
    expect(sv.tabel.absensi.find((a) => a.id_jamaah === 'j2')!.id_hp).toBe('android');
    expect((await db.absensi.get(['j2', s.tanggal]))!.idHp).toBe('android');
    expect(await jumlahBelumTerkirim(db)).toBe(0);

    // Sinkron ulang: tidak ada yang dikirim lagi.
    expect((await mesin.jalankan()).terkirim).toEqual({ sesi: 0, absensi: 0 });

    // Tutup sesi → terkirim lagi.
    await tutupSesi(db, s.id);
    await mesin.jalankan();
    expect(sv.tabel.sesi.find((x) => x.id === s.id)!.jam_tutup).not.toBeNull();
  });

  it('diterima hanya menghitung data yang benar-benar berubah', async () => {
    const sv = new ServerTiruan();
    sv.tambah('jamaah', { id: 'j1', nama: 'Satu', nama_panggilan: null, deleted: false });
    sv.tambah('wajah', { id: 'w1', id_jamaah: 'j1', embedding: [0.1, 0.2, 0.3], versi_model: 'mobilefacenet-v1', deleted: false });
    const mesin = new MesinSinkron(db, sv, 'mobilefacenet-v1');
    const s = await bukaSesi(db, { waktu: new Date(2026, 11, 20, 19) });
    await absen(db, s, 'j1', { cara: 'manual' });
    expect((await mesin.jalankan()).diterima).toEqual({ jamaah: 1, wajah: 1, sesi: 0, absensi: 0 });

    // Absen sendiri kembali dengan jam server, dan unduhan mengulang
    // beberapa menit terakhir: bukan data baru.
    expect((await mesin.jalankan()).diterima).toEqual({ jamaah: 0, wajah: 0, sesi: 0, absensi: 0 });

    sv.tabel.jamaah[0] = { ...sv.tabel.jamaah[0], nama: 'Satu Baru', updated_at: '2026-12-20T13:00:00.000Z' };
    expect((await mesin.jalankan()).diterima).toEqual({ jamaah: 1, wajah: 0, sesi: 0, absensi: 0 });
    expect((await db.jamaah.get('j1'))!.nama).toBe('Satu Baru');
  });

  it('unduh saja: data server masuk, absen di perangkat ini tidak terkirim', async () => {
    const sv = new ServerTiruan();
    sv.tambah('jamaah', { id: 'j1', nama: 'Satu', nama_panggilan: null, deleted: false });
    const mesin = new MesinSinkron(db, sv, 'mobilefacenet-v1');
    const s = await bukaSesi(db, { waktu: new Date(2026, 11, 20, 19) });
    await absen(db, s, 'j1', { cara: 'manual' });

    const h = await mesin.jalankan(undefined, false);
    expect([h.kirim, h.diterima.jamaah, h.terkirim]).toEqual([false, 1, {}]);
    expect(sv.tabel.sesi).toHaveLength(0);
    expect(sv.tabel.absensi).toHaveLength(0);
    expect(await jumlahBelumTerkirim(db)).toBe(2);
    expect(await db.baca('last_sync_at')).not.toBeNull();

    expect((await mesin.jalankan()).terkirim).toEqual({ sesi: 1, absensi: 1 });
    expect(await jumlahBelumTerkirim(db)).toBe(0);
  });

  it('wajah dihapus di server ikut terhapus di HP', async () => {
    const sv = new ServerTiruan();
    sv.tambah('wajah', { id: 'w1', id_jamaah: 'j1', embedding: [1, 0], versi_model: 'mobilefacenet-v1', deleted: false });
    const mesin = new MesinSinkron(db, sv, 'mobilefacenet-v1');
    await mesin.jalankan();
    expect(await db.wajah.count()).toBe(1);
    sv.tabel.wajah[0] = { ...sv.tabel.wajah[0], deleted: true, updated_at: '2026-12-20T13:00:00.000Z' };
    await mesin.jalankan();
    expect(await db.wajah.count()).toBe(0);
  });
});
