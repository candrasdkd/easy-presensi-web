// Sambungan antara database lokal, Supabase, dan mesin wajah.
import { supabase } from '../supabase';
import { VERSI_MODEL } from '../wajah/embedder';
import type { SampelWajah } from '../wajah/cocok';
import { db, type JamaahRow } from './db';
import { ServerSupabase } from './server';
import { MesinSinkron, type HasilSinkron } from './sinkron';
import { infoTersimpan, perbaruiVersi, wajibUpdate } from '../versi';
import type { StatusSinkron } from './otomatis';

let berjalan: Promise<HasilSinkron> | null = null;
let berjalanKirim = false;
let antre: Promise<HasilSinkron> | null = null;

export type StatusLayanan = StatusSinkron & {
  /** Hasil sinkron terakhir yang berhasil. */
  hasil: HasilSinkron | null;
};

let status: StatusLayanan = {
  online: typeof navigator === 'undefined' || !('onLine' in navigator) ? true : navigator.onLine,
  berjalan: false,
  kabar: null,
  galat: null,
  selesai: null,
  hasil: null,
};
const pendengar = new Set<() => void>();

function ubahStatus(ubah: Partial<StatusLayanan>) {
  status = { ...status, ...ubah };
  pendengar.forEach((f) => f());
}

/** Keadaan sinkron saat ini (otomatis maupun dari tombol). */
export const statusSinkron = () => status;

export function pantauStatusSinkron(f: () => void): () => void {
  pendengar.add(f);
  return () => pendengar.delete(f);
}

export const aturOnline = (online: boolean) => {
  if (online !== status.online) ubahStatus({ online });
};

const tolakWajibUpdate = () => Promise.reject(new Error('Wajib update aplikasi dulu. Tekan Muat ulang di beranda.'));

/**
 * Tombol Sinkron: unduh lalu kirim absen dari perangkat ini. Kalau unduhan
 * otomatis sedang berjalan, menunggu itu selesai dulu; panggilan bersamaan
 * memakai proses yang sama.
 */
export function sinkronkan(kabar?: (s: string) => void): Promise<HasilSinkron> {
  if (wajibUpdate(infoTersimpan())) return tolakWajibUpdate();
  const ada = berjalan;
  if (ada && !berjalanKirim) {
    antre ??= ada
      .catch(() => {})
      .then(() => {
        antre = null;
        return sinkronkan(kabar);
      });
    return antre;
  }
  return mulai(true, kabar);
}

/** Hanya unduh data server, tanpa mengirim apa pun (sinkron otomatis). */
export function unduhDataServer(kabar?: (s: string) => void): Promise<HasilSinkron> {
  if (wajibUpdate(infoTersimpan())) return tolakWajibUpdate();
  return mulai(false, kabar);
}

/** Yang sedang berjalan dipakai lagi: sinkron penuh juga mengunduh. */
function mulai(kirim: boolean, kabar?: (s: string) => void): Promise<HasilSinkron> {
  if (berjalan) return berjalan;
  berjalanKirim = kirim;
  berjalan = jalankanSinkron(kirim, kabar);
  return berjalan;
}

async function jalankanSinkron(kirim: boolean, kabar?: (s: string) => void): Promise<HasilSinkron> {
  // Ditunda satu langkah supaya `berjalan` sudah terisi saat pendengar dikabari.
  await Promise.resolve();
  ubahStatus({ berjalan: true, kabar: 'Menghubungi server…' });
  try {
    const h = await new MesinSinkron(db, new ServerSupabase(supabase), VERSI_MODEL).jalankan((k) => {
      kabar?.(k);
      ubahStatus({ kabar: k });
    }, kirim);
    await perbaruiVersi();
    berjalan = null;
    ubahStatus({ berjalan: false, kabar: null, galat: null, hasil: h, selesai: Date.now() });
    return h;
  } catch (e) {
    berjalan = null;
    ubahStatus({ berjalan: false, kabar: null, galat: e });
    throw e;
  }
}

export const sedangSinkron = () => berjalan !== null;

/** Sidik wajah & nama jamaah dari database lokal (bisa offline). */
export async function muatSampelLokal(): Promise<{ sampel: SampelWajah[]; jamaah: Map<string, JamaahRow> }> {
  const [wajah, jamaah] = await Promise.all([db.wajah.toArray(), db.jamaah.toArray()]);
  const aktif = new Map(jamaah.filter((j) => !j.deleted).map((j) => [j.id, j]));
  return {
    jamaah: aktif,
    sampel: wajah
      .filter((w) => !w.deleted && w.versiModel === VERSI_MODEL && aktif.has(w.idJamaah))
      .map((w) => ({ idJamaah: w.idJamaah, embedding: w.embedding })),
  };
}

export const pengaturan = {
  wajibKedip: () => localStorage.getItem('wajib-kedip') === '1',
  setWajibKedip: (v: boolean) => localStorage.setItem('wajib-kedip', v ? '1' : '0'),
  /** Detik tanpa wajah sebelum kamera istirahat; 0 = tidak pernah. */
  batasIdle: () => Number(localStorage.getItem('batas-idle') ?? 30),
  setBatasIdle: (v: number) => localStorage.setItem('batas-idle', String(v)),
};
