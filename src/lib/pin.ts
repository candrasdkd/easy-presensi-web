// PIN admin perangkat ini (padanan `lib/core/security/pin.dart` di Android).
// Melindungi keluar mode scan, tutup sesi, dan pengaturan, supaya perangkat
// yang ditaruh untuk jamaah tidak bisa dipakai "titip absen".
//
// Disimpan di IndexedDB sebagai hash PBKDF2-SHA256 + salt, tidak pernah dalam
// bentuk asli. Hitungan salah juga disimpan, jadi tidak hilang saat halaman
// dimuat ulang.
import type { DbPresensi } from './data/db';

export const PANJANG_PIN = 6;
export const BATAS_SALAH = 5;
export const LAMA_KUNCI_MS = 30_000;
/** Disimpan bersama hash, jadi bisa dinaikkan nanti tanpa merusak PIN lama. */
const ITERASI = 150_000;

const KUNCI = {
  salt: 'pin_salt',
  hash: 'pin_hash',
  iterasi: 'pin_iterasi',
  salah: 'pin_salah',
  kunciSampai: 'pin_kunci_sampai',
} as const;

export type HasilPin = { jenis: 'benar' } | { jenis: 'salah'; sisa: number } | { jenis: 'terkunci'; sampai: number };

export const formatPinValid = (pin: string) => pin.length === PANJANG_PIN && /^\d+$/.test(pin);

const keHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const dariHex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));

export async function hashPin(pin: string, salt: string, iterasi = ITERASI): Promise<string> {
  const kunci = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bit = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: dariHex(salt), iterations: iterasi }, kunci, 256);
  return keHex(new Uint8Array(bit));
}

export async function pinSudahDiatur(db: DbPresensi): Promise<boolean> {
  return Boolean(await db.baca(KUNCI.hash));
}

/** Membuat / mengganti PIN. Hitungan salah & kunci ikut dihapus. */
export async function aturPin(db: DbPresensi, pin: string): Promise<void> {
  if (!formatPinValid(pin)) throw new Error(`PIN harus ${PANJANG_PIN} angka`);
  const salt = keHex(crypto.getRandomValues(new Uint8Array(16)));
  // Hash dihitung di luar transaksi: transaksi IndexedDB tertutup sendiri
  // kalau menunggu janji (promise) selain milik Dexie.
  const hash = await hashPin(pin, salt, ITERASI);
  await db.transaction('rw', db.pengaturan, async () => {
    await db.simpan(KUNCI.salt, salt);
    await db.simpan(KUNCI.iterasi, String(ITERASI));
    await db.simpan(KUNCI.hash, hash);
    await db.pengaturan.bulkDelete([KUNCI.salah, KUNCI.kunciSampai]);
  });
}

/** Sedang dikunci karena terlalu banyak salah? Mengembalikan batas waktunya. */
export async function terkunciSampai(db: DbPresensi, sekarang = Date.now()): Promise<number | null> {
  const sampai = Number((await db.baca(KUNCI.kunciSampai)) ?? 0);
  return sampai > sekarang ? sampai : null;
}

/** Salah [BATAS_SALAH] kali berturut-turut = dikunci [LAMA_KUNCI_MS]. */
export async function periksaPin(db: DbPresensi, pin: string, sekarang = Date.now()): Promise<HasilPin> {
  const sampai = await terkunciSampai(db, sekarang);
  if (sampai) return { jenis: 'terkunci', sampai };
  const [salt, hash, iterasi] = await Promise.all([db.baca(KUNCI.salt), db.baca(KUNCI.hash), db.baca(KUNCI.iterasi)]);
  if (!salt || !hash) throw new Error('PIN admin belum dibuat');

  if (formatPinValid(pin) && (await hashPin(pin, salt, Number(iterasi) || ITERASI)) === hash) {
    await db.pengaturan.bulkDelete([KUNCI.salah, KUNCI.kunciSampai]);
    return { jenis: 'benar' };
  }
  const salah = Number((await db.baca(KUNCI.salah)) ?? 0) + 1;
  if (salah >= BATAS_SALAH) {
    const kunci = sekarang + LAMA_KUNCI_MS;
    await db.simpan(KUNCI.salah, '0');
    await db.simpan(KUNCI.kunciSampai, String(kunci));
    return { jenis: 'terkunci', sampai: kunci };
  }
  await db.simpan(KUNCI.salah, String(salah));
  return { jenis: 'salah', sisa: BATAS_SALAH - salah };
}
