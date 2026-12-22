import { useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useLiveQuery } from 'dexie-react-hooks';
import { supabase } from './lib/supabase';
import { db } from './lib/data/db';
import { jumlahBelumTerkirim } from './lib/data/sesi';
import { aturOnline, pantauStatusSinkron, sedangSinkron, sinkronkan, statusSinkron } from './lib/data/layanan';
import { SinkronOtomatis } from './lib/data/otomatis';
import { infoTersimpan, wajibUpdate } from './lib/versi';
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
 * Sinkron otomatis selama sudah login dan halaman tampil (lihat
 * `SinkronOtomatis`): absen terkirim beberapa detik setelah dicatat, supaya
 * tidak bergantung pada penyimpanan Safari, dan jamaah & wajah dari perangkat
 * lain ditarik berkala.
 */
function useSinkronOtomatis(aktif: boolean) {
  const belum = useLiveQuery(() => jumlahBelumTerkirim(db), [], undefined);
  const otomatis = useMemo(
    () =>
      new SinkronOtomatis({
        jalankan: () => sinkronkan(),
        sedangJalan: sedangSinkron,
        boleh: () => !wajibUpdate(infoTersimpan()),
      }),
    [],
  );

  useEffect(() => {
    const jaringan = () => {
      aturOnline(navigator.onLine);
      otomatis.saatJaringan(navigator.onLine);
    };
    addEventListener('online', jaringan);
    addEventListener('offline', jaringan);
    if (!aktif) {
      aturOnline(navigator.onLine);
      return () => {
        removeEventListener('online', jaringan);
        removeEventListener('offline', jaringan);
      };
    }
    otomatis.mulai();
    const tampil = () => (document.visibilityState === 'visible' ? otomatis.kembali() : otomatis.keLatar());
    // Setiap sinkron, dari tombol juga, menggeser jadwal berikutnya.
    let jalan = statusSinkron().berjalan;
    const lepas = pantauStatusSinkron(() => {
      const s = statusSinkron();
      if (s.berjalan === jalan) return;
      jalan = s.berjalan;
      if (jalan) otomatis.saatMulai();
      else otomatis.saatSelesai(s.galat == null);
    });
    document.addEventListener('visibilitychange', tampil);
    jaringan();
    return () => {
      otomatis.berhenti();
      lepas();
      document.removeEventListener('visibilitychange', tampil);
      removeEventListener('online', jaringan);
      removeEventListener('offline', jaringan);
    };
  }, [aktif, otomatis]);

  useEffect(() => {
    if (aktif && belum !== undefined) otomatis.saatBelum(belum);
  }, [aktif, belum, otomatis]);
}
