import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { ServerSupabase } from '../src/lib/data/server';

describe('ServerSupabase.ambil', () => {
  it('mengurutkan updated_at lalu kunci tabel, supaya halaman tidak melewatkan baris kembar', async () => {
    const alamat: string[] = [];
    const c = createClient('http://contoh.test', 'kunci-uji', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (u) => {
          alamat.push(decodeURIComponent(String(u)));
          return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
        },
      },
    });
    const s = new ServerSupabase(c);
    await s.ambil('jamaah', null, 0, 500);
    await s.ambil('absensi', '2026-12-20T00:00:00.000Z', 500, 500);
    expect(alamat[0]).toContain('order=updated_at.asc,id.asc');
    expect(alamat[1]).toContain('order=updated_at.asc,id_jamaah.asc,tanggal.asc');
  });
});
