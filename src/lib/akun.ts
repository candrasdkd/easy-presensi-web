// Akun pengurus yang login di perangkat ini.
import { KUNCI_LOGIN } from './supabase';

export interface Akun {
  id: string;
  email: string;
}

/**
 * Dibaca langsung dari login yang disimpan supabase-js, tanpa internet.
 *
 * `supabase.auth.getSession()` tidak dipakai untuk ini: token login hanya
 * berlaku sekitar 1 jam, dan kalau sudah lewat ia menghubungi server dulu.
 * Saat offline itu berakhir (setelah ±25 detik) dengan "tidak ada sesi",
 * padahal pengurus belum keluar. supabase-js menghapus simpanan ini saat
 * pengurus keluar atau server menolak login-nya, jadi selama masih ada
 * artinya masih login.
 */
export function akunTersimpan(simpanan: Pick<Storage, 'getItem'> = localStorage): Akun | null {
  try {
    const s = JSON.parse(simpanan.getItem(KUNCI_LOGIN) ?? 'null');
    if (!s?.refresh_token || typeof s.user?.id !== 'string') return null;
    return { id: s.user.id, email: s.user.email ?? '' };
  } catch {
    return null;
  }
}
