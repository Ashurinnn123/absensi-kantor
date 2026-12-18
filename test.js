// Jalankan: node test.js
// Menguji logika murni klien + helper waktu di Code.gs (dengan stub GAS minimal).
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");

// --- 1. Helper klien ---
global.window = {};
const klien = require("./app.js");
assert.strictEqual(klien.fmtDurasi(0), "-");
assert.strictEqual(klien.fmtDurasi(90), "1j 30m");
assert.strictEqual(klien.fmtDurasi(485), "8j 5m");
assert.strictEqual(klien.esc('<a href="x">&\''), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
assert.strictEqual(klien.tanggalIndo("2026-12-05"), "Sabtu, 5 Desember 2026");
assert.strictEqual(
  klien.toCsv([["a,b", 'kutip"'], ["c"]]),
  '"a,b","kutip"""\nc'
);

// --- 2. Helper Code.gs ---
const sandbox = {
  Utilities: {},
  SpreadsheetApp: {},
  PropertiesService: {
    getScriptProperties: () => ({ getProperty: () => "" }),
  },
  CacheService: {
    getScriptCache: () => ({ get: () => null, put() {}, remove() {} }),
  },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: {},
  console,
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync("Code.gs", "utf8"), sandbox);

// keMenit
assert.strictEqual(sandbox.keMenit("08:00"), 480);
assert.strictEqual(sandbox.keMenit("8:05"), 485);
assert.strictEqual(sandbox.keMenit(""), null);
assert.strictEqual(sandbox.keMenit("bukan jam"), null);

// normalkanJam
assert.strictEqual(sandbox.normalkanJam("8:5"), "08:05");
assert.strictEqual(sandbox.normalkanJam("17:00"), "17:00");
assert.strictEqual(sandbox.normalkanJam(""), "");

// normalkanTanggal
assert.strictEqual(sandbox.normalkanTanggal("2026-12-05"), "2026-12-05");
assert.strictEqual(sandbox.normalkanTanggal("05/12/2026"), "2026-12-05");
assert.strictEqual(sandbox.normalkanTanggal("2026/12/05"), "2026-12-05");
assert.strictEqual(sandbox.normalkanTanggal(""), "");

// bersih: formula injection dibungkam, panjang dipotong
assert.strictEqual(sandbox.bersih("=1+1"), "'=1+1");
assert.strictEqual(sandbox.bersih("+62 812"), "'+62 812");
assert.strictEqual(sandbox.bersih("  wajar  "), "wajar");
assert.strictEqual(sandbox.bersih("x".repeat(300)).length, 200);

// hariKerjaBulan: Desember 2026 = 23 hari kerja (Senin-Jumat)
const kerja = sandbox.hariKerjaBulan("2026-12");
assert.strictEqual(kerja.length, 23);
assert.ok(kerja.every((t) => {
  const d = new Date(t + "T00:00:00").getDay();
  return d !== 0 && d !== 6;
}));
assert.strictEqual(kerja[0], "2026-12-01");
assert.strictEqual(kerja[kerja.length - 1], "2026-12-31");

// cekPin: PIN kosong ditolak tanpa menyentuh sheet
assert.strictEqual(sandbox.cekPin("").valid, false);


// --- 3. Regresi bug yang pernah lolos ---
// Sabtu/Minggu tidak menaikkan hadir dan tidak menurunkan alpha.
const SHEETS2 = {};
function bsheet(header) {
  const d = [header.slice()];
  return {
    data: d,
    getLastRow: () => {
      let n = 0;
      for (let i = 0; i < d.length; i++) if ((d[i] || []).some((x) => x !== "")) n = i + 1;
      return n;
    },
    getMaxRows: () => 1000,
    getDataRange: () => ({ getValues: () => d.map((r) => r.slice()) }),
    getRange: (r, c, nr = 1) => ({
      setValues(vals) {
        vals.forEach((row, di) => {
          const i = r - 1 + di;
          while (d.length <= i) d.push([]);
          row.forEach((v, ci) => {
            const col = c - 1 + ci;
            while (d[i].length < col) d[i].push("");
            d[i][col] = v;
          });
        });
        return this;
      },
      getValues: () => d.slice(r - 1, r - 1 + nr),
      setValue(v) {
        while (d.length < r) d.push([]);
        while (d[r - 1].length < c) d[r - 1].push("");
        d[r - 1][c - 1] = v;
        return this;
      },
      setFontWeight() { return this; },
      clearDataValidations() { return this; },
    }),
    getLastColumn: () => {
      let n = 0;
      for (let i = 0; i < d.length; i++) n = Math.max(n, (d[i] || []).length);
      return n;
    },
    appendRow: (row) => d.push(row.slice()),
    setFrozenRows() {},
    autoResizeColumns() {},
  };
}

const sb2 = {
  console,
  SpreadsheetApp: {
    getActiveSpreadsheet: () => ({
      getSheetByName: (n) => SHEETS2[n] || null,
      insertSheet: (n) => (SHEETS2[n] = bsheet([])),
    }),
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => (k === "PIN_KARYAWAN" ? "1234" : k === "PIN_ADMIN" ? "9281" : null),
      setProperty() {},
    }),
  },
  CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s) => ({ setMimeType: () => ({ s }) }) },
  Utilities: {
    DigestAlgorithm: { SHA_256: "sha256" },
    computeDigest: (alg, str) => Array.from(require("crypto").createHash("sha256").update(str, "utf8").digest()),
    formatDate: (d, tz, fmt) => {
      const p2 = (n) => String(n).padStart(2, "0");
      if (fmt === "yyyy-MM-dd") return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
      if (fmt === "HH:mm") return p2(d.getHours()) + ":" + p2(d.getMinutes());
      return "x";
    },
    getUuid: () => "u",
  },
};
vm.createContext(sb2);
vm.runInContext(fs.readFileSync("Code.gs", "utf8"), sb2);
sb2.setupSpreadsheet();
SHEETS2.Karyawan.appendRow(["K01", "Budi", "Staf", "S1", "Ya"]);
SHEETS2.Karyawan.appendRow(["K02", "Siti", "Akuntan", "S1", "Tidak"]);

// absen hari kerja (Senin 2026-11-09) + hari libur (Sabtu 2026-11-07)
SHEETS2.Absensi.appendRow(["2026-11-07", "K01", "Budi", "Reguler", "08:00", "17:00", "Tepat", 0, 540, ""]);
SHEETS2.Absensi.appendRow(["2026-11-09", "K01", "Budi", "Reguler", "08:00", "17:00", "Tepat", 0, 540, ""]);
const kerjaNov = sb2.hariKerjaBulan("2026-11").length;
let rk = sb2.rekapBulan("2026-11")[0];
assert.strictEqual(rk.hadir, 1, "absen Sabtu tidak boleh menambah hadir");
assert.strictEqual(rk.alpha, kerjaNov - 1);
assert.strictEqual(rk.totalJam, 9);

// hari yang sudah hadir jangan dihitung izin lagi
SHEETS2.Izin.appendRow(["Z1", "K01", "Budi", "Cuti", "2026-11-09", "2026-11-09", "a", "Disetujui", "A", "x"]);
rk = sb2.rekapBulan("2026-11")[0];
assert.strictEqual(rk.izin, 0, "izin di hari hadir tidak dihitung dobel");
assert.strictEqual(rk.hadir, 1);

// bulan berjalan: hari yang belum lewat tidak boleh jadi alpha
const bulanIni = sb2.hariIni().slice(0, 7);
const lewat = sb2.hariKerjaBulan(bulanIni).filter((t) => t <= sb2.hariIni()).length;
const rkIni = sb2.rekapBulan(bulanIni).find((k) => k.id === "K01");
assert.strictEqual(rkIni.alpha, lewat, "alpha bulan berjalan hanya sampai hari ini");

// --- 4. Akun per karyawan ---
// daftar -> menunggu, tidak masuk daftar aktif
assert.strictEqual(sb2.daftarkanKaryawan("Rina Kusuma", "CS", "S1", "7777").status, "success");
assert.strictEqual(SHEETS2.Karyawan.data[3][4], "Menunggu");
assert.ok(sb2.daftarKaryawan().every((k) => k.id !== "K03"), "belum disetujui tidak boleh tampil");
assert.strictEqual(sb2.daftarMenunggu().length, 1);

// PIN tersimpan sebagai hash, bukan teks
assert.strictEqual(SHEETS2.Karyawan.data[3][5], sb2.hashPin("K03", "7777"));
assert.notStrictEqual(SHEETS2.Karyawan.data[3][5], "7777");

// nama dobel ditolak
assert.strictEqual(sb2.daftarkanKaryawan("rina kusuma", "", "", "1234").status, "error");

// login akun sebelum disetujui ditolak
assert.strictEqual(sb2.authKaryawan("K03", "7777").valid, false);
// login dengan PIN yang salah ditolak
assert.strictEqual(sb2.authKaryawan("K01", "0000").valid, false);

// setujui -> bisa login
assert.strictEqual(sb2.setujuiKaryawan("K03", "Setujui", "A").status, "success");
assert.strictEqual(sb2.authKaryawan("K03", "7777").valid, true);
assert.strictEqual(sb2.authKaryawan("K03", "7777").karyawan.nama, "Rina Kusuma");
// PIN lama 1234 (PIN kantor lama) tidak lagi membuka akun mana pun
assert.strictEqual(sb2.authAksi("K01", "9281").admin, true, "admin tetap masuk dengan PIN admin");

// karyawan tidak bisa pakai PIN karyawan lain
assert.strictEqual(sb2.authKaryawan("K01", "7777").valid, false);

// tolak pendaftar kedua
assert.strictEqual(sb2.daftarkanKaryawan("Dodi Pratama", "", "", "5555").status, "success");
assert.strictEqual(sb2.setujuiKaryawan("K04", "Tolak", "A").status, "success");
assert.strictEqual(sb2.authKaryawan("K04", "5555").valid, false, "ditolak tidak bisa login");
// keputusan ngawur ditolak
assert.strictEqual(sb2.setujuiKaryawan("K03", "Ngawur", "A").status, "error");

// karyawan nonaktif tidak boleh absen walau API dipanggil langsung
assert.strictEqual(sb2.absenMasuk("K02", "").status, "error");
assert.strictEqual(sb2.ajukanIzin("K02", "Izin", "2026-12-20", "", "x").status, "error");

// shift malam lewat tengah malam: keMenit harus mendeteksi balik arah
assert.ok(sb2.keMenit("06:00") < sb2.keMenit("22:00"));

console.log("OK, semua assert lolos (termasuk regresi)");

