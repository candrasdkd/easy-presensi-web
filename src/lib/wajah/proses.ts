// Port setia `lib/core/face/image_proses.dart` (app Android) beserta cara
// package `image` 4.13.1 (versi di pubspec.lock app) memotong, memutar, dan mengecilkan gambar.
// Sidik wajah web dan Android hanya bisa dibandingkan kalau potongan wajahnya
// dibuat dengan cara yang sama persis, jadi jangan "dirapikan" ke canvas API.

/** Gambar RGB 8-bit tanpa alpha, urutan baris. */
export interface GambarRgb {
  lebar: number;
  tinggi: number;
  data: Uint8Array;
}

export type Titik = [number, number];

export interface PermintaanPotong {
  gambar: GambarRgb;
  kiri: number;
  atas: number;
  lebarKotak: number;
  tinggiKotak: number;
  mata1?: Titik;
  mata2?: Titik;
  ukuran?: number;
}

export interface HasilPotong {
  /** RGB ternormalisasi ((v - 127.5) / 128), urutan HWC. */
  input: Float32Array;
  /** Wajah 112×112 hasil potong (untuk pratinjau). */
  wajah: GambarRgb;
}

const kosong = (lebar: number, tinggi: number): GambarRgb => ({
  lebar,
  tinggi,
  data: new Uint8Array(lebar * tinggi * 3),
});

/** `num.round()` Dart: setengah dibulatkan menjauhi nol. */
const bulatDart = (n: number) => Math.sign(n) * Math.round(Math.abs(n));
const jepit = (n: number, min: number, maks: number) => Math.min(Math.max(n, min), maks);
/** Kanal Uint8 di package image: clamp(0, 255).toInt() (dipotong, bukan dibulatkan). */
const keUint8 = (v: number) => Math.trunc(jepit(v, 0, 255));

/** ImageData RGBA (canvas) → RGB; [cermin] membalik kiri-kanan. */
export function dariRgba(rgba: Uint8ClampedArray, lebar: number, tinggi: number, cermin = false): GambarRgb {
  const g = kosong(lebar, tinggi);
  let o = 0;
  for (let y = 0; y < tinggi; y++) {
    for (let x = 0; x < lebar; x++) {
      const i = (y * lebar + (cermin ? lebar - 1 - x : x)) * 4;
      g.data[o++] = rgba[i];
      g.data[o++] = rgba[i + 1];
      g.data[o++] = rgba[i + 2];
    }
  }
  return g;
}

/** `copyCrop` (tanpa sudut membulat). */
export function potong(src: GambarRgb, x: number, y: number, lebar: number, tinggi: number): GambarRgb {
  x = jepit(x, 0, src.lebar - 1);
  y = jepit(y, 0, src.tinggi - 1);
  if (x + lebar > src.lebar) lebar = src.lebar - x;
  if (y + tinggi > src.tinggi) tinggi = src.tinggi - y;
  const dst = kosong(lebar, tinggi);
  for (let yy = 0; yy < tinggi; yy++) {
    const a = ((y + yy) * src.lebar + x) * 3;
    dst.data.set(src.data.subarray(a, a + lebar * 3), yy * lebar * 3);
  }
  return dst;
}

/** `getPixelLinear` → 3 kanal, ditulis ke [keluar] pada [o]. */
function pikselLinear(src: GambarRgb, fx: number, fy: number, keluar: Uint8Array, o: number) {
  const x = Math.trunc(fx) - (fx >= 0 ? 0 : 1);
  const nx = x + 1;
  const y = Math.trunc(fy) - (fy >= 0 ? 0 : 1);
  const ny = y + 1;
  const dx = fx - x;
  const dy = fy - y;
  const { lebar: w, tinggi: h, data } = src;
  const aman = (px: number, py: number) => (px >= 0 && py >= 0 && px < w && py < h ? (py * w + px) * 3 : -1);
  const icc = aman(x, y);
  const icn = ny >= h ? icc : aman(x, ny);
  const inc = nx >= w ? icc : aman(nx, y);
  const inn = nx >= w || ny >= h ? icc : aman(nx, ny);
  for (let c = 0; c < 3; c++) {
    const v = (i: number) => (i < 0 ? 0 : data[i + c]);
    const cc = v(icc), nc = v(inc), cn = v(icn), nn = v(inn);
    keluar[o + c] = keUint8(cc + dx * (nc - cc + dy * (cc + nn - cn - nc)) + dy * (cn - cc));
  }
}

/** `copyRotate(angle, interpolation: linear)` untuk sudut bukan kelipatan 90°. */
export function putar(src: GambarRgb, sudut: number): GambarRgb {
  const nSudut = ((sudut % 360) + 360) % 360; // `%` Dart selalu ≥ 0
  if (nSudut % 90 === 0) throw new Error('Sudut kelipatan 90° tidak dipakai di alur ini');
  const rad = (nSudut * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  const ux = Math.abs(src.lebar * ca);
  const uy = Math.abs(src.lebar * sa);
  const vx = Math.abs(src.tinggi * sa);
  const vy = Math.abs(src.tinggi * ca);
  const w2 = 0.5 * src.lebar;
  const h2 = 0.5 * src.tinggi;
  const dw2 = 0.5 * (ux + vx);
  const dh2 = 0.5 * (uy + vy);
  const dst = kosong(Math.trunc(ux + vx), Math.trunc(uy + vy));
  for (let y = 0; y < dst.tinggi; y++) {
    for (let x = 0; x < dst.lebar; x++) {
      const x2 = w2 + (x - dw2) * ca + (y - dh2) * sa;
      const y2 = h2 - (x - dw2) * sa + (y - dh2) * ca;
      if (x2 >= 0 && y2 >= 0 && x2 < src.lebar && y2 < src.tinggi) {
        pikselLinear(src, x2, y2, dst.data, (y * dst.lebar + x) * 3);
      }
    }
  }
  return dst;
}

/**
 * `copyResize(width, height, interpolation: linear)` lewat jalur cepat
 * `_resizeLinear` (gambar uint8): tetangga kanan/bawah dijepit ke tepi.
 */
export function ubahUkuran(src: GambarRgb, lebar: number, tinggi: number): GambarRgb {
  const dst = kosong(lebar, tinggi);
  const dy = src.tinggi / tinggi;
  const dx = src.lebar / lebar;
  const maksX = src.lebar - 1;
  const maksY = src.tinggi - 1;
  const d = src.data;
  let o = 0;
  for (let y = 0; y < tinggi; y++) {
    const fy = y * dy;
    const iy = Math.trunc(fy);
    const ky = fy - iy;
    const ny = jepit(iy + 1, 0, maksY);
    for (let x = 0; x < lebar; x++) {
      const fx = x * dx;
      const ix = Math.trunc(fx);
      const kx = fx - ix;
      const nx = jepit(ix + 1, 0, maksX);
      const i0 = (iy * src.lebar + ix) * 3;
      const n0 = (iy * src.lebar + nx) * 3;
      const i1 = (ny * src.lebar + ix) * 3;
      const n1 = (ny * src.lebar + nx) * 3;
      for (let c = 0; c < 3; c++) {
        const cc = d[i0 + c], nc = d[n0 + c], cn = d[i1 + c], nn = d[n1 + c];
        dst.data[o++] = Math.trunc(cc + kx * (nc - cc + ky * (cc + nn - cn - nc)) + ky * (cn - cc));
      }
    }
  }
  return dst;
}

/** Sudut garis kedua mata dalam derajat (0 = lurus mendatar). */
export function sudutMata(a: Titik, b: Titik): number {
  const [kiri, kanan] = a[0] <= b[0] ? [a, b] : [b, a];
  return (Math.atan2(kanan[1] - kiri[1], kanan[0] - kiri[0]) * 180) / Math.PI;
}

/** Potong persegi di sekitar wajah → luruskan mata → 112×112 (sama dengan Android). */
export function potongWajah(p: PermintaanPotong): HasilPotong {
  const { gambar } = p;
  const ukuran = p.ukuran ?? 112;
  const cx = p.kiri + p.lebarKotak / 2;
  const cy = p.atas + p.tinggiKotak / 2;
  const sisi = Math.max(p.lebarKotak, p.tinggiKotak);

  const sisiLebar = sisi * 1.5;
  const x0 = jepit(bulatDart(cx - sisiLebar / 2), 0, gambar.lebar - 1);
  const y0 = jepit(bulatDart(cy - sisiLebar / 2), 0, gambar.tinggi - 1);
  const x1 = jepit(bulatDart(cx + sisiLebar / 2), x0 + 1, gambar.lebar);
  const y1 = jepit(bulatDart(cy + sisiLebar / 2), y0 + 1, gambar.tinggi);
  let wajah = potong(gambar, x0, y0, x1 - x0, y1 - y0);

  if (p.mata1 && p.mata2) {
    const sudut = sudutMata(p.mata1, p.mata2);
    if (Math.abs(sudut) > 1) wajah = putar(wajah, -sudut);
  }

  const skala = sisi / sisiLebar;
  const s = bulatDart(Math.min(wajah.lebar, wajah.tinggi) * skala);
  wajah = potong(wajah, Math.trunc((wajah.lebar - s) / 2), Math.trunc((wajah.tinggi - s) / 2), s, s);

  const kecil = ubahUkuran(wajah, ukuran, ukuran);
  const input = new Float32Array(kecil.data.length);
  for (let i = 0; i < kecil.data.length; i++) input[i] = (kecil.data[i] - 127.5) / 128;
  return { input, wajah: kecil };
}
