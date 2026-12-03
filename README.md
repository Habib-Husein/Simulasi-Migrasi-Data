# Simulasi Migrasi Data Pengajuan Surat Antarvendor di Kelurahan

**Kelompok 4 — Pengantar Ilmu Komputer**  
**Studi Kasus Fiktif:** Kelurahan Suka Maju (`KSM`)  
**Rujukan Materi:** Modul 13 *Dampak Sosial & Ketahanan Informasi*, Subbab 4 (*Keberlanjutan Ekologis dan Kedaulatan Digital*), hlm. 9–10.

---

## Tautan Aplikasi

- **Website Simulasi:** https://habib-husein.github.io/Simulasi-Migrasi-Data/
- **Cadangan Simulasi Offline (1 Perangkat):** [offline.html](./offline.html)

---

## Ringkasan Fitur

1. **Loket Warga (Login Google):** Masyarakat masuk dengan akun Google masing-masing untuk mengajukan surat simulasi dan melacak status surat miliknya sendiri secara terisolasi.
2. **Asisten Layanan & Studi Kasus (*Green Computing*):** Membandingkan langsung **Asisten Berbasis Aturan (*Rule-Based* 0 MB, <10 ms, tanpa GPU)** melawan **Simulasi AI Besar (~210 MB)** untuk pertanyaan rutin kelurahan, lengkap dengan Matriks 4 Aspek Dampak Modul 13.
3. **Panel Pengelola Vendor (Admin):** Mengelola seluruh pengajuan surat, membuka/menjeda loket, mengelola cadangan (*backup* JSON + checksum SHA-256), serta menjalankan migrasi data dari **Sistem Vendor A** ke **Sistem Vendor B** melalui format terbuka **CSV maupun JSON**.
4. **Verifikasi & Keamanan Peralihan (*Cutover Guard*):** Memastikan kecocokan data 100% sebelum peralihan sumber layanan ke Sistem B, serta menyediakan pembersihan data Vendor A pasca-cutover.
