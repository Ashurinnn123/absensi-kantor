// Server statis untuk uji frontend terhadap backend Apps Script asli.
// node static-server.js  ->  http://localhost:8788
const h = require("http");
const f = require("fs");
const p = require("path");

const ROOT = __dirname;
const M = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

h.createServer((q, r) => {
  const name = q.url === "/" ? "index.html" : q.url.split("?")[0].slice(1);
  const fp = p.join(ROOT, name);
  if (!fp.startsWith(ROOT) || !f.existsSync(fp)) {
    r.writeHead(404);
    return r.end("404");
  }
  r.writeHead(200, {
    "Content-Type": M[p.extname(fp)] || "text/plain",
    "Cache-Control": "no-store",
  });
  f.createReadStream(fp).pipe(r);
}).listen(8788, () => console.log("http://localhost:8788"));
