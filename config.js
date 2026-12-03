/**
 * config.js
 * Konfigurasi aktif antarmuka statis.
 *
 * Saat ini belum terhubung ke proyek Supabase publik milik pemilik.
 * - Untuk pengujian lokal otomatis (scripts/local-dev-server.ps1), halaman dapat dibuka
 *   dengan parameter ?mode=local-sim atau ketika berjalan di localhost/127.0.0.1.
 * - Untuk deployment GitHub Pages + Supabase, ubah MODE menjadi "supabase" dan isi
 *   SUPABASE_URL serta SUPABASE_ANON_KEY (kunci publik saja, BUKAN service_role key).
 */
window.APP_CONFIG = {
  KELURAHAN_NAME: "Kelurahan Suka Maju (Simulasi Fiktif)",
  INSTITUTION_CODE: "KSM",
  MODE: "supabase",
  SUPABASE_URL: "https://tapgypxymypnsttyvxpt.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_p6wlidf5D6PkUtqXv5HtrQ_GUctoOzr",
  SUPABASE_CDN_URL: "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm",
  ENABLE_GOOGLE_LOGIN: true,
  REQUIRE_GOOGLE_LOGIN: true
};
