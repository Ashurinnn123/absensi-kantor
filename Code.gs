/**
 * Absensi Kantor: Google Apps Script backend.
 * Data di Google Sheets. Jam dicap di server (WIB), bukan dari jam HP.
 * Setup: jalankan setupSpreadsheet() sekali, lalu deploy sebagai web app.
 */

const CONFIG = {
  SHEET_KARYAWAN: "Karyawan",
  SHEET_SHIFT: "Shift",
  SHEET_ABSEN: "Absensi",
  SHEET_IZIN: "Izin",
  TZ: "Asia/Jakarta",
  get PIN_ADMIN() {
    return PropertiesService.getScriptProperties().getProperty("PIN_ADMIN") || "";
  },
};

const HEADER = {
  Karyawan: ["ID", "Nama", "Jabatan", "Shift_ID", "Aktif", "PIN"],
  Shift: ["ID", "Nama", "Jam_Masuk", "Jam_Pulang", "Toleransi_Menit"],
  Absensi: [
    "Tanggal", "ID_Karyawan", "Nama", "Shift", "Jam_Masuk", "Jam_Keluar",
    "Status", "Menit_Telat", "Menit_Kerja", "Catatan",
  ],
  Izin: [
    "ID", "ID_Karyawan", "Nama", "Jenis", "Tanggal_Mulai", "Tanggal_Selesai",
    "Alasan", "Status", "Diproses_Oleh", "Dibuat",
  ],
};

// ---------- Setup ----------

function setupSpreadsheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  Object.keys(HEADER).forEach((name) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HEADER[name].length).setValues([HEADER[name]])
        .setFontWeight("bold");
      sh.setFrozenRows(1);
      sh.autoResizeColumns(1, HEADER[name].length);
    }
  });

  // Isi contoh shift kalau masih kosong, biar tidak bingung saat pertama buka
  const sh = ss.getSheetByName(CONFIG.SHEET_SHIFT);
  if (sh.getLastRow() === 1) {
    sh.getRange(2, 1, 2, 5).setValues([
      ["S1", "Reguler", "08:00", "17:00", 10],
      ["S2", "Pagi", "07:00", "16:00", 10],
    ]);
  }

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("PIN_ADMIN")) props.setProperty("PIN_ADMIN", "9281");

  // Sheet lama: tambahkan kolom PIN kalau belum ada.
  const shK = ss.getSheetByName(CONFIG.SHEET_KARYAWAN);
  const head = shK.getRange(1, 1, 1, Math.max(1, shK.getLastColumn())).getValues()[0].map(String);
  if (head.indexOf("PIN") < 0) {
    shK.getRange(1, head.length + 1).setValue("PIN").setFontWeight("bold");
  }

  return "Siap. PIN_ADMIN=9281 (ganti di Project Settings > Script Properties). PIN karyawan dibuat saat masing-masing mendaftar dari aplikasi.";
}

// ---------- Util ----------

const ss = () => SpreadsheetApp.getActiveSpreadsheet();
const sh = (n) => ss().getSheetByName(n);

function baca(nama) {
  const sheet = sh(nama);
  if (!sheet) return [];
  const v = sheet.getDataRange().getValues();
  if (v.length < 2) return [];
  const head = v[0].map(String);
  return v.slice(1).filter((r) => String(r[0]).trim() !== "").map((r) => {
    const o = {};
    head.forEach((h, i) => (o[h] = r[i]));
    return o;
  });
}

function json(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Cegah formula injection + batasi panjang teks dari input user. */
function bersih(val, maxLen = 200) {
  let s = String(val == null ? "" : val).trim().slice(0, maxLen);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return s;
}

function hariIni() {
  return Utilities.formatDate(new Date(), CONFIG.TZ, "yyyy-MM-dd");
}

function jamSekarang() {
  return Utilities.formatDate(new Date(), CONFIG.TZ, "HH:mm");
}

function keMenit(jam) {
  const m = /^(\d{1,2}):(\d{1,2})/.exec(String(jam || ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function normalkanJam(v) {
  if (v instanceof Date) return Utilities.formatDate(v, CONFIG.TZ, "HH:mm");
  const m = /^(\d{1,2}):(\d{1,2})/.exec(String(v || ""));
  return m ? String(m[1]).padStart(2, "0") + ":" + String(m[2]).padStart(2, "0") : "";
}

function normalkanTanggal(v) {
  if (v instanceof Date) return Utilities.formatDate(v, CONFIG.TZ, "yyyy-MM-dd");
  const s = String(v || "").trim().split("T")[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (s.includes("/")) {
    const p = s.split("/");
    if (p[0].length === 4) return `${p[0]}-${p[1].padStart(2, "0")}-${p[2].padStart(2, "0")}`;
    return `${p[2]}-${p[1].padStart(2, "0")}-${p[0].padStart(2, "0")}`;
  }
  return "";
}

// ---------- Auth ----------

// PIN disimpan sebagai hash, bukan teks. Garam tetap supaya hash sheet tidak
// bisa dicocokkan dengan tabel hash PIN 4 digit yang beredar.
const SALT_PIN = "absensi-kantor-v1";

function hashPin(id, pin) {
  return Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    SALT_PIN + "|" + String(id).trim() + "|" + String(pin).trim()
  )
    .map((b) => ((b < 0 ? b + 256 : b) + 0x100).toString(16).slice(1))
    .join("");
}

function cekPin(pin) {
  const p = String(pin || "").trim();
  if (!p) return { valid: false, message: "PIN belum diisi." };

  const cache = CacheService.getScriptCache();
  if (cache.get("pin_lock")) {
    return { valid: false, message: "Terlalu banyak PIN salah. Coba lagi 5 menit." };
  }

  if (CONFIG.PIN_ADMIN && p === CONFIG.PIN_ADMIN) {
    cache.remove("pin_fail");
    return { valid: true, admin: true };
  }

  const gagal = Number(cache.get("pin_fail") || 0) + 1;
  if (gagal >= 8) {
    cache.put("pin_lock", "1", 300);
    cache.remove("pin_fail");
  } else {
    cache.put("pin_fail", String(gagal), 600);
  }
  return { valid: false, message: "PIN admin salah." };
}

/** Cek PIN milik satu karyawan. Rate limit per akun, bukan per IP. */
function authKaryawan(id, pin) {
  const key = "akun_" + String(id || "").trim();
  if (!key || key === "akun_") return { valid: false, message: "Pilih nama dulu." };

  const row = baca(CONFIG.SHEET_KARYAWAN).find((r) => String(r.ID).trim() === key.slice(5));
  if (!row) return { valid: false, message: "Akun tidak ditemukan." };

  const aktif = String(row.Aktif).trim().toLowerCase();
  if (aktif === "menunggu") {
    return { valid: false, message: "Pendaftaran masih menunggu persetujuan admin." };
  }
  if (aktif !== "ya") return { valid: false, message: "Akun ini tidak aktif. Hubungi admin." };

  const hash = String(row.PIN || "").trim();
  if (!hash) return { valid: false, message: "PIN akun belum dibuat. Daftar ulang atau hubungi admin." };

  const cache = CacheService.getScriptCache();
  if (cache.get(key + "_lock")) {
    return { valid: false, message: "Terlalu banyak PIN salah. Coba lagi 5 menit." };
  }
  if (hashPin(id, String(pin || "")) !== hash) {
    const gagal = Number(cache.get(key) || 0) + 1;
    if (gagal >= 8) {
      cache.put(key + "_lock", "1", 300);
      cache.remove(key);
    } else {
      cache.put(key, String(gagal), 600);
    }
    return { valid: false, message: "PIN salah." };
  }

  cache.remove(key);
  cache.remove(key + "_lock");
  return {
    valid: true,
    admin: false,
    karyawan: {
      id: String(row.ID).trim(),
      nama: String(row.Nama).trim(),
      jabatan: String(row.Jabatan || "").trim(),
    },
  };
}

/** Karyawan pakai PIN sendiri, admin pakai PIN_ADMIN. */
function authAksi(id, pin) {
  const p = String(pin || "").trim();
  if (!p) return { valid: false, message: "PIN belum diisi." };
  if (CONFIG.PIN_ADMIN && p === CONFIG.PIN_ADMIN) return { valid: true, admin: true };
  return authKaryawan(id, p);
}

// ---------- Pendaftaran akun ----------

function daftarkanKaryawan(namaRaw, jabatanRaw, shiftId, pinRaw) {
  const nama = bersih(namaRaw, 60);
  const jabatan = bersih(jabatanRaw, 40);
  const pin = String(pinRaw || "").trim();
  const shift = String(shiftId || "").trim();

  if (nama.length < 3) return { status: "error", message: "Nama minimal 3 huruf." };
  if (!/^\d{4,6}$/.test(pin)) return { status: "error", message: "PIN harus 4 sampai 6 angka." };
  if (shift && !petaShift()[shift]) return { status: "error", message: "Shift tidak dikenal." };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const rows = baca(CONFIG.SHEET_KARYAWAN);
    if (rows.some((r) => String(r.Nama).trim().toLowerCase() === nama.toLowerCase())) {
      return {
        status: "error",
        message: "Nama itu sudah terdaftar. Kalau memang akunmu, minta admin reset PIN.",
      };
    }

    let nomorTerbesar = 0;
    rows.forEach((r) => {
      const m = /^K(\d+)$/i.exec(String(r.ID).trim());
      if (m) nomorTerbesar = Math.max(nomorTerbesar, Number(m[1]));
    });
    const id = "K" + String(nomorTerbesar + 1).padStart(2, "0");

    sh(CONFIG.SHEET_KARYAWAN).appendRow([id, nama, jabatan, shift, "Menunggu", hashPin(id, pin)]);
    return {
      status: "success",
      id: id,
      message: "Pendaftaran terkirim. Tunggu persetujuan admin sebelum bisa absen.",
    };
  } finally {
    lock.releaseLock();
  }
}

function setujuiKaryawan(id, keputusan, oleh) {
  const putusan = String(keputusan || "").trim();
  if (putusan !== "Setujui" && putusan !== "Tolak") {
    return { status: "error", message: "Keputusan tidak dikenal." };
  }

  const sheet = sh(CONFIG.SHEET_KARYAWAN);
  const v = sheet.getDataRange().getValues();
  const head = v[0].map(String);
  const kolId = head.indexOf("ID");
  const kolAktif = head.indexOf("Aktif");
  if (kolId < 0 || kolAktif < 0) return { status: "error", message: "Header sheet Karyawan tidak dikenal." };

  for (let i = 1; i < v.length; i++) {
    if (String(v[i][kolId]).trim() !== String(id || "").trim()) continue;
    if (String(v[i][kolAktif]).trim().toLowerCase() !== "menunggu") {
      return { status: "error", message: "Akun ini tidak sedang menunggu persetujuan." };
    }
    sheet.getRange(i + 1, kolAktif + 1).setValue(putusan === "Setujui" ? "Ya" : "Tidak");
    return {
      status: "success",
      message: putusan === "Setujui" ? "Akun disetujui, karyawan sudah bisa absen." : "Pendaftaran ditolak.",
    };
  }
  return { status: "error", message: "Akun tidak ditemukan." };
}

// ---------- Data untuk klien ----------

function daftarKaryawan() {
  return baca(CONFIG.SHEET_KARYAWAN)
    .filter((r) => String(r.Aktif).trim().toLowerCase() === "ya")
    .map((r) => ({
      id: String(r.ID).trim(),
      nama: String(r.Nama).trim(),
      jabatan: String(r.Jabatan || "").trim(),
    }))
    .sort((a, b) => a.nama.localeCompare(b.nama, "id"));
}

function daftarMenunggu() {
  return baca(CONFIG.SHEET_KARYAWAN)
    .filter((r) => String(r.Aktif).trim().toLowerCase() === "menunggu")
    .map((r) => ({
      id: String(r.ID).trim(),
      nama: String(r.Nama).trim(),
      jabatan: String(r.Jabatan || "").trim(),
      shift: String(r.Shift_ID || "").trim(),
    }));
}

function petaShift() {
  const o = {};
  baca(CONFIG.SHEET_SHIFT).forEach((r) => {
    o[String(r.ID).trim()] = {
      id: String(r.ID).trim(),
      nama: String(r.Nama || "").trim(),
      masuk: normalkanJam(r.Jam_Masuk),
      pulang: normalkanJam(r.Jam_Pulang),
      toleransi: Number(r.Toleransi_Menit) || 0,
    };
  });
  return o;
}

function karyawanAktif(idKaryawan) {
  const k = baca(CONFIG.SHEET_KARYAWAN).find((r) => String(r.ID).trim() === idKaryawan);
  if (!k) return null;
  return String(k.Aktif).trim().toLowerCase() === "ya" ? k : null;
}

function shiftKaryawan(idKaryawan) {
  const k = baca(CONFIG.SHEET_KARYAWAN).find((r) => String(r.ID).trim() === idKaryawan);
  const shift = petaShift();
  return (k && shift[String(k.Shift_ID).trim()]) || null;
}

function barisAbsensi(tanggal, idKaryawan) {
  const rows = sh(CONFIG.SHEET_ABSEN).getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (
      normalkanTanggal(rows[i][0]) === tanggal &&
      String(rows[i][1]).trim() === idKaryawan
    ) {
      return { row: i + 1, data: rows[i] };
    }
  }
  return null;
}

function keObjekAbsen(r) {
  return {
    tanggal: normalkanTanggal(r[0]),
    id: String(r[1]).trim(),
    nama: String(r[2] || "").trim(),
    shift: String(r[3] || "").trim(),
    masuk: normalkanJam(r[4]),
    keluar: normalkanJam(r[5]),
    status: String(r[6] || "").trim(),
    menitTelat: Number(r[7]) || 0,
    menitKerja: Number(r[8]) || 0,
    catatan: String(r[9] || ""),
  };
}

// ---------- Aksi karyawan ----------

function absenMasuk(idKaryawan, catatan) {
  const tanggal = hariIni();
  const jam = jamSekarang();
  const id = String(idKaryawan || "").trim();
  if (!id) return { status: "error", message: "Karyawan belum dipilih." };

  const k = karyawanAktif(id);
  if (!k) return { status: "error", message: "Karyawan tidak ditemukan atau nonaktif." };

  const shift = shiftKaryawan(id);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = sh(CONFIG.SHEET_ABSEN);
    const ada = barisAbsensi(tanggal, id);
    if (ada && normalkanJam(ada.data[4])) {
      return {
        status: "error",
        message: `Sudah absen masuk hari ini pukul ${normalkanJam(ada.data[4])}.`,
      };
    }

    const menitMasuk = keMenit(jam);
    const batas = shift ? keMenit(shift.masuk) + shift.toleransi : null;
    const telat = batas != null && menitMasuk > batas ? menitMasuk - batas : 0;

    const row = [
      tanggal, id, String(k.Nama).trim(), shift ? shift.nama : "-",
      jam, "", telat > 0 ? "Telat" : "Tepat", telat, 0, bersih(catatan),
    ];

    if (ada) {
      sheet.getRange(ada.row, 1, 1, row.length).setValues([row]);
    } else {
      sheet.appendRow(row);
    }

    return {
      status: "success",
      message: telat > 0
        ? `Absen masuk ${jam} WIB. Telat ${telat} menit.`
        : `Absen masuk ${jam} WIB. Tepat waktu.`,
      data: keObjekAbsen(row),
      shift: shift,
    };
  } finally {
    lock.releaseLock();
  }
}

function absenPulang(idKaryawan) {
  const tanggal = hariIni();
  const jam = jamSekarang();
  const id = String(idKaryawan || "").trim();
  if (!id) return { status: "error", message: "Karyawan belum dipilih." };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = sh(CONFIG.SHEET_ABSEN);
    const ada = barisAbsensi(tanggal, id);
    if (!ada || !normalkanJam(ada.data[4])) {
      return { status: "error", message: "Belum absen masuk hari ini." };
    }
    const masuk = normalkanJam(ada.data[4]);
    if (normalkanJam(ada.data[5])) {
      return { status: "error", message: `Sudah absen pulang pukul ${normalkanJam(ada.data[5])}.` };
    }

    // Shift malam: pulang lebih awal dari jam masuk berarti lewat tengah malam.
    const menitMasuk = keMenit(masuk);
    const menitKeluar = keMenit(jam) < menitMasuk ? keMenit(jam) + 1440 : keMenit(jam);
    const menitKerja = Math.max(0, menitKeluar - menitMasuk);
    const row = ada.data.slice(0, 10);
    row[5] = jam;
    row[8] = menitKerja;
    sheet.getRange(ada.row, 1, 1, 10).setValues([row]);

    return {
      status: "success",
      message: `Absen pulang ${jam} WIB. Durasi kerja ${Math.floor(menitKerja / 60)}j ${menitKerja % 60}m.`,
      data: keObjekAbsen(row),
    };
  } finally {
    lock.releaseLock();
  }
}

function ajukanIzin(idKaryawan, jenis, mulai, selesai, alasan) {
  const id = String(idKaryawan || "").trim();
  if (!id) return { status: "error", message: "Karyawan belum dipilih." };

  const k = karyawanAktif(id);
  if (!k) return { status: "error", message: "Karyawan tidak ditemukan atau nonaktif." };

  const tglMulai = normalkanTanggal(mulai);
  const tglSelesai = normalkanTanggal(selesai) || tglMulai;
  if (!tglMulai) return { status: "error", message: "Tanggal mulai tidak valid." };
  if (tglSelesai < tglMulai) return { status: "error", message: "Tanggal selesai sebelum tanggal mulai." };

  const jenisBoleh = ["Izin", "Cuti", "Sakit"];
  if (!jenisBoleh.includes(jenis)) return { status: "error", message: "Jenis tidak dikenal." };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    sh(CONFIG.SHEET_IZIN).appendRow([
      Utilities.getUuid().slice(0, 8),
      id,
      String(k.Nama).trim(),
      jenis,
      tglMulai,
      tglSelesai,
      bersih(alasan, 300),
      "Menunggu",
      "",
      Utilities.formatDate(new Date(), CONFIG.TZ, "yyyy-MM-dd HH:mm"),
    ]);
    return { status: "success", message: "Pengajuan terkirim, menunggu persetujuan admin." };
  } finally {
    lock.releaseLock();
  }
}

// ---------- Admin ----------

function prosesIzin(idIzin, keputusan, oleh) {
  if (!["Disetujui", "Ditolak"].includes(keputusan)) {
    return { status: "error", message: "Keputusan tidak dikenal." };
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = sh(CONFIG.SHEET_IZIN);
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === String(idIzin).trim()) {
        sheet.getRange(i + 1, 8, 1, 2).setValues([[keputusan, bersih(oleh, 60)]]);
        return { status: "success", message: `Pengajuan ${keputusan.toLowerCase()}.` };
      }
    }
    return { status: "error", message: "Pengajuan tidak ditemukan." };
  } finally {
    lock.releaseLock();
  }
}

function hariKerjaBulan(bulan) {
  // ponytail: Senin-Jumat dihitung hari kerja, Sabtu/Minggu libur.
  // Kalau kantor masuk Sabtu, ganti jadi daftar tanggal dari sheet Hari_Libur.
  const [y, m] = bulan.split("-").map(Number);
  const akhir = new Date(y, m, 0).getDate();
  const out = [];
  for (let d = 1; d <= akhir; d++) {
    const hari = new Date(y, m - 1, d).getDay();
    if (hari !== 0 && hari !== 6) {
      out.push(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    }
  }
  return out;
}

// ---------- Data untuk klien ----------

function bootData() {
  return {
    karyawan: daftarKaryawan(),
    shift: petaShift(),
    tanggal: hariIni(),
    jamServer: jamSekarang(),
  };
}

function hariIniData(idKaryawan) {
  const b = barisAbsensi(hariIni(), String(idKaryawan || "").trim());
  return {
    absen: b ? keObjekAbsen(b.data) : null,
    shift: shiftKaryawan(String(idKaryawan || "").trim()),
    tanggal: hariIni(),
    jamServer: jamSekarang(),
  };
}

function riwayatData(idKaryawan) {
  const id = String(idKaryawan || "").trim();
  const riwayat = baca(CONFIG.SHEET_ABSEN)
    .map((r) => keObjekAbsen([r.Tanggal, r.ID_Karyawan, r.Nama, r.Shift, r.Jam_Masuk, r.Jam_Keluar, r.Status, r.Menit_Telat, r.Menit_Kerja, r.Catatan]))
    .filter((r) => r.id === id && r.masuk)
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
    .slice(0, 60);

  const izin = baca(CONFIG.SHEET_IZIN)
    .filter((r) => String(r.ID_Karyawan).trim() === id)
    .map((r) => ({
      id: String(r.ID).trim(),
      jenis: String(r.Jenis || "").trim(),
      mulai: normalkanTanggal(r.Tanggal_Mulai),
      selesai: normalkanTanggal(r.Tanggal_Selesai),
      alasan: String(r.Alasan || ""),
      status: String(r.Status || "").trim(),
    }))
    .sort((a, b) => b.mulai.localeCompare(a.mulai));

  return { riwayat: riwayat, izin: izin };
}

function rekapBulan(bulan) {
  const semuaHariKerja = hariKerjaBulan(bulan);
  // Bulan berjalan: hari yang belum lewat tidak boleh dihitung alpha.
  const hariIniStr = hariIni();
  const kerja = bulan === hariIniStr.slice(0, 7)
    ? semuaHariKerja.filter((t) => t <= hariIniStr)
    : semuaHariKerja;
  const awal = kerja[0] || semuaHariKerja[0] || bulan + "-01";
  const akhir = kerja[kerja.length - 1] || semuaHariKerja[semuaHariKerja.length - 1] || bulan + "-31";

  const absen = baca(CONFIG.SHEET_ABSEN)
    .map((r) => ({
      tanggal: normalkanTanggal(r.Tanggal),
      id: String(r.ID_Karyawan).trim(),
      status: String(r.Status || "").trim(),
      telat: Number(r.Menit_Telat) || 0,
      kerja: Number(r.Menit_Kerja) || 0,
      masuk: normalkanJam(r.Jam_Masuk),
    }))
    .filter((r) => r.tanggal >= awal && r.tanggal <= akhir && r.id);

  const izin = baca(CONFIG.SHEET_IZIN)
    .filter((r) => String(r.Status).trim() === "Disetujui")
    .map((r) => ({
      id: String(r.ID_Karyawan).trim(),
      mulai: normalkanTanggal(r.Tanggal_Mulai),
      selesai: normalkanTanggal(r.Tanggal_Selesai),
      jenis: String(r.Jenis).trim(),
    }));

  const hariKerjaSet = new Set(kerja);

  return daftarKaryawan().map((k) => {
    // Hanya hari kerja yang dihitung. Absen di Sabtu/Minggu tetap tercatat di
    // sheet, tapi tidak boleh menaikkan hadir atau menurunkan alpha.
    const milik = absen.filter((a) => a.id === k.id && a.masuk && hariKerjaSet.has(a.tanggal));
    const hadir = milik.length;
    const telat = milik.filter((a) => a.status === "Telat").length;
    const totalMenit = milik.reduce((n, a) => n + a.kerja, 0);

    const cutiHari = new Set();
    izin.filter((i) => i.id === k.id).forEach((i) => {
      kerja.forEach((t) => {
        // Hari yang sudah dihitung hadir jangan dihitung izin lagi.
        if (t >= i.mulai && t <= i.selesai && !milik.some((a) => a.tanggal === t)) {
          cutiHari.add(t);
        }
      });
    });

    return {
      id: k.id,
      nama: k.nama,
      jabatan: k.jabatan,
      hadir,
      telat,
      izin: cutiHari.size,
      alpha: Math.max(0, kerja.length - hadir - cutiHari.size),
      totalJam: Math.round((totalMenit / 60) * 10) / 10,
    };
  });
}

function dataAdmin(bulan) {
  const awal = bulan + "-01";
  const rows = baca(CONFIG.SHEET_ABSEN)
    .map((r) => keObjekAbsen([r.Tanggal, r.ID_Karyawan, r.Nama, r.Shift, r.Jam_Masuk, r.Jam_Keluar, r.Status, r.Menit_Telat, r.Menit_Kerja, r.Catatan]))
    .filter((r) => r.tanggal >= awal && r.tanggal <= bulan + "-99");

  const izin = baca(CONFIG.SHEET_IZIN).map((r) => ({
    id: String(r.ID).trim(),
    idKaryawan: String(r.ID_Karyawan).trim(),
    nama: String(r.Nama || "").trim(),
    jenis: String(r.Jenis || "").trim(),
    mulai: normalkanTanggal(r.Tanggal_Mulai),
    selesai: normalkanTanggal(r.Tanggal_Selesai),
    alasan: String(r.Alasan || ""),
    status: String(r.Status || "").trim(),
    oleh: String(r.Diproses_Oleh || "").trim(),
    dibuat: String(r.Dibuat || ""),
  }));

  return {
    status: "success",
    ringkasan: rekapBulan(bulan),
    absensi: rows.sort((a, b) => (b.tanggal + b.masuk).localeCompare(a.tanggal + a.masuk)),
    izin: izin.sort((a, b) => b.dibuat.localeCompare(a.dibuat)),
    menunggu: daftarMenunggu(),
  };
}

// ---------- Entry point ----------

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!p.action) {
    return json({ status: "ok", message: "API Absensi Kantor. Frontend statis memanggil endpoint ?action=…" });
  }

  try {
    // Daftar nama untuk dropdown login, bukan data rahasia.
    if (p.action === "boot") {
      return json(Object.assign({ status: "success" }, bootData()));
    }

    if (p.action === "login") {
      const auth = authAksi(p.id, p.pin);
      if (!auth.valid) return json({ status: "error", message: auth.message });
      return json({
        status: "success",
        admin: !!auth.admin,
        karyawan: auth.karyawan || null,
        tanggal: hariIni(),
        jamServer: jamSekarang(),
      });
    }

    if (p.action === "hariIni" || p.action === "riwayat") {
      const auth = authAksi(p.id, p.pin);
      if (!auth.valid) return json({ status: "error", message: auth.message });
      const data = p.action === "hariIni" ? hariIniData(p.id) : riwayatData(p.id);
      return json(Object.assign({ status: "success" }, data));
    }

    if (p.action === "admin") {
      const auth = cekPin(p.pin);
      if (!auth.admin) return json({ status: "error", message: "PIN admin diperlukan." });
      return json(dataAdmin(p.bulan || hariIni().slice(0, 7)));
    }
    return json({ status: "error", message: "Aksi tidak dikenal." });
  } catch (err) {
    return json({ status: "error", message: "Server error: " + err.message });
  }
}

function doPost(e) {
  let body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (_) {
    return json({ status: "error", message: "Body bukan JSON." });
  }

  try {
    if (body.action === "daftar") {
      return json(daftarkanKaryawan(body.nama, body.jabatan, body.shift, body.pin));
    }

    const admin = cekPin(body.pin);
    if (body.action === "prosesIzin" || body.action === "setujuiKaryawan") {
      if (!admin.admin) return json({ status: "error", message: "PIN admin diperlukan." });
      if (body.action === "prosesIzin") {
        return json(prosesIzin(body.idIzin, body.keputusan, "Admin"));
      }
      return json(setujuiKaryawan(body.id, body.keputusan, "Admin"));
    }

    const auth = authAksi(body.id, body.pin);
    if (!auth.valid) return json({ status: "error", message: auth.message });

    switch (body.action) {
      case "masuk":
        return json(absenMasuk(body.id, body.catatan));
      case "pulang":
        return json(absenPulang(body.id));
      case "izin":
        return json(ajukanIzin(body.id, body.jenis, body.mulai, body.selesai, body.alasan));
      default:
        return json({ status: "error", message: "Aksi tidak dikenal." });
    }
  } catch (err) {
    return json({ status: "error", message: "Server error: " + err.message });
  }
}
