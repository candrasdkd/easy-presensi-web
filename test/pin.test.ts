import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DbPresensi } from '../src/lib/data/db';
import { BATAS_SALAH, LAMA_KUNCI_MS, aturPin, formatPinValid, periksaPin, pinSudahDiatur, terkunciSampai } from '../src/lib/pin';

let db: DbPresensi;
let nama: string;
let n = 0;
beforeEach(async () => {
  nama = `uji-pin-${n++}`;
  db = new DbPresensi(nama);
  await db.open();
});

describe('PIN admin web', () => {
  it('format: tepat 6 angka', () => {
    expect(formatPinValid('123456')).toBe(true);
    expect(formatPinValid('12345')).toBe(false);
    expect(formatPinValid('12345a')).toBe(false);
    expect(formatPinValid('1234567')).toBe(false);
  });

  it('disimpan sebagai hash, bukan PIN asli', async () => {
    expect(await pinSudahDiatur(db)).toBe(false);
    await aturPin(db, '135790');
    expect(await pinSudahDiatur(db)).toBe(true);
    const isi = (await db.pengaturan.toArray()).map((r) => r.nilai).join(' ');
    expect(isi).not.toContain('135790');
    await expect(aturPin(db, '12')).rejects.toThrow();
  });

  it('benar / salah dengan sisa kesempatan', async () => {
    await aturPin(db, '135790');
    expect(await periksaPin(db, '135790')).toEqual({ jenis: 'benar' });
    expect(await periksaPin(db, '000000')).toEqual({ jenis: 'salah', sisa: BATAS_SALAH - 1 });
    expect(await periksaPin(db, '000001')).toEqual({ jenis: 'salah', sisa: BATAS_SALAH - 2 });
    // PIN benar mengulang hitungan dari nol.
    expect(await periksaPin(db, '135790')).toEqual({ jenis: 'benar' });
    expect(await periksaPin(db, '000000')).toEqual({ jenis: 'salah', sisa: BATAS_SALAH - 1 });
  });

  it('salah 5 kali = dikunci, dan tetap dikunci walau halaman dimuat ulang', async () => {
    await aturPin(db, '135790');
    const t = 1_000_000;
    for (let i = 1; i < BATAS_SALAH; i++) expect((await periksaPin(db, '000000', t)).jenis).toBe('salah');
    expect(await periksaPin(db, '000000', t)).toEqual({ jenis: 'terkunci', sampai: t + LAMA_KUNCI_MS });

    // "Muat ulang": buka database yang sama dari awal.
    db.close();
    db = new DbPresensi(nama);
    await db.open();
    expect(await terkunciSampai(db, t + 1000)).toBe(t + LAMA_KUNCI_MS);
    expect((await periksaPin(db, '135790', t + 1000)).jenis).toBe('terkunci');

    // Setelah waktu kunci lewat, PIN benar diterima lagi.
    expect(await periksaPin(db, '135790', t + LAMA_KUNCI_MS + 1)).toEqual({ jenis: 'benar' });
    expect(await terkunciSampai(db, t + LAMA_KUNCI_MS + 1)).toBeNull();
  });

  it('ganti PIN: PIN lama tidak berlaku, kunci dihapus', async () => {
    await aturPin(db, '135790');
    for (let i = 0; i < BATAS_SALAH; i++) await periksaPin(db, '000000');
    expect(await terkunciSampai(db)).not.toBeNull();
    await aturPin(db, '246802');
    expect(await terkunciSampai(db)).toBeNull();
    expect((await periksaPin(db, '135790')).jenis).toBe('salah');
    expect((await periksaPin(db, '246802')).jenis).toBe('benar');
  });

  it('belum ada PIN: periksa menolak', async () => {
    await expect(periksaPin(db, '135790')).rejects.toThrow('belum dibuat');
  });
});
