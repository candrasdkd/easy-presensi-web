import { describe, expect, it } from 'vitest';
import { adaBaru, bandingkanVersi, perluDiingatkan, wajibUpdate } from '../src/lib/versi';

describe('versi', () => {
  it('membandingkan angka, bukan teks', () => {
    expect(bandingkanVersi('1.0.0', '1.1.0')).toBeLessThan(0);
    expect(bandingkanVersi('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(bandingkanVersi('1.1', '1.1.0')).toBe(0);
    expect(bandingkanVersi('1.1.0+5', '1.1.0')).toBe(0);
  });
  it('ada baru & wajib update', () => {
    const info = { terbaru: '1.2.0', minimal: '1.1.0', catatan: null };
    expect(adaBaru(info, '1.1.0')).toBe(true);
    expect(wajibUpdate(info, '1.1.0')).toBe(false);
    expect(wajibUpdate(info, '1.0.9')).toBe(true);
    expect(adaBaru(info, '1.2.0')).toBe(false);
    expect(adaBaru(null, '0.0.1')).toBe(false);
  });
  it('modal update muncul sekali per versi', () => {
    const info = { terbaru: '1.2.0', minimal: '1.0.0', catatan: null };
    expect(perluDiingatkan(info, null, '1.1.0')).toBe(true);
    expect(perluDiingatkan(info, '1.2.0', '1.1.0')).toBe(false);
    // Versi berikutnya terbit: diingatkan lagi.
    expect(perluDiingatkan(info, '1.1.5', '1.1.0')).toBe(true);
    // Versi sama atau lebih baru: tidak terjadi apa-apa.
    expect(perluDiingatkan(info, null, '1.2.0')).toBe(false);
    expect(perluDiingatkan(info, null, '1.3.0')).toBe(false);
    expect(perluDiingatkan(null, null, '1.0.0')).toBe(false);
  });
});
