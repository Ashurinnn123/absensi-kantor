// Absensi Kantor: klien. Semua jam dari server; klien hanya menampilkan.
// ?api=http://localhost:8787 hanya untuk uji lokal. Dibatas ke localhost supaya
// tautan jahat tidak bisa mengarahkan PIN korban ke server lain.
const LOKAL = typeof location !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const API_PARAM = LOKAL ? new URLSearchParams(location.search).get("api") || "" : "";
const URL_GAS = API_PARAM || (typeof window !== "undefined" && window.ABSENSI_URL) || "https://script.google.com/macros/s/AKfycbz59sX7qos4jrA8oS0swUgblY9PHZy9duAm6KylGdLzw68iNyUdzwAGfJia6b_99NaTbQ/exec";
const TIMEOUT_MS = 25000;

const $ = (id) => document.getElementById(id);
const store = typeof sessionStorage !== "undefined" ? sessionStorage : { getItem: () => "", setItem() {}, removeItem() {} };
const state = {
  pin: store.getItem("absensi_pin") || "",
  nama: store.getItem("absensi_nama") || "",
  admin: false,
  karyawan: [],
  shift: {},
  id: store.getItem("absensi_id") || "",
  offsetMs: 0,
};

// ---------- Helper murni (dites di test.js) ----------

function fmtDurasi(menit) {
  const m = Number(menit) || 0;
  if (m <= 0) return "-";
  return Math.floor(m / 60) + "j " + (m % 60) + "m";
}

function toCsv(rows) {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const s = String(c == null ? "" : c);
          return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        })
        .join(",")
    )
    .join("\n");
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function tanggalLokal(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

function tanggalIndo(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return String(iso || "-");
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

// ---------- Transport ----------

async function apiGet(action, params = {}, ulang = 1) {
  const q = new URLSearchParams({ action, pin: state.pin, ...params });
  let err;
  for (let i = 0; i <= ulang; i++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      const res = await fetch(URL_GAS + "?" + q.toString(), { signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) throw new Error("Server error " + res.status);
      return await res.json();
    } catch (e) {
      err = e;
      if (i < ulang) await new Promise((r) => setTimeout(r, 1200));
    }
  }
  throw new Error(
    err && err.name === "AbortError"
      ? "Server tidak merespons. Cek sinyal lalu coba lagi."
      : "Gagal menghubungi server."
  );
}

// POST pakai text/plain supaya tidak kena preflight CORS ke Apps Script.
async function apiPost(action, data = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(URL_GAS, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, pin: state.pin, ...data }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error("Server error " + res.status);
    return await res.json();
  } catch (e) {
    throw new Error(
      e.name === "AbortError"
        ? "Server tidak merespons. Cek sinyal lalu coba lagi."
        : e.message || "Gagal mengirim."
    );
  } finally {
    clearTimeout(t);
  }
}

// ---------- UI dasar ----------

let toastTimer;
function toast(msg, gagal) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.toggle("is-error", !!gagal);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 4200);
}

function tampil(id, on = true) {
  const el = $(id);
  if (el) el.hidden = !on;
}

function errorDi(id, msg) {
  const el = $(id);
  if (!el) return;
  el.textContent = msg || "";
  el.hidden = !msg;
}

// ---------- Jam ----------

function renderJam() {
  const d = new Date(Date.now() + state.offsetMs);
  $("jamServer").textContent =
    String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

function sinkronJam(jamServer) {
  const [h, m] = String(jamServer || "00:00").split(":").map(Number);
  const now = new Date();
  const server = new Date(now);
  server.setHours(h, m, 0, 0);
  // Selisih server vs klien; pecahan menit diabaikan supaya tidak loncat aneh.
  state.offsetMs = Math.round((server - now) / 60000) * 60000;
}

// ---------- Login ----------

async function masuk(id, pin) {
  const kotakError = $("formAdmin").hidden ? "loginError" : "adminError";
  errorDi("loginError", "");
  errorDi("adminError", "");
  $("btnMasuk").disabled = true;
  $("btnMasukAdmin").disabled = true;
  try {
    const r = await apiGet("login", { id, pin }, 0);
    if (r.status !== "success") throw new Error(r.message || "PIN salah.");
    state.pin = pin;
    state.admin = !!r.admin;
    state.id = state.admin ? "" : r.karyawan.id;
    state.nama = state.admin ? "Admin" : r.karyawan.nama;
    state.shift = r.shift || {};
    store.setItem("absensi_pin", pin);
    store.setItem("absensi_id", state.id);
    store.setItem("absensi_nama", state.nama);
    sinkronJam(r.jamServer);
    $("tanggalServer").textContent = tanggalIndo(r.tanggal);
    // Hari kerja rekap = Senin-Jumat, jadi akhir pekan ditandai supaya tidak bingung.
    const hari = new Date(r.tanggal + "T00:00:00").getDay();
    tampil("weekendNote", hari === 0 || hari === 6);
    // Bulan rekap ikut tanggal server, supaya HP dengan zona waktu lain tidak salah bulan.
    $("bulan").value = r.tanggal.slice(0, 7);
    $("izinMulai").value = r.tanggal;
    $("izinSelesai").value = r.tanggal;
    $("sayaNama").textContent = "Masuk sebagai " + state.nama;
    $("izinNama").textContent = "Untuk: " + state.nama;
    tampil("layarLogin", false);
    tampil("app", true);
    $("btnKeluar").hidden = false;
    $("tabAdmin").hidden = !state.admin;
    tampil("wrapPilihNama", !!state.admin);
    tampil("sayaNama", !state.admin);
    if (!state.admin) {
      await bootSetelahLogin();
    } else {
      isiPilihanKaryawan();
      await muatAdmin($("bulan").value);
    }
  } catch (e) {
    // Sesi tersimpan bisa basi kalau admin mengganti PIN. Bersihkan supaya tidak gagal terus.
    if (state.pin) {
      store.removeItem("absensi_pin");
      store.removeItem("absensi_id");
      store.removeItem("absensi_nama");
      state.pin = "";
      state.id = "";
      state.nama = "";
    }
    errorDi(kotakError, e.message);
  } finally {
    $("btnMasuk").disabled = false;
    $("btnMasukAdmin").disabled = false;
  }
}

async function muatNamaLogin() {
  try {
    const r = await apiGet("boot", {}, 0);
    if (r.status !== "success") throw new Error(r.message);
    state.karyawan = r.karyawan || [];
    state.shift = r.shift || {};
    const sel = $("pilihLogin");
    sel.innerHTML =
      '<option value="">Pilih nama…</option>' +
      state.karyawan
        .map((k) => `<option value="${esc(k.id)}">${esc(k.nama)}${k.jabatan ? " · " + esc(k.jabatan) : ""}</option>`)
        .join("");
    sel.disabled = !state.karyawan.length;
    $("loginEmpty").hidden = !!state.karyawan.length;
    // Restorasi sesi lama: nama harus masih ada di daftar.
    if (state.id && state.pin && state.karyawan.some((k) => k.id === state.id)) {
      $("pilihLogin").value = state.id;
      masuk(state.id, state.pin);
    } else if (state.id) {
      // Nama tersimpan sudah tidak aktif; buang sesinya.
      state.id = "";
      state.pin = "";
    }
  } catch (e) {
    errorDi("loginError", "Gagal memuat daftar nama. " + e.message);
  }
}

function toggleFormAdmin(tampilForm) {
  $("formAdmin").hidden = !tampilForm;
  $("layarLoginUtama").hidden = tampilForm;
  errorDi("adminError", "");
  if (tampilForm) $("pinAdmin").focus();
}

function toggleFormDaftar(tampilForm) {
  $("formDaftar").hidden = !tampilForm;
  $("layarLoginUtama").hidden = tampilForm;
  errorDi("daftarError", "");
  if (tampilForm) {
    const sel = $("daftarShift");
    sel.innerHTML =
      '<option value="">Tanpa shift (diatur admin)</option>' +
      Object.values(state.shift)
        .map((s) => `<option value="${esc(s.id)}">${esc(s.nama)} · ${esc(s.masuk)}-${esc(s.pulang)}</option>`)
        .join("");
  }
}

async function daftar(ev) {
  ev.preventDefault();
  const pin1 = $("daftarPin").value.trim();
  const pin2 = $("daftarPin2").value.trim();
  errorDi("daftarError", "");
  if (!/^\d{4,6}$/.test(pin1)) return errorDi("daftarError", "PIN harus 4 sampai 6 angka.");
  if (pin1 !== pin2) return errorDi("daftarError", "PIN dan ulanginya tidak sama.");
  $("btnDaftar").disabled = true;
  try {
    const r = await apiPost("daftar", {
      nama: $("daftarNama").value,
      jabatan: $("daftarJabatan").value,
      shift: $("daftarShift").value,
      pin: pin1,
    });
    if (r.status !== "success") errorDi("daftarError", r.message);
    else {
      toast(r.message, false);
      $("formDaftar").reset();
      toggleFormDaftar(false);
    }
  } catch (e) {
    errorDi("daftarError", e.message);
  } finally {
    $("btnDaftar").disabled = false;
  }
}

function isiPilihanKaryawan() {
  const sel = $("pilihKaryawan");
  if (!state.karyawan.length) {
    sel.innerHTML = '<option value="">Belum ada data karyawan</option>';
    sel.disabled = true;
    $("shiftInfo").textContent =
      "Sheet Karyawan masih kosong. Hubungi admin untuk mendaftarkan karyawan.";
    return;
  }
  sel.disabled = false;
  sel.innerHTML =
    '<option value="">Pilih nama…</option>' +
    state.karyawan
      .map((k) => `<option value="${esc(k.id)}">${esc(k.nama)}${k.jabatan ? " · " + esc(k.jabatan) : ""}</option>`)
      .join("");
  if (state.id && state.karyawan.some((k) => k.id === state.id)) {
    sel.value = state.id;
  } else {
    state.id = "";
  }
}

async function bootSetelahLogin() {
  if (state.id) await pilihKaryawan(state.id);
}

function keluar() {
  store.removeItem("absensi_pin");
  store.removeItem("absensi_id");
  store.removeItem("absensi_nama");
  location.reload();
}

// ---------- Absen ----------

async function pilihKaryawan(id) {
  state.id = id;
  store.setItem("absensi_id", id);
  if (!id) {
    updateShiftInfo(null);
    tampil("statusHariIni", false);
    $("btnMasukKerja").disabled = true;
    $("btnPulangKerja").disabled = true;
    $("izinNama").textContent = "Untuk: -";
    return;
  }
  $("izinNama").textContent =
    "Untuk: " + (state.karyawan.find((k) => k.id === id)?.nama || "-");
  await muatHariIni();
  await muatRiwayat();
}

async function muatHariIni() {
  if (!state.id) return;
  try {
    const r = await apiGet("hariIni", { id: state.id }, 0);
    if (r.status !== "success") throw new Error(r.message);
    sinkronJam(r.jamServer);
    updateShiftInfo(r.shift);
    renderStatus(r.absen);
  } catch (e) {
    toast(e.message, true);
  }
}

function updateShiftInfo(shift) {
  // Satu baris saja di bawah jam: alasan tombol mati, atau info shift.
  $("shiftInfo").textContent = shift
    ? `Shift ${shift.nama} · ${shift.masuk}–${shift.pulang} · toleransi ${shift.toleransi} menit`
    : state.id
      ? "Shift belum diatur, hubungi HRD."
      : "Pilih nama Anda dulu untuk mengaktifkan tombol.";
}

function renderStatus(absen) {
  const masuk = absen && absen.masuk ? absen.masuk : "";
  const keluar = absen && absen.keluar ? absen.keluar : "";
  $("stMasuk").textContent = masuk || "-";
  $("stPulang").textContent = keluar || "-";
  $("stStatus").innerHTML = absen
    ? `<span class="badge badge-${esc((absen.status || "tepat").toLowerCase())}">${esc(absen.status || "-")}</span>`
    : "-";
  $("stDurasi").textContent = absen ? fmtDurasi(absen.menitKerja) : "-";
  tampil("statusHariIni", !!absen);

  $("btnMasukKerja").disabled = !state.id || !!masuk;
  $("btnPulangKerja").disabled = !state.id || !masuk || !!keluar;
}

async function absenMasuk() {
  if (!state.id) return toast("Pilih nama dulu.", true);
  $("btnMasukKerja").disabled = true;
  try {
    const r = await apiPost("masuk", { id: state.id });
    toast(r.message, r.status !== "success");
    if (r.status === "success") {
      updateShiftInfo(r.shift);
      renderStatus(r.data);
      await muatRiwayat();
    } else {
      $("btnMasukKerja").disabled = false;
    }
  } catch (e) {
    toast(e.message, true);
    $("btnMasukKerja").disabled = false;
  }
}

async function absenPulang() {
  if (!state.id) return toast("Pilih nama dulu.", true);
  $("btnPulangKerja").disabled = true;
  try {
    const r = await apiPost("pulang", { id: state.id });
    toast(r.message, r.status !== "success");
    if (r.status === "success") {
      renderStatus(r.data);
      await muatRiwayat();
    } else {
      $("btnPulangKerja").disabled = false;
    }
  } catch (e) {
    toast(e.message, true);
    $("btnPulangKerja").disabled = false;
  }
}

// ---------- Riwayat & izin karyawan ----------

async function muatRiwayat() {
  if (!state.id) return;
  tampil("riwayatLoading", true);
  tampil("riwayatEmpty", false);
  tampil("riwayatError", false);
  tampil("tabelRiwayat", false);
  try {
    const r = await apiGet("riwayat", { id: state.id }, 0);
    if (r.status !== "success") throw new Error(r.message);
    const list = r.riwayat || [];
    tampil("riwayatLoading", false);

    if (!list.length) tampil("riwayatEmpty", true);
    else {
      $("tabelRiwayat").querySelector("tbody").innerHTML = list
        .map((a) => `<tr>
          <td class="tgl">${esc(a.tanggal)}</td>
          <td class="num">${esc(a.masuk || "-")}</td>
          <td class="num">${esc(a.keluar || "-")}</td>
          <td><span class="badge badge-${esc((a.status || "tepat").toLowerCase())}">${esc(a.status || "-")}</span></td>
          <td class="num">${fmtDurasi(a.menitKerja)}</td>
        </tr>`)
        .join("");
      tampil("tabelRiwayat", true);
    }
    renderIzinSaya(r.izin || []);
  } catch (e) {
    tampil("riwayatLoading", false);
    $("riwayatError").textContent = e.message;
    tampil("riwayatError", true);
  }
}

function renderIzinSaya(list) {
  const ul = $("daftarIzinSaya");
  if (!list.length) {
    ul.innerHTML = '<li class="state state-empty">Belum ada pengajuan.</li>';
    return;
  }
  ul.innerHTML = list
    .map(
      (i) => `<li>
        <div class="item-row">
          <div class="item-main">
            <span class="item-title">${esc(i.jenis)}</span>
            <span class="item-sub">${esc(i.mulai)} s/d ${esc(i.selesai)}</span>
            ${i.alasan ? `<span class="item-reason">${esc(i.alasan)}</span>` : ""}
          </div>
          <span class="badge badge-${esc(i.status.toLowerCase())}">${esc(i.status)}</span>
        </div>
      </li>`
    )
    .join("");
}

async function kirimIzin(ev) {
  ev.preventDefault();
  if (!state.id) return toast("Pilih nama di tab Absen dulu.", true);
  const mulai = $("izinMulai").value;
  const selesai = $("izinSelesai").value || mulai;
  if (!mulai) return toast("Tanggal mulai belum diisi.", true);
  if (selesai < mulai) return toast("Tanggal selesai sebelum mulai.", true);

  $("btnKirimIzin").disabled = true;
  try {
    const r = await apiPost("izin", {
      id: state.id,
      jenis: $("izinJenis").value,
      mulai,
      selesai,
      alasan: $("izinAlasan").value,
    });
    toast(r.message, r.status !== "success");
    if (r.status === "success") {
      $("formIzin").reset();
      await muatRiwayat();
    }
  } catch (e) {
    toast(e.message, true);
  } finally {
    $("btnKirimIzin").disabled = false;
  }
}

// ---------- Admin ----------

async function muatAdmin(bulan) {
  if (!state.admin) return;
  tampil("adminLoading", true);
  tampil("adminError", false);
  tampil("tabelRekap", false);
  tampil("btnExport", false);
  try {
    const r = await apiGet("admin", { bulan }, 0);
    if (r.status !== "success") throw new Error(r.message);
    tampil("adminLoading", false);
    renderRekap(r.ringkasan || []);
    renderIzinAdmin(r.izin || []);
    renderAbsensiAdmin(r.absensi || []);
    renderMenunggu(r.menunggu || []);
  } catch (e) {
    tampil("adminLoading", false);
    $("adminError").textContent = e.message;
    tampil("adminError", true);
  }
}

let rekapTerakhir = [];
function renderRekap(list) {
  rekapTerakhir = list;
  if (!list.length) {
    tampil("tabelRekap", false);
    tampil("btnExport", false);
    tampil("rekapNote", false);
    return;
  }
  $("tabelRekap").querySelector("tbody").innerHTML = list
    .map(
      (k) => `<tr>
        <td>${esc(k.nama)}</td>
        <td class="num">${k.hadir}</td>
        <td class="num">${k.telat}</td>
        <td class="num">${k.izin}</td>
        <td class="num">${k.alpha}</td>
        <td class="num">${k.totalJam}</td>
      </tr>`
    )
    .join("");
  tampil("tabelRekap", true);
  tampil("rekapNote", true);
  tampil("btnExport", true);
}

function renderIzinAdmin(list) {
  const ul = $("daftarIzinAdmin");
  if (!list.length) {
    ul.innerHTML = '<li class="state state-empty">Tidak ada pengajuan.</li>';
    return;
  }
  ul.innerHTML = list
    .map((i) => {
      const aksi =
        i.status === "Menunggu"
          ? `<div class="item-actions">
               <button type="button" class="primary" data-setuju="${esc(i.id)}">Setujui</button>
               <button type="button" class="secondary" data-tolak="${esc(i.id)}">Tolak</button>
             </div>`
          : `<span class="item-sub">oleh ${esc(i.oleh || "admin")}</span>`;
      return `<li>
        <div class="item-row">
          <div class="item-main">
            <span class="item-title">${esc(i.nama)} · ${esc(i.jenis)}</span>
            <span class="item-sub">${esc(i.mulai)} s/d ${esc(i.selesai)}</span>
            ${i.alasan ? `<span class="item-reason">${esc(i.alasan)}</span>` : ""}
            ${i.status === "Menunggu" ? "" : aksi}
          </div>
          <span class="badge badge-${esc(i.status.toLowerCase())}">${esc(i.status)}</span>
        </div>
        ${i.status === "Menunggu" ? aksi : ""}
      </li>`;
    })
    .join("");
}

function renderAbsensiAdmin(list) {
  const tbody = $("tabelAbsensiAdmin").querySelector("tbody");
  const ada = list.filter((a) => a.masuk);
  if (!ada.length) {
    tampil("tabelAbsensiAdmin", false);
    tampil("absensiAdminEmpty", true);
    return;
  }
  tampil("absensiAdminEmpty", false);
  tbody.innerHTML = ada
    .map(
      (a) => `<tr>
        <td class="tgl">${esc(a.tanggal)}</td><td>${esc(a.nama)}</td>
        <td class="num">${esc(a.masuk)}</td>
        <td class="num">${esc(a.keluar || "-")}</td>
        <td class="num"><span class="badge badge-${esc((a.status || "tepat").toLowerCase())}">${esc(a.status || "-")}</span></td>
      </tr>`
    )
    .join("");
  tampil("tabelAbsensiAdmin", true);
}

async function prosesIzin(idIzin, keputusan) {
  try {
    const r = await apiPost("prosesIzin", { idIzin, keputusan });
    toast(r.message, r.status !== "success");
    if (r.status === "success") await muatAdmin($("bulan").value);
  } catch (e) {
    toast(e.message, true);
  }
}

function renderMenunggu(list) {
  const wrap = $("blokMenunggu");
  if (!list.length) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  $("daftarMenunggu").innerHTML = list
    .map(
      (k) => `<li>
        <div class="item-row">
          <div class="item-main">
            <span class="item-title">${esc(k.nama)}${k.jabatan ? " · " + esc(k.jabatan) : ""}</span>
            <span class="item-sub">${esc(k.id)}${k.shift ? " · shift " + esc(k.shift) : ""}</span>
          </div>
        </div>
        <div class="item-actions">
          <button type="button" class="primary" data-setujui-akun="${esc(k.id)}">Setujui</button>
          <button type="button" class="secondary" data-tolak-akun="${esc(k.id)}">Tolak</button>
        </div>
      </li>`
    )
    .join("");
}

async function prosesKaryawan(id, keputusan) {
  try {
    const r = await apiPost("setujuiKaryawan", { id, keputusan });
    toast(r.message, r.status !== "success");
    if (r.status === "success") {
      await muatNamaLogin();
      await muatAdmin($("bulan").value);
    }
  } catch (e) {
    toast(e.message, true);
  }
}

function unduhCsv() {
  if (!rekapTerakhir.length) return;
  const bulan = $("bulan").value || "";
  const rows = [["Nama", "Jabatan", "Hadir", "Telat", "Izin", "Alpha", "Total Jam"]].concat(
    rekapTerakhir.map((k) => [k.nama, k.jabatan, k.hadir, k.telat, k.izin, k.alpha, k.totalJam])
  );
  // ponytail: CSV + BOM biar Excel Indonesia tidak merusak karakter. Ganti ke Sheets export kalau butuh .xlsx asli.
  const blob = new Blob(["\uFEFF" + toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `rekap-absensi-${bulan || "bulan"}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ---------- Tab ----------

function gantiTab(nama) {
  document.querySelectorAll(".tab").forEach((b) => {
    const aktif = b.dataset.tab === nama;
    b.classList.toggle("is-active", aktif);
    b.setAttribute("aria-selected", aktif ? "true" : "false");
  });
  ["absen", "riwayat", "izin", "admin"].forEach((n) => {
    const panel = $("panel" + n.charAt(0).toUpperCase() + n.slice(1));
    if (panel) panel.hidden = n !== nama;
  });
  if (nama === "riwayat") muatRiwayat();
  if (nama === "admin") muatAdmin($("bulan").value);
}

// ---------- Init ----------

function init() {
  muatNamaLogin();

  $("formLogin").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("pilihLogin").value;
    const pin = $("pin").value.trim();
    if (!id) return toast("Pilih nama dulu.", true);
    if (!pin) return toast("PIN belum diisi.", true);
    masuk(id, pin);
  });

  $("btnBukaDaftar").addEventListener("click", () => toggleFormDaftar(true));
  $("btnBatalDaftar").addEventListener("click", () => toggleFormDaftar(false));
  $("formDaftar").addEventListener("submit", daftar);

  $("btnModeAdmin").addEventListener("click", () => toggleFormAdmin(true));
  $("btnBatalAdmin").addEventListener("click", () => toggleFormAdmin(false));
  $("formAdmin").addEventListener("submit", (e) => {
    e.preventDefault();
    const pin = $("pinAdmin").value.trim();
    if (!pin) return toast("PIN admin belum diisi.", true);
    masuk("", pin);
  });

  $("btnLihatPin").addEventListener("click", () => {
    const i = $("pin");
    const lihat = i.type === "password";
    i.type = lihat ? "text" : "password";
    $("btnLihatPin").textContent = lihat ? "Sembunyi" : "Lihat";
    $("btnLihatPin").setAttribute("aria-pressed", lihat ? "true" : "false");
  });

  $("btnKeluar").addEventListener("click", keluar);
  $("pilihKaryawan").addEventListener("change", (e) => pilihKaryawan(e.target.value));
  $("btnMasukKerja").addEventListener("click", absenMasuk);
  $("btnPulangKerja").addEventListener("click", absenPulang);
  $("formIzin").addEventListener("submit", kirimIzin);
  $("btnExport").addEventListener("click", unduhCsv);

  document.querySelectorAll(".tab").forEach((b) =>
    b.addEventListener("click", () => gantiTab(b.dataset.tab))
  );

  $("daftarIzinAdmin").addEventListener("click", (e) => {
    const s = e.target.closest("[data-setuju]");
    const t = e.target.closest("[data-tolak]");
    if (s) prosesIzin(s.dataset.setuju, "Disetujui");
    if (t) prosesIzin(t.dataset.tolak, "Ditolak");
  });

  $("daftarMenunggu").addEventListener("click", (e) => {
    const s = e.target.closest("[data-setujui-akun]");
    const t = e.target.closest("[data-tolak-akun]");
    if (s) prosesKaryawan(s.dataset.setujuiAkun, "Setujui");
    if (t) prosesKaryawan(t.dataset.tolakAkun, "Tolak");
  });

  $("bulan").addEventListener("change", (e) => muatAdmin(e.target.value));

  $("izinMulai").value = tanggalLokal();
  $("izinSelesai").value = $("izinMulai").value;

  renderJam();
  setInterval(renderJam, 1000);

  window.addEventListener("online", () => muatHariIni());
  window.addEventListener("offline", () => toast("Offline. Absen tidak bisa dikirim.", true));
}

if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", init);

if (typeof module !== "undefined") module.exports = { fmtDurasi, toCsv, esc, tanggalIndo };
