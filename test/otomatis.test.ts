import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { galatJaringan, keadaanKirim, penandaSinkron, SinkronOtomatis, teksBelum, type StatusSinkron } from '../src/lib/data/otomatis';

/** Penjadwal dengan sinkron tiruan yang mengabari seperti `layanan.ts`. */
function buat({ boleh = true } = {}) {
  const u = {
    jalan: 0,
    sedang: false,
    gagal: null as unknown,
    tahan: null as Promise<void> | null,
    otomatis: null as unknown as SinkronOtomatis,
  };
  u.otomatis = new SinkronOtomatis({
    sedangJalan: () => u.sedang,
    boleh: () => boleh,
    jalankan: async () => {
      u.jalan++;
      u.sedang = true;
      u.otomatis.saatMulai();
      await Promise.resolve();
      if (u.tahan) await u.tahan;
      const ok = u.gagal === null;
      u.sedang = false;
      u.otomatis.saatSelesai(ok);
      if (!ok) throw u.gagal;
    },
  });
  return u;
}

const maju = (ms: number) => vi.advanceTimersByTimeAsync(ms);

async function mulaiOnline(u: ReturnType<typeof buat>) {
  u.otomatis.mulai();
  u.otomatis.saatJaringan(true);
  await maju(0);
}

describe('sinkron otomatis', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 11, 22, 19) }));
  afterEach(() => vi.useRealTimers());

  it('sinkron saat dibuka kalau ada jaringan, dan saat jaringan menyala', async () => {
    const u = buat();
    u.otomatis.mulai();
    u.otomatis.saatJaringan(false);
    await maju(10 * 60_000);
    expect(u.jalan).toBe(0);
    u.otomatis.saatJaringan(true);
    await maju(3_000);
    expect(u.jalan).toBe(1);
  });

  it('mengunduh tiap 5 menit', async () => {
    const u = buat();
    await mulaiOnline(u);
    expect(u.jalan).toBe(1);
    await maju(5 * 60_000 - 1);
    expect(u.jalan).toBe(1);
    await maju(1);
    expect(u.jalan).toBe(2);
  });

  it('jadwal lewat selagi sinkron berjalan: tidak menumpuk', async () => {
    const u = buat();
    let lepas = () => {};
    u.tahan = new Promise((r) => (lepas = r));
    await mulaiOnline(u);
    await maju(20 * 60_000);
    expect(u.jalan).toBe(1);
    u.tahan = null;
    lepas();
    await maju(5 * 60_000 - 1);
    expect(u.jalan).toBe(1);
    await maju(1);
    expect(u.jalan).toBe(2);
  });

  it('gagal: dicoba lagi makin jarang, langsung saat jaringan menyala', async () => {
    const u = buat();
    u.gagal = new TypeError('Failed to fetch');
    await mulaiOnline(u);
    expect(u.jalan).toBe(1);
    await maju(29_000);
    expect(u.jalan).toBe(1);
    await maju(1_000);
    expect(u.jalan).toBe(2);
    await maju(60_000);
    expect(u.jalan).toBe(3);
    await maju(120_000);
    expect(u.jalan).toBe(4);
    u.otomatis.saatJaringan(false);
    u.otomatis.saatJaringan(true);
    await maju(2_000);
    expect(u.jalan).toBe(5);
  });

  it('tidak otomatis kalau tidak boleh (wajib update)', async () => {
    const u = buat({ boleh: false });
    await mulaiOnline(u);
    await maju(20 * 60_000);
    expect(u.jalan).toBe(0);
  });

  it('tab disembunyikan: berhenti; tampil lagi: langsung sinkron', async () => {
    const u = buat();
    await mulaiOnline(u);
    u.otomatis.keLatar();
    await maju(30 * 60_000);
    expect(u.jalan).toBe(1);
    u.otomatis.kembali();
    await maju(0);
    expect(u.jalan).toBe(2);
    u.otomatis.keLatar();
    u.otomatis.kembali(); // baru saja sinkron: tidak diulang
    await maju(30_000);
    expect(u.jalan).toBe(2);
  });

  it('keluar akun: tidak ada sinkron otomatis lagi', async () => {
    const u = buat();
    await mulaiOnline(u);
    u.otomatis.berhenti();
    await maju(60 * 60_000);
    expect(u.jalan).toBe(1);
  });
});

describe('penanda', () => {
  const jam = new Date(2026, 11, 22, 19).getTime();
  const dasar: StatusSinkron = { online: true, berjalan: false, kirim: false, kabar: null, galat: null, galatKirim: null, selesai: null };

  it('offline: data menunggu internet', () => {
    const p = penandaSinkron({ ...dasar, online: false }, 3, null, jam);
    expect([p.jenis, p.keterangan]).toEqual(['offline', '3 data belum dikirim · tersimpan di perangkat']);
  });

  it('Wi-Fi nyala tapi internet mati dianggap offline', () => {
    expect(penandaSinkron({ ...dasar, galat: { message: 'TypeError: Load failed' } }, 0).labelPendek).toBe('Offline');
    expect(galatJaringan(new TypeError('Failed to fetch'))).toBe(true);
    expect(galatJaringan({ code: '42501', message: 'permission denied' })).toBe(false);
  });

  it('server menolak: gagal', () => {
    expect(penandaSinkron({ ...dasar, galat: { message: 'permission denied' } }, 0).jenis).toBe('gagal');
  });

  it('menyinkron mengalahkan galat lama', () => {
    const p = penandaSinkron({ ...dasar, berjalan: true, kabar: 'Mengunduh wajah…', galat: new Error('x') }, 0);
    expect([p.jenis, p.keterangan]).toEqual(['menyinkron', 'Mengunduh wajah…']);
  });

  it('online: kapan terakhir diperbarui, data menunggu tombol', () => {
    const s = { ...dasar, selesai: jam - 3 * 60_000 };
    expect(penandaSinkron(s, 0, null, jam).keterangan).toBe('Diperbarui 3 menit lalu');
    expect(penandaSinkron(s, 2, null, jam).keterangan).toBe('2 data belum dikirim');
    expect(penandaSinkron(dasar, 0, jam - 2 * 3_600_000, jam).keterangan).toBe('Diperbarui 2 jam lalu');
    expect(penandaSinkron(dasar, 0).keterangan).toBe('Belum ada data dari server');
  });
});

describe('keadaan kirim', () => {
  const jam = Date.UTC(2026, 11, 22, 5);
  const dasar: StatusSinkron = { online: true, berjalan: false, kirim: false, kabar: null, galat: null, galatKirim: null, selesai: jam - 3 * 60_000 };
  const ada = { absensi: 12, sesi: 1 };
  const kosong = { absensi: 0, sesi: 0 };
  const k = (s: Partial<StatusSinkron>, b = ada) => keadaanKirim({ ...dasar, ...s }, b, null, jam);

  it('rincian memakai kata yang dipahami', () => {
    expect(teksBelum(ada)).toBe('12 absen · 1 sesi');
    expect(teksBelum(kosong)).toBe('');
  });

  it('belum dikirim: satu tombol utama', () => {
    expect(k({})).toMatchObject({ jenis: 'menunggu', judul: '13 data belum dikirim', tombol: 'Kirim sekarang', utama: true });
  });

  it('unduhan otomatis tidak menutupi data yang belum dikirim', () => {
    expect(k({ berjalan: true, kabar: 'Mengambil data absensi…' })).toEqual(k({}));
    expect(k({ galat: { message: 'permission denied' } })).toEqual(k({}));
  });

  it('sedang mengirim: tanpa tombol', () => {
    expect(k({ berjalan: true, kirim: true, kabar: 'Mengirim absensi…' })).toMatchObject({ judul: 'Sedang mengirim data', keterangan: 'Mengirim absensi…', tombol: null });
    expect(k({ berjalan: true, kirim: true, kabar: 'Mengambil data wajah…' }, kosong).judul).toBe('Sedang mengambil data');
    expect(k({ berjalan: true, kirim: true, kabar: 'Mengirim absensi…' }, kosong).judul).toBe('Hampir selesai');
  });

  it('gagal kirim tetap terbaca setelah unduhan otomatis berhasil', () => {
    const g = k({ galatKirim: { code: '42501', message: 'permission denied' } });
    expect(g).toMatchObject({ jenis: 'gagal', judul: 'Gagal mengirim data', tombol: 'Coba lagi' });
    expect(g.keterangan).toContain('Minta pengelola server');
    expect(k({ galatKirim: new TypeError('Failed to fetch') }).jenis).toBe('menunggu');
  });

  it('tanpa internet: data aman', () => {
    expect(k({ online: false }).judul).toBe('13 data menunggu internet');
    expect(k({ galat: new TypeError('Failed to fetch') }, kosong).judul).toBe('Tidak ada internet');
  });

  it('semua terkirim, dan perangkat baru', () => {
    expect(k({}, kosong)).toMatchObject({ judul: 'Semua data sudah terkirim', keterangan: 'Data terbaru diambil 3 menit lalu.', utama: false });
    expect(k({ selesai: null }, kosong)).toMatchObject({ jenis: 'kosong', tombol: 'Ambil data' });
  });
});
