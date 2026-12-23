// Nada pendek hasil scan. Nadanya sama dengan Android
// (`scripts/buat_suara.py` di app Android).
import { pengaturan } from './data/layanan';

export type Suara = 'berhasil' | 'sudah' | 'gagal';

/** [Hz, mulai detik, lama detik] */
type Nada = [number, number, number];

const LONCENG = [0, 1, 0.35, 0.12];
const TEBAL = [0, 1, 0.6, 0.45, 0, 0.2]; // nada rendah tetap terdengar di speaker HP

export const NADA: Record<Suara, { harmonik: number[]; nada: Nada[] }> = {
  berhasil: { harmonik: LONCENG, nada: [[880, 0, 0.16], [1318.5, 0.13, 0.42]] },
  sudah: { harmonik: LONCENG, nada: [[880, 0, 0.32]] },
  gagal: { harmonik: TEBAL, nada: [[392, 0, 0.2], [277.2, 0.2, 0.36]] },
};

/** Nada yang tertahan browser lebih lama dari ini tidak diputar lagi. */
const TELAT = 500;

let audio: AudioContext | null = null;

/**
 * Browser baru mengizinkan suara setelah layar disentuh. Dipasang sekali di
 * awal, supaya sentuhan apa pun (misalnya "Mulai scan") sudah membukanya.
 */
export function bukaSuaraSaatDisentuh() {
  document.addEventListener('pointerdown', () => {
    if (!pengaturan.suara()) return;
    try {
      audio ??= new AudioContext();
      if (audio.state !== 'running') audio.resume().catch(() => {});
    } catch {
      /* tidak didukung: tanpa suara */
    }
  });
}

/** Suara hanya pelengkap: kalau gagal, absen tetap jalan. */
export async function putarSuara(suara: Suara) {
  if (!pengaturan.suara()) return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== 'running') {
      const mulai = Date.now();
      await audio.resume();
      if (Date.now() - mulai > TELAT) return;
    }
    mainkan(audio, suara);
  } catch {
    /* tanpa suara */
  }
}

function mainkan(a: AudioContext, suara: Suara) {
  const { harmonik, nada } = NADA[suara];
  const gelombang = a.createPeriodicWave(new Float32Array(harmonik.length), new Float32Array(harmonik));
  for (const [hz, mulai, lama] of nada) {
    const t = a.currentTime + mulai;
    const o = a.createOscillator();
    const g = a.createGain();
    o.setPeriodicWave(gelombang);
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.6, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.02, t + lama - 0.02);
    g.gain.linearRampToValueAtTime(0, t + lama);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + lama);
  }
}
