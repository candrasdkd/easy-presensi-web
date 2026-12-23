import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'react-hot-toast';
import './index.css';
import App from './App';
import { db } from './lib/data/db';
import { bukaSuaraSaatDisentuh } from './lib/suara';

// Buat ID perangkat sekali di awal (query pemantau tidak boleh menulis).
void db.idHp();
bukaSuaraSaatDisentuh();
// Catat semua file yang dimuat (dipakai untuk menyimpan model wajah offline).
performance.setResourceTimingBufferSize?.(1000);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Toaster position="top-center" />
  </StrictMode>,
);
