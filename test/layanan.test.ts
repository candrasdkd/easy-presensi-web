import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Tiap panggilan mesin: `kirim`, dan janji yang bisa dilepas dari test. */
const panggilan: { kirim: boolean; selesai: (gagal?: unknown) => void }[] = [];

vi.mock('../src/lib/supabase', () => ({ supabase: {} }));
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

const { sinkronkan, unduhDataServer, sedangSinkron } = await import('../src/lib/data/layanan');
const tunggu = () => new Promise((r) => setTimeout(r, 0));

describe('layanan sinkron', () => {
  beforeEach(() => (panggilan.length = 0));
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
});
