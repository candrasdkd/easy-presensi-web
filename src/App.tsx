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

export type Halaman = 'beranda' | 'scan' | 'manual' | 'uji';

export default function App() {
  const [sesi, setSesi] = useState<Session | null>(null);
  const [siap, setSiap] = useState(false);
  const [halaman, setHalaman] = useState<Halaman>('beranda');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSesi(data.session);
      setSiap(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSesi(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useSinkronOtomatis(Boolean(sesi));

  if (!siap) return null;
  if (!sesi) return <Masuk />;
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
