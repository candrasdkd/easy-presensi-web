// Satu nomor versi untuk app Android & web. Server (tabel versi_aplikasi)
// memberi tahu versi terbaru; setiap perangkat melapor versinya ke tabel
// perangkat supaya kelihatan siapa yang belum update.
import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { db } from './data/db';

export const VERSI: string = typeof __VERSI__ === 'string' ? __VERSI__ : '0.0.0';

export interface InfoVersi {
  terbaru: string;
  minimal: string;
  catatan: string | null;
}

const KUNCI = 'info-versi';
const PERISTIWA = 'info-versi-berubah';

/** Negatif = [a] lebih lama dari [b]. */
export function bandingkanVersi(a: string, b: string): number {
  const p = (v: string) => v.split('+')[0].split('.').map((x) => parseInt(x, 10) || 0);
  const x = p(a);
  const y = p(b);
  for (let i = 0; i < 3; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export const adaBaru = (i: InfoVersi | null, v = VERSI) => !!i && bandingkanVersi(v, i.terbaru) < 0;
export const wajibUpdate = (i: InfoVersi | null, v = VERSI) => !!i && bandingkanVersi(v, i.minimal) < 0;

/** Versi yang modal update-nya sudah ditutup, selama aplikasi terbuka. */
const KUNCI_DIINGATKAN = 'update-diingatkan';

export const versiDiingatkan = () => sessionStorage.getItem(KUNCI_DIINGATKAN);
export const tandaiDiingatkan = (versi: string) => sessionStorage.setItem(KUNCI_DIINGATKAN, versi);

/** Modal update muncul sekali per versi; versi sama = tidak terjadi apa-apa. */
export const perluDiingatkan = (i: InfoVersi | null, diingatkan: string | null, v = VERSI) => adaBaru(i, v) && i?.terbaru !== diingatkan;

export function infoTersimpan(): InfoVersi | null {
  try {
    return JSON.parse(localStorage.getItem(KUNCI) ?? 'null');
  } catch {
    return null;
  }
}

function labelPerangkat(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android (browser)';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  return 'Browser';
}

/** Ambil info versi & laporkan versi perangkat ini. Diam kalau gagal. */
export async function perbaruiVersi(): Promise<void> {
  if (!navigator.onLine) return;
  try {
    const { data } = await supabase.from('versi_aplikasi').select('versi_terbaru, versi_minimal, catatan').eq('id', 1).maybeSingle();
    if (data) {
      const info: InfoVersi = { terbaru: data.versi_terbaru, minimal: data.versi_minimal, catatan: data.catatan };
      localStorage.setItem(KUNCI, JSON.stringify(info));
      dispatchEvent(new Event(PERISTIWA));
    }
    await supabase.from('perangkat').upsert({
      id_hp: await db.idHp(),
      platform: 'web',
      versi: VERSI,
      keterangan: labelPerangkat(),
      terakhir_aktif: new Date().toISOString(),
    });
  } catch {
    /* offline / tabel belum ada */
  }
}

export function useInfoVersi(): InfoVersi | null {
  const [info, setInfo] = useState(infoTersimpan);
  useEffect(() => {
    const ubah = () => setInfo(infoTersimpan());
    addEventListener(PERISTIWA, ubah);
    void perbaruiVersi();
    return () => removeEventListener(PERISTIWA, ubah);
  }, []);
  return info;
}

/** Ambil aplikasi versi terbaru dari server lalu muat ulang. */
export async function muatUlangKeVersiBaru(): Promise<void> {
  try {
    const r = await navigator.serviceWorker?.getRegistration();
    await r?.update();
    const baru = r?.installing ?? r?.waiting;
    if (baru) {
      await new Promise<void>((selesai) => {
        const cek = () => baru.state === 'activated' && selesai();
        baru.addEventListener('statechange', cek);
        setTimeout(selesai, 8000);
      });
    }
  } finally {
    location.reload();
  }
}
