import type { SupabaseClient } from '@supabase/supabase-js';
import type { ServerSinkron } from './sinkron';

export class ServerSupabase implements ServerSinkron {
  constructor(private readonly c: SupabaseClient) {}

  async ambil(tabel: string, sejak: string | null, dari: number, jumlah: number) {
    let q = this.c.from(tabel).select();
    if (sejak) q = q.gt('updated_at', sejak);
    const { data, error } = await q.order('updated_at', { ascending: true }).range(dari, dari + jumlah - 1);
    if (error) throw error;
    return data ?? [];
  }

  async kirim(tabel: string, baris: Record<string, unknown>[], kunci: string, abaikanDuplikat = false) {
    if (baris.length === 0) return;
    const { error } = await this.c.from(tabel).upsert(baris, { onConflict: kunci, ignoreDuplicates: abaikanDuplikat });
    if (error) throw error;
  }
}
