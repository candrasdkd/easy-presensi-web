import { describe, expect, it } from 'vitest';
import { GabungFrame, normalisasiL2, type SampelWajah } from '../src/lib/wajah/cocok';
import { DetektorKedip } from '../src/lib/wajah/kedip';

// Vektor satuan dengan kemiripan kosinus [s] terhadap sumbu x.
const vek = (s: number, sumbu = 1) => {
  const v = new Float32Array(4);
  v[0] = s;
  v[sumbu] = Math.sqrt(1 - s * s);
  return v;
};
const sampel: SampelWajah[] = [
  { idJamaah: 'a', embedding: normalisasiL2([1, 0, 0, 0]) },
  { idJamaah: 'b', embedding: normalisasiL2([0, 0, 0, 1]) },
];

describe('GabungFrame', () => {
  it('sangat yakin → langsung', () => {
    const g = new GabungFrame();
    expect(g.tambah(vek(0.9), sampel)?.status).toBe('hadir');
    expect(g.sedangMengumpulkan).toBe(false);
  });
  it('kurang yakin → kumpulkan 3 frame, pakai terbaik', () => {
    const g = new GabungFrame();
    expect(g.tambah(vek(0.6), sampel)).toBeNull();
    expect(g.tambah(vek(0.78), sampel)).toBeNull();
    const h = g.tambah(vek(0.7), sampel)!;
    expect(h.status).toBe('hadir');
    expect(h.peringkat[0].skor).toBeCloseTo(0.78);
  });
  it('frame menunjuk orang berbeda → ragu', () => {
    const g = new GabungFrame();
    g.tambah(vek(0.78), sampel);
    g.tambah(normalisasiL2([0, 0.62, 0, 0.78]), sampel);
    expect(g.tambah(vek(0.5), sampel)!.status).toBe('ragu');
  });
});

describe('DetektorKedip', () => {
  it('buka → tutup → buka = lulus', () => {
    const k = new DetektorKedip();
    k.proses(0.9, 0);
    k.proses(0.1, 100);
    expect(k.proses(0.9, 200)).toBe('lulus');
  });
  it('tidak berkedip dalam 8 detik = gagal', () => {
    const k = new DetektorKedip();
    k.proses(0.9, 0);
    expect(k.proses(0.9, 9000)).toBe('gagal');
  });
});
