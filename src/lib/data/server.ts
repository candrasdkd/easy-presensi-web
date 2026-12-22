import type { SupabaseClient } from '@supabase/supabase-js';
import type { ServerSinkron } from './sinkron';

/** Kunci utama tiap tabel sinkron, dipakai sebagai urutan kedua saat unduh. */
export const KUNCI_TABEL: Record<string, string[]> = {
  jamaah: ['id'],
  wajah: ['id'],
  sesi: ['id'],
  absensi: ['id_jamaah', 'tanggal'],
};

export class ServerSupabase implements ServerSinkron {
  constructor(private readonly c: SupabaseClient) {}

  async ambil(tabel: string, sejak: string | null, dari: number, jumlah: number) {
    let q = this.c.from(tabel).select();
    if (sejak) q = q.gt('updated_at', sejak);
    let urut = q.order('updated_at', { ascending: true });
    // Satu kali upsert memberi `updated_at` yang sama ke ratusan baris. Tanpa
    // urutan kedua, urutan baris kembar bisa berbeda antar halaman sehingga
    // ada baris yang terlewat.
    for (const k of KUNCI_TABEL[tabel] ?? ['id']) urut = urut.order(k, { ascending: true });
    const { data, error } = await urut.range(dari, dari + jumlah - 1);
    if (error) throw error;
    return data ?? [];
  }

  async kirim(tabel: string, baris: Record<string, unknown>[], kunci: string, abaikanDuplikat = false) {
    if (baris.length === 0) return;
    const { error } = await this.c.from(tabel).upsert(baris, { onConflict: kunci, ignoreDuplicates: abaikanDuplikat });
    if (error) throw error;
  }
}
