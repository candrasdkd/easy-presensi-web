import { describe, expect, it, vi } from 'vitest';

vi.mock('react-hot-toast', () => ({ default: () => {} }));
const { halamanDari } = await import('../src/lib/navigasi');

describe('halamanDari', () => {
  it('mengikuti catatan riwayat; yang tidak dikenal = beranda', () => {
    expect(halamanDari({ halaman: 'manual' }, false)).toBe('manual');
    expect(halamanDari({ halaman: 'uji' }, false)).toBe('uji');
    expect(halamanDari(null, false)).toBe('beranda');
    expect(halamanDari({ halaman: 'lain' }, false)).toBe('beranda');
  });
  it('mode scan tidak bisa ditinggalkan lewat riwayat', () => {
    expect(halamanDari(null, true)).toBe('scan');
    expect(halamanDari({ halaman: 'manual' }, true)).toBe('scan');
  });
  it('maju ke catatan scan lama tidak membuka mode scan lagi', () => {
    expect(halamanDari({ halaman: 'scan' }, false)).toBe('beranda');
  });
});
