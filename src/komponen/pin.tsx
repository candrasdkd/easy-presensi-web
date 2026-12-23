// Tampilan PIN admin: halaman buat PIN pertama kali, dialog minta PIN, dan
// ganti PIN lewat password akun kalau lupa.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KeyRound, LoaderCircle, LockKeyhole } from 'lucide-react';
import { db } from '../lib/data/db';
import { akunTersimpan } from '../lib/akun';
import { supabase } from '../lib/supabase';
import { PANJANG_PIN, aturPin, periksaPin, terkunciSampai, type HasilPin } from '../lib/pin';
import { Logo } from './ui';

/**
 * Selama [proses], ketikan diabaikan tapi kolomnya tidak dimatikan: mematikannya
 * menutup keyboard, dan setelah PIN salah kolomnya harus diketuk lagi.
 */
function KolomPin({ nilai, ubah, penuh, mati, proses }: { nilai: string; ubah: (v: string) => void; penuh: (v: string) => void; mati?: boolean; proses?: boolean }) {
  return (
    <input
      className="kolom text-center text-2xl tracking-[0.5em] tabular-nums"
      type="password"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      autoFocus
      aria-label="PIN admin"
      maxLength={PANJANG_PIN}
      disabled={mati}
      aria-busy={proses}
      value={nilai}
      onChange={(e) => {
        if (proses) return;
        const v = e.target.value.replace(/\D/g, '').slice(0, PANJANG_PIN);
        ubah(v);
        if (v.length === PANJANG_PIN) penuh(v);
      }}
    />
  );
}

/** Ketik PIN dua kali, lalu disimpan. */
function FormBuatPin({ selesai }: { selesai: () => void }) {
  const [pertama, setPertama] = useState<string | null>(null);
  const [nilai, setNilai] = useState('');
  const [galat, setGalat] = useState<string | null>(null);
  const [proses, setProses] = useState(false);

  async function penuh(v: string) {
    setNilai('');
    if (pertama === null) {
      setPertama(v);
      setGalat(null);
      return;
    }
    if (v !== pertama) {
      setPertama(null);
      setGalat('PIN tidak sama. Ulangi dari awal.');
      return;
    }
    setProses(true);
    try {
      await aturPin(db, v);
      selesai();
    } catch (e) {
      setGalat(e instanceof Error ? e.message : String(e));
      setPertama(null);
      setProses(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium text-stone-600">{pertama === null ? `PIN baru (${PANJANG_PIN} angka)` : 'Ketik PIN sekali lagi'}</p>
      <KolomPin key={pertama === null ? 'pertama' : 'ulang'} nilai={nilai} ubah={setNilai} penuh={penuh} proses={proses} />
      {galat && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{galat}</p>}
    </div>
  );
}

/** Wajib sebelum beranda kalau perangkat ini belum punya PIN admin. */
export function HalamanBuatPin() {
  return (
    <main className="flex min-h-dvh flex-col bg-gradient-to-b from-brand-50 via-stone-50 to-stone-50">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <Logo ukuran={64} />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Buat PIN admin</h1>
            <p className="mt-2 text-sm text-stone-500">
              PIN diminta untuk keluar dari mode scan, menutup sesi, dan mengubah pengaturan, supaya perangkat yang dipakai jamaah tidak bisa dipakai titip
              absen. Kalau lupa, bisa diganti dengan password akun.
            </p>
          </div>
        </div>
        <div className="kartu">
          {/* Selesai: App membaca ulang status PIN dari database. */}
          <FormBuatPin selesai={() => {}} />
        </div>
      </div>
    </main>
  );
}

type Mode = 'pin' | 'sandi' | 'baru';

/** Minta PIN admin. Kalau lupa, ganti PIN dengan password akun (butuh internet). */
function DialogPin({ judul, keterangan, selesai }: { judul: string; keterangan?: string; selesai: (ok: boolean) => void }) {
  const [mode, setMode] = useState<Mode>('pin');
  const [nilai, setNilai] = useState('');
  const [sandi, setSandi] = useState('');
  const [galat, setGalat] = useState<string | null>(null);
  const [proses, setProses] = useState(false);
  const [sampai, setSampai] = useState<number | null>(null);
  const [, setDetik] = useState(0);

  useEffect(() => {
    terkunciSampai(db).then(setSampai);
  }, []);
  useEffect(() => {
    if (!sampai) return;
    const t = setInterval(() => {
      if (Date.now() >= sampai) setSampai(null);
      setDetik((d) => d + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [sampai]);

  const terkunci = sampai !== null && Date.now() < sampai;

  async function periksa(v: string) {
    setProses(true);
    let r: HasilPin;
    try {
      r = await periksaPin(db, v);
    } catch (e) {
      setGalat(e instanceof Error ? e.message : String(e));
      return;
    } finally {
      setProses(false);
      setNilai('');
    }
    if (r.jenis === 'benar') return selesai(true);
    navigator.vibrate?.([60, 60, 60]);
    if (r.jenis === 'terkunci') {
      setGalat(null);
      setSampai(r.sampai);
    } else {
      setGalat(`PIN salah (${r.sisa} kesempatan lagi)`);
    }
  }

  async function cekSandi(e: FormEvent) {
    e.preventDefault();
    if (!navigator.onLine) {
      setGalat('Butuh internet untuk memeriksa password akun.');
      return;
    }
    setProses(true);
    setGalat(null);
    const email = akunTersimpan()?.email;
    const { error } = email ? await supabase.auth.signInWithPassword({ email, password: sandi }) : { error: new Error('Sesi login tidak ditemukan') };
    setProses(false);
    setSandi('');
    if (error) {
      setGalat(error.message === 'Invalid login credentials' ? 'Password salah' : error.message);
      return;
    }
    setMode('baru');
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 text-stone-900" onClick={() => !proses && selesai(false)}>
      <div className="kartu flex w-full max-w-sm flex-col gap-4" role="dialog" aria-modal="true" aria-label={judul} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700">
            {mode === 'pin' ? <LockKeyhole size={22} /> : <KeyRound size={22} />}
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight">{mode === 'pin' ? judul : 'Ganti PIN admin'}</h2>
            <p className="text-sm text-stone-500">
              {mode === 'pin' ? (keterangan ?? 'Masukkan PIN admin.') : mode === 'sandi' ? 'Masukkan password akun pengurus untuk membuat PIN baru.' : 'Password benar. Buat PIN baru.'}
            </p>
          </div>
        </div>

        {mode === 'pin' && (
          <>
            <KolomPin nilai={nilai} ubah={setNilai} penuh={periksa} mati={terkunci} proses={proses} />
            {terkunci && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Terlalu banyak salah. Coba lagi dalam {Math.ceil(((sampai ?? 0) - Date.now()) / 1000)} detik.
              </p>
            )}
          </>
        )}
        {mode === 'sandi' && (
          <form onSubmit={cekSandi} className="flex flex-col gap-3">
            <input
              className="kolom"
              type="password"
              autoComplete="current-password"
              placeholder="Password akun"
              autoFocus
              value={sandi}
              onChange={(e) => setSandi(e.target.value)}
              required
            />
            <button disabled={proses} className="tombol-utama">
              {proses && <LoaderCircle size={18} className="animate-spin" />}
              Lanjut
            </button>
          </form>
        )}
        {mode === 'baru' && <FormBuatPin selesai={() => selesai(true)} />}

        {galat && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{galat}</p>}

        <div className="flex items-center justify-between gap-2">
          {mode === 'pin' ? (
            <button
              type="button"
              className="text-sm font-medium text-brand-700"
              onClick={() => {
                setGalat(null);
                setMode('sandi');
              }}
            >
              Lupa PIN?
            </button>
          ) : (
            <span />
          )}
          <button type="button" disabled={proses} className="tombol-kedua px-5 py-2.5 text-sm" onClick={() => selesai(false)}>
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * `const pin = useMintaPin()`, lalu `if (await pin.minta('Tutup sesi?')) …`.
 * Taruh `{pin.elemen}` di halaman supaya dialognya tampil.
 */
export function useMintaPin() {
  const [permintaan, setPermintaan] = useState<{ judul: string; keterangan?: string; selesai: (ok: boolean) => void } | null>(null);
  const minta = useCallback((judul: string, keterangan?: string) => new Promise<boolean>((selesai) => setPermintaan({ judul, keterangan, selesai })), []);
  const elemen = permintaan && (
    <DialogPin
      judul={permintaan.judul}
      keterangan={permintaan.keterangan}
      selesai={(ok) => {
        permintaan.selesai(ok);
        setPermintaan(null);
      }}
    />
  );
  return { minta, elemen };
}
