import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useLiveQuery } from 'dexie-react-hooks';
import { supabase } from './lib/supabase';
import { db } from './lib/data/db';
import { jumlahBelumTerkirim } from './lib/data/sesi';
import { sinkronkan } from './lib/data/layanan';
import Masuk from './halaman/Masuk';
import Beranda from './halaman/Beranda';
import Scan from './halaman/Scan';
import Manual from './halaman/Manual';
import UjiScan from './halaman/UjiScan';
import { HalamanBuatPin } from './komponen/pin';
import { pinSudahDiatur } from './lib/pin';

export type Halaman = 'beranda' | 'scan' | 'manual' | 'uji';

/**
 * Diingat supaya memuat ulang halaman saat mode scan tetap kembali ke mode
 * scan: keluar dari mode scan hanya lewat PIN admin.
 */
const KUNCI_MODE_SCAN = 'mode-scan';

export default function App() {
  const [sesi, setSesi] = useState<Session | null>(null);
  const [siap, setSiap] = useState(false);
  const [halaman, setHalamanAsli] = useState<Halaman>(() => (localStorage.getItem(KUNCI_MODE_SCAN) ? 'scan' : 'beranda'));
  const adaPin = useLiveQuery(() => pinSudahDiatur(db), [], null);
  const setHalaman = (h: Halaman) => {
    if (h === 'scan') localStorage.setItem(KUNCI_MODE_SCAN, '1');
    else localStorage.removeItem(KUNCI_MODE_SCAN);
    setHalamanAsli(h);
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSesi(data.session);
      setSiap(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSesi(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useSinkronOtomatis(Boolean(sesi));

  if (!siap || adaPin === null) return null;
  if (!sesi) return <Masuk />;
  if (!adaPin) return <HalamanBuatPin />;
  const kembali = () => setHalaman('beranda');
  switch (halaman) {
    case 'scan':
      return <Scan keluar={kembali} />;
    case 'manual':
      return <Manual kembali={kembali} />;
    case 'uji':
      return <UjiScan kembali={kembali} />;
    default:
      return <Beranda email={sesi.user.email ?? ''} buka={setHalaman} />;
  }
}

/**
 * Data absen yang belum terkirim dikirim sendiri saat ada internet (beberapa
 * detik setelah berubah), supaya tidak bergantung pada penyimpanan Safari.
 */
function useSinkronOtomatis(aktif: boolean) {
  const belum = useLiveQuery(() => jumlahBelumTerkirim(db), [], 0);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const ubah = () => setOnline(navigator.onLine);
    addEventListener('online', ubah);
    addEventListener('offline', ubah);
    return () => {
      removeEventListener('online', ubah);
      removeEventListener('offline', ubah);
    };
  }, []);
  useEffect(() => {
    if (!aktif || !online) return;
    const t = setTimeout(() => sinkronkan().catch(() => {}), belum ? 5000 : 0);
    return () => clearTimeout(t);
  }, [aktif, online, belum]);
}
