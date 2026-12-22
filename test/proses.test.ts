// Membandingkan port web dengan potongWajah ASLI app Android (Dart).
// Data acuan dibuat oleh kode Dart app Android pada gambar yang sama.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { potongWajah, sudutMata, type Titik } from '../src/lib/wajah/proses';

const acuan = JSON.parse(readFileSync(new URL('./fixtures/potong_android.json', import.meta.url), 'utf8'));
const dariB64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64'));
const gambar = { lebar: acuan.lebar, tinggi: acuan.tinggi, data: dariB64(acuan.rgb) };

describe('potongWajah sama dengan Android', () => {
  for (const [i, k] of (acuan.kasus as Array<Record<string, unknown>>).entries()) {
    it(`kasus ${i + 1}`, () => {
      const harap = new Float32Array(dariB64(k.input as string).buffer.slice(0));
      const { input } = potongWajah({
        gambar,
        kiri: k.kiri as number,
        atas: k.atas as number,
        lebarKotak: k.lebarKotak as number,
        tinggiKotak: k.tinggiKotak as number,
        mata1: k.mata1 as Titik | undefined,
        mata2: k.mata2 as Titik | undefined,
      });
      expect(input.length).toBe(harap.length);
      let beda = 0;
      for (let j = 0; j < input.length; j++) if (input[j] !== harap[j]) beda++;
      expect(beda).toBe(0);
    });
  }
  it('sudut mata tidak bergantung urutan', () => {
    expect(sudutMata([0, 0], [10, 10])).toBeCloseTo(45);
    expect(sudutMata([10, 10], [0, 0])).toBeCloseTo(45);
  });
});
