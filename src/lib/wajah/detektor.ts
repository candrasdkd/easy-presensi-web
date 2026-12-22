// Deteksi wajah di browser memakai MediaPipe Face Landmarker (offline setelah dimuat).
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { Titik } from './proses';

const MODEL_LANDMARKER =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

/** Titik tengah iris (468 = kiri gambar subjek, 473 = kanan). */
const IRIS_A = 468;
const IRIS_B = 473;
const UJUNG_HIDUNG = 1;

let muatan: Promise<FaceLandmarker> | undefined;

/** Dimuat sekali per halaman. */
export function muatDetektor(): Promise<FaceLandmarker> {
  return (muatan ??= muatBaru().catch((e) => {
    muatan = undefined;
    throw e;
  }));
}

async function muatBaru(): Promise<FaceLandmarker> {
  const berkas = await FilesetResolver.forVisionTasks(`${import.meta.env.BASE_URL}mediapipe`);
  const opsi = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: MODEL_LANDMARKER, delegate },
    runningMode: 'VIDEO' as const,
    numFaces: 2,
    outputFaceBlendshapes: true,
  });
  try {
    return await FaceLandmarker.createFromOptions(berkas, opsi('GPU'));
  } catch {
    return FaceLandmarker.createFromOptions(berkas, opsi('CPU'));
  }
}

/**
 * Pengganti kotak wajah ML Kit. Kotak dibuat dari posisi kedua mata:
 * sisi = [skala] × jarak mata, pusat digeser [geserBawah] × jarak mata ke arah
 * dagu. Nilai keduanya dikalibrasi supaya potongan wajah web semirip mungkin
 * dengan potongan ML Kit di Android.
 */
export interface ParamKotak {
  skala: number;
  geserBawah: number;
}

export const PARAM_BAWAAN: ParamKotak = { skala: 2.4, geserBawah: 0.25 };

const KUNCI_PARAM = 'param-kotak';

/** Parameter kotak hasil kalibrasi di perangkat ini (atau bawaan). */
export function paramTersimpan(): ParamKotak {
  try {
    return { ...PARAM_BAWAAN, ...JSON.parse(localStorage.getItem(KUNCI_PARAM) ?? '{}') };
  } catch {
    return PARAM_BAWAAN;
  }
}

export function simpanParam(p: ParamKotak) {
  localStorage.setItem(KUNCI_PARAM, JSON.stringify(p));
}

/**
 * Seberapa menoleh: posisi hidung terhadap titik tengah mata, sepanjang garis
 * mata, dibagi jarak mata. 0 = lurus; kira-kira ±0,25 saat menoleh ±15°.
 */
export function tolehan(w: WajahTerdeteksi): number {
  const [ax, ay] = w.mata1;
  const [bx, by] = w.mata2;
  const jarak = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / jarak;
  const uy = (by - ay) / jarak;
  return ((w.hidung[0] - (ax + bx) / 2) * ux + (w.hidung[1] - (ay + by) / 2) * uy) / jarak;
}

export interface WajahTerdeteksi {
  mata1: Titik;
  mata2: Titik;
  /** Ujung hidung, untuk memperkirakan wajah menoleh. */
  hidung: Titik;
  /** Peluang mata tertutup terbesar dari kedua mata (0–1). */
  kedip: number;
}

export interface Kotak {
  kiri: number;
  atas: number;
  lebarKotak: number;
  tinggiKotak: number;
}

/** Ambil mata dari hasil landmarker (koordinat piksel gambar, sudah dicermin bila perlu). */
export function wajahDariHasil(
  hasil: ReturnType<FaceLandmarker['detectForVideo']>,
  lebar: number,
  tinggi: number,
  cermin: boolean,
): WajahTerdeteksi[] {
  return hasil.faceLandmarks.map((lm, i) => {
    const px = (j: number): Titik => [(cermin ? 1 - lm[j].x : lm[j].x) * lebar, lm[j].y * tinggi];
    const bentuk = hasil.faceBlendshapes?.[i]?.categories ?? [];
    const nilai = (n: string) => bentuk.find((c) => c.categoryName === n)?.score ?? 0;
    return {
      mata1: px(IRIS_A),
      mata2: px(IRIS_B),
      hidung: px(UJUNG_HIDUNG),
      kedip: Math.max(nilai('eyeBlinkLeft'), nilai('eyeBlinkRight')),
    };
  });
}

export function kotakDariMata(w: WajahTerdeteksi, p: ParamKotak): Kotak {
  const [ax, ay] = w.mata1;
  const [bx, by] = w.mata2;
  const jarak = Math.hypot(bx - ax, by - ay);
  // Arah "ke bawah wajah" = tegak lurus garis mata, menuju dagu.
  let ux = -(by - ay) / jarak;
  let uy = (bx - ax) / jarak;
  if (uy < 0) {
    ux = -ux;
    uy = -uy;
  }
  const cx = (ax + bx) / 2 + ux * p.geserBawah * jarak;
  const cy = (ay + by) / 2 + uy * p.geserBawah * jarak;
  const sisi = p.skala * jarak;
  return { kiri: cx - sisi / 2, atas: cy - sisi / 2, lebarKotak: sisi, tinggiKotak: sisi };
}
