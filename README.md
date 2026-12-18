# Absensi Kantor

Absensi karyawan kantor: check-in/check-out, hitung telat dan durasi kerja, izin/cuti, rekap bulanan untuk admin.
Sheets jadi database, Apps Script jadi API, frontend statis (HTML/CSS/JS) supaya bisa di-host di Vercel atau dibuka langsung dari Drive.

Live: https://ashurinnn123.github.io/absensi-kantor/ (GitHub Pages, branch `main`).

## Struktur

| File | Isi |
|---|---|
| `Code.gs` | API Apps Script: PIN, absen masuk/pulang, izin, rekap |
| `appsscript.json` | Manifest deployment web app |
| `index.html` | Satu halaman, empat tab: Absen, Riwayat, Izin, Rekap |
| `app.js` | Klien: panggil API, render state, export CSV |
| `style.css` | Semua styling |
| `test.js` | Assert logika murni klien + helper waktu server |
| `mock-server.js` | Server lokal: jalankan `Code.gs` asli tanpa Google, untuk uji UI |

## Setup (sekali)

1. Buat Google Sheets baru, buka **Extensions > Apps Script**.
2. Salin isi `Code.gs` dan `appsscript.json` ke project (ganti manifest lewat Project Settings bila perlu).
3. Jalankan fungsi `setupSpreadsheet()` dari editor. Ini membuat sheet `Karyawan`, `Shift`, `Absensi`, `Izin` beserta header dan dua contoh shift.
4. **Project Settings > Script Properties**, tambahkan:
   - `PIN_KARYAWAN` (misal `1234`)
   - `PIN_ADMIN` (misal `9281`)
   Nilai contoh tadi hanya ditulis kalau properti belum ada.
5. Isi sheet `Karyawan`: `ID | Nama | Jabatan | Shift_ID | Aktif` (`Shift_ID` merujuk ke kolom `ID` di sheet `Shift`).
6. **Deploy > New deployment > Web app**, Execute as *Me*, Who has access *Anyone*. Salin URL `/exec`.
7. Set URL itu ke frontend: ganti konstanta `URL_GAS` di `app.js` atau set `window.ABSENSI_URL` sebelum script dimuat.

## Jalankan & uji

```bash
node test.js          # assert logika murni, tanpa jaringan
node mock-server.js   # buka http://localhost:8787/?api=http://localhost:8787
```

`mock-server.js` menjalankan `Code.gs` yang sama di VM dengan stub Spreadsheet/Utilities, jadi alur PIN, absen, izin, dan rekap bisa dicoba di browser sebelum deploy.

## Aturan yang sudah tertanam

- Jam absen dicap di server (`Asia/Jakarta`), bukan jam HP. Klien hanya menyinkronkan tampilan jamnya.
- Telat dihitung dari jam masuk shift + toleransi; status tersimpan `Tepat`/`Telat` + jumlah menit.
- Satu baris per karyawan per tanggal. Absen masuk kedua kali ditolak, bukan menimpa baris.
- Izin/cuti/sakit diajukan karyawan, disetujui admin. Hari izin yang disetujui mengurangi alpha di rekap.
- PIN di Script Properties, bukan di source. Delapan kali salah memicu kunci 5 menit (CacheService).
- Input teks disanitasi: dibatasi panjangnya dan karakter awal `= + - @` dibungkus kutip supaya tidak jadi formula di Sheets.
- Rekap menghitung Senin-Jumat sebagai hari kerja. Sabtu/Minggu tetap bisa absen tapi tidak masuk perhitungan alpha.

## Yang sengaja belum ada

Foto selfie, GPS/radius kantor, pengajuan lembur, dan UI kelola karyawan. Karyawan dan shift diubah langsung di Sheets; UI admin hanya membaca dan menyetujui izin.
