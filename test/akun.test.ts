import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase', () => ({ KUNCI_LOGIN: 'login' }));
const { akunTersimpan } = await import('../src/lib/akun');

const simpanan = (isi: unknown) => ({ getItem: (k: string) => (k !== 'login' || isi === undefined ? null : typeof isi === 'string' ? isi : JSON.stringify(isi)) });
const user = { id: 'u1', email: 'uji@contoh.test' };

describe('akunTersimpan', () => {
  it('token sudah kedaluwarsa tetap dianggap login', () => {
    expect(akunTersimpan(simpanan({ access_token: 'a', refresh_token: 'r', expires_at: 1, user }))).toEqual({ id: 'u1', email: 'uji@contoh.test' });
  });
  it('belum login, sudah keluar, atau simpanan rusak → null', () => {
    expect(akunTersimpan(simpanan(undefined))).toBeNull();
    expect(akunTersimpan(simpanan({ access_token: 'a', user }))).toBeNull();
    expect(akunTersimpan(simpanan({ refresh_token: 'r' }))).toBeNull();
    expect(akunTersimpan(simpanan('{rusak'))).toBeNull();
  });
});
