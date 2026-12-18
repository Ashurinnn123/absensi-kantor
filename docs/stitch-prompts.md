# Prompt Google Stitch: Absensi Kantor

Tempel **Gaya global** dulu, lalu prompt tiap layar satu per satu.

## Gaya global

```
Design a mobile-first web app called "Absensi Kantor" for an Indonesian office: employees clock in and out, request leave, and the admin reviews monthly attendance.

Visual direction: quiet, practical, high-contrast, reads clearly in bright daylight on a phone. Warm paper background #F6F5F1, white cards, near-black ink #16202B, one accent color only: deep teal #135E54 for primary actions and the focus ring. Functional status colors: green #1E6B45 (on time / approved), amber #8A5300 (late), dark red #96201F (absent / rejected). System sans-serif font (system-ui, Segoe UI, Roboto). Border radius 10px for cards, 8px for inputs and buttons. No gradients, no glassmorphism, no glow, no illustration, no dark mode toggle. Numbers use tabular-nums.

Layout: single column, max width 560px, centered. Header with app name and a small "Keluar" text button. Tab bar with 4 text tabs: Absen, Riwayat, Izin, Rekap (Rekap only for admin). Generous spacing, 14px between form elements, 16px page padding. All touch targets at least 44px tall. Text contrast meets WCAG AA.

Tone of copy: plain Indonesian, short, no exclamation marks. Dates written as "Sabtu, 5 Desember 2026". Example data comes from real names like Budi Santoso, Siti Rahayu; do not invent statistics, logos, testimonials or avatars.
```

## 1. Layar masuk (PIN)

```
Mobile screen: PIN entry for the office attendance app. White card on the warm paper background. Heading "Masuk", one line of helper text "Masukkan PIN kantor untuk mulai." Label "PIN", a numeric password input with a small "Lihat" toggle button beside it, then a full-width deep teal button "Masuk". Small note at the bottom: "PIN 4 digit dari admin. Lupa PIN? Hubungi HRD." Loading state shows the button disabled. Error state shows a dark red strip at the top of the screen with the message "PIN salah." No logo image, no language switcher, no "forgot password" link, no social login.
```

## 2. Layar Absen (belum pilih nama)

```
Mobile screen: the main clock-in screen of the office attendance app.

Top: label "Nama saya" above a full-width dropdown with a slightly heavier border, placeholder "Pilih nama…". Below it a white card containing: a very large clock reading 09:08 in bold tabular numerals (the single focal point of the screen), the date line "Sabtu, 5 Desember 2026", and one muted hint line "Pilih nama Anda dulu untuk mengaktifkan tombol."

Inside the same card, two equal full-width buttons stacked on mobile: "Absen Masuk" and "Absen Pulang". Both are disabled: flat light grey fill #E4E6E3, grey text, no shadow, cursor not-allowed. Small note under the card: "Jam mengikuti server kantor, bukan jam HP. Kalau jam absen salah, hubungi admin untuk diperbaiki di sheet."
```

## 3. Layar Absen (sudah absen masuk)

```
Mobile screen: the clock-in screen after the employee has checked in.

Dropdown "Nama saya" shows "Budi Santoso · Staf Admin". The card shows the large clock 09:08, the date "Sabtu, 5 Desember 2026", and the shift line "Shift Reguler · 08:00–17:00 · toleransi 10 menit".

Now "Absen Masuk" is disabled grey, and "Absen Pulang" is the active deep teal button. Below the buttons, separated by a thin hairline, a four-column summary row: Masuk 09:08, Pulang -, Status with an amber badge "Telat", Durasi -. Above the card a dark toast strip: "Absen masuk 09:08 WIB. Telat 56 menit."
```

## 4. Layar Riwayat

```
Mobile screen: personal attendance history. Heading "Riwayat saya". A bordered table with columns Tanggal, Masuk, Pulang, Status, Jam kerja; numeric columns right aligned; each row a date like 2026-12-05, times, an amber or green status badge, and duration written as "8j 5m" or "-" when empty.

Show three states in separate frames: a loading line "Memuat riwayat…", an empty state "Belum ada absensi tercatat. Absen masuk dulu di tab Absen." inside a dashed -border box, and an error state in dark red. No charts, no filters, no pagination.
```

## 5. Layar Izin

```
Mobile screen: leave request. Heading "Ajukan izin". White card with: select "Jenis" (Izin, Cuti, Sakit), two date inputs side by side "Mulai" and "Selesai", a textarea "Alasan" with placeholder "Contoh: kontrol dokter gigi", a full-width deep teal button "Kirim pengajuan", and a muted line "Untuk: Budi Santoso".

Below the card, heading "Pengajuan saya" with a list of bordered items: left side "Cuti" and a date range "2026-12-07 s/d 2026-12-08" with reason text, right side a status badge (grey "Menunggu", green "Disetujui", dark red "Ditolak"). Empty state: one dashed box "Belum ada pengajuan."
```

## 6. Layar Rekap (admin)

```
Mobile screen: admin monthly recap. Row with heading "Rekap bulan" on the left and a month picker on the right showing 2026-12.

A bordered table with columns Nama, Hadir, Telat, Izin, Alpha, Jam; numbers right aligned; three rows: Budi Santoso 21 2 1 0 168, Siti Rahayu 22 0 1 0 176, Agus Wijaya 19 3 0 2 152. Below the table a secondary outlined button "Unduh CSV rekap".

Then heading "Pengajuan izin" with a bordered list of requests: name and type, date range and reason, and for pending items two small buttons "Setujui" (teal) and "Tolak" (outline). Decided items show only the status badge and "oleh Admin".

Then heading "Absensi bulan ini" with a table of Tanggal, Nama, Masuk, Pulang, Status and status badges. Loading and error lines in the muted style; empty states in dashed boxes.
```

## Catatan

- Angka di contoh prompt hanyalah placeholder supaya tabel tidak kosong saat render; ganti nanti dengan angka asli.
- Warna dan aturan di atas sama dengan `DESIGN.md` di repo ini.
- Yang sengaja tidak diminta: foto selfie, peta/GPS, grafik, dashboard kartu statistik, landing page marketing.
