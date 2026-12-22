import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import toast from 'react-hot-toast';
import { ChevronRight, CircleAlert, CircleCheck, CloudOff, Download, RotateCw, LoaderCircle, LogOut, RefreshCw, ScanFace, SlidersHorizontal, UserCheck, WifiOff } from 'lucide-react';
import type { Halaman } from '../App';
import { supabase } from '../lib/supabase';
import { db, formatJam, formatTanggal, formatTanggalPanjang, namaTampil } from '../lib/data/db';
import { bukaSesi, hapusDataPerangkat, jumlahBelumTerkirim, sesiTerbuka, tutupSesi } from '../lib/data/sesi';
import { pengaturan, sedangSinkron, sinkronkan } from '../lib/data/layanan';
import { VERSI_MODEL } from '../lib/wajah/embedder';
import { VERSI, adaBaru, muatUlangKeVersiBaru, perluDiingatkan, tandaiDiingatkan, useInfoVersi, versiDiingatkan, wajibUpdate, type InfoVersi } from '../lib/versi';
import { amankanMesin, cekKesiapan, siapkanOffline, type Kesiapan } from '../lib/offline';
import { Avatar, Cincin, Logo } from '../komponen/ui';
import { useStatusSinkron } from '../komponen/sinkron';
import { galatJaringan } from '../lib/data/otomatis';
import { useMintaPin } from '../komponen/pin';

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const ubah = () => setOnline(navigator.onLine);
    addEventListener('online', ubah);
    addEventListener('offline', ubah);
    return () => {
      removeEventListener('online', ubah);
      removeEventListener('offline', ubah);
    };
  }, []);
  return online;
}

const sapaan = () => {
  const j = new Date().getHours();
  return j < 11 ? 'Selamat pagi' : j < 15 ? 'Selamat siang' : j < 18 ? 'Selamat sore' : 'Selamat malam';
};

export default function Beranda({ email, buka }: { email: string; buka: (h: Halaman) => void }) {
  const hariIni = formatTanggal(new Date());
  const online = useOnline();
  const sesi = useLiveQuery(() => sesiTerbuka(db), []);
  const hadir = useLiveQuery(() => db.absensi.where('tanggal').equals(hariIni).toArray(), [hariIni], []);
  const belum = useLiveQuery(() => jumlahBelumTerkirim(db), [], 0);
  const data = useLiveQuery(async () => {
    const [jamaah, wajah, terakhir] = await Promise.all([
      db.jamaah.filter((j) => !j.deleted).count(),
      db.wajah.filter((w) => w.versiModel === VERSI_MODEL).toArray(),
      db.baca('last_sync_at'),
    ]);
    return { jamaah, berwajah: new Set(wajah.map((w) => w.idJamaah)).size, terakhir };
  }, []);
  const [kabar, setKabar] = useState<string | null>(null);
  const status = useStatusSinkron();
  // Sinkron otomatis juga tampil di sini.
  const jalan = kabar ?? (status.berjalan ? (status.kabar ?? 'Menyinkron…') : null);
  const [wajibKedip, setWajibKedip] = useState(pengaturan.wajibKedip);
  const pin = useMintaPin();
  const [keluar, setKeluar] = useState(false);
  const infoVersi = useInfoVersi();
  const [diingatkan, setDiingatkan] = useState(versiDiingatkan);
  const [kesiapan, setKesiapan] = useState<Kesiapan | null>(null);
  const [menyiapkan, setMenyiapkan] = useState<string | null>(null);
  const cek = () => cekKesiapan().then(setKesiapan);

  // Cek ulang setiap data berubah. Saat online, model wajah diunduh & disimpan
  // di belakang layar supaya scan langsung siap dipakai tanpa internet.
  useEffect(() => {
    void cek();
  }, [data, belum]);
  useEffect(() => {
    if (navigator.onLine) amankanMesin().then(cek, () => {});
  }, []);

  async function siapkan() {
    try {
      await siapkanOffline(setMenyiapkan);
      toast.success('Siap dipakai offline');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setMenyiapkan(null);
      void cek();
    }
  }

  async function sinkron() {
    try {
      setKabar('Menyiapkan…');
      const h = await sinkronkan(setKabar);
      const masuk = Object.values(h.diterima).reduce((a, b) => a + b, 0);
      toast.success(`Sinkron selesai · ${masuk} diterima · ${h.terkirim.absensi} absen terkirim`);
    } catch (e) {
      toast.error(`Sinkron gagal: ${e instanceof Error ? e.message : e}`);
    } finally {
      setKabar(null);
    }
  }

  async function mulai() {
    if (wajibUpdate(infoVersi)) {
      toast.error(`Wajib update ke versi ${infoVersi?.terbaru}. Tekan Muat ulang.`);
      return;
    }
    if (!data?.berwajah) {
      toast.error('Belum ada data wajah. Tekan Siapkan offline dulu (butuh internet).');
      return;
    }
    if (!online && kesiapan && !kesiapan.siap) {
      toast.error('Perangkat ini belum siap offline. Sambungkan internet lalu tekan Siapkan offline.');
      return;
    }
    const { data: u } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
    await bukaSesi(db, { dibukaOleh: u.user?.id ?? null });
    buka('scan');
  }

  async function tutup() {
    if (!sesi || !(await pin.minta('Tutup sesi?', 'Sesi hari ini bisa dibuka lagi kapan saja.'))) return;
    await tutupSesi(db, sesi.id);
    toast.success('Sesi ditutup');
  }

  async function ubahKedip(v: boolean) {
    const ok = await pin.minta(
      v ? 'Nyalakan wajib kedip?' : 'Matikan wajib kedip?',
      v ? 'Jamaah harus berkedip saat scan, supaya tidak bisa absen pakai foto.' : 'Absen pakai foto jadi lebih mudah lolos.',
    );
    if (!ok) return;
    pengaturan.setWajibKedip(v);
    setWajibKedip(v);
  }

  const lewatWajah = hadir.filter((a) => a.cara === 'wajah').length;
  const total = data?.jamaah ?? 0;
  const persen = total ? hadir.length / total : 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col gap-4 px-4 pb-10" style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}>
      <header className="flex items-center gap-3 pt-2">
        <Logo ukuran={42} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-stone-500">{sapaan()}</p>
          <h1 className="truncate text-lg font-bold tracking-tight">Easy Presensi</h1>
        </div>
        <button
          aria-label="Keluar dari akun"
          className="grid h-10 w-10 place-items-center rounded-full text-stone-500 active:bg-stone-200"
          onClick={() => setKeluar(true)}
        >
          <LogOut size={20} />
        </button>
      </header>

      {adaBaru(infoVersi) && infoVersi && <SpandukVersi terbaru={infoVersi.terbaru} wajib={wajibUpdate(infoVersi)} catatan={infoVersi.catatan} online={online} />}

      {/* Kartu sesi */}
      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-brand-600 via-brand-700 to-brand-950 p-6 text-white shadow-lg shadow-brand-900/25">
        <div className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-20 -left-10 h-40 w-40 rounded-full bg-white/5" />
        <div className="relative flex items-center gap-5">
          <Cincin nilai={persen} ukuran={104} tebal={10}>
            <div className="text-center leading-none">
              <span className="text-3xl font-bold tabular-nums">{hadir.length}</span>
              <span className="mt-1 block text-[11px] text-white/70">dari {total}</span>
            </div>
          </Cincin>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-white/70">{formatTanggalPanjang(new Date())}</p>
            <p className="mt-1 text-xl font-semibold">Hadir hari ini</p>
            <span className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${sesi ? 'bg-white/15' : 'bg-black/20 text-white/80'}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${sesi ? 'animate-pulse bg-brand-300' : 'bg-white/50'}`} />
              {sesi ? `Sesi dibuka ${formatJam(sesi.jamBuka)}` : 'Sesi belum dibuka'}
            </span>
          </div>
        </div>
        <div className="relative mt-5 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-2xl bg-white/10 px-4 py-2.5">
            <p className="text-white/60">Scan wajah</p>
            <p className="text-lg font-semibold tabular-nums">{lewatWajah}</p>
          </div>
          <div className="rounded-2xl bg-white/10 px-4 py-2.5">
            <p className="text-white/60">Manual</p>
            <p className="text-lg font-semibold tabular-nums">{hadir.length - lewatWajah}</p>
          </div>
        </div>
        <div className="relative mt-4 flex gap-2">
          <button onClick={mulai} className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white px-4 py-4 text-base font-semibold text-brand-800 shadow-sm transition active:scale-[0.98]">
            <ScanFace size={22} /> {sesi ? 'Lanjut scan' : 'Buka sesi & scan'}
          </button>
          {sesi && (
            <button onClick={tutup} className="rounded-2xl bg-white/15 px-4 py-4 font-semibold transition active:scale-[0.98] active:bg-white/25">
              Tutup
            </button>
          )}
        </div>
      </section>

      {/* Sinkron */}
      <section className="kartu flex items-center gap-4 p-4">
        <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${!online ? 'bg-stone-100 text-stone-500' : belum ? 'bg-amber-50 text-amber-700' : 'bg-brand-50 text-brand-700'}`}>
          {!online ? <CloudOff size={22} /> : jalan ? <LoaderCircle size={22} className="animate-spin" /> : <RefreshCw size={22} />}
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold">{jalan ?? (belum ? `${belum} data belum terkirim` : 'Semua data terkirim')}</p>
          <p className="truncate text-stone-500">
            {!online
              ? belum
                ? 'Offline · kirim lewat Sinkron saat ada internet'
                : 'Offline · absen tetap tersimpan di perangkat'
              : status.galat != null && !jalan
                ? galatJaringan(status.galat)
                  ? 'Tidak ada internet · data aman di perangkat'
                  : 'Sinkron gagal · tekan Sinkron untuk mencoba lagi'
                : belum && !jalan
                  ? 'Tekan Sinkron untuk mengirim ke server'
                  : data?.terakhir
                    ? `Data server diperbarui ${formatJam(data.terakhir)}${data.terakhir.slice(0, 10) === hariIni ? ' hari ini' : `, ${formatTanggalPanjang(new Date(data.terakhir))}`}`
                    : 'Belum pernah sinkron'}
          </p>
        </div>
        <button disabled={jalan !== null || !online} onClick={sinkron} className="tombol-kedua px-4 py-2.5 text-sm">
          Sinkron
        </button>
      </section>

      <KartuOffline kesiapan={kesiapan} online={online} menyiapkan={menyiapkan} siapkan={siapkan} />

      {/* Menu */}
      <section className="grid grid-cols-2 gap-3">
        <button disabled={!sesi} onClick={() => buka('manual')} className="kartu flex flex-col items-start gap-3 p-4 text-left transition active:scale-[0.98] disabled:opacity-50">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-sky-50 text-sky-700">
            <UserCheck size={22} />
          </span>
          <span>
            <span className="block font-semibold">Absen manual</span>
            <span className="block text-xs text-stone-500">{sesi ? 'Cari nama jamaah' : 'Buka sesi dulu'}</span>
          </span>
        </button>
        <button onClick={() => buka('uji')} className="kartu flex flex-col items-start gap-3 p-4 text-left transition active:scale-[0.98]">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-violet-50 text-violet-700">
            <SlidersHorizontal size={22} />
          </span>
          <span>
            <span className="block font-semibold">Uji & kalibrasi</span>
            <span className="block text-xs text-stone-500">Cek skor wajah</span>
          </span>
        </button>
      </section>

      {/* Status & pengaturan */}
      <section className="kartu flex flex-col divide-y divide-stone-100 p-0 text-sm">
        <label className="flex items-center gap-3 px-5 py-4">
          <span className="flex-1">
            <span className="block font-medium">Wajib kedip</span>
            <span className="block text-stone-500">Mencegah absen pakai foto</span>
          </span>
          <Saklar nyala={wajibKedip} ubah={ubahKedip} />
        </label>
        <Baris judul="Akun" isi={<span className="truncate">{email}</span>} />
        <Baris judul="Versi" isi={`${VERSI}${infoVersi && !adaBaru(infoVersi) ? ' · terbaru' : ''}`} />
      </section>

      {hadir.length > 0 && <DaftarHadir tanggal={hariIni} />}
      {pin.elemen}
      {keluar && <DialogKeluar email={email} belum={belum} tutup={() => setKeluar(false)} />}
      {/* Muat ulang butuh internet, dan jangan menimpa dialog lain. */}
      {infoVersi && online && !keluar && !pin.elemen && perluDiingatkan(infoVersi, diingatkan) && (
        <ModalUpdate info={infoVersi} tutup={() => setDiingatkan(infoVersi.terbaru)} />
      )}
    </main>
  );
}

/**
 * Keluar akun, dengan pilihan menghapus data jamaah & sidik wajah dari
 * perangkat ini (bawaan: hapus) kalau semuanya sudah terkirim.
 */
function DialogKeluar({ email, belum, tutup }: { email: string; belum: number; tutup: () => void }) {
  const [hapus, setHapus] = useState(belum === 0);
  const [proses, setProses] = useState(false);

  async function keluar() {
    const hapusData = hapus && belum === 0;
    if (hapusData && sedangSinkron()) {
      toast.error('Tunggu sinkron selesai dulu.');
      return;
    }
    setProses(true);
    // `local`: hanya perangkat ini yang keluar. Bawaan supabase-js (`global`)
    // ikut mengeluarkan semua HP Android yang memakai akun yang sama. Tidak
    // butuh internet.
    await supabase.auth.signOut({ scope: 'local' });
    if (!hapusData) return;
    try {
      await hapusDataPerangkat(db);
      toast.success('Data di perangkat ini sudah dihapus');
    } catch (e) {
      toast.error(`Data gagal dihapus: ${e instanceof Error ? e.message : e}`);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4" onClick={() => !proses && tutup()}>
      <div className="kartu flex w-full max-w-sm flex-col gap-4" role="dialog" aria-modal="true" aria-label="Keluar dari akun" onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 className="text-lg font-bold tracking-tight">Keluar dari akun?</h2>
          <p className="mt-0.5 truncate text-sm text-stone-500">{email}</p>
        </div>
        {belum > 0 ? (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Masih ada {belum} data yang belum terkirim. Data itu tetap tersimpan di perangkat ini dan dikirim setelah login lagi.
          </p>
        ) : (
          <label className="flex items-start gap-3 rounded-2xl bg-stone-50 p-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" checked={hapus} onChange={(e) => setHapus(e.target.checked)} />
            <span>
              <span className="block font-medium">Hapus data jamaah & wajah dari perangkat ini</span>
              <span className="block text-stone-500">Disarankan kalau perangkat dipakai bergantian. Semua sudah terkirim; data diunduh lagi lewat sinkron setelah login.</span>
            </span>
          </label>
        )}
        <div className="flex justify-end gap-2">
          <button className="tombol-kedua px-5 py-2.5 text-sm" disabled={proses} onClick={tutup}>
            Batal
          </button>
          <button className="tombol-utama px-5 py-2.5 text-sm" disabled={proses} onClick={keluar}>
            {proses && <LoaderCircle size={16} className="animate-spin" />}
            Keluar
          </button>
        </div>
      </div>
    </div>
  );
}

/** Ajakan update saat versi terpasang lebih lama dari versi terbaru di server. */
function ModalUpdate({ info, tutup }: { info: InfoVersi; tutup: () => void }) {
  const [proses, setProses] = useState(false);
  const wajib = wajibUpdate(info);
  const judul = wajib ? 'Wajib update dulu' : 'Versi baru tersedia';

  function nanti() {
    if (proses) return;
    tandaiDiingatkan(info.terbaru);
    tutup();
  }

  function update() {
    setProses(true);
    // Ditandai juga di sini: kalau web versi baru belum tayang, setelah dimuat
    // ulang cukup spanduk yang tampil, bukan modal lagi.
    tandaiDiingatkan(info.terbaru);
    void muatUlangKeVersiBaru();
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4" onClick={nanti}>
      <div className="kartu flex w-full max-w-sm flex-col gap-4" role="dialog" aria-modal="true" aria-label={judul} onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 className="text-lg font-bold tracking-tight">{judul}</h2>
          <p className="mt-1 text-sm text-stone-500">
            {wajib
              ? `Aplikasi ini versi ${VERSI}, sedangkan minimal versi ${info.minimal}. Update ke versi ${info.terbaru} supaya data absen tetap cocok dengan perangkat lain.`
              : `Aplikasi ini versi ${VERSI}. Muat ulang untuk memakai versi ${info.terbaru}.`}
          </p>
          {info.catatan && <p className="mt-2 text-sm whitespace-pre-line text-stone-700">{info.catatan}</p>}
        </div>
        <div className="flex justify-end gap-2">
          <button className="tombol-kedua px-5 py-2.5 text-sm" disabled={proses} onClick={nanti}>
            Nanti
          </button>
          <button className="tombol-utama px-5 py-2.5 text-sm" disabled={proses} onClick={update}>
            {proses && <LoaderCircle size={16} className="animate-spin" />}
            {proses ? 'Memuat…' : 'Muat ulang'}
          </button>
        </div>
      </div>
    </div>
  );
}

function SpandukVersi({ terbaru, wajib, catatan, online }: { terbaru: string; wajib: boolean; catatan: string | null; online: boolean }) {
  const [proses, setProses] = useState(false);
  return (
    <section className={`flex items-center gap-3 rounded-3xl p-4 ${wajib ? 'bg-red-50 text-red-900' : 'bg-sky-50 text-sky-900'}`}>
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${wajib ? 'bg-red-100 text-red-700' : 'bg-sky-100 text-sky-700'}`}>
        <RotateCw size={20} />
      </span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-semibold">{wajib ? `Wajib update ke versi ${terbaru}` : `Versi ${terbaru} tersedia`}</span>
        <span className="line-clamp-2 block opacity-75">{catatan ?? `Terpasang versi ${VERSI}`}</span>
      </span>
      <button
        disabled={!online || proses}
        onClick={() => {
          setProses(true);
          void muatUlangKeVersiBaru();
        }}
        className={`shrink-0 rounded-2xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 ${wajib ? 'bg-red-600' : 'bg-sky-600'}`}
      >
        {proses ? 'Memuat…' : 'Muat ulang'}
      </button>
    </section>
  );
}

function KartuOffline({ kesiapan, online, menyiapkan, siapkan }: { kesiapan: Kesiapan | null; online: boolean; menyiapkan: string | null; siapkan: () => void }) {
  const [buka, setBuka] = useState(false);
  if (!kesiapan) return null;
  const terbuka = buka || !kesiapan.siap;
  return (
    <section className={`kartu p-0 ${kesiapan.siap ? '' : 'border-amber-200 bg-amber-50/40'}`}>
      <button onClick={() => setBuka((v) => !v)} className="flex w-full items-center gap-4 p-4 text-left">
        <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${kesiapan.siap ? 'bg-brand-50 text-brand-700' : 'bg-amber-100 text-amber-700'}`}>
          {kesiapan.siap ? <WifiOff size={22} /> : <CircleAlert size={22} />}
        </span>
        <span className="min-w-0 flex-1 text-sm">
          <span className="block font-semibold">{kesiapan.siap ? 'Siap dipakai offline' : 'Belum siap offline'}</span>
          <span className="block text-stone-500">
            {kesiapan.siap ? 'Scan & absen tetap jalan tanpa internet' : `${kesiapan.kurang} hal perlu disiapkan selagi ada internet`}
          </span>
        </span>
        <ChevronRight size={18} className={`text-stone-400 transition ${terbuka ? 'rotate-90' : ''}`} />
      </button>
      {terbuka && (
        <div className="border-t border-stone-100 px-4 pt-2 pb-4">
          <ul className="flex flex-col">
            {kesiapan.syarat.map((s) => (
              <li key={s.id} className="flex gap-3 py-2.5">
                {s.ok ? (
                  <CircleCheck size={20} className="mt-0.5 shrink-0 text-brand-600" />
                ) : (
                  <CircleAlert size={20} className={`mt-0.5 shrink-0 ${s.wajib ? 'text-amber-600' : 'text-stone-400'}`} />
                )}
                <span className="min-w-0 text-sm">
                  <span className="block font-medium">
                    {s.judul}
                    {!s.wajib && <span className="ml-1.5 rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-500 uppercase">anjuran</span>}
                  </span>
                  <span className="block text-stone-500">{s.keterangan}</span>
                </span>
              </li>
            ))}
          </ul>
          {!kesiapan.syarat.every((s) => s.ok || s.id === 'layarUtama') && (
            <button disabled={!online || menyiapkan !== null} onClick={siapkan} className="tombol-utama mt-2 w-full">
              {menyiapkan ? <LoaderCircle size={18} className="animate-spin" /> : <Download size={18} />}
              {menyiapkan ?? (online ? 'Siapkan offline' : 'Butuh internet untuk menyiapkan')}
            </button>
          )}
          <p className="mt-3 text-xs text-stone-400">Siapkan sebelum berangkat ke lokasi. Absen offline tersimpan di perangkat; kirim lewat tombol Sinkron saat ada internet.</p>
        </div>
      )}
    </section>
  );
}

function Baris({ judul, isi }: { judul: string; isi: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-4">
      <span className="font-medium">{judul}</span>
      <span className="min-w-0 text-right text-stone-500">{isi}</span>
    </div>
  );
}

function Saklar({ nyala, ubah }: { nyala: boolean; ubah: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={nyala}
      onClick={() => ubah(!nyala)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${nyala ? 'bg-brand-600' : 'bg-stone-300'}`}
    >
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-[left] ${nyala ? 'left-[1.375rem]' : 'left-0.5'}`} />
    </button>
  );
}

function DaftarHadir({ tanggal }: { tanggal: string }) {
  const [semua, setSemua] = useState(false);
  const baris = useLiveQuery(async () => {
    const absen = await db.absensi.where('tanggal').equals(tanggal).toArray();
    const jamaah = await db.jamaah.bulkGet(absen.map((a) => a.idJamaah));
    return absen.map((a, i) => ({ a, j: jamaah[i] })).sort((x, y) => y.a.jamMasuk.localeCompare(x.a.jamMasuk));
  }, [tanggal]);
  if (!baris) return null;
  const tampil = semua ? baris : baris.slice(0, 6);
  return (
    <section className="kartu p-0">
      <div className="flex items-center justify-between px-5 pt-5 pb-2">
        <h2 className="font-semibold">Baru hadir</h2>
        <span className="text-sm text-stone-400">{baris.length} orang</span>
      </div>
      <ul className="divide-y divide-stone-100">
        {tampil.map(({ a, j }) => (
          <li key={a.idJamaah} className="flex items-center gap-3 px-5 py-3">
            <Avatar nama={namaTampil(j)} ukuran="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{namaTampil(j)}</span>
              <span className="block text-xs text-stone-500">
                {a.cara === 'wajah' ? 'Scan wajah' : 'Manual'}
                {a.statusUpload === 0 && <span className="text-amber-600"> · belum terkirim</span>}
              </span>
            </span>
            <span className="text-sm tabular-nums text-stone-500">{formatJam(a.jamMasuk)}</span>
          </li>
        ))}
      </ul>
      {baris.length > 6 && (
        <button onClick={() => setSemua((v) => !v)} className="flex w-full items-center justify-center gap-1 border-t border-stone-100 py-3 text-sm font-medium text-brand-700">
          {semua ? 'Tampilkan lebih sedikit' : `Lihat semua (${baris.length})`} <ChevronRight size={16} className={semua ? '-rotate-90' : 'rotate-90'} />
        </button>
      )}
    </section>
  );
}
