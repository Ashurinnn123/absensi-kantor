# Design: Absensi Kantor

Dipakai sebagai arah visual. Aturan anti-slop diterapkan selama pengerjaan.

## Konteks
Alat internal kantor. Dipakai karyawan dari HP di pagi hari (buru-buru, di lift, di parkiran) dan admin dari laptop untuk rekap. Bukan landing page: tidak ada hero, tidak ada testimoni, tidak ada dekorasi.

## Dials
ENERGY 1 / RHYTHM 2 / MOTION 1
- Santai sampai seimbang: tidak ada animasi dekoratif, hanya transisi state.

## Warna
| Token | Nilai | Alasan |
|---|---|---|
| `--ink` | #16202B | Teks utama, hampir hitam, terbaca di bawah sinar matahari |
| `--paper` | #F6F5F1 | Latar hangat, bukan putih steril yang menyilaukan |
| `--accent` | #135E54 | Hijau tua: satu aksen saja, dipakai di tombol aksi utama dan focus ring |
| `--ok` | #1E6B45 | Status hadir tepat waktu |
| `--warn` | #8A5300 | Status telat |
| `--danger` | #96201F | Status alpha / tolak |
| `--line` | #D6D3CB | Garis pemisah, hairline |

Status pakai warna fungsional (bukan dekorasi), itulah satu-satunya tempat warna keluar dari aksen.

## Tipografi
System stack (`-apple-system, Segoe UI, Roboto`) karena target HP Android/iPhone dan loading nol.
Angka waktu pakai `font-variant-numeric: tabular-nums` supaya kolom jam tidak bergoyang saat berdetak.

## Motif identitas
Kartu "hari ini" dengan dua tombol besar (masuk / pulang) sebagai satu-satunya focal point per layar. Semua elemen lain kecil dan turun prioritas.

## Batasan yang disengaja
- Tanpa foto selfie, tanpa GPS (versi 1). Ditambah kalau ada keluhan titip absen.
- Kelola karyawan langsung di Google Sheets, bukan UI admin.
