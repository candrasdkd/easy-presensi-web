// Halaman uji: kamera → wajah → sidik → skor terhadap sidik yang didaftarkan di
// app Android. Dipakai untuk membuktikan & mengkalibrasi kecocokan web vs Android.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Judul } from '../komponen/ui';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { namaTampil, type JamaahRow } from '../lib/data/db';
import { muatSampelLokal } from '../lib/data/layanan';
import type { SampelWajah } from '../lib/wajah/cocok';
import { masalahCahaya, PESAN_CAHAYA, ukurCahaya, type NilaiCahaya } from '../lib/wajah/cahaya';
import { cocokkan, kemiripan, type HasilCocok } from '../lib/wajah/cocok';
import { PembuatSidik } from '../lib/wajah/embedder';
import {
  PARAM_BAWAAN,
  kotakDariMata,
  muatDetektor,
  paramTersimpan,
  simpanParam,
  wajahDariHasil,
  type ParamKotak,
  type WajahTerdeteksi,
} from '../lib/wajah/detektor';
import { dariRgba, potongWajah, type GambarRgb } from '../lib/wajah/proses';

const KUNCI_CERMIN = 'uji-scan-cermin';

interface Master {
  jamaah: Map<string, JamaahRow>;
  sampel: SampelWajah[];
}

export default function UjiScan({ kembali }: { kembali: () => void }) {
  return <Pengujian kembali={kembali} />;
}

interface Keadaan {
  hasil: HasilCocok | null;
  pesan: string;
  ms: number;
  kedip: number;
  cahaya?: NilaiCahaya | null;
}

function Pengujian({ kembali }: { kembali: () => void }) {
  const [master, setMaster] = useState<Master | null>(null);
  const [mesin, setMesin] = useState<{ detektor: FaceLandmarker; sidik: PembuatSidik } | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [kamera, setKamera] = useState(false);
  const [param, setParam] = useState<ParamKotak>(paramTersimpan);
  const [cermin, setCermin] = useState(() => localStorage.getItem(KUNCI_CERMIN) === '1');
  const [saya, setSaya] = useState('');
  const [keadaan, setKeadaan] = useState<Keadaan>({ hasil: null, pesan: 'Kamera belum menyala', ms: 0, kedip: 0 });
  const [kalibrasi, setKalibrasi] = useState<string | null>(null);

  const video = useRef<HTMLVideoElement>(null);
  const kanvas = useRef<HTMLCanvasElement>(null);
  const pratinjau = useRef<HTMLCanvasElement>(null);
  const terakhir = useRef<{ gambar: GambarRgb; wajah: WajahTerdeteksi } | null>(null);
  const paramRef = useRef(param);
  const cerminRef = useRef(cermin);
  const sibuk = useRef(false);
  const jeda = useRef(false);

  useEffect(() => {
    paramRef.current = param;
    simpanParam(param);
  }, [param]);
  useEffect(() => {
    cerminRef.current = cermin;
    localStorage.setItem(KUNCI_CERMIN, cermin ? '1' : '0');
  }, [cermin]);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const [m, detektor, sidik] = await Promise.all([muatSampelLokal(), muatDetektor(), PembuatSidik.muat()]);
        if (m.sampel.length === 0) throw new Error('Belum ada data wajah di perangkat ini. Ambil data dulu dari beranda.');
        if (batal) return;
        setMaster(m);
        setMesin({ detektor, sidik });
      } catch (e) {
        setGalat(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      batal = true;
    };
  }, []);

  const daftarJamaah = useMemo(() => {
    if (!master) return [];
    const punyaWajah = new Set(master.sampel.map((s) => s.idJamaah));
    return [...master.jamaah.values()]
      .filter((j) => punyaWajah.has(j.id))
      .sort((a, b) => namaTampil(a).localeCompare(namaTampil(b)));
  }, [master]);

  async function nyalakanKamera() {
    try {
      const aliran = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      const v = video.current!;
      v.srcObject = aliran;
      await v.play();
      setKamera(true);
    } catch (e) {
      setGalat(`Kamera tidak bisa dibuka: ${e instanceof Error ? e.message : e}`);
    }
  }

  // Putaran proses frame.
  useEffect(() => {
    if (!kamera || !mesin || !master) return;
    let henti = false;
    const ctx = kanvas.current!.getContext('2d', { willReadFrequently: true })!;

    async function langkah() {
      if (henti) return;
      const v = video.current!;
      if (!sibuk.current && !jeda.current && v.videoWidth > 0) {
        sibuk.current = true;
        try {
          await prosesFrame(v, ctx);
        } catch (e) {
          setKeadaan((k) => ({ ...k, pesan: `Galat: ${e instanceof Error ? e.message : e}` }));
        } finally {
          sibuk.current = false;
        }
      }
      setTimeout(langkah, 120);
    }

    async function prosesFrame(v: HTMLVideoElement, c: CanvasRenderingContext2D) {
      const mulai = performance.now();
      const lebar = v.videoWidth;
      const tinggi = v.videoHeight;
      if (c.canvas.width !== lebar) c.canvas.width = lebar;
      if (c.canvas.height !== tinggi) c.canvas.height = tinggi;
      c.drawImage(v, 0, 0, lebar, tinggi);
      const r = mesin!.detektor.detectForVideo(c.canvas, mulai);
      const daftar = wajahDariHasil(r, lebar, tinggi, cerminRef.current);
      if (daftar.length !== 1) {
        terakhir.current = null;
        setKeadaan({ hasil: null, pesan: daftar.length ? 'Pastikan hanya satu wajah' : 'Wajah tidak terlihat', ms: 0, kedip: 0 });
        return;
      }
      const gambar = dariRgba(c.getImageData(0, 0, lebar, tinggi).data, lebar, tinggi, cerminRef.current);
      const wajah = daftar[0];
      terakhir.current = { gambar, wajah };
      const kotak = kotakDariMata(wajah, paramRef.current);
      const rasio = kotak.lebarKotak / lebar;
      const potongan = potongWajah({ gambar, ...kotak, mata1: wajah.mata1, mata2: wajah.mata2 });
      tampilkan(potongan.wajah);
      const sidik = await mesin!.sidik.sidik(potongan.input);
      const hasil = cocokkan(sidik, master!.sampel);
      setKeadaan({
        hasil,
        pesan: rasio < 0.25 ? 'Dekatkan wajah' : rasio > 0.62 ? 'Jauhkan sedikit' : '',
        ms: Math.round(performance.now() - mulai),
        kedip: wajah.kedip,
        cahaya: ukurCahaya(gambar, kotak),
      });
    }

    langkah();
    return () => {
      henti = true;
    };
  }, [kamera, mesin, master]);

  function tampilkan(g: GambarRgb) {
    const c = pratinjau.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const data = ctx.createImageData(g.lebar, g.tinggi);
    for (let i = 0, j = 0; i < g.data.length; i += 3, j += 4) {
      data.data[j] = g.data[i];
      data.data[j + 1] = g.data[i + 1];
      data.data[j + 2] = g.data[i + 2];
      data.data[j + 3] = 255;
    }
    ctx.putImageData(data, 0, 0);
  }

  /** Cari skala & geser kotak yang membuat wajah ini paling mirip dengan sampel Android-nya. */
  async function kalibrasiOtomatis() {
    const f = terakhir.current;
    if (!f || !mesin || !master || !saya) return;
    const sampel = master.sampel.filter((s) => s.idJamaah === saya);
    jeda.current = true;
    setKalibrasi('Mencari…');
    try {
      const skor = async (p: ParamKotak) => {
        const k = kotakDariMata(f.wajah, p);
        const { input } = potongWajah({ gambar: f.gambar, ...k, mata1: f.wajah.mata1, mata2: f.wajah.mata2 });
        const s = await mesin.sidik.sidik(input);
        return Math.max(...sampel.map((x) => kemiripan(s, x.embedding)));
      };
      const awal = await skor(paramRef.current);
      let terbaik = { p: paramRef.current, s: awal };
      const cari = async (skala: number[], geser: number[]) => {
        for (const a of skala)
          for (const b of geser) {
            const p = { skala: +a.toFixed(3), geserBawah: +b.toFixed(3) };
            const s = await skor(p);
            if (s > terbaik.s) terbaik = { p, s };
          }
      };
      const rentang = (dari: number, sampai: number, langkah: number) =>
        Array.from({ length: Math.round((sampai - dari) / langkah) + 1 }, (_, i) => dari + i * langkah);
      await cari(rentang(1.6, 3.4, 0.2), rentang(-0.3, 0.9, 0.15));
      const { skala, geserBawah } = terbaik.p;
      await cari(rentang(skala - 0.15, skala + 0.15, 0.05), rentang(geserBawah - 0.1, geserBawah + 0.1, 0.05));
      setParam(terbaik.p);
      setKalibrasi(
        `Skor ${awal.toFixed(3)} → ${terbaik.s.toFixed(3)} (skala ${terbaik.p.skala}, geser ${terbaik.p.geserBawah})`,
      );
    } finally {
      jeda.current = false;
    }
  }

  const { hasil } = keadaan;
  const warna =
    hasil?.status === 'hadir' ? 'bg-brand-600' : hasil?.status === 'ragu' ? 'bg-amber-500' : 'bg-stone-600';
  const label =
    hasil?.status === 'hadir'
      ? `Hadir: ${namaTampil(master?.jamaah.get(hasil.peringkat[0].idJamaah))}`
      : hasil?.status === 'ragu'
        ? 'Kurang yakin'
        : hasil
          ? 'Tidak dikenali'
          : keadaan.pesan;

  return (
    <main className="mx-auto flex max-w-lg flex-col gap-4 px-4 pb-10" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
      <header>
        <Judul kembali={kembali} judul="Uji & kalibrasi" />
        <p className="text-sm text-stone-500">
          {master ? `${master.jamaah.size} jamaah · ${master.sampel.length} sampel wajah` : galat ? 'Gagal memuat' : 'Memuat data & model…'}
        </p>
      </header>

      {galat && <p className="rounded-2xl bg-red-50 p-4 text-sm text-red-800">{galat}</p>}

      <div className="relative overflow-hidden rounded-3xl bg-black shadow-sm">
        <video ref={video} playsInline muted className="aspect-[4/3] w-full -scale-x-100 object-cover" />
        {!kamera && (
          <button
            disabled={!mesin}
            onClick={nyalakanKamera}
            className="absolute inset-0 m-auto h-14 w-56 rounded-full bg-white font-semibold text-brand-800 disabled:opacity-50"
          >
            {mesin ? 'Nyalakan kamera' : 'Memuat model…'}
          </button>
        )}
        {kamera && <div className={`absolute inset-x-0 bottom-0 p-3 text-center text-lg font-medium text-white ${warna}`}>{label}</div>}
      </div>
      <canvas ref={kanvas} className="hidden" />

      <section className="kartu grid grid-cols-[auto_1fr] gap-4 p-4">
        <div className="flex flex-col items-center gap-1">
          <canvas ref={pratinjau} width={112} height={112} className="h-28 w-28 rounded-2xl bg-stone-100" />
          <span className="text-xs text-stone-500">Potongan ke model</span>
        </div>
        <div className="text-sm">
          <p className="text-stone-500">
            {keadaan.ms ? `${keadaan.ms} ms/frame · kedip ${keadaan.kedip.toFixed(2)}` : ' '}
            {keadaan.pesan && hasil ? ` · ${keadaan.pesan}` : ''}
          </p>
          {keadaan.cahaya && <p className="text-stone-500">{teksCahaya(keadaan.cahaya)}</p>}
          <ol className="mt-1 flex flex-col gap-1">
            {hasil?.peringkat.slice(0, 3).map((s, i) => (
              <li key={s.idJamaah} className="flex justify-between rounded-xl bg-stone-50 px-3 py-2">
                <span>
                  {i + 1}. {namaTampil(master?.jamaah.get(s.idJamaah))}
                </span>
                <span className="font-mono">{s.skor.toFixed(3)}</span>
              </li>
            ))}
          </ol>
          <p className="mt-1 text-xs text-stone-500">Hadir kalau skor ≥ 0,75 dan unggul ≥ 0,10 dari urutan kedua.</p>
        </div>
      </section>

      <section className="kartu flex flex-col gap-4">
        <h2 className="font-semibold">Kalibrasi potongan wajah</h2>
        <label className="flex flex-col gap-1 text-sm">
          Wajah ini milik
          <select className="kolom" value={saya} onChange={(e) => setSaya(e.target.value)}>
            <option value="">Pilih jamaah yang sudah daftar wajah di Android</option>
            {daftarJamaah.map((j) => (
              <option key={j.id} value={j.id}>
                {namaTampil(j)}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={!saya || !kamera}
          onClick={kalibrasiOtomatis}
          className="tombol-utama"
        >
          Kalibrasi otomatis dari frame sekarang
        </button>
        {kalibrasi && <p className="text-sm text-stone-700">{kalibrasi}</p>}
        <Penggeser label="Skala kotak (× jarak mata)" min={1.4} max={3.6} langkah={0.05} nilai={param.skala} ubah={(skala) => setParam((p) => ({ ...p, skala }))} />
        <Penggeser label="Geser ke dagu (× jarak mata)" min={-0.5} max={1} langkah={0.025} nilai={param.geserBawah} ubah={(geserBawah) => setParam((p) => ({ ...p, geserBawah }))} />
        <label className="flex items-center gap-2 text-sm">
          <input className="h-4 w-4 accent-brand-600" type="checkbox" checked={cermin} onChange={(e) => setCermin(e.target.checked)} />
          Cerminkan gambar sebelum diproses
        </label>
        <button className="self-start text-sm text-stone-600 underline" onClick={() => setParam(PARAM_BAWAAN)}>
          Kembalikan ke bawaan
        </button>
      </section>
    </main>
  );
}

function teksCahaya(n: NilaiCahaya) {
  const m = masalahCahaya(n);
  const bulat = (x: number | null) => (x === null ? '-' : Math.round(x));
  return `Cahaya: wajah ${bulat(n.wajah)} · latar ${bulat(n.latar)} · kiri ${bulat(n.kiri)} / kanan ${bulat(n.kanan)}${m ? ` · ${PESAN_CAHAYA[m]}` : ''}`;
}

function Penggeser(p: { label: string; min: number; max: number; langkah: number; nilai: number; ubah: (n: number) => void }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="flex justify-between">
        {p.label}
        <span className="font-mono">{p.nilai.toFixed(3)}</span>
      </span>
      <input className="accent-brand-600" type="range" min={p.min} max={p.max} step={p.langkah} value={p.nilai} onChange={(e) => p.ubah(Number(e.target.value))} />
    </label>
  );
}
