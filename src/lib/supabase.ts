import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const kunci = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
if (!url || !kunci) throw new Error('Isi VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY di .env.local');

/** Tempat login disimpan di localStorage. Sama dengan bawaan supabase-js, supaya yang sudah login tidak keluar. */
export const KUNCI_LOGIN = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;

/** Hanya publishable key. Jangan pernah memakai secret / service_role key di web. */
export const supabase = createClient(url, kunci, { auth: { storageKey: KUNCI_LOGIN } });
