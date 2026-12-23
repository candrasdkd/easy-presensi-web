import { describe, expect, it } from 'vitest';
import { masalahCahaya, ukurCahaya } from '../src/lib/wajah/cahaya';
import { rincianSkor } from '../src/lib/wajah/cocok';

/** Pemandangan 240×320 dengan wajah di kotak (60, 80, 120, 140). Sama dengan `test/cahaya_test.dart` di Android. */
function ukur(kiri: number, kanan: number, latar: number) {
  const lebar = 240, tinggi = 320;
  const data = new Uint8Array(lebar * tinggi * 3);
  for (let y = 0; y < tinggi; y++)
    for (let x = 0; x < lebar; x++) {
      const wajah = x >= 60 && x < 180 && y >= 80 && y < 220;
      data.fill(wajah ? (x < 120 ? kiri : kanan) : latar, (y * lebar + x) * 3, (y * lebar + x) * 3 + 3);
    }
  return ukurCahaya({ lebar, tinggi, data }, { kiri: 60, atas: 80, lebarKotak: 120, tinggiKotak: 140 });
}

describe('cahaya', () => {
  it('cahaya biasa tidak ditandai, termasuk kulit gelap', () => {
    expect(masalahCahaya(ukur(140, 130, 120))).toBeNull();
    expect(masalahCahaya(ukur(65, 60, 110))).toBeNull();
    expect(masalahCahaya(ukur(150, 95, 90))).toBeNull();
  });
  it('cahaya yang jelas buruk ditandai', () => {
    expect(masalahCahaya(ukur(60, 65, 200))).toBe('membelakangi');
    expect(masalahCahaya(ukur(30, 35, 40))).toBe('gelap');
    expect(masalahCahaya(ukur(255, 200, 90))).toBe('silau');
    expect(masalahCahaya(ukur(180, 60, 90))).toBe('samping');
  });
  it('angka yang diukur sesuai gambarnya', () => {
    const n = ukur(100, 200, 50)!;
    expect(n.kiri).toBeCloseTo(100);
    expect(n.kanan).toBeCloseTo(200);
    expect(n.latar).toBeCloseTo(50);
  });
  it('kotak di luar gambar: tidak diukur', () => {
    const g = { lebar: 100, tinggi: 100, data: new Uint8Array(30000) };
    expect(ukurCahaya(g, { kiri: 200, atas: 200, lebarKotak: 50, tinggiKotak: 50 })).toBeNull();
    expect(masalahCahaya(null)).toBeNull();
  });
});

describe('rincianSkor', () => {
  const p = (...skor: number[]) => skor.map((s, i) => ({ idJamaah: `${i}`, skor: s }));
  it('nyaris lolos tidak dibulatkan menjadi lolos', () => {
    expect(rincianSkor({ status: 'tidakDikenali', peringkat: p(0.748, 0.2) })).toBe('Kemiripan 0,74 · perlu 0,75');
  });
  it('ragu menyebut orang kedua tanpa nama', () => {
    expect(rincianSkor({ status: 'ragu', peringkat: p(0.81, 0.76) })).toBe('Kemiripan 0,81 · orang kedua 0,76');
  });
  it('hadir atau tanpa data: tidak ada rincian', () => {
    expect(rincianSkor({ status: 'hadir', peringkat: p(0.9) })).toBeUndefined();
    expect(rincianSkor({ status: 'tidakDikenali', peringkat: [] })).toBeUndefined();
  });
});
