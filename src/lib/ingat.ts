// Nilai terakhir sebuah halaman, supaya saat dibuka lagi langsung terisi dan
// tidak menampilkan "0" atau kosong dulu selagi database dibaca ulang.
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';

const ingatan = new Map<string, unknown>();

/** Saat keluar akun: datanya bisa dihapus atau berganti pemilik. */
export const lupakanSemua = () => ingatan.clear();

/** `useLiveQuery` yang dimulai dari hasil terakhirnya. */
export function useLiveQueryIngat<T>(kunci: string, query: () => Promise<T>, deps: unknown[]): T | undefined {
  const nilai = useLiveQuery(query, deps, ingatan.get(kunci) as T | undefined);
  useEffect(() => {
    ingatan.set(kunci, nilai);
  }, [kunci, nilai]);
  return nilai;
}

/** `useState` yang dimulai dari nilai terakhirnya. */
export function useStateIngat<T>(kunci: string, awal: T) {
  const [nilai, setNilai] = useState<T>(() => (ingatan.has(kunci) ? (ingatan.get(kunci) as T) : awal));
  useEffect(() => {
    ingatan.set(kunci, nilai);
  }, [kunci, nilai]);
  return [nilai, setNilai] as const;
}
