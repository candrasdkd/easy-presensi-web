// MobileFaceNet (.tflite yang sama persis dengan app Android) lewat LiteRT.js.
import { getGlobalLiteRtPromise, loadAndCompile, loadLiteRt, Tensor, type CompiledModel } from '@litertjs/core';
import { normalisasiL2 } from './cocok';

/** Harus sama dengan `FaceEmbedder.versiModel` di Android. */
export const VERSI_MODEL = 'mobilefacenet-v1';

let muatan: Promise<PembuatSidik> | undefined;

export class PembuatSidik {
  private constructor(
    private readonly model: CompiledModel,
    readonly ukuranInput: number,
    readonly panjang: number,
    private readonly batch: number,
  ) {}

  /** Dimuat sekali per halaman (React StrictMode memanggil efek dua kali). */
  static muat(): Promise<PembuatSidik> {
    return (muatan ??= PembuatSidik.muatBaru().catch((e) => {
      muatan = undefined;
      throw e;
    }));
  }

  private static async muatBaru(): Promise<PembuatSidik> {
    await (getGlobalLiteRtPromise() ?? loadLiteRt(`${import.meta.env.BASE_URL}litert/`));
    const model = await loadAndCompile(`${import.meta.env.BASE_URL}models/mobilefacenet.tflite`, {
      accelerator: 'wasm',
    });
    const masuk = Array.from(model.getInputDetails()[0].shape);
    const keluar = Array.from(model.getOutputDetails()[0].shape);
    if (masuk.length !== 4 || masuk[3] !== 3 || keluar.length !== 2) {
      model.delete();
      throw new Error(`Model tidak dikenali: input ${masuk}, output ${keluar}`);
    }
    return new PembuatSidik(model, masuk[1], keluar[1], masuk[0]);
  }

  /** [input] = hasil `potongWajah` (ukuranInput² × 3). Hasil sudah dinormalisasi L2. */
  async sidik(input: Float32Array): Promise<Float32Array> {
    const per = this.ukuranInput * this.ukuranInput * 3;
    if (input.length !== per) throw new Error(`Input harus ${per} angka, dapat ${input.length}`);
    const batch = new Float32Array(per * this.batch);
    for (let b = 0; b < this.batch; b++) batch.set(input, b * per);
    const t = new Tensor(batch, [this.batch, this.ukuranInput, this.ukuranInput, 3]);
    try {
      const hasil = await this.model.run(t);
      try {
        const keluar = hasil[0].toTypedArray() as Float32Array;
        return normalisasiL2(keluar.subarray(0, this.panjang));
      } finally {
        for (const h of hasil) h.delete();
      }
    } finally {
      t.delete();
    }
  }
}
