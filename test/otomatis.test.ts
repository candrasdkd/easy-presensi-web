import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { galatJaringan, penandaSinkron, SinkronOtomatis, type StatusSinkron } from '../src/lib/data/otomatis';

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

async function mulaiOnline(u: ReturnType<typeof buat>, belum = 0) {
  u.otomatis.mulai();
  u.otomatis.saatJaringan(true);
  u.otomatis.saatBelum(belum);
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

  it('absen baru dikirim beberapa detik kemudian, lalu tiap 5 menit', async () => {
    const u = buat();
    await mulaiOnline(u);
    expect(u.jalan).toBe(1);
    u.otomatis.saatBelum(1);
    await maju(3_000);
    u.otomatis.saatBelum(2); // ikut jadwal yang sama, tidak mundur
    await maju(2_000);
    expect(u.jalan).toBe(2);
    u.otomatis.saatBelum(0); // terkirim: tidak memicu
    await maju(5 * 60_000 - 1);
    expect(u.jalan).toBe(2);
    await maju(1);
    expect(u.jalan).toBe(3);
  });

  it('data yang masuk selagi sinkron menyusul setelahnya', async () => {
    const u = buat();
    let lepas = () => {};
    u.tahan = new Promise((r) => (lepas = r));
    await mulaiOnline(u);
    u.otomatis.saatBelum(1);
    await maju(60_000);
    expect(u.jalan).toBe(1);
    u.tahan = null;
    lepas();
    await maju(5_000);
    expect(u.jalan).toBe(2);
  });

  it('gagal: dicoba lagi makin jarang, langsung saat jaringan menyala', async () => {
    const u = buat();
    u.gagal = new TypeError('Failed to fetch');
    await mulaiOnline(u);
    expect(u.jalan).toBe(1);
    u.otomatis.saatBelum(1); // tidak mempercepat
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
    u.otomatis.saatBelum(3);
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
    u.otomatis.saatBelum(5);
    await maju(60 * 60_000);
    expect(u.jalan).toBe(1);
  });
});

describe('penanda', () => {
  const jam = new Date(2026, 11, 22, 19).getTime();
  const dasar: StatusSinkron = { online: true, berjalan: false, kabar: null, galat: null, selesai: null };

  it('offline: data menunggu internet', () => {
    const p = penandaSinkron({ ...dasar, online: false }, 3, null, jam);
    expect([p.jenis, p.keterangan]).toEqual(['offline', '3 data dikirim otomatis saat ada internet']);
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

  it('online: kapan terakhir tersinkron', () => {
    const s = { ...dasar, selesai: jam - 3 * 60_000 };
    expect(penandaSinkron(s, 0, null, jam).keterangan).toBe('Tersinkron 3 menit lalu');
    expect(penandaSinkron(s, 2, null, jam).keterangan).toBe('2 data segera dikirim');
    expect(penandaSinkron(dasar, 0, jam - 2 * 3_600_000, jam).keterangan).toBe('Tersinkron 2 jam lalu');
    expect(penandaSinkron(dasar, 0).keterangan).toBe('Belum pernah sinkron');
  });
});
