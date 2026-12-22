// Port `DetektorKedip`: mata terbuka → tertutup → terbuka lagi, dalam batas waktu.
// Foto di depan kamera tidak bisa berkedip. Masukan = peluang mata TERBUKA (0–1).
export type TahapKedip = 'tungguTerbuka' | 'tungguTertutup' | 'tungguTerbukaLagi' | 'lulus' | 'gagal';

export class DetektorKedip {
  private tahapNow: TahapKedip = 'tungguTerbuka';
  private mulai: number | null = null;

  constructor(
    private readonly ambangTerbuka = 0.7,
    private readonly ambangTertutup = 0.3,
    private readonly batasMs = 8000,
  ) {}

  get tahap() {
    return this.tahapNow;
  }
  get lulus() {
    return this.tahapNow === 'lulus';
  }

  reset() {
    this.tahapNow = 'tungguTerbuka';
    this.mulai = null;
  }

  proses(terbuka: number, waktu = Date.now()): TahapKedip {
    if (this.tahapNow === 'lulus' || this.tahapNow === 'gagal') return this.tahapNow;
    this.mulai ??= waktu;
    if (waktu - this.mulai > this.batasMs) return (this.tahapNow = 'gagal');
    const buka = terbuka >= this.ambangTerbuka;
    const tutup = terbuka <= this.ambangTertutup;
    if (this.tahapNow === 'tungguTerbuka' && buka) this.tahapNow = 'tungguTertutup';
    else if (this.tahapNow === 'tungguTertutup' && tutup) this.tahapNow = 'tungguTerbukaLagi';
    else if (this.tahapNow === 'tungguTerbukaLagi' && buka) this.tahapNow = 'lulus';
    return this.tahapNow;
  }
}
