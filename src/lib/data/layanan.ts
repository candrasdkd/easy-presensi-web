// Sambungan antara database lokal, Supabase, dan mesin wajah.
import { supabase } from '../supabase';
import { VERSI_MODEL } from '../wajah/embedder';
import type { SampelWajah } from '../wajah/cocok';
import { db, type JamaahRow } from './db';
import { ServerSupabase } from './server';
import { MesinSinkron, type HasilSinkron } from './sinkron';
import { infoTersimpan, perbaruiVersi, wajibUpdate } from '../versi';

let berjalan: Promise<HasilSinkron> | null = null;

/** Sinkron dua arah. Panggilan bersamaan memakai proses yang sama. */
export function sinkronkan(kabar?: (s: string) => void): Promise<HasilSinkron> {
  if (wajibUpdate(infoTersimpan())) return Promise.reject(new Error('Wajib update aplikasi dulu. Tekan Muat ulang di beranda.'));
  berjalan ??= new MesinSinkron(db, new ServerSupabase(supabase), VERSI_MODEL)
    .jalankan(kabar)
    .then(async (h) => {
      await perbaruiVersi();
      return h;
    })
    .finally(() => {
      berjalan = null;
    });
  return berjalan;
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
