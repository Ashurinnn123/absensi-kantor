// Server tiruan untuk menguji alur penuh tanpa Google: node mock-server.js
// Menjalankan Code.gs asli di VM dengan stub SpreadsheetApp/Utilities, lalu
// menyajikan index.html + app.js. Buka http://localhost:8787/?api=http://localhost:8787
// ponytail: hanya untuk uji lokal. Bukan pengganti Apps Script, jangan dipakai produksi.

const http = require("http");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// ---------- Lembar kerja di memori ----------

function buatSheet(nama, header) {
  const data = header ? [header.slice()] : [];
  return {
    nama,
    data,
    getLastRow: () => data.length,
    getMaxRows: () => Math.max(data.length, 1000),
    getDataRange: () => {
      const n = Math.max(data.length, 1);
      return {
        getValues: () =>
          Array.from({ length: n }, (_, i) => (data[i] || []).slice()),
      };
    },
    getRange: (r, c, nr = 1, nc = 1) => ({
      setValues(vals) {
        vals.forEach((row, di) => {
          const idx = r - 1 + di;
          while (data.length <= idx) data.push([]);
          row.forEach((v, ci) => {
            const col = c - 1 + ci;
            while (data[idx].length < col) data[idx].push("");
            data[idx][col] = v;
          });
        });
        return this;
      },
      getValues: () =>
        Array.from({ length: nr }, (_, i) => (data[r - 1 + i] || []).slice(c - 1, c - 1 + nc)),
      getLastColumn: () => {
        let n = 0;
        for (let i = 0; i < data.length; i++) n = Math.max(n, (data[i] || []).length);
        return n;
      },
      setValue(v) {
        while (data.length < r) data.push([]);
        while (data[r - 1].length < c) data[r - 1].push("");
        data[r - 1][c - 1] = v;
        return this;
      },
      setFontWeight() { return this; },
      clearDataValidations() { return this; },
    }),
    getLastColumn: () => {
      let n = 0;
      for (let i = 0; i < data.length; i++) n = Math.max(n, (data[i] || []).length);
      return n;
    },
    appendRow(row) {
      const idx = data.length;
      while (data.length <= idx) data.push([]);
      data[idx] = row.slice();
    },
    insertSheet: null,
    setFrozenRows() {},
    autoResizeColumns() {},
  };
}

const SHEETS = {};
function ss() {
  return {
    getSheetByName: (n) => SHEETS[n] || null,
    insertSheet: (n) => (SHEETS[n] = buatSheet(n)),
    getActiveSpreadsheet: () => ss(),
  };
}

// ---------- Stub layanan Google ----------

const sandbox = {
  console,
  SpreadsheetApp: { getActiveSpreadsheet: () => ss() },
  PropertiesService: {
    getScriptProperties: () => {
      const p = { PIN_KARYAWAN: "1234", PIN_ADMIN: "9281" };
      return { getProperty: (k) => p[k] || null, setProperty: (k, v) => (p[k] = v) };
    },
  },
  CacheService: {
    getScriptCache: () => {
      const c = {};
      return {
        get: (k) => (c[k] === undefined ? null : c[k]),
        put: (k, v) => (c[k] = v),
        remove: (k) => delete c[k],
      };
    },
  },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: {
    MimeType: { JSON: "json" },
    createTextOutput: (s) => ({ s, setMimeType() { return { s }; } }),
  },
  Utilities: {
    DigestAlgorithm: { SHA_256: "sha256" },
    computeDigest: (alg, str) => Array.from(require("crypto").createHash("sha256").update(str, "utf8").digest()),
    formatDate: (d, tz, fmt) => {
      const p = (n) => String(n).padStart(2, "0");
      // Server tiruan pakai jam mesin lokal; produksi pakai zona Asia/Jakarta.
      if (fmt === "yyyy-MM-dd") return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
      if (fmt === "HH:mm") return `${p(d.getHours())}:${p(d.getMinutes())}`;
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    },
    getUuid: () => require("crypto").randomUUID(),
  },
};
sandbox.global = sandbox;

vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "Code.gs"), "utf8"), sandbox);

// ---------- Data contoh ----------

sandbox.setupSpreadsheet();
SHEETS.Karyawan.appendRow(["K01", "Budi Santoso", "Staf Admin", "S1", "Ya", sandbox.hashPin("K01", "1111")]);
SHEETS.Karyawan.appendRow(["K02", "Siti Rahayu", "Akuntan", "S1", "Ya", sandbox.hashPin("K02", "2222")]);
SHEETS.Karyawan.appendRow(["K03", "Agus Wijaya", "Teknisi", "S2", "Ya", sandbox.hashPin("K03", "3333")]);

// ---------- HTTP ----------

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };

function kirimJson(res, hasil) {
  if (hasil && typeof hasil.s === "string") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
    return res.end(hasil.s);
  }
  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(hasil));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const q = Object.fromEntries(url.searchParams);

  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" });
    return res.end();
  }

  if (req.method === "GET" && q.action) {
    return kirimJson(res, sandbox.doGet({ parameter: q }));
  }

  if (req.method === "POST") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => kirimJson(res, sandbox.doPost({ postData: { contents: body } })));
    return;
  }

  const nama = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  const file = path.join(__dirname, nama);
  if (!file.startsWith(__dirname) || !fs.existsSync(file)) {
    res.writeHead(404);
    return res.end("tidak ada");
  }
  res.writeHead(200, {
    "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
    "Cache-Control": "no-store",
  });
  fs.createReadStream(file).pipe(res);
});

server.listen(8787, () => console.log("Uji lokal: http://localhost:8787/?api=http://localhost:8787"));
