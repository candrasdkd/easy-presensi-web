# Easy Presensi Web

Versi web (PWA) dari [Easy Presensi](https://github.com/candrasdkd/easy-presensi-mobile) untuk **iPhone dan perangkat tanpa app Android**: scan wajah absensi pengajian langsung dari Safari/Chrome, tanpa App Store.

Memakai **server Supabase yang sama** dengan app Android. Wajah yang didaftarkan di Android langsung dikenali di web, dan absensi dari web dan Android digabung tanpa duplikat (kunci `(id_jamaah, tanggal)`).

## Fitur

- **Scan wajah otomatis** dengan bingkai oval, arahan posisi, gabungan beberapa frame, opsi wajib kedip (anti foto), nada berbeda untuk berhasil, sudah absen, dan gagal (bisa dimatikan di beranda).
- **Offline dulu**: absensi disimpan di perangkat (IndexedDB) dan **dikirim sendiri** begitu ada internet.
- **Buka/tutup sesi** dengan aturan yang sama dengan Android: satu sesi per tanggal per perangkat; sesi kemarin yang lupa ditutup ditutup otomatis.
- **Absen manual** dengan pencarian nama/kelompok.
- **Layar tetap menyala** selama scan; kamera istirahat setelah 30 detik tanpa wajah ("Klik Untuk Absensi").
- **Uji & kalibrasi**: lihat skor wajah dan kalibrasi potongan wajah per perangkat.
- Bisa dipasang ke layar utama (**Add to Home Screen**) dan berjalan layar penuh.

Pendaftaran wajah, impor jamaah, laporan, dan kirim ke EasySabil tetap lewat app Android.

## Cara kerja wajah

| Tahap | Android | Web |
| --- | --- | --- |
| Deteksi wajah | ML Kit | MediaPipe Face Landmarker |
| Potong & luruskan wajah 112×112 | `image_proses.dart` | `src/lib/wajah/proses.ts`, port **identik bit per bit** (diuji dengan data acuan dari kode Dart asli) |
| Sidik wajah | MobileFaceNet `.tflite` | **File `.tflite` yang sama** lewat LiteRT.js (WASM) |
| Pencocokan | ambang 0,75, selisih 0,10 | sama |
| Saran cahaya | `cahaya.dart` | `cahaya.ts`, angka batasnya sama |

Karena ML Kit tidak ada di web, kotak wajah dibuat dari posisi kedua mata (`skala × jarak mata`, digeser ke arah dagu). Nilainya bisa dikalibrasi di **Uji & kalibrasi** supaya potongan web semirip mungkin dengan Android.

## Menjalankan

```bash
cp .env.example .env.local   # isi URL & publishable key Supabase (sama dengan app Android)
npm install
npm run dev                  # http://localhost:5173
```

Kamera di iPhone butuh HTTPS. Untuk mencoba dari iPhone di Wi-Fi yang sama:

```bash
HTTPS_LAN=1 npm run dev      # buka https://<IP-Mac>:5173 di Safari, terima peringatan sertifikat
```

> Jangan pernah memakai *secret* / *service_role* key Supabase di web. Akses data dijaga RLS: hanya akun yang terdaftar di tabel `admin` yang bisa membaca/menulis.

## Rilis

```bash
npm run build                # hasil di dist/, bisa di-hosting statis (Vercel, Netlify, Firebase Hosting)
```

Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY` di pengaturan environment hosting.

Offline: aplikasi (±0,9 MB) disimpan saat dibuka pertama kali. Runtime & model wajah (±30 MB) disimpan saat pertama dimuat (beranda memuatnya di belakang layar), jadi **buka sekali saat ada internet** sebelum dipakai di lokasi tanpa sinyal.

### Catatan iPhone

- Buka di Safari → Bagikan → **Add to Home Screen**, lalu jalankan dari ikon itu. Data situs yang di-*Add to Home Screen* jauh lebih aman dari pembersihan otomatis Safari.
- Tekan **Kirim sekarang** setelah setiap pengajian (kartu "N data belum dikirim" di beranda). Yang otomatis hanya mengambil data dari server; absen dari perangkat ini tidak terkirim sendiri.

## Test

```bash
npm test
```

- `test/proses.test.ts`: potong wajah web = Android (data acuan `test/fixtures/potong_android.json` dibuat dari `potongWajah` Dart asli).
- `test/data.test.ts`: aturan sesi, absen anti-duplikat, sinkron dengan server tiruan.
- `test/alur.test.ts`: gabung frame & deteksi kedip.

## Struktur

```
src/
├─ App.tsx              # gerbang login, navigasi, sinkron otomatis
├─ halaman/             # Masuk, Beranda, Scan, Manual, UjiScan
└─ lib/
   ├─ data/             # IndexedDB (Dexie), sesi & absen, sinkron Supabase
   └─ wajah/            # detektor MediaPipe, potong wajah, MobileFaceNet, pencocokan, kedip
public/models/          # mobilefacenet.tflite (sama dengan Android, lihat SUMBER.md)
scripts/salin-aset.mjs  # salin WASM LiteRT & MediaPipe ke public/ (otomatis sebelum dev/build)
```
