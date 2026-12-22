# mobilefacenet.tflite

- Sumber: https://github.com/MCarlomagno/FaceRecognitionAuth (assets/mobilefacenet.tflite)
- Diunduh: 2026-12-21
- SHA-256: be4bc7cfc53f7bc336d0f28b1ab92535f618c913a422b683210750f6b5354854
- Input: `input` [1, 112, 112, 3] float32, piksel dinormalisasi (v - 127.5) / 128
- Output: `embeddings` [1, 192] float32
- Versi di aplikasi: `FaceEmbedder.versiModel = 'mobilefacenet-v1'`

Semua HP harus memakai file yang sama persis. Kalau file ini diganti,
naikkan `versiModel` dan daftarkan ulang wajah semua jamaah.
