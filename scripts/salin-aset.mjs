// Menyalin file runtime (WASM) dari node_modules ke public/ supaya disajikan
// dari domain sendiri dan ikut tersimpan untuk offline.
import { cpSync, mkdirSync } from 'node:fs';

const salin = (dari, ke) => {
  mkdirSync(ke, { recursive: true });
  cpSync(dari, ke, { recursive: true });
};
salin('node_modules/@litertjs/core/wasm', 'public/litert');
salin('node_modules/@mediapipe/tasks-vision/wasm', 'public/mediapipe');
console.log('aset runtime disalin');
