// Mode scan absensi: kamera menyala terus, setiap wajah yang dikenali dicatat.
// Alurnya mengikuti `absensi_scan_page.dart` di app Android.
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CircleCheck, LoaderCircle, ScanFace, X } from 'lucide-react';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { db, formatJam, formatTanggalPanjang, namaTampil, type JamaahRow, type SesiRow } from '../lib/data/db';
import { inisial } from '../komponen/ui';
import { useMintaPin } from '../komponen/pin';
import { absen, sesiTerbuka } from '../lib/data/sesi';
import { muatSampelLokal, pantauStatusSinkron, pengaturan, statusSinkron } from '../lib/data/layanan';
import { BarisSinkronGelap, PenandaScan } from '../komponen/sinkron';
import { masalahCahaya, PESAN_CAHAYA, ukurCahaya } from '../lib/wajah/cahaya';
import { GabungFrame, rincianSkor, type SampelWajah } from '../lib/wajah/cocok';
import { PembuatSidik } from '../lib/wajah/embedder';
import { kotakDariMata, muatDetektor, paramTersimpan, tolehan, wajahDariHasil } from '../lib/wajah/detektor';
import { putarSuara, type Suara } from '../lib/suara';
import { DetektorKedip } from '../lib/wajah/kedip';
import { dariRgba, potongWajah, sudutMata } from '../lib/wajah/proses';

type Status = 'mencari' | 'sesuaikan' | 'pas' | 'berhasil' | 'gagal';
type JenisHasil = 'hadir' | 'sudah' | 'ragu' | 'tidakDikenal';

interface Hasil {
  jenis: JenisHasil;
  judul: string;
  keterangan: string;
  /** Angka kecil untuk pengurus, mis. "Kemiripan 0,71 · perlu 0,75". */
  rincian?: string;
}

const SUARA: Record<JenisHasil, Suara> = { hadir: 'berhasil', sudah: 'sudah', ragu: 'gagal', tidakDikenal: 'gagal' };

const TAMPIL_MIN = 1500;
const TAMPIL_MAKS = 4000;
const JEDA_FRAME = 90;
/** Pusat bingkai oval sebagai pecahan tinggi (sama dengan Android). */
const PUSAT_Y = 0.45;

const WARNA: Record<Status, string> = {
  mencari: 'border-white/60',
  sesuaikan: 'border-amber-400',
  pas: 'border-sky-400',
  berhasil: 'border-brand-400',
  gagal: 'border-red-500',
};

const TITIK: Record<Status, string> = {
  mencari: 'bg-white/70',
  sesuaikan: 'bg-amber-400',
  pas: 'animate-pulse bg-sky-400',
  berhasil: 'bg-brand-400',
  gagal: 'bg-red-500',
};

export default function Scan({ keluar }: { keluar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const kanvas = useRef<HTMLCanvasElement>(null);
  const [siap, setSiap] = useState<string | null>('Memuat model…');
  const [arahan, setArahan] = useState('Berdiri di depan kamera');
  const [status, setStatus] = useState<Status>('mencari');
  const [hasil, setHasil] = useState<Hasil | null>(null);
  const [istirahat, setIstirahat] = useState(false);
  const [sesi, setSesi] = useState<SesiRow | null>(null);
  const [jam, setJam] = useState(() => new Date());
  const tanggal = sesi?.tanggal ?? '';
  const jumlahHadir = useLiveQuery(() => (tanggal ? db.absensi.where('tanggal').equals(tanggal).count() : 0), [tanggal], 0);

  // Jam di layar istirahat.
  useEffect(() => {
    const t = setInterval(() => setJam(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Layar tetap menyala selama mode scan.
  useEffect(() => {
    let kunci: WakeLockSentinel | null = null;
    const minta = async () => {
      try {
        if (document.visibilityState === 'visible') kunci = await navigator.wakeLock?.request('screen');
      } catch {
        /* tidak didukung / ditolak: abaikan */
      }
    };
    minta();
    document.addEventListener('visibilitychange', minta);
    return () => {
      document.removeEventListener('visibilitychange', minta);
      kunci?.release().catch(() => {});
    };
  }, []);

  /** Dialog PIN terbuka: wajah pengurus tidak ikut discan dan ketikan PIN tidak tersendat. */
  const tahan = useRef(false);

  useEffect(() => {
    let henti = false;
    let aliran: MediaStream | null = null;
    let detektor: FaceLandmarker;
    let sidik: PembuatSidik;
    let sampel: SampelWajah[] = [];
    let jamaah = new Map<string, JamaahRow>();
    let sesiAktif: SesiRow;
    const wajibKedip = pengaturan.wajibKedip();
    const batasIdle = pengaturan.batasIdle() * 1000;
    const param = paramTersimpan();
    const gabung = new GabungFrame();
    const kedip = new DetektorKedip();
    let stabil = 0;
    let waktuHasil: number | null = null;
    let aktifTerakhir = Date.now();
    let tidur = false;
    let sibuk = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const ubah = (a: string, s: Status) => {
      setArahan(a);
      setStatus(s);
    };

    const siapBerikutnya = () => {
      kedip.reset();
      gabung.reset();
      stabil = 0;
      waktuHasil = null;
      setHasil(null);
      ubah('Berdiri di depan kamera', 'mencari');
    };

    async function nyalakan() {
      aliran = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      const v = video.current!;
      v.srcObject = aliran;
      await v.play();
      aktifTerakhir = Date.now();
    }

    function matikan() {
      aliran?.getTracks().forEach((t) => t.stop());
      aliran = null;
    }

    async function frame() {
      if (henti) return;
      if (tahan.current) aktifTerakhir = Date.now();
      if (!tidur && !sibuk && !tahan.current) {
        sibuk = true;
        try {
          await prosesFrame();
        } catch (e) {
          console.error(e);
        } finally {
          sibuk = false;
        }
      }
      if (!tidur && batasIdle > 0 && waktuHasil === null && Date.now() - aktifTerakhir > batasIdle) {
        tidur = true;
        matikan();
        siapBerikutnya();
        setIstirahat(true);
      }
      timer = setTimeout(frame, JEDA_FRAME);
    }

    async function prosesFrame() {
      const v = video.current;
      const c = kanvas.current;
      if (!v || !c || v.videoWidth === 0) return;
      const lebar = v.videoWidth;
      const tinggi = v.videoHeight;
      if (c.width !== lebar) c.width = lebar;
      if (c.height !== tinggi) c.height = tinggi;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(v, 0, 0, lebar, tinggi);
      const daftar = wajahDariHasil(detektor.detectForVideo(c, performance.now()), lebar, tinggi, false);
      if (daftar.length) aktifTerakhir = Date.now();

      // Sedang menampilkan hasil: tunggu wajah pergi (atau waktu habis).
      if (waktuHasil !== null) {
        const lama = Date.now() - waktuHasil;
        if ((daftar.length === 0 && lama >= TAMPIL_MIN) || lama >= TAMPIL_MAKS) siapBerikutnya();
        return;
      }

      const masalah = (() => {
        if (daftar.length === 0) return 'Posisikan wajah di dalam bingkai';
        if (daftar.length > 1) return 'Pastikan hanya satu wajah';
        const w = daftar[0];
        const k = kotakDariMata(w, param);
        const rasio = k.lebarKotak / lebar;
        if (rasio < 0.25) return 'Dekatkan wajah';
        if (rasio > 0.62) return 'Jauhkan sedikit';
        const dx = Math.abs((k.kiri + k.lebarKotak / 2) / lebar - 0.5);
        const dy = Math.abs((k.atas + k.tinggiKotak / 2) / tinggi - PUSAT_Y);
        if (dx > 0.12 || dy > 0.15) return 'Posisikan wajah di tengah bingkai';
        if (Math.abs(sudutMata(w.mata1, w.mata2)) > 15) return 'Tegakkan kepala';
        return null;
      })();

      if (masalah) {
        stabil = 0;
        if (daftar.length === 0) {
          kedip.reset();
          gabung.reset();
        }
        ubah(masalah, daftar.length === 0 ? 'mencari' : 'sesuaikan');
        return;
      }

      const w = daftar[0];
      if (wajibKedip && !kedip.lulus) {
        if (kedip.proses(1 - w.kedip) === 'gagal') kedip.reset();
        if (!kedip.lulus) {
          ubah('Kedipkan mata', 'pas');
          return;
        }
      }
      const mataTerbuka = w.kedip < 0.5;
      if (Math.abs(tolehan(w)) > 0.2 || !mataTerbuka) {
        stabil = 0;
        ubah(mataTerbuka ? 'Lihat lurus ke kamera' : 'Buka mata', 'sesuaikan');
        return;
      }
      ubah('Tahan…', 'pas');
      if (!gabung.sedangMengumpulkan) {
        stabil++;
        // Tanpa kedip, tahan sedikit lebih lama supaya bukan wajah yang lewat.
        if (stabil < (wajibKedip ? 2 : 3)) return;
        stabil = 0;
      }

      const gambar = dariRgba(ctx.getImageData(0, 0, lebar, tinggi).data, lebar, tinggi);
      const kotak = kotakDariMata(w, param);
      const { input } = potongWajah({ gambar, ...kotak, mata1: w.mata1, mata2: w.mata2 });
      const cocok = gabung.tambah(await sidik.sidik(input), sampel);
      if (!cocok) return; // belum yakin: ambil frame berikutnya

      // Cahaya hanya disebut kalau scan gagal; yang dikenali tetap tercatat.
      const cahaya = cocok.status === 'hadir' ? null : masalahCahaya(ukurCahaya(gambar, kotak));
      const rincian = rincianSkor(cocok);
      let h: Hasil;
      if (cocok.status === 'hadir') {
        const id = cocok.peringkat[0].idJamaah;
        const nama = namaTampil(jamaah.get(id));
        const r = await absen(db, sesiAktif, id, { cara: 'wajah', skor: cocok.peringkat[0].skor });
        h =
          r.jenis === 'tercatat'
            ? { jenis: 'hadir', judul: nama, keterangan: `Hadir · ${formatJam(r.absen.jamMasuk)}` }
            : { jenis: 'sudah', judul: nama, keterangan: `Sudah absen tadi jam ${formatJam(r.absen.jamMasuk)}` };
      } else if (cocok.status === 'ragu') {
        h = { jenis: 'ragu', judul: 'Kurang yakin', keterangan: cahaya ? PESAN_CAHAYA[cahaya] : 'Mundur sedikit, lalu coba lagi', rincian };
      } else {
        h = { jenis: 'tidakDikenal', judul: 'Wajah tidak dikenali', keterangan: cahaya ? PESAN_CAHAYA[cahaya] : 'Minta absen manual ke pengurus', rincian };
      }
      const ok = h.jenis === 'hadir' || h.jenis === 'sudah';
      void putarSuara(SUARA[h.jenis]);
      navigator.vibrate?.(ok ? 40 : [60, 60, 60]);
      setHasil(h);
      ubah(ok ? 'Terima kasih' : 'Coba lagi', ok ? 'berhasil' : 'gagal');
      // "Kurang yakin" boleh langsung dicoba lagi oleh orang yang sama.
      waktuHasil = h.jenis === 'ragu' ? Date.now() - (TAMPIL_MAKS - TAMPIL_MIN) : Date.now();
    }

    (async () => {
      try {
        const s = await sesiTerbuka(db);
        if (!s) throw new Error('Tidak ada sesi terbuka. Buka sesi dari beranda.');
        sesiAktif = s;
        setSesi(s);
        try {
          [detektor, sidik] = await Promise.all([muatDetektor(), PembuatSidik.muat()]);
        } catch (e) {
          if (!navigator.onLine) throw new Error('Model wajah belum tersimpan di perangkat ini. Sambungkan internet, lalu tekan Siapkan offline di beranda.');
          throw e;
        }
        ({ sampel, jamaah } = await muatSampelLokal());
        if (sampel.length === 0) throw new Error('Belum ada data wajah. Ambil data dulu dari beranda.');
        if (henti) return;
        await nyalakan();
        setSiap(null);
        frame();
      } catch (e) {
        setSiap(pesanGalat(e));
      }
    })();

    bangunkan.current = async () => {
      if (!tidur) return;
      try {
        await nyalakan();
        tidur = false;
        setIstirahat(false);
      } catch (e) {
        setIstirahat(false);
        setSiap(pesanGalat(e));
      }
    };

    // Sinkron otomatis membawa jamaah / wajah dari perangkat lain: langsung
    // dikenali tanpa keluar dari mode scan.
    let hasilDulu = statusSinkron().hasil;
    const lepasSinkron = pantauStatusSinkron(() => {
      const h = statusSinkron().hasil;
      if (!h || h === hasilDulu) return;
      hasilDulu = h;
      if (!sampel.length || (h.diterima.jamaah ?? 0) + (h.diterima.wajah ?? 0) === 0) return;
      muatSampelLokal().then(
        (baru) => {
          if (!henti) ({ sampel, jamaah } = baru);
        },
        (e) => console.warn('Gagal memuat ulang jamaah', e),
      );
    });

    return () => {
      henti = true;
      lepasSinkron();
      clearTimeout(timer);
      matikan();
    };
  }, []);

  const bangunkan = useRef<() => Promise<void>>(async () => {});
  const pin = useMintaPin();
  const cobaKeluar = async () => {
    tahan.current = true;
    if (await pin.minta('Keluar dari mode scan?', 'Hanya pengurus yang boleh keluar.')) keluar();
    else tahan.current = false;
  };
  const totalJamaah = useLiveQuery(() => db.jamaah.filter((j) => !j.deleted).count(), [], 0);
  const ok = hasil?.jenis === 'hadir' || hasil?.jenis === 'sudah';

  return (
    <main className="fixed inset-0 overflow-hidden bg-black text-white select-none">
      <video ref={video} playsInline muted className="absolute inset-0 h-full w-full -scale-x-100 object-cover" />
      <canvas ref={kanvas} className="hidden" />

      {/* Bingkai oval: lebar 72% layar, tinggi 1,32× lebar, pusat 45% tinggi (sama dengan Android). */}
      <div
        className={`pointer-events-none absolute left-1/2 aspect-[1/1.32] w-[72%] max-w-[26rem] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[50%] border-[5px] transition-all duration-300 ${WARNA[status]} ${status === 'berhasil' ? 'scale-[1.03]' : ''}`}
        style={{ top: `${PUSAT_Y * 100}%`, boxShadow: '0 0 0 100vmax rgba(6,20,15,0.62)' }}
      >
        {(status === 'pas' || status === 'mencari') && !siap && (
          <div className={`animate-pindai absolute inset-x-[8%] h-0.5 rounded-full ${status === 'pas' ? 'bg-sky-300 shadow-[0_0_16px_4px_rgba(125,211,252,0.7)]' : 'bg-white/50 shadow-[0_0_12px_2px_rgba(255,255,255,0.4)]'}`} />
        )}
      </div>

      <header className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 px-4" style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}>
        <div className="kaca flex items-center gap-3 rounded-full py-1.5 pr-4 pl-1.5">
          <span className="grid h-9 min-w-9 place-items-center rounded-full bg-brand-500 px-2 text-sm font-bold tabular-nums">{jumlahHadir}</span>
          <span className="text-sm leading-tight">
            <span className="block font-semibold">Hadir</span>
            <span className="block text-white/60">dari {totalJamaah}</span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <PenandaScan />
          <TombolTahan keluar={cobaKeluar} />
        </div>
      </header>

      <div className="absolute inset-x-0 bottom-0 px-4" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
        {hasil ? (
          <div key={hasil.judul + hasil.keterangan} className={`animate-naik flex items-center gap-4 rounded-3xl p-5 shadow-2xl ${ok ? 'bg-brand-600' : hasil.jenis === 'ragu' ? 'bg-amber-500' : 'bg-red-600'}`}>
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-white/20 text-2xl font-bold">
              {ok ? inisial(hasil.judul) : hasil.jenis === 'ragu' ? '?' : '!'}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-2xl font-bold">{hasil.judul}</span>
              <span className="flex items-center gap-1.5 text-white/90">
                {ok && <CircleCheck size={18} />}
                {hasil.keterangan}
              </span>
              {hasil.rincian && <span className="mt-0.5 block text-sm text-white/80 tabular-nums">{hasil.rincian}</span>}
            </span>
          </div>
        ) : (
          <div className="kaca mx-auto flex w-fit max-w-full items-center gap-2.5 rounded-full px-5 py-3.5">
            {siap ? (siap.endsWith('…') ? <LoaderCircle size={20} className="shrink-0 animate-spin" /> : <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-500" />) : <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${TITIK[status]}`} />}
            <span className="text-lg font-semibold">{siap ?? arahan}</span>
          </div>
        )}
      </div>

      {/* Video tetap terpasang di bawah layar idle supaya kamera bisa dinyalakan lagi. */}
      {istirahat && <LayarIdle jam={jam} hadir={jumlahHadir} total={totalJamaah} bangun={() => bangunkan.current()} />}
      {pin.elemen}
    </main>
  );
}

function LayarIdle({ jam, hadir, total, bangun }: { jam: Date; hadir: number; total: number; bangun: () => void }) {
  return (
    <main
      onClick={bangun}
      className="absolute inset-0 z-10 flex flex-col items-center bg-brand-950 bg-[radial-gradient(ellipse_at_top,rgba(37,143,105,0.35),transparent_60%)] px-6 text-white select-none"
      style={{ paddingTop: 'max(3rem, env(safe-area-inset-top))', paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}
    >
      <p className="text-7xl font-extralight tracking-tight tabular-nums">{formatJam(jam.toISOString())}</p>
      <p className="mt-1 text-lg text-white/70">{formatTanggalPanjang(jam)}</p>
      <span className="mt-4 rounded-full bg-white/10 px-4 py-1.5 text-sm font-medium">
        {hadir} dari {total} hadir
      </span>
      <BarisSinkronGelap />
      <div className="flex w-full max-w-sm flex-1 flex-col items-center justify-center">
        <button className="animate-denyut flex w-full flex-col items-center gap-3 rounded-[2rem] bg-brand-100 px-6 py-10 text-brand-900 shadow-[0_0_60px_rgba(116,198,164,0.35)]">
          <ScanFace size={76} strokeWidth={1.6} />
          <span className="text-2xl font-bold">Klik Untuk Absensi</span>
        </button>
        <p className="mt-5 text-sm text-white/50">Kamera istirahat supaya hemat baterai</p>
      </div>
    </main>
  );
}

/** Keluar harus ditahan 1 detik (supaya dialog PIN tidak terbuka karena tersentuh jamaah). */
function TombolTahan({ keluar }: { keluar: () => void }) {
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [tahan, setTahan] = useState(false);
  const mulai = () => {
    setTahan(true);
    t.current = setTimeout(keluar, 1000);
  };
  const batal = () => {
    setTahan(false);
    clearTimeout(t.current);
  };
  return (
    <button
      onPointerDown={mulai}
      onPointerUp={batal}
      onPointerLeave={batal}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Tahan untuk keluar"
      className="kaca relative flex items-center gap-2 overflow-hidden rounded-full py-2.5 pr-4 pl-3 text-sm font-medium"
    >
      <span className={`absolute inset-y-0 left-0 bg-white/25 ${tahan ? 'w-full transition-[width] duration-1000 ease-linear' : 'w-0'}`} />
      <X size={18} className="relative" />
      <span className="relative">{tahan ? 'Tahan…' : 'Keluar'}</span>
    </button>
  );
}

function pesanGalat(e: unknown): string {
  const nama = e instanceof DOMException ? e.name : '';
  if (nama === 'NotAllowedError') return 'Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, lalu buka lagi.';
  if (nama === 'NotFoundError' || nama === 'OverconstrainedError') return 'Kamera depan tidak ditemukan.';
  if (nama === 'NotReadableError') return 'Kamera sedang dipakai aplikasi lain.';
  return e instanceof Error ? e.message : String(e);
}
