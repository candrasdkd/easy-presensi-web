import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { akunTersimpan } from './lib/akun';
import { lupakanSemua } from './lib/ingat';
import { useHalaman } from './lib/navigasi';
import { supabase } from './lib/supabase';
import { db } from './lib/data/db';
import { aturOnline, pantauStatusSinkron, sedangSinkron, statusSinkron, unduhDataServer } from './lib/data/layanan';
import { SinkronOtomatis } from './lib/data/otomatis';
import { infoTersimpan, wajibUpdate } from './lib/versi';
import Masuk from './halaman/Masuk';
import Beranda from './halaman/Beranda';
import Scan from './halaman/Scan';
import Manual from './halaman/Manual';
import UjiScan from './halaman/UjiScan';
import { HalamanBuatPin } from './komponen/pin';
import { pinSudahDiatur } from './lib/pin';

export default function App() {
  const [akun, setAkun] = useState(() => akunTersimpan());
  const { halaman, buka, kembali } = useHalaman();
  const adaPin = useLiveQuery(() => pinSudahDiatur(db), [], null);

  useEffect(() => {
    // Sesi yang dibawa event tidak dipakai: isinya null juga saat token
    // kedaluwarsa dan sedang offline (lihat `akunTersimpan`).
    const { data } = supabase.auth.onAuthStateChange(() => setAkun(akunTersimpan()));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!akun) lupakanSemua();
  }, [akun]);

  useSinkronOtomatis(akun !== null);

  if (adaPin === null) return null;
  if (!akun) return <Masuk />;
  if (!adaPin) return <HalamanBuatPin />;
  switch (halaman) {
    case 'scan':
      return <Scan keluar={kembali} />;
    case 'manual':
      return <Manual kembali={kembali} />;
    case 'uji':
      return <UjiScan kembali={kembali} />;
    default:
      return <Beranda akun={akun} buka={buka} />;
  }
}

/**
 * Unduh data server otomatis selama sudah login dan halaman tampil (lihat
 * `SinkronOtomatis`): jamaah & wajah dari perangkat lain ditarik berkala.
 * Absen dari perangkat ini hanya terkirim lewat tombol Sinkron.
 */
function useSinkronOtomatis(aktif: boolean) {
  const otomatis = useMemo(
    () =>
      new SinkronOtomatis({
        jalankan: () => unduhDataServer(),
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
}
