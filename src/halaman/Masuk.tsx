import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, LoaderCircle, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Logo } from '../komponen/ui';

export default function Masuk() {
  const [email, setEmail] = useState('');
  const [sandi, setSandi] = useState('');
  const [lihat, setLihat] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [proses, setProses] = useState(false);

  async function kirim(e: FormEvent) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password: sandi });
    setProses(false);
    if (error) setGalat(error.message === 'Invalid login credentials' ? 'Email atau password salah' : error.message);
  }

  return (
    <main className="flex min-h-dvh flex-col bg-gradient-to-b from-brand-50 via-stone-50 to-stone-50">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 p-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <Logo ukuran={76} />
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Easy Presensi</h1>
            <p className="mt-1 text-stone-500">Absensi pengajian dengan scan wajah</p>
          </div>
        </div>

        <form onSubmit={kirim} className="kartu flex flex-col gap-3 p-6">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-stone-600">
            Email pengurus
            <input className="kolom" type="email" inputMode="email" autoComplete="username" placeholder="nama@contoh.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-stone-600">
            Password
            <span className="relative">
              <input className="kolom pr-12" type={lihat ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" value={sandi} onChange={(e) => setSandi(e.target.value)} required />
              <button type="button" onClick={() => setLihat((v) => !v)} aria-label={lihat ? 'Sembunyikan password' : 'Lihat password'} className="absolute inset-y-0 right-2 grid w-10 place-items-center text-stone-400">
                {lihat ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </span>
          </label>
          {galat && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{galat}</p>}
          <button disabled={proses} className="tombol-utama mt-2">
            {proses && <LoaderCircle size={18} className="animate-spin" />}
            {proses ? 'Masuk…' : 'Masuk'}
          </button>
        </form>

        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-stone-400">
          <ShieldCheck size={14} /> Akun yang sama dengan app Android
        </p>
      </div>
    </main>
  );
}
