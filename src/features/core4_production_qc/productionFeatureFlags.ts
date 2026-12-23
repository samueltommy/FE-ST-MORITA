/**
 * Feature flags untuk Modul Produksi (Core 4).
 * Modul yang disembunyikan tetap dipertahankan kodenya agar sewaktu-waktu
 * dapat diaktifkan kembali cukup dengan mengubah nilai flag menjadi `true`.
 */
export const PRODUCTION_FEATURE_FLAGS = {
  SHOW_PRODUCTION_OUTPUTS: false,
} as const;
