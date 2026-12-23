import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Tiap panggilan mesin: `kirim`, dan janji yang bisa dilepas dari test. */
const panggilan: { kirim: boolean; selesai: (gagal?: unknown) => void }[] = [];

let login: { data: { session: object | null }; error: Error | null };
vi.mock('../src/lib/supabase', () => ({ supabase: { auth: { getSession: async () => login } } }));
vi.mock('../src/lib/wajah/embedder', () => ({ VERSI_MODEL: 'uji' }));
vi.mock('../src/lib/data/db', () => ({ db: {} }));
vi.mock('../src/lib/data/server', () => ({ ServerSupabase: class {} }));
vi.mock('../src/lib/versi', () => ({ infoTersimpan: () => null, wajibUpdate: () => false, perbaruiVersi: async () => {} }));
vi.mock('../src/lib/data/sinkron', () => ({
  MesinSinkron: class {
    jalankan(_kabar: unknown, kirim = true) {
      return new Promise((ok, gagal) =>
        panggilan.push({ kirim, selesai: (g) => (g ? gagal(g) : ok({ diterima: {}, terkirim: {}, kirim })) }),
      );
    }
  },
}));

const { sinkronkan, unduhDataServer, sedangSinkron, statusSinkron } = await import('../src/lib/data/layanan');
const tunggu = () => new Promise((r) => setTimeout(r, 0));

describe('layanan sinkron', () => {
  beforeEach(() => {
    panggilan.length = 0;
    login = { data: { session: {} }, error: null };
  });
  afterEach(async () => {
    // Lepas yang masih tertahan supaya test berikutnya mulai bersih.
    while (sedangSinkron()) {
      panggilan.at(-1)!.selesai();
      await tunggu();
    }
  });

  it('tombol menunggu unduhan otomatis, lalu sinkron penuh sekali saja', async () => {
    const unduh = unduhDataServer();
    await tunggu();
    const a = sinkronkan();
    const b = sinkronkan();
    expect(unduhDataServer()).toBe(unduh);
    await tunggu();
    expect(panggilan.map((p) => p.kirim)).toEqual([false]);

    panggilan[0].selesai(new TypeError('Failed to fetch'));
    await expect(unduh).rejects.toThrow('Failed to fetch');
    await tunggu();
    expect(panggilan.map((p) => p.kirim)).toEqual([false, true]);

    // Unduhan otomatis selagi tombol berjalan: ikut yang sedang berjalan.
    const c = unduhDataServer();
    panggilan[1].selesai();
    expect((await a).kirim).toBe(true);
    expect(await b).toBe(await a);
    expect(await c).toBe(await a);
    expect(panggilan).toHaveLength(2);
  });

  it('token kedaluwarsa & gagal diperpanjang: gagal, tidak sinkron sebagai tamu', async () => {
    login = { data: { session: null }, error: new Error('Failed to fetch') };
    await expect(sinkronkan()).rejects.toThrow('Failed to fetch');
    expect(panggilan).toHaveLength(0);
    expect(sedangSinkron()).toBe(false);
  });

  it('tombol langsung terlihat mengirim walau menunggu unduhan', async () => {
    const unduh = unduhDataServer();
    await tunggu();
    expect(statusSinkron()).toMatchObject({ berjalan: true, kirim: false });
    const a = sinkronkan();
    expect(statusSinkron()).toMatchObject({ berjalan: true, kirim: true });
    panggilan[0].selesai();
    await unduh;
    await tunggu();
    panggilan[1].selesai();
    await a;
  });

  it('galat kirim bertahan setelah unduhan otomatis, hilang setelah terkirim', async () => {
    const galat = { code: '42501', message: 'permission denied' };
    const jalan = async (mulai: () => Promise<unknown>, g?: unknown) => {
      const p = mulai();
      p.catch(() => {});
      await tunggu();
      panggilan.at(-1)!.selesai(g);
      await p.catch(() => {});
    };
    await jalan(sinkronkan, galat);
    await jalan(unduhDataServer);
    expect(statusSinkron()).toMatchObject({ galat: null, galatKirim: galat });
    await jalan(sinkronkan);
    expect(statusSinkron().galatKirim).toBeNull();
  });
});
