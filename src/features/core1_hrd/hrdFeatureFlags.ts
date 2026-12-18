/**
 * Feature flags untuk mengatur visibilitas sub-modul HRD di UI (Sidebar, Hub HRD, dan Quick Entry).
 *
 * Seluruh halaman, komponen form/tabel, service API, dan route tetap utuh.
 * Untuk mengaktifkan kembali sewaktu-waktu, cukup ubah nilainya menjadi `true`.
 */
export const HRD_FEATURE_FLAGS = {
  /** Halaman Pengajuan Sakit / Izin Lainnya (`sakit_izin`) */
  SHOW_SAKIT_IZIN: false,
  /** Halaman Izin Meninggalkan Tempat Kerja (`exit_permits`) */
  SHOW_EXIT_PERMITS: false,
} as const;
