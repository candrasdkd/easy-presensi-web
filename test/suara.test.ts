import { beforeEach, describe, expect, it, vi } from 'vitest';

const nada: { hz: number; mulai: number }[] = [];
let keadaan: AudioContextState;
let bukaSetelah: number;

class AudioPalsu {
  currentTime = 10;
  destination = {};
  get state() {
    return keadaan;
  }
  async resume() {
    vi.advanceTimersByTime(bukaSetelah);
    keadaan = 'running';
  }
  createPeriodicWave() {
    return {};
  }
  createGain() {
    const g = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
    return { gain: g, connect: (x: unknown) => x };
  }
  createOscillator() {
    const o = { frequency: { value: 0 }, setPeriodicWave() {}, connect: (x: unknown) => x, stop() {}, start: (t: number) => nada.push({ hz: o.frequency.value, mulai: t }) };
    return o;
  }
}

beforeEach(() => {
  nada.length = 0;
  keadaan = 'running';
  bukaSetelah = 0;
  vi.resetModules();
  vi.useFakeTimers();
  const isi = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => isi.get(k) ?? null, setItem: (k: string, v: string) => void isi.set(k, v) });
  vi.stubGlobal('AudioContext', AudioPalsu);
  return () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  };
});

const muat = async () => ({ ...(await import('../src/lib/suara')), ...(await import('../src/lib/data/layanan')) });

describe('suara absen', () => {
  it('berhasil naik, gagal turun, sudah absen satu nada', async () => {
    const { putarSuara } = await muat();
    await putarSuara('berhasil');
    expect(nada).toHaveLength(2);
    expect(nada[1].hz).toBeGreaterThan(nada[0].hz);
    expect(nada[1].mulai).toBeGreaterThan(nada[0].mulai);
    nada.length = 0;
    await putarSuara('gagal');
    expect(nada).toHaveLength(2);
    expect(nada[1].hz).toBeLessThan(nada[0].hz);
    nada.length = 0;
    await putarSuara('sudah');
    expect(nada).toHaveLength(1);
  });

  it('bawaan nyala, bisa dimatikan', async () => {
    const { putarSuara, pengaturan } = await muat();
    expect(pengaturan.suara()).toBe(true);
    pengaturan.setSuara(false);
    await putarSuara('berhasil');
    expect(nada).toHaveLength(0);
  });

  it('tertahan browser: diputar kalau segera terbuka, dibuang kalau telat', async () => {
    const { putarSuara } = await muat();
    keadaan = 'suspended';
    await putarSuara('sudah');
    expect(nada).toHaveLength(1);
    keadaan = 'suspended';
    bukaSetelah = 5000;
    await putarSuara('sudah');
    expect(nada).toHaveLength(1);
  });

  it('tanpa dukungan suara tidak menggagalkan absen', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const { putarSuara } = await muat();
    await expect(putarSuara('gagal')).resolves.toBeUndefined();
  });
});
